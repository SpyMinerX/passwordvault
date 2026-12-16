'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, client, loggedIn } = require('./helpers');
const { limiter } = require('../src/routes/auth');
const { getDb } = require('../src/db');

before(async () => { console.log = () => {}; await start(); });
after(stop);
beforeEach(() => limiter._entries.clear());

const auditActions = () => getDb().prepare('SELECT action, actor, details FROM audit_log ORDER BY timestamp').all();

test('login redirects back to returnTo and keeps an item deep link', async () => {
  const id = '12345678-1234-1234-1234-123456789abc';
  const r = await client().login('alice', 'pw', { returnTo: '/app', returnHash: `#item/${id}` });
  assert.equal(r.status, 302);
  assert.equal(r.location, `/app#item/${id}`);
});

test('login ignores off-site returnTo and junk hashes', async () => {
  const r = await client().login('alice', 'pw', { returnTo: '//evil.com/x', returnHash: '#javascript:alert(1)' });
  assert.equal(r.location, '/');
});

test('login page carries returnTo into the form', async () => {
  const r = await client().get('/login?returnTo=%2Fapp');
  assert.match(r.body, /name="returnTo" value="\/app"/);
});

test('unauthenticated /app redirects to login with returnTo', async () => {
  const r = await client().get('/app');
  assert.equal(r.location, '/login?returnTo=%2Fapp');
});

test('5 failed logins lock the username for everyone, emergency password included', async () => {
  for (let i = 0; i < 5; i++) {
    const r = await client().login('bob', 'wrong');
    assert.match(r.location, /error=invalid/);
  }
  const r = await client().login('bob', 'pw');
  assert.match(r.location, /error=locked/, 'correct password refused while locked');
  const e = await client().login('bob', 'emergency-pass');
  assert.match(e.location, /error=locked/, 'emergency password also refused');
  const a = auditActions();
  assert.equal(a.filter(x => x.action === 'login_failed' && x.actor === 'bob').length, 5);
  assert.ok(a.some(x => x.action === 'login_locked' && x.actor === 'bob'));
});

test('failed emergency attempts count towards the lockout', async () => {
  for (let i = 0; i < 5; i++) await client().login('anyone', 'not-the-emergency-pass');
  assert.match((await client().login('anyone', 'emergency-pass')).location, /error=locked/);
});

test('emergency login, normal login and logout are audited', async () => {
  const em = await client().login('ops', 'emergency-pass');
  assert.equal(em.location, '/');
  const c = await loggedIn('carol');
  await c.get('/logout');
  const a = auditActions();
  assert.ok(a.some(x => x.action === 'login_emergency' && x.actor === 'ops'));
  assert.ok(a.some(x => x.action === 'login' && x.actor === 'carol'));
  assert.ok(a.some(x => x.action === 'logout' && x.actor === 'carol'));
});

test('DOMAIN\\user and user@domain are normalised', async () => {
  assert.equal((await client().login('CORP\\alice')).location, '/');
  assert.equal((await client().login('alice@corp.com')).location, '/');
});

test('an LDAP outage reported twice does not crash the server', async () => {
  const orig = console.error; console.error = () => {};
  try {
    const r = await client().login('ldapdown', 'x');
    assert.match(r.location, /error=connect/);
    assert.equal((await client().get('/healthz')).status, 200, 'server still up');
  } finally { console.error = orig; }
});
