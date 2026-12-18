// Copyright (c) 2026 [Ayan Halder], this file is a part of GapToGrow Development. Youre not allowed to copy, modify, merge, publish, distribute or sell software

const express = require('express');
const path = require('path');
const session = require('express-session');
const { MongoStore } = require('connect-mongo');
const mongoose = require('mongoose');
const { config } = require('./config/env');
const authRoutes = require('./routes/auth.route');
const apiRoutes = require('./routes/api.route');
const { errorHandler } = require('./middleware/auth.middleware');
const { enforceSameOrigin } = require('./middleware/origin.middleware');
const { requirePageAuth } = require('./middleware/pageAuth.middleware');

const FRONTEND_DIR = path.resolve(__dirname, '../frontend');
const app = express();

app.disable('x-powered-by');
app.set('trust proxy', config.isProduction ? 1 : false);

app.use(express.json({ limit: '16kb' }));
app.use(express.urlencoded({ extended: false, limit: '16kb' }));
app.use(
  session({
    name: 'gtg_oauth',
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
      clientPromise: Promise.resolve(mongoose.connection.getClient()),
      dbName: config.mongoDbName,
      collectionName: 'oauth_sessions',
      ttl: 15 * 60,
    }),
    cookie: {
      httpOnly: true,
      secure: config.isProduction,
      sameSite: 'lax',
      path: '/auth',
      maxAge: 15 * 60 * 1000,
    },
  })
);

app.use('/api', enforceSameOrigin);
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use('/api', apiRoutes);
app.use('/', authRoutes);

app.get('/', (req, res) => res.sendFile(path.join(FRONTEND_DIR, 'html/register.html')));
app.get('/register/register.html', (req, res) => res.sendFile(path.join(FRONTEND_DIR, 'html/register.html')));
app.get('/dashboard/dashboard.html', requirePageAuth, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(FRONTEND_DIR, 'html/dashboard.html'));
});
app.get('/html/dashboard.html', requirePageAuth, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(FRONTEND_DIR, 'html/dashboard.html'));
});

app.use(express.static(FRONTEND_DIR, { fallthrough: true, index: false }));
app.use((req, res, next) => {
  next(Object.assign(new Error('The requested resource was not found.'), {
    statusCode: 404,
    code: 'NOT_FOUND',
  }));
});
app.use(errorHandler);

module.exports = app;
