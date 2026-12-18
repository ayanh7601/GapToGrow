// Copyright (c) 2026 [Ayan Halder], this file is a part of GapToGrow Development. Youre not allowed to copy, modify, merge, publish, distribute or sell software

const { config } = require('../config/env');

const BREVO_SEND_EMAIL_URL = 'https://api.brevo.com/v3/smtp/email';
const REQUEST_TIMEOUT_MS = 10000;

function isConfigured() {
  return Boolean(config.brevoApiKey && config.brevoSenderEmail);
}

function emailError(message, code) {
  return Object.assign(new Error(message), {
    statusCode: 503,
    code,
    expose: true,
  });
}

async function sendPasswordResetCode(email, code) {
  if (!isConfigured()) {
    throw emailError(
      'Password reset email is not configured. Add the Brevo API key and verified sender address.',
      'EMAIL_NOT_CONFIGURED'
    );
  }

  const textContent =
    'Your GapToGrow password reset code is ' + code
    + '. It expires in 15 minutes. If you did not request this code, you can ignore this email.';
  const htmlContent =
    '<p>Your GapToGrow password reset code is <strong>' + code + '</strong>.</p>'
    + '<p>It expires in 15 minutes. If you did not request this code, you can ignore this email.</p>';

  let response;
  try {
    response = await fetch(BREVO_SEND_EMAIL_URL, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'api-key': config.brevoApiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender: {
          name: config.brevoSenderName,
          email: config.brevoSenderEmail,
        },
        to: [{ email }],
        subject: 'Your GapToGrow password reset code',
        textContent,
        htmlContent,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    console.error('[mail] Brevo request failed:', error.code || error.name);
    throw emailError(
      'The password reset email could not be sent. Please try again later.',
      'EMAIL_DELIVERY_FAILED'
    );
  }

  if (!response.ok) {
    const code = response.status === 401 || response.status === 403
      ? 'EMAIL_PROVIDER_AUTH_FAILED'
      : response.status === 429
        ? 'EMAIL_PROVIDER_RATE_LIMITED'
        : 'EMAIL_DELIVERY_FAILED';

    console.error('[mail] Brevo rejected the reset-code email with status:', response.status);
    throw emailError(
      code === 'EMAIL_PROVIDER_AUTH_FAILED'
        ? 'Brevo rejected the email credentials or sender configuration.'
        : 'The password reset email could not be sent. Please try again later.',
      code
    );
  }
}

module.exports = { isConfigured, sendPasswordResetCode };
