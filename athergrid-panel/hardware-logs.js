'use strict';

// These routes share the panel's authenticated server context and path guard.
module.exports = function registerHardwareAndLogs(app, deps) {
  const { requireAuth, getServerContext, getServerDir, getServersRegistry, getMemoryAllocation, resolveSafePath, isMinecraftRunning } = deps;
  const fs = require('fs');
  const path = require('path');
  const os = require('os');
  const zlib = require('zlib');
  const { promisify } = require('util');
  const exec = promisify(require('child_process').execFile);
  const locks = new Set();
  const maxLogBytes = 4 * 1024 * 1024;

  async function allocation(server) {
    const a = await getMemoryAllocation(server);
    if (a.error || !a.unitText || !a.totalMb) throw new Error('Hardware limits are unavailable. No changes have been made.');
    let cpuThreads = os.availableParallelism ? os.availableParallelism() : os.cpus().length;
    try { const [quota, period] = fs.readFileSync('/sys/fs/cgroup/cpu.max', 'utf8').trim().split(/\s+/); if (quota !== 'max') cpuThreads = Math.max(1, Math.min(cpuThreads, Math.floor(Number(quota) / Number(period)))); } catch (_) {}
    try { const limit = Number(fs.readFileSync('/sys/fs/cgroup/memory.max', 'utf8').trim()); if (Number.isFinite(limit) && limit > 0) a.totalMb = Math.min(a.totalMb, Math.floor(limit / (1024 * 1024))); } catch (_) {}
    let reservedByOthersMb = 0;
    for (const other of getServersRegistry().filter(s => s.id !== server.id)) {
      const memory = await getMemoryAllocation(other);
      if (memory.error) throw new Error('Cannot determine another server’s allocation. Resolve its service configuration first.');
      reservedByOthersMb += memory.currentMaxMb + 256;
    }
    return { ...a, minAllowedMb: 512, maxAllowedMb: Math.max(0, Math.floor((a.totalMb - a.reserveMb - reservedByOthersMb) / 256) * 256),
      reservedByOthersMb, cpuThreads, threads: Math.min(cpuThreads, Number(a.unitText.match(/-XX:ActiveProcessorCount=(\d+)/)?.[1]) || cpuThreads) };
  }
  function publicAllocation(a) {
    const { unitText, unitPath, error, ...result } = a;
    return result;
  }
  app.get('/api/server/hardware', requireAuth, async (req, res) => {
    try { res.json(publicAllocation(await allocation(getServerContext(req)))); }
    catch (e) { res.status(503).json({ error: e.message }); }
  });
  app.post('/api/server/hardware', requireAuth, async (req, res) => {
    // Host-wide lock: two servers must not reserve the same remaining memory.
    if (locks.has('hardware')) return res.status(409).json({ error: 'Another hardware change is in progress.' });
    locks.add('hardware');
    let tempDir;
    try {
      const server = getServerContext(req);
      const a = await allocation(server);
      const { minMb, maxMb, threads } = req.body || {};
      if (![minMb, maxMb, threads].every(Number.isInteger) || minMb < 512 || minMb % 256 || maxMb % 256 || maxMb < minMb || maxMb > a.maxAllowedMb || threads < 1 || threads > a.cpuThreads) {
        return res.status(400).json({ error: `RAM must be in 256 MB steps, between 512 and ${a.maxAllowedMb} MB; minimum cannot exceed maximum. Choose 1–${a.cpuThreads} CPU threads.` });
      }
      if (!/^ExecStart=.*-Xms\d+[KMG].*-Xmx\d+[KMG]/im.test(a.unitText) && !/^ExecStart=.*-Xmx\d+[KMG].*-Xms\d+[KMG]/im.test(a.unitText)) {
        return res.status(409).json({ error: 'This server uses an external startup script. Configure direct Java startup before changing hardware.' });
      }
      let updated = a.unitText.replace(/-Xms\d+(?:\.\d+)?[KMG]/i, `-Xms${minMb}M`).replace(/-Xmx\d+(?:\.\d+)?[KMG]/i, `-Xmx${maxMb}M`)
        .replace(/\s+-XX:ActiveProcessorCount=\d+/g, '').replace(/\s+-XX:\+AlwaysPreTouch/g, '')
        .replace(/-Xmx\d+M/, `-Xmx${maxMb}M -XX:ActiveProcessorCount=${threads}`)
        .replace(/^CPUQuota=.*\r?\n/gm, '').replace(/^\[Service\]\s*$/m, `[Service]\nCPUQuota=${threads * 100}%`);
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'athergrid-hardware-'));
      const replacement = path.join(tempDir, 'service');
      const original = path.join(tempDir, 'original');
      fs.writeFileSync(replacement, updated, { mode: 0o600 });
      fs.writeFileSync(original, a.unitText, { mode: 0o600 });
      await exec('sudo', ['cp', '--', replacement, a.unitPath]);
      try { await exec('sudo', ['systemctl', 'daemon-reload']); }
      catch (e) { await exec('sudo', ['cp', '--', original, a.unitPath]); await exec('sudo', ['systemctl', 'daemon-reload']); throw e; }
      res.json({ success: true, requiresRestart: await isMinecraftRunning(server.serviceName || 'minecraft'), message: 'Saved. These limits apply on the next server start. Lower starting RAM lets Java grow as needed; it does not cap actual usage at the starting value.' });
    } catch (e) { res.status(500).json({ error: e.message }); }
    finally { locks.delete('hardware'); if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true }); }
  });

  app.get('/api/server/logs', requireAuth, (req, res) => {
    try {
      const dir = path.join(getServerDir(getServerContext(req)), 'logs');
      const files = fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isFile() && /\.log(?:\.gz)?$/i.test(e.name)).map(e => {
        const s = fs.statSync(path.join(dir, e.name));
        return { name: e.name, size: s.size, modified: s.mtime.toISOString() };
      }).sort((a, b) => b.modified.localeCompare(a.modified)) : [];
      res.json({ files });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.get('/api/server/logs/read', requireAuth, async (req, res) => {
    try {
      const name = req.query.name;
      if (typeof name !== 'string' || name !== path.basename(name) || !/\.log(?:\.gz)?$/i.test(name)) return res.status(400).json({ error: 'Choose a log file from the list.' });
      const dir = path.join(getServerDir(getServerContext(req)), 'logs');
      const file = resolveSafePath(name, dir);
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return res.status(404).json({ error: 'Log no longer exists.' });
      if (req.query.download === '1') return res.download(file, name);
      const input = fs.createReadStream(file);
      const source = name.endsWith('.gz') ? input.pipe(zlib.createGunzip()) : input;
      input.on('error', error => source.destroy(error));
      let content = Buffer.alloc(0), bytes = 0;
      try {
        for await (const chunk of source) {
          bytes += chunk.length;
          if (bytes > 64 * 1024 * 1024) throw new Error('Log is too large to preview. Download the archive instead.');
          content = Buffer.concat([content, chunk]);
          if (content.length > maxLogBytes) content = content.subarray(content.length - maxLogBytes);
        }
      } finally { input.destroy(); source.destroy(); }
      res.json({ content: content.toString('utf8'), truncated: bytes > maxLogBytes });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
};
