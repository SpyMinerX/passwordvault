'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, loggedIn, client } = require('./helpers');

const FINANCE = 'CN=Finance,OU=Groups,DC=corp,DC=com';
let boss, alice, bob, carol, rootId;

before(async () => {
  console.log = () => {};
  await start();
  [boss, alice, bob, carol] = await Promise.all(['boss', 'alice', 'bob', 'carol'].map(loggedIn));
  rootId = (await boss.get('/api/folders/tree')).body.tree[0].id;
});
after(stop);

async function mkFolder(c, parentId, name) {
  const r = await c.post('/api/folders', { json: { name, parentId } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
}
async function mkItem(c, folderId, name, password, notes) {
  const r = await c.post(`/api/folders/${folderId}/items`, { json: { name, username: 'u', password, notes } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
}
const grant = (c, type, id, subjectType, subject, level) =>
  c.post(`/api/${type === 'folder' ? 'folders' : 'items'}/${id}/permissions`, { json: { subjectType, subject, level } });

test('health check needs no login', async () => {
  const r = await client().get('/healthz');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true });
});

test('sessions are stored in SQLite', async () => {
  const { getDb } = require('../src/db');
  assert.ok(Number(getDb().prepare('SELECT COUNT(*) c FROM sessions').get().c) >= 4);
});

test('a folder granted inside a hidden parent is still shown in the tree', async () => {
  const hidden = await mkFolder(boss, rootId, 'FinanceOnly');
  assert.equal((await grant(boss, 'folder', hidden, 'group', FINANCE, 'write')).status, 201);
  const inner = await mkFolder(boss, hidden, 'BobsCorner');
  assert.equal((await grant(boss, 'folder', inner, 'user', 'bob', 'read')).status, 201);

  const tree = (await bob.get('/api/folders/tree')).body.tree;
  const root = tree.find(n => n.id === rootId);
  assert.ok(!root.children.some(n => n.id === hidden), 'hidden parent not shown');
  const lifted = root.children.find(n => n.id === inner);
  assert.ok(lifted, 'granted child lifted under the root');
  assert.equal(lifted.userLevel, 'read');
  assert.equal(lifted.isRoot, false);
  assert.equal((await bob.get(`/api/folders/${inner}/items`)).status, 200);
});

test('duplicate check only counts items the user can see', async () => {
  const secret = await mkFolder(boss, rootId, 'Secret');
  await grant(boss, 'folder', secret, 'user', 'boss', 'admin');
  await mkItem(boss, secret, 'hidden-dup', 'Same-Pass-123!');
  const open = await mkItem(carol, rootId, 'visible', 'Same-Pass-123!');

  const r1 = await carol.post('/api/items/check-password', { json: { password: 'Same-Pass-123!' } });
  assert.equal(r1.body.count, 1, 'only carol\'s own visible item');
  const r2 = await carol.post('/api/items/check-password', { json: { password: 'Same-Pass-123!', excludeId: open } });
  assert.equal(r2.body.count, 0);
  const r3 = await boss.post('/api/items/check-password', { json: { password: 'Same-Pass-123!' } });
  assert.equal(r3.body.count, 2);

  const listed = (await carol.get(`/api/folders/${rootId}/items`)).body.items.find(i => i.id === open);
  assert.equal(listed.isDuplicate, false, 'twin is invisible to carol');
  const listedBoss = (await boss.get(`/api/folders/${rootId}/items`)).body.items.find(i => i.id === open);
  assert.equal(listedBoss.isDuplicate, true);
});

test('write can delete a folder, but not one holding things the user cannot write', async () => {
  const f = await mkFolder(carol, rootId, 'Deletable');
  await mkItem(carol, f, 'x', 'p');
  assert.equal((await carol.del(`/api/folders/${f}`)).status, 200);

  const g = await mkFolder(carol, rootId, 'HasLocked');
  const locked = await mkItem(boss, g, 'locked', 'p');
  await grant(boss, 'item', locked, 'user', 'boss', 'admin');
  const r = await carol.del(`/api/folders/${g}`);
  assert.equal(r.status, 403);
  assert.match(r.body.error, /ohne Bearbeitungsrecht/);

  const h = await mkFolder(carol, rootId, 'HasReadOnlySub');
  const sub = await mkFolder(carol, h, 'ro');
  await grant(boss, 'folder', sub, 'group', '*', 'read');
  assert.equal((await carol.del(`/api/folders/${h}`)).status, 403);
});

test('root folder still cannot be deleted', async () => {
  assert.equal((await carol.del(`/api/folders/${rootId}`)).status, 403);
});

test('edit can remove a password; blank keeps it; omitted notes are kept', async () => {
  const id = await mkItem(carol, rootId, 'clearme', 'Keep-Me-123!', 'my notes');
  let r = await carol.put(`/api/items/${id}`, { json: { name: 'clearme', password: '' } });
  assert.equal(r.status, 200);
  assert.equal((await carol.get(`/api/items/${id}/password`)).body.password, 'Keep-Me-123!');
  assert.equal((await carol.get(`/api/items/${id}/notes`)).body.notes, 'my notes');

  r = await carol.put(`/api/items/${id}`, { json: { name: 'clearme', clearPassword: true } });
  assert.equal(r.status, 200);
  assert.equal((await carol.get(`/api/items/${id}/password`)).body.password, '');
  const meta = (await carol.get(`/api/items/${id}`)).body.item;
  assert.equal(meta.password_strength, 'none');
  assert.equal(meta.has_notes, true);
});

test('permission changes are audited', async () => {
  const id = await mkItem(boss, rootId, 'perm-audited', 'p');
  await grant(boss, 'item', id, 'user', 'alice', 'admin');
  await boss.del(`/api/items/${id}/permissions`, { json: { subjectType: 'user', subject: 'alice' } });
  const { entries } = (await boss.get(`/api/audit/item/${id}`)).body;
  const actions = entries.map(e => e.action);
  assert.ok(actions.includes('perm_set'));
  assert.ok(actions.includes('perm_remove'));
  assert.equal(entries.find(e => e.action === 'perm_set').details, 'Person alice → Vollzugriff');
});

test('audit log: global admin sees everything, others only items they administer', async () => {
  const mine = await mkItem(boss, rootId, 'alice-admin-item', 'p');
  await grant(boss, 'item', mine, 'user', 'alice', 'admin');
  await alice.get(`/api/items/${mine}/password`);

  const full = (await boss.get('/api/audit?limit=500')).body;
  assert.equal(full.scope, 'all');
  assert.ok(full.entries.some(e => e.action === 'login'), 'logins visible to global admin');
  assert.ok(full.entries.some(e => e.resource_type === 'folder'));

  const own = (await alice.get('/api/audit?limit=500')).body;
  assert.equal(own.scope, 'items');
  assert.ok(own.entries.length > 0);
  assert.ok(own.entries.every(e => e.resource_type === 'item' && e.resource_id === mine),
    'alice only sees entries for the item she administers');
  assert.equal(own.total, own.entries.length);

  const none = (await bob.get('/api/audit')).body;
  assert.equal(none.total, 0);
});

test('audit entries for deleted items are only visible to the global admin', async () => {
  const id = await mkItem(boss, rootId, 'to-delete', 'p');
  await grant(boss, 'item', id, 'user', 'alice', 'admin');
  assert.equal((await alice.del(`/api/items/${id}`)).status, 200);
  const own = (await alice.get('/api/audit?limit=500')).body;
  assert.ok(!own.entries.some(e => e.resource_id === id));
  const full = (await boss.get('/api/audit?limit=500')).body;
  assert.ok(full.entries.some(e => e.resource_id === id && e.action === 'delete_item'));
});

test('app page loads the external script and stylesheet', async () => {
  const r = await carol.get('/app');
  assert.equal(r.status, 200);
  assert.match(r.body, /<script src="\/js\/app\.js"/);
  assert.match(r.body, /<link rel="stylesheet" href="\/css\/app\.css"/);
  assert.doesNotMatch(r.body, /\/js\/debug\.js/, 'debug helpers not sent to non-admins');
  assert.match((await boss.get('/app')).body, /\/js\/debug\.js/);
});
