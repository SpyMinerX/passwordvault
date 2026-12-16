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

// Details text for perm_* entries, shown in the activity log:
// "Gruppe CN=Finance,... → Bearbeiten" / "Alle → Ansehen"
const SUBJECT_LABEL = { group: 'Gruppe', user: 'Person' };
const LEVEL_LABEL = { read: 'Ansehen', write: 'Bearbeiten', admin: 'Vollzugriff', hide: 'Kein Zugriff' };

function describePermission(subjectType, subject, level) {
  const who = subject === '*' ? 'Alle' : `${SUBJECT_LABEL[subjectType] || subjectType} ${subject}`;
  return level ? `${who} → ${LEVEL_LABEL[level] || level}` : who;
}

module.exports = { logAudit, describePermission };
