'use strict';

/* PasswordVault — main client script.
   Dynamic content is built with DOM APIs / escHtml and wired with addEventListener,
   never with inline handlers that interpolate data (that allowed script injection). */

// ─── ICONS ──────────────────────────────────────────────────────────────────

const ICONS = {
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  folderOpen: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v1"/><path d="M3 19l2.5-7.5A2 2 0 0 1 7.4 10H21l-2.6 7.7a2 2 0 0 1-1.9 1.3H5a2 2 0 0 1-2-2z"/>',
  folderPlus: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 11v5M9.5 13.5h5"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17.7 17.7 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  pencil: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  trash: '<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4h6v3"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7L20 8"/><path d="M20 3v5h-5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5M5 12h11"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  note: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  activity: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M14 9l2 2"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
  login: '<path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3"/><path d="M14 17l5-5-5-5M19 12H8"/>',
};

function icon(name, cls = '') {
  return `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

function hydrateIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach(el => {
    el.outerHTML = icon(el.dataset.icon, el.dataset.iconClass || '');
  });
}

// ─── WORDING ────────────────────────────────────────────────────────────────

const LEVEL_LABEL = { read: 'Kann ansehen', write: 'Kann bearbeiten', admin: 'Vollzugriff', hide: 'Kein Zugriff' };
const HEALTH_LABEL = {
  strong: 'Stark',
  fair: 'Mittel, könnte stärker sein',
  weak: 'Schwach, bitte ändern',
  dup: 'Wird mehrfach verwendet',
  none: 'Kein Passwort gespeichert',
};

function levelTag(level) {
  return `<span class="tag ${escHtml(level)}">${escHtml(LEVEL_LABEL[level] || level)}</span>`;
}

function healthKey(item) {
  if (item.isDuplicate) return 'dup';
  const s = item.password_strength;
  return (s && s !== 'none') ? s : 'none';
}

// ─── STATE ──────────────────────────────────────────────────────────────────

const state = {
  folderId: null,
  folderName: null,
  folderLevel: null,
  treeData: [],
  treeParent: {},      // folder id -> parent id *as shown in the tree*
  items: [],
  // modal context
  folderModalMode: 'create',
  folderModalParentId: null,
  folderModalTargetId: null,
  itemModalMode: 'create',
  itemModalTargetId: null,
  itemNotesLoaded: true,
  revealTimer: null,
  permResourceType: null,
  permResourceId: null,
  // detail panel
  selectedItemId: null,
  selectedItem: null,
  // activity log
  auditEntries: [],
  auditOffset: 0,
  auditLimit: 100,
  auditTotal: 0,
  auditMode: 'full',
  auditItemId: null,
};

const $ = (id) => document.getElementById(id);

async function api(url, { method = 'GET', body } = {}) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  if (res.status === 401) { location.href = '/login?returnTo=%2Fapp'; throw new Error('Signed out'); }
  let data = {};
  try { data = await res.json(); } catch { /* empty body */ }
  return { ok: res.ok, status: res.status, data };
}

// ─── TREE ───────────────────────────────────────────────────────────────────

async function loadTree() {
  const { data } = await api('/api/folders/tree');
  state.treeData = data.tree || [];
  state.treeParent = {};
  (function index(nodes, parentId) {
    for (const n of nodes) {
      state.treeParent[n.id] = parentId;
      index(n.children, n.id);
    }
  })(state.treeData, null);
  renderTree();
}

function renderTree() {
  const content = $('treeContent');
  const open = new Set([...content.querySelectorAll('.tree-children:not([hidden])')].map(el => el.dataset.parent));
  content.innerHTML = '';
  $('treeEmpty').hidden = state.treeData.length > 0;
  for (const node of state.treeData) content.appendChild(renderNode(node, 0, open));
}

function renderNode(node, depth, openSet) {
  const wrap = document.createElement('div');

  const row = document.createElement('div');
  row.className = 'tree-row' + (node.id === state.folderId ? ' active' : '');
  row.dataset.id = node.id;
  row.tabIndex = 0;

  const hasChildren = node.children.length > 0;
  const isOpen = openSet.has(node.id) || (depth === 0 && openSet.size === 0);

  row.innerHTML = `
    <span class="tree-indent" style="width:${depth * 14}px"></span>
    <button class="tree-toggle ${hasChildren ? '' : 'leaf'} ${isOpen ? 'open' : ''}" aria-label="Aufklappen">${icon('chevron')}</button>
    <span class="tree-folder">${icon(isOpen && hasChildren ? 'folderOpen' : 'folder')}</span>
    <span class="tree-name"></span>
    <span class="tree-actions"></span>`;
  row.querySelector('.tree-name').textContent = node.name;
  row.querySelector('.tree-name').title = node.name;

  const actions = row.querySelector('.tree-actions');
  const canWrite = ['write', 'admin'].includes(node.userLevel);
  if (canWrite) {
    actions.appendChild(iconButton('folderPlus', 'Neuer Unterordner', () => openCreateFolder(node.id)));
  }
  if (!node.isRoot && canWrite) {
    actions.appendChild(iconButton('pencil', 'Umbenennen', () => openRenameFolder(node.id, node.name)));
  }
  if (!node.isRoot && node.userLevel === 'admin') {
    actions.appendChild(iconButton('users', 'Wer hat Zugriff', () => openPerms('folder', node.id, node.name)));
  }
  if (!node.isRoot && canWrite) {
    actions.appendChild(iconButton('trash', 'Ordner löschen', () => deleteFolder(node.id, node.name), 'danger'));
  }

  wrap.appendChild(row);

  const childWrap = document.createElement('div');
  childWrap.className = 'tree-children';
  childWrap.dataset.parent = node.id;
  childWrap.hidden = !isOpen;
  for (const child of node.children) childWrap.appendChild(renderNode(child, depth + 1, openSet));
  wrap.appendChild(childWrap);

  const toggle = row.querySelector('.tree-toggle');
  toggle.addEventListener('click', (e) => {
    e.stopPropagation();
    if (hasChildren) setNodeOpen(row, childWrap.hidden);
  });

  const select = () => {
    closeMobileTree();
    loadFolder(node.id);
  };
  row.addEventListener('click', select);
  row.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target === row) select();
  });

  return wrap;
}

function setNodeOpen(row, open) {
  const childWrap = row.parentElement.querySelector(':scope > .tree-children');
  if (!childWrap || !childWrap.children.length) return;
  childWrap.hidden = !open;
  row.querySelector('.tree-toggle').classList.toggle('open', open);
  row.querySelector('.tree-folder').innerHTML = icon(open ? 'folderOpen' : 'folder');
}

function iconButton(name, label, onClick, extraClass = '') {
  const b = document.createElement('button');
  b.className = `icon-btn ${extraClass}`;
  b.title = label;
  b.setAttribute('aria-label', label);
  b.innerHTML = icon(name);
  b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
  return b;
}

function findNodeInTree(nodes, id) {
  for (const n of nodes) {
    if (n.id === id) return n;
    const found = findNodeInTree(n.children, id);
    if (found) return found;
  }
  return null;
}

// Open every folder above this one in the tree and highlight it
function revealInTree(folderId) {
  const chain = [];
  let cur = state.treeParent[folderId];
  while (cur) { chain.unshift(cur); cur = state.treeParent[cur]; }
  for (const id of chain) {
    const row = document.querySelector(`.tree-row[data-id="${CSS.escape(id)}"]`);
    if (row) setNodeOpen(row, true);
  }
  document.querySelectorAll('.tree-row.active').forEach(r => r.classList.remove('active'));
  const row = document.querySelector(`.tree-row[data-id="${CSS.escape(folderId)}"]`);
  if (row) {
    row.classList.add('active');
    setTimeout(() => row.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60);
  }
}

// ─── FOLDER VIEW ────────────────────────────────────────────────────────────

async function loadFolder(id) {
  const node = findNodeInTree(state.treeData, id);
  if (!node) return;
  state.folderId = id;
  state.folderName = node.name;
  state.folderLevel = node.userLevel;
  clearDetailPanel();
  revealInTree(id);
  renderBreadcrumb(id);

  const canWrite = ['write', 'admin'].includes(node.userLevel);
  $('contentActions').hidden = false;
  $('btnNewFolder').hidden = !canWrite;
  $('btnNewItem').hidden = !canWrite;
  $('filterInput').value = '';

  const { ok, data } = await api(`/api/folders/${id}/items`);
  if (!ok) { showToast(data.error || 'Ordner konnte nicht geöffnet werden', 'error'); return; }
  state.items = data.items || [];
  renderContent(node);
}

function renderBreadcrumb(id) {
  const chain = [];
  let cur = id;
  while (cur) { chain.unshift(cur); cur = state.treeParent[cur]; }
  const el = $('breadcrumb');
  el.innerHTML = '';
  chain.forEach((fid, i) => {
    const node = findNodeInTree(state.treeData, fid);
    if (!node) return;
    if (i > 0) el.insertAdjacentHTML('beforeend', icon('chevron'));
    const b = document.createElement('button');
    b.className = 'crumb' + (fid === id ? ' current' : '');
    b.textContent = node.name;
    if (fid !== id) b.addEventListener('click', () => loadFolder(fid));
    el.appendChild(b);
  });
}

function applyFilter() {
  const node = findNodeInTree(state.treeData, state.folderId);
  if (node) renderContent(node);
}

function renderContent(node) {
  const q = $('filterInput').value.trim().toLowerCase();
  const match = (...vals) => !q || vals.some(v => (v || '').toLowerCase().includes(q));
  const subfolders = node.children.filter(f => match(f.name));
  const items = state.items.filter(i => match(i.name, i.username));
  const canWrite = ['write', 'admin'].includes(node.userLevel);

  const scroll = $('contentScroll');
  scroll.innerHTML = '';

  if (!subfolders.length && !items.length) {
    scroll.innerHTML = q
      ? `<div class="empty-state">${icon('search', 'i-lg')}<h3>Nichts gefunden</h3><p>Keine Einträge oder Ordner passen zu „${escHtml(q)}“.</p></div>`
      : `<div class="empty-state">${icon('folder', 'i-lg')}<h3>Dieser Ordner ist leer</h3><p>${canWrite
          ? 'Mit <strong>Neuer Eintrag</strong> das erste Passwort anlegen oder mit <strong>Neuer Ordner</strong> Ordnung schaffen.'
          : 'Hier ist noch nichts gespeichert.'}</p></div>`;
  }

  if (subfolders.length) {
    const sec = document.createElement('div');
    sec.className = 'section';
    sec.innerHTML = '<div class="section-title">Ordner</div><div class="folder-grid"></div>';
    const grid = sec.querySelector('.folder-grid');
    for (const f of subfolders) {
      const card = document.createElement('button');
      card.className = 'folder-card';
      card.innerHTML = `${icon('folder')}<span class="folder-card-text"><span class="folder-card-name"></span><span class="folder-card-sub">${escHtml(LEVEL_LABEL[f.userLevel] || '')}</span></span>`;
      card.querySelector('.folder-card-name').textContent = f.name;
      card.title = f.name;
      card.addEventListener('click', () => loadFolder(f.id));
      grid.appendChild(card);
    }
    scroll.appendChild(sec);
  }

  if (items.length) {
    const sec = document.createElement('div');
    sec.className = 'section';
    sec.innerHTML = `<div class="section-title">${items.length === 1 ? '1 Eintrag' : `${items.length} Einträge`}</div>`;
    sec.appendChild(buildItemsTable(items));
    scroll.appendChild(sec);
  }

  if (node.userLevel === 'admin' && !node.isRoot && !q) renderFolderPermPanel(node.id);
}

function buildItemsTable(items) {
  const wrap = document.createElement('div');
  wrap.className = 'table-wrap';
  const table = document.createElement('table');
  table.innerHTML = '<thead><tr><th>Bezeichnung</th><th>Benutzername</th><th>Passwort</th><th>Zugriff</th><th>Zuletzt geändert</th><th></th></tr></thead>';
  const tbody = document.createElement('tbody');

  for (const item of items) {
    const tr = document.createElement('tr');
    tr.className = 'entry-row' + (item.id === state.selectedItemId ? ' selected' : '');
    tr.dataset.itemId = item.id;
    const h = healthKey(item);
    const modDate = item.modified_at ? new Date(item.modified_at).toLocaleDateString('de-DE', { dateStyle: 'medium' }) : '—';

    tr.innerHTML = `
      <td><div class="entry-name"><span class="health ${h}" title="${escHtml(HEALTH_LABEL[h])}"></span><span></span></div></td>
      <td><div class="cell-with-copy"><span class="value mono"></span></div></td>
      <td><div class="cell-with-copy"><span class="dots">••••••</span></div></td>
      <td>${levelTag(item.userLevel)}</td>
      <td class="cell-date">${escHtml(modDate)}</td>
      <td><div class="row-actions"></div></td>`;
    tr.querySelector('.entry-name span:last-child').textContent = item.name;
    tr.querySelector('.value').textContent = item.username || '—';

    const [userCell, pwCell] = tr.querySelectorAll('.cell-with-copy');
    if (item.username) userCell.appendChild(iconButton('copy', 'Benutzername kopieren', () => copyText(item.username, 'Benutzername kopiert')));
    pwCell.appendChild(iconButton('copy', 'Passwort kopieren', () => copyPasswordInline(item.id)));

    const actions = tr.querySelector('.row-actions');
    actions.appendChild(iconButton('eye', 'Passwort anzeigen', () => revealSecret(item.id, 'password', item.name)));
    if (['write', 'admin'].includes(item.userLevel)) {
      actions.appendChild(iconButton('pencil', 'Bearbeiten', () => openEditItem(item)));
    }

    tr.addEventListener('click', () => selectItem(item));
    if (['write', 'admin'].includes(item.userLevel)) {
      tr.addEventListener('dblclick', () => openEditItem(item));
    }
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  wrap.appendChild(table);
  return wrap;
}

function refreshFolder() {
  if (state.folderId) return loadFolder(state.folderId);
}

// ─── FOLDER MODAL ───────────────────────────────────────────────────────────

function openCreateFolder(parentId) {
  const parent = findNodeInTree(state.treeData, parentId);
  state.folderModalMode = 'create';
  state.folderModalParentId = parentId;
  $('folderModalTitle').textContent = 'Neuer Ordner';
  $('folderModalSave').textContent = 'Ordner anlegen';
  $('folderModalHint').textContent = parent ? `Wird in „${parent.name}“ angelegt.` : '';
  $('folderName').value = '';
  clearFlash('folderModalFlash');
  openModal('folderModal');
  setTimeout(() => $('folderName').focus(), 50);
}

function openRenameFolder(id, currentName) {
  state.folderModalMode = 'rename';
  state.folderModalTargetId = id;
  $('folderModalTitle').textContent = 'Ordner umbenennen';
  $('folderModalSave').textContent = 'Namen speichern';
  $('folderModalHint').textContent = '';
  $('folderName').value = currentName;
  clearFlash('folderModalFlash');
  openModal('folderModal');
  setTimeout(() => $('folderName').select(), 50);
}

async function saveFolderModal() {
  const name = $('folderName').value.trim();
  if (!name) return showFlash('folderModalFlash', 'Bitte einen Ordnernamen angeben.', 'error');

  const res = state.folderModalMode === 'create'
    ? await api('/api/folders', { method: 'POST', body: { name, parentId: state.folderModalParentId } })
    : await api(`/api/folders/${state.folderModalTargetId}`, { method: 'PUT', body: { name } });
  if (!res.ok) return showFlash('folderModalFlash', res.data.error || 'Etwas ist schiefgelaufen.', 'error');

  closeModal('folderModal');
  await loadTree();
  if (state.folderModalMode === 'create') {
    showToast('Ordner angelegt');
    await loadFolder(state.folderModalParentId);
  } else {
    showToast('Ordner umbenannt');
    await refreshFolder();
  }
}

async function deleteFolder(id, name) {
  const ok = await askConfirm({
    title: `„${name}“ löschen?`,
    text: 'Der Ordner und sein gesamter Inhalt (Unterordner und Einträge) werden gelöscht. Das lässt sich nicht rückgängig machen.',
    confirm: 'Ordner löschen',
  });
  if (!ok) return;
  const res = await api(`/api/folders/${id}`, { method: 'DELETE' });
  if (!res.ok) { showToast(res.data.error || 'Ordner konnte nicht gelöscht werden', 'error'); return; }
  showToast('Ordner gelöscht');
  const parentId = state.treeParent[id];
  const wasOpen = state.folderId === id || isInside(state.folderId, id);
  await loadTree();
  if (wasOpen) {
    if (parentId) await loadFolder(parentId);
    else resetContent();
  } else {
    await refreshFolder();
  }
}

function isInside(folderId, ancestorId) {
  let cur = state.treeParent[folderId];
  while (cur) { if (cur === ancestorId) return true; cur = state.treeParent[cur]; }
  return false;
}

function resetContent() {
  state.folderId = null;
  $('contentActions').hidden = true;
  $('breadcrumb').innerHTML = '<span class="muted">Ordner auswählen, um loszulegen</span>';
  $('contentScroll').innerHTML = `<div class="empty-state">${icon('folder', 'i-lg')}<h3>Willkommen</h3><p>Links einen Ordner auswählen, um die darin gespeicherten Passwörter zu sehen.</p></div>`;
  clearDetailPanel();
}

// ─── ENTRY MODAL ────────────────────────────────────────────────────────────

function resetItemForm() {
  $('itemPassword').value = '';
  $('itemPassword').type = 'password';
  $('itemPassword').disabled = false;
  $('clearPassword').checked = false;
  $('itemNotes').value = '';
  hidePwFeedback();
  clearFlash('itemModalFlash');
}

function openCreateItem() {
  if (!state.folderId) return;
  state.itemModalMode = 'create';
  state.itemModalTargetId = null;
  state.itemNotesLoaded = true;
  resetItemForm();
  $('itemModalTitle').textContent = `Neuer Eintrag in „${state.folderName}“`;
  $('itemModalSave').textContent = 'Eintrag speichern';
  $('itemName').value = '';
  $('itemUsername').value = '';
  $('itemPasswordHint').hidden = true;
  $('clearPasswordRow').hidden = true;
  $('notesLocked').hidden = true;
  $('itemNotes').hidden = false;
  $('itemPermSection').hidden = true;
  openModal('itemModal');
  setTimeout(() => $('itemName').focus(), 50);
}

// Notes are NOT loaded here: reading them is an audited "notes viewed" event, so
// they are only fetched when the user asks (loadNotesForEdit). Until then the
// save request leaves notes out and the server keeps the existing ones.
function openEditItem(item) {
  state.itemModalMode = 'edit';
  state.itemModalTargetId = item.id;
  resetItemForm();
  $('itemModalTitle').textContent = 'Eintrag bearbeiten';
  $('itemModalSave').textContent = 'Änderungen speichern';
  $('itemName').value = item.name;
  $('itemUsername').value = item.username || '';
  $('itemPasswordHint').hidden = false;
  $('clearPasswordRow').hidden = !(item.password_strength && item.password_strength !== 'none');

  state.itemNotesLoaded = !item.has_notes;
  $('notesLocked').hidden = !item.has_notes;
  $('itemNotes').hidden = !!item.has_notes;

  $('itemPermSection').hidden = item.userLevel !== 'admin';
  openModal('itemModal');
  setTimeout(() => $('itemName').focus(), 50);
  if (item.userLevel === 'admin') refreshInlinePermList('item', item.id, 'itemPermInlineList');
}

async function loadNotesForEdit() {
  const { ok, data } = await api(`/api/items/${state.itemModalTargetId}/notes`);
  if (!ok) return showFlash('itemModalFlash', data.error || 'Notizen konnten nicht geladen werden.', 'error');
  $('itemNotes').value = data.notes || '';
  state.itemNotesLoaded = true;
  $('notesLocked').hidden = true;
  $('itemNotes').hidden = false;
  $('itemNotes').focus();
}

function onClearPasswordChange() {
  const clear = $('clearPassword').checked;
  $('itemPassword').disabled = clear;
  if (clear) { $('itemPassword').value = ''; hidePwFeedback(); }
}

async function saveItemModal() {
  const name = $('itemName').value.trim();
  if (!name) return showFlash('itemModalFlash', 'Bitte eine Bezeichnung angeben.', 'error');

  const body = { name, username: $('itemUsername').value.trim() };
  if ($('clearPassword').checked) body.clearPassword = true;
  else body.password = $('itemPassword').value;
  if (state.itemNotesLoaded) body.notes = $('itemNotes').value;

  const res = state.itemModalMode === 'create'
    ? await api(`/api/folders/${state.folderId}/items`, { method: 'POST', body })
    : await api(`/api/items/${state.itemModalTargetId}`, { method: 'PUT', body });
  if (!res.ok) return showFlash('itemModalFlash', res.data.error || 'Etwas ist schiefgelaufen.', 'error');

  closeModal('itemModal');
  showToast(state.itemModalMode === 'create' ? 'Eintrag gespeichert' : 'Änderungen gespeichert');
  const keep = state.itemModalMode === 'edit' ? state.itemModalTargetId : res.data.id;
  await refreshFolder();
  const fresh = state.items.find(i => i.id === keep);
  if (fresh) selectItem(fresh);
}

async function deleteItem(id, name) {
  const ok = await askConfirm({
    title: `„${name}“ löschen?`,
    text: 'Der Eintrag wird mit Passwort und Notizen gelöscht. Das lässt sich nicht rückgängig machen.',
    confirm: 'Eintrag löschen',
  });
  if (!ok) return;
  const res = await api(`/api/items/${id}`, { method: 'DELETE' });
  if (!res.ok) { showToast(res.data.error || 'Eintrag konnte nicht gelöscht werden', 'error'); return; }
  showToast('Eintrag gelöscht');
  if (state.selectedItemId === id) clearDetailPanel();
  refreshFolder();
}

// ─── REVEAL ─────────────────────────────────────────────────────────────────

async function revealSecret(id, type, itemName) {
  const { ok, data } = await api(`/api/items/${id}/${type}`);
  if (!ok) { showToast(data.error || 'Keine Berechtigung zum Anzeigen', 'error'); return; }
  const value = data[type] || '';

  if (state.revealTimer) clearInterval(state.revealTimer);
  $('revealModalTitle').textContent = `${type === 'password' ? 'Passwort' : 'Notizen'}: ${itemName}`;
  $('revealText').textContent = value || (type === 'password' ? 'Kein Passwort gespeichert.' : 'Keine Notizen.');
  openModal('revealModal');

  let secs = 30;
  const tick = () => { $('revealCountdown').textContent = `Wird in ${secs} s automatisch ausgeblendet`; };
  tick();
  state.revealTimer = setInterval(() => {
    secs--;
    if (secs <= 0) closeReveal(); else tick();
  }, 1000);
}

function closeReveal() {
  if (state.revealTimer) { clearInterval(state.revealTimer); state.revealTimer = null; }
  $('revealText').textContent = '';
  closeModal('revealModal');
}

function copyReveal() {
  copyText($('revealText').textContent, 'Kopiert');
}

// ─── PERMISSIONS ────────────────────────────────────────────────────────────

let _selectedSubject = '';
let _searchTimer = null;

function permEndpoint(type, id) {
  return type === 'folder' ? `/api/folders/${id}/permissions` : `/api/items/${id}/permissions`;
}

function cnFromDN(dn) {
  const m = /^CN=([^,]+)/i.exec(dn || '');
  return m ? m[1] : dn;
}

function buildPermRow(p, removable) {
  const row = document.createElement('div');
  row.className = 'perm-row';
  const isEveryone = p.subject === '*';
  const name = isEveryone ? 'Alle' : (p.subject_type === 'group' ? cnFromDN(p.subject) : p.subject);
  const sub = isEveryone ? 'Alle angemeldeten Benutzer' : (p.subject_type === 'group' ? `Gruppe · ${p.subject}` : 'Person');
  row.innerHTML = `<span data-icon="${isEveryone || p.subject_type === 'group' ? 'users' : 'key'}"></span>
    <div class="perm-who"><span class="perm-who-name"></span><span class="perm-who-sub"></span></div>${levelTag(p.level)}`;
  row.querySelector('.perm-who-name').textContent = name;
  row.querySelector('.perm-who-sub').textContent = sub;
  row.querySelector('.perm-who-sub').title = sub;
  hydrateIcons(row);
  if (removable) {
    row.appendChild(iconButton('x', 'Zugriff entziehen', () => removePermission(p.subject_type, p.subject), 'danger'));
  }
  return row;
}

async function openPerms(resourceType, resourceId, name) {
  state.permResourceType = resourceType;
  state.permResourceId = resourceId;
  $('permModalTitle').textContent = `Wer hat Zugriff auf „${name}“`;
  $('permSubjectType').value = 'group';
  onPermTypeChange();
  clearFlash('permModalFlash');
  await refreshPermList();
  openModal('permModal');
}

async function refreshPermList() {
  const { ok, data } = await api(permEndpoint(state.permResourceType, state.permResourceId));
  const list = $('permList');
  list.innerHTML = '';
  if (!ok) { list.innerHTML = '<span class="perm-empty">Zugriffsliste konnte nicht geladen werden.</span>'; return; }
  if (!data.permissions || data.permissions.length === 0) {
    list.innerHTML = `<span class="perm-empty">Hier ist niemand eingetragen, daher gilt der Zugriff des ${state.permResourceType === 'item' ? 'Ordners' : 'übergeordneten Ordners'}.</span>`;
    return;
  }
  for (const p of data.permissions) list.appendChild(buildPermRow(p, true));
}

async function addPermission() {
  let subjectType = $('permSubjectType').value;
  let subject = _selectedSubject || $('permSubject').value.trim();
  const level = $('permLevel').value;

  if (subjectType === 'everyone') { subjectType = 'group'; subject = '*'; }
  if (!subject) return showFlash('permModalFlash', 'Namen suchen und aus der Liste auswählen.', 'error');

  const res = await api(permEndpoint(state.permResourceType, state.permResourceId), {
    method: 'POST', body: { subjectType, subject, level },
  });
  if (!res.ok) return showFlash('permModalFlash', res.data.error || 'Etwas ist schiefgelaufen.', 'error');
  $('permSubject').value = '';
  _selectedSubject = '';
  clearFlash('permModalFlash');
  await refreshPermList();
  afterPermChange();
}

async function removePermission(subjectType, subject) {
  await api(permEndpoint(state.permResourceType, state.permResourceId), {
    method: 'DELETE', body: { subjectType, subject },
  });
  await refreshPermList();
  afterPermChange();
}

function afterPermChange() {
  if (state.permResourceType === 'folder') loadTree().then(refreshFolder);
  else refreshFolder();
}

function onPermTypeChange() {
  const type = $('permSubjectType').value;
  const inp = $('permSubject');
  _selectedSubject = '';
  hideSuggestions();
  inp.value = '';
  inp.disabled = type === 'everyone';
  inp.placeholder = type === 'everyone' ? 'Alle, die sich anmelden können'
    : type === 'group' ? 'Gruppenname eingeben' : 'Name oder Benutzername eingeben';
}

function onPermSubjectInput() {
  _selectedSubject = '';
  clearTimeout(_searchTimer);
  const q = $('permSubject').value.trim();
  if (q.length < 2) { hideSuggestions(); return; }
  const type = $('permSubjectType').value;
  if (type === 'everyone') return;
  setSuggestionStatus('Suche …');
  _searchTimer = setTimeout(() => doLdapSearch(type, q), 350);
}

function setSuggestionStatus(text, isError) {
  const box = $('permSuggestions');
  box.innerHTML = '';
  const div = document.createElement('div');
  div.className = 'sug-status' + (isError ? ' error' : '');
  div.textContent = text;
  box.appendChild(div);
  box.classList.remove('hidden');
}

async function doLdapSearch(type, q) {
  try {
    const { ok, data } = await api(`/api/ldap/${type === 'group' ? 'groups' : 'users'}?q=${encodeURIComponent(q)}`);
    if (!ok) throw new Error();
    renderSuggestions(type, data.results || []);
  } catch {
    setSuggestionStatus('Die Suche funktioniert gerade nicht. Ist das Verzeichnis erreichbar?', true);
  }
}

function renderSuggestions(type, results) {
  if (!results.length) { setSuggestionStatus('Keine Treffer'); return; }
  const box = $('permSuggestions');
  box.innerHTML = '';
  for (const r of results) {
    const div = document.createElement('div');
    div.className = 'sug-item';
    div.innerHTML = '<div class="sug-name"></div><div class="sug-sub"></div>';
    const name = type === 'group' ? r.name : r.displayName;
    const sub = type === 'group' ? r.dn : [r.username, r.mail].filter(Boolean).join(' · ');
    div.querySelector('.sug-name').textContent = name;
    div.querySelector('.sug-sub').textContent = sub;
    div.addEventListener('mousedown', (e) => {
      e.preventDefault();
      selectSubject(type === 'group' ? r.dn : r.username, name);
    });
    box.appendChild(div);
  }
  box.classList.remove('hidden');
}

function selectSubject(value, label) {
  _selectedSubject = value;
  $('permSubject').value = label;
  hideSuggestions();
}

function hideSuggestions() { $('permSuggestions').classList.add('hidden'); }

document.addEventListener('click', (e) => {
  if (!e.target.closest('#permSuggestions') && e.target.id !== 'permSubject') hideSuggestions();
});

async function renderFolderPermPanel(folderId) {
  const panel = document.createElement('div');
  panel.className = 'access-panel';
  panel.innerHTML = `<div class="access-panel-head"><h4>Wer hat Zugriff auf diesen Ordner</h4></div>
    <div class="perm-list" id="folderPermInlineList"><span class="perm-empty">Wird geladen …</span></div>`;
  const manage = document.createElement('button');
  manage.className = 'btn btn-secondary btn-sm';
  manage.innerHTML = `${icon('users')}Verwalten`;
  manage.addEventListener('click', () => openPerms('folder', folderId, state.folderName));
  panel.querySelector('.access-panel-head').appendChild(manage);
  $('contentScroll').appendChild(panel);
  await refreshInlinePermList('folder', folderId, 'folderPermInlineList');
}

async function refreshInlinePermList(resourceType, resourceId, listElId) {
  const list = $(listElId);
  if (!list) return;
  const { ok, data } = await api(permEndpoint(resourceType, resourceId));
  if (!ok) { list.innerHTML = '<span class="perm-empty">Zugriffsliste konnte nicht geladen werden.</span>'; return; }
  list.innerHTML = '';
  if (!data.permissions || !data.permissions.length) {
    list.innerHTML = `<span class="perm-empty">Wie beim ${resourceType === 'item' ? 'Ordner' : 'übergeordneten Ordner'}.</span>`;
    return;
  }
  for (const p of data.permissions) list.appendChild(buildPermRow(p, false));
}

function openItemPermsFromModal() {
  const id = state.itemModalTargetId;
  const name = $('itemName').value || 'diesen Eintrag';
  closeModal('itemModal');
  openPerms('item', id, name);
}

// ─── PASSWORD FEEDBACK & GENERATOR ──────────────────────────────────────────

let _pwDupTimer = null;

function onPasswordInput() {
  const pw = $('itemPassword').value;
  clearTimeout(_pwDupTimer);
  if (!pw) { hidePwFeedback(); return; }
  renderPwComplexity(pw);
  $('pwDupMsg').innerHTML = '';
  _pwDupTimer = setTimeout(() => checkPasswordDuplicate(pw), 700);
}

function analyzeComplexity(pw) {
  const out = { level: 'ok', score: 0, msgs: [] };
  if (pw.length < 8) {
    out.msgs.push({ c: 'danger', t: 'Zu kurz: mindestens 8 Zeichen, besser 12 oder mehr.' });
    out.level = 'danger';
  } else if (pw.length < 12) {
    out.msgs.push({ c: 'warn', t: 'Länger ist sicherer: 12 Zeichen oder mehr sind besser.' });
    out.level = 'warn';
  }
  const missing = [];
  if (!/[A-Z]/.test(pw)) missing.push('Großbuchstaben');
  if (!/[a-z]/.test(pw)) missing.push('Kleinbuchstaben');
  if (!/[0-9]/.test(pw)) missing.push('Ziffern');
  if (!/[^A-Za-z0-9]/.test(pw)) missing.push('Sonderzeichen');
  if (missing.length >= 3) {
    out.msgs.push({ c: 'danger', t: `Leicht zu erraten. Bitte ${missing.join(', ')} ergänzen.` });
    out.level = 'danger';
  } else if (missing.length > 0) {
    out.msgs.push({ c: 'warn', t: `Mit ${missing.join(' und ')} wäre es stärker.` });
    if (out.level === 'ok') out.level = 'warn';
  }
  if (!out.msgs.length) out.msgs.push({ c: 'ok', t: 'Starkes Passwort.' });

  let s = 0;
  if (pw.length >= 8) s += 20;
  if (pw.length >= 12) s += 15;
  if (pw.length >= 16) s += 10;
  if (/[A-Z]/.test(pw)) s += 15;
  if (/[a-z]/.test(pw)) s += 10;
  if (/[0-9]/.test(pw)) s += 15;
  if (/[^A-Za-z0-9]/.test(pw)) s += 15;
  out.score = Math.min(s, 100);
  return out;
}

function renderPwComplexity(pw) {
  const { level, score, msgs } = analyzeComplexity(pw);
  const bar = $('pwStrengthBar');
  bar.style.width = score + '%';
  bar.className = `meter-bar ${level}`;
  $('pwStrengthMsgs').innerHTML = msgs.map(m => `<span class="fb-${m.c}">${escHtml(m.t)}</span>`).join('');
  $('pwFeedback').hidden = false;
}

async function checkPasswordDuplicate(pw) {
  try {
    const body = { password: pw };
    if (state.itemModalMode === 'edit' && state.itemModalTargetId) body.excludeId = state.itemModalTargetId;
    const { ok, data } = await api('/api/items/check-password', { method: 'POST', body });
    if (!ok || $('itemPassword').value !== pw) return;
    const el = $('pwDupMsg');
    if (!data.count) { el.innerHTML = ''; return; }
    el.innerHTML = data.count === 1
      ? '<span class="fb-warn">Dieses Passwort wird bereits in einem anderen Eintrag verwendet. Ein eigenes Passwort ist sicherer.</span>'
      : `<span class="fb-danger">Dieses Passwort wird in ${data.count} anderen Einträgen verwendet. Wird eines bekannt, sind alle betroffen.</span>`;
  } catch { /* network error: no hint */ }
}

function hidePwFeedback() {
  clearTimeout(_pwDupTimer);
  $('pwFeedback').hidden = true;
  $('pwStrengthBar').style.width = '0';
  $('pwStrengthMsgs').innerHTML = '';
  $('pwDupMsg').innerHTML = '';
}

// 20 random characters, unbiased (rejection sampling)
function generatePassword() {
  const charset = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()-_=+[]{}|;:,.<>?';
  const limit = 256 - (256 % charset.length);
  let pw = '';
  while (pw.length < 20) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    for (const b of bytes) {
      if (b < limit && pw.length < 20) pw += charset[b % charset.length];
    }
  }
  $('clearPassword').checked = false;
  onClearPasswordChange();
  const input = $('itemPassword');
  input.value = pw;
  input.type = 'text';
  onPasswordInput();
}

function togglePw(inputId, btn) {
  const input = $(inputId);
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  btn.innerHTML = icon(show ? 'eyeOff' : 'eye');
  btn.setAttribute('aria-label', show ? 'Passwort verbergen' : 'Passwort anzeigen');
}

// ─── DETAIL PANEL ───────────────────────────────────────────────────────────

function selectItem(item) {
  state.selectedItemId = item.id;
  state.selectedItem = item;
  document.querySelectorAll('.entry-row').forEach(r => {
    r.classList.toggle('selected', r.dataset.itemId === item.id);
  });
  renderDetailPanel(item);
  history.replaceState(null, '', '#item/' + item.id);
}

function clearDetailPanel() {
  state.selectedItemId = null;
  state.selectedItem = null;
  $('detailEmpty').hidden = false;
  $('detailContent').hidden = true;
  if (location.hash) history.replaceState(null, '', location.pathname);
}

function renderDetailPanel(item) {
  $('detailEmpty').hidden = true;
  $('detailContent').hidden = false;

  const h = healthKey(item);
  $('detailTitle').innerHTML = `<span class="health ${h}"></span><span></span>`;
  $('detailTitle').lastChild.textContent = item.name;
  $('detailUsername').textContent = item.username || 'Kein Benutzername';
  $('detailCopyUser').hidden = !item.username;
  $('detailHealth').className = `health-text ${h}`;
  $('detailHealth').textContent = HEALTH_LABEL[h];
  $('detailNotesState').textContent = item.has_notes ? 'Vorhanden, verborgen' : 'Keine';
  $('detailNotesBtn').hidden = !item.has_notes;

  const fmt = (iso, by) => iso
    ? `${new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })} von ${by}`
    : '—';
  $('detailModified').textContent = fmt(item.modified_at, item.modified_by);
  $('detailCreated').textContent = fmt(item.created_at, item.created_by);

  const btns = $('detailBtns');
  btns.innerHTML = '';
  const add = (iconName, label, onClick, cls = 'btn-quiet') => {
    const b = document.createElement('button');
    b.className = `btn btn-sm ${cls}`;
    b.innerHTML = `${icon(iconName)}${escHtml(label)}`;
    b.addEventListener('click', onClick);
    btns.appendChild(b);
    return b;
  };
  const canWrite = ['write', 'admin'].includes(item.userLevel);
  if (canWrite) add('pencil', 'Bearbeiten', () => openEditItem(item), 'btn-secondary');
  const linkBtn = add('link', 'Link kopieren', () => {
    navigator.clipboard.writeText(location.origin + location.pathname + '#item/' + item.id)
      .then(() => showToast('Link kopiert. Öffnen kann ihn nur, wer Zugriff hat.'))
      .catch(() => showToast('Link konnte nicht kopiert werden', 'error'));
  });
  linkBtn.title = 'Direktlink zu diesem Eintrag kopieren';
  if (item.userLevel === 'admin') {
    add('users', 'Zugriff', () => openPerms('item', item.id, item.name));
    add('clock', 'Verlauf', () => openAuditLog('item', item.id, item.name));
  }
  if (canWrite) add('trash', 'Löschen', () => deleteItem(item.id, item.name), 'btn-danger-quiet');
}

function copyUsernameFromDetail() {
  if (state.selectedItem?.username) copyText(state.selectedItem.username, 'Benutzername kopiert');
}
function copyPasswordFromDetail() {
  if (state.selectedItem) copyPasswordInline(state.selectedItem.id);
}
function revealPasswordFromDetail() {
  if (state.selectedItem) revealSecret(state.selectedItem.id, 'password', state.selectedItem.name);
}
function revealNotesFromDetail() {
  if (state.selectedItem) revealSecret(state.selectedItem.id, 'notes', state.selectedItem.name);
}

// ─── COPY, TOAST, CONFIRM ───────────────────────────────────────────────────

async function copyPasswordInline(id) {
  const { ok, data } = await api(`/api/items/${id}/password`);
  if (!ok) { showToast(data.error || 'Passwort konnte nicht kopiert werden', 'error'); return; }
  if (!data.password) { showToast('Dieser Eintrag hat kein Passwort', 'error'); return; }
  copyText(data.password, 'Passwort kopiert');
}

// message: the toast shown on success, e.g. 'Passwort kopiert'
function copyText(text, message) {
  if (text === undefined || text === null) return;
  navigator.clipboard.writeText(text)
    .then(() => showToast(message))
    .catch(() => showToast('Kopieren ist in diesem Browser nicht möglich', 'error'));
}

let _toastTimer = null;
function showToast(msg, type) {
  const el = $('toast');
  el.textContent = msg;
  el.className = 'toast show' + (type === 'error' ? ' toast-error' : '');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => { el.className = 'toast'; }, 2600);
}

function askConfirm({ title, text, confirm = 'Löschen' }) {
  return new Promise((resolve) => {
    $('confirmTitle').textContent = title;
    $('confirmText').textContent = text;
    $('confirmOk').textContent = confirm;
    openModal('confirmModal');
    setTimeout(() => $('confirmCancel').focus(), 50);
    const done = (result) => {
      $('confirmOk').onclick = null;
      $('confirmCancel').onclick = null;
      state.confirmResolve = null;
      closeModal('confirmModal');
      resolve(result);
    };
    state.confirmResolve = done;
    $('confirmOk').onclick = () => done(true);
    $('confirmCancel').onclick = () => done(false);
  });
}

// ─── MODALS & KEYBOARD ──────────────────────────────────────────────────────

function openModal(id) { $(id).classList.remove('hidden'); }
function closeModal(id) { $(id).classList.add('hidden'); }

function closeTopModal() {
  if (!$('confirmModal').classList.contains('hidden')) { state.confirmResolve?.(false); return; }
  if (!$('revealModal').classList.contains('hidden')) { closeReveal(); return; }
  document.querySelectorAll('.modal-backdrop:not(.hidden)').forEach(m => closeModal(m.id));
}

document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
  backdrop.addEventListener('click', (e) => {
    if (e.target !== backdrop) return;
    if (backdrop.id === 'revealModal') closeReveal();
    else if (backdrop.id === 'confirmModal') state.confirmResolve?.(false);
    else closeModal(backdrop.id);
  });
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeTopModal(); return; }
  if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA' && e.target.tagName !== 'BUTTON') {
    if (!$('folderModal').classList.contains('hidden')) saveFolderModal();
    else if (!$('itemModal').classList.contains('hidden')) saveItemModal();
  }
});

function showFlash(id, msg, type) {
  const el = $(id);
  el.className = `flash ${type}`;
  el.textContent = msg;
}
function clearFlash(id) {
  const el = $(id);
  el.className = 'flash';
  el.textContent = '';
}

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// ─── THEME ──────────────────────────────────────────────────────────────────

function toggleTheme() {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('theme', next);
  updateThemeIcon();
}

function updateThemeIcon() {
  const btn = $('theme-btn');
  if (!btn) return;
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  btn.innerHTML = icon(dark ? 'sun' : 'moon');
  btn.title = dark ? 'Helles Design' : 'Dunkles Design';
}

// ─── ACTIVITY LOG ───────────────────────────────────────────────────────────

const AUDIT_ACTIONS = {
  reveal_password: { label: 'Passwort angezeigt',  css: 'audit-reveal',  icon: 'eye' },
  reveal_notes:    { label: 'Notizen angezeigt',   css: 'audit-reveal',  icon: 'note' },
  create_item:     { label: 'Eintrag angelegt',    css: 'audit-create',  icon: 'plus' },
  edit_item:       { label: 'Eintrag geändert',    css: 'audit-edit',    icon: 'pencil' },
  delete_item:     { label: 'Eintrag gelöscht',    css: 'audit-delete',  icon: 'trash' },
  create_folder:   { label: 'Ordner angelegt',     css: 'audit-create',  icon: 'folderPlus' },
  rename_folder:   { label: 'Ordner umbenannt',    css: 'audit-edit',    icon: 'pencil' },
  delete_folder:   { label: 'Ordner gelöscht',     css: 'audit-delete',  icon: 'trash' },
  perm_set:        { label: 'Zugriff vergeben',    css: 'audit-access',  icon: 'users' },
  perm_remove:     { label: 'Zugriff entzogen',    css: 'audit-access',  icon: 'users' },
  login:           { label: 'Angemeldet',          css: 'audit-session', icon: 'login' },
  logout:          { label: 'Abgemeldet',          css: 'audit-session', icon: 'logout' },
  login_failed:    { label: 'Anmeldung fehlgeschlagen', css: 'audit-alert', icon: 'alert' },
  login_locked:    { label: 'Anmeldung gesperrt (zu viele Versuche)', css: 'audit-alert', icon: 'lock' },
  login_denied:    { label: 'Anmeldung abgelehnt', css: 'audit-alert',   icon: 'alert' },
  login_error:     { label: 'Anmeldefehler',       css: 'audit-alert',   icon: 'alert' },
  login_emergency: { label: 'Notfall-Anmeldung',   css: 'audit-alert',   icon: 'key' },
};

async function openAuditLog(mode, id, name) {
  state.auditMode = mode || 'full';
  state.auditItemId = id || null;
  state.auditOffset = 0;
  state.auditEntries = [];
  $('auditModalTitle').textContent = mode === 'item' ? `Verlauf von „${name}“` : 'Aktivität';
  $('auditFilterRow').hidden = mode === 'item';
  $('auditFilter').value = '';
  $('auditBody').innerHTML = '';
  openModal('auditModal');
  await fetchAuditEntries();
}

async function fetchAuditEntries() {
  $('auditLoading').hidden = false;
  $('auditEmpty').hidden = true;
  $('auditBody').innerHTML = '';
  const url = state.auditMode === 'item'
    ? `/api/audit/item/${state.auditItemId}`
    : `/api/audit?limit=${state.auditLimit}&offset=${state.auditOffset}`;
  try {
    const { ok, data } = await api(url);
    $('auditLoading').hidden = true;
    if (!ok) {
      $('auditEmpty').textContent = data.error || 'Keine Berechtigung für diese Aktivitäten.';
      $('auditEmpty').hidden = false;
      return;
    }
    state.auditEntries = data.entries || [];
    state.auditTotal = data.total ?? state.auditEntries.length;
    $('auditScope').textContent = data.scope === 'items'
      ? 'Angezeigt werden Aktivitäten zu Einträgen mit Vollzugriff.'
      : '';
  } catch {
    $('auditLoading').hidden = true;
    $('auditEmpty').textContent = 'Aktivitätsprotokoll konnte nicht geladen werden.';
    $('auditEmpty').hidden = false;
    return;
  }
  renderAuditEntries();
}

function renderAuditEntries() {
  const filter = $('auditFilter').value;
  const entries = filter ? state.auditEntries.filter(e => e.action === filter) : state.auditEntries;
  const tbody = $('auditBody');
  tbody.innerHTML = '';

  $('auditEmpty').hidden = entries.length > 0;
  if (!entries.length) $('auditEmpty').textContent = filter ? 'Auf dieser Seite passt nichts zum Filter.' : 'Noch keine Aktivitäten.';

  for (const e of entries) {
    const tr = document.createElement('tr');
    const when = new Date(e.timestamp).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
    const meta = AUDIT_ACTIONS[e.action] || { label: e.action, css: '', icon: 'activity' };
    tr.innerHTML = `
      <td class="cell-date">${escHtml(when)}</td>
      <td><strong>${escHtml(e.actor)}</strong></td>
      <td><span class="audit-what ${meta.css}">${icon(meta.icon)}${escHtml(meta.label)}</span></td>
      <td class="audit-resource"><div title="${escHtml(e.resource_name || '')}">${escHtml(e.resource_name || (e.resource_id ? 'Gelöscht oder unbekannt' : '—'))}</div>${e.details ? `<div class="audit-details" title="${escHtml(e.details)}">${escHtml(e.details)}</div>` : ''}</td>
      <td class="muted mono">${escHtml(e.ip || '—')}</td>`;
    tbody.appendChild(tr);
  }

  if (state.auditMode === 'full') {
    const end = state.auditOffset + state.auditEntries.length;
    $('auditPageInfo').textContent = state.auditTotal
      ? `${state.auditOffset + 1}–${end} von ${state.auditTotal}` : '';
    $('auditPrevBtn').disabled = state.auditOffset === 0;
    $('auditNextBtn').disabled = end >= state.auditTotal;
  } else {
    $('auditPageInfo').textContent = `${entries.length} ${entries.length === 1 ? 'Ereignis' : 'Ereignisse'}`;
    $('auditPrevBtn').disabled = true;
    $('auditNextBtn').disabled = true;
  }
  $('auditCount').textContent = filter ? `${entries.length} angezeigt` : '';
}

async function auditPrev() {
  if (state.auditOffset === 0) return;
  state.auditOffset = Math.max(0, state.auditOffset - state.auditLimit);
  await fetchAuditEntries();
}

async function auditNext() {
  state.auditOffset += state.auditLimit;
  await fetchAuditEntries();
}

// ─── DEEP LINKS ─────────────────────────────────────────────────────────────

async function navigateToItem(itemId) {
  try {
    const { ok, data } = await api('/api/items/' + itemId);
    if (!ok || !data.item) { showToast('Dieser Eintrag existiert nicht oder ist nicht freigegeben', 'error'); return; }
    if (!findNodeInTree(state.treeData, data.item.folder_id)) return;
    await loadFolder(data.item.folder_id);
    const item = state.items.find(i => i.id === itemId);
    if (!item) return;
    selectItem(item);
    document.querySelector(`tr[data-item-id="${CSS.escape(itemId)}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch (e) {
    console.warn('[deeplink]', e);
  }
}

// ─── MOBILE ─────────────────────────────────────────────────────────────────

function toggleMobileTree() {
  const open = !document.querySelector('.sidebar').classList.contains('mobile-open');
  document.querySelector('.sidebar').classList.toggle('mobile-open', open);
  $('treeOverlay').classList.toggle('visible', open);
}

function closeMobileTree() {
  document.querySelector('.sidebar').classList.remove('mobile-open');
  $('treeOverlay').classList.remove('visible');
}

// ─── INIT ───────────────────────────────────────────────────────────────────

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

hydrateIcons();
updateThemeIcon();
loadTree().then(() => {
  const m = location.hash.match(/^#item\/([0-9a-f-]{36})$/i);
  if (m) navigateToItem(m[1]);
  else if (state.treeData.length === 1) loadFolder(state.treeData[0].id);
});
