// Copyright (c) 2026 [Ayan Halder], this file is a part of GapToGrow Development. Youre not allowed to copy, modify, merge, publish, distribute or sell software

const { config } = require('../config/env');

// Blocks unsafe requests that come from a cross-site or unconfigured origin.
function enforceSameOrigin(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

  const origin = req.get('origin');
  const fetchSite = req.get('sec-fetch-site');
  if (fetchSite === 'cross-site') {
    return res.status(403).json({
      error: 'Cross-site requests are not allowed.',
      code: 'CROSS_SITE_REQUEST',
    });
  }

  if (origin) {
    let requestOrigin;
    try {
      requestOrigin = new URL(origin).origin;
    } catch {
      return res.status(403).json({
        error: 'Request origin is invalid.',
        code: 'INVALID_ORIGIN',
      });
    }

    if (requestOrigin !== config.appOrigin) {
      return res.status(403).json({
        error: 'Requests must come from the configured application origin.',
        code: 'ORIGIN_MISMATCH',
      });
    }
  }

  return next();
}

module.exports = { enforceSameOrigin };
