'use strict';

// Console helpers for GLOBAL_ADMIN only (this file is only sent to global admins;
// the server checks again). Usage in the browser console:
//   __debug.listRootFolders()
//   __debug.deleteRootFolder('Name or id')  then  __debug.confirm()  within 10 s
window.__debug = (() => {
  let _pending = null;
  return {
    listRootFolders() {
      const roots = state.treeData.filter(n => n.isRoot);
      if (!roots.length) { console.log('[debug] No root folders in tree'); return; }
      console.table(roots.map(n => ({ name: n.name, id: n.id, yourLevel: n.userLevel })));
    },
    deleteRootFolder(nameOrId) {
      const node = state.treeData.find(n => n.isRoot && (n.id === nameOrId || n.name === nameOrId));
      if (!node) {
        console.warn('[debug] Root folder not found. Call __debug.listRootFolders() to see available ones.');
        return;
      }
      console.warn(
        `%c[debug] About to permanently delete root folder "${node.name}" (${node.id}) and ALL its contents.\n` +
        'Call __debug.confirm() within 10 seconds to proceed.',
        'color:#f59e0b;font-weight:bold'
      );
      _pending = { id: node.id, name: node.name, expires: Date.now() + 10000 };
    },
    async confirm() {
      if (!_pending || Date.now() > _pending.expires) {
        console.error('[debug] No pending deletion or confirmation window expired. Call deleteRootFolder() again.');
        _pending = null;
        return;
      }
      const { id, name } = _pending;
      _pending = null;
      const res = await fetch(`/api/folders/debug/root/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (res.ok) {
        console.log(`%c[debug] Root folder "${name}" deleted.`, 'color:#22c55e;font-weight:bold');
        if (state.folderId === id) resetContent();
        await loadTree();
      } else {
        console.error('[debug] Failed:', data.error);
      }
    },
  };
})();
