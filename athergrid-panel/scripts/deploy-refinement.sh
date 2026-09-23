#!/bin/sh
set -eu
cd /srv/apps/athergrid-panel
stamp=$(date +%Y%m%d-%H%M%S)
backup=/srv/apps/athergrid-panel-backups/refinement-$stamp
mkdir -p "$backup"
chmod 700 "$backup"
tar -czf "$backup/panel.tar.gz" server.js public hardware-logs.js config-fields.js namecom-dns.js
for module in accounts.js file-copy.js; do
  if [ -f "$module" ]; then cp "$module" "$backup/"; fi
done
if [ -d data ]; then cp -a data "$backup/"; fi
rollback() {
  tar -xzf "$backup/panel.tar.gz" -C /srv/apps/athergrid-panel
  for module in accounts.js file-copy.js; do
    if [ -f "$backup/$module" ]; then cp "$backup/$module" "$module"; fi
  done
  systemctl restart athergrid-panel.service
}
trap 'rollback' HUP INT TERM
tar -xzf /tmp/athergrid-refinement.tar.gz -C /srv/apps/athergrid-panel
for source in server.js accounts.js file-copy.js public/app.js public/workspace.js public/refinement.js public/sw.js; do
  if ! node --check "$source"; then rollback; exit 1; fi
done
chown Hiten:Hiten server.js accounts.js file-copy.js hardware-logs.js config-fields.js namecom-dns.js
chown -R Hiten:Hiten public
if ! systemctl restart athergrid-panel.service; then rollback; exit 1; fi
sleep 2
if ! systemctl is-active --quiet athergrid-panel.service; then rollback; exit 1; fi
if ! curl --fail --silent http://127.0.0.1:5055/api/auth/status >/dev/null; then rollback; exit 1; fi
node - <<'JS'
const fs = require('fs');
const file = 'data/accounts.json';
if (fs.existsSync(file)) {
  const users = JSON.parse(fs.readFileSync(file, 'utf8'));
  let changed = false;
  for (const user of users) {
    if (user.preferences?.accent === 'blue') { user.preferences.accent = 'green'; changed = true; }
  }
  if (changed) fs.writeFileSync(file, JSON.stringify(users, null, 2), { mode: 0o600 });
}
JS
printf 'Panel deployed. Backup: %s\n' "$backup"
node - <<'JS'
require('dotenv').config({ quiet: true });
const fs = require('fs');
const accounts = JSON.parse(fs.readFileSync('data/accounts.json', 'utf8'));
console.log(JSON.stringify({ accounts: accounts.length, activeAdmins: accounts.filter(u => u.active && u.role === 'Admin').length, namecomConfigured: Boolean(process.env.NAMECOM_USERNAME && (process.env.NAMECOM_API_TOKEN || process.env.NAMECOM_TOKEN)) }));
JS
