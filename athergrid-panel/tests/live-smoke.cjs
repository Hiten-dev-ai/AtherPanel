// Run on the VPS from the app directory. Reports status only; never prints account data.
const fs = require('node:fs');
const vm = require('node:vm');
require('dotenv').config({ quiet: true });
async function main() {
  // Use the service's effective environment; systemd and dotenv parse '#' differently.
  const pid = require('node:child_process').execFileSync('systemctl', ['show', 'athergrid-panel.service', '--property=MainPID', '--value'], { encoding: 'utf8' }).trim();
  const serviceEnv = Object.fromEntries(fs.readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0').filter(Boolean).map(entry => {
    const index = entry.indexOf('=');
    return [entry.slice(0, index), entry.slice(index + 1)];
  }));
  const source = fs.readFileSync('server.js', 'utf8');
  const credentials = source.match(/const USERS = (\{[\s\S]*?\n\});/);
  if (!credentials) throw new Error('Could not load configured account');
  const users = vm.runInNewContext(`(${credentials[1]})`, { process: { env: { ...process.env, ...serviceEnv } } });
  const base = 'https://panel.athergrid.dev';
  const login = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'Hiten', password: users.Hiten, rememberMe: false }), signal: AbortSignal.timeout(15000)
  });
  if (!login.ok) throw new Error(`Login failed: ${login.status}`);
  const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  if (!cookie) throw new Error('Login did not return a session');
  let failed = 0;
  const routes = ['/api/auth/status', '/api/servers', '/api/server/status', '/api/server/memory', '/api/files/list', '/api/players', '/api/ports', '/api/worlds', '/api/software', '/api/plugins', '/api/mods', '/api/plugin-configs/modules', '/api/plugin-configs/files', '/api/backups', '/api/config', '/api/modrinth/search?query=voice'];
  try {
    const streamAbort = new AbortController();
    const streamTimer = setTimeout(() => streamAbort.abort(), 18000);
    try {
      const stream = await fetch(base + '/api/console/stream?serverId=athergrid-main', { headers: { Cookie: cookie }, signal: streamAbort.signal });
      console.log(`SSE HTTP ${stream.status} ${stream.headers.get('content-type')}`);
      const reader = stream.body.getReader();
      let received = '', heartbeat = false;
      while (!heartbeat) {
        const chunk = await reader.read();
        if (chunk.done) break;
        received += new TextDecoder().decode(chunk.value);
        heartbeat = received.includes(': heartbeat');
      }
      const good = stream.ok && received.includes('data:') && heartbeat;
      if (!good) failed++;
      console.log(`${good ? 'PASS' : 'FAIL'} console initial data and heartbeat`);
    } catch (error) { failed++; console.log(`FAIL console stream: ${error.name}`); }
    finally { clearTimeout(streamTimer); streamAbort.abort(); }
    for (let i = 0; i < routes.length; i += 3) {
      await Promise.all(routes.slice(i, i + 3).map(async route => {
        try {
          const response = await fetch(base + route, { headers: { Cookie: cookie, 'X-Server-Id': 'athergrid-main' }, signal: AbortSignal.timeout(25000) });
          const data = await response.json();
          const ok = response.ok && !data.error;
          if (!ok) failed++;
          console.log(`${ok ? 'PASS' : 'FAIL'} ${response.status} ${route}`);
        } catch (error) { failed++; console.log(`FAIL ${route}: ${error.name}`); }
      }));
    }
    const invalid = await fetch(base + '/api/files/list', { headers: { Cookie: cookie, 'X-Server-Id': 'missing-smoke-test' }, signal: AbortSignal.timeout(10000) });
    if (invalid.status !== 404) failed++;
    console.log(`${invalid.status === 404 ? 'PASS' : 'FAIL'} ${invalid.status} unknown server rejection`);
    const unknown = await fetch(base + '/api/nonexistent-smoke-test', { headers: { Cookie: cookie }, signal: AbortSignal.timeout(10000) });
    const correct404 = unknown.status === 404 && (unknown.headers.get('content-type') || '').includes('application/json');
    if (!correct404) failed++;
    console.log(`${correct404 ? 'PASS' : 'FAIL'} ${unknown.status} unknown endpoint JSON response`);
  } finally {
    await fetch(base + '/api/auth/logout', { method: 'POST', headers: { Cookie: cookie }, signal: AbortSignal.timeout(10000) });
  }
  process.exitCode = failed ? 1 : 0;
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
