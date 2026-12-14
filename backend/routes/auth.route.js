const express = require('express');
const controller = require('../controllers/googleAuth.controller');
const asyncHandler = require('../middleware/asyncHandler');

const router = express.Router();

router.get('/auth/google', controller.redirectToGoogle);
router.get('/auth/google/callback', asyncHandler(controller.handleCallback));

module.exports = router;
