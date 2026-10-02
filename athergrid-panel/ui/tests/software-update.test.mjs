import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const express = require('../../node_modules/express');
const register = require('../dist-server/operations.cjs');

test('Software updates retry interrupted downloads, prevent concurrent starts, verify checksums and preserve the old JAR on failure', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atherpanel-update-'));
  const server = { id: 'fixture', name: 'Fixture', dir: path.join(root, 'minecraft'), software: 'Paper', version: '26.2', build: 126 };
  fs.mkdirSync(server.dir);
  let state = { ...server }, locked = false, corrupt = false, attempt = 0, releaseDownload;
  const original = Buffer.alloc(12000, 1), nextJar = Buffer.alloc(12000, 2);
  original.write('PK\x03\x04'); nextJar.write('PK\x03\x04');
  fs.writeFileSync(path.join(server.dir, 'server.jar'), original);
  const gate = new Promise(resolve => { releaseDownload = resolve; });
  const realFetch = global.fetch;
  global.fetch = async (url, options) => {
    if (String(url).startsWith('https://fill.papermc.io/')) return Response.json([{ id: 127, channel: 'STABLE', commits: [], downloads: { 'server:default': { url: 'https://fill-data.papermc.io/fixture.jar', size: nextJar.length, checksums: { sha256: corrupt ? 'bad-checksum' : crypto.createHash('sha256').update(nextJar).digest('hex') } } } }]);
    if (String(url).startsWith('https://fill-data.papermc.io/')) {
      await gate;
      if (++attempt === 1) return new Response(new ReadableStream({ start(controller) { controller.error(new TypeError('Connection interrupted')); } }));
      return new Response(nextJar, { headers: { 'content-length': String(nextJar.length) } });
    }
    return realFetch(url, options);
  };
  const app = express(); app.use(express.json());
  let starts = 0;
  register(app, { resolveSafePath: (relative, base) => { const target=path.resolve(base,relative); assert.ok(target===base||target.startsWith(base+path.sep)); return target; }, isBlockedPath: () => false, preparePower: async () => {}, powerReady: async () => {}, panelDir: root, accounts: { current: () => ({ username: 'fixture', role: 'admin' }) }, getServerDir: () => server.dir, getServerContext: () => server, getServersRegistry: () => [server], saveServersRegistry: () => {}, getSoftwareState: () => ({ ...state }), saveSoftwareState: value => { state = value; }, isMinecraftRunning: async () => false, acquireLock: () => locked ? false : (locked = true), releaseLock: () => { locked = false; }, isValidJarBuffer: b => b[0] === 0x50 && b[1] === 0x4b, requireAuth: (_req, _res, next) => next(), powerExec: async () => { assert.equal(state.build,127); starts++; } });
  const listener = app.listen(0, '127.0.0.1'); await new Promise(resolve => listener.once('listening', resolve));
  const base = `http://127.0.0.1:${listener.address().port}`;
  const post = (endpoint, body = {}) => realFetch(base + endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const finished = async () => {
    for (let i = 0; i < 300; i++) {
      const { update } = await realFetch(base + '/api/v2/software/update-status').then(r => r.json());
      if (['complete', 'failed'].includes(update?.phase)) return update;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    throw new Error('Update did not finish');
  };
  try {
    assert.equal((await post('/api/v2/software/update')).status, 202);
    assert.equal((await post('/api/v2/software/update')).status, 409);
    assert.equal((await post('/api/server/power', { action: 'start' })).status, 202);
    assert.equal(starts, 0, 'Power must wait for the update and backup');
    releaseDownload();
    const result = await finished();
    assert.equal(result.phase, 'complete', result.error);
    assert.equal(result.attempt, 2);
    assert.equal(result.bytes, nextJar.length);
    assert.equal(state.build, 127);
    assert.deepEqual(fs.readFileSync(path.join(server.dir, 'server.jar')), nextJar);
    assert.deepEqual(fs.readFileSync(path.join(server.dir, fs.readdirSync(server.dir).find(n => n.startsWith('server.jar.bak.')))), original);
    for (let i=0;i<300;i++) { const {jobs}=await realFetch(base+'/api/v2/power/jobs').then(r=>r.json()); if(jobs.every(j=>j.state==='complete'))break; await new Promise(r=>setTimeout(r,10)); }
    assert.equal(starts,1);
    state.build = 126; corrupt = true;
    assert.equal((await post('/api/v2/software/update')).status, 202);
    const failed = await finished();
    assert.equal(failed.phase, 'failed');
    assert.match(failed.error, /checksum/);
    assert.deepEqual(fs.readFileSync(path.join(server.dir, 'server.jar')), nextJar);
    assert.equal(state.build, 126);
    assert.equal(locked, false);
  } finally {
    releaseDownload(); global.fetch = realFetch;
    await new Promise(resolve => listener.close(resolve));
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(root).startsWith('atherpanel-update-'));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
