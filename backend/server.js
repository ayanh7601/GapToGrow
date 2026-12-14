const http = require('http');
const mongoose = require('mongoose');
const { config, validateConfig } = require('./config/env');
const { connectDatabase } = require('./config/db');

async function startServer() {
  validateConfig();
  await connectDatabase();

  const app = require('./GapToGrow');
  const server = http.createServer(app);

  server.listen(config.port, () => {
    console.log('[SERVER] GapToGrow listening on port ' + config.port + '.');
  });

  const shutdown = (signal) => {
    console.log('[SERVER] ' + signal + ' received; closing connections.');
    server.close(async (error) => {
      if (error) {
        console.error('[SERVER] Failed to close cleanly:', error.name, error.code || '');
        process.exitCode = 1;
      }
      await mongoose.disconnect();
      process.exit();
    });
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  server.on('error', (error) => {
    console.error('[SERVER] Listener failed:', error.name, error.code || '');
    process.exitCode = 1;
  });
}

startServer().catch((error) => {
  const message = error.name === 'Error' ? error.message : error.name;
  console.error('[SERVER] Startup failed:', error);
  process.exitCode = 1;
});
