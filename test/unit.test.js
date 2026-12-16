'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { tmpDir } = require('./helpers');

const { initDb, stmts } = require('../src/db');
const crypto = require('../src/crypto');
const { createLoginLimiter } = require('../src/ratelimit');
const { buildUser } = require('../src/auth');
const { safeReturnTo } = require('../src/routes/auth');
const { runBackup, listBackups } = require('../src/backup');
const { SqliteSessionStore } = require('../src/session-store');
const config = require('../src/config');

initDb(process.env.DB_PATH, 'Root');
after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

test('encrypt/decrypt round trip and tamper detection', () => {
  const { ciphertext, iv } = crypto.encrypt('s3cret');
  assert.equal(crypto.decrypt(ciphertext, iv), 's3cret');
  const buf = Buffer.from(ciphertext, 'base64');
  buf[buf.length - 1] ^= 1;
  assert.throws(() => crypto.decrypt(buf.toString('base64'), iv));
  assert.deepEqual(crypto.encrypt(''), { ciphertext: null, iv: null });
});

test('key-explicit helpers work with a different key', () => {
  const k2 = crypto.parseKey('c'.repeat(64));
  const enc = crypto.encryptWith(k2, 'x');
  assert.equal(crypto.decryptWith(k2, enc.ciphertext, enc.iv), 'x');
  assert.throws(() => crypto.decrypt(enc.ciphertext, enc.iv));
  assert.notEqual(crypto.hmacWith(k2, 'x'), crypto.computeHmac('x'));
});

test('scoreStrength', () => {
  assert.equal(crypto.scoreStrength(''), 'none');
  assert.equal(crypto.scoreStrength('abc'), 'weak');
  assert.equal(crypto.scoreStrength('Abcdefgh1'), 'fair');
  assert.equal(crypto.scoreStrength('Abcdefgh1!xyz'), 'strong');
});

test('login limiter: 5 failures lock for 15 minutes, per IP and per username', () => {
  let t = 0;
  const lim = createLoginLimiter({ now: () => t });
  for (let i = 0; i < 4; i++) lim.recordFailure('1.1.1.1', 'alice');
  assert.equal(lim.lockedUntil('1.1.1.1', 'alice'), 0);
  lim.recordFailure('1.1.1.1', 'alice');
  assert.ok(lim.lockedUntil('1.1.1.1', 'nobody'), 'IP locked');
  assert.ok(lim.lockedUntil('9.9.9.9', 'ALICE'), 'username locked, case-insensitive');
  t += 15 * 60 * 1000 + 1;
  assert.equal(lim.lockedUntil('1.1.1.1', 'alice'), 0, 'lock expires');
});

test('login limiter: failures outside the 15 minute window do not add up', () => {
  let t = 0;
  const lim = createLoginLimiter({ now: () => t });
  for (let i = 0; i < 4; i++) lim.recordFailure('1.1.1.1', 'alice');
  t += 15 * 60 * 1000 + 1;
  lim.recordFailure('1.1.1.1', 'alice');
  assert.equal(lim.lockedUntil('1.1.1.1', 'alice'), 0);
});

test('login limiter: success clears the username counter but not the IP counter', () => {
  const lim = createLoginLimiter();
  for (let i = 0; i < 4; i++) lim.recordFailure('1.1.1.1', 'alice');
  lim.recordSuccess('alice');
  lim.recordFailure('2.2.2.2', 'alice');
  assert.equal(lim.lockedUntil('2.2.2.2', 'alice'), 0);
  lim.recordFailure('1.1.1.1', 'mallory');
  assert.ok(lim.lockedUntil('1.1.1.1', 'x'), 'IP count kept after a success');
});

test('buildUser merges direct and nested groups', async () => {
  const { user } = await buildUser(
    { dn: 'CN=a,DC=corp,DC=com', sAMAccountName: 'a', memberOf: 'CN=Direct,DC=corp,DC=com' },
    async () => ['cn=direct,dc=corp,dc=com', 'CN=Parent,DC=corp,DC=com'],
  );
  assert.deepEqual(user.memberOf, ['CN=Direct,DC=corp,DC=com', 'CN=Parent,DC=corp,DC=com']);
});

test('buildUser refuses login when the group lookup fails', async () => {
  const orig = console.error; console.error = () => {};
  try {
    const r = await buildUser({ dn: 'CN=a', sAMAccountName: 'a' }, async () => { throw new Error('timeout'); });
    assert.deepEqual(r, { reason: 'groups' });
  } finally { console.error = orig; }
});

test('nested group search base defaults to the domain root of LDAP_SEARCH_BASE', () => {
  assert.equal(config.ldap.groupSearchBase, 'DC=corp,DC=com');
});

test('safeReturnTo blocks open redirects', () => {
  assert.equal(safeReturnTo('/app'), '/app');
  assert.equal(safeReturnTo('//evil.com'), '/');
  assert.equal(safeReturnTo('/\\evil.com'), '/');
  assert.equal(safeReturnTo('https://evil.com'), '/');
  assert.equal(safeReturnTo(undefined), '/');
});

test('backups: snapshot is a valid DB and only the newest N are kept', () => {
  const dir = path.join(tmpDir, 'backups');
  fs.mkdirSync(dir, { recursive: true });
  for (let i = 1; i <= 5; i++) fs.writeFileSync(path.join(dir, `passwords-2020-01-0${i}T00-00-00Z.db`), '');
  const file = runBackup(dir, 3);
  const files = listBackups(dir);
  assert.equal(files.length, 3);
  assert.equal(files[2], path.basename(file));
  assert.ok(!files.includes('passwords-2020-01-01T00-00-00Z.db'));
  const { DatabaseSync } = require('node:sqlite');
  const snap = new DatabaseSync(file);
  assert.ok(snap.prepare("SELECT name FROM folders WHERE parent_id IS NULL").get());
  snap.close();
});

test('session store: set/get/destroy and expiry', async () => {
  const store = new SqliteSessionStore({ cleanupIntervalMs: 0 });
  const call = (fn, ...a) => new Promise((res, rej) => store[fn](...a, (e, v) => e ? rej(e) : res(v)));
  const future = new Date(Date.now() + 60000).toISOString();
  await call('set', 's1', { cookie: { expires: future }, passport: { user: 'u' } });
  assert.equal((await call('get', 's1')).passport.user, 'u');
  await call('destroy', 's1');
  assert.equal(await call('get', 's1'), null);
  await call('set', 's2', { cookie: { expires: new Date(Date.now() - 1000).toISOString() } });
  assert.equal(await call('get', 's2'), null, 'expired session not returned');
  assert.equal(stmts().getSession.get('s2'), undefined, 'expired session deleted');
});
