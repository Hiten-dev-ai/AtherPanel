import fs = require("node:fs");
import path = require("node:path");
import crypto = require("node:crypto");
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { managedProperties } from "./java-runtime.cjs";
const exec = promisify(execFile);

export function validateBackupEntries(names: string, details: string) {
  const entries = names.trim().split(/\r?\n/).filter(Boolean);
  for (const name of entries) {
    if (name.startsWith("/") || name.includes("\\") || name.split("/").includes(".."))
      throw new Error("The backup contains an unsafe path.");
  }
  if (details.split(/\r?\n/).filter(Boolean).some(line => !["-","d"].includes(line[0])))
    throw new Error("The backup contains links or special files; automatic restore was refused.");
  return entries;
}

export function registerBackups(app: any, d: any, safety: any, tasks: any, restored: (server: any) => void) {
  const active = new Map<string, any>(), run = d.backupExec || exec;
  for (const action of ["create", "restore"]) app.post("/api/backups/" + action, d.requireAuth, (req: any, res: any) => {
    const server = d.getServerContext(req), root = fs.realpathSync(d.getServerDir(server));
    const directory = d.getBackupDir?.(server) || path.join(root,"backups"), name = req.body?.name;
    if (action === "restore" && (typeof name !== "string" || !/^[^/\\]+\.tar\.gz$/.test(name) || name.includes("..")))
      return res.status(400).json({ error: "Invalid backup file name." });
    if (action === "restore" && !fs.existsSync(path.join(directory,name))) return res.status(404).json({ error: "Backup archive not found." });
    const key = server.id + ":" + action;
    if (active.has(key)) return res.status(202).json({ success:true,task:active.get(key),message:"This backup operation is already queued." });
    const task = tasks.begin(action === "create" ? "backup" : "restore", `${action === "create" ? "Back up" : "Restore"} server · ${server.name}`, server.id);
    active.set(key, task);
    void (async () => {
      let release: (() => void) | undefined, temp = "", stage = "";
      try {
        tasks.update(task.id, { phase:"Waiting for other server operations" });
        release = await safety.lock(server.id);
        if (!d.getServersRegistry().some((s: any) => s.id === server.id)) throw new Error("This server was deleted before the operation started.");
        if (action === "restore" && await d.isMinecraftRunning(server.serviceName || "minecraft")) throw new Error("Stop the Minecraft server before restoring a backup.");
        tasks.update(task.id,{state:"running",phase:"Copying the full server snapshot"});
        const snapshot = await safety.checkpoint(server,action === "create" ? "Manual full server backup" : "Before full server restore");
        const metadata = JSON.parse(fs.readFileSync(path.join(snapshot,"metadata.json"),"utf8"));
        if (action === "create") {
          // Immutable snapshots allow compression without blocking power/saves.
          release!(); release = undefined;
          tasks.update(task.id,{phase:"Compressing the server backup"});
          fs.mkdirSync(directory,{recursive:true});
          const output = path.join(directory,`server_backup_${new Date().toISOString().replace(/[:.]/g,"-")}_${task.id.slice(0,8)}.tar.gz`);
          temp = output + ".part";
          if (metadata.format === "directory") await run("tar",["-I","gzip -1","-cf",temp,"-C",path.join(snapshot,"server"),"."],{timeout:15*60_000,maxBuffer:1024**2});
          else await fs.promises.copyFile(path.join(snapshot,"server.tar.gz"),temp);
          tasks.update(task.id,{phase:"Verifying the server backup"});
          await run("tar",["-tzf",temp],{timeout:180_000,maxBuffer:64*1024**2});
          fs.chmodSync(temp,0o600); fs.renameSync(temp,output); temp="";
          tasks.complete(task.id,"Full server backup created: " + path.basename(output));
          void d.sendPushNotification?.("Server backup completed",`${server.name}: all server data and configuration backed up.`,undefined,"/#worlds/backups");
        } else {
          const archive = path.join(directory,name);
          tasks.update(task.id,{phase:"Validating backup contents"});
          const listing = await run("tar",["-tzf",archive],{timeout:180_000,maxBuffer:64*1024**2});
          const details = await run("tar",["-tvzf",archive],{timeout:180_000,maxBuffer:64*1024**2});
          const entries = validateBackupEntries(listing.stdout,details.stdout);
          stage = path.join(path.dirname(root),".atherpanel-restore-" + crypto.randomUUID());
          fs.mkdirSync(stage,{mode:0o700});
          if (!name.startsWith("server_backup_")) {
            // Legacy partial backups preserve files not present in their archive.
            if (metadata.format === "directory") await fs.promises.cp(path.join(snapshot,"server"),stage,{recursive:true,preserveTimestamps:true});
            else await run("tar",["-xzf",path.join(snapshot,"server.tar.gz"),"-C",stage],{timeout:15*60_000,maxBuffer:1024**2});
            const tops = new Set(entries.map(entry=>entry.replace(/^\.\//,"").split("/")[0]).filter(entry=>entry && entry!=="."));
            for (const top of tops) fs.rmSync(path.join(stage,top),{recursive:true,force:true});
          }
          tasks.update(task.id,{phase:"Restoring server files"});
          await run("tar",["-xzf",archive,"--no-same-owner","-C",stage],{timeout:15*60_000,maxBuffer:1024**2});
          for (const file of ["server.jar","server.properties"]) if (!fs.existsSync(path.join(stage,file))) throw new Error("The backup is missing " + file);
          const properties = path.join(stage,"server.properties");
          if (server.rconPassword) fs.writeFileSync(properties,managedProperties(fs.readFileSync(properties,"utf8"),server),{mode:0o600});
          fs.rmSync(path.join(stage,"backups"),{recursive:true,force:true});
          const previous = root + ".pre-restore-" + task.id;
          fs.renameSync(root,previous);
          let backupsMoved = false;
          try {
            fs.renameSync(stage,root); stage="";
            if (fs.existsSync(path.join(previous,"backups"))) { fs.renameSync(path.join(previous,"backups"),path.join(root,"backups")); backupsMoved=true; }
          } catch (error) {
            if (fs.existsSync(root)) {
              if (backupsMoved) fs.renameSync(path.join(root,"backups"),path.join(previous,"backups"));
              fs.renameSync(root,previous+".failed");
            }
            fs.renameSync(previous,root); throw error;
          }
          restored(server);
          tasks.complete(task.id,"Server restored. The previous root is preserved; start the server when ready.");
          void d.sendPushNotification?.("Server backup restored",`${server.name}: backup restored. The server is stopped.`,undefined,"/#worlds/backups");
        }
      } catch (error) { tasks.fail(task.id,(error as Error).message); }
      finally {
        release?.(); active.delete(key);
        if(temp) fs.rmSync(temp,{force:true});
        if(stage && path.dirname(stage)===path.dirname(root) && path.basename(stage).startsWith(".atherpanel-restore-")) fs.rmSync(stage,{recursive:true,force:true});
      }
    })();
    return res.status(202).json({success:true,task,message:action === "create" ? "Full server backup queued. Follow its progress in Tasks." : "Server restore queued. Follow its progress in Tasks."});
  });
}
