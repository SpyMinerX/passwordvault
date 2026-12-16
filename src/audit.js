'use strict';

const { randomUUID } = require('crypto');
const { stmts } = require('./db');

// logAudit(req, action, resourceType, resourceId, resourceName, { actor, details })
// `actor` overrides req.user (used for login attempts, where nobody is logged in yet).
function logAudit(req, action, resourceType, resourceId, resourceName, opts = {}) {
  try {
    stmts().insertAuditLog.run(
      randomUUID(),
      new Date().toISOString(),
      opts.actor || req.user?.username || 'unknown',
      req.ip || null,
      action,
      resourceType || null,
      resourceId || null,
      resourceName || null,
      opts.details || null
    );
  } catch (e) {
    console.error('[audit] Failed to write log entry:', e.message);
  }
}

// "group CN=Finance,... → write" / "everyone → read" — details text for perm_* entries
function describePermission(subjectType, subject, level) {
  const who = subject === '*' ? 'everyone' : `${subjectType} ${subject}`;
  return level ? `${who} → ${level}` : who;
}

module.exports = { logAudit, describePermission };
