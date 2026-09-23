const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
function section(start, end) {
  return source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
}
function response() {
  return { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
}
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'athergrid-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  let handler;
  const context = vm.createContext({ fs, path, MC_DIR: root, requireAuth() {}, getServerContext: () => ({}), getServerDir: () => root,
    app: { post(route, auth, callback) { handler = callback; } } });
  vm.runInContext(section('function resolveSafePath(', "app.get('/api/files/list'"), context);
  vm.runInContext(section("app.post('/api/files/move'", "app.get('/api/files/download'"), context);
  return { root, run(body) { const res = response(); handler({ body }, res); return res; }, context };
}
test('single move refuses to overwrite an existing file', t => {
  const { root, run } = fixture(t);
  fs.writeFileSync(path.join(root, 'a.txt'), 'a');
  fs.writeFileSync(path.join(root, 'b.txt'), 'b');
  assert.equal(run({ sourcePath: 'a.txt', destPath: 'b.txt' }).code, 409);
  assert.equal(fs.readFileSync(path.join(root, 'b.txt'), 'utf8'), 'b');
  assert.ok(fs.existsSync(path.join(root, 'a.txt')));
});
test('batch collision is rejected before any source is moved', t => {
  const { root, run } = fixture(t);
  fs.mkdirSync(path.join(root, 'target'));
  for (const name of ['a.txt', 'b.txt', 'target/b.txt']) fs.writeFileSync(path.join(root, name), name);
  assert.equal(run({ items: ['a.txt', 'b.txt'], targetDir: 'target' }).code, 409);
  assert.ok(fs.existsSync(path.join(root, 'a.txt')));
  assert.ok(!fs.existsSync(path.join(root, 'target/a.txt')));
});
test('duplicate sources are moved once', t => {
  const { root, run } = fixture(t);
  fs.mkdirSync(path.join(root, 'target'));
  fs.writeFileSync(path.join(root, 'a.txt'), 'a');
  assert.equal(run({ items: ['a.txt', 'a.txt'], targetDir: 'target' }).code, 200);
  assert.equal(fs.readFileSync(path.join(root, 'target/a.txt'), 'utf8'), 'a');
});
test('parent and child batch selection is rejected before moving', t => {
  const { root, run } = fixture(t);
  fs.mkdirSync(path.join(root, 'target'));
  fs.mkdirSync(path.join(root, 'folder'));
  fs.writeFileSync(path.join(root, 'folder/a.txt'), 'a');
  assert.equal(run({ items: ['folder', 'folder/a.txt'], targetDir: 'target' }).code, 400);
  assert.ok(fs.existsSync(path.join(root, 'folder/a.txt')));
});
test('empty batch and root or child-directory moves are rejected', t => {
  const { root, run } = fixture(t);
  fs.mkdirSync(path.join(root, 'folder/child'), { recursive: true });
  assert.equal(run({ items: [], targetDir: 'folder' }).code, 400);
  assert.equal(run({ items: ['.'], targetDir: 'folder' }).code, 400);
  assert.equal(run({ sourcePath: 'folder', destPath: 'folder/child' }).code, 400);
});
test('path traversal and non-string paths are rejected', t => {
  const { context } = fixture(t);
  assert.throws(() => vm.runInContext("resolveSafePath('../escape')", context));
  assert.throws(() => vm.runInContext('resolveSafePath({})', context));
});
test('unknown server IDs cannot fall back during scoped operations', () => {
  const context = vm.createContext({ accounts: { current: () => ({ id: 'fixture' }) }, getServersRegistry: () => [{ id: 'main' }] });
  vm.runInContext(section('function requireAuth(', 'function cleanMcColors('), context);
  const res = response();
  let next = false;
  context.requireAuth({ session: { authenticated: true }, headers: { 'x-server-id': 'deleted' }, path: '/api/files/delete' }, res, () => { next = true; });
  assert.equal(res.code, 404);
  assert.equal(next, false);
});
test('server discovery remains available with a stale selected ID', () => {
  const context = vm.createContext({ accounts: { current: () => ({ id: 'fixture' }) }, getServersRegistry: () => [{ id: 'main' }] });
  vm.runInContext(section('function requireAuth(', 'function cleanMcColors('), context);
  let next = false;
  context.requireAuth({ session: { authenticated: true }, headers: { 'x-server-id': 'deleted' }, path: '/api/servers' }, response(), () => { next = true; });
  assert.equal(next, true);
});

test('Creation lock exists, blocks concurrent creation, and stays held through a slow operation', () => {
  let now=0;
  const context=vm.createContext({Date:{now:()=>now},console});
  vm.runInContext(section('const operationLocks =','// Check whether Minecraft'),context);
  assert.equal(context.acquireLock('serverCreate','one'),true);
  now=600000;
  assert.equal(context.acquireLock('serverCreate','two'),false);
  context.releaseLock('serverCreate');
  assert.equal(context.acquireLock('serverCreate','two'),true);
});

function softwareStatus(runtimeFails = false) {
  return new Promise((resolve, reject) => {
    let handler;
    const res = response();
    res.json = body => resolve({ code: res.code, body });
    const context = vm.createContext({ path, Date, AbortSignal,
      fs: { existsSync: () => false }, console: { error() {} },
      requireAuth() {}, getServerContext: () => ({ id: 'main' }), getServerDir: () => '/server',
      getSoftwareState: () => ({ software: 'Paper', version: '26.2', build: 119 }),
      detectRuntimeMinecraftVersion: async () => { if (runtimeFails) throw new Error('RCON unavailable'); return null; },
      getMemoryAllocation: async () => ({ currentMinMb: 4096, currentMaxMb: 6144 }),
      formatJvmMemory: mb => `${mb}M`,
      fetch: async () => ({ ok: false }),
      execFile: (file, args, options, callback) => callback(null, '', 'openjdk version 25'),
      app: { get(route, auth, callback) { handler = callback; } }
    });
    vm.runInContext(section("app.get('/api/software',", '// In-memory cache for upstream software versions'), context);
    try { handler({}, res); } catch (error) { reject(error); }
  });
}
test('software status returns live JVM flags when upstream is unavailable', async () => {
  const result = await softwareStatus();
  assert.equal(result.code, 200);
  assert.match(result.body.current.jvmFlags, /-Xms4096M -Xmx6144M/);
  assert.equal(result.body.recentBuilds.length, 0);
});
test('software callback failure returns JSON instead of crashing the process', async () => {
  const result = await softwareStatus(true);
  assert.equal(result.code, 500);
  assert.ok(result.body.error);
});

test('port status requires the correct local port and transport', () => {
  const context = vm.createContext({});
  vm.runInContext(section('function portIsListening(', "app.get('/api/ports',"), context);
  const output = 'tcp LISTEN 0 128 0.0.0.0:19132 0.0.0.0:*\nudp UNCONN 0 0 [::]:24454 [::]:*';
  assert.equal(context.portIsListening(output, 19132, 'UDP'), false);
  assert.equal(context.portIsListening(output, 19132, 'TCP'), true);
  assert.equal(context.portIsListening(output, 24454, 'UDP'), true);
  assert.equal(context.portIsListening(output, 9132, 'TCP'), false);
  assert.equal(context.portIsListening(output, 19132, 'TCP/UDP'), false);
});
test('service memory handles unavailable values without invented usage', async () => {
  for (const [value, expected] of [['104857600', 100], ['[not set]', null], ['18446744073709551615', null]]) {
    const context = vm.createContext({ execFile: (file, args, options, callback) => callback(null, value) });
    vm.runInContext(section('function getServiceMemory(', '// List all configured servers'), context);
    assert.equal((await context.getServiceMemory({ serviceName: 'minecraft' }))?.used ?? null, expected);
  }
});
