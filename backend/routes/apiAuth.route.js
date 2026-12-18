// Copyright (c) 2026 [Ayan Halder], this file is a part of GapToGrow Development. Youre not allowed to copy, modify, merge, publish, distribute or sell software

const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const { requireAuth } = require('../middleware/auth.middleware');
const controller = require('../controllers/auth.controller');

const router = express.Router();

router.post('/register', asyncHandler(controller.register));
router.post('/login', asyncHandler(controller.login));
router.post('/refresh', asyncHandler(controller.refresh));
router.post('/logout', asyncHandler(controller.logout));
router.get('/me', requireAuth, asyncHandler(controller.getCurrentUser));
router.get('/sessions', requireAuth, asyncHandler(controller.getSessions));
router.delete('/sessions/:sessionId', requireAuth, asyncHandler(controller.revokeOneSession));
router.post('/sessions/revoke-all', requireAuth, asyncHandler(controller.revokeAllSessions));
router.post('/password-reset/request', asyncHandler(controller.requestPasswordReset));
router.post('/password-reset/complete', asyncHandler(controller.completePasswordReset));

module.exports = router;
