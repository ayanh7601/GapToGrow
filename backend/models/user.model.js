// Copyright (c) 2026 [Ayan Halder], this file is a part of GapToGrow Development. Youre not allowed to copy, modify, merge, publish, distribute or sell software

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

function removePrivateUserFields(_document, value) {
  for (const field of [
    'password',
    'googleId',
    'passwordResetOtpHash',
    'passwordResetOtpExpiresAt',
    'passwordResetRequestedAt',
    'passwordResetOtpAttempts',
  ]) {
    delete value[field];
  }
  return value;
}

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [1, 'Name cannot be empty'],
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: [254, 'Email cannot exceed 254 characters'],
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address'],
    },
    // Passwords are hidden by default and are only set for password-capable accounts.
    password: {
      type: String,
      select: false,
      required() {
        return this.provider === 'email';
      },
      minlength: [8, 'Password must be at least 8 characters'],
      validate: {
        validator(value) {
          return !value || Buffer.byteLength(value, 'utf8') <= 72;
        },
        message: 'Password cannot exceed 72 bytes',
      },
    },
    passwordResetOtpHash: { type: String, select: false },
    passwordResetOtpExpiresAt: { type: Date, select: false },
    passwordResetRequestedAt: { type: Date, select: false },
    passwordResetOtpAttempts: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
      select: false,
    },
    isVerified: { type: Boolean, default: false },
    googleId: {
      type: String,
      select: false,
      required() {
        return this.provider === 'google';
      },
      trim: true,
      minlength: 1,
      maxlength: 255,
    },
    avatarUrl: {
      type: String,
      default: '',
      maxlength: [2048, 'Avatar URL cannot exceed 2048 characters'],
      validate: {
        validator(value) {
          if (!value) return true;
          try {
            return ['https:', 'http:'].includes(new URL(value).protocol);
          } catch {
            return false;
          }
        },
        message: 'Avatar URL must be a valid HTTP or HTTPS URL',
      },
    },
    // This records the account's original sign-in method. googleId may also be set
    // when a verified Google identity is linked to an existing email account.
    provider: {
      type: String,
      enum: ['email', 'google'],
      default: 'email',
      required: true,
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
      required: true,
    },
    theme: {
      type: String,
      enum: ['light', 'dark'],
      default: 'light',
      required: true,
    },
    lastLoginAt: { type: Date },
  },
  {
    timestamps: true,
    autoIndex: false,
    toJSON: { transform: removePrivateUserFields },
    toObject: { transform: removePrivateUserFields },
  }
);

// A Google subject identifies one account globally. The partial index omits
// password-only users, which do not have a googleId.
userSchema.index(
  { googleId: 1 },
  { unique: true, partialFilterExpression: { googleId: { $type: 'string' } } }
);

userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password') || !this.password) return;
  this.password = await bcrypt.hash(this.password, 12);
});

userSchema.methods.comparePassword = function comparePassword(candidate) {
  if (!this.password || typeof candidate !== 'string') return Promise.resolve(false);
  return bcrypt.compare(candidate, this.password);
};

userSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    avatarUrl: this.avatarUrl,
    provider: this.provider,
    role: this.role,
    theme: this.theme,
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.model('User', userSchema, 'users');
