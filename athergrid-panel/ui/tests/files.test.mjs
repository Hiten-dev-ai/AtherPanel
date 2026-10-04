import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { searchFiles } from "../dist-server/file-search.cjs";
import { registerServerImport } from "../dist-server/server-import.cjs";
import { createTaskStore } from "../dist-server/tasks.cjs";
import { createApp } from "../dist-server/app.js";
import { serve } from "@hono/node-server";
const express = createRequire(import.meta.url)("express");

test("file search finds nested duplicate names, empty files and paths without escaping the server", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "atherpanel-search-test-"));
  try {
    const root = path.join(temp, "server");
    for (const folder of ["plugins/First", "plugins/Second", "world/data", "outside"]) {
      const base = folder === "outside" ? temp : root;
      fs.mkdirSync(path.join(base, folder), { recursive: true });
      fs.writeFileSync(path.join(base, folder, "config.yml"), folder);
    }
    fs.writeFileSync(path.join(root, "world/data/empty.txt"), "");
    fs.symlinkSync(path.join(temp, "outside"), path.join(root, "linked"), "junction");
    const result = await searchFiles(root, "CONFIG.YML");
    assert.deepEqual(result.items.map(item => item.path), ["plugins/First/config.yml", "plugins/Second/config.yml", "world/data/config.yml"]);
    assert.equal(result.truncated, false);
    assert.equal((await searchFiles(root, "world/data/empty")).items[0].sizeBytes, 0);
    assert.equal((await searchFiles(root, "linked")).items.length, 0);
    assert.equal((await searchFiles(root, "missing")).items.length, 0);
    const limited = await searchFiles(root, "config", { results: 1, entries: 100, milliseconds: 1000 });
    assert.equal(limited.items.length, 1);
    assert.equal(limited.limit, "results");
    assert.equal(limited.truncated, true);
    assert.equal((await searchFiles(root, "missing", { results: 10, entries: 1, milliseconds: 1000 })).limit, "entries");
    assert.equal((await searchFiles(root, "missing", { results: 10, entries: 100, milliseconds: 0 })).limit, "time");
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});

test("HTTP uploads through the gateway accept empty files/folders, retain backups and reject empty ZIPs", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "atherpanel-upload-test-"));
  let listener, gateway;
  try {
    const root = path.join(temp, "server"), panelDir = path.join(temp, "panel");
    fs.mkdirSync(root);
    fs.writeFileSync(path.join(root, "replace.txt"), "original");
    const server = { id: "fixture", name: "Fixture", dir: root };
    const app = express();
    app.use(express.json());
    const router = { get() {}, patch() {}, post() {} };
    const tasks = createTaskStore(panelDir);
    const snapshots = [];
    const safety = { lock: async () => () => {}, checkpoint: async () => snapshots.push(fs.readFileSync(path.join(root, "replace.txt"), "utf8")) };
    const d = { panelDir, requireAuth: (_req, _res, next) => next(),
      accounts: { current: () => ({ id: "admin", role: "Admin" }) },
      getServersRegistry: () => [server], getServerDir: () => root, isBlockedPath: () => false,
      resolveSafePath(relative, base) { const target = path.resolve(base, relative); assert.ok(target === base || target.startsWith(base + path.sep)); return target; } };
    registerServerImport(router, app, d, safety, tasks, () => {});
    listener = await new Promise(resolve => { const http = app.listen(0, "127.0.0.1", () => resolve(http)); });
    gateway = serve({ fetch: createApp(`http://127.0.0.1:${listener.address().port}`).fetch, hostname: "127.0.0.1", port: 0 });
    if (!gateway.listening) await new Promise(resolve => gateway.once("listening", resolve));
    const base = `http://127.0.0.1:${gateway.address().port}`;
    async function request(url, body = "", json = false) {
      const response = await fetch(base + url, { method: "POST", headers: { "x-server-id": server.id, "Content-Type": json ? "application/json" : "application/octet-stream" }, body: json ? JSON.stringify(body) : body });
      return { status: response.status, ...await response.json() };
    }
    const empty = await request("/api/v2/files/upload?filename=replace.txt");
    assert.equal(empty.status, 200, empty.error);
    assert.equal(empty.sizeBytes, 0);
    assert.equal(fs.statSync(path.join(root, "replace.txt")).size, 0);
    assert.deepEqual(snapshots, ["original"], "original file backed up before replacement");
    const batch = await request("/api/v2/files/upload-batch/start", { total: 2 }, true);
    for (const [filename, body] of [["empty.txt", ""], ["normal.txt", "hello"]]) {
      const result = await request(`/api/v2/files/upload?path=folder/nested&filename=${filename}&batchId=${batch.batchId}`, body);
      assert.equal(result.status, 200, result.error);
      assert.equal(result.sizeBytes, body.length);
      assert.equal(fs.readFileSync(path.join(root, "folder/nested", filename), "utf8"), body);
    }
    assert.equal((await request("/api/v2/files/upload-batch/finish", { batchId: batch.batchId }, true)).status, 200);
    assert.equal(tasks.list().find(task => task.id === batch.batchId).state, "complete");
    assert.equal(snapshots.length, 2, "folder upload retains one shared backup");
    const conflict = await request("/api/v2/files/upload?filename=replace.txt&overwrite=0", "changed");
    assert.equal(conflict.status, 409);
    assert.equal(fs.readFileSync(path.join(root, "replace.txt"), "utf8"), "");
    assert.equal(snapshots.length, 2, "rejected replacements do not take another backup");
    assert.equal((await request("/api/v2/files/upload?filename=replace.txt&overwrite=1", "changed")).status, 200);
    assert.equal(fs.readFileSync(path.join(root, "replace.txt"), "utf8"), "changed");
    const zip = await request("/api/v2/server-import/upload");
    assert.equal(zip.status, 400);
    assert.match(zip.error, /non-empty ZIP/);
    assert.equal((await request("/api/v2/files/upload?filename=server.jar")).status, 403);
    assert.equal((await request("/api/v2/files/upload?path=../outside&filename=empty.txt")).status, 403);
    assert.deepEqual(fs.readdirSync(path.join(panelDir, "data/transfers")), [], "temporary uploads cleaned up");
  } finally {
    if (gateway) await new Promise(resolve => gateway.close(resolve));
    if (listener) await new Promise(resolve => listener.close(resolve));
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
