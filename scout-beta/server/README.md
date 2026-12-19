# Scout API (isolated candidate)
 
This service is separate from the Telegram bot and the static Scout PWA. No existing production service needs to be changed for testing.
 
## Run on a test host
- Node 22.13 or newer, persistent private SQLite directory, dedicated HTTPS hostname terminating TLS at a reverse proxy.
- Set `SCOUT_DB` to an absolute path outside any served directory and `SCOUT_PUBLIC_ORIGIN` to the exact public HTTPS origin (without trailing slash). `PORT` defaults to 8787; the API binds only to loopback.
- Provision each account locally: `node scout-beta/server/server.cjs create-user andrey`. Supply a unique password (12–128 characters) on standard input from a secure prompt or password manager, ending input with EOF. Do not put credentials in the repository or command-line arguments.
- Account administration: `list-users`, `reset-password <login>` (stdin; signs out all sessions), `disable-user`, `enable-user`, `revoke-sessions`, `backup <file>` (consistent `VACUUM INTO` copy). Users change their own password and can sign out everywhere from the cloud panel. Behind the reverse proxy set `SCOUT_TRUST_PROXY=1`; a login is locked for 15 minutes after 10 failures.
- Ready-made systemd, nginx, Docker and backup files and the deployment acceptance checklist: `scout-beta/deploy/DEPLOY.md`.
- Start `node scout-beta/server/server.cjs`. Reverse proxy only the dedicated hostname to that loopback service. Keep the database and WAL files private; use SQLite-aware backups. HTTP is allowed only for localhost tests. No deployment is performed by this branch; see `scout-beta/deploy/` for the deployment kit.
 
## Workflow
Open the Library → Cloud copies → check server → sign in. Save a confirmed match as a new cloud copy. A linked copy can be updated by its owner only if the expected server revision still matches. Open a copy on another device explicitly; the currently open local match is archived first. If two devices change the same cloud revision, the second is rejected without replacing its local data. Choose a separate copy or explicitly open the remote version after reviewing. Offline scoring remains independent.
 
Cloud payload includes match, draft, team names and colors, but not account credentials, device-only undo history, archives, video or team library. Undo history is persisted locally and in full emergency packages. Optional auto-upload sends the latest confirmed local state when a linked match is dirty and the user is authenticated. It retries after reconnect, never automatically pulls remote changes, and persists a conflict pause if another device updated the same revision. Simultaneous collaborative editing is not supported. The page must be open for auto-upload; no service-worker background upload is claimed.
 
## Checks
`node --test scout-beta/server/server.test.cjs scout-beta/server/accounts.test.cjs`
 
`node scout-beta/server/cloud-browser.test.cjs` and `node scout-beta/server/accounts-browser.test.cjs` (Playwright/Chromium installed)
 
Before release: configure and test TLS, account recovery and operator provisioning, backup and restore, reverse-proxy rate limiting, real iPhone/iPad acceptance, and review all conflict scenarios. The local demo must remain usable without server connectivity.
