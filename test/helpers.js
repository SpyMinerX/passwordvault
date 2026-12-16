'use strict';

// Shared test setup: env, temp DB, and an app whose LDAP login is replaced by a
// fake strategy (users/groups below). Each test file runs in its own process.

const fs = require('fs');
const os = require('os');
const path = require('path');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pv-test-'));

Object.assign(process.env, {
  SESSION_SECRET: 'a'.repeat(64),
  MASTER_KEY: 'b'.repeat(64),
  LDAP_URL: 'ldap://127.0.0.1:1',
  LDAP_BIND_DN: 'CN=svc,DC=corp,DC=com',
  LDAP_BIND_CREDENTIALS: 'x',
  LDAP_SEARCH_BASE: 'OU=Users,DC=corp,DC=com',
  DB_PATH: path.join(tmpDir, 'passwords.db'),
  ROOT_FOLDER_NAME: 'Root',
  GLOBAL_ADMIN: 'boss',
  EMERGENCY_PASSWORD: 'emergency-pass',
  TRUST_PROXY: 'false',
});

const passport = require('passport');
const { initDb } = require('../src/db');
const { createApp } = require('../src/app');

// username -> groups. Password for every fake user is "pw".
const USERS = {
  alice: ['CN=Finance,OU=Groups,DC=corp,DC=com'],
  bob:   ['CN=Sales,OU=Groups,DC=corp,DC=com'],
  carol: [],
  boss:  [],
};

class FakeLdapStrategy extends passport.Strategy {
  constructor() { super(); this.name = 'ldapauth'; }
  authenticate(req) {
    const { username, password } = req.body;
    if (username === 'ldapdown') {
      // Mimic ldapauth-fork reporting one outage twice, from socket events
      // (i.e. outside Express's synchronous try/catch)
      setImmediate(() => {
        this.error(new Error('connect ECONNREFUSED'));
        this.error(new Error('connectRefused'));
      });
      return;
    }
    if (!USERS[username] || password !== 'pw') return this.fail({ message: 'Invalid username/password' });
    this.success({ dn: `CN=${username},OU=Users,DC=corp,DC=com`, username, displayName: username, memberOf: USERS[username] });
  }
}

function fakeAuth(pp) {
  pp.use(new FakeLdapStrategy());
  pp.serializeUser((u, done) => done(null, JSON.stringify(u)));
  pp.deserializeUser((d, done) => done(null, JSON.parse(d)));
}

let server, baseUrl;

async function start() {
  initDb(process.env.DB_PATH, 'Root');
  const app = createApp({ configureAuth: fakeAuth });
  await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  return baseUrl;
}

async function stop() {
  await new Promise(r => server.close(r));
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

// Minimal cookie-keeping client
function client() {
  let cookie = '';
  async function request(method, url, { json, form, headers = {} } = {}) {
    const opts = { method, redirect: 'manual', headers: { ...headers } };
    if (cookie) opts.headers.cookie = cookie;
    if (json !== undefined) { opts.headers['content-type'] = 'application/json'; opts.body = JSON.stringify(json); }
    if (form !== undefined) { opts.headers['content-type'] = 'application/x-www-form-urlencoded'; opts.body = new URLSearchParams(form).toString(); }
    const res = await fetch(baseUrl + url, opts);
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    let body = null;
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) body = await res.json();
    else body = await res.text();
    return { status: res.status, location: res.headers.get('location'), body };
  }
  return {
    request,
    get: (u, o) => request('GET', u, o),
    post: (u, o) => request('POST', u, o),
    put: (u, o) => request('PUT', u, o),
    del: (u, o) => request('DELETE', u, o),
    login: (username, password = 'pw', extra = {}) =>
      request('POST', '/login', { form: { username, password, ...extra } }),
  };
}

async function loggedIn(username) {
  const c = client();
  const r = await c.login(username);
  if (r.status !== 302 || r.location.includes('error')) throw new Error(`login failed for ${username}: ${r.location}`);
  return c;
}

module.exports = { start, stop, client, loggedIn, tmpDir };
