import fs = require("node:fs");
import path = require("node:path");
import crypto = require("node:crypto");
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { createSafety } from "./safety.cjs";
import type { createTaskStore } from "./tasks.cjs";
const exec = promisify(execFile);
type Job = { id: string; serverId: string; serverName: string; action: string; state: string; phase?: string; requestedAt: string; startedAt?: string; finishedAt?: string; error?: string; backup?: string };

export function registerPower(app: any, d: any, safety: ReturnType<typeof createSafety>, tasks: ReturnType<typeof createTaskStore>, events: { expectedStop: (s: any) => void; completed: (s: any, action: string) => void }) {
  const file = path.join(d.panelDir, "data", "power-jobs.json");
  let jobs: Job[] = [];
  try { jobs = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
  for (const job of jobs) if (["queued", "running"].includes(job.state)) {
    job.state = "failed"; job.error = "The panel restarted before this action was confirmed. Check server status before retrying."; job.finishedAt = new Date().toISOString();
  }
  const chains = new Map<string, Promise<void>>();
  function save() {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    jobs = jobs.filter(j => ["queued", "running"].includes(j.state) || jobs.filter(x => !["queued", "running"].includes(x.state)).slice(-40).includes(j));
    const temp = file + ".tmp";
    fs.writeFileSync(temp, JSON.stringify(jobs), { mode: 0o600 }); fs.renameSync(temp, file);
  }
  save();
  app.get("/api/v2/power/jobs", d.requireAuth, (_req: any, res: any) => res.json({ jobs: jobs.map(({ backup, ...job }) => job) }));
  app.post("/api/server/power", d.requireAuth, (req: any, res: any) => {
    const action = req.body?.action;
    if (!["start", "stop", "restart"].includes(action)) return res.status(400).json({ error: "Invalid power action." });
    const server = d.getServerContext(req);
    const duplicate = jobs.filter(j => j.serverId === server.id && ["queued", "running"].includes(j.state)).at(-1);
    if (duplicate && duplicate.action === action) {
      const { backup, ...publicJob } = duplicate;
      return res.status(202).json({ success: true, job: publicJob, message: `Server ${action} is already queued.` });
    }
    if (jobs.filter(j => j.serverId === server.id && ["queued", "running"].includes(j.state)).length >= 5)
      return res.status(429).json({ error: "Five power actions are already queued for this server." });
    const job: Job = { id: crypto.randomUUID(), serverId: server.id, serverName: server.name, action, state: "queued", requestedAt: new Date().toISOString() };
    jobs.push(job); save();
    const task = tasks.begin(action, `${action[0].toUpperCase()}${action.slice(1)} server - ${server.name}`, server.id);
    const work = (chains.get(server.id) || Promise.resolve()).then(async () => {
      let release: (() => void) | undefined;
      try {
        job.phase = "waiting"; save(); tasks.update(task.id, { phase: "Waiting for other server operations" });
        release = await safety.lock(server.id);
        if (!d.getServersRegistry().some((s: any) => s.id === server.id)) throw new Error("This server was deleted before the action started.");
        job.state = "running"; job.startedAt = new Date().toISOString(); job.phase = action === "start" ? "starting" : action === "stop" ? "stopping" : "restarting"; save();
        tasks.update(task.id, { state: "running", phase: `${action === "start" ? "Starting" : action === "stop" ? "Stopping" : "Restarting"} server` });
        // Graceful power changes do not edit configuration or replace server data.
        // Risky mutations still require their own verified backup and share this gate.
        const running = await d.isMinecraftRunning(server.serviceName || "minecraft");
        if (!(action === "start" && running || action === "stop" && !running)) {
          if (action !== "start") events.expectedStop(server);
          const run = d.powerExec || exec;
          const phase = (text: string) => tasks.update(task.id, { phase: text });
          if (d.preparePower && action !== "stop") {
            if (action === "restart") await run("sudo", ["systemctl", "stop", server.serviceName || "minecraft"], { timeout: 180_000 });
            await d.preparePower(server, phase);
            await run("sudo", ["systemctl", "start", server.serviceName || "minecraft"], { timeout: 180_000 });
          } else await run("sudo", ["systemctl", action, server.serviceName || "minecraft"], { timeout: 180_000 });
        }
        if (action !== "stop" && d.powerReady) await d.powerReady(server, (phase: string) => tasks.update(task.id, { phase }));
        job.state = "complete";
        events.completed(server, action);
        tasks.complete(task.id, `Server ${action === "start" ? "started" : action === "stop" ? "stopped" : "restarted"}.`);
        void d.sendPushNotification?.("Server status", `${server.name}: ${action === "start" ? "started" : action === "stop" ? "stopped" : "restarted"}.`, undefined, "/#dashboard");
      } catch (error) {
        job.state = "failed"; job.error = (error as Error).message;
        tasks.fail(task.id, job.error);
        void d.sendPushNotification?.("Server action failed", `${server.name}: ${action} failed. Open the panel for details.`, undefined, "/#dashboard");
      } finally {
        job.phase = job.state; job.finishedAt = new Date().toISOString(); release?.(); save();
      }
    });
    chains.set(server.id, work);
    void work.finally(() => { if (chains.get(server.id) === work) chains.delete(server.id); }).catch(console.error);
    return res.status(202).json({ success: true, job, message: `Server ${action} queued.` });
  });
}
