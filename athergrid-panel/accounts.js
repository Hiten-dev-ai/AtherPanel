'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

module.exports = function createAccounts(file, legacy) {
  const hash = password => { const salt = crypto.randomBytes(16).toString('hex'); return `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`; };
  const verify = (password, stored) => { if (typeof password !== 'string') return false; const [salt, digest] = stored.split(':'); return crypto.timingSafeEqual(crypto.scryptSync(password, salt, 64), Buffer.from(digest, 'hex')); };
  const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  const save = users => { fs.mkdirSync(path.dirname(file), { recursive: true }); const temp = `${file}.${crypto.randomUUID()}.tmp`; fs.writeFileSync(temp, JSON.stringify(users, null, 2), { mode: 0o600 }); fs.renameSync(temp, file); };
  if (!fs.existsSync(file)) save(Object.entries(legacy).map(([username, password]) => ({ id: crypto.randomUUID(), username, displayName: username, email: '', role: 'Admin', active: true, passwordHash: hash(password), sessionVersion: 1, preferences: { theme: 'dark', accent: 'green', density: 'compact', consoleWrap: true, reducedMotion: false }, createdAt: new Date().toISOString() })));
  const publicUser = user => { const { passwordHash, sessionVersion, ...safe } = user; return safe; };
  const current = req => { const user = read().find(u => u.id === req.session?.userId); return user?.active && user.sessionVersion === req.session.sessionVersion ? user : null; };
  function clean(body, old = {}) {
    const username = String(body.username ?? old.username ?? '').trim();
    if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(username)) throw new Error('Username must contain 3–40 letters, numbers, dots, underscores or hyphens.');
    const displayName = String(body.displayName ?? old.displayName ?? username).trim();
    const email = String(body.email ?? old.email ?? '').trim();
    if (!displayName || displayName.length > 80 || email.length > 254 || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) throw new Error('Enter a valid display name and email.');
    if (body.active !== undefined && typeof body.active !== 'boolean') throw new Error('Invalid account status.');
    if (body.password && (typeof body.password !== 'string' || body.password.length < 12 || body.password.length > 200)) throw new Error('Use a password between 12 and 200 characters.');
    const prefs = { sessionTimeoutDays: 0, theme: 'dark', accent: 'green', density: 'compact', consoleWrap: true, reducedMotion: false, ...old.preferences, ...body.preferences };
    if (!Number.isInteger(prefs.sessionTimeoutDays) || prefs.sessionTimeoutDays < 0 || prefs.sessionTimeoutDays > 3650) throw new Error('Session timeout must be 0 to 3650 days.');
    if (!['dark', 'light', 'system'].includes(prefs.theme) || !['blue', 'green', 'violet', 'amber'].includes(prefs.accent) || !['compact', 'comfortable'].includes(prefs.density) || typeof prefs.consoleWrap !== 'boolean' || typeof prefs.reducedMotion !== 'boolean') throw new Error('Invalid appearance preferences.');
    return { ...old, username, displayName, email, role: 'Admin', active: body.active ?? old.active ?? true, preferences: prefs, ...(body.password ? { passwordHash: hash(body.password), sessionVersion: (old.sessionVersion || 0) + 1 } : {}) };
  }
  return {
    current,
    authenticate(username, password) { const u = read().find(u => u.username.toLowerCase() === String(username).toLowerCase()); return u?.active && verify(password, u.passwordHash) ? u : null; },
    publicUser,
    register(app, requireAuth) {
      app.get('/api/account', requireAuth, (req, res) => res.json({ user: publicUser(current(req)) }));
      app.patch('/api/account', requireAuth, (req, res) => {
        try {
          const users = read(), old = current(req), body = req.body || {};
          if (body.password && !verify(body.currentPassword, old.passwordHash)) return res.status(403).json({ error: 'Current password is incorrect.' });
          const next = clean({ username: body.username, displayName: body.displayName, email: body.email, preferences: body.preferences, password: body.password }, old);
          if (users.some(u => u.id !== old.id && u.username.toLowerCase() === next.username.toLowerCase())) return res.status(409).json({ error: 'Username already exists.' });
          save(users.map(u => u.id === old.id ? next : u));
          req.session.username = next.username; req.session.sessionVersion = next.sessionVersion;
          res.json({ user: publicUser(next) });
        } catch (e) { res.status(400).json({ error: e.message }); }
      });
      const admin = (req, res, next) => current(req)?.role === 'Admin' ? next() : res.status(403).json({ error: 'Admin access required.' });
      app.get('/api/users', requireAuth, admin, (req, res) => res.json({ users: read().map(publicUser) }));
      app.post('/api/users', requireAuth, admin, (req, res) => {
        try {
          if (!req.body?.password) throw new Error('A password is required.');
          const users = read(), user = clean(req.body, { id: crypto.randomUUID(), createdAt: new Date().toISOString() });
          if (users.some(u => u.username.toLowerCase() === user.username.toLowerCase())) return res.status(409).json({ error: 'Username already exists.' });
          save([...users, user]); res.status(201).json({ user: publicUser(user) });
        } catch (e) { res.status(400).json({ error: e.message }); }
      });
      app.patch('/api/users/:id', requireAuth, admin, (req, res) => {
        try {
          const users = read(), old = users.find(u => u.id === req.params.id);
          if (!old) return res.status(404).json({ error: 'User no longer exists.' });
          const user = clean(req.body, old);
          if (!user.active && old.id === req.session.userId) throw new Error('You cannot disable your own account.');
          if (users.some(u => u.id !== old.id && u.username.toLowerCase() === user.username.toLowerCase())) return res.status(409).json({ error: 'Username already exists.' });
          if (!user.active && !users.some(u => u.id !== old.id && u.active && u.role === 'Admin')) throw new Error('Keep at least one active Admin.');
          if (user.active !== old.active) user.sessionVersion++;
          save(users.map(u => u.id === old.id ? user : u));
          if (old.id === req.session.userId) { req.session.username = user.username; req.session.sessionVersion = user.sessionVersion; }
          res.json({ user: publicUser(user) });
        } catch (e) { res.status(400).json({ error: e.message }); }
      });
      app.delete('/api/users/:id', requireAuth, admin, (req, res) => {
        const users = read(), old = users.find(u => u.id === req.params.id);
        if (!old) return res.status(404).json({ error: 'User no longer exists.' });
        if (old.id === req.session.userId) return res.status(400).json({ error: 'You cannot delete your own account.' });
        if (!users.some(u => u.id !== old.id && u.active && u.role === 'Admin')) return res.status(400).json({ error: 'Keep at least one active Admin.' });
        try { save(users.filter(u => u.id !== old.id)); res.json({ success: true }); } catch (e) { res.status(500).json({ error: 'Could not save account changes.' }); }
      });
    }
  };
};
