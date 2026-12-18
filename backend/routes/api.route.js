// Copyright (c) 2026 [Ayan Halder], this file is a part of GapToGrow Development. Youre not allowed to copy, modify, merge, publish, distribute or sell software

const express = require('express');
const authRoutes = require('./apiAuth.route');

const router = express.Router();
router.use('/auth', authRoutes);

module.exports = router;
