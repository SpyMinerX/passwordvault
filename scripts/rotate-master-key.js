'use strict';

// Re-encrypts every password and note with a new MASTER_KEY.
//
// Stop the app first. Then run, with the current key in MASTER_KEY and the new
// one in NEW_MASTER_KEY:
//
//   NEW_MASTER_KEY=<64 hex> node --experimental-sqlite scripts/rotate-master-key.js
//
// In Docker (the running container must be stopped):
//   docker compose stop passwordmanager
//   docker compose run --rm -e NEW_MASTER_KEY=<64 hex> passwordmanager \
//     node --experimental-sqlite scripts/rotate-master-key.js
//   # put the new key into .env as MASTER_KEY, then
//   docker compose up -d
//
// A snapshot of the database is written next to it before anything changes.
// Everything happens in one transaction: if any entry fails to decrypt with the
// old key, nothing is changed.

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { parseKey, decryptWith, encryptWith, hmacWith } = require('../src/crypto');

function fail(msg) {
  console.error(`Error: ${msg}`);
  process.exit(1);
}

const dbPath = process.env.DB_PATH || './data/passwords.db';
if (!process.env.MASTER_KEY) fail('MASTER_KEY (the current key) is not set');
if (!process.env.NEW_MASTER_KEY) fail('NEW_MASTER_KEY is not set');
if (process.env.MASTER_KEY.toLowerCase() === process.env.NEW_MASTER_KEY.toLowerCase()) fail('NEW_MASTER_KEY is the same as MASTER_KEY');
if (!fs.existsSync(dbPath)) fail(`Database not found at ${dbPath}`);

let oldKey, newKey;
try {
  oldKey = parseKey(process.env.MASTER_KEY);
  newKey = parseKey(process.env.NEW_MASTER_KEY);
} catch (e) {
  fail(e.message);
}

const db = new DatabaseSync(dbPath);

const backupFile = path.join(path.dirname(dbPath),
  `passwords-before-key-rotation-${new Date().toISOString().replace(/:/g, '-')}.db`);
db.prepare('VACUUM INTO ?').run(backupFile);
console.log(`Backup written: ${backupFile}`);

const items = db.prepare('SELECT id, name, encrypted_password, password_iv, encrypted_notes, notes_iv FROM items').all();
const update = db.prepare(
  'UPDATE items SET encrypted_password=?, password_iv=?, encrypted_notes=?, notes_iv=?, password_hmac=? WHERE id=?'
);

db.exec('BEGIN IMMEDIATE');
try {
  for (const item of items) {
    let password, notes;
    try {
      password = decryptWith(oldKey, item.encrypted_password, item.password_iv);
      notes = decryptWith(oldKey, item.encrypted_notes, item.notes_iv);
    } catch {
      throw new Error(`Entry "${item.name}" (${item.id}) cannot be decrypted with MASTER_KEY. Is it the right key?`);
    }
    const p = encryptWith(newKey, password);
    const n = encryptWith(newKey, notes);
    update.run(p.ciphertext, p.iv, n.ciphertext, n.iv, hmacWith(newKey, password), item.id);
  }
  db.exec('COMMIT');
} catch (e) {
  db.exec('ROLLBACK');
  db.close();
  fail(`${e.message}\nNothing was changed.`);
}

db.close();
console.log(`Re-encrypted ${items.length} entries.`);
console.log('Now set MASTER_KEY to the new key in your .env and start the app.');
