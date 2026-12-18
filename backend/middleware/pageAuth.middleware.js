// Copyright (c) 2026 [Ayan Halder], this file is a part of GapToGrow Development. Youre not allowed to copy, modify, merge, publish, distribute or sell software

const User = require('../models/user.model');
const sessions = require('../services/jwtSession.service');

// Clears stale authentication cookies and sends an unauthenticated page request to login.
function redirectToLogin(req, res) {
  sessions.clearAuthCookies(res);
  return res.redirect('/register/register.html#login');
}

// Authenticates a page request, refreshing its session when needed, or redirects to login.
async function requirePageAuth(req, res, next) {
  let identity;
  const accessToken = sessions.getAccessToken(req);

  if (accessToken) {
    try {
      identity = await sessions.authenticateAccessToken(accessToken);
    } catch (error) {
      if (error.statusCode !== 401) return next(error);
    }
  }

  if (!identity) {
    const refreshToken = sessions.readCookie(req, sessions.REFRESH_COOKIE);
    if (!refreshToken) return redirectToLogin(req, res);

    try {
      const refreshed = await sessions.refreshSession(refreshToken, req);
      identity = { userId: refreshed.userId, sessionId: refreshed.sessionId };
      sessions.setAuthCookies(res, refreshed.tokens);
    } catch (error) {
      if (error.statusCode === 401) return redirectToLogin(req, res);
      return next(error);
    }
  }

  try {
    const user = await User.findById(identity.userId);
    if (!user) {
      await sessions.revokeSession(identity.sessionId, identity.userId);
      return redirectToLogin(req, res);
    }
    req.auth = identity;
    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = { requirePageAuth };
