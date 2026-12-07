#!/usr/bin/env bash
# Daily backup of ALL databases in your DigitalOcean cluster to Backblaze B2
# (telegram-channel-db, defaultdb, bhw_db and any database added later; each in its own folder).
#
#   Run once on the droplet as root:  bash setup-backup.sh
#   It asks for your Backblaze key and bucket, installs a daily timer (02:30 India time),
#   and runs the first backup straight away. Safe to run again (keeps your settings).
#
#   Later:  backup now        systemctl start db-backup
#           see the log       tail -50 /var/log/db-backup.log
#           next run          systemctl list-timers db-backup.timer
#           change settings   nano /opt/db-backup/backup.env
set -euo pipefail

DIR=/opt/db-backup
[ "$(id -u)" = 0 ] || { echo "Please run as root."; exit 1; }

echo "== 1/4 Tools"
command -v rclone >/dev/null || { apt-get update -qq && apt-get install -y -qq rclone >/dev/null; }
PG_BIN=/usr/lib/postgresql/18/bin
if [ ! -x "$PG_BIN/pg_dump" ]; then
  apt-get install -y -qq postgresql-common >/dev/null
  /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y >/dev/null
  apt-get install -y -qq postgresql-client-18 >/dev/null
fi
echo "   rclone $(rclone version | head -1 | awk '{print $2}'), pg_dump $($PG_BIN/pg_dump --version | awk '{print $3}')"

echo "== 2/4 Settings"
mkdir -p "$DIR/files"
chmod 700 "$DIR"
if [ ! -f "$DIR/backup.env" ]; then
  DBURL=""
  [ -f /opt/bhw-db/.env ] && DBURL=$(grep '^DATABASE_URL=' /opt/bhw-db/.env | cut -d= -f2- || true)
  if [ -n "$DBURL" ]; then
    echo "   using the database address from /opt/bhw-db/.env"
  else
    read -rp "   DATABASE_URL (user doadmin, any database, ?sslmode=require): " DBURL
  fi
  echo "   Backblaze: create an Application Key for your bucket (B2 Cloud Storage > Application Keys > Add a New Application Key,"
  echo "   allow access to that bucket, Read and Write). Paste its values:"
  read -rp "   keyID: " B2_KEY_ID
  read -rp "   applicationKey: " B2_APP_KEY
  read -rp "   Bucket name: " B2_BUCKET
  read -rp "   Keep backups for how many days? [30]: " KEEP_DAYS
  KEEP_DAYS=${KEEP_DAYS:-30}
  umask 077
  cat > "$DIR/backup.env" <<EOF
DATABASE_URL=$(printf '%s' "$DBURL" | tr -d '\r')
B2_KEY_ID=$(printf '%s' "$B2_KEY_ID" | tr -d '\r ')
B2_APP_KEY=$(printf '%s' "$B2_APP_KEY" | tr -d '\r ')
B2_BUCKET=$(printf '%s' "$B2_BUCKET" | tr -d '\r ')
B2_FOLDER=digitalocean-databases
KEEP_DAYS=$KEEP_DAYS
EOF
  umask 022
else
  echo "   keeping $DIR/backup.env"
fi
chmod 600 "$DIR/backup.env"

echo "== 3/4 Backup script"
cat > "$DIR/backup.sh" <<'BACKUP_EOF'
#!/usr/bin/env bash
# One backup run: finds EVERY database in the cluster, and for each one:
# dump -> check it can be read -> upload to Backblaze B2. Then removes backups older than KEEP_DAYS.
set -uo pipefail
DIR=/opt/db-backup
PG_BIN=/usr/lib/postgresql/18/bin
set -a; . "$DIR/backup.env"; set +a

export RCLONE_CONFIG_B2_TYPE="${RCLONE_TEST_TYPE:-b2}"
export RCLONE_CONFIG_B2_ACCOUNT="$B2_KEY_ID"
export RCLONE_CONFIG_B2_KEY="$B2_APP_KEY"
export RCLONE_CONFIG_B2_HARD_DELETE=true

log() { echo "$(TZ=Asia/Kolkata date '+%Y-%m-%d %H:%M:%S IST') $*"; }

# same server and login as DATABASE_URL, different database name
url_for() { printf '%s' "$DATABASE_URL" | sed -E "s#^([^/]*//[^/]*/)[^?]*#\1$1#"; }

STAMP=$(TZ=Asia/Kolkata date +%Y-%m-%d_%H%M)
MONTH=$(TZ=Asia/Kolkata date +%Y/%m)
ROOT="b2:$B2_BUCKET/${B2_FOLDER:-digitalocean-databases}"
FAILED=0

DBS=$("$PG_BIN/psql" "$(url_for defaultdb)" -XAtc "select datname from pg_database where not datistemplate and datallowconn and datname not like '\_%' order by 1") || {
  log "ERROR: couldn't list the databases (check DATABASE_URL and the database's Network Access)"; exit 1; }
log "backup started: $(echo $DBS | tr ' ' ',')"

for DB in $DBS; do
  FILE="$DIR/files/${DB}_${STAMP}.dump"
  if "$PG_BIN/pg_dump" "$(url_for "$DB")" --format=custom --compress=6 --no-owner --no-privileges --file="$FILE.part" 2> "$DIR/last-error.txt" \
     && "$PG_BIN/pg_restore" --list "$FILE.part" > /dev/null 2>> "$DIR/last-error.txt"; then
    TABLES=$("$PG_BIN/pg_restore" --list "$FILE.part" | grep -c "TABLE DATA" || true)
    mv "$FILE.part" "$FILE"
    if rclone copyto "$FILE" "$ROOT/$DB/$MONTH/$(basename "$FILE")" --retries 5 --low-level-retries 10 2>> "$DIR/last-error.txt"; then
      log "$DB: OK ($(du -h "$FILE" | cut -f1), $TABLES tables) -> $ROOT/$DB/$MONTH/"
    else
      log "$DB: ERROR uploading to B2: $(tail -2 "$DIR/last-error.txt" | tr '\n' ' ')"; FAILED=1
    fi
  else
    log "$DB: ERROR making the backup: $(tail -2 "$DIR/last-error.txt" | tr '\n' ' ')"; FAILED=1
    rm -f "$FILE.part"
  fi
done

# database users and settings (without passwords), so the cluster can be rebuilt
if "$PG_BIN/pg_dumpall" --dbname="$(url_for defaultdb)" --globals-only --no-role-passwords -f "$DIR/files/_roles_${STAMP}.sql" 2>/dev/null; then
  rclone copyto "$DIR/files/_roles_${STAMP}.sql" "$ROOT/_roles/$MONTH/_roles_${STAMP}.sql" --retries 5 2>/dev/null && log "users/roles list: OK"
fi

rclone delete "$ROOT" --min-age "${KEEP_DAYS:-30}d" 2>/dev/null || log "warning: couldn't remove old backups from B2"
find "$DIR/files" -type f -mtime +2 -delete                 # keep only the last 3 days on the droplet
find "$DIR/files" -name '*.part' -mmin +600 -delete
if [ "$FAILED" = 0 ]; then log "done: all databases backed up (B2 keeps ${KEEP_DAYS:-30} days)"; else log "done WITH ERRORS (see above)"; exit 1; fi
BACKUP_EOF
chmod 700 "$DIR/backup.sh"

echo "== 4/4 Daily timer"
cat > /etc/systemd/system/db-backup.service <<EOF
[Unit]
Description=Backup all DigitalOcean databases to Backblaze B2
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/bin/bash -c '$DIR/backup.sh >> /var/log/db-backup.log 2>&1'
Nice=10
EOF
cat > /etc/systemd/system/db-backup.timer <<'EOF'
[Unit]
Description=Daily database backup at 02:30 India time

[Timer]
OnCalendar=*-*-* 02:30:00 Asia/Kolkata
Persistent=true
RandomizedDelaySec=300

[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now db-backup.timer >/dev/null 2>&1
echo "   next run: $(systemctl list-timers db-backup.timer --no-pager | sed -n 2p | awk '{print $1, $2, $3, $4}')"

echo
echo "Running the first backup now (a few minutes)..."
if systemctl start db-backup.service; then
  tail -8 /var/log/db-backup.log
  echo
  echo "OK: backups run every day at 02:30 India time. Check them in Backblaze > Buckets > Browse Files."
else
  echo "!! The first backup failed. Last log lines:"
  tail -20 /var/log/db-backup.log
  echo "Fix the setting (nano $DIR/backup.env), then: systemctl start db-backup"
  exit 1
fi
