import fs = require("node:fs");
import path = require("node:path");
import crypto = require("node:crypto");
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { inspectServerZip, extractServerZip } from "./server-import-zip.cjs";
import type { createSafety } from "./safety.cjs";
import type { createTaskStore } from "./tasks.cjs";

type Policy = { limitFiles: boolean; fileMb: number; limitZips: boolean; zipGb: number };
const defaults: Policy = { limitFiles: true, fileMb: 35, limitZips: true, zipGb: 8 };
type Staged = {
  file: string; serverId: string; accountId: string; createdAt: number;
  preview: Awaited<ReturnType<typeof inspectServerZip>>; jobId?: string;
};
type Batch = { serverId: string; accountId: string; total: number; done: number; taskId: string; createdAt: number };

function validPolicy(value: any): value is Policy {
  return value && typeof value.limitFiles === "boolean" && typeof value.limitZips === "boolean" &&
    Number.isInteger(value.fileMb) && value.fileMb >= 1 && value.fileMb <= 51_200 &&
    Number.isInteger(value.zipGb) && value.zipGb >= 1 && value.zipGb <= 50;
}

function keepManagedProperties(importedFile: string, currentFile: string, server: any) {
  const current = fs.existsSync(currentFile) ? fs.readFileSync(currentFile, "utf8") : "";
  let content = fs.readFileSync(importedFile, "utf8");
  const currentValue = (key: string) => current.split(/\r?\n/).find(line => line.startsWith(`${key}=`))?.slice(key.length + 1);
  const managed: Record<string, string | undefined> = {
    "server-ip": currentValue("server-ip") || "",
    "server-port": String(server.port),
    "enable-rcon": "true",
    "rcon.port": String(server.rconPort || 25575),
    "rcon.password": server.rconPassword || currentValue("rcon.password") || "",
    "enable-query": currentValue("enable-query"),
    "query.port": currentValue("query.port"),
  };
  for (const [key, value] of Object.entries(managed)) {
    if (value === undefined) continue;
    const lines = content.split(/\r?\n/).filter(line => !line.startsWith(`${key}=`));
    lines.push(`${key}=${value}`);
    content = lines.join("\n");
  }
  fs.writeFileSync(importedFile, content, { mode: 0o600 });
}

export function registerServerImport(router: any, app: any, d: any,
  safety: ReturnType<typeof createSafety>, tasks: ReturnType<typeof createTaskStore>,
  onImported: (server: any) => void) {
  if (typeof d.resolveSafePath !== "function" || typeof d.isBlockedPath !== "function")
    throw new Error("The backend file safety adapter is unavailable.");
  const dataDir = path.join(d.panelDir, "data");
  const transferDir = path.join(dataDir, "transfers");
  const policyFile = path.join(dataDir, "upload-settings.json");
  fs.mkdirSync(transferDir, { recursive: true, mode: 0o700 });
  const staged = new Map<string, Staged>();
  const batches = new Map<string, Batch>();
  const readPolicy = (): Policy => {
    try { const value = JSON.parse(fs.readFileSync(policyFile, "utf8")); return validPolicy(value) ? value : defaults; }
    catch { return defaults; }
  };
  function cleanup() {
    const now = Date.now();
    for (const [id, item] of staged) if (now - item.createdAt > 24 * 60 * 60_000) {
      staged.delete(id);
      fs.rmSync(item.file, { force: true });
    }
    for (const [id, batch] of batches) if (now - batch.createdAt > 2 * 60 * 60_000) {
      batches.delete(id);
      tasks.fail(batch.taskId, "Folder upload did not finish.");
    }
    for (const name of fs.readdirSync(transferDir)) {
      if (!/^[a-f0-9-]{36}\.(?:zip|part|old)$/.test(name)) continue;
      const file = path.join(transferDir, name);
      try { if (now - fs.statSync(file).mtimeMs > 24 * 60 * 60_000) fs.rmSync(file, { force: true }); }
      catch {}
    }
  }
  cleanup();
  const timer = setInterval(cleanup, 60 * 60_000);
  timer.unref();
  function selected(req: any) {
    const id = req.headers["x-server-id"] || req.query?.serverId;
    if (typeof id !== "string") return null;
    return d.getServersRegistry().find((server: any) => server.id === id) || null;
  }
  function current(c: any) {
    const req = c.env.incoming;
    return { account: d.accounts.current(req), server: selected(req) };
  }
  function access(c: any, token: string) {
    const { account, server } = current(c);
    const item = staged.get(token);
    if (!account || !server || !item || item.accountId !== account.id || item.serverId !== server.id)
      return null;
    return { item, server };
  }
  function roomFor(bytes: number, directory = transferDir) {
    const stat = fs.statfsSync(directory);
    return stat.bavail * stat.bsize > bytes + 1024 ** 3;
  }
  async function receive(req: any, target: string, limitBytes: number | null, taskId?: string, allowEmpty = false) {
    const announced = Number(req.headers["content-length"]);
    if (limitBytes !== null && Number.isFinite(announced) && announced > limitBytes)
      throw Object.assign(new Error("This upload exceeds the configured size limit."), { status: 413 });
    if (Number.isFinite(announced) && announced > 0 && !roomFor(announced))
      throw Object.assign(new Error("The VPS does not have enough free space for this upload."), { status: 507 });
    let bytes = 0, lastReport = 0;
    const guard = new Transform({ transform(chunk, _encoding, callback) {
      bytes += chunk.length;
      if (limitBytes !== null && bytes > limitBytes)
        return callback(Object.assign(new Error("This upload exceeds the configured size limit."), { status: 413 }));
      if (taskId && bytes - lastReport >= 32 * 1024 ** 2) {
        lastReport = bytes;
        tasks.update(taskId, { phase: `${Math.round(bytes / 1024 ** 2)} MB uploaded`,
          progress: announced > 0 ? Math.min(99, Math.round(bytes / announced * 100)) : null });
      }
      callback(null, chunk);
    } });
    await pipeline(req, guard, fs.createWriteStream(target, { flags: "wx", mode: 0o600 }));
    if (!bytes && !allowEmpty) throw Object.assign(new Error("Choose a non-empty ZIP archive."), { status: 400 });
    return bytes;
  }
  router.get("/api/v2/upload-settings", (c: any) =>
    d.accounts.current(c.env.incoming)?.role === "Admin"
      ? c.json(readPolicy()) : c.json({ error: "Admin access required." }, 403));
  router.patch("/api/v2/upload-settings", (c: any) => {
    if (d.accounts.current(c.env.incoming)?.role !== "Admin")
      return c.json({ error: "Admin access required." }, 403);
    const value = c.env.incoming.body;
    if (!validPolicy(value)) return c.json({ error: "Choose valid file and ZIP upload limits." }, 400);
    const temp = `${policyFile}.${crypto.randomUUID()}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(value), { mode: 0o600 });
    fs.renameSync(temp, policyFile);
    return c.json({ success: true, ...value });
  });

  app.post("/api/v2/files/upload-batch/start", d.requireAuth, async (req: any, res: any) => {
    const server = selected(req), account = d.accounts.current(req);
    const total = Number(req.body?.total);
    if (!server) return res.status(404).json({ error: "Server not found." });
    if (!Number.isInteger(total) || total < 1 || total > 20_000)
      return res.status(400).json({ error: "Choose a folder with 1–20,000 files." });
    const task = tasks.begin("upload", `Uploading folder · ${server.name}`, server.id, "Waiting for files");
    tasks.update(task.id, { state: "running", phase: "Backing up before folder upload", progress: 0 });
    const backup = tasks.begin("backup", `Backing up before folder upload - ${server.name}`, server.id, "Archiving current server");
    tasks.update(backup.id, { state: "running" });
    let release: (() => void) | undefined;
    try {
      release = await safety.lock(server.id);
      await safety.checkpoint(server, "Before folder upload");
      tasks.complete(backup.id);
    } catch (error) {
      tasks.fail(backup.id, (error as Error).message);
      tasks.fail(task.id, "Folder upload did not start because its backup failed.");
      return res.status(409).json({ error: (error as Error).message });
    } finally { release?.(); }
    tasks.update(task.id, { phase: "Waiting for files" });
    batches.set(task.id, { serverId: server.id, accountId: account.id, total, done: 0, taskId: task.id, createdAt: Date.now() });
    res.json({ batchId: task.id });
  });
  app.post("/api/v2/files/upload-batch/finish", d.requireAuth, (req: any, res: any) => {
    const batch = batches.get(req.body?.batchId);
    const account = d.accounts.current(req), server = selected(req);
    if (!batch || batch.accountId !== account.id || batch.serverId !== server?.id)
      return res.status(404).json({ error: "Folder upload task not found." });
    batches.delete(batch.taskId);
    if (batch.done !== batch.total) {
      tasks.fail(batch.taskId, `${batch.done} of ${batch.total} files uploaded.`);
      return res.status(409).json({ error: "Folder upload did not finish." });
    }
    tasks.complete(batch.taskId, `${batch.done} files uploaded.`);
    res.json({ success: true });
  });
  app.post("/api/v2/files/upload-batch/abort", d.requireAuth, (req: any, res: any) => {
    const batch = batches.get(req.body?.batchId);
    const account = d.accounts.current(req), server = selected(req);
    if (!batch || batch.accountId !== account.id || batch.serverId !== server?.id)
      return res.status(404).json({ error: "Folder upload task not found." });
    batches.delete(batch.taskId);
    tasks.fail(batch.taskId, `${batch.done} of ${batch.total} files uploaded before the upload stopped.`);
    res.json({ success: true });
  });

  app.post("/api/v2/files/upload", d.requireAuth, async (req: any, res: any) => {
    const server = selected(req), account = d.accounts.current(req);
    if (!server) return res.status(404).json({ error: "Server not found." });
    const batch = typeof req.query.batchId === "string" ? batches.get(req.query.batchId) : undefined;
    if (req.query.batchId && (!batch || batch.accountId !== account.id || batch.serverId !== server.id))
      return res.status(404).json({ error: "Folder upload task not found." });
    const name = req.query.filename, dir = req.query.path || "";
    if (typeof name !== "string" || typeof dir !== "string" ||
        !name || name === "." || name === ".." || path.basename(name) !== name || /[\\/\0-\x1f]/.test(name))
      return res.status(400).json({ error: "Choose a valid filename." });
    const root = d.getServerDir(server);
    let target: string;
    try {
      target = d.resolveSafePath(path.join(dir, name), root);
      if (d.isBlockedPath(target) || path.relative(root, target).split(path.sep).some((part: string) => part.startsWith(".athergrid_") || [".git", ".ssh"].includes(part)) ||
          path.relative(root, target).toLowerCase() === "server.jar")
        throw new Error("This is a protected server file.");
      d.resolveSafePath(dir, root);
    } catch (error) { return res.status(403).json({ error: (error as Error).message }); }
    const temporary = path.join(transferDir, `${crypto.randomUUID()}.part`);
    try {
      const policy = readPolicy();
      const bytes = await receive(req, temporary, policy.limitFiles ? policy.fileMb * 1024 ** 2 : null,
        batch?.taskId || req.panelTaskId, true);
      const release = await safety.lock(server.id);
      try {
        target = d.resolveSafePath(path.join(dir, name), root);
        if (req.query.overwrite === "0" && fs.existsSync(target))
          throw Object.assign(new Error(`${name} already exists. Enable replacement or rename the local file.`), { status: 409 });
        if (!batch) {
          const backup = tasks.begin("backup", `Backing up before file upload - ${server.name}`, server.id, "Archiving current server");
          tasks.update(backup.id, { state: "running" });
          tasks.update(req.panelTaskId, { phase: "Backing up before file upload" });
          try { await safety.checkpoint(server, "Before file upload"); tasks.complete(backup.id); }
          catch (error) { tasks.fail(backup.id, (error as Error).message); throw error; }
        }
        const parent = d.resolveSafePath(dir, root);
        fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
        const realParent = fs.realpathSync(parent), realRoot = fs.realpathSync(root);
        if (realParent !== realRoot && !realParent.startsWith(realRoot + path.sep))
          throw new Error("The destination folder points outside the server.");
        target = d.resolveSafePath(path.join(dir, name), root);
        if (req.query.overwrite === "0" && fs.existsSync(target))
          throw Object.assign(new Error(`${name} already exists. Enable replacement or rename the local file.`), { status: 409 });
        if (fs.existsSync(target) && fs.lstatSync(target).isDirectory())
          throw new Error("A folder already uses that filename.");
        const old = path.join(transferDir, `${crypto.randomUUID()}.old`);
        const hadOld = fs.existsSync(target);
        if (hadOld) fs.renameSync(target, old);
        try { fs.renameSync(temporary, target); }
        catch (error) { if (hadOld) fs.renameSync(old, target); throw error; }
        if (hadOld) fs.rmSync(old, { force: true });
      } finally { release(); }
      if (batch) {
        batch.done++;
        tasks.update(batch.taskId, { phase: `${batch.done} of ${batch.total} files`,
          progress: Math.round(batch.done / batch.total * 100) });
      }
      res.json({ success: true, filename: name, sizeBytes: bytes });
    } catch (error) {
      if (batch) tasks.fail(batch.taskId, (error as Error).message);
      res.status((error as any).status || 400).json({ error: (error as Error).message });
    } finally { fs.rmSync(temporary, { force: true }); }
  });

  app.post("/api/v2/server-import/upload", d.requireAuth, async (req: any, res: any) => {
    const server = selected(req), account = d.accounts.current(req);
    if (!server) return res.status(404).json({ error: "Server not found." });
    const token = crypto.randomUUID();
    const file = path.join(transferDir, `${token}.zip`);
    try {
      const policy = readPolicy();
      await receive(req, file, policy.limitZips ? policy.zipGb * 1024 ** 3 : null, req.panelTaskId);
      tasks.update(req.panelTaskId, { phase: "Checking ZIP and software", progress: 99 });
      const preview = await inspectServerZip(file, path.join(d.getServerDir(server), "server.jar"), server.software, server.version);
      staged.set(token, { file, serverId: server.id, accountId: account.id, createdAt: Date.now(), preview });
      res.json({ token, preview });
    } catch (error) {
      fs.rmSync(file, { force: true });
      res.status((error as any).status || 422).json({ error: (error as Error).message });
    }
  });

  router.post("/api/v2/server-import/apply", async (c: any) => {
    const token = c.env.incoming.body?.token;
    const found = typeof token === "string" ? access(c, token) : null;
    if (!found) return c.json({ error: "Upload this ZIP again before importing." }, 404);
    const { item, server } = found;
    if (item.jobId) return c.json({ taskId: item.jobId }, 202);
    if (await d.isMinecraftRunning(server.serviceName || "minecraft"))
      return c.json({ error: "Stop the server before importing its files." }, 409);
    let release: () => void;
    try { release = safety.acquire(server.id); }
    catch (error) { return c.json({ error: (error as Error).message }, 409); }
    if (!d.acquireLock("restore", d.accounts.current(c.env.incoming).username)) {
      release();
      return c.json({ error: "Another backup, restore, or update is running." }, 409);
    }
    const job = tasks.begin("import", `Importing server ZIP · ${server.name}`, server.id, "Waiting for backup");
    item.jobId = job.id;
    void (async () => {
      let staging = "";
      try {
        tasks.update(job.id, { state: "running", phase: "Checking available space" });
        if (!roomFor(item.preview.unpackedBytes + fs.statSync(item.file).size, path.dirname(d.getServerDir(server))))
          throw new Error("The VPS needs more free space to extract this ZIP and keep a backup.");
        if (await d.isMinecraftRunning(server.serviceName || "minecraft"))
          throw new Error("The server started before import. Stop it and retry.");
        const backup = tasks.begin("backup", `Backing up before import · ${server.name}`, server.id, "Archiving current server");
        tasks.update(backup.id, { state: "running" });
        tasks.update(job.id, { phase: "Backing up current server" });
        try { await safety.checkpoint(server, "Before server ZIP import"); tasks.complete(backup.id); }
        catch (error) { tasks.fail(backup.id, (error as Error).message); throw error; }
        if (await d.isMinecraftRunning(server.serviceName || "minecraft"))
          throw new Error("The server started during backup. Stop it and retry.");
        const root = d.getServerDir(server);
        staging = fs.mkdtempSync(path.join(path.dirname(root), ".atherpanel-import-"));
        const incoming = path.join(staging, "incoming");
        const previous = path.join(path.dirname(root), `.atherpanel-preimport-${server.id}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`);
        fs.mkdirSync(incoming);
        tasks.update(job.id, { phase: "Extracting checked files" });
        await extractServerZip(item.file, incoming, item.preview.root);
        const importedProperties = path.join(incoming, "server.properties");
        if (fs.existsSync(importedProperties))
          keepManagedProperties(importedProperties, path.join(root, "server.properties"), server);
        // Keep panel-managed identity. All game data outside that reserved
        // namespace is replaced by the contents of the uploaded ZIP.
        for (const name of fs.readdirSync(root)) {
          if (name.startsWith(".athergrid_") || name === "eula.txt" && !fs.existsSync(path.join(incoming, name)))
            fs.cpSync(path.join(root, name), path.join(incoming, name), { recursive: true, dereference: false });
        }
        if (await d.isMinecraftRunning(server.serviceName || "minecraft"))
          throw new Error("The server started during extraction. Stop it and retry.");
        tasks.update(job.id, { phase: "Replacing server files" });
        fs.renameSync(root, previous);
        try {
          fs.renameSync(incoming, root);
        } catch (error) {
          try { fs.renameSync(previous, root); }
          catch (rollback) { throw new Error(`Import failed and rollback needs attention: ${(rollback as Error).message}. Previous files: ${previous}`); }
          throw error;
        }
        try { onImported(server); }
        catch (error) { console.error("[Server ZIP import] Cache refresh failed:", error); }
        fs.rmSync(item.file, { force: true });
        tasks.complete(job.id, `Import complete. Start the server to use these files. Previous files retained at ${previous}.`);
      } catch (error) {
        item.jobId = undefined;
        tasks.fail(job.id, (error as Error).message);
      } finally {
        if (staging) fs.rmSync(staging, { recursive: true, force: true });
        d.releaseLock("restore");
        release();
      }
    })();
    return c.json({ taskId: job.id }, 202);
  });
  router.get("/api/v2/server-import/status", (c: any) => {
    const token = c.req.query("token");
    const found = token ? access(c, token) : null;
    if (!found) return c.json({ error: "Import task not found." }, 404);
    const task = tasks.list().find(value => value.id === found.item.jobId);
    return c.json({ task: task || null });
  });
}
