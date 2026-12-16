'use strict';

const express = require('express');
const { v4: uuidv4 } = require('uuid');

const { stmts } = require('../db');
const { encrypt, decrypt, computeHmac, scoreStrength } = require('../crypto');
const { requireAuthApi, resolvePermission, checkPermission, countVisibleWithHmac } = require('../middleware');
const { logAudit, describePermission } = require('../audit');

const router = express.Router();
router.use(requireAuthApi);

// POST /api/items/check-password — how many other items *visible to this user*
// share this plaintext password (never reveals items the user cannot see)
router.post('/items/check-password', (req, res) => {
  const { password, excludeId } = req.body;
  if (!password || typeof password !== 'string') return res.json({ count: 0 });
  res.json({ count: countVisibleWithHmac(req.user, computeHmac(password), excludeId || '') });
});


// GET /api/items/:id — metadata only
router.get('/items/:id', checkPermission('item', r => r.params.id, 'read'), (req, res) => {
  const item = stmts().getItemById.get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Nicht gefunden' });
  const { encrypted_password, password_iv, encrypted_notes, notes_iv, password_hmac, ...safe } = item;
  res.json({ item: { ...safe, has_notes: !!encrypted_notes, userLevel: resolvePermission(req.user, 'item', item.id) } });
});

// PUT /api/items/:id — update
router.put('/items/:id', checkPermission('item', r => r.params.id, 'write'), (req, res) => {
  const item = stmts().getItemById.get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Nicht gefunden' });

  const { name, username, password, notes, clearPassword } = req.body;
  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'Bitte einen Namen angeben' });
  }

  // Blank password = keep the current one; clearPassword: true removes it
  let encPw = { ciphertext: item.encrypted_password, iv: item.password_iv };
  let hmac = item.password_hmac;
  let strength = item.password_strength;
  if (clearPassword === true) {
    encPw = { ciphertext: null, iv: null };
    hmac = null;
    strength = 'none';
  } else if (typeof password === 'string' && password !== '') {
    encPw = encrypt(password);
    hmac = computeHmac(password);
    strength = scoreStrength(password);
  }

  // Notes omitted = keep (the edit dialog only sends them once they were loaded)
  let encNotes = { ciphertext: item.encrypted_notes, iv: item.notes_iv };
  if (typeof notes === 'string') encNotes = encrypt(notes);

  const now = new Date().toISOString();
  stmts().updateItem.run(
    name.trim(), (username || '').trim(),
    encPw.ciphertext, encPw.iv,
    encNotes.ciphertext, encNotes.iv,
    now, req.user.username,
    hmac, strength,
    req.params.id
  );

  logAudit(req, 'edit_item', 'item', req.params.id, name.trim(),
    clearPassword === true ? { details: 'Passwort entfernt' } : {});
  res.json({ ok: true });
});

// DELETE /api/items/:id
router.delete('/items/:id', checkPermission('item', r => r.params.id, 'write'), (req, res) => {
  const item = stmts().getItemById.get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Nicht gefunden' });
  logAudit(req, 'delete_item', 'item', req.params.id, item.name);
  stmts().deleteItem.run(req.params.id);
  stmts().deleteOrphanedPermissions.run();
  res.json({ ok: true });
});

// GET /api/items/:id/password — reveal decrypted password
router.get('/items/:id/password', checkPermission('item', r => r.params.id, 'read'), (req, res) => {
  const item = stmts().getItemById.get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Nicht gefunden' });
  try {
    const password = decrypt(item.encrypted_password, item.password_iv);
    logAudit(req, 'reveal_password', 'item', item.id, item.name);
    res.json({ password });
  } catch {
    res.status(500).json({ error: 'Entschlüsselung fehlgeschlagen' });
  }
});

// GET /api/items/:id/notes — reveal decrypted notes
router.get('/items/:id/notes', checkPermission('item', r => r.params.id, 'read'), (req, res) => {
  const item = stmts().getItemById.get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Nicht gefunden' });
  try {
    const notes = decrypt(item.encrypted_notes, item.notes_iv);
    logAudit(req, 'reveal_notes', 'item', item.id, item.name);
    res.json({ notes });
  } catch {
    res.status(500).json({ error: 'Entschlüsselung fehlgeschlagen' });
  }
});

// GET /api/items/:id/permissions
router.get('/items/:id/permissions', checkPermission('item', r => r.params.id, 'admin'), (req, res) => {
  const item = stmts().getItemById.get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Nicht gefunden' });
  const perms = stmts().getPermissionsFor.all('item', req.params.id);
  res.json({ permissions: perms });
});

// POST /api/items/:id/permissions
router.post('/items/:id/permissions', checkPermission('item', r => r.params.id, 'admin'), (req, res) => {
  const item = stmts().getItemById.get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Nicht gefunden' });
  const { subjectType, subject, level } = req.body;
  if (!['group', 'user'].includes(subjectType)) return res.status(400).json({ error: 'Ungültiger Typ' });
  if (!['read', 'write', 'admin', 'hide'].includes(level)) return res.status(400).json({ error: 'Ungültige Zugriffsstufe' });
  if (!subject || typeof subject !== 'string') return res.status(400).json({ error: 'Bitte eine Person oder Gruppe auswählen' });
  const id = uuidv4();
  stmts().upsertPermission.run(id, 'item', req.params.id, subjectType, subject.trim(), level);
  logAudit(req, 'perm_set', 'item', item.id, item.name, { details: describePermission(subjectType, subject.trim(), level) });
  res.status(201).json({ ok: true });
});

// DELETE /api/items/:id/permissions
router.delete('/items/:id/permissions', checkPermission('item', r => r.params.id, 'admin'), (req, res) => {
  const item = stmts().getItemById.get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Nicht gefunden' });
  const { subjectType, subject } = req.body;
  if (!subjectType || !subject) return res.status(400).json({ error: 'Typ und Person/Gruppe fehlen' });
  const { changes } = stmts().deletePermission.run('item', req.params.id, subjectType, subject);
  if (Number(changes) > 0) {
    logAudit(req, 'perm_remove', 'item', item.id, item.name, { details: describePermission(subjectType, subject) });
  }
  res.json({ ok: true });
});

module.exports = router;
