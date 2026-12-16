'use strict';

// Login brute-force protection.
// A key (IP or username) that collects MAX_FAILURES failed logins within WINDOW_MS
// is locked for LOCK_MS. State is in memory: a restart clears it.

const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;
const LOCK_MS = 15 * 60 * 1000;

function createLoginLimiter({ maxFailures = MAX_FAILURES, windowMs = WINDOW_MS, lockMs = LOCK_MS, now = Date.now } = {}) {
  const entries = new Map(); // key -> { count, firstAt, lockedUntil }

  function keysFor(ip, username) {
    const keys = [];
    if (ip) keys.push(`ip:${ip}`);
    if (username) keys.push(`user:${String(username).toLowerCase()}`);
    return keys;
  }

  function live(key) {
    const e = entries.get(key);
    if (!e) return null;
    const t = now();
    if (e.lockedUntil && e.lockedUntil > t) return e;
    if (!e.lockedUntil && t - e.firstAt < windowMs) return e;
    entries.delete(key);
    return null;
  }

  // Returns the time (ms epoch) the lock ends, or 0 when not locked
  function lockedUntil(ip, username) {
    let until = 0;
    for (const k of keysFor(ip, username)) {
      const e = live(k);
      if (e && e.lockedUntil > until) until = e.lockedUntil;
    }
    return until;
  }

  function recordFailure(ip, username) {
    const t = now();
    for (const k of keysFor(ip, username)) {
      const e = live(k) || { count: 0, firstAt: t, lockedUntil: 0 };
      e.count++;
      if (e.count >= maxFailures) e.lockedUntil = t + lockMs;
      entries.set(k, e);
    }
  }

  // Successful login clears the username counter only. The IP counter is kept so
  // an attacker with one valid account cannot use it to reset their IP's count.
  function recordSuccess(username) {
    if (username) entries.delete(`user:${String(username).toLowerCase()}`);
  }

  function sweep() {
    for (const k of entries.keys()) live(k);
  }

  return { lockedUntil, recordFailure, recordSuccess, sweep, _entries: entries };
}

module.exports = { createLoginLimiter, MAX_FAILURES, WINDOW_MS, LOCK_MS };
