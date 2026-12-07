# VolleyScout isolated server (candidate)
Node.js 22.18+ with node:sqlite. No existing bot database is used. Provision accounts via stdin, not command-line password arguments. Run from repository root:
```sh
export SCOUT_DB=/absolute/private/volleyscout.sqlite
export SCOUT_ORIGIN=https://scout.example.org
export SCOUT_PORT=8879
# Supply a strong password on stdin through a secure local prompt.
node scout-beta/rebuild/server/service.cjs create-user analyst
node scout-beta/rebuild/server/service.cjs
# Consistent SQLite backup to a new private path:
node scout-beta/rebuild/server/service.cjs backup /absolute/private/backup.sqlite
```
Bind is loopback only. Terminate TLS at a dedicated reverse proxy, preserving the public Origin header. Create the private directory first; keep DB and backups outside web root, restrict filesystem permissions. Local HTTP is only for loopback tests using SCOUT_LOCAL_HTTP=1 and matching HTTP origin. Never expose this mode publicly.
API uses opaque HttpOnly Secure SameSite=Strict sessions (12 hours), origin/header checks, password scrypt, account-scoped immutable revisions, explicit compare-and-swap and consistent backups. No automatic registration. Optional session-scoped automatic backup (15 seconds, after explicit manual upload and separate opt-in); no multi-user merge or automatic download. The server requires the expected account as well as the expected revision. Conflicts stop auto backup; the local match stays writable. UI uploads after manual confirmation or explicit auto consent; downloads use the existing non-destructive recovery workflow. No video uploads. All revisions retained up to 2,000 versions or 512 MiB of payload per account; exhaustion rejects new copies without deleting old data. Configure operational retention, offsite backups, monitoring and independent security review before public launch. No production deployment authorized by this branch.
