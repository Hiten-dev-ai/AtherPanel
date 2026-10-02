"""Add the Hono module without replacing unrelated VPS backend changes."""
from pathlib import Path
import sys,re
p=Path(sys.argv[1]);text=p.read_text(encoding='utf-8')
line="require('./ui/dist-server/operations.cjs')(app, { panelDir: __dirname, accounts, requireAuth, getServerContext, getServerDir, getBackupDir, getServersRegistry, saveServersRegistry, getMemoryAllocation, resolveSafePath, isBlockedPath, isMinecraftRunning, executeRcon, getSoftwareState, saveSoftwareState, acquireLock, releaseLock, isValidJarBuffer, loadInstalledIndex, provisionNamecomDns, sendPushNotification });"
for name in ['accounts','loadInstalledIndex','getMemoryAllocation','provisionNamecomDns']:
 if name not in text:raise SystemExit(f'Missing required backend adapter: {name}')
marker="require('./ui/dist-server/operations.cjs')"
if marker in text:
 lines=text.splitlines();lines=[line if marker in value else value for value in lines];text='\n'.join(lines)+'\n'
else:
 anchor="app.post('/api/auth/login',"
 if text.count(anchor)!=1:raise SystemExit('Could not locate a unique login route for the adapter.')
 text=text.replace(anchor,line+'\n\n'+anchor,1)
if 'createStore(session,' not in text:
 text=text.replace("    name: 'athergrid_panel_sid',", "    name: 'athergrid_panel_sid',\n    store: require('./ui/dist-server/session-store.cjs').createStore(session, path.join(__dirname, 'data', 'sessions')),\n    rolling: true,")
 text=text.replace('    secret: SESSION_SECRET,', "    secret: require('./ui/dist-server/session-store.cjs').persistentSecret(path.join(__dirname, 'data'), process.env.SESSION_SECRET),")
 text=text.replace("app.use(express.static(path.join(__dirname, 'public')));", "app.use((req, res, next) => { const user = accounts.current(req); if (user) require('./ui/dist-server/session-store.cjs').applySessionPolicy(req, user); next(); });\n\napp.use(express.static(path.join(__dirname, 'public')));")
 text=text.replace('      req.session.cookie.maxAge = rememberMe === false ? null : 7 * 24 * 60 * 60 * 1000;', "      req.session.rememberMe = rememberMe !== false;\n      require('./ui/dist-server/session-store.cjs').applySessionPolicy(req, account);")
 text=text.replace('maxAge: 7 * 24 * 60 * 60 * 1000, // Exactly 1 week session timeout', 'maxAge: 400 * 24 * 60 * 60 * 1000, // Remembered lifetime is configured per account')
p.write_text(text,encoding='utf-8')
accounts=p.with_name('accounts.js')
if accounts.exists():
 text=accounts.read_text(encoding='utf-8')
 if 'sessionTimeoutDays: 0' not in text:
  text=text.replace("const prefs = { theme: 'dark',", "const prefs = { sessionTimeoutDays: 0, theme: 'dark',")
  text=text.replace("    if (!['dark', 'light', 'system'].includes(prefs.theme)","    if (!Number.isInteger(prefs.sessionTimeoutDays) || prefs.sessionTimeoutDays < 0 || prefs.sessionTimeoutDays > 3650) throw new Error('Session timeout must be 0 to 3650 days.');\n    if (!['dark', 'light', 'system'].includes(prefs.theme)")
  accounts.write_text(text,encoding='utf-8')
