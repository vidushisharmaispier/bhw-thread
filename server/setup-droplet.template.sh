#!/usr/bin/env bash
# BHW database service: installs/updates it on this droplet (telegram-channel-db).
# Vercel's /api/db forwards database requests here; this droplet is allowed by the database's
# Network Access list, so the list never needs to change.
#
#   Run as root:  bash setup-droplet.sh
#   With the TG Ad Assistant extension's key:  TG_EXT_KEY=<key from db-api.js> bash setup-droplet.sh
#   Safe to run again (updates the code, keeps your key, certificate and settings).
#   Change settings later:  nano /opt/bhw-db/.env   then   systemctl restart bhw-db
set -euo pipefail

APP=/opt/bhw-db
PORT=8787

[ "$(id -u)" = 0 ] || { echo "Please run as root."; exit 1; }

echo "== 1/8 Node.js"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 18 ]; then
  apt-get update -qq && apt-get install -y -qq nodejs npm >/dev/null
fi
NODE=$(command -v node); echo "   $($NODE --version) at $NODE"
command -v npm >/dev/null || apt-get install -y -qq npm >/dev/null

echo "== 2/8 Service code in $APP"
mkdir -p "$APP"
cat > "$APP/db-server.mjs" <<'BHW_SERVER_EOF'
__SERVER_CODE__
BHW_SERVER_EOF
cat > "$APP/tg_functions.sql" <<'BHW_SQL_EOF'
__TG_SQL__
BHW_SQL_EOF
cat > "$APP/package.json" <<'EOF'
{ "name": "bhw-db-service", "private": true, "type": "module", "dependencies": { "pg": "^8.23.1" } }
EOF
(cd "$APP" && npm install --omit=dev --no-audit --no-fund --silent)

echo "== 3/8 Service user"
id -u bhwdb >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin bhwdb

echo "== 4/8 HTTPS certificate"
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

echo "== 5/8 Settings"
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
if [ -n "${TG_EXT_KEY:-}" ]; then
  grep -q '^TG_EXT_KEY=' "$APP/.env" && sed -i "s#^TG_EXT_KEY=.*#TG_EXT_KEY=$TG_EXT_KEY#" "$APP/.env" || echo "TG_EXT_KEY=$TG_EXT_KEY" >> "$APP/.env"
  echo "   TG Ad Assistant key saved"
fi
grep -q '^CI_QUERY_KEY=' "$APP/.env" || { echo "CI_QUERY_KEY=$(openssl rand -hex 32)" >> "$APP/.env"; echo "   Channel Intel key created"; }
chmod 600 "$APP/.env"
KEY=$(grep '^DB_PROXY_KEY=' "$APP/.env" | cut -d= -f2-)
CIKEY=$(grep '^CI_QUERY_KEY=' "$APP/.env" | cut -d= -f2-)

echo "== 6/8 Start the service"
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
echo "== 7/8 TG Ad Assistant database functions (schema telegram)"
if ! command -v psql >/dev/null; then apt-get install -y -qq postgresql-client >/dev/null; fi
DBURL=$(grep '^DATABASE_URL=' "$APP/.env" | cut -d= -f2-)
if psql "$DBURL" -v ON_ERROR_STOP=1 -q -f "$APP/tg_functions.sql" >/tmp/tg_functions.log 2>&1; then
  echo "   installed: save_channels_if_new, get_similar, suggest_similar_channels, save_similar"
else
  echo "!! Couldn't install them:"; tail -5 /tmp/tg_functions.log
fi

echo "== 8/8 Public HTTPS address for the extension"
TG_HOST="tgapi.$(echo "$IP" | tr . -).sslip.io"
BUSY=$(ss -ltnpH '( sport = :80 or sport = :443 )' 2>/dev/null | grep -v caddy || true)
if [ -n "$BUSY" ]; then
  echo "!! Ports 80/443 are already used by another program, so the HTTPS address wasn't set up:"; echo "$BUSY"
else
  command -v caddy >/dev/null || apt-get install -y -qq caddy >/dev/null
  cat > /etc/caddy/Caddyfile <<EOF
# TG Ad Assistant extension -> bhw-db service (only /tg/* is public)
$TG_HOST {
    handle /tg/* {
        reverse_proxy https://127.0.0.1:$PORT {
            transport http {
                tls_insecure_skip_verify
            }
        }
    }
    respond 404
}
EOF
  if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; fi
  systemctl enable caddy >/dev/null 2>&1; systemctl restart caddy
  echo "   https://$TG_HOST  (getting a free certificate, up to a minute...)"
  TG_TEST=""
  for i in $(seq 1 20); do
    TG_TEST=$(curl -s --max-time 10 -o /dev/null -w '%{http_code}' -X POST "https://$TG_HOST/tg/sb" -H "Content-Type: application/json" -d '{}' || true)
    [ "$TG_TEST" = "401" ] && break
    sleep 5
  done
  if [ "$TG_TEST" = "401" ]; then echo "   OK: the extension's address works (with a valid certificate)"
  else echo "!! The address isn't answering yet (got '$TG_TEST'). Check that ports 80 and 443 are open in DigitalOcean > Networking > Firewalls, then: systemctl restart caddy"; fi
fi
grep -q '^TG_EXT_KEY=' "$APP/.env" || echo "!! TG_EXT_KEY isn't set: run again as  TG_EXT_KEY=<key from the extension's db-api.js> bash setup-droplet.sh"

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
echo
echo "========== Channel Intel dashboard (its own Vercel project) > Environment Variables =========="
echo "DB_PROXY_URL    https://$IP:$PORT"
echo "DB_SCHEMA       telegram"
echo "DB_PROXY_CERT   the same certificate as above"
echo "CI_QUERY_KEY"
echo "$CIKEY"
echo "=========================================================================================="
echo "Then redeploy on Vercel. Status: systemctl status bhw-db   Logs: journalctl -u bhw-db -f"
