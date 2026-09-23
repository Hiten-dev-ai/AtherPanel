import crypto = require("node:crypto");
const headers = {
  "User-Agent":
    "AtherPanel/2.1 (https://panel.athergrid.dev; contact@athergrid.dev)",
};
export async function json(url: string): Promise<any> {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  if (!r.ok)
    throw new Error(
      `Software publisher returned HTTP ${r.status}. Please try again.`,
    );
  return r.json();
}
export async function resolveRelease(
  engine: string,
  version: string,
): Promise<any> {
  const sw = engine.toLowerCase();
  if (!/^[0-9][a-z0-9._-]{0,40}$/i.test(version))
    throw new Error("Choose a valid Minecraft version.");
  if (["paper", "folia"].includes(sw)) {
    const builds = await json(
      `https://fill.papermc.io/v3/projects/${sw}/versions/${encodeURIComponent(version)}/builds`,
    );
    const release = builds
      .filter((b: any) => b.channel === "STABLE")
      .sort((a: any, b: any) => b.id - a.id)[0];
    if (!release?.downloads?.["server:default"])
      throw new Error(
        `No stable ${engine} build is available for ${version}. Choose another version.`,
      );
    return { build: release.id, ...release.downloads["server:default"] };
  }
  if (sw === "purpur") {
    const data = await json(
      `https://api.purpurmc.org/v2/purpur/${encodeURIComponent(version)}`,
    );
    const build = data.builds?.latest;
    if (!build)
      throw new Error("No Purpur build is available for this version.");
    return {
      build: Number(build),
      url: `https://api.purpurmc.org/v2/purpur/${version}/${build}/download`,
    };
  }
  if (sw === "fabric") {
    const [loaders, installers] = await Promise.all([
      json(
        `https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(version)}`,
      ),
      json("https://meta.fabricmc.net/v2/versions/installer"),
    ]);
    const loader = loaders.find((l: any) => l.loader.stable)?.loader.version,
      installer = installers.find((i: any) => i.stable)?.version;
    if (!loader || !installer)
      throw new Error(
        "A stable Fabric loader is not available for this version.",
      );
    return {
      build: loader,
      loader,
      installer,
      url: `https://meta.fabricmc.net/v2/versions/loader/${version}/${loader}/${installer}/server/jar`,
    };
  }
  if (sw === "vanilla") {
    const data = await json(
        "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json",
      ),
      entry = data.versions.find((v: any) => v.id === version);
    if (!entry) throw new Error("Minecraft version was not found.");
    const info = await json(entry.url),
      server = info.downloads?.server;
    if (!server)
      throw new Error("No server download is available for this version.");
    return {
      build: version,
      url: server.url,
      checksums: { sha1: server.sha1 },
    };
  }
  throw new Error("Choose Paper, Purpur, Folia, Fabric or Vanilla.");
}
export async function downloadRelease(release: any, progress?: (bytes: number, total: number, attempt: number) => void) {
  const url = new URL(release.url);
  if (
    url.protocol !== "https:" ||
    ![
      "fill.papermc.io",
      "fill-data.papermc.io",
      "api.purpurmc.org",
      "meta.fabricmc.net",
      "piston-data.mojang.com",
      "launcher.mojang.com",
    ].includes(url.hostname)
  )
    throw new Error("Unexpected software download host.");
  // Preserve received bytes between attempts. Slow but progressing transfers are
  // allowed to finish; a stalled socket is retried independently of prior attempts.
  const deadline = AbortSignal.timeout(15 * 60_000);
  let chunks: Buffer[] = [], received = 0, validator = "";
  let buffer: Buffer | undefined;
  for (let attempt = 1; attempt <= 4; attempt++) {
    const idle = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const resetIdle = () => {
      clearTimeout(timer);
      timer = setTimeout(() => idle.abort(new Error("The publisher stopped sending data for 30 seconds.")), 30000);
    };
    resetIdle();
    try {
      progress?.(received, release.size || 0, attempt);
      const r = await fetch(url, {
        headers: { ...headers, ...(received ? { Range: `bytes=${received}-`, ...(validator ? { "If-Range": validator } : {}) } : {}) },
        signal: AbortSignal.any([deadline, idle.signal]),
      });
      if (!r.ok || !r.body) throw new Error(`Software download failed (${r.status}).`);
      if (r.status === 206) {
        const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers.get("content-range") || "");
        if (!range || Number(range[1]) !== received || (release.size && Number(range[3]) !== release.size)) {
          await r.body.cancel(); chunks = []; received = 0;
          throw new Error("The publisher returned an inconsistent download range.");
        }
      } else { chunks = []; received = 0; }
      validator = r.headers.get("etag") || r.headers.get("last-modified") || "";
      const total = release.size || (Number(r.headers.get("content-length")) ? received + Number(r.headers.get("content-length")) : 0);
      for await (const chunk of r.body as any) {
        resetIdle();
        received += chunk.length;
        if (received > 256 * 1024 * 1024) {
          idle.abort();
          throw new Error("The server download exceeds 256 MB.");
        }
        chunks.push(Buffer.from(chunk));
        progress?.(received, total, attempt);
      }
      if (total && received !== total) throw new Error("The server download was incomplete.");
      buffer = Buffer.concat(chunks);
      break;
    } catch (error) {
      if (deadline.aborted || attempt === 4)
        throw new Error(`The software download could not finish. Your existing server JAR was kept. ${(error as Error).message}`);
      await new Promise(resolve => setTimeout(resolve, attempt * 500));
    } finally {
      clearTimeout(timer!);
    }
  }
  if (!buffer) throw new Error("The server download did not complete.");
  if (buffer.length < 10000 || buffer[0] !== 0x50 || buffer[1] !== 0x4b)
    throw new Error("The publisher did not return a valid server JAR.");
  for (const algo of ["sha256", "sha1"]) {
    const expected = release.checksums?.[algo];
    if (
      expected &&
      crypto.createHash(algo).update(buffer).digest("hex") !== expected
    )
      throw new Error("The downloaded JAR checksum did not match.");
  }
  return buffer;
}
