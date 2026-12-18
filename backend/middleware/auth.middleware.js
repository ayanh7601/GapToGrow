// Copyright (c) 2026 [Ayan Halder], this file is a part of GapToGrow Development. Youre not allowed to copy, modify, merge, publish, distribute or sell software

const User = require('../models/user.model');
const sessions = require('../services/jwtSession.service');
const asyncHandler = require('./asyncHandler');

// Verifies the request's access token, loads its user, and attaches both to the request.
const requireAuth = asyncHandler(async (req, res, next) => {
  const token = sessions.getAccessToken(req);
  if (!token) {
    return res.status(401).json({
      error: 'Sign-in is required to access this resource.',
      code: 'UNAUTHENTICATED',
    });
  }

  const identity = await sessions.authenticateAccessToken(token);
  const user = await User.findById(identity.userId);
  if (!user) {
    await sessions.revokeSession(identity.sessionId, identity.userId);
    return res.status(401).json({
      error: 'This account is no longer available.',
      code: 'ACCOUNT_UNAVAILABLE',
    });
  }

  req.auth = identity;
  req.user = user;
  return next();
});

// Converts application and parsing errors into consistent HTTP responses.
function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  const validationError = error && error.name === 'ValidationError';
  const castError = error && error.name === 'CastError';
  const jsonParseError = error instanceof SyntaxError && error.status === 400 && 'body' in error;
  const duplicateError = error && error.code === 11000;

  let status = Number.isInteger(error.statusCode) ? error.statusCode : 500;
  let code = error.code || 'INTERNAL_SERVER_ERROR';
  let message = error.message || 'An unexpected error occurred.';

  if (validationError) {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = Object.values(error.errors).map(
      // Keep only the readable message from each individual validation failure.
      (item) => item.message
    ).join('. ');
  } else if (castError || jsonParseError) {
    status = 400;
    code = 'INVALID_REQUEST';
    message = 'The request contains invalid data.';
  } else if (duplicateError) {
    status = 409;
    code = 'DUPLICATE_RESOURCE';
    message = 'An account with this email address already exists.';
  }

  if (status >= 500) {
    console.error('[http] Request failed:', {
      path: req.path,
      code,
      name: error.name,
    });
    if (!error.expose) {
      message = 'The server could not complete the request. Please try again later.';
    }
  }

  if (req.path.startsWith('/auth/google')) {
    const statusName = code === 'GOOGLE_AUTH_NOT_CONFIGURED' ? 'unavailable' : 'failed';
    return res.redirect('/register/register.html?google=' + statusName);
  }

  return res.status(status).json({ error: message, code });
}

module.exports = { requireAuth, errorHandler };
