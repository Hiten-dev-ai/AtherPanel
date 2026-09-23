'use strict';

module.exports = function registerConfigFields(app, { requireAuth, getServerContext, getPluginsDir, resolveSafePath }) {
  const fs = require('fs');
  const path = require('path');
  const crypto = require('crypto');
  const YAML = require('yaml');
  function read(req, relative) {
    if (typeof relative !== 'string' || relative.split(/[\\/]/).some(p => p.startsWith('.'))) throw new Error('Choose a plugin configuration file.');
    const file = resolveSafePath(relative, getPluginsDir(getServerContext(req)));
    const ext = path.extname(file).toLowerCase();
    if (!['.yml', '.yaml', '.json', '.properties'].includes(ext)) throw new Error('This format requires the text editor.');
    if (fs.statSync(file).size > 1024 * 1024) throw new Error('This configuration is too large for the form editor.');
    const raw = fs.readFileSync(file, 'utf8');
    const revision = crypto.createHash('sha256').update(raw).digest('hex');
    let doc, data;
    if (ext === '.json') data = JSON.parse(raw);
    else if (ext === '.properties') {
      data = Object.create(null);
      for (const line of raw.split(/\r?\n/)) {
        const m = line.match(/^\s*([^#!\s][^=]*)=(.*)$/);
        if (!m) continue;
        const value = m[2].trim();
        data[m[1].trim()] = /^(true|false)$/.test(value) ? value === 'true' : /^-?\d+(?:\.\d+)?$/.test(value) && Number.isFinite(Number(value)) ? Number(value) : value;
      }
    } else { doc = YAML.parseDocument(raw); if (doc.errors.length) throw new Error('Configuration contains invalid YAML. Use the text editor to correct it.'); data = doc.toJS({ maxAliasCount: 100 }); }
    const fields = [];
    function visit(value, keys = [], depth = 0) {
      if (depth > 12 || fields.length >= 500) return;
      if (value === null || Array.isArray(value)) return;
      if (typeof value === 'object') {
        for (const [key, child] of Object.entries(value)) if (!['__proto__', 'constructor', 'prototype'].includes(key)) visit(child, [...keys, key], depth + 1);
      } else if (keys.length && ['string', 'boolean', 'number'].includes(typeof value)) fields.push({ path: keys, type: typeof value, value });
    }
    visit(data);
    return { file, ext, raw, revision, doc, data, fields };
  }
  app.get('/api/plugin-configs/fields', requireAuth, (req, res) => {
    try { const { revision, fields } = read(req, req.query.path); res.json({ revision, fields }); }
    catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.post('/api/plugin-configs/fields', requireAuth, (req, res) => {
    let temporary;
    try {
      const current = read(req, req.body?.path);
      if (current.revision !== req.body.revision) return res.status(409).json({ error: 'This file changed since you opened it. Reopen it before saving.' });
      const changes = req.body.fields;
      if (!Array.isArray(changes) || changes.length > 500) throw new Error('Invalid settings.');
      const allowed = new Map(current.fields.map(f => [JSON.stringify(f.path), f]));
      const values = new Map();
      for (const change of changes) {
        const field = allowed.get(JSON.stringify(change.path));
        if (!field || typeof change.value !== field.type || (field.type === 'number' && !Number.isFinite(change.value))) throw new Error('A setting has an invalid value.');
        if (field.type === 'string' && change.value.length > 16384) throw new Error('A setting is too long.');
        if (current.ext === '.properties' && /[\r\n]/.test(String(change.value))) throw new Error('Properties values must fit on one line.');
        if (Object.is(change.value, field.value)) continue;
        values.set(JSON.stringify(field.path), change.value);
        if (current.doc) current.doc.setIn(field.path, change.value);
        else if (current.ext === '.json') {
          let target = current.data;
          for (const key of field.path.slice(0, -1)) target = target[key];
          target[field.path.at(-1)] = change.value;
        }
      }
      let output;
      if (current.doc) output = current.doc.toString();
      else if (current.ext === '.json') output = JSON.stringify(current.data, null, 2) + '\n';
      else output = current.raw.split('\n').map(line => {
        const m = line.match(/^(\s*([^#!\s][^=]*)=)(.*)$/);
        if (!m) return line;
        const key = JSON.stringify([m[2].trim()]);
        return values.has(key) ? m[1] + String(values.get(key)) : line;
      }).join('\n');
      fs.copyFileSync(current.file, current.file + '.athergrid-backup');
      temporary = current.file + `.athergrid-${crypto.randomBytes(8).toString('hex')}.tmp`;
      const stat = fs.statSync(current.file);
      fs.writeFileSync(temporary, output, { flag: 'wx', mode: stat.mode & 0o777 });
      fs.renameSync(temporary, current.file);
      res.json({ success: true });
    } catch (e) { res.status(400).json({ error: e.message }); }
    finally { if (temporary && fs.existsSync(temporary)) fs.unlinkSync(temporary); }
  });
};
