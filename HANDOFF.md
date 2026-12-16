# PasswordVault — Session Handoff

## What This Is

A self-hosted shared password vault built with Node.js 22 + Express, deployed via Docker. LDAP/AD users share a vault structured as a folder tree. Passwords and notes are AES-256-GCM encrypted at rest. Access is controlled by a per-folder/per-entry ACL tied to AD users and groups (nested groups included). User-facing docs live in `README.md`; this file is for whoever works on the code next.

---

## File Structure

```
passwordvault/
├── Dockerfile                ← node:22-alpine, HEALTHCHECK on /healthz
├── docker-compose.yml
├── .env.example
├── .github/workflows/ci.yml  ← npm test + linux/amd64 docker build
├── scripts/
│   └── rotate-master-key.js  ← re-encrypt everything with a new MASTER_KEY
├── test/                     ← node:test suite (npm test)
│   ├── helpers.js            ← temp DB, fake LDAP strategy, cookie client
│   ├── unit.test.js          ← crypto, rate limiter, nested groups, backups, sessions
│   ├── api.test.js           ← permissions, tree, dup check, audit scope, delete rules
│   └── login.test.js         ← lockout, returnTo, login/logout audit
└── src/
    ├── server.js             ← startup: initDb, backups, listen
    ├── app.js                ← createApp(): helmet, sessions, passport, routes, /healthz
    ├── config.js             ← env validation, frozen config
    ├── auth.js               ← passport-ldapauth + buildUser() (nested groups, allowed group)
    ├── ldap.js               ← ldapts: group/user search, getNestedGroupDns()
    ├── middleware.js         ← resolvePermission, checkPermission, isGlobalAdmin, hasFullAccess
    ├── crypto.js             ← AES-256-GCM + HMAC; key-explicit variants for the rotation script
    ├── db.js                 ← node:sqlite schema, migrations, cached prepared statements
    ├── session-store.js      ← express-session store on the `sessions` table
    ├── ratelimit.js          ← in-memory login limiter (5 fails / 15 min / 15 min lock)
    ├── backup.js             ← VACUUM INTO snapshots, keep newest 14, daily
    ├── audit.js              ← logAudit(), describePermission()
    ├── routes/               ← auth, folders, items, ldap, audit
    ├── views/                ← app.ejs, login.ejs (markup only)
    └── public/
        ├── css/app.css, css/login.css
        ├── js/app.js         ← the whole client app
        ├── js/login.js, js/theme-init.js
        ├── js/debug.js       ← console helpers, only sent to GLOBAL_ADMIN
        └── manifest.json, sw.js, icons/
```

---

## Key Decisions & How Things Work

### Database: `node:sqlite` (built-in)
- `DatabaseSync`, started with `--experimental-sqlite` (package.json scripts and Dockerfile CMD). Chosen because `better-sqlite3` failed to build via node-gyp on a Windows UNC path.
- Migrations in `runMigrations()` are tracked in `schema_version`: v2 adds the `hide` level, v3 adds `password_hmac`/`password_strength`, and v4 adds the `sessions` table and `audit_log.details`.
- `stmts()` caches prepared statements per DB handle; `initDb()`/`closeDb()` reset the cache.
- `COUNT(*)` results go through `Number()`.

### Encryption: `src/crypto.js`
- `MASTER_KEY`: 64 hex chars. Per-field random 12-byte IV; stored as base64(16-byte tag + ciphertext).
- `password_hmac` = HMAC-SHA256(MASTER_KEY, password), used for duplicate detection without decrypting.
- `encryptWith/decryptWith/hmacWith(key, …)` take an explicit key; `scripts/rotate-master-key.js` uses them.

### Auth: `src/auth.js` + `src/routes/auth.js`
- After the LDAP bind succeeds, `buildUser()` runs `getNestedGroupDns()` (AD `member:1.2.840.113556.1.4.1941:=<userDN>` under `LDAP_GROUP_SEARCH_BASE`, default: the domain root of `LDAP_SEARCH_BASE`). Direct and nested DNs are merged into `memberOf`. **If the lookup fails, sign-in is refused** (`error=groups`).
- `LDAP_ALLOWED_GROUP` is an exact, case-insensitive DN match against the merged list.
- Rate limiting (`ratelimit.js`) is checked before the emergency password. LDAP "invalid credentials" and failed emergency attempts count; connection errors and group refusals do not. Success clears the username counter only, never the IP counter.
- `returnTo` must be a same-origin path (`//host` and `/\host` are rejected). The login page passes `#item/<uuid>` deep links along as `returnHash`.
- Sessions: `SqliteSessionStore`, 8 h, `httpOnly`, `sameSite: lax`, `Secure` when `TRUST_PROXY=true`.

### Permission System: `src/middleware.js`
`resolvePermission(user, type, id)`:
1. Emergency or GLOBAL_ADMIN → `'admin'`
2. Explicit ACL entries on the resource → `hide` wins, else the highest matching level, else `null`
3. No entries → inherit: entry → folder → parent → … → root → `null`

- Wildcard `*` is stored as `subject_type='group', subject='*'`. The `'everyone'` subject_type in the CHECK constraint is unused.
- Folder tree (`routes/folders.js buildTree`): hidden folders are skipped, but their visible descendants are lifted into the hidden folder's place. Nodes carry `isRoot`.
- Folder delete needs `write` on the folder **and** on every descendant folder and entry (`canWriteEverythingBelow`).
- Duplicate checks (`/api/items/check-password`, `isDuplicate` in listings) only count entries the user can see (`countVisibleWithHmac`).

### Activity log: `src/audit.js` + `routes/audit.js`
- Actions: `reveal_password`, `reveal_notes`, `create/edit/delete_item`, `create/rename/delete_folder`, `perm_set`, `perm_remove`, `login`, `logout`, `login_failed`, `login_locked`, `login_denied`, `login_error`, `login_emergency`. `details` holds the extra text (e.g. `Person alice → Vollzugriff`).
- `GET /api/audit`: global admin or emergency sign-ins get everything (`scope: 'all'`). Everyone else gets entries for *existing* entries they administer (`scope: 'items'`).
- The edit dialog does not fetch notes. They are fetched (and logged as `reveal_notes`) only when the user clicks "Notizen anzeigen"; until then the PUT omits `notes` and the server keeps the stored ones.

### Frontend: `src/public/js/app.js`
- Plain script, no build step. Dynamic markup uses DOM APIs or `escHtml()` plus `addEventListener`. **Do not** build inline `onclick="…'${data}'…"` handlers: the old `escAttr` did exactly that and allowed stored XSS through entry usernames.
- Static markup in `app.ejs` still uses `onclick="fn()"` calling globals, so CSP keeps `'unsafe-inline'` for scripts. Removing it means moving those to listeners too.
- Icons are inline SVG (`ICONS` / `icon()`); `<span data-icon="…">` placeholders in the template are replaced on load.
- The UI is in German (`lang="de"`, dates in `de-DE`). Levels are shown as Kann ansehen / Kann bearbeiten / Vollzugriff / Kein Zugriff. API error messages and activity-log `details` are German too; the console helpers in debug.js stay English.

### Root folder
- `parent_id IS NULL`; seeded idempotently with `*: write`; cannot be renamed, deleted or have its ACL changed (`guardRootFolder`). `window.__debug` (debug.js, global admin only) can delete root folders through `DELETE /api/folders/debug/root/:id`.

### Backups: `src/backup.js`
- `scheduleBackups()` at startup and every 24 h → `<dirname(DB_PATH)>/backups/passwords-<ISO>.db`, keeps 14.

---

## Things to Watch Out For

1. **`TRUST_PROXY` defaults to off.** Behind a proxy it must be `true`, or all users share the proxy IP and one person's failed logins lock everyone out. With it on, the proxy must send `X-Forwarded-Proto: https`, or the Secure cookie is never set.
2. **`--experimental-sqlite` is mandatory** on Node 22.
3. **MASTER_KEY is forever**: use `scripts/rotate-master-key.js` with the app stopped.
4. **LDAP TLS verification is off** (`rejectUnauthorized: false`) in `auth.js` and `ldap.js`.
5. **Rate-limit state is in memory.** One container only; a restart clears it.
6. **The activity log for non-admins resolves permissions for every entry** (`adminItemIds`). Fine for thousands of entries; cache it if the vault gets much bigger.

---

## What Could Be Needed Next

- Search across all folders (the current search only filters the open folder)
- Bulk import (CSV / KeePass / Bitwarden) and export
- Password history per entry
- Idle-timeout sign-out
- Moving entries and folders between folders
- URL and TOTP fields on entries
- Drop `'unsafe-inline'` from the CSP (move the remaining template `onclick`s to listeners)
