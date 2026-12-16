'use strict';

const express = require('express');
const { stmts } = require('../db');
const { requireAuthApi, resolvePermission, meetsLevel, hasFullAccess } = require('../middleware');

const router = express.Router();
router.use(requireAuthApi);

// Ids of existing items the user has admin on
function adminItemIds(user) {
  return stmts().getAllItemIds.all()
    .map(r => r.id)
    .filter(id => meetsLevel(resolvePermission(user, 'item', id), 'admin'));
}

// GET /api/audit
//   Global admin / emergency: every entry (logins, folders, deleted resources, ...)
//   Everyone else: only entries for existing items they have admin rights on
router.get('/audit', (req, res) => {
  const limit  = Math.min(parseInt(req.query.limit)  || 100, 500);
  const offset = Math.max(parseInt(req.query.offset) || 0,   0);

  if (hasFullAccess(req.user)) {
    const entries = stmts().getAuditLog.all(limit, offset);
    const countRow = stmts().countAuditLog.get();
    return res.json({ entries, total: Number(countRow.count), limit, offset, scope: 'all' });
  }

  const ids = JSON.stringify(adminItemIds(req.user));
  const entries = stmts().getAuditLogForItems.all(ids, limit, offset);
  const countRow = stmts().countAuditLogForItems.get(ids);
  res.json({ entries, total: Number(countRow.count), limit, offset, scope: 'items' });
});

// GET /api/audit/item/:id — item-specific log (admin on that item)
router.get('/audit/item/:id', (req, res) => {
  const level = resolvePermission(req.user, 'item', req.params.id);
  if (!meetsLevel(level, 'admin')) {
    return res.status(403).json({ error: 'Für den Verlauf ist Vollzugriff auf den Eintrag nötig' });
  }
  const entries = stmts().getAuditLogForResource.all('item', req.params.id);
  res.json({ entries });
});

module.exports = router;
