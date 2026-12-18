// Copyright (c) 2026 [Ayan Halder], this file is a part of GapToGrow Development. Youre not allowed to copy, modify, merge, publish, distribute or sell software

const mongoose = require('mongoose');
const color = require('./color');
const { config } = require('./env');

async function ensureUserIndexes() {
  const User = require('../models/user.model');
  const collection = User.collection;
  let indexes = [];

  try {
    indexes = await collection.indexes();
  } catch (error) {
    if (error.code !== 26 && error.codeName !== 'NamespaceNotFound') throw error;
  }

  const googleIdIndex = indexes.find((index) => (
    Object.keys(index.key || {}).length === 1
    && index.key.googleId === 1
  ));

  if (indexes.length && !googleIdIndex?.unique) {
    const duplicateGoogleId = await collection.aggregate([
      { $match: { googleId: { $type: 'string' } } },
      { $group: { _id: '$googleId', count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
      { $limit: 1 },
    ]).next();

    if (duplicateGoogleId) {
      throw new Error(
        'Cannot enforce unique Google identities: duplicate users.googleId values exist. Resolve those duplicate accounts and restart.'
      );
    }
  }

  if (googleIdIndex && !googleIdIndex.unique) {
    try {
      await collection.dropIndex(googleIdIndex.name);
    } catch (error) {
      if (error.code !== 27 && error.codeName !== 'IndexNotFound') throw error;
    }
  }

  // Replace a legacy non-unique googleId index with a unique index. Existing
  // duplicate subjects are detected above before any index is dropped.
  await collection.createIndex({ email: 1 }, { unique: true });
  if (!googleIdIndex || !googleIdIndex.unique) {
    await collection.createIndex(
      { googleId: 1 },
      {
        unique: true,
        partialFilterExpression: { googleId: { $type: 'string' } },
      }
    );
  }
}

async function connectDatabase() {
  mongoose.set('strictQuery', true);
  try {
    await mongoose.connect(config.mongoUri, {
      dbName: config.mongoDbName,
      serverSelectionTimeoutMS: 10000,
    });
    await ensureUserIndexes();
    console.log(color.green + '[DATABASE] Connected to MongoDB.' + color.reset);
  } catch (error) {
    console.error('[DATABASE] MongoDB connection failed:', error.name, error.code || '');
    throw error;
  }

  mongoose.connection.on('error', (error) => {
    console.error('[DATABASE] MongoDB runtime error:', error.name, error.code || '');
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[DATABASE] MongoDB disconnected. Mongoose will attempt to reconnect.');
  });
}

module.exports = { connectDatabase, ensureUserIndexes };
