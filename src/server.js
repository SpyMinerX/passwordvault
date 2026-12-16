'use strict';

const config = require('./config');
const { initDb } = require('./db');
const { createApp } = require('./app');
const { scheduleBackups } = require('./backup');

initDb(config.dbPath, config.rootFolderName);

scheduleBackups({
  dir: config.backupDir,
  keep: config.backupKeep,
  intervalMs: config.backupIntervalMs,
});

createApp().listen(config.port, () => {
  console.log(`Server listening on port ${config.port}`);
});
