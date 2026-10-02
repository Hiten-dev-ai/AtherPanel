import fs = require("node:fs/promises");
import path = require("node:path");

// Search names and relative paths, never file contents or linked directories.
export async function searchFiles(root: string, query: string, limits = {
  results: 500, entries: 100_000, milliseconds: 10_000,
}) {
  const base = await fs.realpath(root), needle = query.trim().toLowerCase();
  const items: { name: string; path: string; isDirectory: boolean; sizeBytes: number; mtime: string; ext: string }[] = [];
  const pending = [base];
  let visited = 0, skippedDirectories = 0, limit: string | null = null;
  const deadline = Date.now() + limits.milliseconds;
  const inside = (target: string) => {
    const relative = path.relative(base, target);
    return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
  };
  if (!needle) return { currentPath: "", items, truncated: false, skippedDirectories };
  for (let index = 0; index < pending.length && !limit; index++) {
    try {
      const directory = pending[index];
      if (!inside(await fs.realpath(directory))) continue;
      for await (const entry of await fs.opendir(directory)) {
        if (Date.now() >= deadline) { limit = "time"; break; }
        if (++visited > limits.entries) { limit = "entries"; break; }
        if (entry.isSymbolicLink()) continue;
        const full = path.join(directory, entry.name);
        const relative = path.relative(base, full).replaceAll("\\", "/");
        if (entry.isDirectory()) pending.push(full);
        if (!relative.toLowerCase().includes(needle)) continue;
        try {
          const stats = await fs.lstat(full);
          if (stats.isSymbolicLink() || !inside(await fs.realpath(full))) continue;
          items.push({ name: entry.name, path: relative, isDirectory: stats.isDirectory(),
            sizeBytes: stats.isDirectory() ? 0 : stats.size, mtime: stats.mtime.toISOString(), ext: path.extname(entry.name).toLowerCase() });
          if (items.length >= limits.results) { limit = "results"; break; }
        } catch (error: any) {
          if (!["ENOENT", "EACCES", "EPERM"].includes(error.code)) throw error;
        }
      }
    } catch (error: any) {
      if (!index || !["ENOENT", "EACCES", "EPERM", "ENOTDIR"].includes(error.code)) throw error;
      skippedDirectories++;
    }
  }
  items.sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.path.localeCompare(b.path));
  return { currentPath: "", items, truncated: Boolean(limit), limit, skippedDirectories };
}
