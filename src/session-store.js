'use strict';

const session = require('express-session');
const { stmts } = require('./db');

const DEFAULT_TTL_MS = 8 * 60 * 60 * 1000;

// express-session store backed by the `sessions` table in the vault's SQLite DB,
// so logins survive a restart. Uses node:sqlite (synchronous), so every method
// completes before calling back.
class SqliteSessionStore extends session.Store {
  constructor({ cleanupIntervalMs = 15 * 60 * 1000 } = {}) {
    super();
    this._cleanupTimer = null;
    if (cleanupIntervalMs > 0) {
      this._cleanupTimer = setInterval(() => this.cleanup(), cleanupIntervalMs);
      this._cleanupTimer.unref();
    }
  }

  _expiry(sess) {
    const exp = sess && sess.cookie && sess.cookie.expires;
    if (exp) return new Date(exp).getTime();
    return Date.now() + DEFAULT_TTL_MS;
  }

  get(sid, cb) {
    try {
      const row = stmts().getSession.get(sid);
      if (!row) return cb(null, null);
      if (Number(row.expires) <= Date.now()) {
        stmts().deleteSession.run(sid);
        return cb(null, null);
      }
      cb(null, JSON.parse(row.sess));
    } catch (e) { cb(e); }
  }

  set(sid, sess, cb = () => {}) {
    try {
      stmts().upsertSession.run(sid, JSON.stringify(sess), this._expiry(sess));
      cb(null);
    } catch (e) { cb(e); }
  }

  touch(sid, sess, cb = () => {}) {
    try {
      stmts().touchSession.run(this._expiry(sess), sid);
      cb(null);
    } catch (e) { cb(e); }
  }

  destroy(sid, cb = () => {}) {
    try {
      stmts().deleteSession.run(sid);
      cb(null);
    } catch (e) { cb(e); }
  }

  cleanup() {
    try { stmts().deleteExpiredSessions.run(Date.now()); }
    catch (e) { console.error('[sessions] cleanup failed:', e.message); }
  }

  close() {
    if (this._cleanupTimer) clearInterval(this._cleanupTimer);
  }
}

module.exports = { SqliteSessionStore };
