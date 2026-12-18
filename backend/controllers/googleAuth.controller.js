// Copyright (c) 2026 [Ayan Halder], this file is a part of GapToGrow Development. Youre not allowed to copy, modify, merge, publish, distribute or sell software

const crypto = require('crypto');
const User = require('../models/user.model');
const googleOAuth = require('../services/googleOAuth.service');
const sessions = require('../services/jwtSession.service');

const REGISTER_URL = '/register/register.html';

function redirectWithStatus(res, status) {
  return res.redirect(REGISTER_URL + '?google=' + encodeURIComponent(status));
}

function regenerateOAuthSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) return reject(error);
      resolve();
    });
  });
}

function oauthStateMatches(expected, actual) {
  if (typeof expected !== 'string' || typeof actual !== 'string') return false;
  const expectedBytes = Buffer.from(expected, 'utf8');
  const actualBytes = Buffer.from(actual, 'utf8');
  return expectedBytes.length === actualBytes.length
    && expectedBytes.length > 0
    && crypto.timingSafeEqual(expectedBytes, actualBytes);
}

function googleAccountConflict(message) {
  return Object.assign(new Error(message), {
    statusCode: 409,
    code: 'GOOGLE_ACCOUNT_CONFLICT',
  });
}

function getGoogleAvatarUrl(picture) {
  if (typeof picture !== 'string' || picture.length > 2048) return '';
  try {
    const url = new URL(picture);
    return url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}

async function findOrCreateGoogleUser(profile, email) {
  let lastDuplicateError;

  // The unique email and Google subject indexes arbitrate concurrent callbacks.
  // If another callback wins, reload the account it created and continue signing in.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const [userByGoogleId, userByEmail] = await Promise.all([
      User.findOne({ googleId: profile.sub }).select('+googleId +password'),
      User.findOne({ email }).select('+googleId +password'),
    ]);

    if (userByGoogleId && userByEmail && !userByGoogleId._id.equals(userByEmail._id)) {
      throw googleAccountConflict('This Google account conflicts with an existing account.');
    }
    if (userByEmail && userByEmail.googleId && userByEmail.googleId !== profile.sub) {
      throw googleAccountConflict('This email is linked to another Google account.');
    }

    let user = userByGoogleId || userByEmail;
    try {
      if (!user) {
        const name = typeof profile.name === 'string' ? profile.name.trim() : '';
        user = await User.create({
          name: (name || email.split('@')[0]).slice(0, 100),
          email,
          googleId: profile.sub,
          avatarUrl: getGoogleAvatarUrl(profile.picture),
          provider: 'google',
          isVerified: true,
          lastLoginAt: new Date(),
        });
        return user;
      }

      if (!user.googleId) user.googleId = profile.sub;
      if (profile.name && !user.name) {
        user.name = profile.name.trim().slice(0, 100) || email.split('@')[0];
      }
      const avatarUrl = getGoogleAvatarUrl(profile.picture);
      if (avatarUrl && user.avatarUrl !== avatarUrl) user.avatarUrl = avatarUrl;

      // The verified Google email also verifies a matching existing account.
      user.isVerified = true;
      user.lastLoginAt = new Date();
      await user.save();
      return user;
    } catch (error) {
      if (error.code !== 11000 || attempt > 0) throw error;
      lastDuplicateError = error;
    }
  }

  throw lastDuplicateError;
}

function redirectToGoogle(req, res, next) {
  try {
    if (!googleOAuth.isConfigured()) {
      return redirectWithStatus(res, 'unavailable');
    }

    const state = crypto.randomBytes(32).toString('base64url');
    const codeVerifier = googleOAuth.createCodeVerifier();
    req.session.oauthState = state;
    req.session.oauthCodeVerifier = codeVerifier;

    const codeChallenge = googleOAuth.createCodeChallenge(codeVerifier);
    return res.redirect(googleOAuth.buildAuthUrl({ state, codeChallenge }));
  } catch (error) {
    return next(error);
  }
}

async function handleCallback(req, res, next) {
  const { code, state, error } = req.query;
  if (
    !req.session
    || !oauthStateMatches(req.session.oauthState, state)
    || !req.session.oauthCodeVerifier
  ) {
    return redirectWithStatus(res, 'failed');
  }

  const codeVerifier = req.session.oauthCodeVerifier;
  delete req.session.oauthState;
  delete req.session.oauthCodeVerifier;

  if (error) {
    return redirectWithStatus(res, error === 'access_denied' ? 'cancelled' : 'failed');
  }
  if (typeof code !== 'string' || !code || code.length > 4096) {
    return redirectWithStatus(res, 'failed');
  }

  try {
    const tokens = await googleOAuth.exchangeCodeForTokens({ code, codeVerifier });
    const profile = await googleOAuth.fetchGoogleUser(tokens.access_token);
    const email = profile.email.trim().toLowerCase();
    const user = await findOrCreateGoogleUser(profile, email);

    // The short-lived OAuth state session is never used as the logged-in session.
    await regenerateOAuthSession(req);
    const { tokens: authTokens } = await sessions.createSession(user, req);
    sessions.setAuthCookies(res, authTokens);
    return res.redirect('/dashboard/dashboard.html');
  } catch (callbackError) {
    return next(callbackError);
  }
}

module.exports = { redirectToGoogle, handleCallback };
