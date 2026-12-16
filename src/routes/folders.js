'use strict';

const express = require('express');
const { v4: uuidv4 } = require('uuid');

const { stmts } = require('../db');
const { requireAuthApi, resolvePermission, checkPermission, meetsLevel, isGlobalAdmin } = require('../middleware');
const { logAudit, describePermission } = require('../audit');

const router = express.Router();
router.use(requireAuthApi);

// Build the visible tree for the current user. A folder the user cannot see is
// left out, but any visible folders below it are lifted up to its position, so
// access granted deep in the tree is reachable even when a parent is hidden.
function buildTree(user, parentId) {
  const s = stmts();
  const folders = parentId ? s.getChildFolders.all(parentId) : s.getRootFolders.all();
  const result = [];
  for (const folder of folders) {
    const level = resolvePermission(user, 'folder', folder.id);
    const children = buildTree(user, folder.id);
    if (level !== null) {
      result.push({
        id: folder.id,
        name: folder.name,
        parent_id: folder.parent_id,
        isRoot: !folder.parent_id,
        userLevel: level,
        children,
      });
    } else {
      result.push(...children);
    }
  }
  return result;
}

// True when the user has write on every subfolder and item below this folder.
// Deleting cascades, so a writer must not wipe content they cannot change (or see).
function canWriteEverythingBelow(user, folderId) {
  const s = stmts();
  const folderIds = [folderId, ...s.getDescendantFolderIds.all(folderId).map(r => r.id)];
  for (const id of folderIds.slice(1)) {
    if (!meetsLevel(resolvePermission(user, 'folder', id), 'write')) return false;
  }
  for (const { id } of s.getItemIdsInFolders.all(JSON.stringify(folderIds))) {
    if (!meetsLevel(resolvePermission(user, 'item', id), 'write')) return false;
  }
  return true;
}


// GET /api/folders/tree
router.get('/tree', (req, res) => {
  const tree = buildTree(req.user, null);
  res.json({ tree });
});

// POST /api/folders — create folder
router.post('/', (req, res) => {
  const { name, parentId } = req.body;
  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'Bitte einen Namen angeben' });
  }

  if (!parentId) {
    return res.status(403).json({ error: 'Weitere Stammordner können nicht angelegt werden' });
  }

  if (parentId) {
    const level = resolvePermission(req.user, 'folder', parentId);
    if (!meetsLevel(level, 'write')) return res.status(403).json({ error: 'Keine Berechtigung' });
    const parent = stmts().getFolderById.get(parentId);
    if (!parent) return res.status(404).json({ error: 'Übergeordneter Ordner nicht gefunden' });
  }

  const id = uuidv4();
  const now = new Date().toISOString();
  stmts().insertFolder.run(id, name.trim(), parentId || null, now, req.user.username);
  logAudit(req, 'create_folder', 'folder', id, name.trim());
  res.status(201).json({ id, name: name.trim(), parent_id: parentId || null });
});

// DELETE /api/folders/debug/root/:id — hidden debug: delete a root folder (GLOBAL_ADMIN only)
router.delete('/debug/root/:id', (req, res) => {
  const u = req.user;
  if (!isGlobalAdmin(u)) return res.status(403).json({ error: 'Nur für GLOBAL_ADMIN' });

  const folder = stmts().getFolderById.get(req.params.id);
  if (!folder) return res.status(404).json({ error: 'Ordner nicht gefunden' });
  if (folder.parent_id) return res.status(400).json({ error: 'Kein Stammordner – Unterordner bitte normal löschen' });

  logAudit(req, 'delete_folder', 'folder', folder.id, folder.name);
  stmts().deleteFolder.run(req.params.id);
  console.warn(`[DEBUG] Root folder "${folder.name}" (${folder.id}) deleted by ${u.username}`);
  res.json({ ok: true, deleted: folder.name });
});

function guardRootFolder(res, folder) {
  if (!folder.parent_id) {
    res.status(403).json({ error: 'Der Stammordner kann nicht geändert werden' });
    return true;
  }
  return false;
}

// PUT /api/folders/:id — rename
router.put('/:id', checkPermission('folder', r => r.params.id, 'write'), (req, res) => {
  const { name } = req.body;
  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'Bitte einen Namen angeben' });
  }
  const folder = stmts().getFolderById.get(req.params.id);
  if (!folder) return res.status(404).json({ error: 'Nicht gefunden' });
  if (guardRootFolder(res, folder)) return;
  stmts().updateFolder.run(name.trim(), req.params.id);
  logAudit(req, 'rename_folder', 'folder', req.params.id, name.trim());
  res.json({ id: req.params.id, name: name.trim() });
});

// DELETE /api/folders/:id — write on the folder and on everything inside it
router.delete('/:id', checkPermission('folder', r => r.params.id, 'write'), (req, res) => {
  const folder = stmts().getFolderById.get(req.params.id);
  if (!folder) return res.status(404).json({ error: 'Nicht gefunden' });
  if (guardRootFolder(res, folder)) return;
  if (!canWriteEverythingBelow(req.user, folder.id)) {
    return res.status(403).json({ error: 'Der Ordner enthält Unterordner oder Einträge ohne Bearbeitungsrecht – Löschen nicht möglich' });
  }
  logAudit(req, 'delete_folder', 'folder', req.params.id, folder.name);
  stmts().deleteFolder.run(req.params.id);
  stmts().deleteOrphanedPermissions.run();
  res.json({ ok: true });
});

// GET /api/folders/:id/permissions
router.get('/:id/permissions', checkPermission('folder', r => r.params.id, 'admin'), (req, res) => {
  const folder = stmts().getFolderById.get(req.params.id);
  if (!folder) return res.status(404).json({ error: 'Nicht gefunden' });
  if (guardRootFolder(res, folder)) return;
  const perms = stmts().getPermissionsFor.all('folder', req.params.id);
  res.json({ permissions: perms });
});

// POST /api/folders/:id/permissions
router.post('/:id/permissions', checkPermission('folder', r => r.params.id, 'admin'), (req, res) => {
  const { subjectType, subject, level } = req.body;
  if (!['group', 'user'].includes(subjectType)) return res.status(400).json({ error: 'Ungültiger Typ' });
  if (!['read', 'write', 'admin', 'hide'].includes(level)) return res.status(400).json({ error: 'Ungültige Zugriffsstufe' });
  if (!subject || typeof subject !== 'string') return res.status(400).json({ error: 'Bitte eine Person oder Gruppe auswählen' });
  const folder = stmts().getFolderById.get(req.params.id);
  if (!folder) return res.status(404).json({ error: 'Nicht gefunden' });
  if (guardRootFolder(res, folder)) return;
  const id = uuidv4();
  stmts().upsertPermission.run(id, 'folder', req.params.id, subjectType, subject.trim(), level);
  logAudit(req, 'perm_set', 'folder', folder.id, folder.name, { details: describePermission(subjectType, subject.trim(), level) });
  res.status(201).json({ ok: true });
});

// DELETE /api/folders/:id/permissions
router.delete('/:id/permissions', checkPermission('folder', r => r.params.id, 'admin'), (req, res) => {
  const { subjectType, subject } = req.body;
  if (!subjectType || !subject) return res.status(400).json({ error: 'Typ und Person/Gruppe fehlen' });
  const folder = stmts().getFolderById.get(req.params.id);
  if (!folder) return res.status(404).json({ error: 'Nicht gefunden' });
  if (guardRootFolder(res, folder)) return;
  const { changes } = stmts().deletePermission.run('folder', req.params.id, subjectType, subject);
  if (Number(changes) > 0) {
    logAudit(req, 'perm_remove', 'folder', folder.id, folder.name, { details: describePermission(subjectType, subject) });
  }
  res.json({ ok: true });
});

// GET /api/folders/:folderId/items — list items (no secrets)
router.get('/:folderId/items', checkPermission('folder', r => r.params.folderId, 'read'), (req, res) => {
  const folder = stmts().getFolderById.get(req.params.folderId);
  if (!folder) return res.status(404).json({ error: 'Nicht gefunden' });
  const items = stmts().getItemsByFolder.all(req.params.folderId);
  const dupHmacs = new Set(stmts().getDuplicateHmacs.all().map(r => r.password_hmac));

  // Duplicates only count among items this user can see
  const visibleByHmac = new Map();
  function visibleIdsFor(hmac) {
    if (!visibleByHmac.has(hmac)) {
      visibleByHmac.set(hmac, stmts().getItemIdsByHmac.all(hmac)
        .map(r => r.id)
        .filter(id => resolvePermission(req.user, 'item', id) !== null));
    }
    return visibleByHmac.get(hmac);
  }

  const annotated = items.map(({ password_hmac, has_notes, ...item }) => ({
    ...item,
    has_notes: Boolean(has_notes),
    userLevel: resolvePermission(req.user, 'item', item.id),
    isDuplicate: password_hmac && dupHmacs.has(password_hmac)
      ? visibleIdsFor(password_hmac).some(id => id !== item.id)
      : false,
  })).filter(item => item.userLevel !== null);
  res.json({ items: annotated });
});

// POST /api/folders/:folderId/items — create item
router.post('/:folderId/items', checkPermission('folder', r => r.params.folderId, 'write'), (req, res) => {
  const folder = stmts().getFolderById.get(req.params.folderId);
  if (!folder) return res.status(404).json({ error: 'Nicht gefunden' });

  const { name, username, password, notes } = req.body;
  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'Bitte einen Namen angeben' });
  }

  const { encrypt, computeHmac, scoreStrength } = require('../crypto');
  const encPw = encrypt(password || '');
  const encNotes = encrypt(notes || '');
  const id = uuidv4();
  const now = new Date().toISOString();

  stmts().insertItem.run(
    id, req.params.folderId, name.trim(), (username || '').trim(),
    encPw.ciphertext, encPw.iv,
    encNotes.ciphertext, encNotes.iv,
    now, req.user.username, now, req.user.username,
    computeHmac(password || ''), scoreStrength(password || '')
  );

  logAudit(req, 'create_item', 'item', id, name.trim());
  res.status(201).json({ id, name: name.trim(), folder_id: req.params.folderId });
});

module.exports = router;
