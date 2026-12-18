// Copyright (c) 2026 [Ayan Halder], this file is a part of GapToGrow Development. Youre not allowed to copy, modify, merge, publish, distribute or sell software

const mongoose = require('mongoose');

const authSessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    refreshTokenHash: { type: String, required: true, select: false },
    refreshTokenJti: { type: String, select: false },
    refreshTokenIssuedAt: { type: Number, select: false },
    previousRefreshTokenHash: { type: String, select: false },
    previousRefreshTokenValidUntil: { type: Date, select: false },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    revokedAt: { type: Date, default: null, index: true },
    lastUsedAt: { type: Date, default: Date.now },
    generation: { type: Number, default: 0 },
    userAgent: { type: String, default: '' },
    ipAddress: { type: String, default: '' },
  },
  { timestamps: true }
);

authSessionSchema.index({ userId: 1, revokedAt: 1, expiresAt: 1 });

module.exports = mongoose.model('AuthSession', authSessionSchema, 'auth_sessions');
