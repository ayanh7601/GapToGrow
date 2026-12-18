// Copyright (c) 2026 [Ayan Halder], this file is a part of GapToGrow Development. Youre not allowed to copy, modify, merge, publish, distribute or sell software

const crypto = require('crypto');
const mongoose = require('mongoose');
const User = require('../models/user.model');
const AuthSession = require('../models/authSession.model');
const { config } = require('../config/env');
const sessions = require('../services/jwtSession.service');
const mailer = require('../services/mailer.service');

const GENERIC_RESET_MESSAGE = 'If an account matches that email address, a password reset code will be sent.';
const PASSWORD_RESET_TTL_MS = 15 * 60 * 1000;
const PASSWORD_RESET_COOLDOWN_MS = 60 * 1000;
const PASSWORD_RESET_MAX_ATTEMPTS = 5;

function httpError(statusCode, code, message) {
  return Object.assign(new Error(message), {
    statusCode,
    code,
    expose: statusCode < 500 || code === 'EMAIL_NOT_CONFIGURED',
  });
}

function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function validateEmail(email) {
  if (!email || email.length > 254 || !/^\S+@\S+\.\S+$/.test(email)) {
    throw httpError(400, 'INVALID_EMAIL', 'Enter a valid email address.');
  }
}

function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 8) {
    throw httpError(400, 'INVALID_PASSWORD', 'Password must be at least 8 characters long.');
  }
  if (Buffer.byteLength(password, 'utf8') > 72) {
    throw httpError(400, 'INVALID_PASSWORD', 'Password cannot exceed 72 bytes.');
  }
}

function otpHash(email, otp) {
  return crypto
    .createHmac('sha256', config.sessionSecret)
    .update(email + ':' + otp)
    .digest('hex');
}

function hashesMatch(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const leftBytes = Buffer.from(left, 'hex');
  const rightBytes = Buffer.from(right, 'hex');
  return leftBytes.length === rightBytes.length
    && leftBytes.length > 0
    && crypto.timingSafeEqual(leftBytes, rightBytes);
}

async function register(req, res) {
  const body = req.body || {};
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = normalizeEmail(body.email);
  const password = body.password;

  if (!name || name.length > 100) {
    throw httpError(400, 'INVALID_NAME', 'Enter a name between 1 and 100 characters.');
  }
  validateEmail(email);
  validatePassword(password);
  if (password !== body.confirmPassword) {
    throw httpError(400, 'PASSWORD_MISMATCH', 'Passwords do not match.');
  }

  const existingUser = await User.findOne({ email }).select('_id');
  if (existingUser) {
    throw httpError(409, 'EMAIL_ALREADY_REGISTERED', 'An account with this email address already exists.');
  }

  const user = await User.create({
    name,
    email,
    password,
    provider: 'email',
    lastLoginAt: new Date(),
  });
  const { tokens } = await sessions.createSession(user, req);
  sessions.setAuthCookies(res, tokens);
  return res.status(201).json({
    message: 'Account created successfully.',
    user: user.toPublicJSON(),
  });
}

async function login(req, res) {
  const body = req.body || {};
  const email = normalizeEmail(body.email);
  validateEmail(email);
  if (typeof body.password !== 'string' || !body.password) {
    throw httpError(400, 'PASSWORD_REQUIRED', 'Enter your password.');
  }

  const user = await User.findOne({ email }).select('+password');
  const passwordMatches = user ? await user.comparePassword(body.password) : false;
  if (!passwordMatches) {
    throw httpError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }

  user.lastLoginAt = new Date();
  await user.save({ validateBeforeSave: false });
  const { tokens } = await sessions.createSession(user, req);
  sessions.setAuthCookies(res, tokens);
  return res.json({ message: 'Signed in successfully.', user: user.toPublicJSON() });
}

async function refresh(req, res) {
  const refreshToken = sessions.readCookie(req, sessions.REFRESH_COOKIE);
  if (!refreshToken) {
    sessions.clearAuthCookies(res);
    throw httpError(401, 'SESSION_EXPIRED', 'Your session has expired. Please sign in again.');
  }

  let refreshed;
  try {
    refreshed = await sessions.refreshSession(refreshToken, req);
  } catch (error) {
    if (error.statusCode === 401) sessions.clearAuthCookies(res);
    throw error;
  }
  const user = await User.findById(refreshed.userId);
  if (!user) {
    await sessions.revokeSession(refreshed.sessionId, refreshed.userId);
    sessions.clearAuthCookies(res);
    throw httpError(401, 'ACCOUNT_UNAVAILABLE', 'This account is no longer available.');
  }

  sessions.setAuthCookies(res, refreshed.tokens);
  return res.json({ message: 'Session refreshed.', user: user.toPublicJSON() });
}

async function logout(req, res) {
  await sessions.revokeSessionFromRequest(req);
  sessions.clearAuthCookies(res);
  return res.json({ message: 'Signed out successfully.' });
}

async function getCurrentUser(req, res) {
  return res.json({ user: req.user.toPublicJSON() });
}

async function getSessions(req, res) {
  const activeSessions = await AuthSession.find({
    userId: req.user._id,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  })
    .select('_id createdAt lastUsedAt expiresAt userAgent')
    .sort({ lastUsedAt: -1 })
    .lean();

  return res.json({
    sessions: activeSessions.map((session) => ({
      id: session._id.toString(),
      current: session._id.toString() === req.auth.sessionId,
      createdAt: session.createdAt,
      lastUsedAt: session.lastUsedAt,
      expiresAt: session.expiresAt,
      userAgent: session.userAgent,
    })),
  });
}

async function revokeOneSession(req, res) {
  if (!mongoose.isValidObjectId(req.params.sessionId)) {
    throw httpError(400, 'INVALID_SESSION_ID', 'Session ID is invalid.');
  }

  const result = await AuthSession.updateOne(
    {
      _id: req.params.sessionId,
      userId: req.user._id,
      revokedAt: null,
    },
    { $set: { revokedAt: new Date() } }
  );

  if (result.modifiedCount !== 1) {
    throw httpError(404, 'SESSION_NOT_FOUND', 'The active session could not be found.');
  }
  if (req.params.sessionId === req.auth.sessionId) sessions.clearAuthCookies(res);
  return res.json({ message: 'Session revoked.' });
}

async function revokeAllSessions(req, res) {
  await AuthSession.updateMany(
    { userId: req.user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
  sessions.clearAuthCookies(res);
  return res.json({ message: 'All sessions have been revoked.' });
}

async function requestPasswordReset(req, res) {
  const email = normalizeEmail((req.body || {}).email);
  validateEmail(email);

  if (!mailer.isConfigured()) {
    throw httpError(
      503,
      'EMAIL_NOT_CONFIGURED',
      'Password reset email is not configured on this server.'
    );
  }

  const user = await User.findOne({ email }).select(
    '+password +passwordResetOtpHash +passwordResetOtpExpiresAt +passwordResetRequestedAt +passwordResetOtpAttempts'
  );
  if (!user || !user.password) {
    return res.json({ message: GENERIC_RESET_MESSAGE });
  }

  const now = Date.now();
  if (
    user.passwordResetRequestedAt
    && now - user.passwordResetRequestedAt.getTime() < PASSWORD_RESET_COOLDOWN_MS
  ) {
    return res.json({ message: GENERIC_RESET_MESSAGE });
  }

  const otp = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  user.passwordResetOtpHash = otpHash(email, otp);
  user.passwordResetOtpExpiresAt = new Date(now + PASSWORD_RESET_TTL_MS);
  user.passwordResetRequestedAt = new Date(now);
  user.passwordResetOtpAttempts = 0;
  await user.save({ validateBeforeSave: false });

  try {
    await mailer.sendPasswordResetCode(email, otp);
  } catch (error) {
    user.passwordResetOtpHash = undefined;
    user.passwordResetOtpExpiresAt = undefined;
    user.passwordResetRequestedAt = undefined;
    user.passwordResetOtpAttempts = 0;
    await user.save({ validateBeforeSave: false });
    throw error;
  }

  return res.json({ message: GENERIC_RESET_MESSAGE });
}

async function completePasswordReset(req, res) {
  const body = req.body || {};
  const email = normalizeEmail(body.email);
  validateEmail(email);

  if (typeof body.otp !== 'string' || !/^\d{6}$/.test(body.otp)) {
    throw httpError(400, 'INVALID_RESET_CODE', 'Enter the 6-digit reset code.');
  }
  validatePassword(body.password);
  if (body.password !== body.confirmPassword) {
    throw httpError(400, 'PASSWORD_MISMATCH', 'Passwords do not match.');
  }

  const user = await User.findOne({ email }).select(
    '+password +passwordResetOtpHash +passwordResetOtpExpiresAt +passwordResetOtpAttempts'
  );
  if (!user || !user.passwordResetOtpHash || !user.passwordResetOtpExpiresAt) {
    throw httpError(400, 'INVALID_RESET_CODE', 'The reset code is invalid or has expired.');
  }
  if (user.passwordResetOtpExpiresAt.getTime() <= Date.now()) {
    throw httpError(400, 'RESET_CODE_EXPIRED', 'The reset code has expired. Request a new code.');
  }
  if (user.passwordResetOtpAttempts >= PASSWORD_RESET_MAX_ATTEMPTS) {
    throw httpError(429, 'RESET_ATTEMPTS_EXCEEDED', 'Too many attempts. Request a new reset code.');
  }

  if (!hashesMatch(user.passwordResetOtpHash, otpHash(email, body.otp))) {
    user.passwordResetOtpAttempts += 1;
    await user.save({ validateBeforeSave: false });
    if (user.passwordResetOtpAttempts >= PASSWORD_RESET_MAX_ATTEMPTS) {
      throw httpError(429, 'RESET_ATTEMPTS_EXCEEDED', 'Too many attempts. Request a new reset code.');
    }
    throw httpError(400, 'INVALID_RESET_CODE', 'The reset code is invalid or has expired.');
  }

  user.password = body.password;
  user.passwordResetOtpHash = undefined;
  user.passwordResetOtpExpiresAt = undefined;
  user.passwordResetRequestedAt = undefined;
  user.passwordResetOtpAttempts = 0;
  await user.save();

  await AuthSession.updateMany(
    { userId: user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );

  return res.json({ message: 'Password reset successfully. Sign in with your new password.' });
}

module.exports = {
  register,
  login,
  refresh,
  logout,
  getCurrentUser,
  getSessions,
  revokeOneSession,
  revokeAllSessions,
  requestPasswordReset,
  completePasswordReset,
};
