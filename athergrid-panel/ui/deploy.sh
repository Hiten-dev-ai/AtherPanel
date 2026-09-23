#!/bin/bash
set -euo pipefail
root=/srv/apps/athergrid-panel-ui
stamp=$(date -u +%Y%m%d-%H%M%S)
release="$root/releases/$stamp"
backup="$root/backups/$stamp"
site=/etc/nginx/sites-available/panel.athergrid.dev
unit=/etc/systemd/system/athergrid-panel-ui.service
operations=/srv/apps/athergrid-panel/server.js
adapter=/srv/apps/athergrid-panel/ui
game_before=$(systemctl show minecraft.service --property=MainPID --value)
previous=$(readlink -f "$root/current" || true)
mkdir -p "$release" "$backup"
chmod 700 "$backup"
cp -a "$site" "$backup/nginx.conf"
cp -a "$operations" "$backup/operations.js"
cp -a /srv/apps/athergrid-panel/accounts.js "$backup/accounts.js"
cp -a /srv/apps/athergrid-panel/namecom-dns.js "$backup/namecom-dns.js"
if [ -e "$adapter" ] && [ ! -L "$adapter" ]; then
  printf 'The operations UI path exists and is not a symlink. Refusing to replace it.\n' >&2
  exit 1
fi
if [ -f "$unit" ]; then cp -a "$unit" "$backup/service"; fi
tar -xzf /tmp/atherpanel-react-release.tar.gz -C "$release"
chown -R Hiten:Hiten "$release"
cd "$release"
sudo -u Hiten npm ci --omit=dev --no-audit --no-fund --ignore-scripts
node --check dist-server/index.js
node --check dist-server/app.js
node --check dist-server/operations.cjs
rollback() {
  trap - ERR
  cp -a "$backup/nginx.conf" "$site"
  cp -a "$backup/operations.js" "$operations"
  cp -a "$backup/accounts.js" /srv/apps/athergrid-panel/accounts.js
  cp -a "$backup/namecom-dns.js" /srv/apps/athergrid-panel/namecom-dns.js
  if [ -n "$previous" ] && [ -d "$previous" ]; then ln -sfn "$previous" "$root/current"; fi
  systemctl restart athergrid-panel.service
  if [ -f "$backup/service" ]; then cp -a "$backup/service" "$unit"; systemctl daemon-reload; systemctl restart athergrid-panel-ui.service; else systemctl stop athergrid-panel-ui.service || true; fi
  nginx -t && systemctl reload nginx
  printf 'Rolled back panel routing. Backup: %s\n' "$backup" >&2
}
trap rollback ERR
ln -sfn "$release" "$root/current"
ln -sfn "$root/current" "$adapter"
if [ -d "$release/backend" ]; then
  # Optional backend payload contains only the explicitly reviewed operation files.
  (cd /srv/apps/athergrid-panel && sha256sum -c "$release/backend/expected.sha256")
  if [ -f "$release/backend/server.js" ]; then
    install -o Hiten -g Hiten -m 644 "$release/backend/server.js" "$operations"
  fi
  if [ -f "$release/backend/namecom-dns.js" ]; then
    install -o Hiten -g Hiten -m 644 "$release/backend/namecom-dns.js" /srv/apps/athergrid-panel/namecom-dns.js
  fi
fi
python3 "$release/patch_operations.py" "$operations"
node --check "$operations"
cat > "$unit" <<'UNIT'
[Unit]
Description=AtherPanel React and Hono UI
After=network.target athergrid-panel.service
Requires=athergrid-panel.service

[Service]
Type=simple
User=Hiten
WorkingDirectory=/srv/apps/athergrid-panel-ui/current
ExecStart=/usr/local/bin/node /srv/apps/athergrid-panel-ui/current/dist-server/index.js
Environment=NODE_ENV=production
Environment=PORT=5057
Environment=OPERATIONS_URL=http://127.0.0.1:5055
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable athergrid-panel-ui.service
systemctl restart athergrid-panel.service
systemctl restart athergrid-panel-ui.service
for attempt in 1 2 3 4 5; do
  if curl --fail --silent http://127.0.0.1:5057/healthz >/dev/null; then break; fi
  sleep 1
done
curl --fail --silent http://127.0.0.1:5057/healthz
curl --fail --silent http://127.0.0.1:5057/api/auth/status >/dev/null
python3 - "$site" <<'PY'
import pathlib, sys
site = pathlib.Path(sys.argv[1])
text = site.read_text()
if 'server_name panel.athergrid.dev' not in text:
    raise SystemExit('Unexpected nginx site; refusing to edit.')
if '127.0.0.1:5055' not in text and '127.0.0.1:5057' not in text:
    raise SystemExit('Panel upstream was not found.')
site.write_text(text.replace('127.0.0.1:5055', '127.0.0.1:5057'))
PY
nginx -t
systemctl reload nginx
curl --fail --silent https://panel.athergrid.dev/healthz
curl --fail --silent https://panel.athergrid.dev/ | grep -q 'type="module"'
game_after=$(systemctl show minecraft.service --property=MainPID --value)
test "$game_before" = "$game_after"
trap - ERR
printf '\nDeployed: %s\nRollback backup: %s\nMinecraft PID unchanged: %s\n' "$release" "$backup" "$game_after"
