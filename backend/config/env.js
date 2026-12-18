// Copyright (c) 2026 [Ayan Halder], this file is a part of GapToGrow Development. Youre not allowed to copy, modify, merge, publish, distribute or sell software

const path = require('path');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: process.env.PORT ? Number(process.env.PORT) : 8080,
  appOrigin: process.env.APP_ORIGIN || 'http://localhost:8080',
  mongoUri: process.env.MONGO_URI || '',
  mongoDbName: process.env.MONGO_DB_NAME || 'gaptogrow',
  sessionSecret: process.env.SESSION_SECRET || '',
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || '',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || '',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  googleRedirectUri: process.env.GOOGLE_REDIRECT_URI || '',
  brevoApiKey: process.env.BREVO_API_KEY || '',
  brevoSenderEmail: process.env.BREVO_SENDER_EMAIL || '',
  brevoSenderName: process.env.BREVO_SENDER_NAME || 'GapToGrow',
  isProduction: (process.env.NODE_ENV || 'development') === 'production',
};

function validateConfig() {
  const required = [
    ['MONGO_URI', config.mongoUri],
    ['SESSION_SECRET', config.sessionSecret],
    ['JWT_ACCESS_SECRET', config.jwtAccessSecret],
    ['JWT_REFRESH_SECRET', config.jwtRefreshSecret],
  ];
  const missing = required.filter(([, value]) => !value).map(([name]) => name);
  if (missing.length) {
    throw new Error('Missing required environment variables: ' + missing.join(', '));
  }

  for (const [name, secret] of [
    ['SESSION_SECRET', config.sessionSecret],
    ['JWT_ACCESS_SECRET', config.jwtAccessSecret],
    ['JWT_REFRESH_SECRET', config.jwtRefreshSecret],
  ]) {
    if (Buffer.byteLength(secret, 'utf8') < 32) {
      throw new Error(name + ' must contain at least 32 bytes.');
    }
  }

  if (new Set([config.sessionSecret, config.jwtAccessSecret, config.jwtRefreshSecret]).size !== 3) {
    throw new Error('SESSION_SECRET, JWT_ACCESS_SECRET, and JWT_REFRESH_SECRET must be different values.');
  }
  if (config.isProduction && !process.env.APP_ORIGIN) {
    throw new Error('APP_ORIGIN must be set when NODE_ENV=production.');
  }

  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
    throw new Error('PORT must be a valid TCP port.');
  }

  const googleValues = [config.googleClientId, config.googleClientSecret, config.googleRedirectUri];
  if (googleValues.some(Boolean) && !googleValues.every(Boolean)) {
    throw new Error('Configure GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI together.');
  }

  const brevoValues = [config.brevoApiKey, config.brevoSenderEmail];
  if (brevoValues.some(Boolean) && !brevoValues.every(Boolean)) {
    throw new Error('Configure BREVO_API_KEY and BREVO_SENDER_EMAIL together.');
  }
  if (config.brevoSenderEmail && !/^\S+@\S+\.\S+$/.test(config.brevoSenderEmail)) {
    throw new Error('BREVO_SENDER_EMAIL must be a valid email address.');
  }
  if (!config.brevoSenderName.trim() || config.brevoSenderName.length > 70) {
    throw new Error('BREVO_SENDER_NAME must contain between 1 and 70 characters.');
  }

  try {
    const parsedOrigin = new URL(config.appOrigin);
    if (!['http:', 'https:'].includes(parsedOrigin.protocol) || parsedOrigin.origin !== config.appOrigin) {
      throw new Error();
    }
    if (config.isProduction && parsedOrigin.protocol !== 'https:') {
      throw new Error();
    }
  } catch {
    throw new Error('APP_ORIGIN must be an origin such as https://example.com with no path.');
  }

  if (config.googleRedirectUri) {
    try {
      const redirectUri = new URL(config.googleRedirectUri);
      if (!['http:', 'https:'].includes(redirectUri.protocol)) throw new Error();
      if (config.isProduction && redirectUri.protocol !== 'https:') throw new Error();
    } catch {
      throw new Error('GOOGLE_REDIRECT_URI must be a valid HTTPS callback URL in production.');
    }
  }
}

module.exports = { config, validateConfig };
