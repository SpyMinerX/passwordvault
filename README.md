# PasswordVault

A self-hosted shared password vault for Active Directory / LDAP environments. Passwords and notes are AES-256-GCM encrypted at rest. Access is controlled per folder and entry, tied to AD users and groups (nested groups included).

## Requirements

- Docker + Docker Compose
- An Active Directory / LDAP server reachable from the container
- A 64-hex-character `MASTER_KEY`. Generate one with:
  ```
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```

## Quick start

```powershell
cp .env.example .env   # fill in required values (see below)
docker compose up --build -d
docker compose logs -f
```

The app listens on `HOST_PORT` (default `3000`). Put it behind a reverse proxy (nginx, Traefik) for HTTPS and set `TRUST_PROXY=true`.

## Environment variables

| Variable | Required | Notes |
|---|---|---|
| `SESSION_SECRET` | ✅ | 64 hex chars |
| `MASTER_KEY` | ✅ | 64 hex chars. Changing it makes existing data unreadable; use the rotation script instead |
| `LDAP_URL` | ✅ | `ldaps://dc.corp.com:636` |
| `LDAP_BIND_DN` | ✅ | Service account DN |
| `LDAP_BIND_CREDENTIALS` | ✅ | Service account password |
| `LDAP_SEARCH_BASE` | ✅ | `OU=Users,DC=corp,DC=com` |
| `LDAP_SEARCH_FILTER` | optional | Default: `(sAMAccountName={{username}})` |
| `LDAP_ALLOWED_GROUP` | optional | Only members of this group DN may sign in (exact match, nested membership counts) |
| `LDAP_GROUP_SEARCH_BASE` | optional | Base for the nested-group lookup at sign-in. Default: the `DC=…` part of `LDAP_SEARCH_BASE` |
| `GLOBAL_ADMIN` | optional | Username or group DN with full control everywhere and the full activity log |
| `EMERGENCY_PASSWORD` | optional | Non-LDAP fallback sign-in (any username) |
| `ROOT_FOLDER_NAME` | optional | Name of the root folder (default: `FFManching`) |
| `DB_PATH` | optional | SQLite database path (default: `./data/passwords.db`; `/data/passwords.db` in Docker) |
| `HOST_PORT` | optional | Host port to bind (default: `3000`) |
| `TRUST_PROXY` | optional | `true` behind a reverse proxy. **Default is off.** See below |

### `TRUST_PROXY`

Set `TRUST_PROXY=true` only when a reverse proxy terminates HTTPS in front of the app. It then:
- marks the session cookie `Secure` (the proxy must send `X-Forwarded-Proto: https`, or sign-in will not stick), and
- takes the client IP from `X-Forwarded-For` for the activity log and login rate limiting.

**Behind a proxy it must be `true`.** Otherwise every request seems to come from the proxy's IP, so 5 failed logins by anyone lock sign-in for everyone for 15 minutes. Without a proxy, leave it `false`, so clients cannot fake their IP with that header.

## Sign-in

- Users sign in with their AD account. At sign-in the app looks up **all** their groups, including nested ones (AD `LDAP_MATCHING_RULE_IN_CHAIN`). If that lookup fails, sign-in is refused rather than continuing with a partial list.
- **Rate limiting:** 5 failed attempts within 15 minutes from the same IP *or* for the same username pause sign-in for that IP or username for 15 minutes. Emergency-password attempts count too. Counters live in memory and reset when the app restarts.
- Sessions are stored in the SQLite database, so a restart does not sign anyone out. They last 8 hours.
- The emergency password (`EMERGENCY_PASSWORD`) works even when LDAP is down, and grants full control everywhere. Every use is logged.

## Permissions

Access levels, shown in the (German) app in plain words:

| Level | Shown as | Allows |
|---|---|---|
| `read` | Kann ansehen | See entries, view and copy passwords and notes |
| `write` | Kann bearbeiten | Also add, change and delete entries and folders |
| `admin` | Vollzugriff | Also manage who has access, and see the entry's history |
| `hide` | Kein Zugriff | Hides the folder or entry, even if a parent folder grants access |

- Entries inherit from their folder; folders inherit up the tree. If a folder or entry has its own access list and you are not on it, you have no access, regardless of parent folders.
- `Everyone` (`*`) matches all signed-in users. The root folder starts with *Alle: Kann bearbeiten*.
- A folder you can access is shown even if its parent is hidden from you. It appears under the nearest folder you can see.
- Deleting a folder needs *Kann bearbeiten* on the folder **and** on every subfolder and entry inside it, so nobody can wipe content they cannot change or see. The root folder cannot be renamed or deleted.
- `GLOBAL_ADMIN` and emergency sign-ins have full control everywhere.

## Activity log

Records sign-ins (including failed, blocked and emergency ones), sign-outs, passwords and notes viewed, entries and folders added, changed or deleted, and access changes.

- The global admin (and emergency sign-ins) see everything.
- Everyone else sees only events for entries they have *Vollzugriff* on. Events for deleted entries, folders and sign-ins are only visible to the global admin.
- Opening an entry for editing does not reveal its notes. They are loaded, and logged, only when you click *Notizen anzeigen*.

## Duplicate passwords

The app warns when a password is reused, but only counts entries **you can see**. Without that limit, guessing passwords against the warning would reveal what is stored in entries hidden from you.

## Backups

The app snapshots the database at startup and then every 24 hours into `backups/` next to the database (`/data/backups` in Docker), keeping the newest 14. Snapshots use SQLite `VACUUM INTO`, so they are consistent while the app runs.

Backups are encrypted with the same `MASTER_KEY` and **useless without it**. Keep a copy of the key somewhere safe, separate from the backups. To copy backups out of Docker:

```powershell
docker compose cp passwordmanager:/data/backups ./backups
```

To restore: stop the app, replace `passwords.db` in the volume with a backup file (and remove any `passwords.db-wal` / `passwords.db-shm` next to it), then start the app.

## Rotating `MASTER_KEY`

```powershell
docker compose stop passwordmanager
docker compose run --rm -e NEW_MASTER_KEY=<new 64 hex key> passwordmanager node --experimental-sqlite scripts/rotate-master-key.js
# put the new key into .env as MASTER_KEY
docker compose up -d
```

The script snapshots the database first and re-encrypts everything in one transaction. If any entry cannot be decrypted with the current key, nothing is changed.

## Health check

`GET /healthz` returns `{"ok":true}` without sign-in. The Docker image uses it as its `HEALTHCHECK`.

## Development

```powershell
npm install
npm run dev    # node --watch --experimental-sqlite src/server.js
npm test       # node:test suite: permissions, login, rate limiting, audit, backups
```

`--experimental-sqlite` is required on Node 22 (the app uses the built-in `node:sqlite`). It is already set in `package.json` and the Dockerfile.

CI (`.github/workflows/ci.yml`) runs the tests and a `linux/amd64` Docker build on every push.

## Operational notes

- **TLS verification is disabled** for LDAP (`rejectUnauthorized: false`), which suits internal AD with self-signed certificates.
- Group membership is read at sign-in. Removing someone from an AD group takes effect at their next sign-in (at most 8 hours).
