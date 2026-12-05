#!/usr/bin/env bash
# BHW database service: installs/updates it on this droplet (telegram-channel-db).
# Vercel's /api/db forwards database requests here; this droplet is allowed by the database's
# Network Access list, so the list never needs to change.
#
#   Run as root:  bash setup-droplet.sh
#   Safe to run again (updates the code, keeps your key, certificate and settings).
#   Change settings later:  nano /opt/bhw-db/.env   then   systemctl restart bhw-db
set -euo pipefail

APP=/opt/bhw-db
PORT=8787

[ "$(id -u)" = 0 ] || { echo "Please run as root."; exit 1; }

echo "== 1/6 Node.js"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 18 ]; then
  apt-get update -qq && apt-get install -y -qq nodejs npm >/dev/null
fi
NODE=$(command -v node); echo "   $($NODE --version) at $NODE"
command -v npm >/dev/null || apt-get install -y -qq npm >/dev/null

echo "== 2/6 Service code in $APP"
mkdir -p "$APP"
cat > "$APP/db-server.mjs" <<'BHW_SERVER_EOF'
__SERVER_CODE__
BHW_SERVER_EOF
cat > "$APP/package.json" <<'EOF'
{ "name": "bhw-db-service", "private": true, "type": "module", "dependencies": { "pg": "^8.23.1" } }
EOF
(cd "$APP" && npm install --omit=dev --no-audit --no-fund --silent)

echo "== 3/6 Service user"
id -u bhwdb >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin bhwdb

echo "== 4/6 HTTPS certificate"
IP=$(curl -sf --max-time 3 http://169.254.169.254/metadata/v1/interfaces/public/0/ipv4/address || true)
[[ "$IP" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || IP=$(hostname -I | awk '{print $1}')
[[ "$IP" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "   Couldn't find this droplet's public IP."; exit 1; }
if [ ! -f "$APP/cert.pem" ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=bhw-db" \
    -addext "subjectAltName=IP:$IP" -keyout "$APP/key.pem" -out "$APP/cert.pem" 2>/dev/null
  echo "   created for $IP (valid 10 years)"
else
  echo "   keeping the existing certificate"
fi
chown bhwdb "$APP/key.pem"; chmod 600 "$APP/key.pem"; chmod 644 "$APP/cert.pem"

echo "== 5/6 Settings"
if [ ! -f "$APP/.env" ]; then
  echo "   Paste the database connection string (user doadmin, database telegram-channel-db)."
  echo "   Best: DigitalOcean > database > Connection Details > VPC network > Connection string,"
  echo "   with /defaultdb changed to /telegram-channel-db at the end."
  read -rp "   DATABASE_URL: " DBURL
  DBURL=$(printf '%s' "$DBURL" | tr -d '\r' | sed -e 's/^["'\'']//' -e 's/["'\'']$//')
  case "$DBURL" in postgres://*|postgresql://*) ;; *) echo "   That doesn't start with postgresql:// - run the script again."; exit 1;; esac
  KEY=$(openssl rand -hex 32)
  umask 077
  cat > "$APP/.env" <<EOF
DATABASE_URL=$DBURL
DB_SCHEMA=bhw
DB_PROXY_KEY=$KEY
TLS_CERT_FILE=$APP/cert.pem
TLS_KEY_FILE=$APP/key.pem
PORT=$PORT
EOF
  umask 022
else
  echo "   keeping $APP/.env"
fi
chmod 600 "$APP/.env"
KEY=$(grep '^DB_PROXY_KEY=' "$APP/.env" | cut -d= -f2-)

echo "== 6/6 Start the service"
cat > /etc/systemd/system/bhw-db.service <<EOF
[Unit]
Description=BHW database service (Vercel /api/db -> Postgres)
After=network-online.target
Wants=network-online.target

[Service]
EnvironmentFile=$APP/.env
ExecStart=$NODE $APP/db-server.mjs
User=bhwdb
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable bhw-db >/dev/null 2>&1
systemctl restart bhw-db
if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then ufw allow "$PORT/tcp" >/dev/null && echo "   opened port $PORT in ufw"; fi
sleep 2

echo
if ! systemctl is-active --quiet bhw-db; then
  echo "!! The service didn't start. Last log lines:"; journalctl -u bhw-db -n 20 --no-pager; exit 1
fi
PING=$(curl -sk --max-time 15 -H "Content-Type: application/json" -H "X-BHW-Proxy-Key: $KEY" -d '{"action":"ping"}' "https://127.0.0.1:$PORT/api/db" || true)
echo "Database test: $PING"
case "$PING" in *'"threads"'*) echo "   OK: the service can read your BHW threads." ;;
  *) echo "!! The service runs but can't use the database. Check DATABASE_URL in $APP/.env and that this droplet"
     echo "   is listed under the database's Network Access, then: systemctl restart bhw-db" ;; esac

echo
echo "================ Add these 3 in Vercel > Settings > Environment Variables ================"
echo "DB_PROXY_URL"
echo "https://$IP:$PORT"
echo
echo "DB_PROXY_KEY"
echo "$KEY"
echo
echo "DB_PROXY_CERT   (copy all lines, including BEGIN and END)"
cat "$APP/cert.pem"
echo "=========================================================================================="
echo "Then redeploy on Vercel. Status: systemctl status bhw-db   Logs: journalctl -u bhw-db -f"
