const express = require('express');
const session = require('express-session');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile, execFileSync } = require('child_process');
const { Rcon } = require('rcon-client');
const webpush = require('web-push');
const YAML = require('yaml');
require('dotenv').config();

const app = express();
app.set('trust proxy', 1);

const PORT = process.env.PORT || 5055;

// Legacy accounts seed the persistent account store on first migration only.
const USERS = {
  Ploperdung: process.env.USER_PLOPERDUNG_PASS || crypto.randomBytes(32).toString('hex'),
  Hiten: process.env.USER_HITEN_PASS || crypto.randomBytes(32).toString('hex'),
};
const accounts = require('./accounts')(path.join(__dirname, 'data', 'accounts.json'), USERS);

// Timing-safe constant-time string comparison (prevents timing attacks)
function safeCompare(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

// -------------------------------------------------------------
// Operation Concurrency Mutex Locks & State Safety (Section 32)
// -------------------------------------------------------------
const operationLocks = {
  serverCreate: { locked: false, owner: null, startedAt: 0 },
  restore: { locked: false, owner: null, startedAt: 0 },
  backup: { locked: false, owner: null, startedAt: 0 },
  softwareSwitch: { locked: false, owner: null, startedAt: 0 },
  dimensionReset: { locked: false, owner: null, startedAt: 0 },
};

function acquireLock(operation, owner = 'system', timeoutMs = 120000) {
  const lock = operationLocks[operation];
  if (!lock) return false;
  const now = Date.now();
  // An in-flight operation must retain its lock even during a slow download.
  // Callers release in finally; process restarts reset these in-memory locks.
  const mutuallyExclusive = ['restore', 'backup', 'softwareSwitch', 'dimensionReset'];
  if (mutuallyExclusive.includes(operation)) {
    for (const op of mutuallyExclusive) {
      const other = operationLocks[op];
      if (other.locked) {
        return false;
      }
    }
  } else if (lock.locked) {
    return false;
  }
  lock.locked = true;
  lock.owner = owner;
  lock.startedAt = now;
  return true;
}

function releaseLock(operation) {
  const lock = operationLocks[operation];
  if (lock) {
    lock.locked = false;
    lock.owner = null;
    lock.startedAt = 0;
  }
}

// Check whether Minecraft systemd unit is actively running
function isMinecraftRunning(serviceName = 'minecraft') {
  return new Promise((resolve) => {
    execFile('systemctl', ['is-active', serviceName || 'minecraft'], (err, stdout) => {
      resolve((stdout || '').trim() === 'active');
    });
  });
}

// Validate that a buffer is a legitimate ZIP/JAR binary (PK\x03\x04) and min 10KB
function isValidJarBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 10240) return false;
  return buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
}

// In-memory brute-force protection for login attempts
const loginAttempts = new Map(); // ip -> { count: number, lockUntil: number }

function checkLoginRateLimit(req, res, next) {
  const ip = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const record = loginAttempts.get(ip);

  if (record && record.lockUntil > now) {
    const remainingSecs = Math.ceil((record.lockUntil - now) / 1000);
    res.setHeader('Retry-After', remainingSecs);
    return res.status(429).json({
      error: `Too many failed login attempts. Please try again in ${remainingSecs} seconds.`,
    });
  }
  next();
}

function recordLoginFailure(ip) {
  const now = Date.now();
  const record = loginAttempts.get(ip) || { count: 0, lockUntil: 0 };
  record.count += 1;
  if (record.count >= 5) {
    record.lockUntil = now + 5 * 60 * 1000; // 5-minute lockout after 5 failed attempts
  }
  loginAttempts.set(ip, record);
}

function resetLoginAttempts(ip) {
  loginAttempts.delete(ip);
}

// Periodic cleanup of expired lockout records
setInterval(() => {
  const now = Date.now();
  for (const [ip, record] of loginAttempts.entries()) {
    if (record.lockUntil < now) {
      loginAttempts.delete(ip);
    }
  }
}, 10 * 60 * 1000);

const SESSION_SECRET = process.env.SESSION_SECRET || 'athergrid-panel-secret-2026-xyz';

const RCON_HOST = process.env.RCON_HOST || '127.0.0.1';
const RCON_PORT = parseInt(process.env.RCON_PORT || '25575', 10);
const RCON_PASSWORD = process.env.RCON_PASSWORD || '';

const MC_DIR = path.resolve(process.env.MC_DIR || '/home/Hiten/minecraft-server');
const LOG_FILE = path.join(MC_DIR, 'logs', 'latest.log');
const PROPS_FILE = path.join(MC_DIR, 'server.properties');
// Backup script is kept strictly outside MC_DIR to prevent unauthorized modification via file manager
const BACKUP_SCRIPT = path.join(__dirname, 'auto-backup.sh');
const BACKUP_DIR = path.join(MC_DIR, 'backups');

// -------------------------------------------------------------
// Multi-Server Registry & Dynamic Context Architecture
// -------------------------------------------------------------
const SERVERS_FILE = path.join(__dirname, 'servers.json');

function getServersRegistry() {
  if (!fs.existsSync(SERVERS_FILE)) {
    const defaultRegistry = [
      {
        id: 'athergrid-main',
        name: 'Survival Main',
        dir: path.resolve(process.env.MC_DIR || '/home/Hiten/minecraft-server'),
        domain: 'play.athergrid.dev',
        subdomain: 'play',
        port: 25566,
        rconPort: parseInt(process.env.RCON_PORT || '25575', 10),
        rconPassword: process.env.RCON_PASSWORD || '',
        software: 'Paper',
        version: '26.2',
        serviceName: 'minecraft',
        isDefault: true,
        created: '2026-09-12T16:23:17.000Z'
      }
    ];
    try {
      fs.writeFileSync(SERVERS_FILE, JSON.stringify(defaultRegistry, null, 2), 'utf8');
    } catch (_) {}
    return defaultRegistry;
  }
  try {
    const data = JSON.parse(fs.readFileSync(SERVERS_FILE, 'utf8'));
    // An empty registry is valid after deleting the final server. Do not
    // silently recreate the original instance on the next request.
    if (Array.isArray(data)) return data;
  } catch (_) {}
  return [
    {
      id: 'athergrid-main',
      name: 'Survival Main',
      dir: path.resolve(process.env.MC_DIR || '/home/Hiten/minecraft-server'),
      domain: 'play.athergrid.dev',
      subdomain: 'play',
      port: 25566,
      rconPort: parseInt(process.env.RCON_PORT || '25575', 10),
      rconPassword: process.env.RCON_PASSWORD || '',
      software: 'Paper',
      version: '26.2',
      serviceName: 'minecraft',
      isDefault: true,
      created: '2026-09-12T16:23:17.000Z'
    }
  ];
}

function saveServersRegistry(servers) {
  try {
    fs.writeFileSync(SERVERS_FILE, JSON.stringify(servers, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to save servers registry:', err);
  }
}

function getServerContext(req) {
  const servers = getServersRegistry();
  const serverId = req.headers['x-server-id'] || req.query?.serverId || req.session?.currentServerId;
  let server = servers.find(s => s.id === serverId);
  if (!server) {
    server = servers.find(s => s.isDefault) || servers[0];
  }
  return server;
}

function getServerDir(srv) {
  return srv?.dir ? path.resolve(srv.dir) : MC_DIR;
}

function getLogFile(srv) {
  return path.join(getServerDir(srv), 'logs', 'latest.log');
}

function getPropsFile(srv) {
  return path.join(getServerDir(srv), 'server.properties');
}

function getBackupDir(srv) {
  return path.join(getServerDir(srv), 'backups');
}

function getPluginsDir(srv) {
  return path.join(getServerDir(srv), 'plugins');
}

function getModsDir(srv) {
  return path.join(getServerDir(srv), 'mods');
}

function getVoiceChatStatus(srv) {
  const pluginsDir = getPluginsDir(srv);
  let enabled = false;
  let port = 24454;
  try {
    if (fs.existsSync(pluginsDir)) {
      enabled = fs.readdirSync(pluginsDir, { withFileTypes: true })
        .some(entry => entry.isFile() && /voicechat/i.test(entry.name) && entry.name.endsWith('.jar'));
    }
    const configFile = path.join(pluginsDir, 'voicechat', 'voicechat-server.properties');
    if (fs.existsSync(configFile)) {
      const raw = fs.readFileSync(configFile, 'utf8');
      const match = raw.match(/^\s*port\s*=\s*(\d+)/m);
      if (match) port = Number(match[1]) || port;
    }
  } catch (_) {}
  return { enabled, port };
}

// Name.com DNS Provisioning Automation
const provisionNamecomDns = require('./namecom-dns');
const removeNamecomDns = provisionNamecomDns.removeNamecomDns;

// -------------------------------------------------------------
// VAPID Web Push Setup
// -------------------------------------------------------------
const VAPID_FILE = path.join(__dirname, 'vapid.json');
const SUBS_FILE = path.join(__dirname, 'subscriptions.json');

let vapidKeys = {
  publicKey: process.env.VAPID_PUBLIC_KEY,
  privateKey: process.env.VAPID_PRIVATE_KEY,
};

if (!vapidKeys.publicKey || !vapidKeys.privateKey) {
  if (fs.existsSync(VAPID_FILE)) {
    try {
      vapidKeys = JSON.parse(fs.readFileSync(VAPID_FILE, 'utf8'));
    } catch (_) {}
  }
  if (!vapidKeys.publicKey || !vapidKeys.privateKey) {
    vapidKeys = webpush.generateVAPIDKeys();
    try {
      fs.writeFileSync(VAPID_FILE, JSON.stringify(vapidKeys, null, 2), 'utf8');
    } catch (_) {}
  }
}

webpush.setVapidDetails(
  'mailto:admin@athergrid.dev',
  vapidKeys.publicKey,
  vapidKeys.privateKey
);

function getSubscriptions() {
  if (!fs.existsSync(SUBS_FILE)) return [];
  try {
    return JSON.parse(fs.readFileSync(SUBS_FILE, 'utf8'));
  } catch (_) {
    return [];
  }
}

function saveSubscription(sub, userId) {
  const subs = getSubscriptions();
  const existing = subs.findIndex(s => s.endpoint === sub.endpoint);
  const entry = { endpoint: sub.endpoint, keys: sub.keys, userId };
  if (existing >= 0) subs[existing] = entry; else subs.push(entry);
  fs.writeFileSync(SUBS_FILE, JSON.stringify(subs, null, 2), { mode: 0o600 });
}

function removeSubscription(endpoint) {
  let subs = getSubscriptions();
  subs = subs.filter((s) => s.endpoint !== endpoint);
  fs.writeFileSync(SUBS_FILE, JSON.stringify(subs, null, 2), 'utf8');
}

async function sendPushNotification(title, body, icon = '/icons/athergrid-192.png', url = '/') {
  const payload = JSON.stringify({ title, body, icon, url });
  let activeUsers = [];
  try { activeUsers = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'accounts.json'), 'utf8')).filter(u => u.active).map(u => u.id); } catch {}
  try { require('./ui/dist-server/notifications.cjs').notificationStore(__dirname).add(title, body, url, activeUsers); }
  catch (error) { console.error('[Notifications] Could not record alert:', error.message); }
  const subs = getSubscriptions().filter(sub => activeUsers.includes(sub.userId));
  await Promise.allSettled(subs.map(({ userId, ...sub }) =>
    webpush.sendNotification(sub, payload, { TTL: 3600, timeout: 10000 }).catch((err) => {
      if (err.statusCode === 410 || err.statusCode === 404) {
        removeSubscription(sub.endpoint);
      }
    })
  ));
}

// -------------------------------------------------------------
// Security & Application Middleware
// -------------------------------------------------------------
// Enforce strict HTTP security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

app.use(
  session({
    name: 'athergrid_panel_sid',
    store: require('./ui/dist-server/session-store.cjs').createStore(session, path.join(__dirname, 'data', 'sessions')),
    rolling: true,
    secret: require('./ui/dist-server/session-store.cjs').persistentSecret(path.join(__dirname, 'data'), process.env.SESSION_SECRET),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: 'auto', // Marked secure when accessed over HTTPS via Nginx proxy
      sameSite: 'lax',
      maxAge: 400 * 24 * 60 * 60 * 1000, // Remembered lifetime is configured per account
    },
  })
);

app.use((req, res, next) => { const user = accounts.current(req); if (user) require('./ui/dist-server/session-store.cjs').applySessionPolicy(req, user); next(); });

app.use(express.static(path.join(__dirname, 'public')));

function requireAuth(req, res, next) {
  if (req.session && req.session.authenticated && accounts.current(req)) {
    // An explicitly scoped operation must never fall back to another server.
    const requestedServer = req.headers['x-server-id'] || req.query?.serverId;
    const globalRoute = /^\/api\/(servers|auth|push|account|users)(\/|$)/.test(req.path);
    if (requestedServer && !globalRoute && !getServersRegistry().some(server => server.id === requestedServer)) {
      return res.status(404).json({ error: 'Selected server no longer exists. Select another server.' });
    }
    return next();
  }
  return res.status(401).json({ error: 'Unauthorized. Please login.' });
}

function cleanMcColors(text) {
  if (!text) return '';
  return text.replace(/§[0-9a-fk-or]/gi, '').trim();
}

async function executeRcon(command, server = null) {
  const host = server?.rconHost || RCON_HOST;
  const port = server?.rconPort || RCON_PORT;
  const password = server?.rconPassword || RCON_PASSWORD;
  let rcon;
  try {
    rcon = await Rcon.connect({
      host,
      port,
      password,
      timeout: 4000,
    });
    const response = await rcon.send(command);
    await rcon.end();
    return { success: true, response: cleanMcColors(response) };
  } catch (err) {
    if (rcon) {
      try { await rcon.end(); } catch (_) {}
    }
    return { success: false, error: err.message || 'RCON connection failed' };
  }
}

// -------------------------------------------------------------
// JVM Memory Allocation (bounded by the host's physical memory)
// -------------------------------------------------------------
function parseJvmMemoryValue(rawValue, rawUnit) {
  const value = Number(rawValue);
  if (!Number.isFinite(value) || value <= 0) return 0;
  const unit = String(rawUnit || 'M').toUpperCase();
  if (unit === 'G') return Math.round(value * 1024);
  if (unit === 'K') return Math.max(1, Math.round(value / 1024));
  return Math.round(value);
}

function formatJvmMemory(mb) {
  return mb % 1024 === 0 ? `${mb / 1024}G` : `${mb}M`;
}

function parseJvmMemoryFlags(unitText) {
  const text = String(unitText || '');
  const minMatch = text.match(/-Xms(\d+(?:\.\d+)?)([KMG])/i);
  const maxMatch = text.match(/-Xmx(\d+(?:\.\d+)?)([KMG])/i);
  return {
    minMb: minMatch ? parseJvmMemoryValue(minMatch[1], minMatch[2]) : 0,
    maxMb: maxMatch ? parseJvmMemoryValue(maxMatch[1], maxMatch[2]) : 0,
  };
}

function readHostMemoryMb() {
  try {
    const memInfo = fs.readFileSync('/proc/meminfo', 'utf8');
    const totalMatch = memInfo.match(/^MemTotal:\s+(\d+)\s+kB$/m);
    return totalMatch ? Math.round(Number(totalMatch[1]) / 1024) : 0;
  } catch (_) {
    return 0;
  }
}

function getServiceUnitDetails(serviceName) {
  const safeName = String(serviceName || 'minecraft').replace(/[^a-zA-Z0-9_.@-]/g, '') || 'minecraft';
  const fallbackPath = `/etc/systemd/system/${safeName}.service`;
  return new Promise((resolve) => {
    execFile('systemctl', ['show', safeName, '--property=FragmentPath', '--value'], (err, stdout) => {
      const unitPath = (!err && String(stdout || '').trim()) || fallbackPath;
      fs.readFile(unitPath, 'utf8', (readErr, unitText) => {
        if (readErr) return resolve({ unitPath, unitText: '', error: readErr.message });
        resolve({ unitPath, unitText });
      });
    });
  });
}

async function getMemoryAllocation(srv) {
  const service = await getServiceUnitDetails(srv?.serviceName || 'minecraft');
  const flags = parseJvmMemoryFlags(service.unitText);
  const totalMb = readHostMemoryMb();
  const reserveMb = Math.max(1024, Math.ceil((totalMb * 0.15) / 512) * 512);
  const minAllowedMb = totalMb >= 4096 ? 1024 : 512;
  const maxAllowedMb = Math.max(minAllowedMb, Math.floor(Math.max(0, totalMb - reserveMb) / 512) * 512);
  return {
    serviceName: srv?.serviceName || 'minecraft',
    totalMb,
    reserveMb,
    minAllowedMb,
    maxAllowedMb,
    currentMinMb: flags.minMb || minAllowedMb,
    currentMaxMb: flags.maxMb || maxAllowedMb,
    unitPath: service.unitPath,
    unitText: service.unitText,
    error: service.error || null,
  };
}

async function detectRuntimeMinecraftVersion(srv) {
  if (!(await isMinecraftRunning(srv?.serviceName || 'minecraft'))) return null;
  const result = await executeRcon('version', srv);
  if (!result.success || !result.response) return null;
  const response = String(result.response);
  const versionMatch = response.match(/(?:Paper|Purpur|Folia)\s+version\s+([0-9]+(?:\.[0-9]+)+)/i)
    || response.match(/minecraft server version\s+([0-9]+(?:\.[0-9]+)+)/i);
  if (!versionMatch) return null;
  const buildMatch = response.match(/version\s+[0-9]+(?:\.[0-9]+)+-(\d+)/i);
  return { version: versionMatch[1], build: buildMatch ? Number(buildMatch[1]) : null };
}

// -------------------------------------------------------------
// Auth Routes
// -------------------------------------------------------------
require('./ui/dist-server/operations.cjs')(app, { panelDir: __dirname, accounts, requireAuth, getServerContext, getServerDir, getServersRegistry, saveServersRegistry, getMemoryAllocation, resolveSafePath, isBlockedPath, isMinecraftRunning, executeRcon, getSoftwareState, saveSoftwareState, acquireLock, releaseLock, isValidJarBuffer, loadInstalledIndex, provisionNamecomDns, sendPushNotification });

app.post('/api/auth/login', checkLoginRateLimit, (req, res) => {
  const { username, password, rememberMe = true } = req.body || {};
  const clientIp = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown';

  if (!username || !password || typeof username !== 'string' || typeof password !== 'string') {
    recordLoginFailure(clientIp);
    return res.status(400).json({ error: 'Username and password required' });
  }

  const account = accounts.authenticate(username, password);
  if (account) {
    resetLoginAttempts(clientIp);
    return req.session.regenerate(error => {
      if (error) return res.status(500).json({ error: 'Could not create a session.' });
      req.session.authenticated = true;
      req.session.userId = account.id;
      req.session.sessionVersion = account.sessionVersion;
      req.session.username = account.username;
      req.session.rememberMe = rememberMe !== false;
      require('./ui/dist-server/session-store.cjs').applySessionPolicy(req, account);
      res.json({ success: true, username: account.username });
    });
  }

  recordLoginFailure(clientIp);
  return res.status(401).json({ error: 'Invalid username or password' });
});

app.post('/api/auth/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('athergrid_panel_sid');
    res.json({ success: true });
  });
});

app.get('/api/auth/status', (req, res) => {
  if (req.session && req.session.authenticated && accounts.current(req)) {
    return res.json({ authenticated: true, username: req.session.username });
  }
  return res.json({ authenticated: false });
});

// -------------------------------------------------------------
// Web Push Routes
// -------------------------------------------------------------
app.get('/api/push/key', (req, res) => {
  res.json({ publicKey: vapidKeys.publicKey });
});

app.post('/api/push/subscribe', requireAuth, (req, res) => {
  const sub = req.body;
  if (!sub || !sub.endpoint || typeof sub.endpoint !== 'string') {
    return res.status(400).json({ error: 'Invalid subscription object' });
  }

  // SSRF prevention: ensure endpoint is an HTTPS URL
  try {
    const endpointUrl = new URL(sub.endpoint);
    if (endpointUrl.protocol !== 'https:') {
      return res.status(400).json({ error: 'Push endpoint must use HTTPS' });
    }
  } catch (_) {
    return res.status(400).json({ error: 'Invalid push endpoint URL' });
  }

  if (!sub.keys || typeof sub.keys.auth !== 'string' || typeof sub.keys.p256dh !== 'string') return res.status(400).json({ error: 'Missing push encryption keys.' });
  saveSubscription(sub, accounts.current(req).id);
  res.json({ success: true });
});

app.post('/api/push/unsubscribe', requireAuth, (req, res) => {
  const userId = accounts.current(req).id;
  const subs = getSubscriptions().filter(sub => !(sub.endpoint === req.body?.endpoint && sub.userId === userId));
  fs.writeFileSync(SUBS_FILE, JSON.stringify(subs, null, 2), { mode: 0o600 });
  res.json({ success: true });
});

app.post('/api/push/test', requireAuth, async (req, res) => {
  await sendPushNotification('AtherPanel Alert', 'Push notifications are connected and working!', '/icons/athergrid-192.png');
  res.json({ success: true });
});

// -------------------------------------------------------------
// Server Status & System Metrics (NO RCON POLLING SPAM)
// -------------------------------------------------------------
app.get(['/api/server/status', '/api/status'], requireAuth, (req, res) => {
  const srv = getServerContext(req);
  execFile('systemctl', ['is-active', srv.serviceName || 'minecraft'], (err, stdout) => {
    const status = (stdout || '').trim();
    const isOnline = status === 'active';

    execFile('free', ['-m'], (memErr, memOut) => {
      let memory = { total: 0, used: 0, free: 0 };
      if (!memErr && memOut) {
        const lines = memOut.trim().split('\n');
        if (lines.length >= 2) {
          const parts = lines[1].split(/\s+/);
          memory = {
            total: parseInt(parts[1], 10),
            used: parseInt(parts[2], 10),
            free: parseInt(parts[3], 10),
          };
        }
      }

      execFile('ps', ['-o', 'pid,etimes,%cpu,%mem,cmd', '-C', 'java'], (psErr, psOut) => {
        let processStats = { cpu: 0, memPercent: 0, pid: null, etimes: 0 };
        if (!psErr && psOut) {
          const lines = psOut.trim().split('\n');
          const serverLine = lines.find((l) => l.includes(srv.dir) || l.includes('server.jar'));
          if (serverLine) {
            const parts = serverLine.trim().split(/\s+/);
            if (parts.length >= 4) {
              processStats.pid = parseInt(parts[0], 10) || null;
              processStats.etimes = parseInt(parts[1], 10) || 0;
              processStats.cpu = parseFloat(parts[2]) || 0;
              processStats.memPercent = parseFloat(parts[3]) || 0;
            }
          }
        }

        res.json({
          status,
          isOnline,
          running: isOnline,
          memory,
          processStats,
          host: srv.domain || 'play.athergrid.dev',
          port: srv.port || 25566,
          voiceChat: getVoiceChatStatus(srv),
          server: {
            id: srv.id,
            name: srv.name,
            software: srv.software,
            version: srv.version,
            domain: srv.domain,
            port: srv.port
          }
        });
      });
    });
  });
});

// -------------------------------------------------------------
// Server Power Controls (Per Server)
// -------------------------------------------------------------
app.post('/api/server/power', requireAuth, (req, res) => {
  const srv = getServerContext(req);
  const { action } = req.body;
  if (!['start', 'stop', 'restart'].includes(action)) {
    return res.status(400).json({ error: 'Invalid action.' });
  }

  if (action === 'stop' || action === 'restart') {
    executeRcon('say [AtherPanel] Server is rebooting/stopping in 5 seconds...', srv).catch(() => {});
    executeRcon('save-all', srv).catch(() => {});
  }

  sendPushNotification('Server Status Update', `${srv.name} ${action.toUpperCase()} command initiated by ${req.session.username}`);

  execFile('sudo', ['systemctl', action, srv.serviceName || 'minecraft'], (err, stdout, stderr) => {
    if (err) {
      return res.status(500).json({ error: (stderr || err.message).trim() });
    }
    return res.json({ success: true, message: `${srv.name} ${action} command dispatched.` });
  });
});

// -------------------------------------------------------------
// Multi-Server Management Hub Endpoints
// -------------------------------------------------------------
function getServiceMemory(srv) {
  return new Promise(resolve => {
    execFile('systemctl', ['show', srv.serviceName || 'minecraft', '--property=MemoryCurrent', '--value'], { timeout: 5000 }, (error, stdout) => {
      const raw = (stdout || '').trim();
      const bytes = /^\d+$/.test(raw) ? Number(raw) : NaN;
      resolve(!error && Number.isSafeInteger(bytes) ? { used: Math.round(bytes / 1048576), source: 'service' } : null);
    });
  });
}
// List all configured servers with live statuses
app.get('/api/servers', requireAuth, async (req, res) => {
  const servers = getServersRegistry();
  const currentSrv = getServerContext(req);

  const listWithStatus = await Promise.all(
    servers.map(async (srv) => {
      const isOnline = await isMinecraftRunning(srv.serviceName || 'minecraft');
      let playerCount = 0;
      let maxPlayers = 20;
      if (isOnline) {
        try {
          const listRes = await executeRcon('list', srv);
          if (listRes.success) {
            const m = listRes.response.match(/There are\s+(\d+)\s+(?:of a max of|out of maximum)\s+(\d+)/i)
              || listRes.response.match(/(\d+)\s*(?:of|max)\s*(\d+)/i)
              || listRes.response.match(/(\d+)\s+players online/i);
            if (m) {
              playerCount = parseInt(m[1], 10);
              if (m[2]) maxPlayers = parseInt(m[2], 10) || maxPlayers;
            }
          }
        } catch (_) {}
      }
      return {
        ...srv,
        isOnline,
        memory: isOnline ? await getServiceMemory(srv) : { used: 0, source: 'service' },
        playerCount,
        maxPlayers,
        isActive: srv.id === currentSrv?.id
      };
    })
  );

  res.json({
    servers: listWithStatus,
    activeServerId: currentSrv?.id || null
  });
});

// Switch active server in session
app.post('/api/servers/switch', requireAuth, (req, res) => {
  const body = req.body || {};
  const id = body.id || body.serverId;
  const servers = getServersRegistry();
  const target = servers.find((s) => s.id === id);
  if (!target) {
    return res.status(404).json({ error: 'Server not found' });
  }
  req.session.currentServerId = target.id;
  res.json({ success: true, activeServer: target });
});

// Download helper for new server core
async function downloadServerJar(software, version, flavor, destPath) {
  const sw = (software || 'paper').toLowerCase();
  let downloadUrl = null;

  if (sw === 'paper') {
    const buildsRes = await fetch(`https://api.papermc.io/v2/projects/paper/versions/${version}/builds`, {
      headers: { 'User-Agent': 'AtherPanel/2.0 (contact@athergrid.dev)' }
    });
    if (buildsRes.ok) {
      const bData = await buildsRes.json();
      const builds = bData.builds || [];
      if (builds.length > 0) {
        const latestBuild = builds[builds.length - 1];
        const jarName = latestBuild.downloads?.application?.name;
        if (jarName) {
          downloadUrl = `https://api.papermc.io/v2/projects/paper/versions/${version}/builds/${latestBuild.build}/downloads/${jarName}`;
        }
      }
    }
  } else if (sw === 'purpur') {
    downloadUrl = `https://api.purpurmc.org/v2/purpur/${version}/latest/download`;
  } else if (sw === 'fabric') {
    downloadUrl = `https://meta.fabricmc.net/v2/versions/loader/${version}/0.16.10/1.0.1/server/jar`;
  } else if (sw === 'vanilla') {
    const manifestRes = await fetch('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
    if (manifestRes.ok) {
      const mData = await manifestRes.json();
      const vEntry = (mData.versions || []).find(v => v.id === version);
      if (vEntry && vEntry.url) {
        const pkgRes = await fetch(vEntry.url);
        if (pkgRes.ok) {
          const pkgData = await pkgRes.json();
          downloadUrl = pkgData.downloads?.server?.url;
        }
      }
    }
  } else if (sw === 'arclight') {
    const relRes = await fetch('https://api.github.com/repos/IzzelAliz/Arclight/releases?per_page=30', {
      headers: { 'User-Agent': 'AtherPanel/2.0 (contact@athergrid.dev)' }
    });
    if (relRes.ok) {
      const rels = await relRes.json();
      const targetFlavor = flavor || 'neoforge';
      for (const rel of rels) {
        const asset = (rel.assets || []).find(a => 
          a.name.endsWith('.jar') && 
          a.name.toLowerCase().includes(targetFlavor.toLowerCase()) && 
          a.name.includes(version)
        );
        if (asset && asset.browser_download_url) {
          downloadUrl = asset.browser_download_url;
          break;
        }
      }
    }
  }

  if (!downloadUrl) {
    const fallbackJar = path.join(MC_DIR, 'server.jar');
    if (fs.existsSync(fallbackJar)) {
      fs.copyFileSync(fallbackJar, destPath);
      return true;
    }
    throw new Error(`Unable to resolve download URL for ${software} ${version}`);
  }

  const res = await fetch(downloadUrl, {
    headers: { 'User-Agent': 'AtherPanel/2.0 (contact@athergrid.dev)' }
  });
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 10000) throw new Error('Downloaded jar file is incomplete or corrupted');
  fs.writeFileSync(destPath, buf);
  return true;
}

const STARTER_EXTENSION_PROJECTS = {
  voicechat: { slug: 'simple-voice-chat', name: 'Simple Voice Chat' },
  essentials: { slug: 'essentialsx', name: 'EssentialsX' },
  luckperms: { slug: 'luckperms', name: 'LuckPerms' },
  viaversion: { slug: 'viaversion', name: 'ViaVersion' }
};

async function installStarterExtensions(extensionIds, software, version, serverDir) {
  const requested = Array.isArray(extensionIds) ? [...new Set(extensionIds)] : [];
  const result = { requested, installed: [], skipped: [], errors: [] };
  if (requested.length === 0) return result;

  const softwareLower = String(software || '').toLowerCase();
  const supportsPlugins = ['paper', 'purpur', 'folia', 'arclight'].includes(softwareLower);
  if (!supportsPlugins) {
    requested.forEach((id) => {
      result.skipped.push({ id, reason: 'Starter extensions are plugin based and this server core does not load Bukkit plugins.' });
    });
    return result;
  }

  const pluginsDir = path.join(serverDir, 'plugins');
  fs.mkdirSync(pluginsDir, { recursive: true });

  for (const id of requested) {
    const project = STARTER_EXTENSION_PROJECTS[id];
    if (!project) {
      result.skipped.push({ id, reason: 'Unknown starter extension.' });
      continue;
    }

    try {
      let versions = [];
      for (const loader of ['paper', 'bukkit', 'spigot']) {
        const query = new URLSearchParams({
          loaders: JSON.stringify([loader]),
          game_versions: JSON.stringify([version])
        });
        const versionRes = await fetch(`https://api.modrinth.com/v2/project/${project.slug}/version?${query}`, {
          headers: { 'User-Agent': 'AthergridPanel/2.0 (contact@athergrid.dev)' }
        });
        if (versionRes.ok) {
          versions = await versionRes.json();
          if (Array.isArray(versions) && versions.length > 0) break;
        }
      }

      if (!Array.isArray(versions) || versions.length === 0) {
        throw new Error(`No compatible ${version} release was found on Modrinth`);
      }

      const release = versions.find((entry) => entry.version_type === 'release') || versions[0];
      const file = (release.files || []).find((entry) => entry.primary && entry.filename?.toLowerCase().endsWith('.jar'))
        || (release.files || []).find((entry) => entry.filename?.toLowerCase().endsWith('.jar'));
      if (!file?.url || !file.filename) {
        throw new Error('The selected Modrinth release did not contain a server JAR');
      }

      const filename = path.basename(file.filename).replace(/[^a-zA-Z0-9._-]/g, '');
      if (!filename.toLowerCase().endsWith('.jar')) {
        throw new Error('Modrinth returned an invalid JAR filename');
      }
      const targetPath = path.join(pluginsDir, filename);
      if (!fs.existsSync(targetPath)) {
        const fileRes = await fetch(file.url, {
          headers: { 'User-Agent': 'AthergridPanel/2.0 (contact@athergrid.dev)' }
        });
        if (!fileRes.ok) throw new Error(`Download failed with HTTP ${fileRes.status}`);
        const buffer = Buffer.from(await fileRes.arrayBuffer());
        if (!isValidJarBuffer(buffer)) throw new Error('Downloaded extension failed JAR validation');
        fs.writeFileSync(targetPath, buffer);
      }

      result.installed.push({
        id,
        name: project.name,
        filename,
        version: release.version_number || 'unknown'
      });
    } catch (err) {
      result.errors.push({ id, name: project.name, error: err.message });
    }
  }

  return result;
}

// Create new server instance with Name.com DNS provisioning
app.post('/api/servers/create', requireAuth, async (req, res) => {
  try {
    const {
      name,
      subdomain,
      software = 'Paper',
      version = '26.2',
      flavor,
      namecomUsername,
      namecomApiToken,
      namecomDomain = 'athergrid.dev',
      initialExtensions = [],
      starterExtensions = []
    } = req.body || {};

    if (!name || typeof name !== 'string') {
      return res.status(400).json({ error: 'Server name is required' });
    }

    const cleanSubdomain = (subdomain || name)
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32);

    if (!cleanSubdomain) {
      return res.status(400).json({ error: 'A valid subdomain prefix is required (letters, numbers, hyphens).' });
    }

    const servers = getServersRegistry();
    const existing = servers.find((s) => s.subdomain === cleanSubdomain || s.id === cleanSubdomain);
    if (existing) {
      return res.status(400).json({ error: `A server with subdomain "${cleanSubdomain}" already exists.` });
    }

    // Allocate next free game and RCON ports
    const usedGamePorts = new Set(servers.map((s) => s.port).concat([25565, 25566, 24454]));
    const usedRconPorts = new Set(servers.map((s) => s.rconPort).concat([25575]));
    let gamePort = 25567;
    while (usedGamePorts.has(gamePort)) gamePort++;
    let rconPort = 25576;
    while (usedRconPorts.has(rconPort)) rconPort++;

    const serverId = cleanSubdomain;
    const serversRoot = process.env.SERVERS_DIR || path.join(path.dirname(MC_DIR), 'servers');
    const serverDir = path.resolve(serversRoot, serverId);
    fs.mkdirSync(serverDir, { recursive: true });
    fs.mkdirSync(path.join(serverDir, 'logs'), { recursive: true });
    fs.mkdirSync(path.join(serverDir, 'backups'), { recursive: true });
    fs.mkdirSync(path.join(serverDir, 'plugins'), { recursive: true });
    fs.mkdirSync(path.join(serverDir, 'mods'), { recursive: true });

    // 1. Accept EULA
    fs.writeFileSync(path.join(serverDir, 'eula.txt'), 'eula=true\n', 'utf8');

    // 2. Generate RCON password & server.properties
    const rconPassword = crypto.randomBytes(8).toString('hex');
    const cleanName = name.trim().slice(0, 32);
    const rootDomain = namecomDomain || 'athergrid.dev';
    const fqdn = `${cleanSubdomain}.${rootDomain}`;

    const propsContent = [
      `# Minecraft server properties for ${cleanName}`,
      `server-port=${gamePort}`,
      `server-ip=0.0.0.0`,
      `enable-rcon=true`,
      `rcon.port=${rconPort}`,
      `rcon.password=${rconPassword}`,
      `motd=Athergrid Minecraft - ${cleanName}`,
      `gamemode=survival`,
      `difficulty=normal`,
      `max-players=20`,
      `view-distance=10`,
      `simulation-distance=8`,
      `white-list=false`,
      `online-mode=true`
    ].join('\n');
    fs.writeFileSync(path.join(serverDir, 'server.properties'), propsContent, 'utf8');

    // 3. Download software JAR
    const serverJarPath = path.join(serverDir, 'server.jar');
    try {
      await downloadServerJar(software, version, flavor, serverJarPath);
    } catch (dlErr) {
      console.warn(`[CreateServer] Direct download warning: ${dlErr.message}. Copying fallback jar.`);
      const fallbackJar = path.join(MC_DIR, 'server.jar');
      if (fs.existsSync(fallbackJar)) {
        fs.copyFileSync(fallbackJar, serverJarPath);
      }
    }

    const selectedStarterExtensions = Array.isArray(starterExtensions) && starterExtensions.length > 0
      ? starterExtensions
      : initialExtensions;
    const extensionResult = await installStarterExtensions(selectedStarterExtensions, software, version, serverDir);

    // 4. Provision Name.com DNS Records
    const dnsResult = await provisionNamecomDns({
      subdomain: cleanSubdomain,
      port: gamePort,
      username: namecomUsername,
      token: namecomApiToken,
      domain: rootDomain
    });

    // 5. Create Systemd Service Unit
    const serviceName = `minecraft-${serverId}`;
    const serviceFilePath = `/etc/systemd/system/${serviceName}.service`;
    const serviceContent = `[Unit]
Description=Athergrid Minecraft Server - ${cleanName}
After=network.target

[Service]
Type=simple
User=Hiten
WorkingDirectory=${serverDir}
ExecStart=/usr/local/bin/java -Xms512M -Xmx2G -XX:+UseG1GC -jar server.jar nogui
Restart=always
RestartSec=10s
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
`;
    try {
      // Write systemd unit using sudo tee
      const tempServicePath = `/tmp/${serviceName}.service`;
      fs.writeFileSync(tempServicePath, serviceContent, 'utf8');
      await new Promise((resolve) => {
        execFile('sudo', ['cp', tempServicePath, serviceFilePath], () => {
          execFile('sudo', ['systemctl', 'daemon-reload'], () => {
            execFile('sudo', ['systemctl', 'enable', serviceName], () => resolve());
          });
        });
      });
    } catch (svcErr) {
      console.warn('[CreateServer] Systemd unit setup warning:', svcErr.message);
    }

    // 6. Register server in servers.json
    const newServer = {
      id: serverId,
      name: cleanName,
      dir: serverDir,
      domain: fqdn,
      subdomain: cleanSubdomain,
      port: gamePort,
      rconPort,
      rconPassword,
      software: software.charAt(0).toUpperCase() + software.slice(1),
      version,
      flavor: flavor || null,
      serviceName,
      isDefault: false,
      starterExtensions: extensionResult,
      created: new Date().toISOString()
    };

    servers.push(newServer);
    saveServersRegistry(servers);

    req.session.currentServerId = newServer.id;

    res.json({
      success: true,
      server: newServer,
      dns: dnsResult,
      extensions: extensionResult,
      message: `Server "${cleanName}" created successfully at ${fqdn}:${gamePort}`
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete a server instance
app.delete('/api/servers/:id', requireAuth, async (req, res) => {
  const { id } = req.params;
  const servers = getServersRegistry();
  const target = servers.find((s) => s.id === id);
  if (!target) {
    return res.status(404).json({ error: 'Server not found' });
  }
  const isOriginalServer = target.id === 'athergrid-main';
  const serversRoot = path.resolve(process.env.SERVERS_DIR || path.join(path.dirname(MC_DIR), 'servers'));
  const serverDir = path.resolve(target.dir || '');
  const serviceName = isOriginalServer ? 'minecraft' : `minecraft-${id}`;
  const expectedDir = isOriginalServer ? MC_DIR : path.join(serversRoot, id);
  const subdomain = String(target.subdomain || id).toLowerCase();
  if ((!isOriginalServer && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) ||
      serverDir !== expectedDir ||
      target.serviceName !== serviceName ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(subdomain) ||
      servers.some((s) => s.id !== id && s.subdomain === subdomain) ||
      (fs.existsSync(serverDir) && fs.lstatSync(serverDir).isSymbolicLink())) {
    return res.status(409).json({ error: 'Server paths or address could not be verified for deletion.' });
  }
  const run = (args) => new Promise((resolve, reject) =>
    execFile('sudo', args, { timeout: 30000 }, (error) => error ? reject(error) : resolve()));
  try {
    if (await isMinecraftRunning(serviceName)) await run(['systemctl', 'stop', serviceName]);
    const dns = await removeNamecomDns({ subdomain });
    if (!dns.success) return res.status(502).json({ error: `Server was not deleted because DNS cleanup failed: ${dns.errors.join(' ')}` });
    const unitFile = `/etc/systemd/system/${serviceName}.service`;
    if (fs.existsSync(unitFile)) {
      await run(['systemctl', 'disable', serviceName]);
      await run(['rm', '-f', unitFile]);
      await run(['systemctl', 'daemon-reload']);
    }
    const remaining = servers.filter((s) => s.id !== id);
    saveServersRegistry(remaining);
    if (getServersRegistry().some((s) => s.id === id)) throw new Error('Could not update the server registry.');
    try {
      if (fs.existsSync(serverDir)) fs.rmSync(serverDir, { recursive: true });
    } catch (error) {
      saveServersRegistry(servers);
      throw error;
    }
    if (req.session.currentServerId === id) req.session.currentServerId = remaining.find(s => s.isDefault)?.id || remaining[0]?.id || null;
    return res.json({ success: true, message: `Server "${target.name}" and its DNS records deleted.` });
  } catch (error) {
    return res.status(502).json({ error: `Server deletion did not complete: ${error.message}` });
  }
});

// -------------------------------------------------------------
// Interactive Console (Command Execution & Filtered Log Stream)
// -------------------------------------------------------------
app.post('/api/console/command', requireAuth, async (req, res) => {
  const srv = getServerContext(req);
  const { command } = req.body;
  if (!command || typeof command !== 'string') {
    return res.status(400).json({ error: 'Command is required' });
  }

  // Strip carriage returns and newlines to prevent command splitting or protocol injection
  const singleLineCommand = command.replace(/[\r\n]/g, ' ').trim();
  if (!singleLineCommand) {
    return res.status(400).json({ error: 'Command cannot be empty' });
  }

  const cleanCommand = singleLineCommand.startsWith('/') ? singleLineCommand.substring(1) : singleLineCommand;
  const result = await executeRcon(cleanCommand, srv);

  if (!result.success) {
    return res.status(502).json({ error: result.error || 'Server RCON offline' });
  }

  res.json({ success: true, output: result.response || '(Command executed)' });
});

// Filter helper to suppress internal RCON polling noise
function isNoiseLog(line) {
  if (!line) return true;
  if (line.includes('Thread RCON Client')) return true;
  if (line.includes('Rcon issued server command')) return true;
  if (line.includes('Thread RCON Listener')) return true;
  return false;
}

app.get('/api/console/stream', requireAuth, (req, res) => {
  if (!req.session || !req.session.authenticated) {
    return res.status(401).send('Unauthorized');
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  res.write('retry: 3000\n: connected\n\n');

  const logFile = getLogFile(getServerContext(req));

  // Send initial filtered lines
  if (fs.existsSync(logFile)) {
    try {
      // Bound initial history even if latest.log has grown to several gigabytes.
      const size = fs.statSync(logFile).size;
      const start = Math.max(0, size - 256 * 1024);
      const buffer = Buffer.alloc(size - start);
      const fd = fs.openSync(logFile, 'r');
      let count;
      try { count = fs.readSync(fd, buffer, 0, buffer.length, start); }
      finally { fs.closeSync(fd); }
      let content = buffer.subarray(0, count).toString('utf8');
      if (start) content = content.slice(content.indexOf('\n') + 1);
      const lines = content.trim().split('\n');
      const filtered = lines.filter((l) => !isNoiseLog(l));
      const tail = filtered.slice(-100);
      res.write(`data: ${JSON.stringify({ type: 'initial', lines: tail })}\n\n`);
    } catch (_) {
      res.write(`data: ${JSON.stringify({ type: 'notice', message: 'Unable to read server logs. Check log file permissions.' })}\n\n`);
    }
  } else {
    res.write(`data: ${JSON.stringify({ type: 'notice', message: 'Waiting for the server to create its log file.' })}\n\n`);
  }

  let currentSize = 0;
  let pendingLogChunk = '';
  if (fs.existsSync(logFile)) {
    try {
      currentSize = fs.statSync(logFile).size;
    } catch (_) {}
  }

  const interval = setInterval(() => {
    if (res.destroyed || res.writableEnded) return;
    if (!fs.existsSync(logFile)) return;
    try {
      const stat = fs.statSync(logFile);
      if (stat.size > currentSize) {
        const stream = fs.createReadStream(logFile, {
          start: currentSize,
          end: stat.size - 1,
          encoding: 'utf8',
        });
        currentSize = stat.size;
        stream.on('data', (chunk) => {
          if (res.destroyed || res.writableEnded) return;
          pendingLogChunk += chunk;
          const parts = pendingLogChunk.split(/\r?\n/);
          pendingLogChunk = parts.pop() || '';
          const lines = parts.filter((l) => Boolean(l) && !isNoiseLog(l));
          if (lines.length > 0) {
            res.write(`data: ${JSON.stringify({ type: 'update', lines })}\n\n`);
          }
        });
        stream.on('error', () => {
          if (!res.destroyed && !res.writableEnded) res.write(`data: ${JSON.stringify({ type: 'notice', message: 'Log read interrupted; retrying.' })}\n\n`);
        });
      } else if (stat.size < currentSize) {
        currentSize = 0;
        pendingLogChunk = '';
      }
    } catch (_) {}
  }, 1000);

  const heartbeat = setInterval(() => {
    if (!res.destroyed && !res.writableEnded) res.write(': heartbeat\n\n');
  }, 10000);
  res.on('close', () => {
    clearInterval(interval);
    clearInterval(heartbeat);
  });
});

// -------------------------------------------------------------
// Players & Permissions (With HitenMCXD & LuckPerms integration)
// -------------------------------------------------------------
// -------------------------------------------------------------
// Players & Permissions (Multi-Server + Real-Time Inventory)
// -------------------------------------------------------------
function parseMinecraftInventory(nbtString) {
  const items = [];
  const itemMatches = nbtString.match(/\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g) || [];
  for (const block of itemMatches) {
    const slotMatch = block.match(/Slot:\s*(-?\d+)b?/i);
    const idMatch = block.match(/id:\s*"([^"]+)"/i);
    const countMatch = block.match(/(?:count|Count):\s*(\d+)b?/i);
    if (slotMatch && idMatch) {
      const slot = parseInt(slotMatch[1], 10);
      const rawId = idMatch[1];
      const count = countMatch ? parseInt(countMatch[1], 10) : 1;
      const cleanName = rawId.replace('minecraft:', '').replace(/_/g, ' ');
      items.push({
        slot,
        id: rawId,
        name: cleanName.charAt(0).toUpperCase() + cleanName.slice(1),
        count
      });
    }
  }

  const armor = {
    helmet: items.find((i) => i.slot === 103) || null,
    chestplate: items.find((i) => i.slot === 102) || null,
    leggings: items.find((i) => i.slot === 101) || null,
    boots: items.find((i) => i.slot === 100) || null
  };
  const offhand = items.find((i) => i.slot === -106) || null;
  const hotbar = Array.from({ length: 9 }, (_, idx) => items.find((i) => i.slot === idx) || null);
  const main = Array.from({ length: 27 }, (_, idx) => items.find((i) => i.slot === idx + 9) || null);

  return { armor, offhand, hotbar, main, totalItems: items.length };
}

app.get('/api/players/inventory', requireAuth, async (req, res) => {
  const srv = getServerContext(req);
  const player = (req.query.player || '').trim();
  if (!player || !/^[a-zA-Z0-9_\.]{2,16}$/.test(player)) {
    return res.status(400).json({ error: 'Valid player username required' });
  }

  try {
    const [invRes, slotRes, healthRes, foodRes, xpRes] = await Promise.all([
      executeRcon(`data get entity ${player} Inventory`, srv),
      executeRcon(`data get entity ${player} SelectedItemSlot`, srv),
      executeRcon(`data get entity ${player} Health`, srv),
      executeRcon(`data get entity ${player} foodLevel`, srv),
      executeRcon(`data get entity ${player} XpLevel`, srv)
    ]);

    if (!invRes.success) {
      return res.status(502).json({ error: 'Failed to inspect player data via RCON: ' + invRes.error });
    }

    const invParsed = parseMinecraftInventory(invRes.response || '');
    const selectedSlot = parseInt((slotRes.response || '').match(/(\d+)/)?.[1] || '0', 10);
    const health = parseFloat((healthRes.response || '').match(/([\d\.]+)/)?.[1] || '20');
    const food = parseInt((foodRes.response || '').match(/(\d+)/)?.[1] || '20', 10);
    const xp = parseInt((xpRes.response || '').match(/(\d+)/)?.[1] || '0', 10);

    res.json({
      player,
      health: Math.min(20, Math.max(0, health)),
      food: Math.min(20, Math.max(0, food)),
      xp,
      selectedSlot,
      ...invParsed
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/players', requireAuth, async (req, res) => {
  const srv = getServerContext(req);
  let ops = [];
  let whitelist = [];
  let bannedPlayers = [];
  let whitelistEnabled = false;

  const opsFile = path.join(srv.dir, 'ops.json');
  const whitelistFile = path.join(srv.dir, 'whitelist.json');
  const bannedFile = path.join(srv.dir, 'banned-players.json');
  const propsFile = getPropsFile(srv);

  if (fs.existsSync(opsFile)) {
    try {
      ops = JSON.parse(fs.readFileSync(opsFile, 'utf8'));
    } catch (_) {}
  }
  if (fs.existsSync(whitelistFile)) {
    try {
      whitelist = JSON.parse(fs.readFileSync(whitelistFile, 'utf8'));
    } catch (_) {}
  }
  if (fs.existsSync(bannedFile)) {
    try {
      bannedPlayers = JSON.parse(fs.readFileSync(bannedFile, 'utf8'));
    } catch (_) {}
  }

  // Check server.properties for whitelist state
  if (fs.existsSync(propsFile)) {
    try {
      const raw = fs.readFileSync(propsFile, 'utf8');
      const match = raw.match(/^\s*white-list\s*=\s*(true|false)/m);
      if (match) {
        whitelistEnabled = match[1].toLowerCase() === 'true';
      }
    } catch (_) {}
  }

  // Query online players via RCON on-demand
  const rconRes = await executeRcon('list', srv);
  let onlinePlayers = [];
  let onlineCount = 0;
  let maxPlayers = 20;

  if (rconRes.success && rconRes.response) {
    const match = rconRes.response.match(/There are (\d+) (?:out of maximum|of a max of) (\d+)/i);
    if (match) {
      onlineCount = parseInt(match[1], 10);
      maxPlayers = parseInt(match[2], 10);
    }
    if (rconRes.response.includes(':')) {
      const listPart = rconRes.response.split(':')[1];
      if (listPart) {
        onlinePlayers = listPart
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);
      }
    }
  }

  res.json({
    online: onlinePlayers,
    onlineCount,
    maxPlayers,
    whitelistEnabled,
    ops: ops.map((o) => ({ name: o.name, level: o.level, bypassesLimit: o.bypassesPlayerLimit })),
    whitelist: whitelist.map((w) => w.name),
    banned: bannedPlayers.map((b) => ({ name: b.name, reason: b.reason, created: b.created })),
  });
});

app.post('/api/players/action', requireAuth, async (req, res) => {
  const srv = getServerContext(req);
  const { action, player, reason, gamemode } = req.body;
  if (!action) {
    return res.status(400).json({ error: 'Action is required.' });
  }

  // Global whitelist toggle and reload actions
  if (action === 'whitelist-on' || action === 'whitelist-off' || action === 'whitelist-reload') {
    let cmd = '';
    if (action === 'whitelist-on') cmd = 'whitelist on';
    else if (action === 'whitelist-off') cmd = 'whitelist off';
    else if (action === 'whitelist-reload') cmd = 'whitelist reload';

    const result = await executeRcon(cmd, srv);
    if (!result.success) {
      return res.status(502).json({ error: result.error });
    }

    if (action === 'whitelist-on' || action === 'whitelist-off') {
      try {
        const propsFile = getPropsFile(srv);
        if (fs.existsSync(propsFile)) {
          let props = fs.readFileSync(propsFile, 'utf8');
          const newVal = action === 'whitelist-on' ? 'white-list=true' : 'white-list=false';
          if (/^white-list=.*$/m.test(props)) {
            props = props.replace(/^white-list=.*$/m, newVal);
          } else {
            props += `\n${newVal}\n`;
          }
          fs.writeFileSync(propsFile, props, 'utf8');
        }
      } catch (err) {
        console.error('Failed to update server.properties for whitelist:', err);
      }
    }

    return res.json({ success: true, message: result.response });
  }

  if (!player) {
    return res.status(400).json({ error: 'Action and player are required.' });
  }

  if (!/^[a-zA-Z0-9_\.]{2,16}$/.test(player)) {
    return res.status(400).json({ error: 'Invalid username format.' });
  }

  // Sanitize reason to prevent newline or quote injection in RCON command
  const cleanReason = (reason || 'Action performed by administrator')
    .toString()
    .replace(/[\r\n]/g, ' ')
    .replace(/["\\]/g, '')
    .trim()
    .slice(0, 100);

  let cmd = '';
  switch (action) {
    case 'kick':
      cmd = `kick ${player} ${cleanReason}`;
      break;
    case 'ban':
      cmd = `ban ${player} ${cleanReason}`;
      break;
    case 'pardon':
      cmd = `pardon ${player}`;
      break;
    case 'op':
      cmd = `op ${player}`;
      break;
    case 'deop':
      cmd = `deop ${player}`;
      break;
    case 'whitelist-add':
      cmd = `whitelist add ${player}`;
      break;
    case 'whitelist-remove':
      cmd = `whitelist remove ${player}`;
      break;
    case 'gamemode': {
      const allowedModes = ['survival', 'creative', 'adventure', 'spectator'];
      const targetMode = (gamemode || 'survival').toLowerCase();
      if (!allowedModes.includes(targetMode)) {
        return res.status(400).json({ error: 'Invalid gamemode.' });
      }
      cmd = `gamemode ${targetMode} ${player}`;
      break;
    }
    default:
      return res.status(400).json({ error: 'Unknown player action.' });
  }

  const result = await executeRcon(cmd, srv);
  if (!result.success) {
    return res.status(502).json({ error: result.error });
  }
  res.json({ success: true, message: result.response });
});

// -------------------------------------------------------------
// Limited & Sandboxed File Manager
// -------------------------------------------------------------
// Limited & Sandboxed File Manager
// -------------------------------------------------------------
const BLOCKED_FILE_EXTS = ['.sh', '.bash', '.py', '.elf', '.so', '.bin'];
const BLOCKED_FILE_NAMES = ['.env', 'id_rsa', 'id_ed25519', 'authorized_keys'];

function isBlockedPath(filePath) {
  const base = path.basename(filePath).toLowerCase();
  const ext = path.extname(base).toLowerCase();
  if (BLOCKED_FILE_EXTS.includes(ext)) return true;
  if (BLOCKED_FILE_NAMES.includes(base)) return true;
  return false;
}

function resolveSafePath(userRelPath = '', baseDir = MC_DIR) {
  if (typeof userRelPath !== 'string') {
    throw new Error('Invalid path format');
  }

  // Strip null bytes
  const cleanRel = userRelPath.replace(/\0/g, '');

  // Resolve target against baseDir
  const target = path.resolve(baseDir, cleanRel);

  // 1. Boundary check: target must be baseDir or within baseDir
  const rel = path.relative(baseDir, target);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('Access denied: Path traversal outside server directory');
  }

  // 2. Extra directory prefix boundary check
  const baseDirNorm = path.normalize(baseDir);
  const targetNorm = path.normalize(target);
  if (targetNorm !== baseDirNorm && !targetNorm.startsWith(baseDirNorm + path.sep)) {
    throw new Error('Access denied: Path traversal outside server directory');
  }

  // 3. Symlink escape check: resolve the target or its nearest existing parent.
  // This also protects create/upload operations when the final path does not exist yet.
  const realBaseDir = fs.realpathSync(baseDir);
  let existingPath = target;
  while (!fs.existsSync(existingPath) && existingPath !== baseDir) {
    existingPath = path.dirname(existingPath);
  }
  const realExistingPath = fs.realpathSync(existingPath);
  const realRel = path.relative(realBaseDir, realExistingPath);
  if (realRel.startsWith('..') || path.isAbsolute(realRel)) {
    throw new Error('Access denied: Symbolic link points outside allowed server directory');
  }

  if (fs.existsSync(target)) {
    const realTarget = fs.realpathSync(target);
    const targetRel = path.relative(realBaseDir, realTarget);
    if (targetRel.startsWith('..') || path.isAbsolute(targetRel)) {
      throw new Error('Access denied: Symbolic link points outside allowed server directory');
    }
  }

  return target;
}

app.get('/api/files/list', requireAuth, (req, res) => {
  try {
    const srv = getServerContext(req);
    const baseDir = getServerDir(srv);
    const targetDir = resolveSafePath(req.query.path || '', baseDir);
    if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
      return res.status(404).json({ error: 'Directory not found' });
    }

    const items = fs.readdirSync(targetDir, { withFileTypes: true });
    const currentRel = path.relative(baseDir, targetDir).replace(/\\/g, '/');

    const result = items.map((item) => {
      const full = path.join(targetDir, item.name);
      try {
        const stats = fs.statSync(full);
        return {
          name: item.name,
          isDirectory: item.isDirectory(),
          sizeBytes: item.isDirectory() ? 0 : stats.size,
          mtime: stats.mtime,
          ext: path.extname(item.name).toLowerCase(),
        };
      } catch (_) {
        return null;
      }
    }).filter(Boolean);

    result.sort((a, b) => {
      if (a.isDirectory && !b.isDirectory) return -1;
      if (!a.isDirectory && b.isDirectory) return 1;
      return a.name.localeCompare(b.name);
    });

    res.json({
      currentPath: currentRel,
      items: result,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/files/read', requireAuth, (req, res) => {
  try {
    const srv = getServerContext(req);
    const baseDir = getServerDir(srv);
    const targetFile = resolveSafePath(req.query.path || '', baseDir);
    if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
      return res.status(404).json({ error: 'File not found' });
    }

    const stat = fs.statSync(targetFile);
    if (stat.size > 5 * 1024 * 1024) {
      return res.status(400).json({ error: 'File exceeds 5MB limit for in-browser editing.' });
    }

    const content = fs.readFileSync(targetFile, 'utf8');
    res.json({
      path: req.query.path,
      content,
      size: stat.size,
      mtime: stat.mtime,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/files/save', requireAuth, (req, res) => {
  try {
    const srv = getServerContext(req);
    const baseDir = getServerDir(srv);
    const { path: relPath, content } = req.body;
    if (!relPath || content === undefined || typeof content !== 'string') {
      return res.status(400).json({ error: 'Path and content required' });
    }
    const targetFile = resolveSafePath(relPath, baseDir);

    if (isBlockedPath(targetFile)) {
      return res.status(403).json({ error: 'Modifying executable scripts or sensitive system files is prohibited.' });
    }

    fs.writeFileSync(targetFile, content, 'utf8');
    res.json({ success: true, message: `Saved ${path.basename(targetFile)}` });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/files/delete', requireAuth, (req, res) => {
  try {
    const srv = getServerContext(req);
    const baseDir = getServerDir(srv);
    const { path: relPath } = req.body;
    if (!relPath) return res.status(400).json({ error: 'Path required' });

    const target = resolveSafePath(relPath, baseDir);
    if (target === baseDir || path.basename(target) === 'server.jar') {
      return res.status(400).json({ error: 'Cannot delete server root or critical server core.' });
    }

    if (!fs.existsSync(target)) {
      return res.status(404).json({ error: 'Target not found' });
    }

    const stat = fs.statSync(target);
    if (stat.isDirectory()) {
      fs.rmSync(target, { recursive: true, force: true });
    } else {
      fs.unlinkSync(target);
    }
    res.json({ success: true, message: `Deleted ${path.basename(target)}` });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/files/create', requireAuth, (req, res) => {
  try {
    const srv = getServerContext(req);
    const baseDir = getServerDir(srv);
    const { path: dirRel, name, type } = req.body;
    if (!name || typeof name !== 'string' || !['file', 'directory'].includes(type)) {
      return res.status(400).json({ error: 'Valid name and type (file/directory) required' });
    }

    if (name.includes('/') || name.includes('\\') || name.includes('..') || name.includes('\0')) {
      return res.status(400).json({ error: 'Invalid characters in file or directory name' });
    }

    if (isBlockedPath(name)) {
      return res.status(403).json({ error: 'Creating executable scripts or restricted files is prohibited.' });
    }

    const targetDir = resolveSafePath(dirRel || '', baseDir);
    const newTarget = resolveSafePath(path.join(dirRel || '', name), baseDir);

    if (fs.existsSync(newTarget)) {
      return res.status(400).json({ error: 'Target already exists.' });
    }

    if (type === 'directory') {
      fs.mkdirSync(newTarget, { recursive: true });
    } else {
      fs.writeFileSync(newTarget, '', 'utf8');
    }
    res.json({ success: true, message: `Created ${name}` });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Move file or folder (Single & Batch Move)
app.post('/api/files/move', requireAuth, (req, res) => {
  try {
    const srv = getServerContext(req);
    const baseDir = getServerDir(srv);
    const { sourcePath, destPath, items, targetDir } = req.body || {};

    if (items && Array.isArray(items) && targetDir !== undefined) {
      // Batch move
      const targetFolder = resolveSafePath(targetDir, baseDir);
      if (!fs.existsSync(targetFolder) || !fs.statSync(targetFolder).isDirectory()) {
        return res.status(400).json({ error: 'Target destination must be an existing directory' });
      }

      if (!items.length || items.length > 500 || items.some(item => typeof item !== 'string' || !item)) {
        return res.status(400).json({ error: 'Select between 1 and 500 valid paths.' });
      }
      const moves = [];
      const destinations = new Set();
      for (const itemRel of new Set(items)) {
        const src = resolveSafePath(itemRel, baseDir);
        if (src === baseDir || path.basename(src) === 'server.jar') {
          return res.status(400).json({ error: 'Cannot move server root or critical server core.' });
        }
        const itemName = path.basename(src);
        const dst = path.join(targetFolder, itemName);
        if (src === dst) continue;
        if (dst.startsWith(src + path.sep)) {
          return res.status(400).json({ error: `Cannot move directory "${itemName}" into its own child directory.` });
        }
        if (!fs.existsSync(src)) return res.status(404).json({ error: `Source does not exist: ${itemName}` });
        if (fs.existsSync(dst) || destinations.has(dst)) {
          return res.status(409).json({ error: `Destination already exists: ${itemName}` });
        }
        destinations.add(dst);
        moves.push({ src, dst });
      }
      if (moves.some(a => moves.some(b => a !== b && a.src.startsWith(b.src + path.sep)))) {
        return res.status(400).json({ error: 'Select a folder or its contents, not both.' });
      }
      let movedCount = 0;
      for (const { src, dst } of moves) {
        fs.renameSync(src, dst);
        movedCount++;
      }
      return res.json({ success: true, message: `Successfully moved ${movedCount} item(s).` });
    }

    if (!sourcePath || !destPath) {
      return res.status(400).json({ error: 'Source and destination paths are required.' });
    }

    const src = resolveSafePath(sourcePath, baseDir);
    const dst = resolveSafePath(destPath, baseDir);

    if (src === baseDir || path.basename(src) === 'server.jar') {
      return res.status(400).json({ error: 'Cannot move server root or critical server core.' });
    }

    if (!fs.existsSync(src)) {
      return res.status(404).json({ error: 'Source file or folder does not exist.' });
    }

    let finalDst = dst;
    if (fs.existsSync(dst) && fs.statSync(dst).isDirectory()) {
      finalDst = path.join(dst, path.basename(src));
    }

    if (finalDst.startsWith(src + path.sep)) {
      return res.status(400).json({ error: 'Cannot move folder into itself.' });
    }

    if (fs.existsSync(finalDst)) {
      return res.status(409).json({ error: 'Destination already exists. Choose another name or folder.' });
    }

    fs.renameSync(src, finalDst);
    res.json({ success: true, message: `Successfully moved to /${path.relative(baseDir, finalDst).replace(/\\/g, '/')}` });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/files/download', requireAuth, (req, res) => {
  try {
    const srv = getServerContext(req);
    const baseDir = getServerDir(srv);
    const targetFile = resolveSafePath(req.query.path || '', baseDir);
    if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
      return res.status(404).json({ error: 'File not found' });
    }
    res.download(targetFile);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/files/upload', requireAuth, (req, res) => {
  try {
    const srv = getServerContext(req);
    const baseDir = getServerDir(srv);
    const { path: dirRel, filename, contentBase64 } = req.body || {};
    if (!filename || typeof filename !== 'string' || !contentBase64 || typeof contentBase64 !== 'string') {
      return res.status(400).json({ error: 'Filename and content required' });
    }
    const cleanFilename = path.basename(filename);
    if (!cleanFilename || cleanFilename.includes('..') || cleanFilename.includes('/') || cleanFilename.includes('\\')) {
      return res.status(400).json({ error: 'Invalid filename' });
    }
    const targetDir = resolveSafePath(dirRel || '', baseDir);
    if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
      return res.status(404).json({ error: 'Target directory not found' });
    }
    const targetFile = resolveSafePath(path.join(dirRel || '', cleanFilename), baseDir);
    if (isBlockedPath(targetFile)) {
      return res.status(403).json({ error: 'Uploading to protected system files is prohibited.' });
    }
    const buffer = Buffer.from(contentBase64, 'base64');
    fs.writeFileSync(targetFile, buffer);
    res.json({ success: true, message: `Uploaded ${cleanFilename}`, filename: cleanFilename, sizeBytes: buffer.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// Backups Management
// -------------------------------------------------------------
app.get('/api/backups', requireAuth, (req, res) => {
  const backupDir = getBackupDir(getServerContext(req));
  if (!fs.existsSync(backupDir)) {
    return res.json({ backups: [] });
  }

  fs.readdir(backupDir, (err, files) => {
    if (err) return res.status(500).json({ error: 'Failed to read backups directory' });

    const backups = files
      .filter((f) => f.endsWith('.tar.gz'))
      .map((name) => {
        const filePath = path.join(backupDir, name);
        try {
          const stats = fs.statSync(filePath);
          return {
            name,
            sizeMb: (stats.size / (1024 * 1024)).toFixed(2),
            createdAt: stats.mtime,
          };
        } catch (_) {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    res.json({ backups });
  });
});

app.post('/api/backups/create', requireAuth, async (req, res) => {
  const srv = getServerContext(req);
  if (!acquireLock('backup', req.session.username)) {
    return res.status(409).json({ error: 'Another backup, restore, dimension reset, or software switch operation is already running.' });
  }

  const running = await isMinecraftRunning(srv.serviceName || 'minecraft');
  if (running) {
    try {
      await executeRcon('save-all', srv);
      await executeRcon('save-off', srv);
    } catch (_) {}
  }

  execFile('bash', [BACKUP_SCRIPT, getServerDir(srv)], async (err, stdout, stderr) => {
    if (running) {
      try {
        await executeRcon('save-on', srv);
      } catch (_) {}
    }
    releaseLock('backup');

    if (err) {
      return res.status(500).json({ error: (stderr || err.message).trim() });
    }
    sendPushNotification('World Backup Completed', 'Automated world snapshot created and verified.');
    return res.json({ success: true, output: stdout });
  });
});

app.post('/api/backups/restore', requireAuth, async (req, res) => {
  const srv = getServerContext(req);
  const serverDir = getServerDir(srv);
  const backupDir = getBackupDir(srv);
  const { name } = req.body || {};
  if (!name || typeof name !== 'string' || !name.endsWith('.tar.gz') || name.includes('/') || name.includes('\\') || name.includes('..')) {
    return res.status(400).json({ error: 'Invalid backup file name' });
  }
  const backupFile = path.join(backupDir, name);
  if (!fs.existsSync(backupFile)) {
    return res.status(404).json({ error: 'Backup archive not found' });
  }

  const running = await isMinecraftRunning(srv.serviceName || 'minecraft');
  if (running) {
    return res.status(409).json({
      error: 'Cannot restore world backup while the Minecraft server is running. Please stop the server first to prevent chunk corruption.'
    });
  }

  if (!acquireLock('restore', req.session.username)) {
    return res.status(409).json({ error: 'Another destructive operation is currently in progress.' });
  }

  // Safety snapshot of existing world before restoration
  const worldDir = path.join(serverDir, 'world');
  if (fs.existsSync(worldDir)) {
    const preRestoreDir = path.join(serverDir, `world_prerestore_${Date.now()}`);
    try {
      fs.renameSync(worldDir, preRestoreDir);
    } catch (e) {
      releaseLock('restore');
      return res.status(500).json({ error: 'Failed to preserve active world: ' + e.message });
    }
  }

  execFile('tar', ['-xzf', backupFile, '-C', serverDir], (err, stdout, stderr) => {
    releaseLock('restore');
    if (err) {
      return res.status(500).json({ error: 'Extraction failed: ' + (stderr || err.message).trim() });
    }
    sendPushNotification('World Backup Restored', `Snapshot ${name} restored. Restart server to boot.`);
    res.json({ success: true, message: `Backup "${name}" restored successfully. Previous world archived. Start the server to activate.` });
  });
});

app.get('/api/backups/download/:name', requireAuth, (req, res) => {
  const backupDir = getBackupDir(getServerContext(req));
  const name = req.params.name;
  if (!name || typeof name !== 'string' || !name.endsWith('.tar.gz') || name.includes('/') || name.includes('\\') || name.includes('..')) {
    return res.status(400).json({ error: 'Invalid backup file name' });
  }
  const backupFile = path.join(backupDir, name);
  if (!fs.existsSync(backupFile)) {
    return res.status(404).json({ error: 'Backup archive not found' });
  }
  res.download(backupFile);
});

app.delete('/api/backups/:name', requireAuth, (req, res) => {
  const backupDir = getBackupDir(getServerContext(req));
  const name = req.params.name;
  if (!name || typeof name !== 'string' || !name.endsWith('.tar.gz') || name.includes('/') || name.includes('\\') || name.includes('..')) {
    return res.status(400).json({ error: 'Invalid backup file name' });
  }
  const backupFile = path.join(backupDir, name);
  if (fs.existsSync(backupFile)) {
    fs.unlinkSync(backupFile);
  }
  res.json({ success: true, message: `Backup "${name}" removed.` });
});

// -------------------------------------------------------------
// Complete Server Properties Editor (All Essential Properties)
// -------------------------------------------------------------
app.get('/api/config', requireAuth, (req, res) => {
  const propsFile = getPropsFile(getServerContext(req));
  if (!fs.existsSync(propsFile)) {
    return res.status(404).json({ error: 'server.properties not found' });
  }

  const content = fs.readFileSync(propsFile, 'utf8');
  const properties = {};
  content.split('\n').forEach((line) => {
    line = line.trim();
    if (!line || line.startsWith('#')) return;
    const idx = line.indexOf('=');
    if (idx !== -1) {
      const key = line.substring(0, idx).trim();
      const val = line.substring(idx + 1).trim();
      properties[key] = val;
    }
  });

  res.json({
    // General
    motd: properties['motd'] || '',
    maxPlayers: parseInt(properties['max-players'] || '10', 10),
    serverPort: parseInt(properties['server-port'] || '25566', 10),
    // Gameplay
    difficulty: properties['difficulty'] || 'normal',
    gamemode: properties['gamemode'] || 'survival',
    hardcore: properties['hardcore'] === 'true',
    pvp: properties['pvp'] === 'true',
    allowFlight: properties['allow-flight'] === 'true',
    forceGamemode: properties['force-gamemode'] === 'true',
    pauseWhenEmpty: parseInt(properties['pause-when-empty-seconds'] || '-1', 10),
    // Security & Access
    onlineMode: properties['online-mode'] === 'true',
    whiteList: properties['white-list'] === 'true',
    enforceWhitelist: properties['enforce-whitelist'] === 'true',
    spawnProtection: parseInt(properties['spawn-protection'] || '0', 10),
    playerIdleTimeout: parseInt(properties['player-idle-timeout'] || '0', 10),
    opPermissionLevel: parseInt(properties['op-permission-level'] || '4', 10),
    // World & Chunks
    levelSeed: properties['level-seed'] || '',
    generateStructures: properties['generate-structures'] !== 'false',
    levelType: properties['level-type'] || 'minecraft:normal',
    // Performance & Limits
    viewDistance: parseInt(properties['view-distance'] || '16', 10),
    simulationDistance: parseInt(properties['simulation-distance'] || '16', 10),
    entityBroadcastRangePercentage: parseInt(properties['entity-broadcast-range-percentage'] || '100', 10),
    networkCompressionThreshold: parseInt(properties['network-compression-threshold'] || '256', 10),
    maxTickTime: parseInt(properties['max-tick-time'] || '60000', 10),
    syncChunkWrites: properties['sync-chunk-writes'] !== 'false',
  });
});

function validateConfigUpdates(updates) {
  if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
    return 'Configuration payload must be an object.';
  }

  const enumFields = {
    difficulty: ['peaceful', 'easy', 'normal', 'hard'],
    gamemode: ['survival', 'creative', 'adventure', 'spectator'],
  };
  for (const [field, allowed] of Object.entries(enumFields)) {
    if (updates[field] !== undefined && !allowed.includes(String(updates[field]).toLowerCase())) {
      return `${field} must be one of: ${allowed.join(', ')}.`;
    }
  }

  const booleanFields = [
    'hardcore', 'pvp', 'allowFlight', 'forceGamemode', 'onlineMode',
    'whiteList', 'enforceWhitelist', 'generateStructures', 'syncChunkWrites'
  ];
  for (const field of booleanFields) {
    if (updates[field] !== undefined) {
      const value = updates[field];
      if (typeof value !== 'boolean' && !['true', 'false'].includes(String(value).toLowerCase())) {
        return `${field} must be true or false.`;
      }
    }
  }

  const numericFields = {
    maxPlayers: [1, 1000],
    pauseWhenEmpty: [-1, 86400],
    playerIdleTimeout: [0, 100000],
    opPermissionLevel: [1, 4],
    spawnProtection: [0, 128],
    viewDistance: [2, 32],
    simulationDistance: [2, 32],
    entityBroadcastRangePercentage: [10, 1000],
    networkCompressionThreshold: [-1, 65535],
    maxTickTime: [-1, 86400000],
  };
  for (const [field, [min, max]] of Object.entries(numericFields)) {
    if (updates[field] === undefined) continue;
    const value = Number(updates[field]);
    if (!Number.isInteger(value) || value < min || value > max) {
      return `${field} must be an integer between ${min} and ${max}.`;
    }
  }

  for (const field of ['motd', 'levelSeed']) {
    if (updates[field] !== undefined && (typeof updates[field] !== 'string' || /[\r\n]/.test(updates[field]) || updates[field].length > 256)) {
      return `${field} must be a single line of at most 256 characters.`;
    }
  }
  return null;
}

app.post('/api/config', requireAuth, (req, res) => {
  const propsFile = getPropsFile(getServerContext(req));
  if (!fs.existsSync(propsFile)) {
    return res.status(404).json({ error: 'server.properties not found' });
  }

  const updates = req.body;
  const validationError = validateConfigUpdates(updates);
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }
  let content = fs.readFileSync(propsFile, 'utf8');

  const mapping = {
    motd: updates.motd,
    'max-players': updates.maxPlayers !== undefined ? String(updates.maxPlayers) : undefined,
    difficulty: updates.difficulty,
    gamemode: updates.gamemode,
    hardcore: updates.hardcore !== undefined ? String(updates.hardcore) : undefined,
    pvp: updates.pvp !== undefined ? String(updates.pvp) : undefined,
    'allow-flight': updates.allowFlight !== undefined ? String(updates.allowFlight) : undefined,
    'force-gamemode': updates.forceGamemode !== undefined ? String(updates.forceGamemode) : undefined,
    'pause-when-empty-seconds': updates.pauseWhenEmpty !== undefined ? String(updates.pauseWhenEmpty) : undefined,
    'online-mode': updates.onlineMode !== undefined ? String(updates.onlineMode) : undefined,
    'white-list': updates.whiteList !== undefined ? String(updates.whiteList) : undefined,
    'enforce-whitelist': updates.enforceWhitelist !== undefined ? String(updates.enforceWhitelist) : undefined,
    'spawn-protection': updates.spawnProtection !== undefined ? String(updates.spawnProtection) : undefined,
    'player-idle-timeout': updates.playerIdleTimeout !== undefined ? String(updates.playerIdleTimeout) : undefined,
    'op-permission-level': updates.opPermissionLevel !== undefined ? String(updates.opPermissionLevel) : undefined,
    'level-seed': updates.levelSeed !== undefined ? updates.levelSeed : undefined,
    'generate-structures': updates.generateStructures !== undefined ? String(updates.generateStructures) : undefined,
    'view-distance': updates.viewDistance !== undefined ? String(updates.viewDistance) : undefined,
    'simulation-distance': updates.simulationDistance !== undefined ? String(updates.simulationDistance) : undefined,
    'entity-broadcast-range-percentage': updates.entityBroadcastRangePercentage !== undefined ? String(updates.entityBroadcastRangePercentage) : undefined,
    'network-compression-threshold': updates.networkCompressionThreshold !== undefined ? String(updates.networkCompressionThreshold) : undefined,
    'max-tick-time': updates.maxTickTime !== undefined ? String(updates.maxTickTime) : undefined,
    'sync-chunk-writes': updates.syncChunkWrites !== undefined ? String(updates.syncChunkWrites) : undefined,
  };

  Object.entries(mapping).forEach(([key, val]) => {
    if (val !== undefined) {
      // Strip newlines to prevent property injection
      const cleanVal = String(val).replace(/[\r\n]/g, '');
      const regex = new RegExp(`^${key}=.*$`, 'm');
      if (regex.test(content)) {
        // Use replacer function to avoid $ character expansion in JS regex replace
        content = content.replace(regex, () => `${key}=${cleanVal}`);
      } else {
        content += `\n${key}=${cleanVal}`;
      }
    }
  });

  try {
    fs.writeFileSync(propsFile, content, 'utf8');
    res.json({ success: true, message: 'All properties saved! Changes apply on next server restart.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to write properties: ' + err.message });
  }
});

// -------------------------------------------------------------
// Ports Management
// -------------------------------------------------------------
const PORTS_FILE = path.join(__dirname, 'ports.json');
function getPortsFile(srv = null) {
  if (!srv?.dir) return PORTS_FILE;
  const scopedFile = path.join(getServerDir(srv), '.athergrid_ports.json');
  if (fs.existsSync(scopedFile)) return scopedFile;
  if (srv.id === 'athergrid-main' && fs.existsSync(PORTS_FILE)) return PORTS_FILE;
  return scopedFile;
}

function getCustomPorts(srv = null) {
  const portsFile = getPortsFile(srv);
  try {
    if (fs.existsSync(portsFile)) {
      const ports = JSON.parse(fs.readFileSync(portsFile, 'utf8'));
      return Array.isArray(ports) ? ports : [];
    }
  } catch (_) {}
  return [];
}
function saveCustomPorts(ports, srv = null) {
  const portsFile = srv?.dir ? path.join(getServerDir(srv), '.athergrid_ports.json') : PORTS_FILE;
  fs.mkdirSync(path.dirname(portsFile), { recursive: true });
  fs.writeFileSync(portsFile, JSON.stringify(ports, null, 2), 'utf8');
}

function portIsListening(output, port, protocol) {
  const required = protocol === 'TCP/UDP' ? ['tcp', 'udp'] : [String(protocol).toLowerCase()];
  return required.every(transport => output.split('\n').some(line => {
    const fields = line.trim().split(/\s+/);
    return fields[0] === transport && fields[4]?.endsWith(`:${port}`);
  }));

}
app.get('/api/ports', requireAuth, (req, res) => {
  const srv = getServerContext(req);
  const custom = getCustomPorts(srv);
  const voiceChat = getVoiceChatStatus(srv);
  const defaultPorts = [
    { port: srv.port || 25566, protocol: 'TCP', name: 'Primary Game Port', service: `${srv.software || 'Paper'} Server`, isDefault: true }
    // Note: Internal RCON management port is hidden from public ports tab as requested
  ];
  if (voiceChat.enabled) {
    defaultPorts.push({ port: voiceChat.port, protocol: 'UDP', name: 'Simple Voice Chat', service: 'Voice Proximity Audio', isDefault: true });
  }

  execFile('ss', ['-tulpn'], (err, stdout) => {
    const output = stdout || '';
    const rconToHide = [25575, srv.rconPort].filter(Boolean);
    const all = [...defaultPorts, ...custom]
      .filter((item) => !rconToHide.includes(item.port))
      .map(item => {
        const isListening = !err && portIsListening(output, item.port, item.protocol);
        return { ...item, status: err ? 'Unknown' : isListening ? 'Listening' : 'Allocated',
          note: err ? 'Could not check listeners.' : isListening ? '' : 'Reserved only. No service is listening on this port.' };
      });
    res.json({ ports: all, host: srv.domain || 'play.athergrid.dev', voiceChat });
  });
});

app.post('/api/ports', requireAuth, (req, res) => {
  const srv = getServerContext(req);
  const { port, name, protocol, service } = req.body || {};
  const portNum = parseInt(port, 10);
  if (isNaN(portNum) || portNum < 1024 || portNum > 65535) {
    return res.status(400).json({ error: 'Port must be between 1024 and 65535' });
  }
  const reserved = [22, 80, 443, 3000, 3050, 4000, 4173, 4174, 5055];
  if (reserved.includes(portNum)) {
    return res.status(400).json({ error: 'Port is reserved by core infrastructure' });
  }
  const custom = getCustomPorts(srv);
  const reservedPorts = [srv.port, 24454, srv.rconPort, 25575].filter(Boolean);
  if (custom.some(p => p.port === portNum) || reservedPorts.includes(portNum)) {
    return res.status(400).json({ error: 'Port already allocated' });
  }
  const newEntry = {
    port: portNum,
    name: (name || 'Custom Service').slice(0, 32),
    protocol: ['TCP', 'UDP', 'TCP/UDP'].includes(protocol) ? protocol : 'TCP',
    service: (service || '').slice(0, 64),
    allocatedAt: new Date().toISOString()
  };
  custom.push(newEntry);
  saveCustomPorts(custom, srv);
  res.json({ success: true, entry: newEntry });
});

app.delete('/api/ports/:port', requireAuth, (req, res) => {
  const srv = getServerContext(req);
  const portNum = parseInt(req.params.port, 10);
  const reservedPorts = [srv.port, 24454, srv.rconPort, 25575].filter(Boolean);
  if (reservedPorts.includes(portNum)) {
    return res.status(400).json({ error: 'Cannot delete primary system ports' });
  }
  let custom = getCustomPorts(srv);
  custom = custom.filter(p => p.port !== portNum);
  saveCustomPorts(custom, srv);
  res.json({ success: true });
});

// -------------------------------------------------------------
// Worlds Management
// -------------------------------------------------------------
function getDirSizeMb(dir) {
  if (!fs.existsSync(dir)) return 0;
  try {
    const duOut = execFileSync('du', ['-sm', dir], { timeout: 3000 }).toString();
    return parseFloat(duOut.split(/\s+/)[0]) || 0;
  } catch (_) {
    return 0;
  }
}

app.get('/api/worlds', requireAuth, (req, res) => {
  try {
    const srv = getServerContext(req);
    const serverDir = getServerDir(srv);
    const propsFile = getPropsFile(srv);
    let activeWorld = 'world';
    if (fs.existsSync(propsFile)) {
      const m = fs.readFileSync(propsFile, 'utf8').match(/^level-name=(.*)$/m);
      if (m && m[1]) activeWorld = m[1].trim();
    }
    const entries = fs.readdirSync(serverDir, { withFileTypes: true });
    const worlds = [];
    for (const ent of entries) {
      if (ent.isDirectory()) {
        const fullDir = path.join(serverDir, ent.name);
        const hasLevelDat = fs.existsSync(path.join(fullDir, 'level.dat'));
        const hasSessionLock = fs.existsSync(path.join(fullDir, 'session.lock'));
        const hasRegion = fs.existsSync(path.join(fullDir, 'region')) || fs.existsSync(path.join(fullDir, 'dimensions'));
        if (hasLevelDat || (ent.name.startsWith('world') && (hasSessionLock || hasRegion))) {
          // Modern Paper dimension paths: world/dimensions/minecraft/the_nether and the_end
          // Legacy Spigot/Bukkit paths: world_nether/DIM-1 and world_the_end/DIM1
          const netherModern = path.join(fullDir, 'dimensions', 'minecraft', 'the_nether');
          const netherLegacy = path.join(serverDir, `${ent.name}_nether`);
          const hasNether = fs.existsSync(netherModern) || fs.existsSync(netherLegacy);
          const netherPath = fs.existsSync(netherModern) ? netherModern : (fs.existsSync(netherLegacy) ? netherLegacy : null);
          const netherSizeMb = netherPath ? getDirSizeMb(netherPath) : 0;

          const endModern = path.join(fullDir, 'dimensions', 'minecraft', 'the_end');
          const endLegacy = path.join(serverDir, `${ent.name}_the_end`);
          const hasEnd = fs.existsSync(endModern) || fs.existsSync(endLegacy);
          const endPath = fs.existsSync(endModern) ? endModern : (fs.existsSync(endLegacy) ? endLegacy : null);
          const endSizeMb = endPath ? getDirSizeMb(endPath) : 0;

          const baseWorldSizeMb = getDirSizeMb(fullDir);
          const totalSizeMb = baseWorldSizeMb + (fs.existsSync(netherLegacy) ? netherSizeMb : 0) + (fs.existsSync(endLegacy) ? endSizeMb : 0);
          const overworldSizeMb = Math.max(0, baseWorldSizeMb - (fs.existsSync(netherModern) ? netherSizeMb : 0) - (fs.existsSync(endModern) ? endSizeMb : 0));

          const dimensions = [
            { type: 'overworld', name: 'Overworld', exists: true, sizeMb: overworldSizeMb.toFixed(1) },
            { type: 'nether', name: 'Nether', exists: hasNether, sizeMb: netherSizeMb.toFixed(1) },
            { type: 'end', name: 'The End', exists: hasEnd, sizeMb: endSizeMb.toFixed(1) }
          ];

          worlds.push({
            name: ent.name,
            isActive: ent.name === activeWorld,
            dimensions,
            sizeMb: totalSizeMb.toFixed(1),
            sizeBytes: Math.round(totalSizeMb * 1024 * 1024),
            lastModified: fs.statSync(fullDir).mtime,
            mtime: fs.statSync(fullDir).mtime
          });
        }
      }
    }
    res.json({ worlds, activeWorld });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/worlds/set-active', requireAuth, (req, res) => {
  const srv = getServerContext(req);
  const serverDir = getServerDir(srv);
  const propsFile = getPropsFile(srv);
  const { worldName } = req.body || {};
  if (!worldName || typeof worldName !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(worldName)) {
    return res.status(400).json({ error: 'Invalid world name' });
  }
  const targetDir = path.join(serverDir, worldName);
  if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
    return res.status(404).json({ error: 'World directory does not exist' });
  }
  let content = fs.readFileSync(propsFile, 'utf8');
  if (/^level-name=.*$/m.test(content)) {
    content = content.replace(/^level-name=.*$/m, () => `level-name=${worldName}`);
  } else {
    content += `\nlevel-name=${worldName}`;
  }
  fs.writeFileSync(propsFile, content, 'utf8');
  res.json({ success: true, message: `Active world set to "${worldName}". Changes apply on restart.` });
});

app.post('/api/worlds/reset-dimension', requireAuth, async (req, res) => {
  const srv = getServerContext(req);
  const serverDir = getServerDir(srv);
  const { worldName, dimension } = req.body || {};
  if (!worldName || typeof worldName !== 'string' || !/^[a-zA-Z0-9_-]{2,32}$/.test(worldName) || !['nether', 'end'].includes(dimension)) {
    return res.status(400).json({ error: 'Invalid world or dimension parameter' });
  }

  const running = await isMinecraftRunning(srv.serviceName || 'minecraft');
  if (running) {
    return res.status(409).json({
      error: 'Cannot reset a dimension while the Minecraft server is running. Please stop the server first to ensure chunks are not overwritten.'
    });
  }

  if (!acquireLock('dimensionReset', req.session.username)) {
    return res.status(409).json({ error: 'Another operation is currently in progress.' });
  }

  try {
    const worldDir = path.resolve(serverDir, worldName);
    const mcDirNorm = path.normalize(serverDir);
    if (worldDir !== mcDirNorm && !worldDir.startsWith(mcDirNorm + path.sep)) {
      return res.status(403).json({ error: 'Access denied: World directory outside server root' });
    }
    if (!fs.existsSync(worldDir)) {
      return res.status(404).json({ error: 'World directory not found' });
    }
    let targetPaths = [];
    if (dimension === 'nether') {
      targetPaths = [
        path.join(worldDir, 'dimensions', 'minecraft', 'the_nether', 'region'),
        path.join(worldDir, 'dimensions', 'minecraft', 'the_nether', 'poi'),
        path.join(worldDir, 'dimensions', 'minecraft', 'the_nether', 'entities'),
        path.join(serverDir, `${worldName}_nether`, 'DIM-1', 'region'),
        path.join(serverDir, `${worldName}_nether`, 'DIM-1', 'poi'),
        path.join(serverDir, `${worldName}_nether`, 'DIM-1', 'entities')
      ];
    } else {
      targetPaths = [
        path.join(worldDir, 'dimensions', 'minecraft', 'the_end', 'region'),
        path.join(worldDir, 'dimensions', 'minecraft', 'the_end', 'poi'),
        path.join(worldDir, 'dimensions', 'minecraft', 'the_end', 'entities'),
        path.join(serverDir, `${worldName}_the_end`, 'DIM1', 'region'),
        path.join(serverDir, `${worldName}_the_end`, 'DIM1', 'poi'),
        path.join(serverDir, `${worldName}_the_end`, 'DIM1', 'entities')
      ];
    }
    let resetCount = 0;
    for (const p of targetPaths) {
      if (fs.existsSync(p)) {
        const bak = `${p}_bak_${Date.now()}`;
        try {
          fs.renameSync(p, bak);
          resetCount++;
        } catch (_) {}
      }
    }
    res.json({
      success: true,
      message: `${dimension === 'nether' ? 'Nether' : 'The End'} dimension data cleared (${resetCount} dirs archived). Will regenerate cleanly upon next entry.`
    });
  } finally {
    releaseLock('dimensionReset');
  }
});

app.post('/api/worlds/create', requireAuth, (req, res) => {
  const serverDir = getServerDir(getServerContext(req));
  const { name, worldName } = req.body || {};
  const targetName = (name || worldName || '').trim();
  if (!targetName || typeof targetName !== 'string' || !/^[a-zA-Z0-9_-]{2,32}$/.test(targetName)) {
    return res.status(400).json({ error: 'World name must be 2-32 alphanumeric characters, dashes or underscores' });
  }
  const targetDir = path.join(serverDir, targetName);
  if (fs.existsSync(targetDir)) {
    return res.status(400).json({ error: 'A directory with that name already exists' });
  }
  fs.mkdirSync(targetDir, { recursive: true });
  res.json({ success: true, message: `World folder "${targetName}" created. Set it active to generate world terrain.` });
});

// -------------------------------------------------------------
// Server Software & Version Management (Aternos-Style)
// -------------------------------------------------------------
app.get('/api/server/memory', requireAuth, async (req, res) => {
  const srv = getServerContext(req);
  const allocation = await getMemoryAllocation(srv);
  if (allocation.error || !allocation.unitText) {
    return res.status(500).json({ error: `Unable to read the ${allocation.serviceName} systemd unit.` });
  }
  const { unitText, unitPath, error, ...payload } = allocation;
  res.json({ success: true, ...payload, current: {
    minMb: allocation.currentMinMb,
    maxMb: allocation.currentMaxMb,
    minGb: Number((allocation.currentMinMb / 1024).toFixed(2)),
    maxGb: Number((allocation.currentMaxMb / 1024).toFixed(2)),
  }});
});

app.post('/api/server/memory', requireAuth, (req, res) => res.status(410).json({ error: 'Use the Hardware page to change resource limits.' }));

const SOFTWARE_STATE_FILE = path.join(__dirname, 'software.json');

function getSoftwareStateFile(srv = null) {
  if (!srv?.dir) return SOFTWARE_STATE_FILE;
  const scopedFile = path.join(getServerDir(srv), '.athergrid_software.json');
  if (fs.existsSync(scopedFile)) return scopedFile;
  // Keep the existing repository-level state as a migration fallback for the
  // original/default instance until that instance writes scoped state.
  if (srv.id === 'athergrid-main' && fs.existsSync(SOFTWARE_STATE_FILE)) return SOFTWARE_STATE_FILE;
  return scopedFile;
}

function normalizeSoftwareState(st) {
  if (!st || typeof st !== 'object') return null;
  st.software = typeof st.software === 'string' && st.software.trim() ? st.software : 'Paper';
  st.version = typeof st.version === 'string' && st.version.trim() ? st.version : '26.2';
  if (!st.type) {
    const s = (st.software || 'Paper').toLowerCase();
    if (s === 'paper' || s === 'purpur' || s === 'folia') {
      st.type = 'plugins';
    } else if (s === 'fabric') {
      st.type = 'mods';
      st.loader = 'fabric';
    } else if (s === 'neoforge') {
      st.type = 'mods';
      st.loader = 'neoforge';
    } else if (s === 'arclight') {
      st.type = 'hybrid';
      st.loader = st.flavor || 'neoforge';
    } else if (s === 'vanilla') {
      st.type = 'vanilla';
    } else {
      st.type = 'plugins';
    }
  }
  return st;
}

function getSoftwareState(srv = null) {
  const stateFile = getSoftwareStateFile(srv);
  try {
    if (fs.existsSync(stateFile)) {
      const st = normalizeSoftwareState(JSON.parse(fs.readFileSync(stateFile, 'utf8')));
      if (st) return st;
    }
  } catch (_) {}
  const software = srv?.software || 'Paper';
  const version = srv?.version || '26.2';
  return {
    software,
    version,
    build: srv?.build ?? (software.toLowerCase() === 'paper' && version === '26.2' ? 119 : null),
    type: 'plugins',
    loader: null,
    flavor: srv?.flavor || null
  };
}

function saveSoftwareState(st, srv = null) {
  try {
    const stateFile = srv?.dir ? path.join(getServerDir(srv), '.athergrid_software.json') : SOFTWARE_STATE_FILE;
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(stateFile, JSON.stringify(st, null, 2), 'utf8');
  } catch (_) {}
}

app.get('/api/software', requireAuth, (req, res) => {
  const srv = getServerContext(req);
  let currentSt = getSoftwareState(srv);
  const jarPath = path.join(getServerDir(srv), 'server.jar');
  let jarStats = null;
  if (fs.existsSync(jarPath)) {
    const s = fs.statSync(jarPath);
    jarStats = { sizeBytes: s.size, sizeMb: (s.size / (1024 * 1024)).toFixed(2), mtime: s.mtime };
  }

  function getJavaVersion(cb) {
    execFile('/usr/local/bin/java', ['-version'], { timeout: 5000 }, (err, stdout, stderr) => {
      const out = stderr || stdout || '';
      if (out) return cb(out);
      execFile('java', ['-version'], { timeout: 5000 }, (err2, stdout2, stderr2) => {
        cb(stderr2 || stdout2 || 'Java version unavailable');
      });
    });
  }

  getJavaVersion(async (javaOut) => {
    try {
    const runtime = await detectRuntimeMinecraftVersion(srv);
    if (runtime && runtime.version !== currentSt.version) {
      currentSt = { ...currentSt, version: runtime.version, build: runtime.build || currentSt.build };
      saveSoftwareState(currentSt, srv);
      const registry = getServersRegistry();
      const registryIndex = registry.findIndex((entry) => entry.id === srv.id);
      if (registryIndex !== -1) {
        registry[registryIndex].version = runtime.version;
        if (runtime.build) registry[registryIndex].build = runtime.build;
        saveServersRegistry(registry);
      }
    }

    let currentBuild = currentSt.build || 119;
    let latestBuild = currentBuild;
    const recentBuilds = [];

    if (currentSt.software.toLowerCase() === 'paper') {
      try {
        const apiRes = await fetch(`https://fill.papermc.io/v3/projects/paper/versions/${encodeURIComponent(currentSt.version)}/builds`, {
          headers: { 'User-Agent': 'AtherPanel/1.0 (https://panel.athergrid.dev)' },
          signal: AbortSignal.timeout(10000)
        });
        if (apiRes.ok) {
          const d = await apiRes.json();
          const builds = (Array.isArray(d) ? d : []).filter(b => b.channel === 'STABLE' && Number.isFinite(b.id)).sort((a,b) => a.id - b.id);
          if (builds.length) latestBuild = builds[builds.length - 1].id;
          recentBuilds.push(...builds.slice(-10).map(b => ({ build: b.id, time: b.time, summary: (b.commits || []).map(c => c.message).join('\n') })));
        }
      } catch (_) {}
    }

    const jv = (javaOut || '').split('\n')[0] || 'Java version unavailable';
    const memoryAllocation = await getMemoryAllocation(srv);
    const jvmArgs = memoryAllocation && !memoryAllocation.error && memoryAllocation.currentMinMb && memoryAllocation.currentMaxMb
      ? `-Xms${formatJvmMemory(memoryAllocation.currentMinMb)} -Xmx${formatJvmMemory(memoryAllocation.currentMaxMb)} -XX:+UseG1GC (Aikar Flags Optimized)`
      : '-XX:+UseG1GC (Aikar Flags Optimized)';

    res.json({
      success: true,
      software: currentSt.software,
      version: currentSt.version,
      type: currentSt.type || 'plugins',
      flavor: currentSt.flavor || null,
      loader: currentSt.loader || null,
      currentBuild,
      latestBuild,
      updateAvailable: latestBuild > currentBuild,
      current: {
        name: `${currentSt.software} ${currentSt.version}${currentSt.flavor ? ' (' + currentSt.flavor + ')' : ''}`,
        software: currentSt.software,
        version: currentSt.version,
        type: currentSt.type || 'plugins',
        flavor: currentSt.flavor || null,
        loader: currentSt.loader || null,
        build: currentBuild,
        javaVersion: jv,
        jvmFlags: jvmArgs
      },
      latest: {
        version: currentSt.version,
        build: latestBuild,
        changelog: recentBuilds
      },
      recentBuilds,
      jarStats,
      javaVersion: jv,
      jvmArgs
    });
    } catch (err) {
      console.error('Software status failed:', err.message);
      if (!res.headersSent) res.status(500).json({ error: 'Could not read server software status. Please retry.' });
    }
  });
});

// In-memory cache for upstream software versions (1 hour TTL)
const softwareVersionsCache = {};

app.get('/api/software/versions', requireAuth, async (req, res) => {
  const software = (req.query.software || 'paper').toLowerCase();
  const now = Date.now();
  if (softwareVersionsCache[software] && (now - softwareVersionsCache[software].time < 3600000)) {
    return res.json({ success: true, software, versions: softwareVersionsCache[software].versions, details: softwareVersionsCache[software].details });
  }

  try {
    let versions = [];
    let details = {};

    if (software === 'paper') {
      const resp = await fetch('https://fill.papermc.io/v3/projects/paper', {
        headers: { 'User-Agent': 'AtherPanel/2.0 (contact@athergrid.dev)' }
      });
      if (resp.ok) {
        const d = await resp.json();
        const vGroups = d.versions || {};
        for (const group of Object.keys(vGroups)) {
          for (const v of vGroups[group]) {
            if (!v.includes('-rc') && !v.includes('-pre') && !v.includes('beta')) {
              versions.push(v);
            }
          }
        }
      }
      if (!versions.includes('26.2')) versions.unshift('26.2');
    } else if (software === 'purpur') {
      const resp = await fetch('https://api.purpurmc.org/v2/purpur');
      if (resp.ok) {
        const d = await resp.json();
        versions = (d.versions || []).slice().reverse();
      }
    } else if (software === 'folia') {
      const resp = await fetch('https://fill.papermc.io/v3/projects/folia', {
        headers: { 'User-Agent': 'AtherPanel/2.0 (contact@athergrid.dev)' }
      });
      if (resp.ok) {
        const d = await resp.json();
        const vGroups = d.versions || {};
        for (const group of Object.keys(vGroups)) {
          for (const v of vGroups[group]) {
            if (!v.includes('-rc') && !v.includes('-pre')) {
              versions.push(v);
            }
          }
        }
      }
    } else if (software === 'fabric') {
      const resp = await fetch('https://meta.fabricmc.net/v2/versions/game');
      if (resp.ok) {
        const d = await resp.json();
        versions = d.filter(v => v.stable).map(v => v.version);
      }
    } else if (software === 'arclight') {
      const resp = await fetch('https://api.github.com/repos/IzzelAliz/Arclight/releases?per_page=100', {
        headers: { 'User-Agent': 'AtherPanel/2.0 (contact@athergrid.dev)' }
      });
      if (resp.ok) {
        const rels = await resp.json();
        const verMap = {};
        rels.forEach(rel => {
          (rel.assets || []).forEach(a => {
            const m = a.name.match(/^arclight-(fabric|forge|neoforge)-([0-9.]+)-/);
            if (m) {
              const mcVer = m[2];
              const flav = m[1];
              if (!verMap[mcVer]) verMap[mcVer] = [];
              if (!verMap[mcVer].includes(flav)) verMap[mcVer].push(flav);
            }
          });
        });
        versions = Object.keys(verMap).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
        details = verMap;
      }
    } else if (software === 'neoforge') {
      versions = ['1.21.4', '1.21.3', '1.21.1', '1.20.6', '1.20.4', '1.20.2'];
    } else if (software === 'vanilla') {
      const resp = await fetch('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
      if (resp.ok) {
        const d = await resp.json();
        versions = (d.versions || []).filter(v => v.type === 'release').map(v => v.id);
      }
    }

    if (versions.length === 0) {
      // Fallback
      versions = ['1.21.4', '1.21.3', '1.21.1', '1.20.4', '1.20.1', '1.19.4', '1.18.2', '1.16.5'];
    }

    softwareVersionsCache[software] = { versions, details, time: now };
    res.json({ success: true, software, versions, details });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch upstream versions: ' + err.message });
  }
});

app.get('/api/software/catalog', requireAuth, (req, res) => {
  const currentSt = getSoftwareState(getServerContext(req));
  const curSoftLower = (currentSt.software || 'paper').toLowerCase();

  const catalog = [
    {
      id: 'paper',
      name: 'Paper',
      tagline: 'High-performance Bukkit/Spigot fork with full plugin support & vanilla parity',
      type: 'plugins',
      badge: 'Recommended',
      defaultVersions: ['26.2', '1.21.4', '1.21.3', '1.21.1', '1.20.4', '1.20.1', '1.19.4'],
      current: curSoftLower === 'paper',
      installedVersion: curSoftLower === 'paper' ? currentSt.version : null
    },
    {
      id: 'purpur',
      name: 'Purpur',
      tagline: 'Drop-in Paper replacement with limitless gameplay customization & options',
      type: 'plugins',
      badge: 'Feature-Rich',
      defaultVersions: ['1.21.4', '1.21.3', '1.21.1', '1.20.4', '1.20.1', '1.19.4'],
      current: curSoftLower === 'purpur',
      installedVersion: curSoftLower === 'purpur' ? currentSt.version : null
    },
    {
      id: 'folia',
      name: 'Folia',
      tagline: 'Multi-threaded regionized server by PaperMC for massive player counts',
      type: 'plugins',
      badge: 'Multi-Threaded',
      defaultVersions: ['1.21.4', '1.20.4', '1.19.4'],
      current: curSoftLower === 'folia',
      installedVersion: curSoftLower === 'folia' ? currentSt.version : null
    },
    {
      id: 'fabric',
      name: 'Fabric',
      tagline: 'Lightweight, modern modular modding toolchain with high performance',
      type: 'mods',
      loader: 'fabric',
      badge: 'Mods Support',
      defaultVersions: ['1.21.4', '1.21.3', '1.21.1', '1.20.4', '1.20.1', '1.19.4', '1.18.2', '1.16.5'],
      current: curSoftLower === 'fabric',
      installedVersion: curSoftLower === 'fabric' ? currentSt.version : null
    },
    {
      id: 'neoforge',
      name: 'NeoForge',
      tagline: 'Modern, community-driven successor to Forge for advanced modding',
      type: 'mods',
      loader: 'neoforge',
      badge: 'Modern Mods',
      defaultVersions: ['1.21.4', '1.21.1', '1.20.6', '1.20.4'],
      current: curSoftLower === 'neoforge',
      installedVersion: curSoftLower === 'neoforge' ? currentSt.version : null
    },
    {
      id: 'arclight',
      name: 'Arclight (Hybrid)',
      tagline: 'Hybrid server engine running Bukkit plugins alongside Forge, Fabric, or NeoForge mods',
      type: 'hybrid',
      badge: 'Plugins & Mods',
      defaultVersions: ['1.21.1', '1.20.4', '1.20.1', '1.19.4', '1.18.2', '1.16.5'],
      current: curSoftLower === 'arclight',
      installedVersion: curSoftLower === 'arclight' ? `${currentSt.version}${currentSt.flavor ? ' (' + currentSt.flavor + ')' : ''}` : null
    },
    {
      id: 'vanilla',
      name: 'Vanilla',
      tagline: 'Official unmodified Minecraft server by Mojang Studios',
      type: 'vanilla',
      badge: 'Official',
      defaultVersions: ['1.21.4', '1.21.3', '1.21.1', '1.20.4', '1.20.1', '1.19.4'],
      current: curSoftLower === 'vanilla',
      installedVersion: curSoftLower === 'vanilla' ? currentSt.version : null
    }
  ];
  res.json({ current: currentSt, catalog });
});

app.post('/api/software/switch', requireAuth, async (req, res) => {
  const srv = getServerContext(req);
  const targetDir = getServerDir(srv);
  const { software, version, flavor, cleanInstall = true } = req.body || {};
  if (!software || !version) {
    return res.status(400).json({ error: 'Software family and version are required' });
  }

  const running = await isMinecraftRunning(srv.serviceName || 'minecraft');
  if (running) {
    return res.status(409).json({
      error: 'Cannot replace server software while the Minecraft server is running. Please stop the server first before switching cores.'
    });
  }

  if (!acquireLock('softwareSwitch', req.session.username)) {
    return res.status(409).json({ error: 'Another core switch, update, or restore operation is already in progress.' });
  }

  const sLower = software.toLowerCase();
  let downloadUrl = '';
  const tempPath = path.join(targetDir, `server-switch-${Date.now()}.jar`);

  try {
    // 1. Resolve download URL based on software family
    if (sLower === 'paper') {
      const bRes = await fetch(`https://fill.papermc.io/v3/projects/paper/versions/${version}/builds`, {
        headers: { 'User-Agent': 'AtherPanel/2.0 (contact@athergrid.dev)' }
      });
      if (bRes.ok) {
        const builds = await bRes.json();
        const stable = (Array.isArray(builds) ? builds : []).filter(b => b.channel === 'STABLE');
        const latest = stable.length ? stable[0] : (builds[0] || null);
        downloadUrl = latest?.downloads?.['server:default']?.url;
      }
      if (!downloadUrl) {
        if (version === '26.2') {
          downloadUrl = 'https://api.papermc.io/v2/projects/paper/versions/26.2/builds/119/downloads/paper-26.2-119.jar';
        } else {
          throw new Error(`Could not locate a valid stable build download for Paper ${version}`);
        }
      }
    } else if (sLower === 'purpur') {
      downloadUrl = `https://api.purpurmc.org/v2/purpur/${version}/latest/download`;
    } else if (sLower === 'folia') {
      const bRes = await fetch(`https://fill.papermc.io/v3/projects/folia/versions/${version}/builds`, {
        headers: { 'User-Agent': 'AtherPanel/2.0 (contact@athergrid.dev)' }
      });
      if (bRes.ok) {
        const builds = await bRes.json();
        const stable = (Array.isArray(builds) ? builds : []).filter(b => b.channel === 'STABLE');
        const latest = stable.length ? stable[0] : (builds[0] || null);
        downloadUrl = latest?.downloads?.['server:default']?.url;
      }
      if (!downloadUrl) throw new Error(`Could not locate a stable build download for Folia ${version}`);
    } else if (sLower === 'fabric') {
      downloadUrl = `https://meta.fabricmc.net/v2/versions/loader/${version}/0.16.10/1.0.1/server/jar`;
    } else if (sLower === 'neoforge') {
      // NeoForge release direct installer or server jar
      downloadUrl = `https://maven.neoforged.net/releases/net/neoforged/neoforge/${version}/neoforge-${version}-server.jar`;
    } else if (sLower === 'arclight') {
      const relsRes = await fetch('https://api.github.com/repos/IzzelAliz/Arclight/releases?per_page=100', {
        headers: { 'User-Agent': 'AtherPanel/2.0 (contact@athergrid.dev)' }
      });
      if (!relsRes.ok) throw new Error('Failed to query Arclight releases from GitHub');
      const rels = await relsRes.json();
      for (const r of rels) {
        const asset = (r.assets || []).find(a => {
          const reg = flavor 
            ? new RegExp(`^arclight-${flavor}-${version.replace('.', '\\.')}`)
            : new RegExp(`^arclight-(neoforge|fabric|forge)-${version.replace('.', '\\.')}`);
          return reg.test(a.name) && a.name.endsWith('.jar');
        });
        if (asset && asset.browser_download_url) {
          downloadUrl = asset.browser_download_url;
          break;
        }
      }
      if (!downloadUrl) throw new Error(`No compatible Arclight download asset found for ${version} (${flavor || 'any flavor'})`);
    } else if (sLower === 'vanilla') {
      const manifestRes = await fetch('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
      if (!manifestRes.ok) throw new Error('Failed to fetch Mojang version manifest');
      const manifest = await manifestRes.json();
      const targetV = manifest.versions.find(v => v.id === version);
      if (!targetV) throw new Error(`Vanilla version ${version} not found`);
      const vDetailRes = await fetch(targetV.url);
      const vDetail = await vDetailRes.json();
      downloadUrl = vDetail.downloads?.server?.url;
      if (!downloadUrl) throw new Error(`No server download found for Vanilla ${version}`);
    } else {
      return res.status(400).json({ error: `Unsupported software type: ${software}` });
    }

    // 2. Download and verify binary integrity
    const downRes = await fetch(downloadUrl, {
      headers: { 'User-Agent': 'AtherPanel/2.0 (contact@athergrid.dev)' }
    });
    if (!downRes.ok) throw new Error(`Download failed with HTTP ${downRes.status}`);
    const arrayBuf = await downRes.arrayBuffer();
    const buf = Buffer.from(arrayBuf);

    if (!isValidJarBuffer(buf)) {
      throw new Error('Downloaded artifact is invalid or corrupted (failed binary ZIP/JAR verification).');
    }

    fs.writeFileSync(tempPath, buf);

    // 3. Automated safety snapshot backup before data modifications
    try {
      await new Promise((resolve) => {
        execFile('bash', [BACKUP_SCRIPT, targetDir], () => resolve());
      });
    } catch (_) {}

    // 4. Clean Install execution: wipe incompatible worlds, cache, and adapt extension dirs
    const modsDir = getModsDir(srv);
    const pluginsDir = getPluginsDir(srv);
    if (cleanInstall) {
      const worldFolders = ['world', 'world_nether', 'world_the_end'];
      for (const wf of worldFolders) {
        const p = path.join(targetDir, wf);
        if (fs.existsSync(p)) {
          try { fs.rmSync(p, { recursive: true, force: true }); } catch (_) {}
        }
      }

      // Extension directories adaptation
      if (sLower === 'paper' || sLower === 'purpur' || sLower === 'folia') {
        if (fs.existsSync(modsDir)) {
          try { fs.rmSync(modsDir, { recursive: true, force: true }); } catch (_) {}
        }
        if (!fs.existsSync(pluginsDir)) fs.mkdirSync(pluginsDir, { recursive: true });
      } else if (sLower === 'fabric' || sLower === 'neoforge' || sLower === 'forge') {
        if (fs.existsSync(pluginsDir)) {
          try { fs.rmSync(pluginsDir, { recursive: true, force: true }); } catch (_) {}
        }
        if (!fs.existsSync(modsDir)) fs.mkdirSync(modsDir, { recursive: true });
      } else if (sLower === 'arclight') {
        if (!fs.existsSync(pluginsDir)) fs.mkdirSync(pluginsDir, { recursive: true });
        if (!fs.existsSync(modsDir)) fs.mkdirSync(modsDir, { recursive: true });
      } else if (sLower === 'vanilla') {
        if (fs.existsSync(pluginsDir)) {
          try { fs.rmSync(pluginsDir, { recursive: true, force: true }); } catch (_) {}
        }
        if (fs.existsSync(modsDir)) {
          try { fs.rmSync(modsDir, { recursive: true, force: true }); } catch (_) {}
        }
      }

      // Clear cache, libraries, logs
      const tempDirs = ['cache', 'libraries', 'logs', '.fabric', '.neoforge'];
      for (const td of tempDirs) {
        const p = path.join(targetDir, td);
        if (fs.existsSync(p)) {
          try { fs.rmSync(p, { recursive: true, force: true }); } catch (_) {}
        }
      }

      // Ensure eula.txt is accepted
      fs.writeFileSync(path.join(targetDir, 'eula.txt'), 'eula=true\n', 'utf8');
    }

    // 5. Replace server.jar
    const jarPath = path.join(targetDir, 'server.jar');
    const bakPath = path.join(targetDir, `server.jar.bak.${Date.now()}`);
    if (fs.existsSync(jarPath)) {
      fs.copyFileSync(jarPath, bakPath);
    }
    fs.renameSync(tempPath, jarPath);

    // 6. Determine software ecosystem type
    let softwareType = 'plugins';
    let loader = null;
    if (sLower === 'paper' || sLower === 'purpur' || sLower === 'folia') {
      softwareType = 'plugins';
    } else if (sLower === 'fabric') {
      softwareType = 'mods';
      loader = 'fabric';
    } else if (sLower === 'neoforge' || sLower === 'forge') {
      softwareType = 'mods';
      loader = sLower;
    } else if (sLower === 'arclight') {
      softwareType = 'hybrid';
      loader = flavor || 'neoforge';
    } else if (sLower === 'vanilla') {
      softwareType = 'vanilla';
    }

    const newState = {
      software: software.charAt(0).toUpperCase() + software.slice(1),
      version,
      flavor: flavor || null,
      type: softwareType,
      loader,
      build: sLower === 'paper' && version === '26.2' ? 119 : null,
      switchedAt: new Date().toISOString()
    };
    saveSoftwareState(newState, srv);

    // Update server in servers registry
    const allServers = getServersRegistry();
    const matchIdx = allServers.findIndex(s => s.id === srv.id);
    if (matchIdx !== -1) {
      allServers[matchIdx].software = newState.software;
      allServers[matchIdx].version = version;
      if (flavor) allServers[matchIdx].flavor = flavor;
      saveServersRegistry(allServers);
    }

    sendPushNotification('Server Software Updated', `${srv.name} core changed to ${software} ${version}${flavor ? ' (' + flavor + ')' : ''}.`);

    res.json({
      success: true,
      newState,
      message: `Successfully installed ${software} ${version} on "${srv.name}". Pre-change safety snapshot saved to backups/. Restart the server to activate!`
    });
  } catch (err) {
    if (fs.existsSync(tempPath)) {
      try { fs.unlinkSync(tempPath); } catch (_) {}
    }
    res.status(500).json({ error: 'Software switch failed: ' + err.message });
  } finally {
    releaseLock('softwareSwitch');
  }
});

app.post('/api/software/update', requireAuth, async (req, res) => {
  const srv = getServerContext(req);
  const targetDir = getServerDir(srv);
  const running = await isMinecraftRunning(srv.serviceName || 'minecraft');
  if (running) {
    return res.status(409).json({
      error: 'Cannot update server software while the server is running. Please stop the server first.'
    });
  }

  if (!acquireLock('softwareSwitch', req.session.username)) {
    return res.status(409).json({ error: 'Another core operation is already in progress.' });
  }

  const { build } = req.body || {};
  const currentSt = getSoftwareState(srv);
  const version = currentSt.version || '26.2';
  let targetBuild = Number.parseInt(build, 10);
  if (!Number.isInteger(targetBuild) || targetBuild <= 0) {
    try {
      const buildsRes = await fetch(`https://api.papermc.io/v2/projects/paper/versions/${version}/builds`, {
        headers: { 'User-Agent': 'AtherPanel/2.0 (contact@athergrid.dev)' }
      });
      if (buildsRes.ok) {
        const buildsData = await buildsRes.json();
        const builds = (buildsData.builds || []).map(item => Number(item.build)).filter(Number.isInteger);
        if (builds.length) targetBuild = Math.max(...builds);
      }
    } catch (_) {}
  }
  if (!Number.isInteger(targetBuild) || targetBuild <= 0) {
    targetBuild = currentSt.build || 119;
  }
  const downloadUrl = `https://api.papermc.io/v2/projects/paper/versions/${version}/builds/${targetBuild}/downloads/paper-${version}-${targetBuild}.jar`;
  const jarPath = path.join(targetDir, 'server.jar');
  const bakPath = path.join(targetDir, `server.jar.bak.${Date.now()}`);
  const tempPath = path.join(targetDir, `paper-update-${Date.now()}.jar`);

  try {
    const downRes = await fetch(downloadUrl);
    if (!downRes.ok) {
      return res.status(500).json({ error: `PaperMC download failed with HTTP ${downRes.status}` });
    }
    const arrayBuf = await downRes.arrayBuffer();
    const buf = Buffer.from(arrayBuf);

    if (!isValidJarBuffer(buf)) {
      throw new Error('Downloaded update is invalid or corrupted (failed binary verification).');
    }

    fs.writeFileSync(tempPath, buf);

    if (fs.existsSync(jarPath)) {
      fs.copyFileSync(jarPath, bakPath);
    }
    fs.renameSync(tempPath, jarPath);

    currentSt.build = targetBuild;
    saveSoftwareState(currentSt, srv);
    const registry = getServersRegistry();
    const registryIndex = registry.findIndex(entry => entry.id === srv.id);
    if (registryIndex !== -1) {
      registry[registryIndex].build = targetBuild;
      saveServersRegistry(registry);
    }

    res.json({
      success: true,
      message: `Successfully updated server.jar to Paper ${version} Build #${targetBuild}. Restart the server to activate.`
    });
  } catch (err) {
    if (fs.existsSync(tempPath)) {
      try { fs.unlinkSync(tempPath); } catch (_) {}
    }
    res.status(500).json({ error: 'Update failed: ' + err.message });
  } finally {
    releaseLock('softwareSwitch');
  }
});

// -------------------------------------------------------------
// Modrinth Hash Verification & Persistent Index Engine (.athergrid_installed.json)
// -------------------------------------------------------------
function computeFileSha1(filePath) {
  try {
    const buf = fs.readFileSync(filePath);
    return crypto.createHash('sha1').update(buf).digest('hex');
  } catch (_) {
    return null;
  }
}

function getInstalledIndexPath(targetDir) {
  return path.join(targetDir, '.athergrid_installed.json');
}

function loadInstalledIndex(targetDir) {
  const metaPath = getInstalledIndexPath(targetDir);
  const defaultIndex = {
    version: 2,
    updatedAt: new Date().toISOString(),
    items: {},      // keyed by projectId -> { projectId, slug, title, iconUrl, version, versionId, filename, sha1, source, verifiedOnModrinth, installedAt }
    byFilename: {}, // keyed by filename -> { filename, projectId, slug, title, iconUrl, version, versionId, sha1, source, verifiedOnModrinth }
    bySlug: {}      // keyed by slug -> projectId
  };
  if (!fs.existsSync(metaPath)) return defaultIndex;
  try {
    const raw = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (raw && (raw.items || raw.byFilename)) {
      return {
        version: raw.version || 2,
        updatedAt: raw.updatedAt || new Date().toISOString(),
        items: raw.items || {},
        byFilename: raw.byFilename || {},
        bySlug: raw.bySlug || {}
      };
    }
    // Migrate legacy format if needed
    const migrated = { ...defaultIndex, items: {}, byFilename: {}, bySlug: {} };
    for (const [key, val] of Object.entries(raw)) {
      if (val && typeof val === 'object' && val.filename) {
        migrated.items[key] = { projectId: key, ...val, verifiedOnModrinth: true, source: 'modrinth' };
        migrated.byFilename[val.filename] = { filename: val.filename, projectId: key, title: val.title, version: val.version, verifiedOnModrinth: true, source: 'modrinth' };
        if (val.slug) migrated.bySlug[val.slug] = key;
      }
    }
    return migrated;
  } catch (_) {
    return defaultIndex;
  }
}

function saveInstalledIndex(targetDir, index) {
  try {
    const metaPath = getInstalledIndexPath(targetDir);
    index.updatedAt = new Date().toISOString();
    fs.writeFileSync(metaPath, JSON.stringify(index, null, 2), 'utf8');
  } catch (err) {
    console.warn('[InstalledIndex] Failed to save index:', err.message);
  }
}

async function fetchModrinthHashesBatch(hashes) {
  if (!hashes || hashes.length === 0) return {};
  const resultMap = {};
  const chunkSize = 50;
  for (let i = 0; i < hashes.length; i += chunkSize) {
    const chunk = hashes.slice(i, i + chunkSize);
    try {
      const response = await fetch('https://api.modrinth.com/v2/version_files', {
        method: 'POST',
        headers: {
          'User-Agent': 'AthergridPanel/2.0 (contact@athergrid.dev)',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ hashes: chunk, algorithm: 'sha1' })
      });
      if (response.ok) {
        const data = await response.json();
        Object.assign(resultMap, data);
      }
    } catch (err) {
      console.warn('[Modrinth] Batch hash lookup error:', err.message);
    }
  }
  return resultMap;
}

async function fetchModrinthProjectsBatch(projectIds) {
  if (!projectIds || projectIds.length === 0) return {};
  const projectsMap = {};
  const uniqueIds = [...new Set(projectIds)];
  const chunkSize = 50;
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const chunk = uniqueIds.slice(i, i + chunkSize);
    try {
      const encoded = encodeURIComponent(JSON.stringify(chunk));
      const response = await fetch(`https://api.modrinth.com/v2/projects?ids=${encoded}`, {
        headers: { 'User-Agent': 'AthergridPanel/2.0 (contact@athergrid.dev)' }
      });
      if (response.ok) {
        const list = await response.json();
        if (Array.isArray(list)) {
          for (const proj of list) {
            projectsMap[proj.id] = proj;
          }
        }
      }
    } catch (err) {
      console.warn('[Modrinth] Batch project lookup error:', err.message);
    }
  }
  return projectsMap;
}

async function syncDirectoryWithModrinth(targetDir, isMod = false, forceRefresh = false) {
  if (!fs.existsSync(targetDir)) return { version: 2, items: {}, byFilename: {}, bySlug: {} };
  const index = loadInstalledIndex(targetDir);
  const filesOnDisk = fs.readdirSync(targetDir).filter(f => f.endsWith('.jar') || f.endsWith('.jar.disabled'));
  const filesDiskSet = new Set(filesOnDisk);

  // 1. Identify files that need hash computation & Modrinth lookup
  const filesToHash = [];
  for (const filename of filesOnDisk) {
    const existing = index.byFilename[filename];
    if (forceRefresh || !existing || !existing.sha1) {
      const fullPath = path.join(targetDir, filename);
      const sha1 = computeFileSha1(fullPath);
      if (sha1) {
        filesToHash.push({ filename, sha1 });
      }
    }
  }

  // 2. Query Modrinth for newly hashed or refreshed files
  if (filesToHash.length > 0) {
    const hashes = filesToHash.map(f => f.sha1);
    const versionMatchMap = await fetchModrinthHashesBatch(hashes);
    const matchedProjectIds = Object.values(versionMatchMap).map(v => v.project_id).filter(Boolean);
    const projectsMap = await fetchModrinthProjectsBatch(matchedProjectIds);

    for (const item of filesToHash) {
      const { filename, sha1 } = item;
      const ver = versionMatchMap[sha1];
      if (ver && ver.project_id) {
        const proj = projectsMap[ver.project_id] || {};
        const pId = ver.project_id;
        const slug = proj.slug || '';
        const title = proj.title || ver.name || filename.replace(/\.jar(\.disabled)?$/i, '');
        const iconUrl = proj.icon_url || '';
        const entry = {
          projectId: pId,
          slug,
          title,
          iconUrl,
          version: ver.version_number || ver.name || 'unknown',
          versionId: ver.id,
          filename,
          sha1,
          source: 'modrinth',
          verifiedOnModrinth: true,
          installedAt: new Date().toISOString()
        };
        index.items[pId] = entry;
        index.byFilename[filename] = entry;
        if (slug) index.bySlug[slug] = pId;
      } else {
        // Not found on Modrinth: mark as custom/external
        const cleanName = filename.replace(/\.jar(\.disabled)?$/i, '');
        index.byFilename[filename] = {
          filename,
          sha1,
          title: cleanName,
          source: 'custom',
          verifiedOnModrinth: false,
          installedAt: new Date().toISOString()
        };
      }
    }
  }

  // 3. Prune deleted files that are no longer on disk
  for (const fn of Object.keys(index.byFilename)) {
    if (!filesDiskSet.has(fn)) {
      const old = index.byFilename[fn];
      delete index.byFilename[fn];
      if (old && old.projectId && index.items[old.projectId]?.filename === fn) {
        delete index.items[old.projectId];
      }
      if (old && old.slug && index.bySlug[old.slug] === old.projectId) {
        delete index.bySlug[old.slug];
      }
    }
  }

  saveInstalledIndex(targetDir, index);
  return index;
}

// -------------------------------------------------------------
// Plugin & Mod Manager (Multi-Server & JAR Uploads)
// -------------------------------------------------------------
app.get('/api/plugins', requireAuth, async (req, res) => {
  try {
    const srv = getServerContext(req);
    const pluginsDir = getPluginsDir(srv);
    if (!fs.existsSync(pluginsDir)) {
      return res.json({ plugins: [], dataFolders: [], installedIndex: { items: {}, byFilename: {}, bySlug: {} }, installedMetadata: {} });
    }
    const entries = fs.readdirSync(pluginsDir, { withFileTypes: true });
    const jarFiles = [];
    const dataFolders = [];
    for (const ent of entries) {
      if (ent.isDirectory() && !ent.name.startsWith('.')) {
        dataFolders.push(ent.name);
      } else if (ent.isFile() && (ent.name.endsWith('.jar') || ent.name.endsWith('.jar.disabled'))) {
        jarFiles.push(ent.name);
      }
    }

    let index = loadInstalledIndex(pluginsDir);
    const hasUnindexed = jarFiles.some(f => !index.byFilename[f]);
    if (hasUnindexed || !fs.existsSync(getInstalledIndexPath(pluginsDir))) {
      index = await syncDirectoryWithModrinth(pluginsDir, false, false);
    }

    let runtimeLog = '';
    try {
      const logPath = path.join(getServerDir(srv), 'logs', 'latest.log');
      const stat = fs.statSync(logPath);
      const fd = fs.openSync(logPath, 'r');
      try { const buf = Buffer.alloc(Math.min(stat.size, 2 * 1024 * 1024)); fs.readSync(fd, buf, 0, buf.length, Math.max(0, stat.size - buf.length)); runtimeLog = buf.toString('utf8'); }
      finally { fs.closeSync(fd); }
    } catch (_) {}
    const running = await isMinecraftRunning(srv.serviceName || 'minecraft');
    const plugins = [];
    for (const filename of jarFiles) {
      const fullPath = path.join(pluginsDir, filename);
      const s = fs.statSync(fullPath);
      const isEnabled = !filename.endsWith('.disabled');
      const cleanName = filename.replace(/\.jar(\.disabled)?$/i, '');
      const meta = index.byFilename[filename] || {};
      const pluginName = (meta.title || cleanName).replace(/[-_ ]v?\d.*$/, '');
      const normalizedName = pluginName.toLowerCase().replace(/[^a-z0-9]/g, '');
      const relevant = runtimeLog.split('\n').filter(line => {
        const prefix = line.match(/\[([^\]]+)\]/g)?.at(-1)?.replace(/[\[\]]/g, '') || '';
        return prefix.toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedName ||
          line.toLowerCase().includes(`disabling ${pluginName.toLowerCase()} v`);
      });
      const failed = relevant.find(line => /not supported|unsupported|failed to load|could not load|disabling|missing.*dependenc/i.test(line));
      const runtimeLabel = !isEnabled ? 'Disabled' : !running ? 'Installed · server stopped' : failed ? 'Needs attention' : 'Installed';
      plugins.push({
        runtimeState: failed ? 'failed' : 'unknown', runtimeLabel,
        runtimeNote: failed ? failed.slice(0, 500) : 'Installed on disk. Runtime activation has not been verified.',
        filename,
        name: cleanName,
        isEnabled,
        enabled: isEnabled,
        sizeBytes: s.size,
        sizeMb: (s.size / (1024 * 1024)).toFixed(2),
        mtime: s.mtime,
        modrinth: {
          verified: !!meta.verifiedOnModrinth,
          source: meta.source || 'custom',
          projectId: meta.projectId || null,
          slug: meta.slug || null,
          title: meta.title || cleanName,
          iconUrl: meta.iconUrl || null,
          version: meta.version || null
        }
      });
    }
    plugins.sort((a, b) => (a.modrinth?.title || a.name).localeCompare(b.modrinth?.title || b.name));

    res.json({
      plugins,
      dataFolders,
      installedIndex: index,
      installedMetadata: index.items // for backwards compatibility
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/plugins/sync-index', requireAuth, async (req, res) => {
  try {
    const srv = getServerContext(req);
    const pluginsDir = getPluginsDir(srv);
    if (!fs.existsSync(pluginsDir)) {
      return res.status(404).json({ error: 'Plugins directory does not exist' });
    }
    const index = await syncDirectoryWithModrinth(pluginsDir, false, true);
    const verifiedCount = Object.values(index.byFilename).filter(f => f.verifiedOnModrinth).length;
    const customCount = Object.values(index.byFilename).filter(f => !f.verifiedOnModrinth).length;
    res.json({
      success: true,
      message: `Index synced: ${verifiedCount} Modrinth-verified, ${customCount} custom/external`,
      verifiedCount,
      customCount,
      installedIndex: index
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/plugins/upload', requireAuth, async (req, res) => {
  try {
    const srv = getServerContext(req);
    const pluginsDir = getPluginsDir(srv);
    fs.mkdirSync(pluginsDir, { recursive: true });

    const { filename, contentBase64 } = req.body || {};
    if (!filename || !contentBase64) {
      return res.status(400).json({ error: 'Filename and base64 content required' });
    }

    const cleanFilename = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '');
    if (!cleanFilename.endsWith('.jar')) {
      return res.status(400).json({ error: 'Uploaded file must end with .jar' });
    }

    const buffer = Buffer.from(contentBase64, 'base64');
    if (!isValidJarBuffer(buffer)) {
      return res.status(400).json({ error: 'Invalid file: Must be a valid Java JAR archive' });
    }

    const destPath = path.join(pluginsDir, cleanFilename);
    fs.writeFileSync(destPath, buffer);

    // Compute hash and check against Modrinth
    const sha1 = crypto.createHash('sha1').update(buffer).digest('hex');
    const index = loadInstalledIndex(pluginsDir);
    try {
      const matchMap = await fetchModrinthHashesBatch([sha1]);
      const ver = matchMap[sha1];
      if (ver && ver.project_id) {
        const pMap = await fetchModrinthProjectsBatch([ver.project_id]);
        const proj = pMap[ver.project_id] || {};
        const entry = {
          projectId: ver.project_id,
          slug: proj.slug || '',
          title: proj.title || cleanFilename.replace(/\.jar$/i, ''),
          iconUrl: proj.icon_url || '',
          version: ver.version_number || 'unknown',
          versionId: ver.id,
          filename: cleanFilename,
          sha1,
          source: 'modrinth',
          verifiedOnModrinth: true,
          installedAt: new Date().toISOString()
        };
        index.items[ver.project_id] = entry;
        index.byFilename[cleanFilename] = entry;
        if (entry.slug) index.bySlug[entry.slug] = ver.project_id;
      } else {
        index.byFilename[cleanFilename] = {
          filename: cleanFilename,
          sha1,
          title: cleanFilename.replace(/\.jar$/i, ''),
          source: 'custom',
          verifiedOnModrinth: false,
          installedAt: new Date().toISOString()
        };
      }
      saveInstalledIndex(pluginsDir, index);
    } catch (mErr) {
      console.warn('[Upload] Modrinth check error:', mErr.message);
    }

    res.json({ success: true, message: `Installed plugin "${cleanFilename}" (${(buffer.length / 1024).toFixed(1)} KB)` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/plugins/toggle', requireAuth, (req, res) => {
  const srv = getServerContext(req);
  const pluginsDir = getPluginsDir(srv);
  const { filename } = req.body || {};
  if (!filename || typeof filename !== 'string' || filename.includes('/') || filename.includes('\\')) {
    return res.status(400).json({ error: 'Invalid filename' });
  }
  const fullPath = path.join(pluginsDir, filename);
  if (!fs.existsSync(fullPath)) {
    return res.status(404).json({ error: 'Plugin file not found' });
  }
  let newName;
  if (filename.endsWith('.disabled')) {
    newName = filename.replace(/\.disabled$/, '');
  } else {
    newName = `${filename}.disabled`;
  }
  fs.renameSync(fullPath, path.join(pluginsDir, newName));
  const isEnabled = !newName.endsWith('.disabled');

  // Update index filename tracking
  try {
    const index = loadInstalledIndex(pluginsDir);
    if (index.byFilename[filename]) {
      index.byFilename[newName] = { ...index.byFilename[filename], filename: newName };
      delete index.byFilename[filename];
      if (index.byFilename[newName].projectId && index.items[index.byFilename[newName].projectId]) {
        index.items[index.byFilename[newName].projectId].filename = newName;
      }
      saveInstalledIndex(pluginsDir, index);
    }
  } catch (_) {}

  res.json({ success: true, newFilename: newName, isEnabled, enabled: isEnabled });
});

app.delete('/api/plugins/:filename', requireAuth, (req, res) => {
  const srv = getServerContext(req);
  const pluginsDir = getPluginsDir(srv);
  const filename = req.params.filename;
  if (!filename || filename.includes('/') || filename.includes('\\') || (!filename.endsWith('.jar') && !filename.endsWith('.jar.disabled'))) {
    return res.status(400).json({ error: 'Invalid plugin filename' });
  }
  const fullPath = path.join(pluginsDir, filename);
  if (fs.existsSync(fullPath)) {
    fs.unlinkSync(fullPath);
  }

  // Remove from index
  try {
    const index = loadInstalledIndex(pluginsDir);
    if (index.byFilename[filename]) {
      const old = index.byFilename[filename];
      delete index.byFilename[filename];
      if (old.projectId && index.items[old.projectId]?.filename === filename) {
        delete index.items[old.projectId];
      }
      if (old.slug && index.bySlug[old.slug] === old.projectId) {
        delete index.bySlug[old.slug];
      }
      saveInstalledIndex(pluginsDir, index);
    }
  } catch (_) {}

  res.json({ success: true, message: `Plugin ${filename} removed.` });
});

app.post('/api/plugins/install-url', requireAuth, async (req, res) => {
  const srv = getServerContext(req);
  const pluginsDir = getPluginsDir(srv);
  fs.mkdirSync(pluginsDir, { recursive: true });

  const { url, filename } = req.body || {};
  if (!url || typeof url !== 'string' || !url.startsWith('https://')) {
    return res.status(400).json({ error: 'A valid HTTPS download URL is required' });
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch (_) {
    return res.status(400).json({ error: 'Invalid URL format' });
  }

  const trustedHosts = [
    'cdn.modrinth.com',
    'github.com',
    'objects.githubusercontent.com',
    'raw.githubusercontent.com',
    'api.spiget.org',
    'hangarcdn.papermc.io',
    'api.purpurmc.org',
    'ci.opencollab.dev'
  ];
  const isTrusted = trustedHosts.some(h => parsedUrl.hostname === h || parsedUrl.hostname.endsWith('.' + h));
  if (!isTrusted) {
    return res.status(403).json({ error: `Domain "${parsedUrl.hostname}" is not in the approved plugin download whitelist.` });
  }

  const safeName = (filename || path.basename(parsedUrl.pathname) || 'custom-plugin.jar')
    .replace(/[^a-zA-Z0-9._-]/g, '');
  if (!safeName.endsWith('.jar')) {
    return res.status(400).json({ error: 'File must end with .jar' });
  }

  const dest = path.join(pluginsDir, safeName);
  const tempPath = path.join(pluginsDir, `.tmp-${Date.now()}-${safeName}`);

  try {
    const down = await fetch(url, { headers: { 'User-Agent': 'AthergridPanel/2.0' } });
    if (!down.ok) return res.status(500).json({ error: `Download failed: HTTP ${down.status}` });
    const buf = Buffer.from(await down.arrayBuffer());

    if (!isValidJarBuffer(buf)) {
      return res.status(400).json({ error: 'Downloaded file is not a valid Java JAR archive.' });
    }

    fs.writeFileSync(tempPath, buf);
    fs.renameSync(tempPath, dest);

    // Compute hash and check against Modrinth
    const sha1 = crypto.createHash('sha1').update(buf).digest('hex');
    const index = loadInstalledIndex(pluginsDir);
    try {
      const matchMap = await fetchModrinthHashesBatch([sha1]);
      const ver = matchMap[sha1];
      if (ver && ver.project_id) {
        const pMap = await fetchModrinthProjectsBatch([ver.project_id]);
        const proj = pMap[ver.project_id] || {};
        const entry = {
          projectId: ver.project_id,
          slug: proj.slug || '',
          title: proj.title || safeName.replace(/\.jar$/i, ''),
          iconUrl: proj.icon_url || '',
          version: ver.version_number || 'unknown',
          versionId: ver.id,
          filename: safeName,
          sha1,
          source: 'modrinth',
          verifiedOnModrinth: true,
          installedAt: new Date().toISOString()
        };
        index.items[ver.project_id] = entry;
        index.byFilename[safeName] = entry;
        if (entry.slug) index.bySlug[entry.slug] = ver.project_id;
      } else {
        index.byFilename[safeName] = {
          filename: safeName,
          sha1,
          title: safeName.replace(/\.jar$/i, ''),
          source: 'custom',
          verifiedOnModrinth: false,
          installedAt: new Date().toISOString()
        };
      }
      saveInstalledIndex(pluginsDir, index);
    } catch (mErr) {
      console.warn('[InstallURL] Modrinth check error:', mErr.message);
    }

    res.json({ success: true, message: `Installed plugin "${safeName}". Restart server to load.` });
  } catch (err) {
    if (fs.existsSync(tempPath)) {
      try { fs.unlinkSync(tempPath); } catch (_) {}
    }
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// Modrinth Marketplace Direct Integration (With Version Filtering)
// -------------------------------------------------------------
app.get('/api/modrinth/search', requireAuth, async (req, res) => {
  try {
    const srv = getServerContext(req);
    const q = req.query.query || '';
    const type = (req.query.type || 'plugin').toLowerCase(); // 'plugin' or 'mod'
    const loader = (req.query.loader || '').toLowerCase(); // 'fabric', 'forge', 'neoforge', etc.
    const category = req.query.category || '';
    const mcVersion = req.query.mcVersion || ''; // Specific game version

    const facetArr = [];
    if (type === 'mod') {
      facetArr.push(['project_type:mod']);
      if (loader && loader !== 'all') {
        facetArr.push([`categories:${loader}`]);
      }
    } else {
      facetArr.push(['project_type:plugin']);
    }

    if (category && category !== 'All' && category !== 'all') {
      facetArr.push([`categories:${category.toLowerCase().replace(/\s+/g, '-')}`]);
    }

    const effectiveMcVersion = mcVersion && mcVersion !== 'all' ? mcVersion : (type === 'mod' ? srv.version : '');
    if (effectiveMcVersion) {
      facetArr.push([`game_versions:${effectiveMcVersion}`]);
    }

    const facets = JSON.stringify(facetArr);
    const url = `https://api.modrinth.com/v2/search?query=${encodeURIComponent(q)}&facets=${encodeURIComponent(facets)}&limit=18`;
    const response = await fetch(url, {
      headers: { 'User-Agent': 'AthergridPanel/2.0 (contact@athergrid.dev)' }
    });
    if (!response.ok) {
      return res.status(response.status).json({ error: 'Modrinth search failed' });
    }
    const data = await response.json();
    res.json({ hits: data.hits || [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Modrinth Project Full Details
app.get('/api/modrinth/project/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: 'Project ID required' });
    const response = await fetch(`https://api.modrinth.com/v2/project/${encodeURIComponent(id)}`, {
      headers: { 'User-Agent': 'AthergridPanel/2.0 (contact@athergrid.dev)' }
    });
    if (!response.ok) {
      return res.status(response.status).json({ error: 'Failed to fetch project details from Modrinth' });
    }
    const data = await response.json();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Modrinth Project Version History
app.get('/api/modrinth/project/:id/versions', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: 'Project ID required' });
    const response = await fetch(`https://api.modrinth.com/v2/project/${encodeURIComponent(id)}/version`, {
      headers: { 'User-Agent': 'AthergridPanel/2.0 (contact@athergrid.dev)' }
    });
    if (!response.ok) {
      return res.status(response.status).json({ error: 'Failed to fetch project versions from Modrinth' });
    }
    const data = await response.json();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/modrinth/install', requireAuth, async (req, res) => {
  const srv = getServerContext(req);
  const { projectId, projectTitle, targetType = 'plugin', versionId } = req.body || {};
  if (!projectId) return res.status(400).json({ error: 'Project ID required' });
  const isMod = targetType === 'mod';
  if (!['plugin', 'mod'].includes(targetType)) return res.status(400).json({ error: 'Invalid extension type.' });
  const installedCore = getSoftwareState(srv);
  const actualVersion = installedCore.version || srv.version;
  const actualLoader = (installedCore.loader || '').toLowerCase();
  if ((isMod && !['mods', 'hybrid'].includes(installedCore.type)) || (!isMod && !['plugins', 'hybrid'].includes(installedCore.type))) return res.status(400).json({ error: 'This server software cannot run that extension type.' });

  const targetDir = isMod ? getModsDir(srv) : getPluginsDir(srv);
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  let tempPath = null;
  try {
    const vListRes = await fetch(`https://api.modrinth.com/v2/project/${projectId}/version`, {
      headers: { 'User-Agent': 'AthergridPanel/2.0 (contact@athergrid.dev)' }
    });
    if (!vListRes.ok) {
      return res.status(vListRes.status).json({ error: 'Failed to fetch project versions from Modrinth' });
    }
    const versions = await vListRes.json();
    if (!versions || versions.length === 0) {
      return res.status(404).json({ error: 'No versions available for this project' });
    }

    let targetVersion = null;

    if (versionId) {
      // User explicitly picked a specific version build from Version History
      targetVersion = versions.find(v => v.id === versionId || v.version_number === versionId);
      if (!targetVersion) {
        return res.status(404).json({ error: `Selected version "${versionId}" not found in project builds.` });
      }
    } else {
      // Default: Quick install latest compatible build
      const targetMcVer = req.body.mcVersion || srv.version || '26.2';
      const targetLoader = (req.body.loader || (srv.software === 'Fabric' ? 'fabric' : (srv.software === 'NeoForge' ? 'neoforge' : ''))).toLowerCase();

      let compatibleVersions = versions.filter(v => {
        const gv = v.game_versions || [];
        const matchesGame = gv.includes(targetMcVer);
        const loaders = (v.loaders || []).map(l => l.toLowerCase());
        const matchesLoader = !targetLoader || loaders.includes(targetLoader);
        return matchesGame && matchesLoader;
      });

      // For plugins, if no exact patch match, allow major.minor (e.g. 1.21.x)
      if (compatibleVersions.length === 0 && !isMod) {
        const baseVer = targetMcVer.split('.').slice(0, 2).join('.');
        compatibleVersions = versions.filter(v => {
          const gv = v.game_versions || [];
          return gv.some(item => item === baseVer || item.startsWith(baseVer + '.'));
        });
      }

      if (compatibleVersions.length === 0) {
        if (isMod) {
          return res.status(400).json({
            error: `No compatible build of "${projectTitle || projectId}" was found for Minecraft ${targetMcVer}${targetLoader ? ` (${targetLoader})` : ''}. Mods are not backwards compatible and require an exact version build.`
          });
        }
        // For plugins only, fallback to latest available release
        compatibleVersions = versions;
      }

      // Prefer release builds, newest first
      targetVersion = compatibleVersions.find(v => v.version_type === 'release') || compatibleVersions[0];
    }

    const targetLoaders = (targetVersion.loaders || []).map(l => l.toLowerCase());
    const correctLoader = isMod ? Boolean(actualLoader && targetLoaders.includes(actualLoader)) : targetLoaders.some(l => ['paper', 'spigot', 'bukkit', 'purpur', 'folia'].includes(l));
    if (!correctLoader) return res.status(400).json({ error: 'This release targets a different server loader.' });
    if (!(targetVersion.game_versions || []).includes(actualVersion) && (isMod || !versionId || req.body.allowUnsupported !== true)) return res.status(400).json({ error: 'This release does not declare support for the current Minecraft version. Choose a compatible release.' });

    const primaryFile = targetVersion.files?.find(f => f.primary && f.filename.endsWith('.jar')) 
      || targetVersion.files?.find(f => f.filename.endsWith('.jar')) 
      || targetVersion.files?.[0];

    if (!primaryFile || !primaryFile.url) {
      return res.status(404).json({ error: `No downloadable .jar found for this ${isMod ? 'mod' : 'plugin'} (version ${targetVersion.version_number}).` });
    }

    const parsedDownUrl = new URL(primaryFile.url);
    if (parsedDownUrl.hostname !== 'cdn.modrinth.com') {
      return res.status(400).json({ error: 'Untrusted download source URL for Modrinth asset' });
    }

    const safeFilename = primaryFile.filename.replace(/[^a-zA-Z0-9._-]/g, '');
    const destPath = path.join(targetDir, safeFilename);
    tempPath = path.join(targetDir, `.tmp-${Date.now()}-${safeFilename}`);

    const downRes = await fetch(primaryFile.url, {
      headers: { 'User-Agent': 'AthergridPanel/2.0 (contact@athergrid.dev)' }
    });
    if (!downRes.ok) {
      return res.status(500).json({ error: `Download failed: HTTP ${downRes.status}` });
    }
    const buf = Buffer.from(await downRes.arrayBuffer());

    if (!isValidJarBuffer(buf)) {
      return res.status(400).json({ error: 'Downloaded file is not a valid Java JAR archive.' });
    }

    if (primaryFile.hashes?.sha512 && crypto.createHash('sha512').update(buf).digest('hex') !== primaryFile.hashes.sha512) return res.status(400).json({ error: 'The downloaded file failed its integrity check.' });
    fs.writeFileSync(tempPath, buf);
    const previousIndex = loadInstalledIndex(targetDir);
    const replaced = [];
    const rollbackDir = path.join(targetDir, '.athergrid-replaced', `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`);
    try {
      // Keep rollback copies and prevent two releases of the same project loading together.
      for (const [filename, meta] of Object.entries(previousIndex.byFilename || {})) {
        if (meta.projectId !== projectId || filename !== path.basename(filename)) continue;
        const oldPath = path.join(targetDir, filename);
        if (!fs.existsSync(oldPath)) continue;
        fs.mkdirSync(rollbackDir, { recursive: true });
        const backupPath = path.join(rollbackDir, filename);
        fs.renameSync(oldPath, backupPath); replaced.push({ oldPath, backupPath });
      }
      if (fs.existsSync(destPath)) throw new Error('A different file already uses this filename. Resolve the conflict in Files first.');
      fs.renameSync(tempPath, destPath);
    } catch (error) {
      for (const item of replaced.reverse()) fs.renameSync(item.backupPath, item.oldPath);
      throw error;
    }

    // Track installed metadata in .athergrid_installed.json
    try {
      const sha1 = crypto.createHash('sha1').update(buf).digest('hex');
      const index = loadInstalledIndex(targetDir);
      let projSlug = '';
      let projIcon = '';
      try {
        const pMap = await fetchModrinthProjectsBatch([projectId]);
        if (pMap[projectId]) {
          projSlug = pMap[projectId].slug || '';
          projIcon = pMap[projectId].icon_url || '';
        }
      } catch (_) {}

      const entry = {
        projectId,
        slug: projSlug,
        title: projectTitle || safeFilename,
        iconUrl: projIcon,
        version: targetVersion.version_number,
        versionId: targetVersion.id,
        filename: safeFilename,
        sha1,
        source: 'modrinth',
        verifiedOnModrinth: true,
        installedAt: new Date().toISOString()
      };
      index.items[projectId] = entry;
      index.byFilename[safeFilename] = entry;
      if (projSlug) index.bySlug[projSlug] = projectId;
      saveInstalledIndex(targetDir, index);
    } catch (metaErr) {
      console.warn('[Modrinth] Failed to record installed metadata:', metaErr.message);
    }

    res.json({
      success: true,
      filename: safeFilename,
      version: targetVersion.version_number,
      targetType: isMod ? 'mod' : 'plugin',
      message: `"${projectTitle || safeFilename}" (v${targetVersion.version_number}) downloaded and installed directly to ${isMod ? 'mods/' : 'plugins/'}. Restart server to load.`
    });
  } catch (err) {
    if (tempPath && fs.existsSync(tempPath)) {
      try { fs.unlinkSync(tempPath); } catch (_) {}
    }
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// Mods Management Suite (Multi-Server & JAR Uploads)
// -------------------------------------------------------------
app.get('/api/mods', requireAuth, async (req, res) => {
  try {
    const srv = getServerContext(req);
    const modsDir = getModsDir(srv);
    if (!fs.existsSync(modsDir)) {
      return res.json({ mods: [], installedIndex: { items: {}, byFilename: {}, bySlug: {} }, installedMetadata: {} });
    }
    const files = fs.readdirSync(modsDir);
    const jarFiles = files.filter(f => f.endsWith('.jar') || f.endsWith('.jar.disabled'));

    let index = loadInstalledIndex(modsDir);
    const hasUnindexed = jarFiles.some(f => !index.byFilename[f]);
    if (hasUnindexed || !fs.existsSync(getInstalledIndexPath(modsDir))) {
      index = await syncDirectoryWithModrinth(modsDir, true, false);
    }

    const mods = [];
    for (const file of jarFiles) {
      const fullPath = path.join(modsDir, file);
      const s = fs.statSync(fullPath);
      const isEnabled = !file.endsWith('.disabled');
      const cleanName = file.replace(/\.jar(\.disabled)?$/i, '');
      const meta = index.byFilename[file] || {};
      mods.push({
        filename: file,
        name: cleanName,
        isEnabled,
        enabled: isEnabled,
        sizeBytes: s.size,
        sizeMb: (s.size / (1024 * 1024)).toFixed(2),
        mtime: s.mtime,
        modrinth: {
          verified: !!meta.verifiedOnModrinth,
          source: meta.source || 'custom',
          projectId: meta.projectId || null,
          slug: meta.slug || null,
          title: meta.title || cleanName,
          iconUrl: meta.iconUrl || null,
          version: meta.version || null
        }
      });
    }
    mods.sort((a, b) => (a.modrinth?.title || a.name).localeCompare(b.modrinth?.title || b.name));

    res.json({
      mods,
      installedIndex: index,
      installedMetadata: index.items // for backwards compatibility
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/mods/sync-index', requireAuth, async (req, res) => {
  try {
    const srv = getServerContext(req);
    const modsDir = getModsDir(srv);
    if (!fs.existsSync(modsDir)) {
      return res.status(404).json({ error: 'Mods directory does not exist' });
    }
    const index = await syncDirectoryWithModrinth(modsDir, true, true);
    const verifiedCount = Object.values(index.byFilename).filter(f => f.verifiedOnModrinth).length;
    const customCount = Object.values(index.byFilename).filter(f => !f.verifiedOnModrinth).length;
    res.json({
      success: true,
      message: `Index synced: ${verifiedCount} Modrinth-verified, ${customCount} custom/external`,
      verifiedCount,
      customCount,
      installedIndex: index
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/mods/upload', requireAuth, async (req, res) => {
  try {
    const srv = getServerContext(req);
    const modsDir = getModsDir(srv);
    fs.mkdirSync(modsDir, { recursive: true });

    const { filename, contentBase64 } = req.body || {};
    if (!filename || !contentBase64) {
      return res.status(400).json({ error: 'Filename and base64 content required' });
    }

    const cleanFilename = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '');
    if (!cleanFilename.endsWith('.jar')) {
      return res.status(400).json({ error: 'Uploaded file must end with .jar' });
    }

    const buffer = Buffer.from(contentBase64, 'base64');
    if (!isValidJarBuffer(buffer)) {
      return res.status(400).json({ error: 'Invalid file: Must be a valid Java JAR archive' });
    }

    const destPath = path.join(modsDir, cleanFilename);
    fs.writeFileSync(destPath, buffer);

    // Compute hash and check against Modrinth
    const sha1 = crypto.createHash('sha1').update(buffer).digest('hex');
    const index = loadInstalledIndex(modsDir);
    try {
      const matchMap = await fetchModrinthHashesBatch([sha1]);
      const ver = matchMap[sha1];
      if (ver && ver.project_id) {
        const pMap = await fetchModrinthProjectsBatch([ver.project_id]);
        const proj = pMap[ver.project_id] || {};
        const entry = {
          projectId: ver.project_id,
          slug: proj.slug || '',
          title: proj.title || cleanFilename.replace(/\.jar$/i, ''),
          iconUrl: proj.icon_url || '',
          version: ver.version_number || 'unknown',
          versionId: ver.id,
          filename: cleanFilename,
          sha1,
          source: 'modrinth',
          verifiedOnModrinth: true,
          installedAt: new Date().toISOString()
        };
        index.items[ver.project_id] = entry;
        index.byFilename[cleanFilename] = entry;
        if (entry.slug) index.bySlug[entry.slug] = ver.project_id;
      } else {
        index.byFilename[cleanFilename] = {
          filename: cleanFilename,
          sha1,
          title: cleanFilename.replace(/\.jar$/i, ''),
          source: 'custom',
          verifiedOnModrinth: false,
          installedAt: new Date().toISOString()
        };
      }
      saveInstalledIndex(modsDir, index);
    } catch (mErr) {
      console.warn('[Upload] Modrinth check error:', mErr.message);
    }

    res.json({ success: true, message: `Installed mod "${cleanFilename}" (${(buffer.length / 1024).toFixed(1)} KB)` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/mods/toggle', requireAuth, (req, res) => {
  const srv = getServerContext(req);
  const modsDir = getModsDir(srv);
  const { filename } = req.body || {};
  if (!filename || typeof filename !== 'string' || filename.includes('/') || filename.includes('\\')) {
    return res.status(400).json({ error: 'Invalid filename' });
  }
  const fullPath = path.join(modsDir, filename);
  if (!fs.existsSync(fullPath)) {
    return res.status(404).json({ error: 'Mod file not found' });
  }
  let newName = filename.endsWith('.disabled')
    ? filename.replace(/\.disabled$/, '')
    : `${filename}.disabled`;
  fs.renameSync(fullPath, path.join(modsDir, newName));
  const isEnabled = !newName.endsWith('.disabled');

  // Update index filename tracking
  try {
    const index = loadInstalledIndex(modsDir);
    if (index.byFilename[filename]) {
      index.byFilename[newName] = { ...index.byFilename[filename], filename: newName };
      delete index.byFilename[filename];
      if (index.byFilename[newName].projectId && index.items[index.byFilename[newName].projectId]) {
        index.items[index.byFilename[newName].projectId].filename = newName;
      }
      saveInstalledIndex(modsDir, index);
    }
  } catch (_) {}

  res.json({ success: true, newFilename: newName, isEnabled, enabled: isEnabled });
});

app.delete('/api/mods/:filename', requireAuth, (req, res) => {
  const srv = getServerContext(req);
  const modsDir = getModsDir(srv);
  const filename = req.params.filename;
  if (!filename || filename.includes('/') || filename.includes('\\') || (!filename.endsWith('.jar') && !filename.endsWith('.jar.disabled'))) {
    return res.status(400).json({ error: 'Invalid mod filename' });
  }
  const fullPath = path.join(modsDir, filename);
  if (fs.existsSync(fullPath)) {
    fs.unlinkSync(fullPath);
  }

  // Remove from index
  try {
    const index = loadInstalledIndex(modsDir);
    if (index.byFilename[filename]) {
      const old = index.byFilename[filename];
      delete index.byFilename[filename];
      if (old.projectId && index.items[old.projectId]?.filename === filename) {
        delete index.items[old.projectId];
      }
      if (old.slug && index.bySlug[old.slug] === old.projectId) {
        delete index.bySlug[old.slug];
      }
      saveInstalledIndex(modsDir, index);
    }
  } catch (_) {}

  res.json({ success: true, message: `Mod ${filename} removed.` });
});

app.post('/api/mods/install-url', requireAuth, async (req, res) => {
  const srv = getServerContext(req);
  const modsDir = getModsDir(srv);
  fs.mkdirSync(modsDir, { recursive: true });

  const { url, filename } = req.body || {};
  if (!url || typeof url !== 'string' || !url.startsWith('https://')) {
    return res.status(400).json({ error: 'A valid HTTPS download URL is required' });
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch (_) {
    return res.status(400).json({ error: 'Invalid URL format' });
  }

  const trustedHosts = [
    'cdn.modrinth.com',
    'github.com',
    'objects.githubusercontent.com',
    'raw.githubusercontent.com',
    'mediafilez.forgecdn.net',
    'curseforge.com'
  ];
  const isTrusted = trustedHosts.some(h => parsedUrl.hostname === h || parsedUrl.hostname.endsWith('.' + h));
  if (!isTrusted) {
    return res.status(403).json({ error: `Domain "${parsedUrl.hostname}" is not in the approved mod download whitelist.` });
  }

  const safeName = (filename || path.basename(parsedUrl.pathname) || 'custom-mod.jar')
    .replace(/[^a-zA-Z0-9._-]/g, '');
  if (!safeName.endsWith('.jar')) {
    return res.status(400).json({ error: 'File must end with .jar' });
  }

  const dest = path.join(modsDir, safeName);
  const tempPath = path.join(modsDir, `.tmp-${Date.now()}-${safeName}`);

  try {
    const down = await fetch(url, { headers: { 'User-Agent': 'AthergridPanel/2.0' } });
    if (!down.ok) return res.status(500).json({ error: `Download failed: HTTP ${down.status}` });
    const buf = Buffer.from(await down.arrayBuffer());

    if (!isValidJarBuffer(buf)) {
      return res.status(400).json({ error: 'Downloaded file is not a valid Java JAR archive.' });
    }

    fs.writeFileSync(tempPath, buf);
    fs.renameSync(tempPath, dest);

    // Compute hash and check against Modrinth
    const sha1 = crypto.createHash('sha1').update(buf).digest('hex');
    const index = loadInstalledIndex(modsDir);
    try {
      const matchMap = await fetchModrinthHashesBatch([sha1]);
      const ver = matchMap[sha1];
      if (ver && ver.project_id) {
        const pMap = await fetchModrinthProjectsBatch([ver.project_id]);
        const proj = pMap[ver.project_id] || {};
        const entry = {
          projectId: ver.project_id,
          slug: proj.slug || '',
          title: proj.title || safeName.replace(/\.jar$/i, ''),
          iconUrl: proj.icon_url || '',
          version: ver.version_number || 'unknown',
          versionId: ver.id,
          filename: safeName,
          sha1,
          source: 'modrinth',
          verifiedOnModrinth: true,
          installedAt: new Date().toISOString()
        };
        index.items[ver.project_id] = entry;
        index.byFilename[safeName] = entry;
        if (entry.slug) index.bySlug[entry.slug] = ver.project_id;
      } else {
        index.byFilename[safeName] = {
          filename: safeName,
          sha1,
          title: safeName.replace(/\.jar$/i, ''),
          source: 'custom',
          verifiedOnModrinth: false,
          installedAt: new Date().toISOString()
        };
      }
      saveInstalledIndex(modsDir, index);
    } catch (mErr) {
      console.warn('[InstallURL] Modrinth check error:', mErr.message);
    }

    res.json({ success: true, message: `Installed mod "${safeName}". Restart server to load.` });
  } catch (err) {
    if (fs.existsSync(tempPath)) {
      try { fs.unlinkSync(tempPath); } catch (_) {}
    }
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// Modular Plugin Settings System
// -------------------------------------------------------------
const PLUGIN_MODULES = [
  {
    id: 'voicechat',
    name: 'Simple Voice Chat',
    description: 'Proximity audio port, distance falloff, activation, and codec',
    configFile: 'plugins/voicechat/voicechat-server.properties',
    format: 'properties',
    fields: [
      { key: 'port', label: 'Voice UDP Port', type: 'number', default: 24454, min: 1024, max: 65535, description: 'UDP port clients connect to for proximity audio' },
      { key: 'max_voice_distance', label: 'Max Proximity Distance', type: 'range', default: 48, min: 8, max: 128, description: 'Maximum block distance for hearing other players' },
      { key: 'whisper_distance', label: 'Whisper Distance', type: 'range', default: 24, min: 4, max: 64, description: 'Block distance for whisper transmission' },
      { key: 'keep_alive', label: 'Keep Alive Interval (ms)', type: 'number', default: 1000, description: 'Heartbeat interval for client voice connection' },
      { key: 'enable_groups', label: 'Enable Voice Groups', type: 'boolean', default: true, description: 'Allow players to create custom isolated audio groups' },
      { key: 'allow_recording', label: 'Allow In-Game Recording', type: 'boolean', default: true, description: 'Allow voice recording sessions' }
    ]
  },
  {
    id: 'Essentials',
    name: 'EssentialsX',
    description: 'Core commands, teleport cooldowns, spawn behaviour, and chat',
    configFile: 'plugins/Essentials/config.yml',
    format: 'yaml',
    fields: [
      { key: 'teleport-cooldown', label: 'Teleport Cooldown (sec)', type: 'number', default: 0, description: 'Cooldown period between teleport commands' },
      { key: 'teleport-delay', label: 'Teleport Warmup (sec)', type: 'number', default: 0, description: 'Seconds player must stand still before teleporting' },
      { key: 'spawn-on-join', label: 'Spawn on Join', type: 'boolean', default: false, description: 'Teleport players to spawn every time they join' },
      { key: 'starting-balance', label: 'Starting Economy Balance', type: 'number', default: 0, description: 'Initial player money balance' },
      { key: 'ops-name-color', label: 'OP Name Color Code', type: 'text', default: '4', description: 'Chat color code for operators (e.g. 4 for red, b for aqua)' }
    ]
  },
  {
    id: 'GSit',
    name: 'GSit Sitting & Emotes',
    description: 'Player sitting on stairs, slabs, crawling, and poses',
    configFile: 'plugins/GSit/config.yml',
    format: 'yaml',
    fields: [
      { key: 'Options.Sit.bottom-part-only', label: 'Bottom Part Only for Stairs', type: 'boolean', default: true, description: 'Only allow sitting on the bottom half of stair blocks' },
      { key: 'Options.PlayerSit.allow-sit', label: 'Sit on Other Players', type: 'boolean', default: true, description: 'Right-click another player to sit on their shoulders' },
      { key: 'Options.PlayerSit.sneak-ejects', label: 'Sneak Ejects Passenger', type: 'boolean', default: true, description: 'Sneaking ejects any player sitting on your shoulders' },
      { key: 'Options.Crawl.double-sneak', label: 'Double-Sneak Crawling', type: 'boolean', default: false, description: 'Allows double-tapping sneak to crawl in 1-block spaces' },
      { key: 'Options.get-up-sneak', label: 'Get Up on Sneak', type: 'boolean', default: true, description: 'Pressing sneak will cause player to stand up' },
      { key: 'Options.get-up-damage', label: 'Stand Up on Damage', type: 'boolean', default: false, description: 'Force player to stand up when taking damage' }
    ]
  },
  {
    id: 'CreeperGuard',
    name: 'CreeperGuard',
    description: 'Grief protection against Creeper terrain destruction',
    configFile: 'plugins/CreeperGuard/config.yml',
    format: 'yaml',
    fields: [
      { key: 'creeperguard-enabled', label: 'Enable CreeperGuard', type: 'boolean', default: true, description: 'Enable explosion protection against creeper terrain damage' },
      { key: 'metrics', label: 'Enable bStats Metrics', type: 'boolean', default: true, description: 'Send anonymous plugin usage metrics' }
    ]
  },
  {
    id: 'SuperVanish',
    name: 'SuperVanish',
    description: 'Invisibility and stealth moderation controls',
    configFile: 'plugins/SuperVanish/config.yml',
    format: 'yaml',
    fields: [
      { key: 'VanishStateFeatures.AutoVanishOnJoin', label: 'Auto-Vanish on Join', type: 'boolean', default: false, description: 'Automatically vanish admin players when connecting' },
      { key: 'MessageOptions.HideRealJoinQuitMessages', label: 'Hide Real Join/Quit Messages', type: 'boolean', default: true, description: 'Suppress real join and quit announcements for vanished players' },
      { key: 'Fly.Enable', label: 'Allow Vanished Flying', type: 'boolean', default: true, description: 'Allow invisible players to fly in survival mode' },
      { key: 'ExternalInvisibility.ServerList.AdjustAmountOfOnlinePlayers', label: 'Hide from Server Player Count', type: 'boolean', default: true, description: 'Subtract invisible players from multiplayer server list count' },
      { key: 'HookOptions.EnableEssentialsHook', label: 'Essentials Integration', type: 'boolean', default: true, description: 'Hide vanished players in Essentials /who and /list' }
    ]
  },
  {
    id: 'EndLock',
    name: 'EndLock',
    description: 'End dimension gatekeeping and unlock countdowns',
    configFile: 'plugins/EndLock/config.yml',
    format: 'yaml',
    fields: [
      { key: 'locked', label: 'Lock The End Dimension', type: 'boolean', default: false, description: 'Prevent players from entering End portals' },
      { key: 'language', label: 'Announcement Language', type: 'text', default: 'en', description: 'Language code for messages (en or de)' }
    ]
  }
];

app.get('/api/plugin-configs/modules', requireAuth, (req, res) => {
  const serverDir = getServerDir(getServerContext(req));
  const result = [];
  for (const mod of PLUGIN_MODULES) {
    const fullPath = path.join(serverDir, mod.configFile);
    const exists = fs.existsSync(fullPath);
    if (!exists) continue;
    let values = {};
    if (exists) {
      try {
        const raw = fs.readFileSync(fullPath, 'utf8');
        if (mod.format === 'yaml') {
          const doc = YAML.parse(raw) || {};
          mod.fields.forEach(f => {
            const keys = f.key.split('.');
            let val = doc;
            for (const k of keys) {
              val = val && typeof val === 'object' ? val[k] : undefined;
            }
            values[f.key] = val !== undefined ? val : f.default;
          });
        } else {
          const lines = raw.split('\n');
          const props = {};
          lines.forEach(l => {
            const trimmed = l.trim();
            if (trimmed && !trimmed.startsWith('#')) {
              const idx = trimmed.indexOf('=');
              if (idx !== -1) {
                props[trimmed.substring(0, idx).trim()] = trimmed.substring(idx + 1).trim();
              }
            }
          });
          mod.fields.forEach(f => {
            if (props[f.key] !== undefined) {
              if (f.type === 'boolean') values[f.key] = props[f.key] === 'true';
              else if (f.type === 'number' || f.type === 'range') values[f.key] = Number(props[f.key]);
              else values[f.key] = props[f.key];
            } else {
              values[f.key] = f.default;
            }
          });
        }
      } catch (_) {}
    }
    result.push({
      ...mod,
      exists,
      fields: mod.fields,
      schema: mod.fields,
      values,
      currentValues: values
    });
  }
  res.json({ modules: result });
});

app.post('/api/plugin-configs/save', requireAuth, (req, res) => {
  const serverDir = getServerDir(getServerContext(req));
  const { moduleId, values } = req.body || {};
  const mod = PLUGIN_MODULES.find(m => m.id === moduleId);
  if (!mod) return res.status(404).json({ error: 'Module not found' });
  const fullPath = path.join(serverDir, mod.configFile);
  if (!fs.existsSync(fullPath)) return res.status(404).json({ error: 'Config file not found' });

  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    return res.status(400).json({ error: 'Configuration values must be an object.' });
  }
  const fieldMap = new Map(mod.fields.map(field => [field.key, field]));
  const normalizedValues = {};
  for (const [key, value] of Object.entries(values)) {
    const field = fieldMap.get(key);
    if (!field) return res.status(400).json({ error: `Unknown configuration field: ${key}` });
    if (field.type === 'boolean') {
      if (typeof value !== 'boolean') return res.status(400).json({ error: `${key} must be true or false.` });
      normalizedValues[key] = value;
    } else if (field.type === 'number' || field.type === 'range') {
      const numberValue = Number(value);
      if (!Number.isFinite(numberValue)
        || (field.min !== undefined && numberValue < field.min)
        || (field.max !== undefined && numberValue > field.max)) {
        return res.status(400).json({ error: `${key} is outside its allowed range.` });
      }
      normalizedValues[key] = numberValue;
    } else {
      if (typeof value !== 'string' || /[\r\n]/.test(value) || value.length > 256) {
        return res.status(400).json({ error: `${key} must be a single line of at most 256 characters.` });
      }
      normalizedValues[key] = value;
    }
  }

  try {
    const raw = fs.readFileSync(fullPath, 'utf8');
    if (mod.format === 'yaml') {
      const doc = YAML.parseDocument(raw);
      Object.entries(normalizedValues).forEach(([key, val]) => {
        const keys = key.split('.');
        doc.setIn(keys, val);
      });
      fs.writeFileSync(fullPath, doc.toString(), 'utf8');
    } else {
      let content = raw;
      Object.entries(normalizedValues).forEach(([key, val]) => {
        const regex = new RegExp(`^${key}=.*$`, 'm');
        if (regex.test(content)) {
          content = content.replace(regex, () => `${key}=${val}`);
        } else {
          content += `\n${key}=${val}`;
        }
      });
      fs.writeFileSync(fullPath, content, 'utf8');
    }
    res.json({ success: true, message: `Configuration for ${mod.name} saved! Applies on reload or restart.` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save config: ' + err.message });
  }
});

app.get('/api/plugin-configs/files', requireAuth, (req, res) => {
  try {
    const pluginsDir = getPluginsDir(getServerContext(req));
    const files = [];
    function scanDir(d, depth = 0) {
      if (depth > 3 || !fs.existsSync(d)) return;
      const entries = fs.readdirSync(d, { withFileTypes: true });
      for (const ent of entries) {
        if (ent.name.startsWith('.')) continue;
        const full = path.join(d, ent.name);
        if (ent.isDirectory()) {
          scanDir(full, depth + 1);
        } else if (['.yml', '.yaml', '.properties', '.json', '.toml', '.txt'].some(ext => ent.name.endsWith(ext))) {
          files.push(path.relative(pluginsDir, full).replace(/\\/g, '/'));
        }
      }
    }
    scanDir(pluginsDir);
    res.json({ files: files.sort() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/plugin-configs/file', requireAuth, (req, res) => {
  const pluginsDir = getPluginsDir(getServerContext(req));
  const rel = req.query.file || req.query.path;
  if (!rel || typeof rel !== 'string') return res.status(400).json({ error: 'Invalid file path' });
  const cleanRel = rel.replace(/\0/g, '');
  if (!['.yml', '.yaml', '.properties', '.json', '.toml', '.txt'].includes(path.extname(cleanRel).toLowerCase())) {
    return res.status(400).json({ error: 'Only plugin configuration files can be opened.' });
  }
  let full;
  try { full = resolveSafePath(cleanRel, pluginsDir); }
  catch (err) { return res.status(403).json({ error: err.message }); }
  if (!fs.existsSync(full)) return res.status(404).json({ error: 'File not found' });
  res.json({ file: rel, content: fs.readFileSync(full, 'utf8') });
});

app.post('/api/plugin-configs/file', requireAuth, (req, res) => {
  const pluginsDir = getPluginsDir(getServerContext(req));
  const { file, path: p, content } = req.body || {};
  const targetRel = file || p;
  if (!targetRel || typeof targetRel !== 'string') return res.status(400).json({ error: 'Invalid file path' });
  const cleanRel = targetRel.replace(/\0/g, '');
  if (!['.yml', '.yaml', '.properties', '.json', '.toml', '.txt'].includes(path.extname(cleanRel).toLowerCase())) {
    return res.status(400).json({ error: 'Only plugin configuration files can be saved.' });
  }
  let full;
  try { full = resolveSafePath(cleanRel, pluginsDir); }
  catch (err) { return res.status(403).json({ error: err.message }); }
  if (!fs.existsSync(full)) return res.status(404).json({ error: 'File not found' });
  if (typeof content !== 'string' || content.length > 5 * 1024 * 1024) {
    return res.status(400).json({ error: 'Config content must be text no larger than 5MB.' });
  }
  fs.writeFileSync(full, content, 'utf8');
  res.json({ success: true, message: `Successfully saved ${targetRel}` });
});

require('./hardware-logs')(app, { requireAuth, getServerContext, getServerDir, getServersRegistry, getMemoryAllocation, resolveSafePath, isMinecraftRunning });

require('./config-fields')(app, { requireAuth, getServerContext, getPluginsDir, resolveSafePath });
accounts.register(app, requireAuth);
require('./file-copy')(app, { requireAuth, getServerContext, getServerDir, resolveSafePath });
app.post('/api/server/domain', requireAuth, async (req, res) => {
  const server = getServerContext(req);
  const result = await provisionNamecomDns({ subdomain: server.subdomain, port: server.port });
  if (!result.success) return res.status(502).json({ error: result.errors?.join(' ') || result.warning });
  res.json(result);
});

// Fallback to client
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[AtherPanel] Running on http://127.0.0.1:${PORT}`);
});
