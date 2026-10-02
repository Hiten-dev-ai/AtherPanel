import fs = require("node:fs");
import path = require("node:path");
import crypto = require("node:crypto");
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const exec = promisify(execFile);

// One gate spans snapshot AND mutation, including background jobs.
export function createSafety(d: any) {
  const active = new Set<string>();
  const waiters = new Map<string, ((release: () => void) => void)[]>();
  function granted(id: string) {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const queue = waiters.get(id);
      const next = queue?.shift();
      if (!queue?.length) waiters.delete(id);
      if (next) next(granted(id));
      else active.delete(id);
    };
  }
  function acquire(id: string) {
    if (active.has(id)) throw new Error("Another change is running on this server. Please retry when it finishes.");
    active.add(id);
    return granted(id);
  }
  async function lock(id: string): Promise<() => void> {
    if (!active.has(id)) return acquire(id);
    return new Promise(resolve => {
      const queue = waiters.get(id) || [];
      queue.push(resolve); waiters.set(id, queue);
    });
  }
  async function wait(id: string) { const release = await lock(id); release(); }
  async function checkpoint(server: any, reason: string) {
    const root = fs.realpathSync(d.getServerDir(server));
    const directory = path.join(d.panelDir, "data", "safety-backups", String(server.id).replace(/[^a-zA-Z0-9_-]/g, "_"));
    const name = `${new Date().toISOString().replace(/[:.]/g, "-")}-${crypto.randomUUID().slice(0, 8)}`;
    const snapshot = path.join(directory, name);
    const relative = path.relative(root, snapshot);
    if (!relative.startsWith(".." + path.sep) && !path.isAbsolute(relative))
      throw new Error("Safety backups must be stored outside the Minecraft directory.");
    fs.mkdirSync(snapshot, { recursive: true, mode: 0o700 });
    const archive = path.join(snapshot, "server.tar.gz");
    const mirror = path.join(snapshot, "server");
    let savingPaused = false;
    try {
      if (await d.isMinecraftRunning(server.serviceName || "minecraft")) {
        // RCON reports errors as {success:false}, not only exceptions.
        savingPaused = true;
        const pause = await d.executeRcon("save-off", server);
        if (!pause.success) throw new Error("Could not pause world saves for the safety backup.");
        const flush = await d.executeRcon("save-all flush", server);
        if (!flush.success) throw new Error("Could not flush the world for the safety backup.");
      }
      const run = d.safetyExec || exec;
      // Complete immutable copies; unchanged files link to a PREVIOUS snapshot,
      // never to the live server. rsync replaces changed files rather than
      // writing into those shared inodes. No compression in the mutation path.
      const previous = fs.readdirSync(directory).sort().reverse().find(candidate => {
        if (candidate === name) return false;
        try {
          const meta = JSON.parse(fs.readFileSync(path.join(directory, candidate, "metadata.json"), "utf8"));
          return meta.complete === true && meta.format === "directory" && meta.server?.id === server.id;
        } catch { return false; }
      });
      fs.mkdirSync(mirror, { mode: 0o700 });
      let format = "directory";
      try {
        await run("rsync", ["-a", "--delete", "--modify-window=-1", "--exclude=/backups", "--exclude=/logs", "--exclude=/.atherpanel-update-*",
          ...(previous ? ["--link-dest=" + path.join(directory, previous, "server")] : []), root + path.sep, mirror + path.sep],
          { timeout: 15 * 60_000, maxBuffer: 1024 * 1024 });
        for (const essential of ["server.properties", "server.jar"]) {
          const source = path.join(root, essential), copy = path.join(mirror, essential);
          if (fs.existsSync(source) && (!fs.existsSync(copy) || fs.statSync(copy).size !== fs.statSync(source).size))
            throw new Error("The safety snapshot did not contain " + essential);
        }
      } catch (error: any) {
        if (error.code !== "ENOENT") throw error;
        // Portable fallback for hosts without rsync; never skip the backup.
        format = "archive";
        await run("tar", ["-czf", archive, "--exclude=./backups", "--exclude=./logs", "--exclude=./.atherpanel-update-*", "-C", root, "."], { timeout: 15 * 60_000, maxBuffer: 1024 * 1024 });
        fs.chmodSync(archive, 0o600);
        await run("tar", ["-tzf", archive], { timeout: 120_000, maxBuffer: 64 * 1024 * 1024 });
      }
      let serviceUnit = "";
      const service = String(server.serviceName || "minecraft").replace(/\.service$/, "");
      if (/^[a-zA-Z0-9_-]+$/.test(service)) {
        try { serviceUnit = fs.readFileSync(`/etc/systemd/system/${service}.service`, "utf8"); } catch {}
      }
      fs.writeFileSync(path.join(snapshot, "metadata.json"), JSON.stringify({ at: new Date().toISOString(), reason, server, serviceUnit, format, complete: true }, null, 2), { mode: 0o600 });
      return snapshot;
    } catch (error) {
      throw new Error(`Safety backup failed; no change was applied. ${(error as Error).message}`);
    } finally {
      if (savingPaused) {
        const resumed = await d.executeRcon("save-on", server);
        if (!resumed.success) throw new Error("World saving could not be re-enabled. No change was applied; check the server console.");
      }
    }
  }
  return { acquire, lock, wait, checkpoint, busy: (id: string) => active.has(id) };
}

export function needsSafetyBackup(method: string, route: string, body: any = {}) {
  if (["GET", "HEAD", "OPTIONS"].includes(method)) return false;
  if (/^\/api\/(?:v2\/)?console\/command$/.test(route)) {
    const command = String(body.command || "").trim().replace(/^\//, "");
    // Invalid input is rejected by the command handler before execution.
    if (!command || command.length > 1000 || /[\r\n\0]/.test(command)) return false;
    return !/^(?:(?:minecraft:)?list|(?:spigot:)?tps|(?:bukkit:)?(?:version|plugins|help))(?:\s.*)?$/i.test(command)
      && !/^(?:minecraft:)?(?:whitelist\s+list|banlist(?:\s+(?:players|ips))?|time\s+query\s+(?:daytime|gametime|day)|seed|gamerule\s+[a-zA-Z]+)$/i.test(command);
  }
  return /^\/api\/files\/(save|delete|create|move|upload|copy)$/.test(route)
    || /^\/api\/(plugins|mods)\//.test(route) && !route.endsWith("/sync-index")
    || /^\/api\/plugin-configs\/(save|fields|file)$/.test(route)
    // Hardware only changes the systemd unit; its handler keeps the original
    // unit for rollback. Archiving the whole world makes this save take minutes.
    || /^\/api\/(config|ports(?:\/[^/]+)?|worlds\/(set-active|reset-dimension|create)|players\/action|modrinth\/install|backups\/restore|server\/domain)$/.test(route)
    || method === "DELETE" && /^\/api\/servers\/[^/]+$/.test(route)
    || route === "/api/v2/identity";
}

export function registerSafety(app: any, d: any, safety: ReturnType<typeof createSafety>) {
  app.use(async (req: any, res: any, next: any) => {
    const manualBackup = req.method === "POST" && req.path === "/api/backups/create";
    if (!manualBackup && !needsSafetyBackup(req.method, req.path, req.body)) return next();
    d.requireAuth(req, res, async () => {
      const id = req.method === "DELETE" && req.path.startsWith("/api/servers/") ? decodeURIComponent(req.path.slice("/api/servers/".length)) : null;
      const server = id ? d.getServersRegistry().find((s: any) => s.id === id) : d.getServerContext(req);
      if (!server) return res.status(404).json({ error: "Server not found." });
      let release: (() => void) | undefined;
      let handedOff = false;
      try {
        if (req.panelTaskId) d.tasks?.update(req.panelTaskId, { phase: "Waiting for other server operations" });
        release = await safety.lock(server.id);
        if (req.panelTaskId) d.tasks?.update(req.panelTaskId, { phase: "Copying the safety snapshot" });
        if (!manualBackup) await safety.checkpoint(server, `${req.method} ${req.path}`);
        if (res.destroyed) return;
        // Finish, rather than client disconnect, owns release while the handler runs.
        res.once("finish", release);
        const end = res.end;
        res.end = function (...args: any[]) { try { return end.apply(this, args); } finally { release?.(); } };
        handedOff = true;
        if (req.panelTaskId) d.tasks?.update(req.panelTaskId, { phase: "Saving changes" });
        next();
      } catch (error) {
        res.status(409).json({ error: (error as Error).message });
      } finally {
        if (!handedOff) release?.();
      }
    });
  });
}
