import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { registerFileDelete } from '../dist-server/file-delete.cjs';
import { createTaskStore } from '../dist-server/tasks.cjs';
const express = createRequire(import.meta.url)('express');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function fixture(t, safety) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'atherpanel-delete-test-'));
  const root = path.join(temp, 'server'); fs.mkdirSync(root);
  const server = { id: 'fixture', name: 'Fixture', dir: root }, tasks = createTaskStore(temp);
  const d = { requireAuth(req, res, next) { req.headers.authorization === 'fixture' ? next() : res.sendStatus(401); },
    getServerContext: req => req.headers['x-server-id'] === 'missing' ? null : server,
    getServersRegistry: () => [server], getServerDir: () => root,
    resolveSafePath(relative, base) { const target = path.resolve(base, relative); if (target !== base && !target.startsWith(base + path.sep)) throw Error('Outside server'); return target; } };
  const app = express(); app.use(express.json()); registerFileDelete(app, d, safety, tasks);
  // A handled job must never fall through into the old blocking delete/safety handler.
  app.post('/api/files/delete', () => assert.fail('Legacy delete reached'));
  app.get('/healthz', (_req, res) => res.json({ ok: true }));
  const http = app.listen(0, '127.0.0.1'); await new Promise(resolve => http.once('listening', resolve));
  const base = `http://127.0.0.1:${http.address().port}`;
  t.after(async () => {
    await new Promise(resolve => http.close(resolve));
    assert.equal(path.dirname(temp), os.tmpdir()); assert.ok(path.basename(temp).startsWith('atherpanel-delete-test-'));
    fs.rmSync(temp, { recursive: true, force: true });
  });
  const post = async (body, headers = {}) => {
    const response = await fetch(base + '/api/files/delete', { method: 'POST', headers: { authorization: 'fixture', 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(2000) });
    return { status: response.status, ...(response.status === 401 ? {} : await response.json()) };
  };
  const terminal = async id => { for (let n = 0; n < 200; n++) { const task = tasks.list().find(item => item.id === id); if (['complete', 'failed'].includes(task.state)) return task; await sleep(10); } throw Error('Job did not settle'); };
  return { root, post, terminal, tasks, base };
}
test('Bulk delete responds before one backup finishes, collapses selected ancestors, and retains the before-image', async t => {
  let finishBackup, backups = 0, releases = 0;
  const hold = new Promise(resolve => finishBackup = resolve);
  const f = await fixture(t, { lock: async () => () => releases++, checkpoint: async () => { backups++; await hold; } });
  fs.mkdirSync(path.join(f.root, 'folder')); fs.writeFileSync(path.join(f.root, 'folder/a.txt'), 'before'); fs.writeFileSync(path.join(f.root, 'b.txt'), 'before');
  const response = await f.post({ paths: ['folder', 'folder/a.txt', 'b.txt', 'b.txt'] });
  assert.equal(response.status, 202); assert.equal(backups, 1);
  assert.ok(fs.existsSync(path.join(f.root, 'folder/a.txt')));
  assert.equal((await fetch(f.base + '/healthz')).status, 200, 'Panel stays responsive during backup');
  finishBackup(); const result = await f.terminal(response.task.id);
  assert.equal(result.state, 'complete', result.detail); assert.match(result.detail, /Deleted 2 items/);
  assert.deepEqual(fs.readdirSync(f.root), []); assert.equal(backups, 1); assert.equal(releases, 1);
});
test('Invalid selections are rejected before backup; backup failures preserve files and release the gate', async t => {
  let backups = 0, releases = 0;
  const f = await fixture(t, { lock: async () => () => releases++, checkpoint: async () => { backups++; throw Error('Snapshot failed'); } });
  fs.writeFileSync(path.join(f.root, 'server.jar'), 'protected'); fs.writeFileSync(path.join(f.root, 'keep.txt'), 'before');
  for (const body of [{ paths: [] }, { paths: [''] }, { path: '.' }, { paths: ['server.jar', 'keep.txt'] }, { paths: ['../outside'] }, { paths: ['missing'] }, { paths: Array(501).fill('keep.txt') }])
    assert.equal((await f.post(body)).status, 400);
  assert.equal((await f.post({ path: 'keep.txt' }, { authorization: '' })).status, 401);
  assert.equal((await f.post({ path: 'keep.txt' }, { 'x-server-id': 'missing' })).status, 404);
  assert.equal(backups, 0);
  const response = await f.post({ path: 'keep.txt' }); assert.equal(response.status, 202, 'Legacy single path is supported');
  const result = await f.terminal(response.task.id); assert.equal(result.state, 'failed'); assert.match(result.detail, /No items deleted.*Snapshot failed/);
  assert.equal(fs.readFileSync(path.join(f.root, 'keep.txt'), 'utf8'), 'before'); assert.equal(releases, 1);
});
test('Queued deletes revalidate paths after acquiring the gate', async t => {
  let unlock, backups = 0, releases = 0;
  const gate = new Promise(resolve => unlock = resolve);
  const f = await fixture(t, { lock: async () => { await gate; return () => releases++; }, checkpoint: async () => backups++ });
  fs.writeFileSync(path.join(f.root, 'gone.txt'), 'before');
  const response = await f.post({ paths: ['gone.txt'] }); assert.equal(response.status, 202);
  fs.renameSync(path.join(f.root, 'gone.txt'), path.join(f.root, 'keep.txt')); unlock();
  assert.equal((await f.terminal(response.task.id)).state, 'failed'); assert.equal(backups, 0); assert.equal(releases, 1);
  assert.equal(fs.readFileSync(path.join(f.root, 'keep.txt'), 'utf8'), 'before');
});
