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
  if (error === 'access_denied') return redirectWithStatus(res, 'cancelled');

  if (
    typeof code !== 'string'
    || typeof state !== 'string'
    || !req.session
    || !req.session.oauthState
    || state !== req.session.oauthState
    || !req.session.oauthCodeVerifier
  ) {
    return redirectWithStatus(res, 'failed');
  }

  const codeVerifier = req.session.oauthCodeVerifier;
  delete req.session.oauthState;
  delete req.session.oauthCodeVerifier;

  try {
    const tokens = await googleOAuth.exchangeCodeForTokens({ code, codeVerifier });
    const profile = await googleOAuth.fetchGoogleUser(tokens.access_token);
    const email = profile.email.trim().toLowerCase();

    const userByGoogleId = await User.findOne({ googleId: profile.sub });
    const userByEmail = await User.findOne({ email });

    if (userByGoogleId && userByEmail && !userByGoogleId._id.equals(userByEmail._id)) {
      throw Object.assign(new Error('This Google account conflicts with an existing account.'), {
        statusCode: 409,
        code: 'GOOGLE_ACCOUNT_CONFLICT',
      });
    }
    if (userByEmail && userByEmail.googleId && userByEmail.googleId !== profile.sub) {
      throw Object.assign(new Error('This email is linked to another Google account.'), {
        statusCode: 409,
        code: 'GOOGLE_ACCOUNT_CONFLICT',
      });
    }

    let user = userByGoogleId || userByEmail;
    if (!user) {
      user = await User.create({
        name: profile.name || email.split('@')[0],
        email,
        googleId: profile.sub,
        avatarUrl: profile.picture || '',
        provider: 'google',
        isVerified: true,
      });
    } else {
      if (!user.googleId) user.googleId = profile.sub;
      if (profile.name && !user.name) user.name = profile.name;
      if (profile.picture && user.avatarUrl !== profile.picture) {
        user.avatarUrl = profile.picture;
      }
    }

    user.lastLoginAt = new Date();
    await user.save();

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
