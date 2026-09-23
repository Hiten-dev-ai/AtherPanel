import fs = require("node:fs");
import path = require("node:path");
import crypto = require("node:crypto");
import { pipeline } from "node:stream/promises";
import yauzl = require("yauzl");

const MAX_ENTRIES = 100_000;
const MAX_UNPACKED = 32 * 1024 ** 3;
const MAX_JAR = 200 * 1024 ** 2;
const OMIT = new Set([".ds_store", "__macosx"]);

function entryName(entry: yauzl.Entry) {
  let name = entry.fileName;
  while (name.startsWith("./")) name = name.slice(2);
  if (!name && entry.fileName === "./") return "";
  if (!name || name.startsWith("/") || /^[a-zA-Z]:/.test(name) || /[\\\0-\x1f]/.test(name))
    throw new Error("The ZIP contains an unsafe file path.");
  if (name.endsWith("/")) name = name.slice(0, -1);
  const segments = name.split("/");
  if (segments.some(segment => !segment || segment === "." || segment === ".."))
    throw new Error("The ZIP contains a path outside its server folder.");
  const mode = (entry.externalFileAttributes >>> 16) & 0xffff;
  const kind = mode & 0xf000;
  if (kind && kind !== 0x8000 && kind !== 0x4000)
    throw new Error("The ZIP contains a link or special file.");
  if (entry.generalPurposeBitFlag & 1)
    throw new Error("Encrypted ZIP entries are not supported.");
  return name;
}

async function bufferStream(stream: NodeJS.ReadableStream, limit: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    const bytes = Buffer.from(chunk);
    size += bytes.length;
    if (size > limit) throw new Error("The bundled server JAR is too large to inspect.");
    chunks.push(bytes);
  }
  return Buffer.concat(chunks);
}

async function jarSoftware(buffer: Buffer) {
  if (buffer.length < 10_240 || buffer[0] !== 0x50 || buffer[1] !== 0x4b)
    throw new Error("server.jar is not a valid Minecraft server JAR.");
  const zip = await yauzl.fromBufferPromise(buffer, { lazyEntries: true, strictFileNames: true });
  const markers = new Set<string>();
  let manifest = "", count = 0;
  try {
    for await (const entry of zip.eachEntry()) {
      if (++count > MAX_ENTRIES) throw new Error("server.jar contains too many entries.");
      const name = entry.fileName.toLowerCase();
      for (const marker of ["purpur", "folia", "arclight", "mohist", "magma", "neoforge", "minecraftforge", "fabricmc", "quiltmc", "paperclip", "papermc", "craftbukkit", "minecraft/bundler"])
        if (name.includes(marker)) markers.add(marker);
      if (name === "meta-inf/manifest.mf")
        manifest = (await bufferStream(await zip.openReadStreamPromise(entry), 128 * 1024)).toString("utf8").toLowerCase();
    }
  } finally { zip.close(); }
  const has = (marker: string) => markers.has(marker) || manifest.includes(marker);
  if (has("purpur")) return "purpur";
  if (has("folia")) return "folia";
  if (has("arclight")) return "arclight";
  if (has("mohist")) return "mohist";
  if (has("magma")) return "magma";
  if (has("neoforge")) return "neoforge";
  if (has("minecraftforge") || manifest.includes("forge")) return "forge";
  if (has("fabricmc") || manifest.includes("fabric")) return "fabric";
  if (has("quiltmc") || manifest.includes("quilt")) return "quilt";
  if (has("paperclip") || has("papermc")) return "paper";
  if (has("craftbukkit")) return "spigot";
  if (has("minecraft/bundler")) return "vanilla";
  return "unknown";
}

function normalizedSoftware(name: string) {
  const value = String(name || "").toLowerCase().replace(/[^a-z]/g, "");
  return value === "archlight" ? "arclight" : value;
}

export async function inspectServerZip(file: string, currentJar: string, expectedName: string, expectedVersion: string) {
  const zip = await yauzl.openPromise(file, { lazyEntries: true, strictFileNames: true, autoClose: false });
  const entries = new Map<string, yauzl.Entry>();
  let unpacked = 0, files = 0;
  try {
    for await (const entry of zip.eachEntry()) {
      if (entries.size >= MAX_ENTRIES) throw new Error("The ZIP has too many entries.");
      const name = entryName(entry);
      if (!name) continue;
      const key = name.toLowerCase();
      if (entries.has(key)) throw new Error(`The ZIP contains duplicate path ${name}.`);
      entries.set(key, entry);
      if (entry.fileName.endsWith("/")) continue;
      files++;
      unpacked += entry.uncompressedSize;
      if (!Number.isSafeInteger(unpacked) || unpacked > MAX_UNPACKED)
        throw new Error("The extracted ZIP would exceed the 32 GB safety limit.");
      if (entry.uncompressedSize > 1024 * 1024 && entry.uncompressedSize > entry.compressedSize * 1000)
        throw new Error("The ZIP contains a suspiciously compressed file.");
    }
    const roots = [...entries.values()].map(entryName)
      .filter(name => name.toLowerCase() === "server.jar" || name.toLowerCase().endsWith("/server.jar"))
      .map(name => name.slice(0, -"server.jar".length))
      .filter(root => root.split("/").filter(Boolean).length <= 1 && entries.has(`${root.toLowerCase()}server.properties`));
    if (roots.length !== 1)
      throw new Error("The ZIP must contain one server.jar and server.properties together at its root or inside one folder.");
    const root = roots[0];
    const jarEntry = entries.get(`${root.toLowerCase()}server.jar`)!;
    if (jarEntry.uncompressedSize > MAX_JAR)
      throw new Error("The bundled server.jar exceeds 200 MB.");
    const sourceJar = await bufferStream(await zip.openReadStreamPromise(jarEntry), MAX_JAR);
    const currentStat = fs.statSync(currentJar);
    if (currentStat.size > MAX_JAR) throw new Error("The installed server.jar exceeds 200 MB.");
    const targetJar = fs.readFileSync(currentJar);
    const sameJar = crypto.createHash("sha256").update(sourceJar).digest("hex") ===
      crypto.createHash("sha256").update(targetJar).digest("hex");
    if (!sameJar)
      throw new Error(`The bundled server.jar does not match this server's ${expectedName} ${expectedVersion} JAR. Import requires the exact installed version and build.`);
    // Hash identity is definitive for this server's software, Minecraft
    // version and build. Loader-specific JAR manifests are inconsistent, so
    // heuristic labels must not reject an otherwise identical installed JAR.
    await jarSoftware(sourceJar);
    const expected = normalizedSoftware(expectedName);
    const top = new Set<string>();
    const skipped = new Set<string>();
    for (const entry of entries.values()) {
      const name = entryName(entry);
      if (!name.startsWith(root) || name === root.slice(0, -1)) continue;
      const relative = name.slice(root.length);
      if (!relative) continue;
      const first = relative.split("/")[0];
      if (first.startsWith(".athergrid_") || OMIT.has(first.toLowerCase())) skipped.add(first);
      else top.add(first);
    }
    if (root && [...entries.values()].map(entryName).some(name => !name.startsWith(root) && !name.toLowerCase().startsWith("__macosx/") && name.toLowerCase() !== ".ds_store"))
      throw new Error("The ZIP contains files outside its server folder.");
    return {
      root, sourceSoftware: expected,
      targetSoftware: expected, version: expectedVersion, sameJar, files, unpackedBytes: unpacked,
      topLevel: [...top].sort(), skipped: [...skipped].sort(),
      warnings: ["The panel keeps its managed port, RCON, and identity settings during replacement."],
    };
  } finally { zip.close(); }
}

export async function extractServerZip(file: string, destination: string, root: string) {
  const zip = await yauzl.openPromise(file, { lazyEntries: true, strictFileNames: true });
  const base = path.resolve(destination);
  let count = 0, unpacked = 0;
  try {
    for await (const entry of zip.eachEntry()) {
      if (++count > MAX_ENTRIES) throw new Error("The ZIP has too many entries.");
      const name = entryName(entry);
      if (!name) continue;
      if (!name.startsWith(root)) continue;
      const relative = name.slice(root.length);
      if (!relative) continue;
      const first = relative.split("/")[0];
      if (first.startsWith(".athergrid_") || OMIT.has(first.toLowerCase())) continue;
      const target = path.resolve(base, relative);
      if (!target.startsWith(base + path.sep)) throw new Error("The ZIP path escaped the staging area.");
      if (entry.fileName.endsWith("/")) {
        fs.mkdirSync(target, { recursive: true, mode: 0o700 });
        continue;
      }
      unpacked += entry.uncompressedSize;
      if (unpacked > MAX_UNPACKED) throw new Error("The extracted ZIP exceeds 32 GB.");
      fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
      await pipeline(await zip.openReadStreamPromise(entry), fs.createWriteStream(target, { flags: "wx", mode: 0o600 }));
    }
  } finally { zip.close(); }
}
