import fs = require("node:fs");
import path = require("node:path");
import crypto = require("node:crypto");

export type TaskState = "queued" | "running" | "complete" | "failed";
export type PanelTask = {
  id: string;
  kind: string;
  title: string;
  serverId: string;
  state: TaskState;
  phase: string;
  progress: number | null;
  detail: string;
  createdAt: string;
  updatedAt: string;
};

export function createTaskStore(panelDir: string) {
  const file = path.join(panelDir, "data", "tasks.json");
  let items: PanelTask[] = [];
  try {
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    if (Array.isArray(saved)) items = saved;
  } catch {}
  for (const task of items) {
    if (task.state === "queued" || task.state === "running") {
      task.state = "failed";
      task.phase = "Interrupted by panel restart";
      task.updatedAt = new Date().toISOString();
    }
  }
  function save() {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    items = items.slice(-150);
    const temp = `${file}.${crypto.randomUUID()}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(items), { mode: 0o600 });
    fs.renameSync(temp, file);
  }
  save();
  function begin(kind: string, title: string, serverId: string, phase = "Queued") {
    const now = new Date().toISOString();
    const task: PanelTask = {
      id: crypto.randomUUID(), kind, title, serverId,
      state: "queued", phase, progress: null, detail: "",
      createdAt: now, updatedAt: now,
    };
    items.push(task);
    save();
    return task;
  }
  function update(id: string, changes: Partial<PanelTask>) {
    const task = items.find(item => item.id === id);
    if (!task) return;
    Object.assign(task, changes, { updatedAt: new Date().toISOString() });
    save();
  }
  return {
    begin,
    update,
    complete(id: string, detail = "") {
      update(id, { state: "complete", phase: "Complete", progress: 100, detail });
    },
    fail(id: string, detail: string) {
      update(id, { state: "failed", phase: "Failed", detail });
    },
    list: () => [...items].reverse(),
  };
}

export function registerTaskFeed(app: any, d: any, tasks: ReturnType<typeof createTaskStore>) {
  app.get("/api/v2/tasks", d.requireAuth, (_req: any, res: any) =>
    res.json({ items: tasks.list() }));
  // Track request-bound work before the safety middleware starts its backup.
  app.use((req: any, res: any, next: any) => {
    const route = req.path;
    const method = req.method;
    let kind = "", verb = "";
    // Backup jobs own their lifecycle beyond the immediate 202 response.
    if (method === "POST" && ["/api/files/save", "/api/config", "/api/plugin-configs/file", "/api/plugin-configs/fields", "/api/plugin-configs/save"].includes(route)) {
      kind = "save"; verb = "Saving server configuration";
    } else if (method === "POST" && ["/api/files/upload", "/api/v2/files/upload", "/api/v2/server-import/upload"].includes(route) && !req.query?.batchId) {
      kind = "upload"; verb = route.includes("server-import") ? "Uploading server ZIP" : "Uploading file";
    } else if (method === "GET" && (
      route === "/api/files/download" ||
      route.startsWith("/api/backups/download/") ||
      route === "/api/server/logs/read" && req.query.download === "1"
    )) {
      kind = "download"; verb = "Downloading file";
    }
    if (!kind) return next();
    const account = d.accounts.current(req);
    if (!account) return next();
    const server = d.getServerContext(req);
    const task = tasks.begin(kind, `${verb} · ${server.name}`, server.id, "Starting");
    req.panelTaskId = task.id;
    tasks.update(task.id, { state: "running" });
    let settled = false;
    res.once("finish", () => {
      settled = true;
      if (res.statusCode >= 200 && res.statusCode < 300) tasks.complete(task.id);
      else tasks.fail(task.id, `Request failed (${res.statusCode}).`);
    });
    res.once("close", () => {
      if (!settled) tasks.fail(task.id, "Connection closed before completion.");
    });
    next();
  });
}
