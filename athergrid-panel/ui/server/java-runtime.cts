import fs = require("node:fs");
import path = require("node:path");
import crypto = require("node:crypto");
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const exec = promisify(execFile);
const installs = new Map<number, Promise<void>>();
let installChain: Promise<void> = Promise.resolve();

// Paper's recommended runtime table. Legacy Forge uses Java 8 through 1.16.
export function recommendedJava(version: string, engine = "Paper") {
  if (!/^\d+(?:\.\d+){1,2}$/.test(version)) throw new Error("Cannot determine Java for this Minecraft version.");
  const [major, minor, patch = 0] = version.split(".").map(Number);
  if (major >= 26) return 25;
  if (major !== 1) throw new Error("Unsupported Minecraft version for automatic Java selection.");
  if (minor >= 20) return 21;
  if (minor >= 17) return 17;
  if (/forge|neoforge/i.test(engine)) return 8;
  if (minor === 16 && patch >= 5) return 16;
  return minor >= 12 ? 11 : 8;
}

export function installedJava(directory = "/usr/lib/jvm") {
  const found = new Map<number, string>();
  if (!fs.existsSync(directory)) return [];
  for (const name of fs.readdirSync(directory).sort()) {
    try {
      const home = fs.realpathSync(path.join(directory, name));
      const release = fs.readFileSync(path.join(home, "release"), "utf8");
      const version = release.match(/^JAVA_VERSION="([^"]+)"/m)?.[1] || "";
      const major = Number(version.startsWith("1.") ? version.split(".")[1] : version.split(/[.+_-]/)[0]);
      const binary = path.join(home, "bin", "java");
      fs.accessSync(binary, fs.constants.X_OK);
      if (major) found.set(major, binary);
    } catch {}
  }
  return [...found].map(([major, binary]) => ({ major, binary })).sort((a,b) => a.major-b.major);
}

export async function ensureJava(version: string, engine: string, d: any, phase = (_text: string) => {}) {
  const major = recommendedJava(version, engine), directory = d.javaDirectory || "/usr/lib/jvm";
  let runtime = installedJava(directory).find(item => item.major === major);
  if (!runtime) {
    phase(`Installing Java ${major}`);
    let work = installs.get(major);
    if (!work) {
      work = installChain.catch(() => {}).then(async () => {
        await (d.javaExec || exec)("sudo", ["-n", "env", "DEBIAN_FRONTEND=noninteractive", "NEEDRESTART_MODE=l",
          "apt-get", "install", "--no-install-recommends", "-y", `openjdk-${major}-jre-headless`],
          { timeout: 10 * 60_000, maxBuffer: 4 * 1024 ** 2 });
      });
      installChain = work;
      installs.set(major, work);
      void work.finally(() => { if (installs.get(major) === work) installs.delete(major); }).catch(() => {});
    }
    try { await work; } catch { throw new Error(`Java ${major} could not be installed. Check the VPS package repository and panel sudo permissions.`); }
    runtime = installedJava(directory).find(item => item.major === major);
    if (!runtime) throw new Error(`Java ${major} installation did not produce a usable runtime.`);
  }
  return runtime;
}

export function javaStatus(server: any, d: any) {
  const core = d.getSoftwareState(server);
  const required = recommendedJava(core.version, core.software);
  const service = String(server.serviceName || "minecraft").replace(/\.service$/, "");
  let configured = "";
  if (/^[\w-]+$/.test(service)) {
    try { configured = fs.readFileSync(path.join(d.javaUnitDirectory || "/etc/systemd/system", service + ".service"), "utf8").match(/^ExecStart=(\S+)/m)?.[1] || ""; } catch {}
  }
  const installed = installedJava(d.javaDirectory);
  return { recommended: required, installed: installed.map(item => item.major), configuredMajor: installed.find(item => item.binary === configured)?.major || null, automatic: true };
}

export async function prepareJava(server: any, d: any, phase = (_text: string) => {}) {
  const core = d.getSoftwareState(server), runtime = await ensureJava(core.version, core.software, d, phase);
  const service = String(server.serviceName || "minecraft").replace(/\.service$/, "");
  if (!/^[\w-]+$/.test(service)) throw new Error("Invalid Minecraft service name.");
  const unit = path.join(d.javaUnitDirectory || "/etc/systemd/system", service + ".service");
  const original = fs.readFileSync(unit, "utf8");
  if (!/^ExecStart=\S+\s.*-jar\s/m.test(original)) throw new Error("Minecraft service has an unsupported startup command.");
  const updated = original.replace(/^ExecStart=\S+/m, "ExecStart=" + runtime.binary);
  if (updated === original) return runtime;
  phase(`Selecting Java ${runtime.major}`);
  const directory = path.join(d.panelDir, "data", "java-unit-backups");
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const backup = path.join(directory, `${service}-${Date.now()}-${crypto.randomUUID()}.service`), temp = backup + ".new";
  fs.writeFileSync(backup, original, { mode: 0o600 });
  fs.writeFileSync(temp, updated, { mode: 0o600 });
  const run = d.javaExec || exec;
  try {
    await run("sudo", ["cp", "--", temp, unit], { timeout: 10_000 });
    await run("sudo", ["systemctl", "daemon-reload"], { timeout: 15_000 });
  } catch (error) {
    await run("sudo", ["cp", "--", backup, unit], { timeout: 10_000 });
    await run("sudo", ["systemctl", "daemon-reload"], { timeout: 15_000 });
    throw error;
  } finally { fs.rmSync(temp, { force: true }); }
  return runtime;
}

export function managedProperties(content: string, server: any) {
  if (!server.rconPassword || !Number.isInteger(server.rconPort)) throw new Error("This server is missing its managed RCON configuration.");
  const values: Record<string,string> = { "server-port": String(server.port), "enable-rcon": "true", "rcon.port": String(server.rconPort), "rcon.password": server.rconPassword };
  const lines = content.split(/\r?\n/);
  for (const [key,value] of Object.entries(values)) {
    const indices = lines.map((line,i) => line.startsWith(key + "=") ? i : -1).filter(i => i >= 0);
    if (indices.length === 1 && lines[indices[0]] === key + "=" + value) continue;
    for (let i=indices.length-1;i>=0;i--) lines.splice(indices[i],1);
    lines.push(key + "=" + value);
  }
  return lines.join(content.includes("\r\n") ? "\r\n" : "\n");
}

export async function preparePower(server: any, d: any, safety: any, phase: (text: string) => void) {
  await prepareJava(server, d, phase);
  const file = path.join(d.getServerDir(server), "server.properties"), original = fs.readFileSync(file, "utf8");
  const updated = managedProperties(original, server);
  if (updated !== original) {
    phase("Backing up before repairing the panel connection");
    await safety.checkpoint(server, "Repair managed game/RCON settings before startup");
    const temp = file + ".atherpanel-" + crypto.randomUUID();
    try { fs.writeFileSync(temp, updated, { mode: 0o600 }); fs.renameSync(temp, file); }
    finally { fs.rmSync(temp, { force: true }); }
  }
}

export async function waitForReady(server: any, d: any, phase: (text: string) => void) {
  phase("Loading Minecraft and plugins");
  const deadline = Date.now() + (d.startupTimeout || 180_000), run = d.javaExec || exec;
  let pid = "";
  while (Date.now() < deadline) {
    const { stdout } = await run("systemctl", ["show", server.serviceName || "minecraft", "--property=MainPID,ActiveState,SubState"], { timeout: 5000 });
    const state = Object.fromEntries(String(stdout).trim().split("\n").map(line => line.split("=")));
    if (["failed","inactive"].includes(state.ActiveState) || state.SubState === "auto-restart") throw new Error("Minecraft exited during startup. Open Logs for the startup error.");
    if (state.MainPID && state.MainPID !== "0") {
      if (pid && pid !== state.MainPID) throw new Error("Minecraft crashed and restarted during startup. Open Logs for the crash report.");
      pid = state.MainPID;
      if ((await d.executeRcon("list", server)).success) return;
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error("Minecraft did not become ready within three minutes. Check startup logs and the RCON connection.");
}
