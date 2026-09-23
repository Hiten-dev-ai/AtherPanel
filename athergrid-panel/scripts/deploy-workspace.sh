#!/bin/sh
set -eu
cd /srv/apps/athergrid-panel
stamp=$(date +%Y%m%d-%H%M%S)
backup=/srv/apps/athergrid-panel-backups/$stamp
mkdir -p "$backup"
tar -czf "$backup/panel.tar.gz" server.js package.json package-lock.json public
for module in hardware-logs.js config-fields.js namecom-dns.js; do
  if [ -f "$module" ]; then cp "$module" "$backup/"; fi
done
tar -xzf /tmp/athergrid-workspace.tar.gz -C /srv/apps/athergrid-panel
npm ci --omit=dev --no-audit --no-fund
chown -R Hiten:Hiten public
chown Hiten:Hiten server.js hardware-logs.js config-fields.js namecom-dns.js package.json package-lock.json
cp /etc/systemd/system/minecraft.service "$backup/minecraft.service"
python3 - <<'PY'
from pathlib import Path
import re
unit = Path('/etc/systemd/system/minecraft.service')
text = unit.read_text()
text = re.sub(r'-Xms\d+[KMG]', '-Xms512M', text, flags=re.I)
text = text.replace(' -XX:+AlwaysPreTouch', '')
unit.write_text(text)
PY
systemctl daemon-reload
systemctl restart athergrid-panel.service
echo "Panel deployed. Backup: $backup. Minecraft restart not performed."
node - <<'JS'
require('dotenv').config({ quiet: true });
const fs = require('fs');
const provision = require('./namecom-dns');
(async () => {
  const servers = JSON.parse(fs.readFileSync('servers.json', 'utf8'));
  for (const server of servers) {
    if (!server.subdomain) continue;
    const result = await provision({ subdomain: server.subdomain, port: server.port });
    console.log(JSON.stringify({ domain: result.fqdn, configured: result.success, errors: result.errors }));
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
JS
