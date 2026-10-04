import { registerIssues } from "./issues.cjs";
import fs = require("node:fs");
import path = require("node:path");
import crypto = require("node:crypto");
import os = require("node:os");
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Hono } from "hono";
import { getRequestListener } from "@hono/node-server";
import { streamSSE } from "hono/streaming";
import { resolveRelease, downloadRelease } from "./releases.cjs";
import { registerCreation } from "./creation.cjs";
import { registerRecovery } from "./recovery.cjs";
import { createSafety, registerSafety } from "./safety.cjs";
import { registerPower } from "./power.cjs";
import { registerNotifications } from "./notifications.cjs";
import { createTaskStore, registerTaskFeed } from "./tasks.cjs";
import { registerServerImport } from "./server-import.cjs";
import { javaStatus, preparePower, waitForReady } from "./java-runtime.cjs";
import { registerBackups } from "./backups.cjs";
import { readDescriptor, needsIndex, syncInstalledIndex } from "./extension-index.cjs";
import { searchFiles } from "./file-search.cjs";
import { registerFileDelete } from "./file-delete.cjs";
const exec = promisify(execFile);

// Adapter boundary to the established operation service. All new routes are Hono.
function register(app: any, d: any) {
  const router = new Hono<any>(),
    dataDir = path.join(d.panelDir, "data"),
    stateFile = path.join(dataDir, "restart-state.json");
  fs.mkdirSync(dataDir, { recursive: true });
  const tasks = createTaskStore(d.panelDir);
  registerTaskFeed(app, d, tasks);
  const safety = createSafety(d);
  registerBackups(app, d, safety, tasks, server => {
    extensionCache.clear(); searchCache.clear(); softwareCache.clear(); snapshots.clear();
    mark(server, "Server backup restored");
  });
  registerFileDelete(app, d, safety, tasks);
  registerSafety(app, { ...d, tasks }, safety);
  registerNotifications(app, d);
  const read = (file: string, fallback: any) => {
    try {
      return JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      return fallback;
    }
  };
  const write = (file: string, value: unknown) => {
    const temp = `${file}.${crypto.randomUUID()}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(value, null, 2), { mode: 0o600 });
    fs.renameSync(temp, file);
  };
  let restartState = read(stateFile, {});
  const context = (c: any) => d.getServerContext(c.env.incoming);
  const body = (c: any) => c.env.incoming.body || {};
  async function service(s: any) {
    const { stdout } = await exec(
      "systemctl",
      [
        "show",
        s.serviceName || "minecraft",
        "--property=MainPID,ActiveState,MemoryCurrent,CPUUsageNSec,ControlGroup",
      ],
      { timeout: 4000 },
    );
    return Object.fromEntries(
      stdout
        .trim()
        .split("\n")
        .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
    );
  }
  function mark(s: any, reason: string) {
    const item = restartState[s.id] || { reasons: [], pid: null };
    if (!item.reasons.some((r: any) => r.label === reason))
      item.reasons.push({ label: reason, at: new Date().toISOString() });
    restartState[s.id] = item;
    write(stateFile, restartState);
  }
  function clear(s: any) {
    if (restartState[s.id]) {
      delete restartState[s.id];
      write(stateFile, restartState);
    }
  }
  router.use("*", async (c, next) => {
    if (
      !c.req.path.startsWith("/api/v2/auth/") &&
      !d.accounts.current(c.env.incoming)
    )
      return c.json({ error: "Authentication required." }, 401);
    if (
      !c.req.path.startsWith("/api/v2/auth/") &&
      !c.req.path.startsWith("/api/v2/email-settings") &&
      !c.req.path.startsWith("/api/v2/ai-settings") &&
      !["/api/v2/software/versions", "/api/v2/servers/create"].includes(
        c.req.path,
      )
    ) {
      const requested = c.req.header("x-server-id") || c.req.query("serverId");
      if (
        requested &&
        !d.getServersRegistry().some((s: any) => s.id === requested)
      )
        return c.json({ error: "Server not found." }, 404);
    }
    await next();
  });
  router.onError((error, c) => {
    console.error("[Panel v2]", error.message);
    return c.json({ error: error.message || "The operation failed." }, 500);
  });
  registerRecovery(router, dataDir, d.accounts);
  registerCreation(router, d);
  router.get("/api/v2/files/search", async (c) => {
    const query = (c.req.query("q") || "").trim();
    if (query.length > 256) return c.json({ error: "Use a search of 256 characters or fewer." }, 400);
    return c.json(await searchFiles(d.getServerDir(context(c)), query));
  });
  router.get("/api/v2/java", c => c.json(javaStatus(context(c), d)));
  const snapshots = new Map<string, any>(),
    pendingMetrics = new Map<string, Promise<any>>(),
    tpsCache = new Map<string, any>();
  async function metrics(s: any) {
    const previous = snapshots.get(s.id),
      now = Date.now();
    if (previous && now - previous.time < 2500) return previous.result;
    if (pendingMetrics.has(s.id)) return pendingMetrics.get(s.id);
    const work = (async () => {
      const unit = await service(s),
        online = unit.ActiveState === "active",
        pid = Number(unit.MainPID) || 0;
      let allocation = previous?.allocation;
      if (!allocation || now - (previous?.allocationTime || 0) > 60000)
        allocation = await d.getMemoryAllocation(s);
      const threads = Math.max(
        1,
        Number(allocation.unitText?.match(/ActiveProcessorCount=(\d+)/)?.[1]) ||
          os.availableParallelism(),
      );
      const cpuNs = Number(unit.CPUUsageNSec) || 0,
        elapsed =
          previous && pid === previous.pid ? (now - previous.time) / 1000 : 0,
        cpuPercent =
          online && elapsed
            ? Math.max(
                0,
                Math.min(
                  100,
                  (100 * (cpuNs - previous.cpuNs)) / 1e9 / elapsed / threads,
                ),
              )
            : 0;
      let tps = tpsCache.get(s.id);
      if (online && (!tps || now - tps.time > 10000)) {
        tpsCache.set(s.id, { time: now, value: tps?.value ?? null });
        void (async () => {
          try {
            const r = await d.executeRcon("tps", s),
              text = String(r.response || "")
                .replace(/§[0-9a-fklmnor]/gi, "")
                .replace(/\u001b\[[0-9;]*m/g, "");
            const values = text
              .slice(text.lastIndexOf(":") + 1)
              .match(/\d+(?:\.\d+)?/g);
            tps = {
              time: now,
              value:
                r.success && /TPS/i.test(text) && values
                  ? Math.min(20, Number(values[0]))
                  : null,
            };
          } catch {
            tps = { time: now, value: null };
          }
          tpsCache.set(s.id, tps);
        })();
      }
      const network = fs
        .readFileSync("/proc/net/dev", "utf8")
        .split("\n")
        .slice(2)
        .reduce(
          (n, l) => {
            const [name, raw] = l.split(":");
            if (!raw || name.trim() === "lo") return n;
            const v = raw.trim().split(/\s+/).map(Number);
            return { rx: n.rx + v[0], tx: n.tx + v[8] };
          },
          { rx: 0, tx: 0 },
        );
      let io = { read: 0, write: 0 };
      try {
        const lines = fs.readFileSync(`/proc/${pid}/io`, "utf8");
        io = {
          read: Number(lines.match(/^read_bytes: (\d+)/m)?.[1]) || 0,
          write: Number(lines.match(/^write_bytes: (\d+)/m)?.[1]) || 0,
        };
      } catch {}
      const disk = await fs.promises.statfs(s.dir),
        seconds = previous ? (now - previous.time) / 1000 : 0;
      const state = restartState[s.id];
      if (state && online && state.pid !== null && state.pid !== pid) clear(s);
      else if (state && state.pid === null) {
        state.pid = pid;
        write(stateFile, restartState);
      }
      const result = {
        time: now,
        online,
        pid,
        cpuPercent,
        cpuThreads: threads,
        memoryUsedMb: online
          ? Math.round((Number(unit.MemoryCurrent) || 0) / 1048576)
          : 0,
        memoryMaxMb: allocation.currentMaxMb || 0,
        tps: online ? (tps?.value ?? null) : null,
        diskUsedBytes: (disk.blocks - disk.bfree) * disk.bsize,
        diskTotalBytes: disk.blocks * disk.bsize,
        diskReadBps: elapsed
          ? Math.max(0, (io.read - (previous?.io.read || 0)) / elapsed)
          : 0,
        diskWriteBps: elapsed
          ? Math.max(0, (io.write - (previous?.io.write || 0)) / elapsed)
          : 0,
        networkRxBps: seconds
          ? Math.max(0, (network.rx - previous.network.rx) / seconds)
          : 0,
        networkTxBps: seconds
          ? Math.max(0, (network.tx - previous.network.tx) / seconds)
          : 0,
        networkScope: "VPS",
        diskScope: "VPS capacity / Minecraft I/O",
        restartReasons: restartState[s.id]?.reasons || [],
      };
      snapshots.set(s.id, {
        time: now,
        cpuNs,
        pid,
        network,
        io,
        result,
        allocation,
        allocationTime:
          previous?.allocation === allocation ? previous.allocationTime : now,
      });
      return result;
    })();
    pendingMetrics.set(s.id, work);
    try {
      return await work;
    } finally {
      pendingMetrics.delete(s.id);
    }
  }
  router.get("/api/v2/metrics", async (c) => c.json(await metrics(context(c))));
  function tail(s: any, max = 131072) {
    const file = path.join(s.dir, "logs", "latest.log");
    if (!fs.existsSync(file)) return { lines: [], size: 0 };
    const size = fs.statSync(file).size,
      buffer = Buffer.alloc(Math.min(max, size)),
      fd = fs.openSync(file, "r");
    try {
      fs.readSync(
        fd,
        buffer,
        0,
        buffer.length,
        Math.max(0, size - buffer.length),
      );
    } finally {
      fs.closeSync(fd);
    }
    let text = buffer.toString("utf8");
    if (size > buffer.length) text = text.slice(text.indexOf("\n") + 1);
    return { lines: text.split(/\r?\n/).filter(Boolean).slice(-500), size };
  }
  router.get("/api/v2/console/tail", async (c) => {
    const s = context(c),
      online = await d.isMinecraftRunning(s.serviceName);
    return c.json({ online, ...(online ? tail(s) : { lines: [], size: 0 }) });
  });
  router.get("/api/v2/console/stream", async (c) => {
    const s = context(c);
    if (!(await d.isMinecraftRunning(s.serviceName)))
      return c.json({ error: "Start the server to use the console." }, 409);
    c.header("Cache-Control", "no-cache, no-transform");
    c.header("X-Accel-Buffering", "no");
    return streamSSE(c, async (stream) => {
      let previous = tail(s),
        lastCheck = Date.now();
      await stream.writeSSE({
        data: JSON.stringify({ type: "initial", lines: previous.lines }),
      });
      while (!stream.aborted) {
        await stream.sleep(1500);
        if (stream.aborted) break;
        if (Date.now() - lastCheck > 6000) {
          lastCheck = Date.now();
          if (!(await d.isMinecraftRunning(s.serviceName))) {
            await stream.writeSSE({
              data: JSON.stringify({ type: "stopped" }),
            });
            break;
          }
        }
        const next = tail(s);
        if (next.size !== previous.size) {
          const old = previous.lines.join("\n"),
            all = next.lines.join("\n");
          let lines = next.lines;
          if (next.size > previous.size) {
            let overlap = Math.min(previous.lines.length, next.lines.length);
            while (
              overlap &&
              !all.startsWith(previous.lines.slice(-overlap).join("\n"))
            )
              overlap--;
            lines = next.lines.slice(overlap);
          }
          await stream.writeSSE({
            data: JSON.stringify({ type: "update", lines }),
          });
          previous = next;
        } else
          await stream.writeSSE({
            data: JSON.stringify({ type: "heartbeat" }),
          });
      }
    });
  });
  router.post("/api/v2/console/command", async (c) => {
    const s = context(c),
      command = String(body(c).command || "")
        .trim()
        .replace(/^\//, "");
    if (!(await d.isMinecraftRunning(s.serviceName)))
      return c.json(
        { error: "The server is stopped. Start it before sending commands." },
        409,
      );
    if (!command || command.length > 1000 || /[\r\n\0]/.test(command))
      return c.json(
        { error: "Enter a single command of at most 1000 characters." },
        400,
      );
    const result = await d.executeRcon(command, s);
    if (!result.success)
      return c.json({ error: result.error || "The command failed." }, 502);
    return c.json({
      success: true,
      response: result.response || "",
      hasOutput: !!result.response?.trim(),
      ...(!result.response?.trim() ? { notice: "Command sent. The server returned no text; further output may appear in the live log." } : {}),
    });
  });

  router.get("/api/v2/identity", (c) => {
    const s = context(c),
      props = fs.readFileSync(path.join(s.dir, "server.properties"), "utf8");
    return c.json({
      name: s.name,
      motd: props.match(/^motd=(.*)$/m)?.[1] || "",
      hasIcon: fs.existsSync(path.join(s.dir, "server-icon.png")),
      iconUrl: `/api/v2/icon?serverId=${encodeURIComponent(s.id)}`,
    });
  });
  router.get("/api/v2/icon", (c) => {
    const file = path.join(context(c).dir, "server-icon.png");
    if (!fs.existsSync(file)) return c.notFound();
    c.header("Content-Type", "image/png");
    c.header("Cache-Control", "no-cache");
    return c.body(fs.readFileSync(file));
  });
  router.patch("/api/v2/identity", (c) => {
    const s = context(c),
      b = body(c);
    if (
      b.name !== undefined &&
      (typeof b.name !== "string" || !b.name.trim() || b.name.length > 60)
    )
      return c.json({ error: "Use a server name of 1–60 characters." }, 400);
    if (
      b.motd !== undefined &&
      (typeof b.motd !== "string" ||
        b.motd.length > 256 ||
        /[\r\n]/.test(b.motd))
    )
      return c.json(
        { error: "MOTD must be one line of at most 256 characters." },
        400,
      );
    let icon: Buffer | null = null;
    if (b.iconBase64) {
      icon = Buffer.from(b.iconBase64, "base64");
      if (
        icon.length > 262144 ||
        icon.length < 24 ||
        icon.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
        icon.readUInt32BE(16) !== 64 ||
        icon.readUInt32BE(20) !== 64
      )
        return c.json(
          { error: "Choose a 64 × 64 PNG icon under 256 KB." },
          400,
        );
    }
    if (b.name !== undefined) {
      const servers = d.getServersRegistry();
      servers.find((entry: any) => entry.id === s.id).name = b.name.trim();
      d.saveServersRegistry(servers);
    }
    if (b.motd !== undefined) {
      const file = path.join(s.dir, "server.properties"),
        text = fs.readFileSync(file, "utf8");
      fs.writeFileSync(
        file,
        /^motd=.*$/m.test(text)
          ? text.replace(/^motd=.*$/m, () => `motd=${b.motd}`)
          : `${text}\nmotd=${b.motd}\n`,
      );
    }
    if (icon) fs.writeFileSync(path.join(s.dir, "server-icon.png"), icon);
    mark(s, "Server name, icon or MOTD changed");
    return c.json({
      message: "Server identity saved. Restart to apply it in Minecraft.",
    });
  });

  const onlineCache = new Map<string, { time: number; online: string[] }>();
  router.get("/api/v2/online-players", async (c) => {
    const s = context(c),
      cached = onlineCache.get(s.id);
    if (cached && Date.now() - cached.time < 12000)
      return c.json({
        online: cached.online,
        onlineCount: cached.online.length,
      });
    if (!(await d.isMinecraftRunning(s.serviceName)))
      return c.json({ online: [], onlineCount: 0 });
    const r = await d.executeRcon("list", s);
    if (!r.success)
      return c.json({ error: "Player list is temporarily unavailable." }, 502);
    const text = String(r.response || ""),
      names = (text.includes(":") ? text.slice(text.indexOf(":") + 1) : "")
        .split(",")
        .map((n) => n.trim())
        .filter((n) => /^[a-zA-Z0-9_]{1,16}$/.test(n));
    onlineCache.set(s.id, { time: Date.now(), online: names });
    return c.json({ online: names, onlineCount: names.length });
  });
  const marketCache = new Map<string, { time: number; data: any }>();
  router.get("/api/v2/marketplace", async (c) => {
    const s = context(c),
      core = d.getSoftwareState(s),
      engine = core.software.toLowerCase(),
      hybrid = ["arclight", "archlight", "mohist", "magma", "banner"].includes(
        engine,
      ),
      mods =
        hybrid || ["fabric", "forge", "neoforge", "quilt"].includes(engine),
      plugins =
        hybrid ||
        ["paper", "purpur", "folia", "spigot", "bukkit"].includes(engine),
      type = c.req.query("type") === "mod" ? "mod" : "plugin";
    if (type === "mod" ? !mods : !plugins)
      return c.json(
        { error: "This server software cannot load that extension type." },
        400,
      );
    const incompatible = c.req.query("incompatible") === "true",
      loader = hybrid
        ? core.flavor || core.loader || s.flavor || "neoforge"
        : engine,
      facets: any[] = [[`project_type:${type}`]];
    if (!incompatible) {
      facets.push([`versions:${core.version}`]);
      facets.push(
        type === "mod"
          ? [`categories:${loader}`]
          : engine === "folia"
            ? ["categories:folia"]
            : ["categories:paper", "categories:spigot", "categories:bukkit"],
      );
    }
    const category = c.req.query("category");
    if (category && category !== "all") facets.push([`categories:${category}`]);
    const q = c.req.query("query") || "",
      url = `https://api.modrinth.com/v2/search?${new URLSearchParams({ query: q, facets: JSON.stringify(facets), limit: "18" })}`,
      cached = marketCache.get(url);
    if (cached && Date.now() - cached.time < 30000) return c.json(cached.data);
    const r = await fetch(url, {
      headers: { "User-Agent": "AtherPanel/2.2 (https://panel.athergrid.dev)" },
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok)
      return c.json(
        { error: "Marketplace search is temporarily unavailable." },
        502,
      );
    const data: any = await r.json();
    marketCache.set(url, { time: Date.now(), data: { hits: data.hits || [] } });
    if (marketCache.size > 100)
      marketCache.delete(marketCache.keys().next().value!);
    return c.json({ hits: data.hits || [] });
  });
  const extensionCache = new Map<string, any>();
  const indexing = new Map<string, Promise<any>>();
  function startIndex(s: any, type: string, force = false) {
    const key = `${s.id}:${type}`;
    if (indexing.has(key)) return;
    const task = tasks.begin("index", `Sync ${type} metadata · ${s.name}`, s.id);
    tasks.update(task.id, { state: "running", phase: "Reading installed JARs" });
    const work = syncInstalledIndex(path.join(s.dir, type === "mod" ? "mods" : "plugins"), type === "mod", force,
      { phase: (phase: string) => tasks.update(task.id, { phase }) });
    indexing.set(key, work);
    void work.then(() => tasks.complete(task.id, "Installed extension metadata updated."),
      error => tasks.fail(task.id, error.message)).finally(() => { indexing.delete(key); extensionCache.delete(key); }).catch(console.error);
  }
  for (const type of ["plugin", "mod"]) app.post(`/api/${type}s/sync-index`, d.requireAuth, (req: any, res: any) => {
    startIndex(d.getServerContext(req), type, true);
    res.status(202).json({ success: true, message: "Metadata sync queued. Follow its progress in Tasks." });
  });
  async function extensions(s: any, type: string) {
    const dir = path.join(s.dir, type === "mod" ? "mods" : "plugins");
    if (!fs.existsSync(dir)) return [];
    const files = fs
      .readdirSync(dir)
      .filter((f) => /\.jar(?:\.disabled)?$/i.test(f));
    const index = d.loadInstalledIndex(dir);
    if (needsIndex(dir, files, index)) startIndex(s, type);
    const fingerprint = files
        .map((f) => {
          const st = fs.statSync(path.join(dir, f));
          return `${f}:${st.size}:${st.mtimeMs}`;
        })
        .join("|") + ":" + index.updatedAt,
      key = `${s.id}:${type}`,
      cached = extensionCache.get(key);
    if (cached?.fingerprint === fingerprint && Date.now() - cached.time < 30000)
      return cached.items;
    const items = await Promise.all(files.map(async (filename) => {
      const file = path.join(dir, filename),
        stat = fs.statSync(file),
        meta = index.byFilename?.[filename] || {};
      let name = meta.title || filename.replace(/\.jar(?:\.disabled)?$/i, ""),
        version = meta.version || "",
        description = "",
        id = meta.projectId || null;
      const jar = await readDescriptor(file);
      name = jar.name || name;
      version = jar.version || version;
      description = jar.description || "";
      return {
        name,
        filename,
        enabled: !filename.endsWith(".disabled"),
        sizeMb: (stat.size / 1048576).toFixed(2),
        sizeBytes: stat.size,
        version,
        description,
        projectId: id,
        modrinth: {
          title: meta.title || name,
          version,
          iconUrl: meta.iconUrl || null,
          projectId: id,
        },
        runtimeLabel: filename.endsWith(".disabled") ? "Disabled" : "Installed",
        runtimeNote: meta.source === "name-match" ? "Matched to the marketplace by name; this binary version is not verified." : "Installed on this server. Changes apply after restart.",
      };
    }));
    extensionCache.set(key, { time: Date.now(), fingerprint, items });
    return items;
  }
  router.get("/api/v2/extensions", async (c) => {
    const type = c.req.query("type") === "mod" ? "mod" : "plugin";
    const s = context(c);
    return c.json({ items: await extensions(s, type), type, indexing: indexing.has(`${s.id}:${type}`) });
  });
  const knownPlayers = (s: any) => {
    const list = [
      ...read(path.join(s.dir, "usercache.json"), []),
      ...read(path.join(s.dir, "whitelist.json"), []),
      ...read(path.join(s.dir, "ops.json"), []),
      ...read(path.join(s.dir, "banned-players.json"), []),
    ];
    return [...new Set<string>(list.map((p: any) => p.name).filter(Boolean))];
  };
  router.get("/api/v2/players/known", (c) =>
    c.json({ names: knownPlayers(context(c)) }),
  );
  const searchCache = new Map<string, { time: number; entries: any[] }>();
  router.get("/api/v2/search", async (c) => {
    const q = (c.req.query("q") || "").toLowerCase().trim(),
      s = context(c);
    if (q.length < 2) return c.json({ results: [] });
    let cached = searchCache.get(s.id);
    if (!cached || Date.now() - cached.time > 30000) {
      const entries: any[] = [];
      const add = (type: string, title: string, route: string, detail = "") =>
        entries.push({ type, title, route, detail });
      for (const name of knownPlayers(s))
        add("Player", name, `players?search=${encodeURIComponent(name)}`);
      for (const type of ["plugin", "mod"])
        for (const p of await extensions(s, type))
          add(
            type === "plugin" ? "Plugin" : "Mod",
            p.name,
            `plugins?type=${type}&search=${encodeURIComponent(p.name)}`,
            p.version,
          );
      try {
        for (const line of fs
          .readFileSync(path.join(s.dir, "server.properties"), "utf8")
          .split("\n")) {
          const key = line.split("=")[0].trim();
          if (!key || key.startsWith("#") || /password|secret|token/i.test(key))
            continue;
          add(
            "Setting",
            key,
            `server-settings/properties?search=${encodeURIComponent(key)}`,
            "Server properties",
          );
        }
      } catch {}
      cached = { time: Date.now(), entries };
      searchCache.set(s.id, cached);
    }
    const normalize = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, "");
    const results = cached.entries
      .filter(
        (e) =>
          `${e.title} ${e.detail}`.toLowerCase().includes(q) ||
          normalize(e.title).includes(normalize(q)),
      )
      .slice(0, 60);
    return c.json({ results });
  });

  const softwareCache = new Map<string, { time: number; data: any }>();
  type UpdateJob = { phase: "checking" | "downloading" | "backing-up" | "installing" | "complete" | "failed"; bytes: number; total: number; attempt: number; error?: string; message?: string };
  const softwareJobs = new Map<string, UpdateJob>();
  const updating = (id: string) => {
    const phase = softwareJobs.get(id)?.phase;
    return phase && !["complete", "failed"].includes(phase);
  };
  async function software(s: any, force = false) {
    const current = d.getSoftwareState(s),
      key = `${s.id}:${current.software}:${current.version}`,
      cached = softwareCache.get(key);
    if (cached && !force && Date.now() - cached.time < 300000)
      return cached.data;
    const engine = current.software.toLowerCase();
    const result: any = {
      software: current.software,
      version: current.version,
      currentBuild: current.build || null,
      latestBuild: current.build || null,
      updateAvailable: false,
      locked: true,
      recentBuilds: [],
      upstreamError: null,
    };
    try {
      if (["paper", "folia"].includes(engine)) {
        const response = await fetch(
          `https://fill.papermc.io/v3/projects/${engine}/versions/${encodeURIComponent(current.version)}/builds`,
          {
            headers: {
              "User-Agent":
                "AtherPanel/2.1 (https://panel.athergrid.dev; contact@athergrid.dev)",
            },
            signal: AbortSignal.timeout(12000),
          },
        );
        if (!response.ok)
          throw new Error(`Build service returned ${response.status}.`);
        const builds: any[] = (await response.json()) as any;
        const stable = builds
          .filter((b) => b.channel === "STABLE")
          .sort((a, b) => b.id - a.id);
        const latest = stable[0];
        if (latest) {
          result.latestBuild = latest.id;
          result.updateAvailable =
            Number(latest.id) > Number(current.build || 0);
          result.download = latest.downloads?.["server:default"];
          result.recentBuilds = stable.slice(0, 20).map((b) => ({
            build: b.id,
            time: b.time,
            summary: (b.commits || []).map((x: any) => x.message).join("\n"),
            commits: b.commits || [],
          }));
        }
      } else if (engine === "purpur") {
        const r = await fetch(
          `https://api.purpurmc.org/v2/purpur/${encodeURIComponent(current.version)}`,
          { signal: AbortSignal.timeout(12000) },
        );
        if (!r.ok) throw new Error("Purpur build service is unavailable.");
        const data: any = await r.json();
        result.latestBuild = Number(data.builds?.latest) || current.build;
        result.updateAvailable =
          result.latestBuild > Number(current.build || 0);
        result.download = {
          url: `https://api.purpurmc.org/v2/purpur/${current.version}/${result.latestBuild}/download`,
        };
      } else if (["fabric", "vanilla"].includes(engine)) {
        const release = await resolveRelease(engine, current.version);
        result.latestBuild = release.build;
        result.updateAvailable =
          engine === "fabric" &&
          String(current.build || "") !== String(release.build);
        result.download = release;
        if (engine === "fabric")
          result.recentBuilds = [
            {
              build: release.build,
              time: new Date().toISOString(),
              summary: `Stable Fabric loader ${release.build}. [Fabric release notes](https://github.com/FabricMC/fabric-loader/releases/tag/${release.build})`,
            },
          ];
      } else
        result.upstreamError =
          "This engine has no supported in-place build update. Its installed software remains fixed.";
    } catch (e) {
      result.upstreamError = (e as Error).message;
    }
    softwareCache.set(key, { time: Date.now(), data: result });
    return result;
  }
  router.get("/api/v2/software", async (c) => {
    const data = await software(context(c), c.req.query("refresh") === "1");
    const { download, ...publicData } = data;
    return c.json(publicData);
  });
  router.get("/api/v2/software/update-status", (c) =>
    c.json({ update: softwareJobs.get(context(c).id) || null }),
  );
  router.post("/api/v2/software/update", async (c) => {
    const s = context(c);
    if (await d.isMinecraftRunning(s.serviceName))
      return c.json(
        {
          error:
            "Stop the server before updating its software. Your software type will stay the same.",
        },
        409,
      );
    let releaseSafety: () => void;
    try { releaseSafety = safety.acquire(s.id); }
    catch (error) { return c.json({ error: (error as Error).message }, 409); }
    if (
      !d.acquireLock(
        "softwareSwitch",
        d.accounts.current(c.env.incoming).username,
      )
    ) {
      releaseSafety();
      return c.json({ error: "Another core operation is running." }, 409);
    }
    const job: UpdateJob = { phase: "checking", bytes: 0, total: 0, attempt: 1 };
    softwareJobs.set(s.id, job);
    const task = tasks.begin("update", `Updating software - ${s.name}`, s.id, "Checking release");
    tasks.update(task.id, { state: "running" });
    // Return immediately so a proxy timeout or mobile navigation cannot hide the result.
    void (async () => {
      let temp = "";
      try {
      const release = await software(s, true);
      if (release.upstreamError)
        throw new Error(release.upstreamError);
      if (!release.updateAvailable || !release.download?.url)
        throw new Error("No newer compatible build is available.");
      job.phase = "downloading";
      tasks.update(task.id, { phase: "Downloading software", progress: 0 });
      let lastTaskReport = 0;
      const buffer = await downloadRelease(release.download, (bytes, total, attempt) => {
        Object.assign(job, { bytes, total, attempt });
        if (Date.now() - lastTaskReport > 2000) {
          lastTaskReport = Date.now();
          tasks.update(task.id, { phase: attempt > 1 ? `Downloading software (attempt ${attempt})` : "Downloading software",
            progress: total > 0 ? Math.min(80, Math.round(bytes / total * 80)) : null });
        }
      });
      if (!d.isValidJarBuffer(buffer))
        throw new Error("Downloaded file is not a valid server JAR.");
      if (await d.isMinecraftRunning(s.serviceName))
        throw new Error("The server was started during the update. Stop it and retry.");
      job.phase = "backing-up";
      tasks.update(task.id, { phase: "Backing up current server", progress: 85 });
      const backupTask = tasks.begin("backup", `Backing up before update - ${s.name}`, s.id, "Archiving current server");
      tasks.update(backupTask.id, { state: "running" });
      try { await safety.checkpoint(s, "Before software update"); tasks.complete(backupTask.id); }
      catch (error) { tasks.fail(backupTask.id, (error as Error).message); throw error; }
      if (await d.isMinecraftRunning(s.serviceName))
        throw new Error("The server was started during the backup. Stop it and retry.");
      job.phase = "installing";
      tasks.update(task.id, { phase: "Installing software", progress: 95 });
      const jar = path.join(s.dir, "server.jar");
      temp = path.join(s.dir, `.atherpanel-update-${crypto.randomUUID()}.jar`);
      fs.writeFileSync(temp, buffer, { flag: "wx" });
      if (fs.existsSync(jar)) fs.copyFileSync(jar, `${jar}.bak.${Date.now()}`);
      fs.renameSync(temp, jar);
      temp = "";
      const state = d.getSoftwareState(s);
      state.build = release.latestBuild;
      d.saveSoftwareState(state, s);
      const servers = d.getServersRegistry();
      servers.find((entry: any) => entry.id === s.id).build = state.build;
      d.saveServersRegistry(servers);
      softwareCache.clear();
      issues.softwareChanged(s);
      mark(s, `Updated ${state.software} to build ${state.build}`);
      job.phase = "complete";
      job.message = `${state.software} updated to build ${state.build}. Start the server to apply it.`;
      tasks.complete(task.id, job.message);
      void d.sendPushNotification?.("Software updated", job.message, undefined, "/#server-settings/software");
    } catch (error) {
      job.phase = "failed";
      job.error = (error as Error).message;
      tasks.fail(task.id, job.error);
      console.error("[Software update]", s.id, job.error);
      void d.sendPushNotification?.("Software update failed", `${s.name || s.id}: the update failed. Your existing JAR is retained if the download or backup failed.`, undefined, "/#server-settings/software");
    } finally {
      if (temp && fs.existsSync(temp)) fs.unlinkSync(temp);
      d.releaseLock("softwareSwitch");
      releaseSafety();
    }
    })();
    return c.json({ message: "Software update started.", update: job }, 202);
  });

  const issues = registerIssues(router, d, software);
  registerServerImport(router, app, d, safety, tasks, (server) => {
    extensionCache.clear(); searchCache.clear(); softwareCache.clear();
    issues.softwareChanged(server);
    mark(server, "Server files imported");
  });
  registerPower(app, { ...d, preparePower: d.preparePower || ((s: any, phase: any) => preparePower(s, d, safety, phase)),
    powerReady: d.powerReady || ((s: any, phase: any) => waitForReady(s, d, phase)) }, safety, tasks, { expectedStop: issues.expectedStop, completed: (s, action) => {
    if (action !== "stop") clear(s);
    snapshots.delete(s.id);
  } });
  // Record successful legacy mutations, including operations outside the new UI.
  app.use((req: any, res: any, next: any) => {
    if (req.method === "POST" && req.path === "/api/server/power" &&
        ["start", "restart"].includes(req.body?.action) &&
        d.accounts.current(req) && updating(d.getServerContext(req).id))
      return res.status(409).json({ error: "Wait for the software update to finish before starting the server." });
    if(req.method==='POST'&&/^\/api\/(plugins|mods)\/(upload|install-url|toggle)$/.test(req.path)&&d.accounts.current(req)){
      const engine=d.getSoftwareState(d.getServerContext(req)).software.toLowerCase(),hybrid=['arclight','archlight','mohist','magma','banner'].includes(engine),mod=req.path.startsWith('/api/mods/');
      if(!hybrid&&!(mod?['fabric','forge','neoforge','quilt']:['paper','purpur','folia','spigot','bukkit']).includes(engine))return res.status(400).json({error:'This server software cannot load that extension type.'});
    }
    if (
      req.path === "/api/server/power" &&
      d.accounts.current(req) &&
      ["stop", "restart"].includes(req.body?.action)
    )
      issues.expectedStop(d.getServerContext(req));
    const labels: Record<string, string> = {
      "/api/modrinth/install": "Plugins or mods installed",
      "/api/backups/restore": "Server backup restored",
      "/api/worlds/reset-dimension": "World dimension reset",
      "/api/config": "Server properties changed",
      "/api/server/hardware": "Hardware allocation changed",
      "/api/plugin-configs/save": "Plugin settings changed",
      "/api/plugin-configs/fields": "Plugin configuration changed",
      "/api/plugin-configs/file": "Plugin configuration changed",
      "/api/worlds/set-active": "Default world changed",
      "/api/files/save": "Server files edited",
    };
    let label = labels[req.path];
    if (/^\/api\/(plugins|mods)\//.test(req.path))
      label = "Plugins or mods changed";
    if (req.method !== "GET" && label)
      res.once("finish", () => {
        if (res.statusCode < 300) {
          try {
            mark(d.getServerContext(req), label);
            extensionCache.clear();
            searchCache.clear();
          } catch (e) {
            console.error("[Restart tracking]", (e as Error).message);
          }
        }
      });
    if (req.method === "POST" && req.path === "/api/server/power")
      res.once("finish", () => {
        if (
          res.statusCode < 300 &&
          ["start", "restart"].includes(req.body?.action)
        )
          clear(d.getServerContext(req));
      });
    next();
  });
  app.post("/api/software/switch", d.requireAuth, (_req: any, res: any) =>
    res.status(403).json({
      error:
        "A server’s software type cannot be changed. Create a new server to choose another engine.",
    }),
  );
  const handler = getRequestListener(router.fetch);
  app.post("/api/servers/create", d.requireAuth, (req: any, res: any) => {
    req.url = "/api/v2/servers/create";
    return handler(req, res);
  });
  app.post("/api/software/update", d.requireAuth, (req: any, res: any) => {
    req.url = "/api/v2/software/update";
    return handler(req, res);
  });
  app.use("/api/v2", (req: any, res: any) => {
    req.url = req.originalUrl;
    return handler(req, res);
  });
}
export = register;
