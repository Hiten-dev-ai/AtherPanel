import fs = require("node:fs");
import path = require("node:path");

// Own the gate and snapshot beyond the immediate HTTP response.
export function registerFileDelete(app: any, d: any, safety: any, tasks: any) {
  app.post("/api/files/delete", d.requireAuth, async (req: any, res: any) => {
    const server = d.getServerContext(req);
    if (!server || !d.getServersRegistry().some((s: any) => s.id === server.id))
      return res.status(404).json({ error: "Server not found." });
    const input = req.body?.paths ?? [req.body?.path];
    if (!Array.isArray(input) || !input.length || input.length > 500 ||
        input.some(item => typeof item !== "string" || !item.trim() || item.length > 4096 || item.includes("\0")))
      return res.status(400).json({ error: "Choose between 1 and 500 valid file paths." });
    const root = fs.realpathSync(d.getServerDir(server));
    function targets() {
      const resolved = [...new Set<string>(input.map((item: string) => d.resolveSafePath(item, root)))];
      for (const target of resolved) {
        if (target === root || !target.startsWith(root + path.sep) || path.basename(target).toLowerCase() === "server.jar")
          throw new Error("Cannot delete the server root or server.jar.");
        fs.lstatSync(target);
      }
      return resolved.filter(target => !resolved.some(parent => parent !== target && target.startsWith(parent + path.sep)));
    }
    try { targets(); }
    catch (error) { return res.status(400).json({ error: (error as Error).message }); }
    const task = tasks.begin("delete", `Delete ${input.length} item${input.length === 1 ? "" : "s"} · ${server.name}`, server.id);
    void (async () => {
      let release: (() => void) | undefined, deleted = 0;
      try {
        tasks.update(task.id, { phase: "Waiting for other server operations" });
        release = await safety.lock(server.id);
        if (!d.getServersRegistry().some((s: any) => s.id === server.id)) throw new Error("This server was deleted before the operation started.");
        targets(); // Revalidate after waiting: another operation may have moved these paths.
        tasks.update(task.id, { state: "running", phase: "Creating one safety backup" });
        await safety.checkpoint(server, "Before bulk file deletion");
        const plan = targets();
        for (const target of plan) {
          tasks.update(task.id, { phase: `Deleting ${path.relative(root, target)}`, progress: Math.round(deleted / plan.length * 100) });
          await fs.promises.rm(target, { recursive: true, maxRetries: 2, retryDelay: 100 });
          deleted++;
        }
        tasks.complete(task.id, `Deleted ${deleted} item${deleted === 1 ? "" : "s"}. The safety backup is retained.`);
      } catch (error) {
        tasks.fail(task.id, `${deleted ? `${deleted} items deleted before the failure. ` : "No items deleted. "}${(error as Error).message}`);
      } finally { release?.(); }
    })();
    res.status(202).json({ success: true, task });
  });
}
