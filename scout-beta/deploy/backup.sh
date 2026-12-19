#!/bin/sh
# Daily consistent SQLite backup (VACUUM INTO), keeps 30 days. Run as the service user, e.g.
#   0 4 * * * volleyscout /opt/volleyscout/scout-beta/deploy/backup.sh
set -eu
DB="${SCOUT_DB:-/var/lib/volleyscout/scout.sqlite}"
DIR="${SCOUT_BACKUP_DIR:-/var/backups/volleyscout}"
KEEP_DAYS="${SCOUT_BACKUP_DAYS:-30}"
umask 077
mkdir -p "$DIR"
TARGET="$DIR/scout-$(date +%Y%m%d-%H%M%S).sqlite"
SCOUT_DB="$DB" node --disable-warning=ExperimentalWarning "$(dirname "$0")/../server/server.cjs" backup "$TARGET"
find "$DIR" -name 'scout-*.sqlite' -type f -mtime +"$KEEP_DAYS" -delete
