// Copyright (c) 2026 [Ayan Halder], this file is a part of GapToGrow Development. Youre not allowed to copy, modify, merge, publish, distribute or sell software

const crypto = require('crypto');
const { config } = require('../config/env');

const AUTHORIZATION_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const USERINFO_ENDPOINT = 'https://openidconnect.googleapis.com/v1/userinfo';
const REQUEST_TIMEOUT_MS = 10000;

function isConfigured() {
  return Boolean(config.googleClientId && config.googleClientSecret && config.googleRedirectUri);
}

function ensureConfigured() {
  if (!isConfigured()) {
    throw Object.assign(new Error('Google sign-in is not configured.'), {
      statusCode: 503,
      code: 'GOOGLE_AUTH_NOT_CONFIGURED',
    });
  }
}

function createCodeVerifier() {
  return crypto.randomBytes(32).toString('base64url');
}

function createCodeChallenge(codeVerifier) {
  return crypto.createHash('sha256').update(codeVerifier).digest('base64url');
}

function buildAuthUrl({ state, codeChallenge }) {
  ensureConfigured();
  const url = new URL(AUTHORIZATION_ENDPOINT);
  url.search = new URLSearchParams({
    client_id: config.googleClientId,
    redirect_uri: config.googleRedirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }).toString();
  return url.toString();
}

async function parseResponse(response, providerMessage) {
  let body;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!response.ok) {
    const error = new Error(providerMessage);
    error.statusCode = 502;
    error.code = 'GOOGLE_PROVIDER_ERROR';
    throw error;
  }
  if (!body || typeof body !== 'object') {
    throw Object.assign(new Error(providerMessage), {
      statusCode: 502,
      code: 'GOOGLE_PROVIDER_ERROR',
    });
  }
  return body;
}

async function exchangeCodeForTokens({ code, codeVerifier }) {
  ensureConfigured();
  const response = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: config.googleClientId,
      client_secret: config.googleClientSecret,
      redirect_uri: config.googleRedirectUri,
      grant_type: 'authorization_code',
      code_verifier: codeVerifier,
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const tokens = await parseResponse(response, 'Google could not complete sign-in.');
  if (!tokens.access_token || typeof tokens.access_token !== 'string') {
    throw Object.assign(new Error('Google returned an incomplete sign-in response.'), {
      statusCode: 502,
      code: 'GOOGLE_PROVIDER_ERROR',
    });
  }
  return tokens;
}

async function fetchGoogleUser(accessToken) {
  const response = await fetch(USERINFO_ENDPOINT, {
    headers: { Authorization: 'Bearer ' + accessToken },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const profile = await parseResponse(response, 'Google could not return your profile.');
  if (
    typeof profile.sub !== 'string'
    || !profile.sub.trim()
    || profile.sub.length > 255
    || typeof profile.email !== 'string'
    || !profile.email.trim()
    || profile.email.length > 254
    || !/^\S+@\S+\.\S+$/.test(profile.email.trim())
    || profile.email_verified !== true
  ) {
    throw Object.assign(new Error('Google did not provide a verified email address.'), {
      statusCode: 401,
      code: 'GOOGLE_EMAIL_NOT_VERIFIED',
    });
  }
  return profile;
}

module.exports = {
  isConfigured,
  createCodeVerifier,
  createCodeChallenge,
  buildAuthUrl,
  exchangeCodeForTokens,
  fetchGoogleUser,
};
