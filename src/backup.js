'use strict';

const fs = require('fs');
const path = require('path');
const { getDb } = require('./db');

const PREFIX = 'passwords-';
const SUFFIX = '.db';

function timestamp(d = new Date()) {
  // 2026-12-16T09-30-05Z — sortable and safe in file names
  return d.toISOString().replace(/\.\d+Z$/, 'Z').replace(/:/g, '-');
}

// Consistent snapshot of the live DB (safe while the app is running), then prune
// so only the newest `keep` backups remain. Returns the new file's path.
function runBackup(dir, keep) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${PREFIX}${timestamp()}${SUFFIX}`);
  getDb().prepare('VACUUM INTO ?').run(file);
  pruneBackups(dir, keep);
  return file;
}

function listBackups(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter(f => f.startsWith(PREFIX) && f.endsWith(SUFFIX))
    .sort(); // timestamp names sort chronologically
}

function pruneBackups(dir, keep) {
  const files = listBackups(dir);
  for (const f of files.slice(0, Math.max(0, files.length - keep))) {
    fs.unlinkSync(path.join(dir, f));
  }
}

// Backup at startup, then every intervalMs. Failures are logged, never fatal.
function scheduleBackups({ dir, keep, intervalMs }) {
  const run = () => {
    try {
      const file = runBackup(dir, keep);
      console.log(`[backup] Wrote ${file}`);
    } catch (e) {
      console.error('[backup] Failed:', e.message);
    }
  };
  run();
  const timer = setInterval(run, intervalMs);
  timer.unref();
  return timer;
}

module.exports = { runBackup, pruneBackups, listBackups, scheduleBackups };
