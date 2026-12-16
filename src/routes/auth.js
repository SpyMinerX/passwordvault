'use strict';

const crypto = require('crypto');
const express = require('express');
const passport = require('passport');
const config = require('../config');
const { logAudit } = require('../audit');
const { createLoginLimiter } = require('../ratelimit');

const router = express.Router();
const limiter = createLoginLimiter();
setInterval(() => limiter.sweep(), 5 * 60 * 1000).unref();

// Only same-origin paths: "/app" yes, "//evil.com" and "/\evil.com" no
function safeReturnTo(value) {
  if (typeof value !== 'string' || !value.startsWith('/')) return '/';
  if (value.startsWith('//') || value.includes('\\') || /[\x00-\x1f]/.test(value)) return '/';
  return value;
}

// The only fragment the app understands is a deep link to an item
function safeReturnHash(value) {
  return typeof value === 'string' && /^#item\/[0-9a-f-]{36}$/i.test(value) ? value : '';
}

function loginRedirect(req, error) {
  const params = new URLSearchParams({ error });
  const returnTo = safeReturnTo(req.body.returnTo || req.query.returnTo);
  if (returnTo !== '/') params.set('returnTo', returnTo);
  return `/login?${params}`;
}

router.get('/login', (req, res) => {
  if (req.isAuthenticated()) return res.redirect('/');
  res.render('login', {
    error: req.query.error || null,
    hasEmergency: !!config.emergencyPassword,
    returnTo: safeReturnTo(req.query.returnTo),
  });
});

function checkEmergencyPassword(submitted) {
  if (!config.emergencyPassword || !submitted) return false;
  // Constant-time comparison to prevent timing attacks
  const a = Buffer.from(submitted);
  const b = Buffer.from(config.emergencyPassword);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function finishLogin(req, res, next, user, auditAction) {
  req.logIn(user, (err) => {
    if (err) return next(err);
    logAudit(req, auditAction, null, null, null);
    res.redirect(safeReturnTo(req.body.returnTo || req.query.returnTo) + safeReturnHash(req.body.returnHash));
  });
}

router.post('/login', (req, res, next) => {
  const password = req.body.password;
  const rawUsername = typeof req.body.username === 'string' ? req.body.username.trim() : '';
  // Strip domain prefix (e.g. "DOMAIN\user" or "user@domain") → "user"
  const username = rawUsername.replace(/^.*\\/, '').replace(/@.*$/, '');
  const actor = username || 'unknown';

  // Brute-force lockout — checked first so it also covers the emergency password
  if (limiter.lockedUntil(req.ip, username)) {
    logAudit(req, 'login_locked', null, null, null, { actor });
    return res.redirect(loginRedirect(req, 'locked'));
  }

  // Emergency login — checked before LDAP so it works even if LDAP is down
  if (config.emergencyPassword && checkEmergencyPassword(password)) {
    limiter.recordSuccess(username);
    return finishLogin(req, res, next, {
      dn: 'emergency',
      username: rawUsername || 'emergency',
      displayName: 'Emergency Access',
      memberOf: [],
      isEmergency: true,
    }, 'login_emergency');
  }

  req.body.username = username;

  // ldapauth-fork can report one connection failure twice (e.g. "connect" and then
  // "connectRefused"); answering twice throws ERR_HTTP_HEADERS_SENT and kills the
  // process, so only the first outcome is handled.
  let handled = false;
  passport.authenticate('ldapauth', (err, user, info) => {
    if (handled || res.headersSent) return;
    handled = true;
    if (err) {
      console.error('[auth] LDAP error:', err.message || err);
      logAudit(req, 'login_error', null, null, null, { actor, details: 'LDAP-Fehler' });
      return res.redirect(loginRedirect(req, 'connect'));
    }

    if (!user) {
      const msg = (info && info.message) || '';
      if (msg === 'group') {
        logAudit(req, 'login_denied', null, null, null, { actor, details: 'Nicht in der freigegebenen Gruppe' });
        return res.redirect(loginRedirect(req, 'group'));
      }
      if (msg === 'groups') {
        logAudit(req, 'login_denied', null, null, null, { actor, details: 'Gruppenabfrage fehlgeschlagen' });
        return res.redirect(loginRedirect(req, 'groups'));
      }
      if (msg.toLowerCase().includes('connect')) {
        logAudit(req, 'login_error', null, null, null, { actor, details: 'LDAP-Verbindung fehlgeschlagen' });
        return res.redirect(loginRedirect(req, 'connect'));
      }
      limiter.recordFailure(req.ip, username);
      logAudit(req, 'login_failed', null, null, null, { actor });
      return res.redirect(loginRedirect(req, 'invalid'));
    }

    limiter.recordSuccess(username);
    finishLogin(req, res, next, user, 'login');
  })(req, res, next);
});

router.get('/logout', (req, res, next) => {
  if (req.user) logAudit(req, 'logout', null, null, null);
  req.logout((err) => {
    if (err) return next(err);
    req.session.destroy(() => res.redirect('/login'));
  });
});

module.exports = router;
module.exports.limiter = limiter;
module.exports.safeReturnTo = safeReturnTo;
