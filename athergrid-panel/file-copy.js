'use strict';
module.exports = (app, { requireAuth, getServerContext, getServerDir, resolveSafePath }) => {
  const fs = require('fs'), path = require('path');
  app.post('/api/files/copy', requireAuth, async (req, res) => {
    const made = [];
    try {
      const base = getServerDir(getServerContext(req));
      const { items, targetDir } = req.body || {};
      if (!Array.isArray(items) || !items.length || items.length > 100 || items.some(p => typeof p !== 'string' || !p) || typeof targetDir !== 'string') throw new Error('Select 1–100 items and a destination folder.');
      const target = resolveSafePath(targetDir, base);
      if (!fs.statSync(target).isDirectory()) throw new Error('Choose a destination folder.');
      const plans = [...new Set(items)].map(item => { const src = resolveSafePath(item, base), dst = resolveSafePath(path.join(targetDir, path.basename(src)), base); if (src === base || dst === src || dst.startsWith(src + path.sep)) throw new Error('Choose a different folder outside the source.'); if (fs.existsSync(dst)) throw new Error(`${path.basename(dst)} already exists. Nothing was overwritten.`); return { src, dst }; });
      if (new Set(plans.map(p => p.dst)).size !== plans.length) throw new Error('Selected items have duplicate names.');
      const inspect = src => { const s = fs.lstatSync(src); if (s.isSymbolicLink() || (!s.isFile() && !s.isDirectory())) throw new Error('Links and special files cannot be copied.'); if (s.isDirectory()) fs.readdirSync(src).forEach(n => inspect(path.join(src, n))); };
      plans.forEach(p => inspect(p.src));
      for (const p of plans) { await fs.promises.cp(p.src, p.dst, { recursive: true, force: false, errorOnExist: true }); made.push(p.dst); }
      res.json({ success: true, message: `Copied ${plans.length} items.` });
    } catch (e) { res.status(400).json({ error: `${e.message}${made.length ? ` ${made.length} items were already copied.` : ''} Check the destination before retrying.`, copied: made.map(p => path.basename(p)) }); }
  });
};
