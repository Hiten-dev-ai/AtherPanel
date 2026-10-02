import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { Readable } from "node:stream";
import AdmZip from "adm-zip";
import { inspectServerZip } from "../dist-server/server-import-zip.cjs";
import { registerServerImport } from "../dist-server/server-import.cjs";
import { createTaskStore } from "../dist-server/tasks.cjs";

function archive(entries) {
  const zip = new AdmZip();
  for (const [name, content] of Object.entries(entries)) zip.addFile(name, Buffer.from(content));
  return zip.toBuffer();
}

test("server ZIP import requires the installed JAR, backs up, and replaces the whole directory", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "atherpanel-import-test-"));
  try {
    const root = path.join(temp, "minecraft"), panelDir = path.join(temp, "panel");
    fs.mkdirSync(root);
    const jar = archive({ "META-INF/MANIFEST.MF": "Main-Class: io.papermc.paperclip.Main\n", "paperclip/marker": "paper", "padding.bin": crypto.randomBytes(12_000) });
    fs.writeFileSync(path.join(root, "server.jar"), jar);
    fs.writeFileSync(path.join(root, "server.properties"), "server-port=25566\nrcon.password=secret\n");
    fs.writeFileSync(path.join(root, "old-only.txt"), "old");
    fs.writeFileSync(path.join(root, ".athergrid_identity"), "panel identity");
    const server = { id: "one", name: "Test", dir: root, serviceName: "test", software: "paper", version: "1.21.10", port: 25566 };
    const routes = new Map();
    const router = { get: (name, handler) => routes.set(name, handler), post: (name, handler) => routes.set(name, handler), patch: (name, handler) => routes.set(name, handler) };
    const app = { post: (name, ...handlers) => routes.set(name, handlers.at(-1)) };
    let backupCount = 0, backupFails = false;
    const safety = { acquire: () => () => {}, checkpoint: async () => { backupCount++; if (backupCount === 1) assert.equal(fs.readFileSync(path.join(root, "old-only.txt"), "utf8"), "old"); if (backupFails) throw new Error("backup failed"); } };
    const tasks = createTaskStore(panelDir);
    safety.lock = async () => safety.acquire();
    const d = { panelDir, accounts: { current: () => ({ id: "admin", username: "admin", role: "Admin" }) }, requireAuth: (_req, _res, next) => next(), getServersRegistry: () => [server], getServerDir: () => root, isMinecraftRunning: async () => false, acquireLock: () => true, releaseLock: () => {}, isBlockedPath: () => false,
      resolveSafePath: (relative, base) => { const target = path.resolve(base, relative); assert.ok(target === base || target.startsWith(base + path.sep)); return target; } };
    registerServerImport(router, app, d, safety, tasks, () => {});

    const makeZip = (newName) => archive({ "server.jar": jar, "server.properties": "server-port=25565\nrcon.password=imported\n", [newName]: "new" });
    const zipFile = path.join(temp, "valid.zip");
    fs.writeFileSync(zipFile, makeZip("new-world/level.dat"));
    const preview = await inspectServerZip(zipFile, path.join(root, "server.jar"), "paper", "1.21.10");
    assert.equal(preview.files, 3);
    const otherJar = archive({ "META-INF/MANIFEST.MF": "Main-Class: io.papermc.paperclip.Main\n", "paperclip/marker": "paper", "padding.bin": crypto.randomBytes(12_000) });
    const wrongZip = path.join(temp, "wrong.zip");
    fs.writeFileSync(wrongZip, archive({ "server.jar": otherJar, "server.properties": "motd=wrong" }));
    await assert.rejects(inspectServerZip(wrongZip, path.join(root, "server.jar"), "paper", "1.21.10"), /does not match/);

    async function upload(buffer) {
      const req = Readable.from([buffer]);
      req.headers = { "x-server-id": server.id, "content-length": String(buffer.length) };
      req.query = { serverId: server.id };
      let result;
      const res = { status(code) { this.code = code; return this; }, json(payload) { result = payload; return payload; } };
      await routes.get("/api/v2/server-import/upload")(req, res);
      assert.ok(result.token, result.error);
      return result.token;
    }
    async function apply(token) {
      const request = { headers: { "x-server-id": server.id }, query: { serverId: server.id }, body: { token } };
      const response = await routes.get("/api/v2/server-import/apply")({ env: { incoming: request }, json: (payload) => payload });
      assert.ok(response.taskId, response.error);
      for (let i = 0; i < 100; i++) {
        const task = tasks.list().find(item => item.id === response.taskId);
        if (task?.state === "complete" || task?.state === "failed") return task;
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      throw new Error("Import did not settle");
    }
    const first = await apply(await upload(makeZip("new-world/level.dat")));
    assert.equal(first.state, "complete", first.detail);
    assert.equal(backupCount, 1);
    assert.equal(fs.existsSync(path.join(root, "old-only.txt")), false);
    assert.equal(fs.readFileSync(path.join(root, "new-world", "level.dat"), "utf8"), "new");
    assert.equal(fs.readFileSync(path.join(root, ".athergrid_identity"), "utf8"), "panel identity");
    assert.match(fs.readFileSync(path.join(root, "server.properties"), "utf8"), /server-port=25566/);
    const old = fs.readdirSync(temp).find(name => name.startsWith(".atherpanel-preimport-one-"));
    assert.ok(old);
    assert.equal(fs.readFileSync(path.join(temp, old, "old-only.txt"), "utf8"), "old");

    const policy = { limitFiles: false, fileMb: 1, limitZips: false, zipGb: 1 };
    const savedPolicy = routes.get("/api/v2/upload-settings")({ env: { incoming: { body: policy } }, json: payload => payload });
    assert.equal(savedPolicy.limitFiles, false);
    const request = { headers: { "x-server-id": server.id }, query: { serverId: server.id }, body: { total: 2 } };
    let batchResult;
    const batchResponse = { status(code) { this.code = code; return this; }, json(payload) { batchResult = payload; return payload; } };
    await routes.get("/api/v2/files/upload-batch/start")(request, batchResponse);
    assert.ok(batchResult.batchId);
    const batchId = batchResult.batchId;
    assert.equal(backupCount, 2, "folder upload takes one backup before receiving files");
    for (const filename of ["a.txt", "b.txt"]) {
      const bytes = Buffer.from(filename);
      const uploadRequest = Readable.from([bytes]);
      uploadRequest.headers = { "x-server-id": server.id, "content-length": String(bytes.length) };
      uploadRequest.query = { serverId: server.id, path: "uploaded/subfolder", filename, batchId };
      let result;
      const response = { status(code) { this.code = code; return this; }, json(payload) { result = payload; return payload; } };
      await routes.get("/api/v2/files/upload")(uploadRequest, response);
      assert.equal(result.success, true, result.error);
      assert.equal(fs.readFileSync(path.join(root, "uploaded", "subfolder", filename), "utf8"), filename);
    }
    request.body = { batchId };
    await routes.get("/api/v2/files/upload-batch/finish")(request, batchResponse);
    assert.equal(tasks.list().find(task => task.id === batchId).state, "complete");

    backupFails = true;
    const second = await apply(await upload(makeZip("second-world/level.dat")));
    assert.equal(second.state, "failed");
    assert.equal(fs.existsSync(path.join(root, "second-world")), false);
    assert.equal(fs.readFileSync(path.join(root, "new-world", "level.dat"), "utf8"), "new");
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});
