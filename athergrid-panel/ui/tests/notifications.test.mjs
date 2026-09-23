import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { notificationStore, registerNotifications } = require('../dist-server/notifications.cjs');
const express = require('../../node_modules/express');

test('Notification inbox persists delivery and isolates read/dismiss state per account', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atherpanel-notifications-'));
  t.after(() => { assert.equal(path.dirname(root), os.tmpdir()); assert.ok(path.basename(root).startsWith('atherpanel-notifications-')); fs.rmSync(root, { recursive: true, force: true }); });
  const store = notificationStore(root);
  store.add('Server action failed', 'Check the console.', '/#dashboard', ['one', 'two']);
  store.add('Software updated', 'Build installed.', 'https://external.example/', ['one']);
  const one = store.list('one'), two = store.list('two');
  assert.equal(one.length, 2); assert.equal(two.length, 1);
  assert.equal(one[0].url, '/'); assert.equal(two[0].priority, true);
  assert.ok(!('recipients' in one[0]));
  store.update('two', 'read', two[0].id);
  assert.equal(store.list('two')[0].read, true);
  assert.equal(store.list('one')[1].read, false);
  store.update('two', 'dismiss');
  assert.equal(store.list('two').length, 0); assert.equal(notificationStore(root).list('one').length, 2);
  const app = express(); app.use(express.json());
  registerNotifications(app, { panelDir: root, requireAuth: (req, res, next) => req.headers.authorization ? next() : res.status(401).end(), accounts: { current: () => ({ id: 'one' }) } });
  const server = app.listen(0, '127.0.0.1'); await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}/api/v2/notifications`;
  try {
    assert.equal((await fetch(base)).status, 401);
    const response = await fetch(base, { method: 'POST', headers: { authorization: 'fixture', 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'read' }) });
    assert.equal(response.status, 200); assert.ok(store.list('one').every(n => n.read));
    assert.equal((await fetch(base, { method: 'POST', headers: { authorization: 'fixture', 'Content-Type': 'application/json' }, body: '{"action":"invalid"}' })).status, 400);
  } finally { await new Promise(r => server.close(r)); }
});
