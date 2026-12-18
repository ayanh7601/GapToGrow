// Copyright (c) 2026 [Ayan Halder], this file is a part of GapToGrow Development. Youre not allowed to copy, modify, merge, publish, distribute or sell software

const crypto = require('crypto');
const { config } = require('../config/env');
const AuthSession = require('../models/authSession.model');

const ACCESS_COOKIE = 'gtg_access';
const REFRESH_COOKIE = 'gtg_refresh';
const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60;
const REFRESH_RETRY_GRACE_MS = 30 * 1000;
const JWT_ISSUER = 'gaptogrow';
const JWT_AUDIENCE = 'gaptogrow-web';

let joseModule;

async function getJose() {
  if (!joseModule) joseModule = import('jose');
  return joseModule;
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function safeHashMatches(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const leftBuffer = Buffer.from(left, 'hex');
  const rightBuffer = Buffer.from(right, 'hex');
  return leftBuffer.length === rightBuffer.length
    && leftBuffer.length > 0
    && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function secretBytes(value) {
  return new TextEncoder().encode(value);
}

async function signToken({
  userId,
  sessionId,
  type,
  ttlSeconds,
  issuedAt = Math.floor(Date.now() / 1000),
  expirationTime = issuedAt + ttlSeconds,
  jti = crypto.randomUUID(),
}) {
  const { SignJWT } = await getJose();
  const secret = type === 'access' ? config.jwtAccessSecret : config.jwtRefreshSecret;
  return new SignJWT({ sid: sessionId, tokenType: type })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(userId)
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt(issuedAt)
    .setExpirationTime(expirationTime)
    .setJti(jti)
    .sign(secretBytes(secret));
}

async function verifyToken(token, expectedType) {
  if (typeof token !== 'string' || token.length > 4096) {
    throw new Error('Invalid token.');
  }
  const { jwtVerify } = await getJose();
  const secret = expectedType === 'access' ? config.jwtAccessSecret : config.jwtRefreshSecret;
  const { payload } = await jwtVerify(token, secretBytes(secret), {
    algorithms: ['HS256'],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  });
  if (
    payload.tokenType !== expectedType
    || typeof payload.sub !== 'string'
    || !/^[a-f\d]{24}$/i.test(payload.sub)
    || typeof payload.sid !== 'string'
    || !/^[a-f\d]{24}$/i.test(payload.sid)
    || typeof payload.jti !== 'string'
    || !Number.isInteger(payload.iat)
    || !Number.isInteger(payload.exp)
    || payload.exp <= payload.iat
  ) {
    throw new Error('Invalid token.');
  }
  return payload;
}

function getCookieOptions(maxAge, path) {
  const options = {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'lax',
    path,
  };
  if (maxAge !== undefined) options.maxAge = maxAge;
  return options;
}

function setAuthCookies(res, tokens) {
  res.cookie(ACCESS_COOKIE, tokens.accessToken, getCookieOptions(ACCESS_TTL_SECONDS * 1000, '/'));
  res.cookie(REFRESH_COOKIE, tokens.refreshToken, getCookieOptions(REFRESH_TTL_SECONDS * 1000, '/'));
}

function clearAuthCookies(res) {
  res.clearCookie(ACCESS_COOKIE, getCookieOptions(undefined, '/'));
  res.clearCookie(REFRESH_COOKIE, getCookieOptions(undefined, '/'));
}

function readCookie(req, name) {
  const cookieHeader = req.headers.cookie || '';
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

function getAccessToken(req) {
  const authorization = req.get('authorization') || '';
  const match = authorization.match(/^Bearer\s+(\S+)$/i);
  if (match) return match[1];
  return readCookie(req, ACCESS_COOKIE);
}

async function createSession(user, req) {
  const refreshIssuedAt = Math.floor(Date.now() / 1000);
  const refreshTokenJti = crypto.randomUUID();
  const refreshExpiresAt = refreshIssuedAt + REFRESH_TTL_SECONDS;
  const session = new AuthSession({
    userId: user._id,
    expiresAt: new Date(refreshExpiresAt * 1000),
    refreshTokenJti,
    refreshTokenIssuedAt: refreshIssuedAt,
    userAgent: String(req.get('user-agent') || '').slice(0, 500),
    ipAddress: String(req.ip || '').slice(0, 100),
  });

  const tokens = {
    accessToken: await signToken({
      userId: user._id.toString(),
      sessionId: session._id.toString(),
      type: 'access',
      ttlSeconds: ACCESS_TTL_SECONDS,
    }),
    refreshToken: await signToken({
      userId: user._id.toString(),
      sessionId: session._id.toString(),
      type: 'refresh',
      ttlSeconds: REFRESH_TTL_SECONDS,
      issuedAt: refreshIssuedAt,
      expirationTime: refreshExpiresAt,
      jti: refreshTokenJti,
    }),
  };

  session.refreshTokenHash = hashToken(tokens.refreshToken);
  await session.save();
  return { session, tokens };
}

async function refreshSession(refreshToken, req) {
  let claims;
  try {
    claims = await verifyToken(refreshToken, 'refresh');
  } catch {
    throw Object.assign(new Error('Your session has expired. Please sign in again.'), {
      statusCode: 401,
      code: 'SESSION_EXPIRED',
    });
  }

  const session = await AuthSession.findOne({
    _id: claims.sid,
    userId: claims.sub,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  }).select(
    '+refreshTokenHash +refreshTokenJti +refreshTokenIssuedAt +previousRefreshTokenHash +previousRefreshTokenValidUntil'
  );

  if (!session) {
    throw Object.assign(new Error('Your session has expired. Please sign in again.'), {
      statusCode: 401,
      code: 'SESSION_EXPIRED',
    });
  }

  const previousHash = session.refreshTokenHash;
  const presentedHash = hashToken(refreshToken);
  if (!safeHashMatches(previousHash, presentedHash)) {
    const graceIsActive = session.previousRefreshTokenValidUntil
      && session.previousRefreshTokenValidUntil.getTime() > Date.now();
    if (
      graceIsActive
      && safeHashMatches(session.previousRefreshTokenHash, presentedHash)
      && session.refreshTokenJti
      && Number.isInteger(session.refreshTokenIssuedAt)
    ) {
      return {
        tokens: {
          accessToken: await signToken({
            userId: claims.sub,
            sessionId: session._id.toString(),
            type: 'access',
            ttlSeconds: ACCESS_TTL_SECONDS,
          }),
          refreshToken: await signToken({
            userId: claims.sub,
            sessionId: session._id.toString(),
            type: 'refresh',
            ttlSeconds: REFRESH_TTL_SECONDS,
            issuedAt: session.refreshTokenIssuedAt,
            expirationTime: session.refreshTokenIssuedAt + REFRESH_TTL_SECONDS,
            jti: session.refreshTokenJti,
          }),
        },
        userId: claims.sub,
        sessionId: session._id.toString(),
      };
    }

    await AuthSession.updateOne(
      { _id: session._id, revokedAt: null, refreshTokenHash: previousHash },
      { $set: { revokedAt: new Date() } }
    );
    throw Object.assign(new Error('This session is no longer valid. Please sign in again.'), {
      statusCode: 401,
      code: 'SESSION_REUSED',
    });
  }

  const refreshIssuedAt = Math.floor(Date.now() / 1000);
  const refreshTokenJti = crypto.randomUUID();
  const refreshExpiresAt = refreshIssuedAt + REFRESH_TTL_SECONDS;
  const expiresAt = new Date(refreshExpiresAt * 1000);
  const tokens = {
    accessToken: await signToken({
      userId: claims.sub,
      sessionId: session._id.toString(),
      type: 'access',
      ttlSeconds: ACCESS_TTL_SECONDS,
    }),
    refreshToken: await signToken({
      userId: claims.sub,
      sessionId: session._id.toString(),
      type: 'refresh',
      ttlSeconds: REFRESH_TTL_SECONDS,
      issuedAt: refreshIssuedAt,
      expirationTime: refreshExpiresAt,
      jti: refreshTokenJti,
    }),
  };

  const update = await AuthSession.updateOne(
    {
      _id: session._id,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
      refreshTokenHash: previousHash,
    },
    {
      $set: {
        refreshTokenHash: hashToken(tokens.refreshToken),
        refreshTokenJti,
        refreshTokenIssuedAt: refreshIssuedAt,
        previousRefreshTokenHash: previousHash,
        previousRefreshTokenValidUntil: new Date(Date.now() + REFRESH_RETRY_GRACE_MS),
        expiresAt,
        lastUsedAt: new Date(),
        userAgent: String(req.get('user-agent') || '').slice(0, 500),
        ipAddress: String(req.ip || '').slice(0, 100),
      },
      $inc: { generation: 1 },
    }
  );

  if (update.modifiedCount !== 1) {
    // Another request may have rotated this same refresh token while this one
    // was signing its replacement. Return the winner's token pair during the
    // short overlap window so parallel tabs do not invalidate one another.
    const rotatedSession = await AuthSession.findOne({
      _id: session._id,
      userId: claims.sub,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
      previousRefreshTokenHash: presentedHash,
      previousRefreshTokenValidUntil: { $gt: new Date() },
    }).select(
      '+refreshTokenJti +refreshTokenIssuedAt'
    );

    if (rotatedSession?.refreshTokenJti && Number.isInteger(rotatedSession.refreshTokenIssuedAt)) {
      return {
        tokens: {
          accessToken: await signToken({
            userId: claims.sub,
            sessionId: session._id.toString(),
            type: 'access',
            ttlSeconds: ACCESS_TTL_SECONDS,
          }),
          refreshToken: await signToken({
            userId: claims.sub,
            sessionId: session._id.toString(),
            type: 'refresh',
            ttlSeconds: REFRESH_TTL_SECONDS,
            issuedAt: rotatedSession.refreshTokenIssuedAt,
            expirationTime: rotatedSession.refreshTokenIssuedAt + REFRESH_TTL_SECONDS,
            jti: rotatedSession.refreshTokenJti,
          }),
        },
        userId: claims.sub,
        sessionId: session._id.toString(),
      };
    }

    throw Object.assign(new Error('This session has already been refreshed. Please sign in again.'), {
      statusCode: 401,
      code: 'SESSION_REUSED',
    });
  }

  return { tokens, userId: claims.sub, sessionId: session._id.toString() };
}

async function authenticateAccessToken(token) {
  let claims;
  try {
    claims = await verifyToken(token, 'access');
  } catch {
    throw Object.assign(new Error('Sign-in is required to access this resource.'), {
      statusCode: 401,
      code: 'UNAUTHENTICATED',
    });
  }

  const session = await AuthSession.findOne({
    _id: claims.sid,
    userId: claims.sub,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  }).select('_id userId');

  if (!session) {
    throw Object.assign(new Error('Your session is no longer active. Please sign in again.'), {
      statusCode: 401,
      code: 'SESSION_REVOKED',
    });
  }
  return { userId: claims.sub, sessionId: session._id.toString() };
}

async function revokeSession(sessionId, userId) {
  if (!sessionId || !userId) return;
  await AuthSession.updateOne(
    { _id: sessionId, userId, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
}

async function revokeSessionFromRequest(req) {
  const refreshToken = readCookie(req, REFRESH_COOKIE);
  if (refreshToken) {
    try {
      const claims = await verifyToken(refreshToken, 'refresh');
      const session = await AuthSession.findOne({
        _id: claims.sid,
        userId: claims.sub,
        revokedAt: null,
      }).select(
        '+refreshTokenHash +previousRefreshTokenHash +previousRefreshTokenValidUntil'
      );
      const presentedHash = hashToken(refreshToken);
      const isCurrentRefresh = session
        && safeHashMatches(session.refreshTokenHash, presentedHash);
      const isRecentRefresh = session
        && session.previousRefreshTokenValidUntil
        && session.previousRefreshTokenValidUntil.getTime() > Date.now()
        && safeHashMatches(session.previousRefreshTokenHash, presentedHash);
      if (session && (isCurrentRefresh || isRecentRefresh)) {
        await revokeSession(session._id, claims.sub);
        return;
      }
    } catch {
      // A logout request must still clear the browser cookies if a token is invalid.
    }
  }

  const accessToken = getAccessToken(req);
  if (!accessToken) return;
  try {
    const claims = await verifyToken(accessToken, 'access');
    await revokeSession(claims.sid, claims.sub);
  } catch {
    // A logout request must still clear the browser cookies if a token is invalid.
  }
}

module.exports = {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  createSession,
  refreshSession,
  authenticateAccessToken,
  getAccessToken,
  readCookie,
  setAuthCookies,
  clearAuthCookies,
  revokeSession,
  revokeSessionFromRequest,
};
