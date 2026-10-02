import fs = require("node:fs");
import path = require("node:path");
import crypto = require("node:crypto");
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Hono } from "hono";
import { resolveRelease, downloadRelease, json } from "./releases.cjs";
import { ensureJava } from "./java-runtime.cjs";
const exec = promisify(execFile);
export function archiveOrphanServerDir(root: string, id: string, dir: string) {
  if (path.dirname(dir) !== root) throw new Error("Invalid server directory.");
  if (!fs.existsSync(dir)) return "";
  const entry = fs.lstatSync(dir);
  if (!entry.isDirectory() || entry.isSymbolicLink())
    throw new Error("An unsafe server path already exists at this address.");
  const archiveRoot = path.join(root, ".deleted-servers");
  fs.mkdirSync(archiveRoot, { recursive: true, mode: 0o700 });
  const archived = path.join(archiveRoot, `${id}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`);
  fs.renameSync(dir, archived);
  return archived;
}
export function registerCreation(router: Hono<any>, d: any) {
  const versionCache = new Map<string, { time: number; versions: string[] }>();
  router.get("/api/v2/software/versions", async (c) => {
    const sw = (c.req.query("software") || "paper").toLowerCase(),
      cached = versionCache.get(sw);
    if (cached && Date.now() - cached.time < 3600000)
      return c.json({ versions: cached.versions });
    let versions: string[] = [];
    if (["paper", "folia"].includes(sw)) {
      const info = await json(`https://fill.papermc.io/v3/projects/${sw}`);
      versions = Object.values(info.versions).flat() as string[];
    } else if (sw === "purpur")
      versions = (await json("https://api.purpurmc.org/v2/purpur")).versions;
    else if (sw === "fabric")
      versions = (await json("https://meta.fabricmc.net/v2/versions/game"))
        .filter((v: any) => v.stable)
        .map((v: any) => v.version);
    else if (sw === "vanilla")
      versions = (
        await json(
          "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json",
        )
      ).versions
        .filter((v: any) => v.type === "release")
        .map((v: any) => v.id);
    else return c.json({ error: "Unsupported server software." }, 400);
    versions = versions
      .filter((v) => /^[\d.]+$/.test(v))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    versionCache.set(sw, { time: Date.now(), versions });
    return c.json({ versions });
  });
  router.post("/api/v2/servers/create", async (c) => {
    const b = c.env.incoming.body || {},
      name = String(b.name || "").trim(),
      id = String(b.subdomain || ""),
      engine = String(b.software || ""),
      version = String(b.version || ""),
      motd = String(b.motd || "");
    if (
      !name ||
      name.length > 32 ||
      /[\r\n\0]/.test(name) ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) ||
      id.length < 2 ||
      id.length > 32 ||
      motd.length > 256 ||
      /[\r\n\0]/.test(motd) ||
      !["Paper", "Purpur", "Folia", "Fabric", "Vanilla"].includes(engine)
    )
      return c.json(
        {
          error: "Enter a valid name, address, software and single-line MOTD.",
        },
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
    if (
      !d.acquireLock(
        "serverCreate",
        d.accounts.current(c.env.incoming).username,
      )
    )
      return c.json(
        { error: "Another server is being created. Please wait." },
        409,
      );
    const root = path.resolve(
        process.env.SERVERS_DIR ||
          path.join(path.dirname(d.getServerDir()), "servers"),
      ),
      dir = path.resolve(root, id),
      serviceName = `minecraft-${id}`,
      unitFile = `/etc/systemd/system/${serviceName}.service`;
    let created = false,
      registered = false,
      unitCreated = false,
      archivedDir = "";
    try {
      const servers = d.getServersRegistry();
      if (
        servers.some((s: any) => s.id === id || s.subdomain === id) ||
        fs.existsSync(unitFile)
      )
        return c.json(
          { error: "That server address already exists. Choose another one." },
          409,
        );
      const release = await resolveRelease(engine, version),
        jar = await downloadRelease(release);
      const java = await ensureJava(version, engine, d);
      archivedDir = archiveOrphanServerDir(root, id, dir);
      fs.mkdirSync(dir, { recursive: true });
      created = true;
      for (const folder of ["logs", "backups", "plugins", "mods"])
        fs.mkdirSync(path.join(dir, folder));
      const used = new Set<number>([
        25565,
        25566,
        24454,
        25575,
        ...servers.flatMap((s: any) => [s.port, s.rconPort]),
      ]);
      let port = 25567;
      while (used.has(port)) port++;
      used.add(port);
      let rconPort = 25576;
      while (used.has(rconPort)) rconPort++;
      const rconPassword = crypto.randomBytes(24).toString("hex");
      fs.writeFileSync(path.join(dir, "server.jar"), jar);
      fs.writeFileSync(path.join(dir, "eula.txt"), "eula=true\n");
      fs.writeFileSync(
        path.join(dir, "server.properties"),
        [
          `server-port=${port}`,
          "server-ip=0.0.0.0",
          "enable-rcon=true",
          `rcon.port=${rconPort}`,
          `rcon.password=${rconPassword}`,
          `motd=${motd}`,
          "gamemode=survival",
          "difficulty=normal",
          "max-players=20",
          "view-distance=10",
          "simulation-distance=8",
          "white-list=false",
          "online-mode=true",
        ].join("\n") + "\n",
        { mode: 0o600 },
      );
      if (icon) fs.writeFileSync(path.join(dir, "server-icon.png"), icon);
      const newServer = {
        id,
        name,
        dir,
        domain: `${id}.athergrid.dev`,
        subdomain: id,
        port,
        rconPort,
        rconPassword,
        software: engine,
        version,
        build: release.build,
        serviceName,
        isDefault: false,
        created: new Date().toISOString(),
      };
      d.saveSoftwareState(
        {
          software: engine,
          version,
          build: release.build,
          loader: release.loader,
          installer: release.installer,
        },
        newServer,
      );
      const unit = `[Unit]\nDescription=Athergrid Minecraft Server ${id}\nAfter=network.target\n\n[Service]\nType=simple\nUser=Hiten\nWorkingDirectory=${dir}\nExecStart=${java.binary} -Xms512M -Xmx2G -XX:+UseG1GC -jar server.jar nogui\nRestart=on-failure\nRestartSec=10s\nTimeoutStopSec=120\nStandardOutput=journal\nStandardError=journal\n\n[Install]\nWantedBy=multi-user.target\n`;
      const temp = path.join(dir, ".atherpanel-service");
      fs.writeFileSync(temp, unit);
      await exec("sudo", ["cp", temp, unitFile], { timeout: 10000 });
      unitCreated = true;
      fs.unlinkSync(temp);
      await exec("sudo", ["systemctl", "daemon-reload"], { timeout: 15000 });
      await exec("sudo", ["systemctl", "enable", serviceName], {
        timeout: 15000,
      });
      // Read the registry again so another operation cannot be overwritten after a download.
      const current = d.getServersRegistry();
      current.push(newServer);
      d.saveServersRegistry(current);
      if (!d.getServersRegistry().some((s: any) => s.id === id))
        throw new Error("Could not save the server registry.");
      registered = true;
      let dns: any;
      try {
        dns = await d.provisionNamecomDns({
          subdomain: id,
          port,
          domain: "athergrid.dev",
        });
      } catch {
        dns = {
          success: false,
          warning: "Server created. DNS provisioning needs attention.",
        };
      }
      try {
        await exec("sudo", ["ufw", "allow", `${port}/tcp`], { timeout: 10000 });
      } catch {
        dns = {
          ...dns,
          warning: [
            dns?.warning,
            "Allow TCP port " +
              port +
              " in the VPS firewall before connecting.",
          ]
            .filter(Boolean)
            .join(" "),
        };
      }
      const { rconPassword: secret, dir: directory, ...safe } = newServer;
      return c.json({
        success: true,
        server: safe,
        dns,
        message: `${name} created with ${engine} ${version}. Open the server and press Start.`,
      });
    } catch (e) {
      if (!registered) {
        if (unitCreated) {
          await exec("sudo", ["systemctl", "disable", serviceName]).catch(
            () => {},
          );
          await exec("sudo", ["rm", "--", unitFile]).catch(() => {});
          await exec("sudo", ["systemctl", "daemon-reload"]).catch(() => {});
        }
        if (created && path.dirname(dir) === root)
          fs.rmSync(dir, { recursive: true, force: true });
        if (archivedDir && !fs.existsSync(dir)) fs.renameSync(archivedDir, dir);
      }
      throw e;
    } finally {
      d.releaseLock("serverCreate");
    }
  });
}
