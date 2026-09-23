import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { archiveOrphanServerDir } = require('../dist-server/creation.cjs');

test('an old deleted server directory is preserved outside its reusable address', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'athergrid-orphan-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'old-server');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'world.dat'), 'old world');
  const archived = archiveOrphanServerDir(root, 'old-server', dir);
  assert.equal(fs.existsSync(dir), false);
  assert.equal(fs.readFileSync(path.join(archived, 'world.dat'), 'utf8'), 'old world');
  assert.equal(path.dirname(archived), path.join(root, '.deleted-servers'));
  assert.equal(archiveOrphanServerDir(root, 'old-server', dir), '');
  fs.mkdirSync(dir);
  assert.equal(fs.existsSync(dir), true);
});
