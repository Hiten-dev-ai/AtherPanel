// AtherPanel Controller
let activeServerId = localStorage.getItem('active_server_id') || 'athergrid-main';
let activeTabId = 'tab-servers';
let allServersList = [];
let currentServerInfo = null;
let appUiInitialized = false;

// Global fetch wrapper to automatically scope API calls with X-Server-Id
const _rawFetch = window.fetch;
window.fetch = async function(url, options = {}) {
  const requestUrl = new URL(url instanceof Request ? url.url : url, window.location.href);
  const isApi = requestUrl.origin === window.location.origin && requestUrl.pathname.startsWith('/api/');
  const requestedServer = activeServerId;
  if (isApi) {
    options = options || {};
    options.headers = options.headers || {};
    if (options.headers instanceof Headers) {
      if (!options.headers.has('X-Server-Id') && activeServerId) {
        options.headers.set('X-Server-Id', activeServerId);
      }
    } else if (Array.isArray(options.headers)) {
      if (!options.headers.some(([k]) => k.toLowerCase() === 'x-server-id') && activeServerId) {
        options.headers.push(['X-Server-Id', activeServerId]);
      }
    } else {
      if (!options.headers['X-Server-Id'] && !options.headers['x-server-id'] && activeServerId) {
        options.headers['X-Server-Id'] = activeServerId;
      }
    }
  }
  const response = await _rawFetch.call(window, url, options);
  if (isApi && response.status === 401 && !requestUrl.pathname.startsWith('/api/auth/')) showLogin();
  const globalRoute = /^\/api\/(servers|auth|push|account|users)(\/|$)/.test(requestUrl.pathname);
  if (isApi && !globalRoute) {
    const readJson = response.json.bind(response);
    response.json = async () => {
      const data = await readJson();
      if (requestedServer !== activeServerId) throw new DOMException('Server changed; old response discarded.', 'AbortError');
      return data;
    };
  }
  return response;
};

let sseSource = null;
let currentPath = '';
let currentEditingFile = '';
const cmdHistory = [];
let cmdHistoryIndex = -1;

// PWA & Web Push
let swRegistration = null;
let isPushSubscribed = false;
let deferredPwaPrompt = null;

// Elements
const loginOverlay = document.getElementById('login-overlay');
const loginForm = document.getElementById('login-form');
const loginError = document.getElementById('login-error');
const appLayout = document.getElementById('app');
const togglePwdBtn = document.getElementById('toggle-pwd-btn');
const pwdInput = document.getElementById('password');
const eyeIcon = document.getElementById('eye-icon');
const btnLogout = document.getElementById('btn-logout');

// Metrics
const valCpu = document.getElementById('val-cpu');
const cpuBar = document.getElementById('cpu-bar');
const valRam = document.getElementById('val-ram');
const ramBar = document.getElementById('ram-bar');
const valPlayers = document.getElementById('val-players');
const topStatusPill = document.getElementById('top-status-pill');
const topStatusText = document.getElementById('top-status-text');

// Controls
const btnRestart = document.getElementById('btn-restart');
const btnStop = document.getElementById('btn-stop');
const btnStart = document.getElementById('btn-start');

// Console
const consoleLogs = document.getElementById('console-logs');
const consoleForm = document.getElementById('console-form');
const consoleInput = document.getElementById('console-input');
const autoscrollChk = document.getElementById('autoscroll-chk');
const clearConsoleBtn = document.getElementById('clear-console-btn');

// File Manager & Modals
const editorModal = document.getElementById('editor-modal');
const editorTextarea = document.getElementById('editor-textarea');
const editorFilename = document.getElementById('editor-filename');
const btnEditorSave = document.getElementById('btn-editor-save');
const btnEditorClose = document.getElementById('btn-editor-close');

const createModal = document.getElementById('create-modal');
const createItemName = document.getElementById('create-item-name');
const btnCreateClose = document.getElementById('btn-create-close');
const btnCreateConfirm = document.getElementById('btn-create-confirm');
let createItemType = 'file';

// Toast
let toastTimer;
function showToast(message, duration = 3000) {
  const toast = document.getElementById('toast');
  clearTimeout(toastTimer);
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.textContent = message;
  toast.classList.remove('hidden');
  toastTimer = setTimeout(() => {
    toast.classList.add('hidden');
  }, duration);
}

// -------------------------------------------------------------
// PWA Installation (Mobile First-Time Only)
// -------------------------------------------------------------
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPwaPrompt = e;

  const alreadyDismissed = localStorage.getItem('pwa_prompt_dismissed');
  const isMobile = window.matchMedia('(max-width: 768px)').matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches;

  if (!alreadyDismissed && isMobile && !isStandalone) {
    const banner = document.getElementById('pwa-install-banner');
    if (banner) banner.classList.remove('hidden');
  }
});

document.getElementById('btn-pwa-dismiss')?.addEventListener('click', () => {
  localStorage.setItem('pwa_prompt_dismissed', 'true');
  document.getElementById('pwa-install-banner')?.classList.add('hidden');
});

document.getElementById('btn-pwa-install')?.addEventListener('click', async () => {
  const banner = document.getElementById('pwa-install-banner');
  if (banner) banner.classList.add('hidden');
  localStorage.setItem('pwa_prompt_dismissed', 'true');

  if (deferredPwaPrompt) {
    deferredPwaPrompt.prompt();
    const { outcome } = await deferredPwaPrompt.userChoice;
    if (outcome === 'accepted') {
      showToast('AtherPanel installed!');
    }
    deferredPwaPrompt = null;
  }
});

// -------------------------------------------------------------
// Web Push Notifications
// -------------------------------------------------------------
async function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    try {
      swRegistration = await navigator.serviceWorker.register('/sw.js');
      const subscription = swRegistration.pushManager ? await swRegistration.pushManager.getSubscription() : null;
      isPushSubscribed = Boolean(subscription);
      updatePushBtnUI();
    } catch (_) {}
  }
}

function updatePushBtnUI() {
  const btn = document.getElementById('btn-push-toggle');
  const label = document.getElementById('push-label');
  if (!btn || !label) return;
  if (isPushSubscribed) {
    btn.classList.add('active');
    label.textContent = 'Alerts Active';
  } else {
    btn.classList.remove('active');
    label.textContent = 'Notifications';
  }
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/\-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

document.getElementById('btn-push-toggle')?.addEventListener('click', async () => {
  if (!swRegistration) {
    showToast('Push not supported in this browser.');
    return;
  }

  if (isPushSubscribed) {
    showToast('Sending test notification...');
    await fetch('/api/push/test', { method: 'POST' });
    return;
  }

  try {
    const keyRes = await fetch('/api/push/key');
    const { publicKey } = await keyRes.json();
    const convertedVapidKey = urlBase64ToUint8Array(publicKey);

    const subscription = await swRegistration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: convertedVapidKey,
    });

    await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(subscription),
    });

    isPushSubscribed = true;
    updatePushBtnUI();
    showToast('Push notifications enabled!');
    fetch('/api/push/test', { method: 'POST' });
  } catch (err) {
    showToast('Notification permission denied: ' + err.message);
  }
});

// -------------------------------------------------------------
// Authentication
// -------------------------------------------------------------
async function checkAuth() {
  try {
    const res = await fetch('/api/auth/status');
    const data = await res.json();
    if (data.authenticated) {
      document.getElementById('user-display').textContent = data.username || 'User';
      showApp();
    } else {
      showLogin();
    }
  } catch (_) {
    showLogin();
  }
}

function showLogin() {
  loginOverlay.classList.remove('hidden');
  appLayout.classList.add('hidden');
  if (statusInterval) {
    clearInterval(statusInterval);
    statusInterval = null;
  }
  if (sseSource) {
    sseSource.close();
    sseSource = null;
  }
}

async function showApp() {
  loginOverlay.classList.add('hidden');
  appLayout.classList.remove('hidden');
  await loadServers();
  registerServiceWorker();
  if (!appUiInitialized) {
    initServerCreateWizard();
    setupSoftwareVersionControl();
    setupJarUpload();
    appUiInitialized = true;
  }
  navigateToTab('tab-servers');
  window.loadAccount?.();
}

togglePwdBtn.addEventListener('click', () => {
  if (pwdInput.type === 'password') {
    pwdInput.type = 'text';
    eyeIcon.innerHTML = `
      <path d="m2 2 20 20"/>
      <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/>
      <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/>
      <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/>
    `;
  } else {
    pwdInput.type = 'password';
    eyeIcon.innerHTML = `
      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/>
      <circle cx="12" cy="12" r="3"/>
    `;
  }
});

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  loginError.classList.add('hidden');
  const loginBtn = document.getElementById('login-btn');
  const originalText = loginBtn ? loginBtn.textContent : 'Sign In';
  if (loginBtn) {
    loginBtn.disabled = true;
    loginBtn.textContent = 'Signing in...';
  }

  const username = document.getElementById('username').value.trim();
  const password = pwdInput.value;
  const rememberMe = document.getElementById('remember-me')?.checked !== false;

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, rememberMe }),
    });

    const data = await res.json();
    if (res.ok && data.success) {
      document.getElementById('user-display').textContent = data.username;
      showApp();
    } else {
      loginError.textContent = data.error || 'Invalid credentials.';
      loginError.classList.remove('hidden');
    }
  } catch (err) {
    loginError.textContent = 'Connection error: ' + err.message;
    loginError.classList.remove('hidden');
  } finally {
    if (loginBtn) {
      loginBtn.disabled = false;
      loginBtn.textContent = originalText;
    }
  }
});

// Fixed Prominent Logout Handler
btnLogout.addEventListener('click', async (e) => {
  e.preventDefault();
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
  } catch (_) {}
  showLogin();
  showToast('Logged out successfully.');
});

// -------------------------------------------------------------
// Navigation Tabs
// -------------------------------------------------------------
const sidebarBackdrop = document.getElementById('sidebar-backdrop');
const mobileSidebarClose = document.getElementById('mobile-sidebar-close');
const sidebarEl = document.getElementById('sidebar');
const workspaceEl = document.querySelector('.workspace');
const mobileSidebarToggle = document.getElementById('mobile-sidebar-toggle');
const mobileViewport = () => window.matchMedia('(max-width: 768px)').matches;

function openSidebar() {
  if (sidebarEl) sidebarEl.classList.add('open');
  if (sidebarBackdrop) sidebarBackdrop.classList.add('active');
  if (mobileViewport()) {
    workspaceEl?.setAttribute('inert', '');
    document.body.classList.add('mobile-sidebar-open');
  }
  mobileSidebarToggle?.setAttribute('aria-expanded', 'true');
  mobileSidebarClose?.focus();
}

function closeSidebar(restoreFocus = false) {
  if (sidebarEl) sidebarEl.classList.remove('open');
  if (sidebarBackdrop) sidebarBackdrop.classList.remove('active');
  workspaceEl?.removeAttribute('inert');
  document.body.classList.remove('mobile-sidebar-open');
  mobileSidebarToggle?.setAttribute('aria-expanded', 'false');
  if (restoreFocus && mobileViewport()) mobileSidebarToggle?.focus();
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && sidebarEl?.classList.contains('open')) {
    closeSidebar(true);
    return;
  }
  if (event.key === 'Tab' && mobileViewport() && sidebarEl?.classList.contains('open')) {
    const focusable = [...sidebarEl.querySelectorAll('button:not([disabled]),a[href],input:not([disabled])')];
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
});

document.querySelectorAll('.nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeTabId = btn.dataset.tab || 'tab-servers';
    document.body.classList.toggle('server-selection', activeTabId === 'tab-servers');
    localStorage.setItem('active_tab_id', activeTabId);
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-pane').forEach((p) => p.classList.remove('active'));

    btn.classList.add('active');
    const target = document.getElementById(btn.dataset.tab);
    if (target) target.classList.add('active');
    document.querySelectorAll('.nav-btn').forEach(item => {
      if (item === btn) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });
    syncMobileNavigation(activeTabId);
    document.querySelector('.content-scroll')?.scrollTo({ top: 0 });

    closeSidebar(mobileViewport());

    if (btn.dataset.tab === 'tab-servers') {
      loadServers();
      if (sseSource) { sseSource.close(); sseSource = null; }
      if (statusInterval) { clearInterval(statusInterval); statusInterval = null; }
    }
    if (btn.dataset.tab === 'tab-hardware') loadHardware();
    if (btn.dataset.tab === 'tab-logs') loadLogArchive();
    if (btn.dataset.tab === 'tab-files') loadFiles(currentPath);
    if (btn.dataset.tab === 'tab-players') loadPlayers();
    if (btn.dataset.tab === 'tab-ports') loadPorts();
    if (btn.dataset.tab === 'tab-worlds') loadWorlds();
    if (btn.dataset.tab === 'tab-software') loadSoftware();
    if (btn.dataset.tab === 'tab-plugins') {
      ['plugin-search-input', 'mod-search-input'].forEach(id => {
        const input = document.getElementById(id);
        if (input) input.value = '';
      });
      refreshActiveEcosystem();
    }
    if (btn.dataset.tab === 'tab-plugin-configs') loadPluginModules();
    if (btn.dataset.tab === 'tab-backups') loadBackups();
    if (btn.dataset.tab === 'tab-properties') loadProperties();
  });
});

// Navigation helper
function navigateToTab(tabId) {
  const btn = document.querySelector(`.nav-btn[data-tab="${tabId}"]`);
  if (btn) btn.click();
}
window.navigateToTab = navigateToTab;

mobileSidebarToggle?.addEventListener('click', () => {
  if (sidebarEl && sidebarEl.classList.contains('open')) {
    closeSidebar(true);
  } else {
    openSidebar();
  }
});

sidebarBackdrop?.addEventListener('click', () => closeSidebar(true));
mobileSidebarClose?.addEventListener('click', () => closeSidebar(true));

// -------------------------------------------------------------
// Status & Power Controls
// -------------------------------------------------------------
let statusInterval = null;

// Modern In-App Confirmation Modal
function showConfirmModal({ title = 'Confirm Operation', message = 'Are you sure you want to proceed?', submsg = '', confirmText = 'Confirm', isDanger = true }) {
  return new Promise((resolve) => {
    const modal = document.getElementById('confirm-modal');
    const titleEl = document.getElementById('confirm-modal-title');
    const msgEl = document.getElementById('confirm-modal-msg');
    const submsgEl = document.getElementById('confirm-modal-submsg');
    const proceedBtn = document.getElementById('btn-confirm-proceed');
    const cancelBtn = document.getElementById('btn-confirm-cancel');
    const closeBtn = document.getElementById('btn-confirm-modal-close');
    const iconBubble = document.getElementById('confirm-icon-bubble');

    if (!modal || !proceedBtn || !cancelBtn) {
      resolve(window.confirm(`${message}\n\n${submsg}`));
      return;
    }

    if (titleEl) titleEl.textContent = title;
    if (msgEl) msgEl.textContent = message;
    if (submsgEl) {
      submsgEl.textContent = submsg;
      submsgEl.style.display = submsg ? 'block' : 'none';
    }

    proceedBtn.textContent = confirmText;
    if (isDanger) {
      proceedBtn.className = 'btn-danger-sm';
      if (iconBubble) iconBubble.className = 'confirm-icon-bubble danger';
    } else {
      proceedBtn.className = 'btn-primary-sm';
      if (iconBubble) iconBubble.className = 'confirm-icon-bubble primary';
    }

    modal.classList.remove('hidden');
    let settled = false;

    function cleanup(result) {
      if (settled) return;
      settled = true;
      modal.classList.add('hidden');
      proceedBtn.removeEventListener('click', onConfirm);
      cancelBtn.removeEventListener('click', onCancel);
      closeBtn?.removeEventListener('click', onCancel);
      modal.removeEventListener('click', onBackdrop);
      window.removeEventListener('keydown', onKeyDown);
      resolve(result);
    }

    function onConfirm() { cleanup(true); }
    function onCancel() { cleanup(false); }
    function onBackdrop(event) {
      if (event.target === modal) onCancel();
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
      }
    }

    proceedBtn.addEventListener('click', onConfirm, { once: true });
    cancelBtn.addEventListener('click', onCancel, { once: true });
    closeBtn?.addEventListener('click', onCancel, { once: true });
    modal.addEventListener('click', onBackdrop);
    window.addEventListener('keydown', onKeyDown);
  });
}
window.showConfirmModal = showConfirmModal;

function formatUptime(seconds) {
  if (!seconds || seconds <= 0) return 'Just started';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

async function fetchStatus() {
  try {
    const res = await fetch('/api/server/status');
    if (!res.ok) {
      if (res.status === 401) showLogin();
      return;
    }
    const data = await res.json();
    if (data.server) {
      currentServerInfo = { ...(currentServerInfo || {}), ...data.server };
      syncHeroServerDetails(currentServerInfo);
    }

    const heroBeacon = document.getElementById('hero-beacon');
    const heroStatusPill = document.getElementById('hero-status-pill');
    const heroStatusText = document.getElementById('hero-status-text');
    const heroUptime = document.getElementById('hero-uptime');
    const heroBtnStart = document.getElementById('hero-btn-start');
    const heroBtnRestart = document.getElementById('hero-btn-restart');
    const heroBtnStop = document.getElementById('hero-btn-stop');

    if (data.isOnline) {
      if (topStatusPill) topStatusPill.className = 'status-indicator online';
      if (topStatusText) topStatusText.textContent = 'ONLINE';
      if (btnStart) btnStart.classList.add('hidden');
      if (btnStop) btnStop.classList.remove('hidden');
      if (btnRestart) btnRestart.classList.remove('hidden');

      if (heroBeacon) heroBeacon.className = 'hero-beacon online';
      if (heroStatusPill) heroStatusPill.className = 'hero-status-pill online';
      if (heroStatusText) heroStatusText.textContent = 'ONLINE';
      if (heroBtnStart) heroBtnStart.classList.add('hidden');
      if (heroBtnRestart) heroBtnRestart.classList.remove('hidden');
      if (heroBtnStop) heroBtnStop.classList.remove('hidden');

      if (heroUptime) {
        const etimes = data.processStats?.etimes || 0;
        heroUptime.textContent = etimes > 0 ? formatUptime(etimes) : 'Active';
      }
    } else {
      if (topStatusPill) topStatusPill.className = 'status-indicator offline';
      if (topStatusText) topStatusText.textContent = 'OFFLINE';
      if (btnStart) btnStart.classList.remove('hidden');
      if (btnStop) btnStop.classList.add('hidden');
      if (btnRestart) btnRestart.classList.add('hidden');

      if (heroBeacon) heroBeacon.className = 'hero-beacon offline';
      if (heroStatusPill) heroStatusPill.className = 'hero-status-pill offline';
      if (heroStatusText) heroStatusText.textContent = 'OFFLINE';
      if (heroBtnStart) heroBtnStart.classList.remove('hidden');
      if (heroBtnRestart) heroBtnRestart.classList.add('hidden');
      if (heroBtnStop) heroBtnStop.classList.add('hidden');

      if (heroUptime) heroUptime.textContent = 'Offline';
    }

    // CPU Metrics
    const cpuVal = data.processStats ? data.processStats.cpu.toFixed(1) : '0.0';
    if (valCpu) valCpu.textContent = `${cpuVal}%`;
    if (cpuBar) cpuBar.style.width = `${Math.min(parseFloat(cpuVal), 100)}%`;
    const cpuBadge = document.getElementById('cpu-health-badge');
    if (cpuBadge) {
      const c = parseFloat(cpuVal);
      if (c > 85) {
        cpuBadge.textContent = 'Critical';
        cpuBadge.className = 'metric-badge badge-danger';
      } else if (c > 60) {
        cpuBadge.textContent = 'High';
        cpuBadge.className = 'metric-badge badge-warning';
      } else {
        cpuBadge.textContent = 'Normal';
        cpuBadge.className = 'metric-badge';
      }
    }
    const pidText = document.getElementById('val-pid-text');
    if (pidText) {
      pidText.textContent = data.processStats?.pid ? `PID: ${data.processStats.pid}` : 'Process Inactive';
    }

    // RAM Metrics
    if (data.memory && data.memory.total > 0) {
      if (valRam) valRam.textContent = `${data.memory.used} / ${data.memory.total} MB`;
      const ramPercent = Math.round((data.memory.used / data.memory.total) * 100);
      const ramPctEl = document.getElementById('val-ram-pct');
      if (ramPctEl) ramPctEl.textContent = `${ramPercent}%`;
      if (ramBar) ramBar.style.width = `${ramPercent}%`;

      const ramBadge = document.getElementById('ram-health-badge');
      if (ramBadge) {
        if (ramPercent > 90) {
          ramBadge.textContent = 'Warning';
          ramBadge.className = 'metric-badge badge-danger';
        } else if (ramPercent > 75) {
          ramBadge.textContent = 'Elevated';
          ramBadge.className = 'metric-badge badge-warning';
        } else {
          ramBadge.textContent = 'Healthy';
          ramBadge.className = 'metric-badge badge-success';
        }
      }
    }

    if (data.host) {
      const hostEl = document.getElementById('server-host');
      if (hostEl) hostEl.textContent = data.host;
      const chipHostEl = document.querySelector('#hero-copy-ip .chip-ip');
      const chipPortEl = document.querySelector('#hero-copy-ip .chip-port');
      if (chipHostEl) chipHostEl.textContent = data.host;
      if (chipPortEl) chipPortEl.textContent = `:${data.port || currentServerInfo?.port || 25566}`;
    }
    const voiceChip = document.getElementById('hero-voice-chip');
    const voiceLabel = document.getElementById('hero-voice-label');
    const voiceStatus = data.voiceChat;
    if (voiceChip) voiceChip.classList.toggle('hidden', !voiceStatus?.enabled);
    if (voiceLabel && voiceStatus?.enabled) voiceLabel.textContent = `Voice: ${voiceStatus.port} UDP`;
  } catch (_) {}
}

function startStatusPolling() {
  if (statusInterval) clearInterval(statusInterval);
  statusInterval = setInterval(fetchStatus, 4000);
}

let powerActionPending = false;
async function triggerPower(action) {
  if (powerActionPending) return;
  const isStart = action === 'start';
  const activeCore = `${currentServerInfo?.software || 'Minecraft'} ${currentServerInfo?.version || ''}`.trim();
  const confirmed = await showConfirmModal({
    title: isStart ? 'Start Minecraft Server' : `${action.charAt(0).toUpperCase() + action.slice(1)} Minecraft Server`,
    message: isStart
      ? `Boot up ${activeCore} realm?`
      : `Are you sure you want to ${action.toUpperCase()} the Minecraft server?`,
    submsg: isStart
      ? `Java process will be initialized with Aikar flags and ${currentMemoryAllocation?.currentMaxMb ? `${formatRamMb(currentMemoryAllocation.currentMaxMb)} max heap` : 'the configured heap allocation'}.`
      : 'Active players will be notified and all chunk data will be flushed to disk via save-all.',
    confirmText: isStart ? 'Start Server' : `${action.charAt(0).toUpperCase() + action.slice(1)} Server`,
    isDanger: action !== 'start'
  });

  if (!confirmed || powerActionPending) return;
  powerActionPending = true;

  const allPowerBtns = [
    btnRestart, btnStop, btnStart,
    document.getElementById('hero-btn-start'),
    document.getElementById('hero-btn-restart'),
    document.getElementById('hero-btn-stop')
  ].filter(Boolean);

  allPowerBtns.forEach(b => { b.disabled = true; });
  showToast(`Server ${action} dispatched...`);

  try {
    const res = await fetch('/api/server/power', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || `Command ${action} sent.`);
      setTimeout(fetchStatus, 2000);
    } else {
      showToast('Error: ' + (data.error || 'Operation failed'));
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  } finally {
    powerActionPending = false;
    allPowerBtns.forEach(b => { b.disabled = false; });
  }
}
window.triggerPower = triggerPower;

btnRestart?.addEventListener('click', () => triggerPower('restart'));
btnStop?.addEventListener('click', () => triggerPower('stop'));
btnStart?.addEventListener('click', () => triggerPower('start'));

document.getElementById('hero-btn-restart')?.addEventListener('click', () => triggerPower('restart'));
document.getElementById('hero-btn-stop')?.addEventListener('click', () => triggerPower('stop'));
document.getElementById('hero-btn-start')?.addEventListener('click', () => triggerPower('start'));

// 1-Click Clipboard Copy with Feedback
function getServerAddress(includePort = true) {
  const server = currentServerInfo || allServersList.find(s => s.id === activeServerId);
  const host = server?.domain || (server?.subdomain ? `${server.subdomain}.athergrid.dev` : 'play.athergrid.dev');
  const port = server?.port || 25566;
  return includePort ? `${host}:${port}` : host;
}

function copyServerAddress(eventOrElement, text) {
  eventOrElement?.preventDefault?.();
  const target = eventOrElement?.currentTarget || (eventOrElement?.nodeType === 1 ? eventOrElement : null);
  const address = text || getServerAddress();
  const copied = navigator.clipboard?.writeText
    ? navigator.clipboard.writeText(address)
    : Promise.reject(new Error('Clipboard API unavailable'));

  copied.then(() => {
    showToast('Server address copied to clipboard!');
    target?.classList.add('copied');
    setTimeout(() => target?.classList.remove('copied'), 2000);
  }).catch(() => {
    showToast('Address: ' + address);
  });
}
window.copyServerAddress = copyServerAddress;

function syncHeroServerDetails(server) {
  if (!server) return;
  const host = server.domain || (server.subdomain ? `${server.subdomain}.athergrid.dev` : 'play.athergrid.dev');
  const port = server.port || 25566;
  const titleEl = document.querySelector('.hero-title');
  const engineEl = document.querySelector('.hero-engine-label');
  const chipHostEl = document.querySelector('#hero-copy-ip .chip-ip');
  const chipPortEl = document.querySelector('#hero-copy-ip .chip-port');
  const publicDomainEl = document.getElementById('network-public-domain');
  const srvRecordEl = document.getElementById('network-srv-record');
  const rconEndpointEl = document.getElementById('network-rcon-endpoint');
  if (titleEl) titleEl.textContent = server.name || 'AtherGrid Server';
  if (engineEl) engineEl.textContent = `${server.software || 'Minecraft'} ${server.version || ''}`.trim();
  if (chipHostEl) chipHostEl.textContent = host;
  if (chipPortEl) chipPortEl.textContent = `:${port}`;
  if (publicDomainEl) publicDomainEl.textContent = host;
  if (srvRecordEl) srvRecordEl.textContent = `_minecraft._tcp.${host} → ${port}`;
  if (rconEndpointEl) rconEndpointEl.textContent = `${server.rconHost || '127.0.0.1'}:${server.rconPort || 25575} (Loopback Secured)`;
}

document.getElementById('hero-copy-ip')?.addEventListener('click', copyServerAddress);

function copyTextToClipboard(text) {
  navigator.clipboard.writeText(text).then(() => {
    showToast('Copied to clipboard: ' + text);
  }).catch(() => {
    showToast(text);
  });
}
window.copyTextToClipboard = copyTextToClipboard;

// -------------------------------------------------------------
// Multi-Server Architecture & Instance Management
// -------------------------------------------------------------
async function loadServers() {
  try {
    const res = await fetch('/api/servers');
    if (!res.ok) return;
    const data = await res.json();
    allServersList = data.servers || [];

    let active = allServersList.find(s => s.id === activeServerId);
    if (!active && allServersList.length > 0) {
      active = allServersList.find(s => s.isDefault) || allServersList[0];
      activeServerId = active.id;
      localStorage.setItem('active_server_id', activeServerId);
    }
    currentServerInfo = active;

    const activeNameEl = document.getElementById('active-server-name');
    if (activeNameEl && active) {
      activeNameEl.textContent = active.name;
    }
    const hostEl = document.getElementById('server-host');
    if (hostEl && active) {
      hostEl.textContent = active.domain || `${active.subdomain}.athergrid.dev`;
    }
    syncHeroServerDetails(active);

    const countBadge = document.getElementById('servers-count-badge');
    if (countBadge) {
      countBadge.textContent = `${allServersList.length} Server${allServersList.length === 1 ? '' : 's'}`;
    }

    renderServerSwitcherDropdown();
    renderServersHub();
  } catch (err) {
    console.error('Failed to load servers:', err);
  }
}
window.loadServers = loadServers;

function renderServerSwitcherDropdown() {
  const dropdown = document.getElementById('server-switcher-dropdown');
  if (!dropdown) return;
  dropdown.innerHTML = '';

  allServersList.forEach(srv => {
    const item = document.createElement('div');
    item.className = `server-switch-item ${srv.id === activeServerId ? 'active' : ''}`;
    item.innerHTML = `
      <div style="display:flex; align-items:center; gap:8px;">
        <span class="status-indicator ${srv.isOnline ? 'online' : 'offline'}" style="width:7px; height:7px;"></span>
        <span>${escapeHtml(srv.name)}</span>
      </div>
      <span style="font-size:11px; opacity:0.6; font-family:var(--font-mono);">${srv.port}</span>
    `;
    item.addEventListener('click', () => {
      dropdown.classList.add('hidden');
      switchActiveServer(srv.id);
    });
    dropdown.appendChild(item);
  });
}

function renderServersHub() {
  const grid = document.getElementById('servers-list-grid');
  if (!grid) return;
  grid.innerHTML = '';

  if (allServersList.length === 0) {
    grid.innerHTML = '<div class="empty-state">No servers found. Provision a new server above.</div>';
    return;
  }

  allServersList.forEach(srv => {
    const isCur = srv.id === activeServerId;
    const card = document.createElement('div');
    card.className = `server-card ${isCur ? 'active-instance' : ''}`;

    const host = srv.domain || `${srv.subdomain}.athergrid.dev`;
    const memStr = Number.isFinite(srv.memory?.used) ? `${srv.memory.used} MB` : (srv.isOnline ? 'Unavailable' : 'Stopped');
    const playersStr = `${srv.playerCount || 0} / ${srv.maxPlayers || 20}`;

    card.innerHTML = `
      <div class="server-card-top">
        <div>
          <div class="server-card-title">${escapeHtml(srv.name)}</div>
          <div class="server-card-sub">${srv.software} ${srv.version}</div>
        </div>
        <div class="status-indicator ${srv.isOnline ? 'online' : 'offline'}" style="padding: 3px 8px; border-radius: 4px; font-size: 11px; font-weight: 700; border: 1px solid var(--border);">
          ${srv.isOnline ? 'ONLINE' : 'STOPPED'}
        </div>
      </div>

      <div class="hero-ip-chip" style="cursor:pointer;" onclick="copyTextToClipboard('${host}')" title="Click to copy host address">
        <span class="chip-dot"></span>
        <span class="chip-ip">${host}</span>
        <span class="chip-port">:${srv.port}</span>
      </div>

      <div class="server-card-actions">
        <button class="btn-primary-sm btn-manage" onclick="selectAndManageServer('${srv.id}')">
          <span>Open server</span>
        </button>
        ${!srv.isDefault ? `
          <button class="btn-secondary-sm text-danger" onclick="promptDeleteServer('${srv.id}', '${escapeHtml(srv.name)}')" title="Delete Server">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </button>
        ` : ''}
      </div>
    `;
    grid.appendChild(card);
  });
}

let serverSwitchPending = false;
async function switchActiveServer(serverId) {
  if (serverSwitchPending) return;
  if (activeServerId === serverId) return;
  serverSwitchPending = true;

  try {
    const res = await fetch('/api/servers/switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: serverId })
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Server switch failed');
    }
  } catch (err) {
    showToast('Server switch failed: ' + err.message);
    return;
  } finally {
    serverSwitchPending = false;
  }

  activeServerId = serverId;
  localStorage.setItem('active_server_id', activeServerId);
  currentServerInfo = allServersList.find(server => server.id === serverId) || null;
  currentMemoryAllocation = null;
  currentEditingFile = '';
  document.querySelectorAll('.modal-overlay').forEach(modal => modal.classList.add('hidden'));
  consoleLogs.replaceChildren();

  showToast(`Switched active server to ${allServersList.find(s => s.id === serverId)?.name || serverId}`);
  loadServers();
  fetchStatus();
  startConsoleStream();
  currentPath = '';
  loadFiles();
  loadPlayers();
  loadBackups();
  loadWorlds();
  loadProperties();
  loadPorts();
  loadSoftware();
  loadPlugins();
  loadMods();
  loadPluginModules();
}
window.switchActiveServer = switchActiveServer;

async function selectAndManageServer(serverId) {
  await switchActiveServer(serverId);
  if (activeServerId === serverId) {
    fetchStatus(); startStatusPolling(); startConsoleStream(); loadSoftware();
    navigateToTab('tab-dashboard');
  }
}
window.selectAndManageServer = selectAndManageServer;

async function promptDeleteServer(serverId, name) {
  const confirmed = await showConfirmModal({
    title: `Delete Server "${name}"`,
    message: `Are you sure you want to permanently delete "${name}"?`,
    submsg: 'All server files, worlds, and configs will be deleted. The systemd service will be stopped and removed.',
    confirmText: 'Delete Server',
    isDanger: true
  });
  if (!confirmed) return;

  try {
    showToast(`Deleting server ${name}...`);
    const res = await fetch(`/api/servers/${serverId}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to delete server');
    showToast(`Server "${name}" deleted successfully.`);
    if (activeServerId === serverId) {
      activeServerId = 'athergrid-main';
      localStorage.setItem('active_server_id', activeServerId);
    }
    loadServers();
  } catch (err) {
    showToast('Delete error: ' + err.message);
  }
}
window.promptDeleteServer = promptDeleteServer;

function initServerCreateWizard() {
  const openBtn = document.getElementById('btn-open-create-server');
  const modal = document.getElementById('server-create-modal');
  const closeBtn = document.getElementById('btn-create-server-close');
  const cancelBtn = document.getElementById('btn-create-srv-cancel');
  const form = document.getElementById('server-create-form');
  const nameInput = document.getElementById('create-srv-name');
  const subInput = document.getElementById('create-srv-subdomain');
  const statusBox = document.getElementById('create-srv-status');

  openBtn?.addEventListener('click', () => {
    form?.reset();
    if (statusBox) {
      statusBox.className = 'alert-box hidden';
      statusBox.innerHTML = '';
    }
    modal?.classList.remove('hidden');
  });

  function closeModal() {
    modal?.classList.add('hidden');
  }

  closeBtn?.addEventListener('click', closeModal);
  cancelBtn?.addEventListener('click', closeModal);

  nameInput?.addEventListener('input', () => {
    if (!subInput.dataset.touched) {
      subInput.value = nameInput.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    }
  });
  subInput?.addEventListener('input', () => {
    subInput.dataset.touched = 'true';
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('btn-create-srv-submit');
    if (submitBtn) submitBtn.disabled = true;

    const starterExtensions = Array.from(document.querySelectorAll('input[name="starter-ext"]:checked')).map(cb => cb.value);

    const payload = {
      name: nameInput.value.trim(),
      subdomain: subInput.value.trim(),
      software: document.getElementById('create-srv-software')?.value || 'Paper',
      version: document.getElementById('create-srv-version')?.value || '26.2',
      starterExtensions
    };

    if (statusBox) {
      statusBox.className = 'alert-box alert-info';
      statusBox.innerHTML = 'Provisioning directory, downloading software core, and configuring Name.com DNS in background... Please wait.';
    }

    try {
      const res = await fetch('/api/servers/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || 'Failed to create server');

      showToast(`Server "${payload.name}" provisioned successfully!`);
      if (data.extensions?.errors?.length) {
        showToast(`${data.extensions.errors.length} optional extension(s) could not be installed. Review the extension page after provisioning.`);
      }
      closeModal();
      activeServerId = data.server.id;
      localStorage.setItem('active_server_id', activeServerId);
      await loadServers();
      startConsoleStream();
      fetchStatus();
      navigateToTab('tab-dashboard');
    } catch (err) {
      if (statusBox) {
        statusBox.className = 'alert-box alert-danger';
        statusBox.textContent = `Creation failed: ${err.message}`;
      }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  const switcherBtn = document.getElementById('server-switcher-btn');
  const switcherDropdown = document.getElementById('server-switcher-dropdown');
  switcherBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    navigateToTab('tab-servers');
  });
  document.addEventListener('click', () => {
    switcherDropdown?.classList.add('hidden');
  });
}

// -------------------------------------------------------------
// Filtered Live Terminal Stream & Console Controls
// -------------------------------------------------------------
let currentLogLevelFilter = 'all';
let currentSearchQuery = '';
let totalLogLineCount = 0;

function cleanMinecraftLog(text) {
  if (!text) return '';
  return text
    .replace(/\x1b\[[0-9;]*m/g, '') // ANSI escapes
    .replace(/§[0-9a-fk-or]/gi, ''); // Minecraft format codes
}

function escapeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function parseAndFormatLogLine(rawText) {
  const text = cleanMinecraftLog(rawText);
  let lineType = 'info';
  if (/\[.*\/ERROR\]/i.test(text) || /exception/i.test(text) || /error/i.test(text)) {
    lineType = 'error';
  } else if (/\[.*\/WARN\]/i.test(text)) {
    lineType = 'warn';
  }

  // Regex to format standard Minecraft log lines: [HH:MM:SS LEVEL]: Message
  const match = text.match(/^(\[\d{2}:\d{2}:\d{2}\])\s+\[(.*?\/(INFO|WARN|ERROR))\]:\s*(.*)$/i);
  if (match) {
    const ts = match[1];
    const levelRaw = match[3].toUpperCase();
    const rest = match[4];
    const badgeClass = levelRaw === 'ERROR' ? 'log-badge-error' : (levelRaw === 'WARN' ? 'log-badge-warn' : 'log-badge-info');
    return {
      html: `<span class="log-ts">${escapeHtml(ts)}</span><span class="${badgeClass}">[${levelRaw}]</span> ${escapeHtml(rest)}`,
      type: lineType,
      rawText: text
    };
  }

  return {
    html: escapeHtml(text),
    type: lineType,
    rawText: text
  };
}

function applyConsoleFilters() {
  if (!consoleLogs) return;
  const items = consoleLogs.children;
  const q = currentSearchQuery.toLowerCase();
  for (let i = 0; i < items.length; i++) {
    const el = items[i];
    const lineText = (el.dataset.rawText || el.textContent || '').toLowerCase();
    const lineType = el.dataset.lineType || 'info';

    let matchLevel = (currentLogLevelFilter === 'all') || (lineType === currentLogLevelFilter);
    let matchQuery = !q || lineText.includes(q);

    if (matchLevel && matchQuery) {
      el.classList.remove('hidden-by-filter');
    } else {
      el.classList.add('hidden-by-filter');
    }
  }
}

function appendLogLine(text, className = '') {
  const line = document.createElement('div');
  const parsed = parseAndFormatLogLine(text);

  const finalType = className || parsed.type;
  line.className = `log-line ${finalType}`;
  line.dataset.lineType = finalType;
  line.dataset.rawText = parsed.rawText;

  if (className === 'cmd-out') {
    line.innerHTML = `<span class="prompt-host">&gt;</span> ${escapeHtml(text)}`;
  } else {
    line.innerHTML = parsed.html;
  }

  // Filter check
  const q = currentSearchQuery.toLowerCase();
  const matchLevel = (currentLogLevelFilter === 'all') || (finalType === currentLogLevelFilter);
  const matchQuery = !q || parsed.rawText.toLowerCase().includes(q);
  if (!matchLevel || !matchQuery) {
    line.classList.add('hidden-by-filter');
  }

  consoleLogs.appendChild(line);
  totalLogLineCount++;

  const lineCountEl = document.getElementById('console-line-count');
  if (lineCountEl) lineCountEl.textContent = `${totalLogLineCount} lines`;

  if (consoleLogs.children.length > 800) {
    consoleLogs.removeChild(consoleLogs.firstChild);
  }

  if (autoscrollChk && autoscrollChk.checked) {
    consoleLogs.scrollTop = consoleLogs.scrollHeight;
  }
}

function startConsoleStream() {
  if (sseSource) sseSource.close();
  const streamStatus = document.getElementById('console-stream-status');
  const streamText = document.getElementById('console-stream-text');
  if (streamText) streamText.textContent = 'CONNECTING';
  const setNotice = (message) => {
    let notice = consoleLogs.querySelector('[data-stream-notice]');
    if (!notice) {
      notice = document.createElement('div');
      notice.className = 'log-line info';
      notice.dataset.streamNotice = 'true';
      consoleLogs.appendChild(notice);
    }
    notice.textContent = message;
  };

  sseSource = new EventSource(`/api/console/stream?serverId=${encodeURIComponent(activeServerId)}`);

  sseSource.onopen = () => {
    if (streamStatus) streamStatus.className = 'status-indicator online console-stream-pill';
    if (streamText) streamText.textContent = 'STREAMING';
  };

  sseSource.onerror = () => {
    if (streamStatus) streamStatus.className = 'status-indicator offline console-stream-pill';
    if (streamText) streamText.textContent = 'RECONNECTING';
    setNotice('Log connection interrupted. Reconnecting automatically…');
  };

  sseSource.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      if (data.type === 'notice') { setNotice(data.message); return; }
      if (data.type === 'initial') {
        // Reconnect history replaces previous history instead of duplicating it.
        consoleLogs.replaceChildren();
        totalLogLineCount = 0;
        if (!data.lines?.some(line => line.trim())) setNotice('Connected. Waiting for server log entries.');
      }
      if (data.lines && Array.isArray(data.lines)) {
        if (data.lines.some(line => line.trim())) consoleLogs.querySelector('[data-stream-notice]')?.remove();
        data.lines.forEach((l) => appendLogLine(l));
      }
    } catch (_) {}
  };
}
document.getElementById('btn-console-reconnect')?.addEventListener('click', startConsoleStream);

clearConsoleBtn?.addEventListener('click', () => {
  consoleLogs.innerHTML = '';
  totalLogLineCount = 0;
  const lineCountEl = document.getElementById('console-line-count');
  if (lineCountEl) lineCountEl.textContent = '0 lines';
});

// Search input filter in Console
const consoleFilterInput = document.getElementById('console-filter-input');
const btnClearLogFilter = document.getElementById('btn-clear-log-filter');
consoleFilterInput?.addEventListener('input', (e) => {
  currentSearchQuery = e.target.value.trim();
  if (currentSearchQuery) {
    btnClearLogFilter?.classList.remove('hidden');
  } else {
    btnClearLogFilter?.classList.add('hidden');
  }
  applyConsoleFilters();
});

btnClearLogFilter?.addEventListener('click', () => {
  if (consoleFilterInput) consoleFilterInput.value = '';
  currentSearchQuery = '';
  btnClearLogFilter.classList.add('hidden');
  applyConsoleFilters();
});

// Level pills in Console
document.querySelectorAll('.level-pill').forEach((pill) => {
  pill.addEventListener('click', () => {
    document.querySelectorAll('.level-pill').forEach((p) => p.classList.remove('active'));
    pill.classList.add('active');
    currentLogLevelFilter = pill.dataset.level || 'all';
    applyConsoleFilters();
  });
});

// Export / Download console logs
document.getElementById('btn-download-logs')?.addEventListener('click', () => {
  if (!consoleLogs) return;
  const lines = Array.from(consoleLogs.children).map(c => c.dataset.rawText || c.textContent);
  if (lines.length === 0) {
    showToast('No logs to export.');
    return;
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `athergrid-console-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.log`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Console logs downloaded.');
});

consoleForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const cmd = consoleInput.value.trim().replace(/^\//, '');
  if (!cmd) return;

  const btnSend = document.getElementById('btn-send-cmd');
  if (btnSend) {
    btnSend.disabled = true;
    btnSend.innerHTML = `<span>Sending...</span>`;
  }

  cmdHistory.push(cmd);
  cmdHistoryIndex = cmdHistory.length;

  appendLogLine(cmd, 'cmd-out');
  consoleInput.value = '';

  try {
    const res = await fetch('/api/console/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: cmd }),
    });
    const data = await res.json();
    if (res.ok && data.output) {
      appendLogLine(data.output, 'cmd-out');
    } else if (data.error) {
      appendLogLine(`[Error] ${data.error}`, 'error');
    }
  } catch (err) {
    appendLogLine(`[Network Error] ${err.message}`, 'error');
  } finally {
    if (btnSend) {
      btnSend.disabled = false;
      btnSend.innerHTML = `<span>Send</span><kbd class="kbd-hint">↵</kbd>`;
    }
    consoleInput.focus();
  }
});

consoleInput?.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowUp') {
    if (cmdHistoryIndex > 0) {
      cmdHistoryIndex--;
      consoleInput.value = cmdHistory[cmdHistoryIndex] || '';
    }
    e.preventDefault();
  } else if (e.key === 'ArrowDown') {
    if (cmdHistoryIndex < cmdHistory.length - 1) {
      cmdHistoryIndex++;
      consoleInput.value = cmdHistory[cmdHistoryIndex] || '';
    } else {
      cmdHistoryIndex = cmdHistory.length;
      consoleInput.value = '';
    }
    e.preventDefault();
  }
});

document.querySelectorAll('.chip-action').forEach((chip) => {
  chip.addEventListener('click', () => {
    if (!consoleInput) return;
    consoleInput.value = `/${chip.dataset.cmd}`;
    consoleInput.focus();
  });
});

// -------------------------------------------------------------
// Clean File Manager & Code Editor
// -------------------------------------------------------------
function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

const SVG_ICONS = {
  folder: `<svg class="fm-icon icon-folder" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>`,
  yaml: `<svg class="fm-icon icon-yaml" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="12" y2="17"/></svg>`,
  json: `<svg class="fm-icon icon-json" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><circle cx="10" cy="13" r="1"/><circle cx="14" cy="13" r="1"/></svg>`,
  properties: `<svg class="fm-icon icon-properties" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
  jar: `<svg class="fm-icon icon-jar" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>`,
  doc: `<svg class="fm-icon icon-doc" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>`
};

function getFileIcon(item) {
  if (item.isDirectory) return SVG_ICONS.folder;
  const ext = (item.ext || '').toLowerCase();
  if (ext === '.yml' || ext === '.yaml') return SVG_ICONS.yaml;
  if (ext === '.json') return SVG_ICONS.json;
  if (ext === '.properties') return SVG_ICONS.properties;
  if (ext === '.jar') return SVG_ICONS.jar;
  return SVG_ICONS.doc;
}

let currentDirectoryItems = [];
let fmSearchQuery = '';

async function loadFiles(dirPath = '') {
  try {
    const res = await fetch(`/api/files/list?path=${encodeURIComponent(dirPath)}`);
    if (!res.ok) return;
    const data = await res.json();
    currentPath = data.currentPath || '';
    currentDirectoryItems = data.items || [];

    renderBreadcrumbs(currentPath);
    renderFilesTable();
  } catch (err) {
    console.error('File load error:', err);
  }
}
window.loadFiles = loadFiles;

function renderFilesTable() {
  const tbody = document.getElementById('fm-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  if (currentPath !== '') {
    const parentPath = currentPath.includes('/') ? currentPath.substring(0, currentPath.lastIndexOf('/')) : '';
    const trBack = document.createElement('tr');
    trBack.innerHTML = `
      <td></td>
      <td colspan="4">
        <div class="fm-link" onclick="loadFiles('${parentPath}')">
          ${SVG_ICONS.folder}
          <strong>.. (Parent Directory)</strong>
        </div>
      </td>
    `;
    tbody.appendChild(trBack);
  }

  const q = fmSearchQuery.toLowerCase();
  const filtered = currentDirectoryItems.filter(item => !q || item.name.toLowerCase().includes(q));

  let totalBytes = 0;
  let folderCount = 0;
  let fileCount = 0;

  currentDirectoryItems.forEach(item => {
    if (item.isDirectory) folderCount++;
    else {
      fileCount++;
      totalBytes += (item.sizeBytes || 0);
    }
  });

  const itemCountEl = document.getElementById('fm-item-count');
  if (itemCountEl) itemCountEl.textContent = `${currentDirectoryItems.length} items`;

  const footerStats = document.getElementById('fm-footer-stats');
  if (footerStats) {
    footerStats.innerHTML = `<span><strong>${folderCount}</strong> folders, <strong>${fileCount}</strong> files</span> <span>Total: <strong>${formatBytes(totalBytes)}</strong></span>`;
  }

  if (filtered.length === 0) {
    tbody.innerHTML += `<tr><td colspan="5" class="empty-state">${q ? `No matches found for "${escapeHtml(q)}"` : 'Empty directory'}</td></tr>`;
    return;
  }

  filtered.forEach((item) => {
    const itemRelPath = currentPath ? `${currentPath}/${item.name}` : item.name;
    const tr = document.createElement('tr');

    const icon = getFileIcon(item);
    const sizeStr = item.isDirectory ? '--' : formatBytes(item.sizeBytes);
    const dateStr = new Date(item.mtime).toLocaleString();
    const canEdit = !item.isDirectory && ['.yml', '.yaml', '.properties', '.json', '.txt', '.log', '.toml', '.conf'].includes((item.ext || '').toLowerCase());

    const clickAction = item.isDirectory
      ? `loadFiles('${itemRelPath}')`
      : (canEdit ? `openFileEditor('${itemRelPath}')` : '');

    tr.innerHTML = `
      <td>
        <input type="checkbox" class="fm-row-checkbox" data-path="${itemRelPath}" onchange="onFileCheckboxChange()">
      </td>
      <td>
        <div class="fm-link" onclick="${clickAction}">
          ${icon}
          <span>${escapeHtml(item.name)}</span>
        </div>
      </td>
      <td>${sizeStr}</td>
      <td>${dateStr}</td>
      <td style="text-align: right;">
        <div class="action-btns">
          ${canEdit ? `<button class="btn-text-sm" onclick="openFileEditor('${itemRelPath}')">Edit</button>` : ''}
          <button class="btn-text-sm" onclick="promptMoveItem('${itemRelPath}', '${escapeHtml(item.name)}')">Move</button>
          ${!item.isDirectory ? `<a class="btn-text-sm" href="/api/files/download?path=${encodeURIComponent(itemRelPath)}" download="${escapeHtml(item.name)}">Download</a>` : ''}
          <button class="btn-text-sm text-danger" onclick="deleteFileItem('${itemRelPath}', '${escapeHtml(item.name)}')">Delete</button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

// -------------------------------------------------------------
// File Manager Move & Batch Operations
// -------------------------------------------------------------
let moveSourcePaths = [];
let currentMoveTargetDir = '';

function onFileCheckboxChange() {
  const checkboxes = document.querySelectorAll('.fm-row-checkbox:checked');
  const count = checkboxes.length;
  const batchBar = document.getElementById('fm-batch-bar');
  const countEl = document.getElementById('fm-selected-count');
  const thSelectAll = document.getElementById('fm-th-select-all');

  if (countEl) countEl.textContent = `${count} item${count === 1 ? '' : 's'} selected`;

  if (batchBar) {
    if (count > 0) batchBar.classList.remove('hidden');
    else batchBar.classList.add('hidden');
  }

  const allCheckboxes = document.querySelectorAll('.fm-row-checkbox');
  if (thSelectAll && allCheckboxes.length > 0) {
    thSelectAll.checked = (count === allCheckboxes.length);
  }
}
window.onFileCheckboxChange = onFileCheckboxChange;

document.getElementById('fm-th-select-all')?.addEventListener('change', (e) => {
  const isChecked = e.target.checked;
  document.querySelectorAll('.fm-row-checkbox').forEach(cb => {
    cb.checked = isChecked;
  });
  onFileCheckboxChange();
});

function getSelectedFilePaths() {
  const checkboxes = document.querySelectorAll('.fm-row-checkbox:checked');
  return Array.from(checkboxes).map(cb => cb.dataset.path).filter(Boolean);
}

function promptMoveItem(filePath, name) {
  window.fileTransferMode = 'move';
  moveSourcePaths = [filePath];
  openMoveModal(`Move "${name}"`);
}
window.promptMoveItem = promptMoveItem;

function promptMoveBatch() {
  window.fileTransferMode = 'move';
  const paths = getSelectedFilePaths();
  if (paths.length === 0) return;
  moveSourcePaths = paths;
  openMoveModal(`Move ${paths.length} items`);
}
window.promptMoveBatch = promptMoveBatch;

document.getElementById('btn-batch-move')?.addEventListener('click', promptMoveBatch);

document.getElementById('btn-batch-delete')?.addEventListener('click', async () => {
  const paths = getSelectedFilePaths();
  if (paths.length === 0) return;
  const confirmed = await showConfirmModal({
    title: `Delete ${paths.length} items`,
    message: `Are you sure you want to permanently delete ${paths.length} selected items?`,
    submsg: 'This action cannot be undone.',
    confirmText: 'Delete Selected',
    isDanger: true
  });
  if (!confirmed) return;

  let deleted = 0;
  const deleteButton = document.getElementById('btn-batch-delete');
  deleteButton.disabled = true;
  try {
    for (const p of paths) {
      const response = await fetch('/api/files/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: p })
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || `Could not delete ${p}`);
      }
      deleted++;
    }
    showToast(`Deleted ${paths.length} items`);
  } catch (err) {
    showToast(`Deleted ${deleted} of ${paths.length}. ${err.message}`, 6000);
  } finally {
    deleteButton.disabled = false;
    loadFiles(currentPath);
  }
});

function openMoveModal(title) {
  const modal = document.getElementById('move-modal');
  const titleEl = document.getElementById('move-modal-title');
  if (titleEl) titleEl.textContent = title;
  currentMoveTargetDir = '';
  browseMoveTarget('');
  modal?.classList.remove('hidden');
}

async function browseMoveTarget(dirPath) {
  currentMoveTargetDir = dirPath;
  const targetPathEl = document.getElementById('move-target-path');
  if (targetPathEl) targetPathEl.textContent = dirPath ? `/${dirPath}` : '/ (root)';

  const bcEl = document.getElementById('move-breadcrumbs');
  if (bcEl) {
    bcEl.replaceChildren();
    const crumb = (name, target) => {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'crumb-btn'; button.textContent = name;
      button.addEventListener('click', () => browseMoveTarget(target)); bcEl.append(button);
    };
    crumb('Files', '');
    if (dirPath) {
      const parts = dirPath.split('/').filter(Boolean);
      let acc = '';
      parts.forEach(p => {
        acc = acc ? `${acc}/${p}` : p;
        const targetAcc = acc;
        bcEl.append(document.createTextNode(' / ')); crumb(p, targetAcc);
      });
    }
  }

  const listEl = document.getElementById('move-folders-list');
  if (!listEl) return;
  listEl.innerHTML = '<div class="empty-state">Loading folders...</div>';

  try {
    const res = await fetch(`/api/files/list?path=${encodeURIComponent(dirPath)}`);
    const data = await res.json();
    if (currentMoveTargetDir !== dirPath) return;
    if (!res.ok) throw new Error(data.error || 'Could not load destination folders.');
    const dirs = (data.items || []).filter(item => item.isDirectory);

    if (dirs.length === 0) {
      listEl.innerHTML = '<div class="empty-state">No subdirectories here.</div>';
      return;
    }

    listEl.innerHTML = '';
    dirs.forEach(d => {
      const subPath = dirPath ? `${dirPath}/${d.name}` : d.name;
      const row = document.createElement('button'); row.type = 'button';
      row.className = 'move-folder-item';
      row.innerHTML = `
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>
        <span>${escapeHtml(d.name)}</span>
      `;
      row.addEventListener('click', () => browseMoveTarget(subPath));
      listEl.appendChild(row);
    });
  } catch (err) {
    if (currentMoveTargetDir === dirPath) listEl.textContent = `Error: ${err.message}`;
  }
}
window.browseMoveTarget = browseMoveTarget;

document.getElementById('btn-move-close')?.addEventListener('click', () => {
  document.getElementById('move-modal')?.classList.add('hidden');
});
document.getElementById('btn-move-cancel')?.addEventListener('click', () => {
  document.getElementById('move-modal')?.classList.add('hidden');
});

document.getElementById('btn-move-confirm')?.addEventListener('click', async () => {
  if (moveSourcePaths.length === 0) return;
  const modal = document.getElementById('move-modal');
  const confirm = document.getElementById('btn-move-confirm');
  if (confirm.disabled) return;
  confirm.disabled = true;

  try {
    let payload;
    if (moveSourcePaths.length === 1) {
      const fileName = moveSourcePaths[0].split('/').pop();
      const destPath = currentMoveTargetDir ? `${currentMoveTargetDir}/${fileName}` : fileName;
      payload = { sourcePath: moveSourcePaths[0], destPath };
    } else {
      payload = { items: moveSourcePaths, targetDir: currentMoveTargetDir };
    }

    const copying = window.fileTransferMode === 'copy';
    if (copying) payload = { items: moveSourcePaths, targetDir: currentMoveTargetDir };
    const res = await fetch(copying ? '/api/files/copy' : '/api/files/move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to move');

    showToast(copying ? 'Files copied.' : 'Files moved.');
    modal?.classList.add('hidden');
    loadFiles(currentPath);
  } catch (err) {
    showToast((window.fileTransferMode === 'copy' ? 'Copy error: ' : 'Move error: ') + err.message);
    loadFiles(currentPath);
  } finally {
    confirm.disabled = false;
  }
});

function renderBreadcrumbs(pathStr) {
  const bc = document.getElementById('fm-breadcrumbs');
  if (!bc) return;
  bc.replaceChildren();
  const addCrumb = (label, target) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'crumb-btn';
    button.textContent = label;
    button.addEventListener('click', () => loadFiles(target));
    bc.appendChild(button);
  };
  addCrumb('Files', '');
  const parts = pathStr.split('/').filter(Boolean);
  let accumulated = '';
  parts.forEach((p) => {
    accumulated = accumulated ? `${accumulated}/${p}` : p;
    const target = accumulated;
    bc.appendChild(document.createTextNode(' / '));
    addCrumb(p, target);
  });
}

// Copy current path button
document.getElementById('btn-copy-fm-path')?.addEventListener('click', () => {
  const p = currentPath ? `/${currentPath}` : '/';
  navigator.clipboard.writeText(p).then(() => {
    showToast(`Copied path: ${p}`);
  }).catch(() => {
    showToast(`Path: ${p}`);
  });
});

// Search input in File Manager
document.getElementById('fm-search-input')?.addEventListener('input', (e) => {
  fmSearchQuery = e.target.value.trim();
  renderFilesTable();
});

// File Upload Handler
const fmUploadInput = document.getElementById('fm-upload-input');
document.getElementById('btn-fm-upload')?.addEventListener('click', () => {
  fmUploadInput?.click();
});

fmUploadInput?.addEventListener('change', async (e) => {
  const files = e.target.files;
  if (!files || files.length === 0) return;

  showToast(`Uploading ${files.length} file(s)...`);
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    try {
      const base64 = await readFileAsBase64(file);
      const res = await fetch('/api/files/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path: currentPath,
          filename: file.name,
          contentBase64: base64
        })
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`Uploaded ${file.name}`);
      } else {
        showToast(`Upload failed (${file.name}): ` + data.error);
      }
    } catch (err) {
      showToast(`Upload error: ${err.message}`);
    }
  }
  fmUploadInput.value = '';
  loadFiles(currentPath);
});

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function updateEditorGutter() {
  const gutter = document.getElementById('editor-gutter');
  const textarea = document.getElementById('editor-textarea');
  if (!gutter || !textarea) return;

  const lines = textarea.value.split('\n').length;
  let gutterText = '';
  for (let i = 1; i <= lines; i++) {
    gutterText += i + '\n';
  }
  gutter.textContent = gutterText;

  const totalLinesEl = document.getElementById('editor-total-lines');
  if (totalLinesEl) totalLinesEl.textContent = `${lines} lines`;

  const sizeEl = document.getElementById('editor-file-size');
  if (sizeEl) sizeEl.textContent = formatBytes(new Blob([textarea.value]).size);
}

function updateEditorCursorPos() {
  const textarea = document.getElementById('editor-textarea');
  const lineColEl = document.getElementById('editor-line-col');
  if (!textarea || !lineColEl) return;

  const pos = textarea.selectionStart || 0;
  const lines = textarea.value.substring(0, pos).split('\n');
  const line = lines.length;
  const col = lines[lines.length - 1].length + 1;
  lineColEl.textContent = `Line ${line}, Col ${col}`;
}

async function openFileEditor(filePath) {
  try {
    const res = await fetch(`/api/files/read?path=${encodeURIComponent(filePath)}`);
    if (!res.ok) {
      const data = await res.json();
      showToast('Error opening file: ' + (data.error || 'Unknown error'));
      return;
    }
    const data = await res.json();
    currentEditingFile = filePath;

    const fname = filePath.split('/').pop();
    const ext = fname.includes('.') ? fname.split('.').pop().toUpperCase() : 'TXT';

    if (editorFilename) editorFilename.textContent = fname;
    const langTag = document.getElementById('editor-lang-tag');
    if (langTag) langTag.textContent = ext;
    const fpSub = document.getElementById('editor-filepath');
    if (fpSub) fpSub.textContent = `/${filePath}`;

    const saveInd = document.getElementById('editor-save-indicator');
    if (saveInd) {
      saveInd.textContent = 'Saved';
      saveInd.className = 'editor-clean-badge';
    }

    editorTextarea.value = data.content;
    updateEditorGutter();
    updateEditorCursorPos();

    editorModal.classList.remove('hidden');
  } catch (err) {
    showToast('Failed to load file: ' + err.message);
  }
}
window.openFileEditor = openFileEditor;

editorTextarea?.addEventListener('input', () => {
  updateEditorGutter();
  updateEditorCursorPos();
  const saveInd = document.getElementById('editor-save-indicator');
  if (saveInd) {
    saveInd.textContent = 'Modified';
    saveInd.className = 'editor-clean-badge modified';
  }
});

editorTextarea?.addEventListener('click', updateEditorCursorPos);
editorTextarea?.addEventListener('keyup', updateEditorCursorPos);

// Sync gutter scroll
editorTextarea?.addEventListener('scroll', () => {
  const gutter = document.getElementById('editor-gutter');
  if (gutter) gutter.scrollTop = editorTextarea.scrollTop;
});

// Tab key & Keyboard Shortcuts in Code Editor
editorTextarea?.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') {
    e.preventDefault();
    const start = editorTextarea.selectionStart;
    const end = editorTextarea.selectionEnd;
    editorTextarea.value = editorTextarea.value.substring(0, start) + '  ' + editorTextarea.value.substring(end);
    editorTextarea.selectionStart = editorTextarea.selectionEnd = start + 2;
    updateEditorGutter();
    updateEditorCursorPos();
  } else if ((e.ctrlKey || e.metaKey) && e.key === 's') {
    e.preventDefault();
    btnEditorSave?.click();
  }
});

btnEditorClose?.addEventListener('click', () => {
  editorModal.classList.add('hidden');
});

btnEditorSave?.addEventListener('click', async () => {
  if (!currentEditingFile) return;
  btnEditorSave.disabled = true;
  const originalHtml = btnEditorSave.innerHTML;
  btnEditorSave.innerHTML = `<span>Saving...</span>`;
  try {
    const res = await fetch('/api/files/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path: currentEditingFile,
        content: editorTextarea.value,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      showToast('File saved successfully.');
      const saveInd = document.getElementById('editor-save-indicator');
      if (saveInd) {
        saveInd.textContent = 'Saved';
        saveInd.className = 'editor-clean-badge';
      }
      loadFiles(currentPath);
    } else {
      showToast('Save failed: ' + data.error);
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  } finally {
    btnEditorSave.disabled = false;
    btnEditorSave.innerHTML = originalHtml;
  }
});

async function deleteFileItem(filePath, name) {
  const confirmed = await showConfirmModal({
    title: 'Delete Item',
    message: `Permanently delete "${name}"?`,
    submsg: 'This item will be unlinked from disk storage and cannot be restored unless a backup exists.',
    confirmText: 'Delete Permanently',
    isDanger: true
  });
  if (!confirmed) return;

  showToast(`Deleting ${name}...`);
  try {
    const res = await fetch('/api/files/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: filePath }),
    });
    const data = await res.json();
    if (res.ok) {
      showToast(`Deleted ${name}`);
      loadFiles(currentPath);
    } else {
      showToast('Delete failed: ' + (data.error || 'Failed to delete'));
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  }
}
window.deleteFileItem = deleteFileItem;

document.getElementById('btn-fm-new-file').addEventListener('click', () => {
  createItemType = 'file';
  document.getElementById('create-modal-title').textContent = 'Create File';
  createItemName.value = '';
  createModal.classList.remove('hidden');
});

document.getElementById('btn-fm-new-folder').addEventListener('click', () => {
  createItemType = 'directory';
  document.getElementById('create-modal-title').textContent = 'Create Folder';
  createItemName.value = '';
  createModal.classList.remove('hidden');
});

btnCreateClose.addEventListener('click', () => createModal.classList.add('hidden'));

btnCreateConfirm.addEventListener('click', async () => {
  const name = createItemName.value.trim();
  if (!name) return;

  btnCreateConfirm.disabled = true;
  btnCreateConfirm.textContent = 'Creating...';

  try {
    const res = await fetch('/api/files/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path: currentPath,
        name,
        type: createItemType,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      showToast(`Created ${name}`);
      createModal.classList.add('hidden');
      loadFiles(currentPath);
    } else {
      showToast('Error: ' + data.error);
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  } finally {
    btnCreateConfirm.disabled = false;
    btnCreateConfirm.textContent = 'Confirm';
  }
});

// -------------------------------------------------------------
// -------------------------------------------------------------
// Enhanced Players & Access Management Suite
// -------------------------------------------------------------
let currentPlayersData = {
  online: [],
  onlineCount: 0,
  maxPlayers: 20,
  whitelistEnabled: false,
  ops: [],
  whitelist: [],
  banned: [],
};

function stripMinecraftColorCodes(str) {
  if (!str) return '';
  return str.replace(/§[0-9a-fk-or]/gi, '').replace(/\x1b\[[0-9;]*m/g, '').trim();
}

function formatCountLabel(count, singular, plural = `${singular}s`) {
  const value = Number(count) || 0;
  return `${value} ${value === 1 ? singular : plural}`;
}

async function loadPlayers() {
  const refreshBtn = document.getElementById('refresh-players-btn');
  const refreshIcon = document.getElementById('refresh-players-icon');
  if (refreshIcon) refreshIcon.classList.add('rotating-spin');

  try {
    const res = await fetch('/api/players');
    if (!res.ok) return;
    const data = await res.json();
    currentPlayersData = data;

    // Update global dashboard stats
    if (valPlayers) valPlayers.textContent = `${data.onlineCount} / ${data.maxPlayers}`;
    const playersBadge = document.getElementById('val-players-badge');
    if (playersBadge) playersBadge.textContent = `${data.onlineCount} / ${data.maxPlayers}`;

    // Update Player Tab Overview Cards
    const statOnline = document.getElementById('stat-online-val');
    if (statOnline) statOnline.textContent = `${data.onlineCount} / ${data.maxPlayers}`;

    const statOps = document.getElementById('stat-ops-val');
    if (statOps) statOps.textContent = (data.ops || []).length;

    const statWl = document.getElementById('stat-wl-val');
    if (statWl) statWl.textContent = (data.whitelist || []).length;

    const statBans = document.getElementById('stat-bans-val');
    if (statBans) statBans.textContent = (data.banned || []).length;

    const onlineCountEl = document.getElementById('online-count');
    if (onlineCountEl) onlineCountEl.textContent = data.onlineCount;

    // Badges in Card Headers
    const opsCountBadge = document.getElementById('ops-count-badge');
    if (opsCountBadge) opsCountBadge.textContent = formatCountLabel((data.ops || []).length, 'OP');

    const wlCountBadge = document.getElementById('wl-count-badge');
    if (wlCountBadge) wlCountBadge.textContent = formatCountLabel((data.whitelist || []).length, 'Player');

    const bansCountBadge = document.getElementById('bans-count-badge');
    if (bansCountBadge) bansCountBadge.textContent = formatCountLabel((data.banned || []).length, 'Ban');

    // Whitelist Status Toggle & Pill
    const wlPill = document.getElementById('wl-status-pill');
    const wlDot = document.getElementById('wl-status-dot');
    const wlLabel = document.getElementById('wl-status-label');
    const wlToggleBtnText = document.getElementById('btn-toggle-whitelist-text');
    const statWlBadge = document.getElementById('stat-wl-status-badge');

    if (data.whitelistEnabled) {
      if (wlDot) {
        wlDot.classList.add('active');
      }
      if (wlLabel) wlLabel.textContent = 'Whitelist: ACTIVE';
      if (wlToggleBtnText) wlToggleBtnText.textContent = 'Disable Whitelist';
      if (statWlBadge) {
        statWlBadge.className = 'stat-wl-badge active';
        statWlBadge.textContent = 'ACTIVE';
      }
    } else {
      if (wlDot) {
        wlDot.classList.remove('active');
      }
      if (wlLabel) wlLabel.textContent = 'Whitelist: OFF';
      if (wlToggleBtnText) wlToggleBtnText.textContent = 'Enable Whitelist';
      if (statWlBadge) {
        statWlBadge.className = 'stat-wl-badge disabled';
        statWlBadge.textContent = 'DISABLED';
      }
    }

    // Hero Avatar Row Preview (Dashboard)
    const heroAvatars = document.getElementById('hero-players-avatars');
    if (heroAvatars) {
      if (!data.online || data.online.length === 0) {
        heroAvatars.innerHTML = '<span class="no-players-text">No active players online</span>';
      } else {
        heroAvatars.innerHTML = data.online.map(p => `
          <img class="player-head-img" src="https://mc-heads.net/avatar/${p}/24" title="${p}" alt="${p}">
        `).join('') + `<span style="font-size:0.75rem; color:var(--text-secondary); margin-left:4px;">${data.online.slice(0, 3).join(', ')}${data.online.length > 3 ? ` +${data.online.length - 3}` : ''}</span>`;
      }
    }

    // Render Lists
    renderOnlineSessions();
    renderOpsList();
    renderWhitelistList();
    renderBansList();
  } catch (err) {
    console.error('Failed to load players:', err);
  } finally {
    if (refreshIcon) {
      setTimeout(() => refreshIcon.classList.remove('rotating-spin'), 400);
    }
  }
}

// Render Active Online Sessions
function renderOnlineSessions() {
  const container = document.getElementById('online-players-list');
  if (!container) return;

  const online = currentPlayersData.online || [];
  const opsNames = (currentPlayersData.ops || []).map(o => o.name.toLowerCase());
  const connectionLabel = `${currentServerInfo?.software || 'Minecraft'} ${currentServerInfo?.version || ''}`.trim();

  if (online.length === 0) {
    container.innerHTML = `
      <div class="online-empty-box">
        <div class="online-empty-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
            <circle cx="9" cy="7" r="4"/>
            <line x1="17" x2="22" y1="11" y2="11"/>
          </svg>
        </div>
        <div class="online-empty-title">No Active Players Connected</div>
        <div class="online-empty-desc">The server is running ${escapeHtml(`${currentServerInfo?.software || 'Minecraft'} ${currentServerInfo?.version || ''}`.trim())} and accepting connections. Share your server address with players to join.</div>
        <button class="btn-secondary-sm" onclick="copyServerAddress(event)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect width="14" height="14" x="8" y="8" rx="2" ry="2"/>
            <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>
          </svg>
          <span>Copy Server IP (${escapeHtml(getServerAddress())})</span>
        </button>
      </div>
    `;
    return;
  }

  container.innerHTML = online.map(player => {
    const isOp = opsNames.includes(player.toLowerCase());
    return `
      <div class="online-player-card">
        <div class="online-player-identity">
          <img class="online-player-avatar" src="https://mc-heads.net/avatar/${player}/40" alt="${player}" loading="lazy">
          <div>
            <div class="online-player-title-row">
              <span class="online-player-name">${player}</span>
              ${isOp ? '<span class="badge-pill-amber">OP</span>' : ''}
              <span class="stat-live-badge live">ONLINE</span>
            </div>
            <div class="online-player-meta">
              <span>Connected via ${escapeHtml(connectionLabel)}</span>
              <span>•</span>
              <button class="btn-text-sm" style="padding:0; text-decoration:underline;" onclick="changePlayerGamemode('${player}')">Gamemode</button>
            </div>
          </div>
        </div>
        <div class="online-player-actions">
          <button class="btn-secondary-sm" onclick="viewPlayerInventory('${player}')">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
            <span>Inventory</span>
          </button>
          ${isOp 
            ? `<button class="btn-secondary-sm" onclick="sendPlayerAction('deop', '${player}')">Revoke OP</button>` 
            : `<button class="btn-secondary-sm" onclick="sendPlayerAction('op', '${player}')">Make OP</button>`
          }
          <button class="btn-secondary-sm" onclick="sendPlayerAction('kick', '${player}')">Kick</button>
          <button class="btn-danger-sm" onclick="sendPlayerAction('ban', '${player}')">Ban</button>
        </div>
      </div>
    `;
  }).join('');
}

// -------------------------------------------------------------
// Active Player Inventory Inspector
// -------------------------------------------------------------
async function viewPlayerInventory(playerName) {
  const modal = document.getElementById('player-inventory-modal');
  const nameEl = document.getElementById('inv-player-name');
  const headEl = document.getElementById('inv-player-head');
  const heartsEl = document.getElementById('inv-hearts-row');
  const foodEl = document.getElementById('inv-food-row');
  const levelEl = document.getElementById('inv-level-badge');
  const healthText = document.getElementById('inv-health-text');
  const foodText = document.getElementById('inv-food-text');

  if (nameEl) nameEl.textContent = `${playerName}'s Inventory`;
  if (headEl) headEl.src = `https://mc-heads.net/avatar/${encodeURIComponent(playerName)}/32`;

  modal?.classList.remove('hidden');

  // Reset equipment slots
  const equipmentLabels = { '103': 'Helmet', '102': 'Chestplate', '101': 'Leggings', '100': 'Boots', offhand: 'Offhand' };
  ['103', '102', '101', '100', 'offhand'].forEach(id => {
    const slotEl = document.getElementById(`inv-slot-${id}`);
    if (slotEl) {
      const icon = id === '103' ? '🪖' : id === '102' ? '🥋' : id === '101' ? '👖' : id === '100' ? '👢' : '🛡️';
      slotEl.innerHTML = `<span class="slot-placeholder">${icon}</span>`;
      slotEl.title = equipmentLabels[id];
    }
  });

  const mainGrid = document.getElementById('inv-grid-main');
  const hotbarGrid = document.getElementById('inv-grid-hotbar');
  if (mainGrid) mainGrid.innerHTML = '';
  if (hotbarGrid) hotbarGrid.innerHTML = '';

  // Render 27 main inventory slot placeholders
  for (let i = 9; i <= 35; i++) {
    const s = document.createElement('div');
    s.className = 'inv-slot';
    s.id = `inv-slot-${i}`;
    s.title = `Inventory slot ${i}`;
    mainGrid?.appendChild(s);
  }
  // Render 9 hotbar slot placeholders
  for (let i = 0; i <= 8; i++) {
    const s = document.createElement('div');
    s.className = 'inv-slot';
    s.id = `inv-slot-${i}`;
    s.title = `Hotbar slot ${i + 1}`;
    hotbarGrid?.appendChild(s);
  }

  try {
    const res = await fetch(`/api/players/inventory?player=${encodeURIComponent(playerName)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to inspect inventory');

    // Health (hearts)
    const hp = Math.round(data.health || 20);
    if (healthText) healthText.textContent = `${hp} / 20`;
    if (heartsEl) {
      let heartsHtml = '';
      for (let i = 0; i < 10; i++) {
        if (hp >= (i + 1) * 2) heartsHtml += '❤️';
        else if (hp >= (i * 2) + 1) heartsHtml += '💔';
        else heartsHtml += '🖤';
      }
      heartsEl.innerHTML = heartsHtml;
    }

    // Food (drumsticks)
    const food = Math.round(data.food ?? 20);
    if (foodText) foodText.textContent = `${food} / 20`;
    if (foodEl) {
      let foodHtml = '';
      for (let i = 0; i < 10; i++) {
        if (food >= (i + 1) * 2) foodHtml += '🍗';
        else foodHtml += '🦴';
      }
      foodEl.innerHTML = foodHtml;
    }

    // Level
    if (levelEl) levelEl.textContent = `LVL ${data.xp ?? 0}`;

    // Populate items
    const inventory = [
      ...(data.main || []),
      ...(data.hotbar || []),
      ...Object.values(data.armor || {}),
      data.offhand
    ].filter(Boolean);
    inventory.forEach(item => {
      const slotEl = item.slot === -106
        ? document.getElementById('inv-slot-offhand')
        : document.getElementById(`inv-slot-${item.slot}`);

      if (slotEl) {
        const cleanName = (item.name || item.id || 'Unknown item').replace(/^minecraft:/, '').replace(/_/g, ' ');
        const count = Number(item.count) || 1;
        slotEl.title = `${cleanName} (x${count})`;
        slotEl.replaceChildren();
        const label = document.createElement('span');
        label.style.cssText = 'font-size:10px; font-weight:600; text-align:center; padding:2px; line-height:1.1; word-break:break-word; max-width:34px; overflow:hidden;';
        label.textContent = cleanName.slice(0, 10);
        slotEl.appendChild(label);
        if (count > 1) {
          const countEl = document.createElement('span');
          countEl.className = 'slot-count';
          countEl.textContent = count;
          slotEl.appendChild(countEl);
        }
      }
    });

    // Highlight selected hotbar slot after the slot grids have been populated.
    const selectedSlot = Number(data.selectedSlot);
    if (Number.isInteger(selectedSlot) && selectedSlot >= 0 && selectedSlot <= 8) {
      document.getElementById(`inv-slot-${selectedSlot}`)?.classList.add('selected');
    }
  } catch (err) {
    showToast('Inventory error: ' + err.message);
  }
}
window.viewPlayerInventory = viewPlayerInventory;

document.getElementById('btn-inv-close')?.addEventListener('click', () => {
  document.getElementById('player-inventory-modal')?.classList.add('hidden');
});

// Render Server Operators (OPs)
function renderOpsList(filterText = '') {
  const listEl = document.getElementById('ops-list');
  if (!listEl) return;

  const ops = currentPlayersData.ops || [];
  const query = filterText.toLowerCase().trim();
  const filtered = query ? ops.filter(o => o.name.toLowerCase().includes(query)) : ops;

  if (filtered.length === 0) {
    listEl.innerHTML = `<li class="empty-state">${query ? 'No matching operators found.' : 'No operators configured.'}</li>`;
    return;
  }

  listEl.innerHTML = filtered.map(op => {
    const isOwner = op.name.toLowerCase() === 'hitenmcxd';
    const levelLabel = op.level === 4 ? 'Admin (L4)' : op.level === 3 ? 'Mod (L3)' : `Level ${op.level}`;
    return `
      <li class="player-row-item">
        <div class="player-identity">
          <img class="player-avatar" src="https://mc-heads.net/avatar/${op.name}/32" alt="${op.name}" loading="lazy">
          <div class="player-info-col">
            <span class="player-name-text">${op.name}</span>
            <span class="player-sub-text">${levelLabel} ${isOwner ? '• Owner' : ''}</span>
          </div>
        </div>
        <button class="btn-action-icon danger" title="Revoke Operator Access" onclick="sendPlayerAction('deop', '${op.name}')">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" x2="6" y1="6" y2="18"/>
            <line x1="6" x2="18" y1="6" y2="18"/>
          </svg>
          <span>Demote</span>
        </button>
      </li>
    `;
  }).join('');
}

// Render Whitelist
function renderWhitelistList(filterText = '') {
  const listEl = document.getElementById('wl-list');
  if (!listEl) return;

  const whitelist = currentPlayersData.whitelist || [];
  const query = filterText.toLowerCase().trim();
  const filtered = query ? whitelist.filter(w => w.toLowerCase().includes(query)) : whitelist;

  if (filtered.length === 0) {
    listEl.innerHTML = `<li class="empty-state">${query ? 'No matching whitelisted players.' : 'Whitelist is empty.'}</li>`;
    return;
  }

  listEl.innerHTML = filtered.map(player => `
    <li class="player-row-item">
      <div class="player-identity">
        <img class="player-avatar" src="https://mc-heads.net/avatar/${player}/32" alt="${player}" loading="lazy">
        <div class="player-info-col">
          <span class="player-name-text">${player}</span>
          <span class="player-sub-text">Approved Player</span>
        </div>
      </div>
      <button class="btn-action-icon danger" title="Remove from Whitelist" onclick="sendPlayerAction('whitelist-remove', '${player}')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M3 6h18"/>
          <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/>
          <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
        </svg>
        <span>Remove</span>
      </button>
    </li>
  `).join('');
}

// Render Banned Players
function renderBansList(filterText = '') {
  const listEl = document.getElementById('bans-list');
  if (!listEl) return;

  const banned = currentPlayersData.banned || [];
  const query = filterText.toLowerCase().trim();
  const filtered = query ? banned.filter(b => b.name.toLowerCase().includes(query) || (b.reason && b.reason.toLowerCase().includes(query))) : banned;

  if (filtered.length === 0) {
    listEl.innerHTML = `<li class="empty-state">${query ? 'No matching banned players.' : 'No banned players.'}</li>`;
    return;
  }

  listEl.innerHTML = filtered.map(b => {
    const cleanReason = stripMinecraftColorCodes(b.reason) || 'The Ban Hammer has spoken!';
    const formattedDate = b.created ? b.created.split(' ')[0] : 'Enforced';
    return `
      <li class="player-row-item">
        <div class="player-identity">
          <img class="player-avatar" src="https://mc-heads.net/avatar/${b.name}/32" alt="${b.name}" loading="lazy">
          <div class="player-info-col">
            <span class="player-name-text">${b.name}</span>
            <span class="player-sub-text" title="${cleanReason}">${cleanReason.slice(0, 30)}${cleanReason.length > 30 ? '...' : ''} • ${formattedDate}</span>
          </div>
        </div>
        <button class="btn-action-icon success" title="Pardon and Unban" onclick="sendPlayerAction('pardon', '${b.name}')">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12"/>
          </svg>
          <span>Pardon</span>
        </button>
      </li>
    `;
  }).join('');
}

// Quick gamemode switch helper
async function changePlayerGamemode(player) {
  const mode = prompt(`Select gamemode for ${player}:\n1. survival\n2. creative\n3. spectator\n4. adventure`, 'survival');
  if (!mode) return;
  const normalized = mode.trim().toLowerCase();
  const allowed = ['survival', 'creative', 'spectator', 'adventure'];
  let chosen = allowed.find(m => m === normalized || m.startsWith(normalized));
  if (!chosen) {
    showToast('Invalid gamemode selection.');
    return;
  }

  sendPlayerAction('gamemode', player, '', chosen);
}
window.changePlayerGamemode = changePlayerGamemode;

// Unified player action handler with in-app confirmation modal
async function sendPlayerAction(action, player, reason = '', gamemode = '') {
  if (action === 'ban') {
    const confirmed = await showConfirmModal({
      title: 'Ban Player from Server',
      message: `Are you sure you want to permanently BAN "${player}"?`,
      submsg: 'The player will be immediately kicked and added to banned-players.json.',
      confirmText: 'Ban Player',
      isDanger: true,
    });
    if (!confirmed) return;
  } else if (action === 'kick') {
    const confirmed = await showConfirmModal({
      title: 'Kick Player Session',
      message: `Disconnect "${player}" from the active game session?`,
      submsg: 'The player will be allowed to reconnect unless banned or not whitelisted.',
      confirmText: 'Kick Player',
      isDanger: true,
    });
    if (!confirmed) return;
  } else if (action === 'deop') {
    const confirmed = await showConfirmModal({
      title: 'Revoke Operator Privileges',
      message: `Revoke administrator permissions for "${player}"?`,
      submsg: 'This player will lose access to all Minecraft cheat and administrative commands.',
      confirmText: 'Revoke OP',
      isDanger: true,
    });
    if (!confirmed) return;
  } else if (action === 'whitelist-remove') {
    const confirmed = await showConfirmModal({
      title: 'Remove from Whitelist',
      message: `Remove "${player}" from the whitelist?`,
      submsg: 'They will be denied connection when whitelist enforcement is active.',
      confirmText: 'Remove User',
      isDanger: true,
    });
    if (!confirmed) return;
  } else if (action === 'pardon') {
    const confirmed = await showConfirmModal({
      title: 'Pardon Banned Player',
      message: `Pardon "${player}" and lift ban?`,
      submsg: 'The blacklist record will be cleared and the player will be permitted to reconnect.',
      confirmText: 'Pardon Player',
      isDanger: false,
    });
    if (!confirmed) return;
  }

  try {
    const res = await fetch('/api/players/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, player, reason, gamemode }),
    });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || `Action executed successfully.`);
      setTimeout(loadPlayers, 400);
    } else {
      showToast('Error: ' + (data.error || 'Action failed.'));
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  }
}
window.sendPlayerAction = sendPlayerAction;

// Add OP button listener
document.getElementById('btn-add-op')?.addEventListener('click', () => {
  const input = document.getElementById('op-username-input');
  const val = input ? input.value.trim() : '';
  if (val) {
    sendPlayerAction('op', val);
    input.value = '';
  } else {
    showToast('Please enter a username to grant OP.');
  }
});

// Add Whitelist button listener
document.getElementById('btn-add-wl')?.addEventListener('click', () => {
  const input = document.getElementById('wl-username-input');
  const val = input ? input.value.trim() : '';
  if (val) {
    sendPlayerAction('whitelist-add', val);
    input.value = '';
  } else {
    showToast('Please enter a username to whitelist.');
  }
});

// Ban Player button listener
document.getElementById('btn-add-ban')?.addEventListener('click', async () => {
  const input = document.getElementById('ban-username-input');
  const val = input ? input.value.trim() : '';
  if (val) {
    sendPlayerAction('ban', val);
    input.value = '';
  } else {
    showToast('Please enter a username to ban.');
  }
});

// Toggle Whitelist On/Off
document.getElementById('btn-toggle-whitelist')?.addEventListener('click', async () => {
  const nextAction = currentPlayersData.whitelistEnabled ? 'whitelist-off' : 'whitelist-on';
  const confirmed = await showConfirmModal({
    title: currentPlayersData.whitelistEnabled ? 'Disable Whitelist Enforcement' : 'Enable Whitelist Enforcement',
    message: currentPlayersData.whitelistEnabled 
      ? 'Disable whitelist enforcement? Any player will be able to join the server.' 
      : 'Enable whitelist enforcement? Only players in the whitelist will be allowed to join.',
    confirmText: currentPlayersData.whitelistEnabled ? 'Disable Whitelist' : 'Enable Whitelist',
    isDanger: currentPlayersData.whitelistEnabled,
  });

  if (!confirmed) return;

  try {
    const res = await fetch('/api/players/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: nextAction }),
    });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || 'Whitelist status updated.');
      setTimeout(loadPlayers, 400);
    } else {
      showToast('Error: ' + (data.error || 'Failed to toggle whitelist.'));
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  }
});

// Reload Whitelist listener
document.getElementById('btn-reload-whitelist')?.addEventListener('click', async () => {
  try {
    const res = await fetch('/api/players/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'whitelist-reload' }),
    });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || 'Whitelist reloaded from disk.');
      setTimeout(loadPlayers, 400);
    } else {
      showToast('Error: ' + (data.error || 'Failed to reload whitelist.'));
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  }
});

// Live Search Filters
document.getElementById('op-search-input')?.addEventListener('input', (e) => {
  renderOpsList(e.target.value);
});

document.getElementById('wl-search-input')?.addEventListener('input', (e) => {
  renderWhitelistList(e.target.value);
});

document.getElementById('ban-search-input')?.addEventListener('input', (e) => {
  renderBansList(e.target.value);
});

// Refresh button
document.getElementById('refresh-players-btn')?.addEventListener('click', loadPlayers);

// -------------------------------------------------------------
// Backups Management (Restore, Download, Delete)
// -------------------------------------------------------------
let allBackups = [];

async function loadBackups() {
  try {
    const res = await fetch('/api/backups');
    if (!res.ok) return;
    const data = await res.json();
    allBackups = data.backups || [];

    // Calculate overview statistics
    const total = allBackups.length;
    const totalSizeMb = allBackups.reduce((sum, b) => sum + (parseFloat(b.sizeMb) || 0), 0).toFixed(1);
    const latest = allBackups[0] ? new Date(allBackups[0].createdAt).toLocaleDateString() : 'None';

    const statCount = document.getElementById('stat-backup-count');
    const statSize = document.getElementById('stat-backup-total-size');
    const statLatest = document.getElementById('stat-backup-latest');

    if (statCount) statCount.textContent = total;
    if (statSize) statSize.textContent = `${totalSizeMb} MB`;
    if (statLatest) statLatest.textContent = latest;

    renderBackupsTable();
  } catch (err) {
    showToast('Failed to load backups: ' + err.message);
  }
}
window.loadBackups = loadBackups;

function renderBackupsTable() {
  const tbody = document.getElementById('backups-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const q = document.getElementById('backup-search-input')?.value.toLowerCase().trim() || '';
  const filtered = allBackups.filter(b => {
    if (!q) return true;
    return b.name.toLowerCase().includes(q);
  });

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" class="empty-state">No backup archives found.</td></tr>';
    return;
  }

  filtered.forEach((b) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>
        <div style="display:flex; align-items:center; gap:10px;">
          <div class="card-icon-bubble bubble-cyan" style="width:32px; height:32px; flex-shrink:0;">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 2v10"/><path d="m17 7-5-5-5 5"/><rect width="20" height="8" x="2" y="14" rx="2"/>
            </svg>
          </div>
          <div>
            <span style="font-family: var(--font-mono); color: var(--text-main); font-weight: 600; font-size: 13px;">${escapeHtml(b.name)}</span>
            <span class="backup-meta">${escapeHtml(String(b.sizeMb))} MB · ${escapeHtml(new Date(b.createdAt).toLocaleString())}</span>
          </div>
        </div>
      </td>
      <td><span style="font-family: var(--font-mono); font-size: 12px; color: var(--text-secondary); background:rgba(255,255,255,0.04); padding:2px 6px; border-radius:4px; border:1px solid var(--border-subtle);">${b.sizeMb} MB</span></td>
      <td><span style="color: var(--text-muted); font-size: 13px;">${new Date(b.createdAt).toLocaleString()}</span></td>
      <td style="text-align: right;">
        <div style="display: inline-flex; align-items: center; gap: 8px;">
          <button class="btn-secondary-sm backup-restore">Restore</button>
          <a class="btn-secondary-sm" style="text-decoration: none;" href="/api/backups/download/${encodeURIComponent(b.name)}?serverId=${encodeURIComponent(activeServerId)}" download="${escapeHtml(b.name)}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>
            <span>Download</span>
          </a>
          <button class="btn-text-sm text-danger backup-delete">Delete</button>
        </div>
      </td>
    `;
    tr.querySelector('.backup-restore').addEventListener('click', () => restoreBackup(b.name));
    tr.querySelector('.backup-delete').addEventListener('click', () => deleteBackup(b.name));
    tbody.appendChild(tr);
  });
}

document.getElementById('backup-search-input')?.addEventListener('input', renderBackupsTable);

document.getElementById('btn-refresh-backups')?.addEventListener('click', () => {
  showToast('Refreshing backup catalog...');
  loadBackups();
});

async function restoreBackup(name) {
  const confirmed = await showConfirmModal({
    title: 'Restore Backup Archive?',
    message: `Are you sure you want to restore "${name}"?`,
    submsg: 'AtherPanel will automatically create a pre-restore safety snapshot of your current world. NOTE: The Minecraft server must be stopped before restoration.',
    confirmText: 'Restore World',
    isDanger: true
  });
  if (!confirmed) return;

  showToast(`Restoring backup "${name}"...`);
  try {
    const res = await fetch('/api/backups/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || 'Backup restored. Start server to activate.');
      loadBackups();
    } else {
      showToast('Restore failed: ' + data.error);
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  }
}
window.restoreBackup = restoreBackup;

async function deleteBackup(name) {
  const confirmed = await showConfirmModal({
    title: 'Delete Backup Archive?',
    message: `Permanently delete "${name}"?`,
    submsg: 'This backup file will be unlinked from storage and cannot be recovered.',
    confirmText: 'Delete Archive',
    isDanger: true
  });
  if (!confirmed) return;

  try {
    const res = await fetch(`/api/backups/${encodeURIComponent(name)}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) {
      showToast('Backup archive removed.');
      loadBackups();
    } else {
      showToast('Delete failed: ' + data.error);
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  }
}
window.deleteBackup = deleteBackup;

async function triggerBackup() {
  const btn = document.getElementById('btn-trigger-backup');
  const dockBtn = document.getElementById('btn-dock-backup');
  const dockText = document.getElementById('dock-backup-btn-text');
  const dockStatus = document.getElementById('dock-backup-status');

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Creating Snapshot...';
  }
  if (dockBtn) dockBtn.disabled = true;
  if (dockText) dockText.textContent = 'Creating Snapshot...';
  if (dockStatus) dockStatus.textContent = 'Flushing chunks & compressing...';

  showToast('Creating world backup snapshot...');
  try {
    const res = await fetch('/api/backups/create', { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
      showToast('World snapshot completed successfully.');
      if (dockStatus) dockStatus.textContent = 'Snapshot saved just now';
      loadBackups();
    } else {
      showToast('Backup failed: ' + (data.error || 'Server error'));
      if (dockStatus) dockStatus.textContent = 'Failed: ' + (data.error || 'Error');
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
    if (dockStatus) dockStatus.textContent = 'Network error';
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Create Backup Snapshot';
    }
    if (dockBtn) dockBtn.disabled = false;
    if (dockText) dockText.textContent = 'Take World Backup';
  }
}
window.triggerBackup = triggerBackup;

document.getElementById('btn-trigger-backup')?.addEventListener('click', triggerBackup);
document.getElementById('btn-dock-backup')?.addEventListener('click', triggerBackup);

// -------------------------------------------------------------
// Properties Management
// -------------------------------------------------------------
function bindSlider(sliderId, badgeId, suffix = '') {
  const slider = document.getElementById(sliderId);
  const badge = document.getElementById(badgeId);
  if (slider && badge) {
    slider.addEventListener('input', () => {
      badge.textContent = slider.value + suffix;
    });
  }
}
bindSlider('cfg-max-players', 'val-badge-max-players');
bindSlider('cfg-spawn-prot', 'val-badge-spawn-prot');
bindSlider('cfg-view-distance', 'val-badge-view-distance');
bindSlider('cfg-sim-distance', 'val-badge-sim-distance');
bindSlider('cfg-entity-range', 'val-badge-entity-range', '%');

const propSearchInput = document.getElementById('prop-search-input');
let currentPropCategory = '';

function filterProperties() {
  const q = propSearchInput ? propSearchInput.value.toLowerCase().trim() : '';
  document.querySelectorAll('.prop-category').forEach((cat) => {
    const catAttr = (cat.dataset.cat || '').toLowerCase();
    const catMatches = !currentPropCategory || catAttr.includes(currentPropCategory);

    if (!catMatches) {
      cat.style.display = 'none';
      return;
    }

    let visibleInCat = 0;
    cat.querySelectorAll('.prop-item').forEach((item) => {
      const text = ((item.dataset.search || '') + ' ' + item.textContent).toLowerCase();
      if (!q || text.includes(q)) {
        item.style.display = '';
        visibleInCat++;
      } else {
        item.style.display = 'none';
      }
    });
    cat.style.display = visibleInCat > 0 ? '' : 'none';
  });
}

if (propSearchInput) {
  propSearchInput.addEventListener('input', filterProperties);
}

document.getElementById('prop-category-chips')?.addEventListener('click', (e) => {
  const chip = e.target.closest('.filter-chip');
  if (!chip) return;
  document.querySelectorAll('#prop-category-chips .filter-chip').forEach(c => c.classList.remove('active'));
  chip.classList.add('active');
  currentPropCategory = (chip.dataset.cat || '').toLowerCase();
  filterProperties();
});

async function loadProperties() {
  try {
    const res = await fetch('/api/config');
    if (!res.ok) return;
    const data = await res.json();

    document.getElementById('cfg-motd').value = data.motd;
    document.getElementById('cfg-max-players').value = data.maxPlayers;
    const bMax = document.getElementById('val-badge-max-players');
    if (bMax) bMax.textContent = data.maxPlayers;

    document.getElementById('cfg-server-port').value = data.serverPort;
    document.getElementById('cfg-pause-empty').value = data.pauseWhenEmpty;
    document.getElementById('cfg-idle-timeout').value = data.playerIdleTimeout;

    document.getElementById('cfg-gamemode').value = data.gamemode;
    document.getElementById('cfg-difficulty').value = data.difficulty;
    document.getElementById('cfg-op-level').value = data.opPermissionLevel;
    document.getElementById('cfg-pvp').checked = data.pvp;
    document.getElementById('cfg-flight').checked = data.allowFlight;
    document.getElementById('cfg-hardcore').checked = data.hardcore;
    document.getElementById('cfg-force-gamemode').checked = data.forceGamemode;

    document.getElementById('cfg-online-mode').checked = data.onlineMode;
    document.getElementById('cfg-whitelist').checked = data.whiteList;
    document.getElementById('cfg-enforce-whitelist').checked = data.enforceWhitelist;

    document.getElementById('cfg-spawn-prot').value = data.spawnProtection;
    const bSpawn = document.getElementById('val-badge-spawn-prot');
    if (bSpawn) bSpawn.textContent = data.spawnProtection;

    document.getElementById('cfg-view-distance').value = data.viewDistance;
    const bView = document.getElementById('val-badge-view-distance');
    if (bView) bView.textContent = data.viewDistance;

    document.getElementById('cfg-sim-distance').value = data.simulationDistance;
    const bSim = document.getElementById('val-badge-sim-distance');
    if (bSim) bSim.textContent = data.simulationDistance;

    document.getElementById('cfg-entity-range').value = data.entityBroadcastRangePercentage;
    const bRange = document.getElementById('val-badge-entity-range');
    if (bRange) bRange.textContent = data.entityBroadcastRangePercentage + '%';

    document.getElementById('cfg-compression').value = data.networkCompressionThreshold;
    document.getElementById('cfg-sync-chunks').value = String(data.syncChunkWrites);

    // Update Overview Stats Cards
    const statSlots = document.getElementById('stat-prop-slots');
    const statMode = document.getElementById('stat-prop-mode');
    const statDiff = document.getElementById('stat-prop-diff');
    const statDist = document.getElementById('stat-prop-dist');
    const statAuth = document.getElementById('stat-prop-auth');

    if (statSlots) statSlots.textContent = `${data.maxPlayers} Slots`;
    if (statMode) statMode.textContent = (data.gamemode || 'survival').toUpperCase();
    if (statDiff) statDiff.textContent = (data.difficulty || 'easy').toUpperCase();
    if (statDist) statDist.textContent = `${data.viewDistance || 16} / ${data.simulationDistance || 16}`;
    if (statAuth) statAuth.textContent = data.onlineMode ? 'Online Mode' : 'Offline / Cracked';
  } catch (_) {}
}
window.loadProperties = loadProperties;

document.getElementById('btn-reload-properties')?.addEventListener('click', () => {
  showToast('Reloaded server properties from disk.');
  loadProperties();
});

document.getElementById('btn-save-settings').addEventListener('click', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('btn-save-settings');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Saving...';
  }
  const alertEl = document.getElementById('settings-alert');
  alertEl.className = 'alert hidden';

  const payload = {
    motd: document.getElementById('cfg-motd').value,
    maxPlayers: parseInt(document.getElementById('cfg-max-players').value, 10),
    pauseWhenEmpty: parseInt(document.getElementById('cfg-pause-empty').value || '-1', 10),
    playerIdleTimeout: parseInt(document.getElementById('cfg-idle-timeout').value || '0', 10),
    gamemode: document.getElementById('cfg-gamemode').value,
    difficulty: document.getElementById('cfg-difficulty').value,
    opPermissionLevel: parseInt(document.getElementById('cfg-op-level').value, 10),
    pvp: document.getElementById('cfg-pvp').checked,
    allowFlight: document.getElementById('cfg-flight').checked,
    hardcore: document.getElementById('cfg-hardcore').checked,
    forceGamemode: document.getElementById('cfg-force-gamemode').checked,
    onlineMode: document.getElementById('cfg-online-mode').checked,
    whiteList: document.getElementById('cfg-whitelist').checked,
    enforceWhitelist: document.getElementById('cfg-enforce-whitelist').checked,
    spawnProtection: parseInt(document.getElementById('cfg-spawn-prot').value || '0', 10),
    viewDistance: parseInt(document.getElementById('cfg-view-distance').value, 10),
    simulationDistance: parseInt(document.getElementById('cfg-sim-distance').value, 10),
    entityBroadcastRangePercentage: parseInt(document.getElementById('cfg-entity-range').value, 10),
    networkCompressionThreshold: parseInt(document.getElementById('cfg-compression').value, 10),
    syncChunkWrites: document.getElementById('cfg-sync-chunks').value === 'true',
  };

  try {
    const res = await fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (res.ok) {
      alertEl.className = 'alert text-success';
      alertEl.textContent = 'All configuration saved. Changes apply on restart.';
      alertEl.classList.remove('hidden');
      showToast('Configuration saved successfully. Changes apply on restart.');
      loadProperties();
    } else {
      alertEl.className = 'alert text-danger';
      alertEl.textContent = data.error || 'Save failed.';
      alertEl.classList.remove('hidden');
      showToast('Save failed: ' + data.error);
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Save All Changes';
    }
  }
});

// -------------------------------------------------------------
// -------------------------------------------------------------
// Enhanced Ports & Network Infrastructure Suite
// -------------------------------------------------------------
let currentPortsList = [];
let currentPortsHost = 'play.athergrid.dev';

async function loadPorts() {
  const refreshIcon = document.getElementById('refresh-ports-icon');
  if (refreshIcon) refreshIcon.classList.add('rotating-spin');

  try {
    const res = await fetch('/api/ports');
    if (!res.ok) return;
    const data = await res.json();
    currentPortsList = data.ports || [];
    currentPortsHost = data.host || currentPortsHost;
    const hostLabel = document.getElementById('main-host-label');
    if (hostLabel) hostLabel.textContent = `Host: ${currentPortsHost}`;
    const primaryPortEl = document.getElementById('stat-main-game-port');
    const primaryPort = currentPortsList.find(p => p.name === 'Primary Game Port');
    if (primaryPortEl && primaryPort) primaryPortEl.textContent = primaryPort.port;
    const voicePort = currentPortsList.find(p => p.name === 'Simple Voice Chat');
    const voicePortEl = document.getElementById('stat-voice-port');
    const voiceCard = voicePortEl?.closest('.player-stat-card');
    if (voiceCard) voiceCard.classList.toggle('hidden', !voicePort);
    if (voicePortEl) voicePortEl.textContent = voicePort ? voicePort.port : '—';

    // Update stat cards
    const statTotal = document.getElementById('stat-ports-count');
    if (statTotal) statTotal.textContent = currentPortsList.length;

    const statCustom = document.getElementById('stat-custom-ports-count');
    if (statCustom) statCustom.textContent = currentPortsList.filter(p => !p.isDefault).length;

    renderPortsTable();
  } catch (err) {
    showToast('Failed to load ports: ' + err.message);
  } finally {
    if (refreshIcon) {
      setTimeout(() => refreshIcon.classList.remove('rotating-spin'), 400);
    }
  }
}
window.loadPorts = loadPorts;

function renderPortsTable(filterText = '') {
  const tbody = document.getElementById('ports-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const query = (filterText || '').toLowerCase().trim();
  const filtered = query
    ? currentPortsList.filter(p => 
        String(p.port).includes(query) || 
        (p.name && p.name.toLowerCase().includes(query)) ||
        (p.service && p.service.toLowerCase().includes(query)) ||
        (p.protocol && p.protocol.toLowerCase().includes(query))
      )
    : currentPortsList;

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-state">${query ? 'No matching ports found for your search.' : 'No ports allocated.'}</td></tr>`;
    return;
  }

  filtered.forEach((p) => {
    const tr = document.createElement('tr');
    const isListening = p.status === 'Listening' || p.isListening;
    const statusBadge = isListening
      ? '<span class="stat-live-badge live">● Listening</span>'
      : `<span class="stat-wl-badge disabled">${p.status === 'Unknown' ? 'Unknown' : 'Not listening'}</span>`;

    let protoClass = 'protocol-tcp';
    if (p.protocol === 'UDP') protoClass = 'protocol-udp';
    else if (p.protocol === 'TCP/UDP') protoClass = 'protocol-tcpudp';

    const actionBtn = p.isDefault
      ? '<span class="badge-pill-amber">Core Locked</span>'
      : `<button class="btn-action-icon danger" onclick="deletePort(${p.port}, '${p.name || ''}')">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 6h18"/>
            <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/>
            <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
          </svg>
          <span>Release</span>
        </button>`;

    const endpoint = `${currentPortsHost}:${p.port}`;

    tr.innerHTML = `
      <td>
        <div class="port-number-pill">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect width="20" height="8" x="2" y="2" rx="2" ry="2"/>
            <rect width="20" height="8" x="2" y="14" rx="2" ry="2"/>
            <line x1="6" x2="6.01" y1="6" y2="6"/>
            <line x1="6" x2="6.01" y1="18" y2="18"/>
          </svg>
          <span>${p.port}</span>
        </div>
      </td>
      <td><span class="protocol-badge ${protoClass}">${p.protocol}</span></td>
      <td>
        <span class="service-title">${p.name || 'Custom Endpoint'}</span>
        <span class="service-desc">${p.service || (p.isDefault ? 'Primary Infrastructure' : 'Plugin Allocated Port')}</span>
      </td>
      <td>${statusBadge}${p.note ? `<span class="service-desc">${escapeHtml(p.note)}</span>` : ''}</td>
      <td>
        <button class="btn-secondary-sm" style="padding: 0.25rem 0.55rem; font-size: 0.75rem;" onclick="copyEndpoint('${endpoint}', this)" title="Copy ${endpoint}">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect width="14" height="14" x="8" y="8" rx="2" ry="2"/>
            <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>
          </svg>
          <span>${endpoint}</span>
        </button>
      </td>
      <td style="text-align: right;">${actionBtn}</td>
    `;
    tbody.appendChild(tr);
  });
}

function copyEndpoint(text, btn) {
  navigator.clipboard.writeText(text).then(() => {
    showToast(`Copied: ${text}`);
    if (btn) {
      const orig = btn.innerHTML;
      btn.innerHTML = `<span style="color:#10b981; font-weight:700;">✓ Copied</span>`;
      setTimeout(() => { btn.innerHTML = orig; }, 1500);
    }
  });
}
window.copyEndpoint = copyEndpoint;

function applyPortPreset(port, name, protocol) {
  const portInput = document.getElementById('new-port-number');
  const nameInput = document.getElementById('new-port-name');
  const protocolSelect = document.getElementById('new-port-protocol');
  if (portInput) portInput.value = port;
  if (nameInput) nameInput.value = name;
  if (protocolSelect) protocolSelect.value = protocol;
}
window.applyPortPreset = applyPortPreset;

async function deletePort(portNum, serviceName = '') {
  const confirmed = await showConfirmModal({
    title: 'Release Port Allocation',
    message: `Are you sure you want to release port ${portNum}?`,
    submsg: serviceName ? `Service "${serviceName}" will be unbound from the host.` : 'Any plugin utilizing this port will lose network binding.',
    confirmText: 'Release Port',
    isDanger: true,
  });

  if (!confirmed) return;

  try {
    const res = await fetch(`/api/ports/${portNum}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) {
      showToast(`Port ${portNum} released successfully.`);
      loadPorts();
    } else {
      showToast('Error: ' + data.error);
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  }
}
window.deletePort = deletePort;

function copyText(txt) {
  navigator.clipboard.writeText(txt).then(() => {
    showToast(`Copied: ${txt}`);
  });
}
window.copyText = copyText;

const portModal = document.getElementById('port-modal');
document.getElementById('btn-open-add-port')?.addEventListener('click', () => {
  if (portModal) portModal.classList.remove('hidden');
});
document.getElementById('btn-port-close')?.addEventListener('click', () => {
  if (portModal) portModal.classList.add('hidden');
});
document.getElementById('btn-port-confirm')?.addEventListener('click', async () => {
  const btn = document.getElementById('btn-port-confirm');
  const portNum = parseInt(document.getElementById('new-port-number').value, 10);
  const portName = document.getElementById('new-port-name').value.trim();
  const protocol = document.getElementById('new-port-protocol').value;

  if (!portNum || portNum < 1024 || portNum > 65535) {
    showToast('Port must be between 1024 and 65535');
    return;
  }
  if (!portName) {
    showToast('Please enter a service name or description');
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Allocating...';
  }

  try {
    const res = await fetch('/api/ports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ port: portNum, name: portName, protocol })
    });
    const data = await res.json();
    if (res.ok) {
      showToast('Port allocated successfully.');
      if (portModal) portModal.classList.add('hidden');
      document.getElementById('new-port-number').value = '';
      document.getElementById('new-port-name').value = '';
      loadPorts();
    } else {
      showToast('Failed to allocate port: ' + data.error);
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Confirm Port Allocation';
    }
  }
});

// Search input listener for ports
document.getElementById('ports-search-input')?.addEventListener('input', (e) => {
  renderPortsTable(e.target.value);
});

// Refresh button listener for ports
document.getElementById('btn-refresh-ports')?.addEventListener('click', loadPorts);

// -------------------------------------------------------------
// -------------------------------------------------------------
// Worlds Management (Modern Dimensions Suite)
// -------------------------------------------------------------
async function loadWorlds() {
  const refreshIcon = document.getElementById('refresh-worlds-icon');
  if (refreshIcon) refreshIcon.classList.add('rotating-spin');

  try {
    const res = await fetch('/api/worlds');
    if (!res.ok) return;
    const data = await res.json();
    const worlds = data.worlds || [];
    const activeWorld = data.activeWorld || 'world';
    const heroWorldEl = document.querySelector('.hero-world-code');
    if (heroWorldEl) heroWorldEl.textContent = activeWorld;

    // Update Overview stats
    const activeNameEl = document.getElementById('stat-active-world-name');
    if (activeNameEl) activeNameEl.textContent = activeWorld;

    const totalSize = worlds.reduce((acc, w) => acc + (parseFloat(w.sizeMb) || 0), 0);
    const totalSizeEl = document.getElementById('stat-total-worlds-size');
    if (totalSizeEl) totalSizeEl.textContent = `${totalSize.toFixed(1)} MB`;

    // Dashboard card sync
    const activeW = worlds.find(w => w.isActive) || worlds[0];
    if (activeW) {
      const worldSizeEl = document.getElementById('val-world-size');
      if (worldSizeEl) worldSizeEl.textContent = `${activeW.sizeMb} MB`;
      const dimBars = document.querySelector('.dimension-mini-bars');
      if (dimBars && activeW.dimensions) {
        const ow = activeW.dimensions.find(d => d.type === 'overworld');
        const ne = activeW.dimensions.find(d => d.type === 'nether');
        const en = activeW.dimensions.find(d => d.type === 'end');
        dimBars.innerHTML = `
          <span class="dim-pill" title="Overworld">Overworld ${ow ? Math.round(parseFloat(ow.sizeMb)) + 'M' : '0M'}</span>
          <span class="dim-pill" title="The Nether">Nether ${ne && ne.exists ? Math.round(parseFloat(ne.sizeMb)) + 'M' : '0M'}</span>
          <span class="dim-pill" title="The End">End ${en && en.exists ? Math.round(parseFloat(en.sizeMb)) + 'M' : '0M'}</span>
        `;
      }
    }

    const container = document.getElementById('worlds-container');
    if (!container) return;
    container.innerHTML = '';

    if (worlds.length === 0) {
      container.innerHTML = '<p class="empty-state">No world directories found.</p>';
      return;
    }

    worlds.forEach((w) => {
      const card = document.createElement('div');
      card.className = `world-card ${w.isActive ? 'active-world-card' : ''}`;

      const activeBadge = w.isActive
        ? '<span class="stat-live-badge live">● Active World</span>'
        : `<button class="btn-secondary-sm" onclick="setActiveWorld('${w.name}')">Set as Active</button>`;

      const owDim = w.dimensions?.find(d => d.type === 'overworld');
      const netherDim = w.dimensions?.find(d => d.type === 'nether');
      const endDim = w.dimensions?.find(d => d.type === 'end');

      const netherAction = netherDim && netherDim.exists
        ? `<button class="btn-action-icon danger" onclick="resetDimension('${w.name}', 'nether')">
             <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 21H3v-5"/></svg>
             <span>Reset Nether</span>
           </button>`
        : '<span class="text-muted" style="font-size:0.75rem;">Unvisited</span>';

      const endAction = endDim && endDim.exists
        ? `<button class="btn-action-icon danger" onclick="resetDimension('${w.name}', 'end')">
             <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 21H3v-5"/></svg>
             <span>Reset End</span>
           </button>`
        : '<span class="text-muted" style="font-size:0.75rem;">Unvisited</span>';

      const modDate = w.lastModified ? new Date(w.lastModified).toLocaleDateString() : 'Active';

      card.innerHTML = `
        <div class="world-header-row">
          <div class="world-title-group">
            <div class="dim-icon overworld">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"/>
                <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/>
                <path d="M2 12h20"/>
              </svg>
            </div>
            <span class="world-name-title">${w.name}</span>
          </div>
          <div>${activeBadge}</div>
        </div>

        <div class="world-meta-info">
          <span class="world-meta-item">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
            <span>Total: <strong>${w.sizeMb} MB</strong></span>
          </span>
          <span>•</span>
          <span class="world-meta-item">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
            <span>Modified: ${modDate}</span>
          </span>
        </div>

        <div class="dimension-section-title">Dimensions & Terrain Regeneration</div>
        
        <div class="dimension-box">
          <div class="dim-identity">
            <div class="dim-icon overworld">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m2 22 10-10 10 10"/><path d="M12 12v10"/></svg>
            </div>
            <div class="dim-info-col">
              <span class="dim-name-text">Overworld (Surface)</span>
              <span class="dim-size-text">${owDim ? owDim.sizeMb + ' MB' : '0 MB'} • Default Spawn</span>
            </div>
          </div>
          <span class="dimension-default" aria-label="Default world">Default</span>
        </div>

        <div class="dimension-box">
          <div class="dim-identity">
            <div class="dim-icon nether">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>
            </div>
            <div class="dim-info-col">
              <span class="dim-name-text">The Nether (DIM-1)</span>
              <span class="dim-size-text">${netherDim && netherDim.exists ? netherDim.sizeMb + ' MB' : 'Not generated'}</span>
            </div>
          </div>
          <div>${netherAction}</div>
        </div>

        <div class="dimension-box">
          <div class="dim-identity">
            <div class="dim-icon end">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="m4.93 4.93 4.24 4.24"/><path d="m14.83 9.17 4.24-4.24"/><path d="m14.83 14.83 4.24 4.24"/><path d="m9.17 14.83-4.24 4.24"/></svg>
            </div>
            <div class="dim-info-col">
              <span class="dim-name-text">The End (DIM1)</span>
              <span class="dim-size-text">${endDim && endDim.exists ? endDim.sizeMb + ' MB' : 'Not generated'}</span>
            </div>
          </div>
          <div>${endAction}</div>
        </div>
      `;
      container.appendChild(card);
    });
  } catch (err) {
    showToast('Failed to load worlds: ' + err.message);
  } finally {
    if (refreshIcon) {
      setTimeout(() => refreshIcon.classList.remove('rotating-spin'), 400);
    }
  }
}
window.loadWorlds = loadWorlds;

async function setActiveWorld(worldName) {
  const confirmed = await showConfirmModal({
    title: 'Switch Active World Target',
    message: `Switch active server world to "${worldName}"?`,
    submsg: 'A Minecraft server restart is required for terrain changes to take effect in server.properties.',
    confirmText: 'Switch World',
    isDanger: false,
  });
  if (!confirmed) return;

  try {
    const res = await fetch('/api/worlds/set-active', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ worldName })
    });
    const data = await res.json();
    if (res.ok) {
      showToast(`Active world switched to "${worldName}". Restart server to apply.`);
      loadWorlds();
    } else {
      showToast('Error: ' + data.error);
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  }
}
window.setActiveWorld = setActiveWorld;

async function resetDimension(worldName, dimension) {
  const dimName = dimension === 'nether' ? 'The Nether' : 'The End';
  const confirmed = await showConfirmModal({
    title: `Safe Reset: ${dimName}`,
    message: `Are you SURE you want to regenerate ${dimName} for world "${worldName}"?`,
    submsg: 'All existing chunks in this dimension will be archived into a pre-reset backup, then wiped. Fresh vanilla/paper terrain will generate when players next enter a portal.',
    confirmText: `Reset ${dimName}`,
    isDanger: true,
  });
  if (!confirmed) return;

  showToast(`Resetting ${dimName}...`);
  try {
    const res = await fetch('/api/worlds/reset-dimension', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ worldName, dimension })
    });
    const data = await res.json();
    if (res.ok) {
      showToast(`${dimName} reset successfully. Fresh chunks will generate.`);
      loadWorlds();
    } else {
      showToast('Reset failed: ' + data.error);
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  }
}
window.resetDimension = resetDimension;

const worldModal = document.getElementById('world-modal');
document.getElementById('btn-open-new-world')?.addEventListener('click', () => {
  if (worldModal) worldModal.classList.remove('hidden');
});
document.getElementById('btn-world-close')?.addEventListener('click', () => {
  if (worldModal) worldModal.classList.add('hidden');
});
document.getElementById('btn-world-confirm')?.addEventListener('click', async () => {
  const btn = document.getElementById('btn-world-confirm');
  const name = document.getElementById('new-world-name').value.trim();
  if (!name) {
    showToast('Please enter a world folder name');
    return;
  }
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Creating...';
  }
  try {
    const res = await fetch('/api/worlds/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    const data = await res.json();
    if (res.ok) {
      showToast(`World "${name}" folder created.`);
      if (worldModal) worldModal.classList.add('hidden');
      document.getElementById('new-world-name').value = '';
      loadWorlds();
    } else {
      showToast('Failed to create world: ' + data.error);
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Create World';
    }
  }
});

// Refresh button for worlds
document.getElementById('btn-refresh-worlds')?.addEventListener('click', loadWorlds);

// -------------------------------------------------------------
// Server Software & Dynamic Extension Ecosystem Hub
// -------------------------------------------------------------
let currentSoftwareState = { software: 'Paper', version: '26.2', type: 'plugins', loader: null, flavor: null };
let currentHybridSegment = 'plugins'; // 'plugins' or 'mods' (for Arclight)
let cachedSoftwareVersions = {};
let allPlugins = [];
let allPluginDataFolders = [];
let allPluginMetadata = {};
let allPluginIndex = { items: {}, byFilename: {}, bySlug: {} };
let allMods = [];
let allModMetadata = {};
let allModIndex = { items: {}, byFilename: {}, bySlug: {} };
let activeModLoader = 'all';
let activeModCategory = '';

function formatVersionLabel(value) {
  const version = String(value || '').trim();
  if (!version) return '';
  if (/^v(?:\d|$)/i.test(version)) return version;
  if (/^(?:bukkit|paper|fabric|forge|neoforge)-/i.test(version)) return version;
  return `v${version}`;
}
let activePluginCategory = '';

// Dynamic Ecosystem UI Synchronizer
function updateEcosystemUI(state) {
  if (state) {
    currentSoftwareState = { ...currentSoftwareState, ...state };
  }
  const type = currentSoftwareState.type || 'plugins';
  const name = currentSoftwareState.software || 'Paper';

  // 1. Sidebar Navigation Label
  const navPluginsText = document.getElementById('nav-plugins-text');
  if (navPluginsText) {
    if (type === 'plugins') navPluginsText.textContent = 'Plugins';
    else if (type === 'mods') navPluginsText.textContent = 'Mods';
    else if (type === 'hybrid') navPluginsText.textContent = 'Plugins & Mods';
    else if (type === 'vanilla') navPluginsText.textContent = 'Extensions';
  }

  // 2. Dashboard Quick Dock Card
  const dockPluginsTitle = document.getElementById('dock-plugins-title');
  const dockPluginsSub = document.getElementById('dock-plugins-sub');
  if (dockPluginsTitle) {
    if (type === 'plugins') {
      dockPluginsTitle.textContent = 'Plugin Marketplace';
      if (dockPluginsSub) dockPluginsSub.textContent = 'Direct Modrinth discovery';
    } else if (type === 'mods') {
      dockPluginsTitle.textContent = 'Mod Marketplace';
      if (dockPluginsSub) dockPluginsSub.textContent = 'Fabric & Forge discovery';
    } else if (type === 'hybrid') {
      dockPluginsTitle.textContent = 'Plugins & Mods';
      if (dockPluginsSub) dockPluginsSub.textContent = 'Dual extension ecosystem';
    } else if (type === 'vanilla') {
      dockPluginsTitle.textContent = 'Extensions';
      if (dockPluginsSub) dockPluginsSub.textContent = 'Vanilla core active';
    }
  }

  // 3. Tab Header & Subtitle
  const pageTitle = document.getElementById('plugins-page-title');
  const pageSub = document.getElementById('plugins-page-subtitle');
  const btnInstallUrl = document.getElementById('btn-install-url-text');
  if (pageTitle) {
    if (type === 'plugins') {
      pageTitle.textContent = 'Plugin Manager';
      if (pageSub) pageSub.textContent = 'Manage installed Bukkit/Paper plugins, toggle activation states, inspect file sizes, or discover and 1-click install from Modrinth';
      if (btnInstallUrl) btnInstallUrl.textContent = 'Install Plugin (.jar)';
    } else if (type === 'mods') {
      pageTitle.textContent = 'Mod Manager';
      if (pageSub) pageSub.textContent = `Manage installed ${name} mods in /mods/, toggle jars, inspect file sizes, or discover and 1-click install from Modrinth`;
      if (btnInstallUrl) btnInstallUrl.textContent = 'Install Mod (.jar)';
    } else if (type === 'hybrid') {
      pageTitle.textContent = 'Hybrid Extension Hub (Plugins & Mods)';
      if (pageSub) pageSub.textContent = 'Arclight runs both Bukkit/Paper plugins and Forge/Fabric mods simultaneously in separated environments';
      if (btnInstallUrl) btnInstallUrl.textContent = 'Install Jar URL';
    } else if (type === 'vanilla') {
      pageTitle.textContent = 'Server Extensions';
      if (pageSub) pageSub.textContent = 'Extension management for official Minecraft servers';
    }
  }

  // 4. Plugin Settings Sidebar Link (Hidden for mod-only and vanilla)
  const navConfigsBtn = document.querySelector('.nav-btn[data-tab="tab-plugin-configs"]');
  if (navConfigsBtn) {
    navConfigsBtn.style.display = (type === 'mods' || type === 'vanilla') ? 'none' : 'flex';
  }

  // 5. Container & Segment Visibility
  const hybridSegment = document.getElementById('hybrid-ecosystem-segment');
  const pluginsContainer = document.getElementById('container-plugins-ecosystem');
  const modsContainer = document.getElementById('container-mods-ecosystem');
  const vanillaNotice = document.getElementById('view-vanilla-notice');
  const statsGrid = document.getElementById('ecosystem-stats-grid');
  const btnInstallUrlWrap = document.getElementById('btn-open-install-plugin');

  if (type === 'plugins') {
    if (statsGrid) statsGrid.style.display = 'grid';
    if (btnInstallUrlWrap) btnInstallUrlWrap.style.display = 'inline-flex';
    if (hybridSegment) hybridSegment.style.display = 'none';
    if (pluginsContainer) pluginsContainer.style.display = 'block';
    if (modsContainer) modsContainer.style.display = 'none';
    if (vanillaNotice) vanillaNotice.classList.add('hidden');
    updateStatsLabels('plugins');
    loadPlugins();
  } else if (type === 'mods') {
    if (statsGrid) statsGrid.style.display = 'grid';
    if (btnInstallUrlWrap) btnInstallUrlWrap.style.display = 'inline-flex';
    if (hybridSegment) hybridSegment.style.display = 'none';
    if (pluginsContainer) pluginsContainer.style.display = 'none';
    if (modsContainer) modsContainer.style.display = 'block';
    if (vanillaNotice) vanillaNotice.classList.add('hidden');
    updateStatsLabels('mods');
    if (currentSoftwareState.loader) {
      setModLoaderFilter(currentSoftwareState.loader);
    }
    loadMods();
  } else if (type === 'hybrid') {
    if (statsGrid) statsGrid.style.display = 'grid';
    if (btnInstallUrlWrap) btnInstallUrlWrap.style.display = 'inline-flex';
    if (hybridSegment) hybridSegment.style.display = 'flex';
    if (vanillaNotice) vanillaNotice.classList.add('hidden');
    switchHybridSegment(currentHybridSegment || 'plugins');
  } else if (type === 'vanilla') {
    if (statsGrid) statsGrid.style.display = 'none';
    if (btnInstallUrlWrap) btnInstallUrlWrap.style.display = 'none';
    if (hybridSegment) hybridSegment.style.display = 'none';
    if (pluginsContainer) pluginsContainer.style.display = 'none';
    if (modsContainer) modsContainer.style.display = 'none';
    if (vanillaNotice) vanillaNotice.classList.remove('hidden');
  }
}
window.updateEcosystemUI = updateEcosystemUI;

function updateStatsLabels(mode) {
  const lblTotal = document.getElementById('stat-lbl-total');
  const lblActive = document.getElementById('stat-lbl-active');
  const lblDisabled = document.getElementById('stat-lbl-disabled');
  if (mode === 'mods') {
    if (lblTotal) lblTotal.textContent = 'Total Mods';
    if (lblActive) lblActive.textContent = 'Active Mods';
    if (lblDisabled) lblDisabled.textContent = 'Disabled Mods';
  } else {
    if (lblTotal) lblTotal.textContent = 'Total Plugins';
    if (lblActive) lblActive.textContent = 'Active Plugins';
    if (lblDisabled) lblDisabled.textContent = 'Disabled Plugins';
  }
}

function switchHybridSegment(segment) {
  currentHybridSegment = segment;
  const btnPlugins = document.getElementById('seg-btn-plugins');
  const btnMods = document.getElementById('seg-btn-mods');
  const pluginsContainer = document.getElementById('container-plugins-ecosystem');
  const modsContainer = document.getElementById('container-mods-ecosystem');

  if (segment === 'mods') {
    if (btnPlugins) btnPlugins.classList.remove('active');
    if (btnMods) btnMods.classList.add('active');
    if (pluginsContainer) pluginsContainer.style.display = 'none';
    if (modsContainer) modsContainer.style.display = 'block';
    updateStatsLabels('mods');
    loadMods();
  } else {
    if (btnPlugins) btnPlugins.classList.add('active');
    if (btnMods) btnMods.classList.remove('active');
    if (pluginsContainer) pluginsContainer.style.display = 'block';
    if (modsContainer) modsContainer.style.display = 'none';
    updateStatsLabels('plugins');
    loadPlugins();
  }
}
window.switchHybridSegment = switchHybridSegment;

function refreshActiveEcosystem() {
  const type = currentSoftwareState.type || 'plugins';
  if (type === 'mods') {
    loadMods();
  } else if (type === 'hybrid') {
    if (currentHybridSegment === 'mods') loadMods();
    else loadPlugins();
  } else if (type === 'plugins') {
    loadPlugins();
  }
}
window.refreshActiveEcosystem = refreshActiveEcosystem;

// JVM memory allocation modal. Values are validated again by the server
// against the host's physical memory before the systemd unit is changed.
let currentMemoryAllocation = null;

function formatRamMb(mb) {
  const value = Number(mb) || 0;
  return value % 1024 === 0 ? `${value / 1024} GB` : `${(value / 1024).toFixed(1)} GB`;
}

async function loadSoftware() {
  try {
    const [resSw, resCat] = await Promise.all([
      fetch('/api/software'),
      fetch('/api/software/catalog')
    ]);

    let currentData = null;
    if (resSw.ok) {
      currentData = await resSw.json();
      currentSoftwareState = {
        software: currentData.software || 'Paper',
        version: currentData.version || '26.2',
        type: currentData.type || 'plugins',
        loader: currentData.loader || null,
        flavor: currentData.flavor || null,
        build: currentData.currentBuild || null
      };

      const statusTag = document.getElementById('sw-status-tag');
      const latestTag = document.getElementById('sw-latest-tag');
      const btnUpdate = document.getElementById('btn-update-paper');
      const javaVer = document.getElementById('sw-java-ver');
      const buildsList = document.getElementById('sw-builds-list');
      const swDesc = document.getElementById('sw-desc');
      const swEnginePill = document.getElementById('sw-engine-pill-text');
      const statSwName = document.getElementById('stat-sw-name');
      const statSwVersion = document.getElementById('stat-sw-version');
      const statSwBadge = document.getElementById('stat-sw-badge');

      const swName = currentData.software || 'Paper';
      const swVer = currentData.version || '26.2';
      const buildNum = currentData.currentBuild ? `#${currentData.currentBuild}` : '';
      const isPaper = swName.toLowerCase() === 'paper';

      if (statSwName) statSwName.textContent = swName;
      if (statSwVersion) statSwVersion.textContent = `${swVer} ${buildNum}`.trim();
      if (statSwBadge) {
        statSwBadge.textContent = currentData.updateAvailable ? 'UPDATE' : 'STABLE';
        statSwBadge.className = currentData.updateAvailable ? 'stat-live-badge update' : 'stat-live-badge';
      }
      if (swEnginePill) swEnginePill.textContent = `Core: ${swName} ${swVer}`;
      const heroEngineLabel = document.querySelector('.hero-engine-label');
      if (heroEngineLabel) heroEngineLabel.textContent = `${swName} ${swVer}`;

      if (statusTag) statusTag.textContent = `${swName} ${swVer} ${buildNum}`.trim();
      if (btnUpdate) {
        btnUpdate.classList.toggle('hidden', !isPaper);
        if (currentData.latest?.build) btnUpdate.dataset.build = currentData.latest.build;
      }
      if (javaVer && currentData.current?.javaVersion) javaVer.textContent = currentData.current.javaVersion;
      if (swDesc) {
        const javaLabel = currentData.current?.javaVersion || 'the configured Java runtime';
        swDesc.textContent = `Running ${swName} ${swVer} on ${javaLabel} with Aikar memory management flags and low-latency tick scheduling.`;
      }


      if (isPaper && currentData.updateAvailable && currentData.latest?.build) {
        if (latestTag) {
          latestTag.textContent = `New Build #${currentData.latest.build} Available`;
          latestTag.style.color = 'var(--primary)';
          latestTag.style.borderColor = 'rgba(74, 158, 255, 0.4)';
        }
        if (btnUpdate) {
          btnUpdate.disabled = false;
          btnUpdate.innerHTML = `<span>1-Click Update to Build #${currentData.latest.build}</span>`;
        }
      } else if (isPaper) {
        if (latestTag) {
          latestTag.textContent = `Up to Date (${swName} ${swVer})`;
          latestTag.style.color = 'var(--success)';
          latestTag.style.borderColor = 'rgba(34, 197, 94, 0.3)';
        }
        if (btnUpdate) {
          btnUpdate.disabled = true;
          btnUpdate.innerHTML = `<span>Latest Build Installed</span>`;
        }
      } else if (latestTag) {
        latestTag.textContent = `${swName} version updates are available below`;
        latestTag.style.color = 'var(--text-secondary)';
        latestTag.style.borderColor = 'var(--border-subtle)';
      }

      if (buildsList) {
        const changelogCard = buildsList.closest('.content-card');
        if (changelogCard) changelogCard.classList.remove('hidden');
        buildsList.innerHTML = '';
        if (!currentData.latest?.changelog || currentData.latest.changelog.length === 0) {
          buildsList.innerHTML = '<li class="empty-state">Release notes are unavailable for this version. <a href="https://papermc.io/downloads/paper" target="_blank" rel="noopener noreferrer">View official releases</a></li>';
        } else {
          currentData.latest.changelog.slice(-10).reverse().forEach(entry => {
            const li = document.createElement('li');
            li.style.padding = '10px 0';
            li.style.borderBottom = '1px solid var(--border-subtle)';
            li.style.fontSize = '13px';
            li.innerHTML = `
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                <span style="font-family: var(--font-mono); font-weight: 600; color: var(--primary); font-size: 13px;">Build #${escapeHtml(String(entry.build))}</span>
                <span style="color: var(--text-muted); font-size: 12px;">${entry.time ? new Date(entry.time).toLocaleDateString() : ''}</span>
              </div>
              <div style="color: var(--text-dim); line-height: 1.4;">${escapeHtml(entry.summary || 'No release notes supplied for this build.')}</div>
            `;
            buildsList.appendChild(li);
          });
        }
      }

      // Synchronize extension ecosystem
      updateEcosystemUI(currentSoftwareState);

      const verSelect = document.getElementById('sw-version-selector');
      if (verSelect) {
        populateSoftwareVersionDropdown(swName, swVer);
      }
    }
  } catch (err) {
    showToast('Failed to load software: ' + err.message);
  }
}
window.loadSoftware = loadSoftware;

async function populateSoftwareVersionDropdown(softwareName, currentVer) {
  const verSelect = document.getElementById('sw-version-selector');
  if (!verSelect) return;

  try {
    const res = await fetch(`/api/software/versions?software=${encodeURIComponent((softwareName || 'Paper').toLowerCase())}`);
    let versions = [];
    if (res.ok) {
      const d = await res.json();
      versions = d.versions || [];
    }
    if (!versions.length) {
      versions = [currentVer, '26.2', '26.1.2', '1.21.4', '1.21.3', '1.21.1', '1.20.6', '1.20.4', '1.20.2', '1.20.1', '1.19.4', '1.18.2', '1.16.5']
        .filter(Boolean)
        .filter((version, index, list) => list.indexOf(version) === index);
    }
    verSelect.innerHTML = '';
    versions.forEach(v => {
      const opt = document.createElement('option');
      opt.value = v;
      const isCur = v === currentVer;
      opt.textContent = isCur ? `${v} (Installed)` : v;
      if (isCur) opt.selected = true;
      verSelect.appendChild(opt);
    });
  } catch (_) {}
}

function compareVersions(v1, v2) {
  const p1 = (v1 || '').split('.').map(n => parseInt(n, 10) || 0);
  const p2 = (v2 || '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(p1.length, p2.length); i++) {
    const num1 = p1[i] || 0;
    const num2 = p2[i] || 0;
    if (num1 > num2) return 1;
    if (num1 < num2) return -1;
  }
  return 0;
}

let pendingTargetVersion = null;

function setupSoftwareVersionControl() {
  const applyBtn = document.getElementById('btn-apply-version-change');
  const selector = document.getElementById('sw-version-selector');
  const downgradeModal = document.getElementById('downgrade-warning-modal');
  const ackCheckbox = document.getElementById('ack-downgrade-risk');
  const proceedBtn = document.getElementById('btn-downgrade-proceed');
  const cancelBtn = document.getElementById('btn-downgrade-cancel');
  const closeBtn = document.getElementById('btn-downgrade-close');

  applyBtn?.addEventListener('click', async () => {
    const targetVer = selector?.value;
    const currentVer = currentSoftwareState?.version || '26.2';
    if (!targetVer) return;

    if (targetVer === currentVer) {
      showToast(`Version ${targetVer} is already installed.`);
      return;
    }

    const isDowngrade = compareVersions(targetVer, currentVer) < 0;

    if (isDowngrade) {
      pendingTargetVersion = targetVer;
      const currVerEl = document.getElementById('warn-curr-ver');
      const targetVerEl = document.getElementById('warn-target-ver');
      if (currVerEl) currVerEl.textContent = currentVer;
      if (targetVerEl) targetVerEl.textContent = targetVer;
      if (ackCheckbox) ackCheckbox.checked = false;
      if (proceedBtn) proceedBtn.disabled = true;
      downgradeModal?.classList.remove('hidden');
    } else {
      executeSoftwareSwitch(currentSoftwareState.software || 'Paper', targetVer);
    }
  });

  ackCheckbox?.addEventListener('change', (e) => {
    if (proceedBtn) proceedBtn.disabled = !e.target.checked;
  });

  function closeDowngradeModal() {
    downgradeModal?.classList.add('hidden');
    pendingTargetVersion = null;
  }

  cancelBtn?.addEventListener('click', closeDowngradeModal);
  closeBtn?.addEventListener('click', closeDowngradeModal);

  proceedBtn?.addEventListener('click', () => {
    if (pendingTargetVersion) {
      const ver = pendingTargetVersion;
      closeDowngradeModal();
      executeSoftwareSwitch(currentSoftwareState.software || 'Paper', ver);
    }
  });
}

async function executeSoftwareSwitch(software, version) {
  showToast(`Creating safety snapshot and switching to ${software} ${version}...`);
  try {
    const res = await fetch('/api/software/switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ software, version })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to switch software');

    showToast(`Successfully updated to ${software} ${version}! Restart server to apply.`);
    loadSoftware();
    loadBackups();
  } catch (err) {
    showToast('Software switch error: ' + err.message);
  }
}

document.getElementById('btn-refresh-software')?.addEventListener('click', () => {
  showToast('Checking software engines & builds...');
  loadSoftware();
});

document.getElementById('btn-update-paper')?.addEventListener('click', async () => {
  const isRunning = await new Promise(resolve => {
    fetch('/api/status')
      .then(r => r.json())
      .then(d => resolve(d.running || false))
      .catch(() => resolve(false));
  });

  if (isRunning) {
    showToast('Please stop the server before updating the server core executable.');
    return;
  }

  const confirmed = await showConfirmModal({
    title: 'Update PaperMC Core?',
    message: 'Update your Paper server to the latest available upstream build.',
    submsg: 'The current server.jar will be backed up before updating. Start the server after the update completes.',
    confirmText: 'Download & Update',
    isDanger: false
  });
  if (!confirmed) return;

  const btn = document.getElementById('btn-update-paper');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Downloading & Updating...';
  }
  showToast('Updating Paper server jar from PaperMC API...');
  try {
    const requestedBuild = Number.parseInt(btn?.dataset.build || '', 10);
    const res = await fetch('/api/software/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Number.isInteger(requestedBuild) ? { build: requestedBuild } : {})
    });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || 'Paper updated successfully.');
      loadSoftware();
    } else {
      showToast('Update failed: ' + data.error);
    }
  } catch (err) {
    showToast('Network error during update: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Check & Update Build';
    }
  }
});

// -------------------------------------------------------------
// Plugins Manager Suite (Bukkit / Paper / Purpur / Folia)
// -------------------------------------------------------------
// Sub-tab switching for Plugins
document.getElementById('subtab-plugins-installed')?.addEventListener('click', () => {
  document.getElementById('subtab-plugins-installed')?.classList.add('active');
  document.getElementById('subtab-plugins-modrinth')?.classList.remove('active');
  document.getElementById('view-installed-plugins')?.classList.remove('hidden');
  document.getElementById('view-modrinth-store')?.classList.add('hidden');
});

document.getElementById('subtab-plugins-modrinth')?.addEventListener('click', () => {
  document.getElementById('subtab-plugins-modrinth')?.classList.add('active');
  document.getElementById('subtab-plugins-installed')?.classList.remove('active');
  document.getElementById('view-modrinth-store')?.classList.remove('hidden');
  document.getElementById('view-installed-plugins')?.classList.add('hidden');
  if (!document.getElementById('modrinth-results-grid')?.hasAttribute('data-loaded')) {
    searchModrinthPlugins('');
  }
});

async function loadPlugins() {
  try {
    const res = await fetch('/api/plugins');
    if (!res.ok) return;
    const data = await res.json();
    allPlugins = data.plugins || [];
    allPluginDataFolders = (data.dataFolders || []).map(f => f.toLowerCase());
    allPluginIndex = data.installedIndex || { items: data.installedMetadata || {}, byFilename: {}, bySlug: {} };
    allPluginMetadata = allPluginIndex.items || data.installedMetadata || {};

    const total = allPlugins.length;
    const enabled = allPlugins.filter(p => p.isEnabled ?? p.enabled).length;
    const disabled = total - enabled;
    const totalSizeMb = allPlugins.reduce((sum, p) => sum + (parseFloat(p.sizeMb) || 0), 0).toFixed(1);

    const statTotal = document.getElementById('stat-plugins-total');
    const statEnabled = document.getElementById('stat-plugins-enabled');
    const statDisabled = document.getElementById('stat-plugins-disabled');
    const statSize = document.getElementById('stat-plugins-size');
    const subtabCount = document.getElementById('installed-plugins-count-badge');

    if (statTotal) statTotal.textContent = total;
    if (statEnabled) statEnabled.textContent = enabled;
    if (statDisabled) statDisabled.textContent = disabled;
    if (statSize) statSize.textContent = `${totalSizeMb} MB`;
    if (subtabCount) subtabCount.textContent = total;

    renderPluginsTable();
  } catch (err) {
    showToast('Failed to load plugins: ' + err.message);
  }
}
window.loadPlugins = loadPlugins;

function renderPluginsTable() {
  const tbody = document.getElementById('plugins-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const q = document.getElementById('plugin-search-input')?.value.toLowerCase().trim() || '';
  const filtered = allPlugins.filter(p => {
    if (!q) return true;
    const disp = p.modrinth?.title || p.name;
    return disp.toLowerCase().includes(q) || p.filename.toLowerCase().includes(q);
  });

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="empty-state">No matching plugins found in /plugins/.</td></tr>';
    return;
  }

  filtered.forEach(p => {
    const tr = document.createElement('tr');
    const isEnabled = p.isEnabled ?? p.enabled;
    const statusPill = `<span class="plugin-health ${p.runtimeState === 'failed' ? 'text-danger' : ''}" title="${escapeHtml(p.runtimeNote || '')}">${escapeHtml(p.runtimeLabel || (isEnabled ? 'Installed' : 'Disabled'))}</span>`;

    const isVerified = !!p.modrinth?.verified;
    const verifiedBadge = isVerified
      ? `<span class="badge-modrinth-verified"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg> Modrinth</span>`
      : `<span class="badge-custom-external">Custom / External</span>`;
    const versionBadge = p.modrinth?.version ? `<span class="badge-version-pill">${formatVersionLabel(p.modrinth.version)}</span>` : '';
    const displayName = p.modrinth?.title || p.name;
    const iconUrl = p.modrinth?.iconUrl;

    const iconHtml = iconUrl
      ? `<img src="${iconUrl}" alt="${displayName}" style="width:32px; height:32px; border-radius:6px; object-fit:cover; flex-shrink:0; border:1px solid rgba(255,255,255,0.08);" onerror="this.style.display='none'">`
      : `<div class="card-icon-bubble ${isEnabled ? 'bubble-emerald' : 'bubble-slate'}" style="width:32px; height:32px; flex-shrink:0;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>
          </svg>
        </div>`;

    const detailsBtn = (isVerified && p.modrinth?.projectId)
      ? `<button type="button" class="btn-details-plugin" onclick="openModrinthDetail('${p.modrinth.projectId}', 'plugin')">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
          Versions
        </button>`
      : '';

    tr.innerHTML = `
      <td>
        <div style="display:flex; align-items:center; gap:10px;">
          ${iconHtml}
          <div>
            <div class="plugin-item-title">${displayName}</div>
            <div class="plugin-meta-subrow">
              ${verifiedBadge}
              ${versionBadge}
            </div>
          </div>
        </div>
      </td>
      <td><span style="font-family: var(--font-mono); font-size: 12px; color: var(--text-secondary); background:rgba(255,255,255,0.04); padding:2px 6px; border-radius:4px; border:1px solid var(--border-subtle);">${p.filename}</span></td>
      <td><span style="font-family: var(--font-mono); font-size: 12px; color: var(--text-muted);">${p.sizeMb || '0'} MB</span></td>
      <td>${statusPill}</td>
      <td style="text-align: right;">
        <div style="display: inline-flex; align-items: center; gap: 8px;">
          ${detailsBtn}
          <button class="btn-${isEnabled ? 'secondary' : 'primary'}-sm" onclick="togglePlugin('${p.filename}')">
            ${isEnabled ? 'Disable' : 'Enable'}
          </button>
          <button class="btn-text-sm text-danger" onclick="deletePlugin('${p.filename}')">Delete</button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

document.getElementById('plugin-search-input')?.addEventListener('input', renderPluginsTable);

async function syncPluginsIndex() {
  const btn = document.getElementById('btn-sync-plugins-index');
  const originalHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.classList.add('syncing');
    btn.disabled = true;
    const textSpan = btn.querySelector('.sync-text');
    if (textSpan) textSpan.textContent = 'Syncing...';
  }
  try {
    const res = await fetch('/api/plugins/sync-index', { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || 'Modrinth index synchronized.');
      await loadPlugins();
    } else {
      showToast('Sync failed: ' + (data.error || 'Unknown error'));
    }
  } catch (err) {
    showToast('Network error during sync: ' + err.message);
  } finally {
    if (btn) {
      btn.classList.remove('syncing');
      btn.disabled = false;
      btn.innerHTML = originalHtml;
    }
  }
}
window.syncPluginsIndex = syncPluginsIndex;

async function togglePlugin(filename) {
  try {
    const res = await fetch('/api/plugins/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename })
    });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || 'Plugin status updated.');
      loadPlugins();
    } else {
      showToast('Failed to toggle plugin: ' + data.error);
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  }
}
window.togglePlugin = togglePlugin;

async function deletePlugin(filename) {
  const confirmed = await showConfirmModal({
    title: 'Delete Plugin Jar?',
    message: `Are you sure you want to remove "${filename}" from the server?`,
    submsg: 'This permanently removes the binary from /plugins/. Any configuration files inside the plugin data folder will be retained.',
    confirmText: 'Delete Plugin',
    isDanger: true
  });
  if (!confirmed) return;

  try {
    const res = await fetch(`/api/plugins/${encodeURIComponent(filename)}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) {
      showToast('Plugin deleted successfully.');
      loadPlugins();
    } else {
      showToast('Error: ' + data.error);
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  }
}
window.deletePlugin = deletePlugin;

// Authoritative Helper to retrieve installed item metadata
function getInstalledItemInfo(title, slug, type = 'plugin', projectId = '') {
  const list = type === 'mod' ? allMods : allPlugins;
  // A folder or a shared word is not proof of an installed project.
  const item = (list || []).find(item => item.modrinth?.verified &&
    (projectId ? item.modrinth.projectId === projectId : Boolean(slug && item.modrinth.slug === slug)));
  return item ? { isInstalled: true, verified: true, version: item.modrinth.version,
    title: item.modrinth.title, filename: item.filename } : { isInstalled: false };
}
window.getInstalledItemInfo = getInstalledItemInfo;

function isItemInstalled(title, slug, type = 'plugin', projectId = '') {
  return getInstalledItemInfo(title, slug, type, projectId).isInstalled;
}
window.isItemInstalled = isItemInstalled;

// Modrinth Plugin Marketplace
document.getElementById('modrinth-category-chips')?.addEventListener('click', (e) => {
  const chip = e.target.closest('.filter-chip');
  if (!chip) return;
  document.querySelectorAll('#modrinth-category-chips .filter-chip').forEach(c => c.classList.remove('active'));
  chip.classList.add('active');
  activePluginCategory = chip.dataset.query || '';
  const input = document.getElementById('modrinth-search-input');
  searchModrinthPlugins(input ? input.value.trim() : '');
});

let modrinthDebounce = null;
document.getElementById('modrinth-search-input')?.addEventListener('input', (e) => {
  clearTimeout(modrinthDebounce);
  modrinthDebounce = setTimeout(() => {
    searchModrinthPlugins(e.target.value.trim());
  }, 350);
});

// Plugin Minecraft version compatibility toggle slider
document.getElementById('modrinth-version-toggle')?.addEventListener('change', (e) => {
  const lbl = document.getElementById('modrinth-version-label');
  const currentMcVer = currentSoftwareState?.version || '';
  if (lbl) {
    lbl.textContent = e.target.checked ? (currentMcVer ? `MC ${currentMcVer} Only` : 'Current Version Only') : 'All MC Versions';
  }
  const input = document.getElementById('modrinth-search-input');
  searchModrinthPlugins(input ? input.value.trim() : '');
});

async function searchModrinthPlugins(query = '') {
  const container = document.getElementById('modrinth-results-grid');
  if (!container) return;
  container.setAttribute('data-loaded', 'true');
  container.innerHTML = '<div class="empty-state">Searching Modrinth plugins...</div>';

  try {
    if (!allPlugins || allPlugins.length === 0) {
      await loadPlugins();
    }

    const versionToggle = document.getElementById('modrinth-version-toggle');
    const isVersionFiltered = versionToggle ? versionToggle.checked : true;
    const currentMcVer = currentSoftwareState?.version || '';
    const verQuery = (isVersionFiltered && currentMcVer) ? `&mcVersion=${encodeURIComponent(currentMcVer)}` : '';

    const url = `/api/modrinth/search?type=plugin&query=${encodeURIComponent(query)}&category=${encodeURIComponent(activePluginCategory)}${verQuery}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Search failed');
    const data = await res.json();
    const hits = data.hits || [];

    if (hits.length === 0) {
      container.innerHTML = '<div class="empty-state">No Modrinth plugins found matching your query.</div>';
      return;
    }

    container.innerHTML = '';
    hits.forEach(hit => {
      const card = document.createElement('div');
      card.className = 'modrinth-card';
      const iconUrl = hit.icon_url || '/icons/marketplace-fallback.svg';
      const downloads = hit.downloads ? hit.downloads.toLocaleString() : '0';
      const itemInfo = getInstalledItemInfo(hit.title, hit.slug, 'plugin', hit.project_id);
      const installed = itemInfo.isInstalled;
      const versionBadgeText = itemInfo.version ? `✓ Installed (${formatVersionLabel(itemInfo.version)})` : '✓ Installed';

      card.innerHTML = `
        <div class="modrinth-card-header" onclick="openModrinthDetail('${hit.project_id}', 'plugin')">
          <img class="modrinth-card-icon" src="${iconUrl}" alt="${hit.title}" onerror="this.onerror=null; this.src='/icons/marketplace-fallback.svg'">
          <div>
            <div class="modrinth-card-title">${hit.title}</div>
            <div class="modrinth-card-author">by ${hit.author || 'Unknown'} &middot; ${downloads} downloads</div>
          </div>
        </div>
        <div class="modrinth-card-desc" onclick="openModrinthDetail('${hit.project_id}', 'plugin')">${hit.description || 'No description provided.'}</div>
        <div class="modrinth-card-footer">
          <div class="modrinth-badge-list">
            <span class="tag-clean">plugin</span>
            ${installed ? `<span class="badge-installed">${versionBadgeText}</span>` : ''}
          </div>
          <div class="modrinth-card-actions">
            <button type="button" class="btn-details-modrinth" onclick="openModrinthDetail('${hit.project_id}', 'plugin')">Choose version</button>
            ${installed
              ? '<button class="btn-primary-sm btn-installed" disabled>Installed</button>'
              : `<button class="btn-primary-sm btn-install-modrinth" onclick="event.stopPropagation(); openModrinthDetail('${hit.project_id}', 'plugin')">Choose version</button>`
            }
          </div>
        </div>
      `;
      container.appendChild(card);
    });
  } catch (err) {
    container.innerHTML = `<div class="empty-state text-danger">Modrinth search error: ${err.message}</div>`;
  }
}
window.searchModrinth = searchModrinthPlugins;
window.searchModrinthPlugins = searchModrinthPlugins;

// -------------------------------------------------------------
// Mods Manager Suite (Fabric / NeoForge / Forge / Arclight Mods)
// -------------------------------------------------------------
// Sub-tab switching for Mods
document.getElementById('subtab-mods-installed')?.addEventListener('click', () => {
  document.getElementById('subtab-mods-installed')?.classList.add('active');
  document.getElementById('subtab-mods-modrinth')?.classList.remove('active');
  document.getElementById('view-installed-mods')?.classList.remove('hidden');
  document.getElementById('view-modrinth-mods-store')?.classList.add('hidden');
});

document.getElementById('subtab-mods-modrinth')?.addEventListener('click', () => {
  document.getElementById('subtab-mods-modrinth')?.classList.add('active');
  document.getElementById('subtab-mods-installed')?.classList.remove('active');
  document.getElementById('view-modrinth-mods-store')?.classList.remove('hidden');
  document.getElementById('view-installed-mods')?.classList.add('hidden');
  if (!document.getElementById('modrinth-mods-results-grid')?.hasAttribute('data-loaded')) {
    searchModrinthMods('');
  }
});

async function loadMods() {
  try {
    const res = await fetch('/api/mods');
    if (!res.ok) return;
    const data = await res.json();
    allMods = data.mods || [];
    allModIndex = data.installedIndex || { items: data.installedMetadata || {}, byFilename: {}, bySlug: {} };
    allModMetadata = allModIndex.items || data.installedMetadata || {};

    const total = allMods.length;
    const enabled = allMods.filter(m => m.isEnabled ?? m.enabled).length;
    const disabled = total - enabled;
    const totalSizeMb = allMods.reduce((sum, m) => sum + (parseFloat(m.sizeMb) || 0), 0).toFixed(1);

    const statTotal = document.getElementById('stat-plugins-total');
    const statEnabled = document.getElementById('stat-plugins-enabled');
    const statDisabled = document.getElementById('stat-plugins-disabled');
    const statSize = document.getElementById('stat-plugins-size');
    const subtabCount = document.getElementById('installed-mods-count-badge');

    if (statTotal) statTotal.textContent = total;
    if (statEnabled) statEnabled.textContent = enabled;
    if (statDisabled) statDisabled.textContent = disabled;
    if (statSize) statSize.textContent = `${totalSizeMb} MB`;
    if (subtabCount) subtabCount.textContent = total;

    renderModsTable();
  } catch (err) {
    showToast('Failed to load mods: ' + err.message);
  }
}
window.loadMods = loadMods;

function renderModsTable() {
  const tbody = document.getElementById('mods-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const q = document.getElementById('mod-search-input')?.value.toLowerCase().trim() || '';
  const filtered = allMods.filter(m => {
    if (!q) return true;
    const disp = m.modrinth?.title || m.name;
    return disp.toLowerCase().includes(q) || m.filename.toLowerCase().includes(q);
  });

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="empty-state">No matching mods found in /mods/.</td></tr>';
    return;
  }

  filtered.forEach(m => {
    const tr = document.createElement('tr');
    const isEnabled = m.isEnabled ?? m.enabled;
    const statusPill = isEnabled
      ? '<span class="status-indicator online" style="display:inline-flex; vertical-align:middle; margin-right:4px;"></span> <span style="color:#34d399; font-weight:600; font-size:12px;">Installed</span>'
      : '<span class="status-indicator offline" style="display:inline-flex; vertical-align:middle; margin-right:4px;"></span> <span style="color:var(--text-muted); font-size:12px;">DISABLED</span>';

    const isVerified = !!m.modrinth?.verified;
    const verifiedBadge = isVerified
      ? `<span class="badge-modrinth-verified"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg> Modrinth</span>`
      : `<span class="badge-custom-external">Custom / External</span>`;
    const versionBadge = m.modrinth?.version ? `<span class="badge-version-pill">${formatVersionLabel(m.modrinth.version)}</span>` : '';
    const displayName = m.modrinth?.title || m.name;
    const iconUrl = m.modrinth?.iconUrl;

    const iconHtml = iconUrl
      ? `<img src="${iconUrl}" alt="${displayName}" style="width:32px; height:32px; border-radius:6px; object-fit:cover; flex-shrink:0; border:1px solid rgba(255,255,255,0.08);" onerror="this.style.display='none'">`
      : `<div class="card-icon-bubble ${isEnabled ? 'bubble-cyan' : 'bubble-slate'}" style="width:32px; height:32px; flex-shrink:0;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/>
            <line x1="7" y1="7" x2="7.01" y2="7"/>
          </svg>
        </div>`;

    const detailsBtn = (isVerified && m.modrinth?.projectId)
      ? `<button type="button" class="btn-details-plugin" onclick="openModrinthDetail('${m.modrinth.projectId}', 'mod')">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
          Versions
        </button>`
      : '';

    tr.innerHTML = `
      <td>
        <div style="display:flex; align-items:center; gap:10px;">
          ${iconHtml}
          <div>
            <div class="plugin-item-title">${displayName}</div>
            <div class="plugin-meta-subrow">
              ${verifiedBadge}
              ${versionBadge}
            </div>
          </div>
        </div>
      </td>
      <td><span style="font-family: var(--font-mono); font-size: 12px; color: var(--text-secondary); background:rgba(255,255,255,0.04); padding:2px 6px; border-radius:4px; border:1px solid var(--border-subtle);">${m.filename}</span></td>
      <td><span style="font-family: var(--font-mono); font-size: 12px; color: var(--text-muted);">${m.sizeMb || '0'} MB</span></td>
      <td>${statusPill}</td>
      <td style="text-align: right;">
        <div style="display: inline-flex; align-items: center; gap: 8px;">
          ${detailsBtn}
          <button class="btn-${isEnabled ? 'secondary' : 'primary'}-sm" onclick="toggleMod('${m.filename}')">
            ${isEnabled ? 'Disable' : 'Enable'}
          </button>
          <button class="btn-text-sm text-danger" onclick="deleteMod('${m.filename}')">Delete</button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

document.getElementById('mod-search-input')?.addEventListener('input', renderModsTable);

async function syncModsIndex() {
  const btn = document.getElementById('btn-sync-mods-index');
  const originalHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.classList.add('syncing');
    btn.disabled = true;
    const textSpan = btn.querySelector('.sync-text');
    if (textSpan) textSpan.textContent = 'Syncing...';
  }
  try {
    const res = await fetch('/api/mods/sync-index', { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || 'Modrinth index synchronized.');
      await loadMods();
    } else {
      showToast('Sync failed: ' + (data.error || 'Unknown error'));
    }
  } catch (err) {
    showToast('Network error during sync: ' + err.message);
  } finally {
    if (btn) {
      btn.classList.remove('syncing');
      btn.disabled = false;
      btn.innerHTML = originalHtml;
    }
  }
}
window.syncModsIndex = syncModsIndex;

async function toggleMod(filename) {
  try {
    const res = await fetch('/api/mods/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename })
    });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || 'Mod status updated.');
      loadMods();
    } else {
      showToast('Failed to toggle mod: ' + data.error);
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  }
}
window.toggleMod = toggleMod;

async function deleteMod(filename) {
  const confirmed = await showConfirmModal({
    title: 'Delete Mod Jar?',
    message: `Are you sure you want to remove "${filename}" from /mods/?`,
    submsg: 'This permanently removes the binary. Any config folders generated by the mod will be retained in /config/.',
    confirmText: 'Delete Mod',
    isDanger: true
  });
  if (!confirmed) return;

  try {
    const res = await fetch(`/api/mods/${encodeURIComponent(filename)}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) {
      showToast('Mod deleted successfully.');
      loadMods();
    } else {
      showToast('Error: ' + data.error);
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  }
}
window.deleteMod = deleteMod;

function setModLoaderFilter(loader) {
  activeModLoader = (loader || 'all').toLowerCase();
  document.querySelectorAll('#modrinth-loader-chips .filter-chip').forEach(c => {
    if (c.dataset.loader === activeModLoader) c.classList.add('active');
    else c.classList.remove('active');
  });
}

// Modrinth Mod Marketplace
document.getElementById('modrinth-loader-chips')?.addEventListener('click', (e) => {
  const chip = e.target.closest('.filter-chip');
  if (!chip) return;
  document.querySelectorAll('#modrinth-loader-chips .filter-chip').forEach(c => c.classList.remove('active'));
  chip.classList.add('active');
  activeModLoader = chip.dataset.loader || 'all';
  const input = document.getElementById('modrinth-mods-search-input');
  searchModrinthMods(input ? input.value.trim() : '');
});

document.getElementById('modrinth-mods-category-chips')?.addEventListener('click', (e) => {
  const chip = e.target.closest('.filter-chip');
  if (!chip) return;
  document.querySelectorAll('#modrinth-mods-category-chips .filter-chip').forEach(c => c.classList.remove('active'));
  chip.classList.add('active');
  activeModCategory = chip.dataset.cat || '';
  const input = document.getElementById('modrinth-mods-search-input');
  searchModrinthMods(input ? input.value.trim() : '');
});

let modrinthModsDebounce = null;
document.getElementById('modrinth-mods-search-input')?.addEventListener('input', (e) => {
  clearTimeout(modrinthModsDebounce);
  modrinthModsDebounce = setTimeout(() => {
    searchModrinthMods(e.target.value.trim());
  }, 350);
});

async function searchModrinthMods(query = '') {
  const container = document.getElementById('modrinth-mods-results-grid');
  if (!container) return;
  container.setAttribute('data-loaded', 'true');
  container.innerHTML = '<div class="empty-state">Searching Modrinth mods...</div>';

  try {
    if (!allMods || allMods.length === 0) {
      await loadMods();
    }

    // Mods are strictly filtered to the exact Minecraft version (mods are NOT backwards compatible)
    const currentMcVer = currentSoftwareState?.version || '26.2';
    const lockTag = document.getElementById('mods-locked-version-tag');
    if (lockTag) lockTag.textContent = currentMcVer;

    const url = `/api/modrinth/search?type=mod&query=${encodeURIComponent(query)}&loader=${encodeURIComponent(activeModLoader)}&category=${encodeURIComponent(activeModCategory)}&mcVersion=${encodeURIComponent(currentMcVer)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Search failed');
    const data = await res.json();
    const hits = data.hits || [];

    if (hits.length === 0) {
      container.innerHTML = `<div class="empty-state">No Modrinth mods found for Minecraft ${currentMcVer} with the selected filters.</div>`;
      return;
    }

    container.innerHTML = '';
    hits.forEach(hit => {
      const card = document.createElement('div');
      card.className = 'modrinth-card';
      const iconUrl = hit.icon_url || '/icons/marketplace-fallback.svg';
      const downloads = hit.downloads ? hit.downloads.toLocaleString() : '0';
      const categories = (hit.categories || []).slice(0, 3).map(c => `<span class="tag-clean">${c}</span>`).join(' ');
      const itemInfo = getInstalledItemInfo(hit.title, hit.slug, 'mod', hit.project_id);
      const installed = itemInfo.isInstalled;
      const versionBadgeText = itemInfo.version ? `✓ Installed (${formatVersionLabel(itemInfo.version)})` : '✓ Installed';

      card.innerHTML = `
        <div class="modrinth-card-header" onclick="openModrinthDetail('${hit.project_id}', 'mod')">
          <img class="modrinth-card-icon" src="${iconUrl}" alt="${hit.title}" onerror="this.onerror=null; this.src='/icons/marketplace-fallback.svg'">
          <div>
            <div class="modrinth-card-title">${hit.title}</div>
            <div class="modrinth-card-author">by ${hit.author || 'Unknown'} &middot; ${downloads} downloads</div>
          </div>
        </div>
        <div class="modrinth-card-desc" onclick="openModrinthDetail('${hit.project_id}', 'mod')">${hit.description || 'No description provided.'}</div>
        <div class="modrinth-card-footer">
          <div class="modrinth-badge-list">
            ${categories || '<span class="tag-clean">mod</span>'}
            ${installed ? `<span class="badge-installed">${versionBadgeText}</span>` : ''}
          </div>
          <div class="modrinth-card-actions">
            <button type="button" class="btn-details-modrinth" onclick="openModrinthDetail('${hit.project_id}', 'mod')">Choose version</button>
            ${installed
              ? '<button class="btn-primary-sm btn-installed" disabled>Installed</button>'
              : `<button class="btn-primary-sm btn-install-modrinth" onclick="event.stopPropagation(); openModrinthDetail('${hit.project_id}', 'mod')">Choose version</button>`
            }
          </div>
        </div>
      `;
      container.appendChild(card);
    });
  } catch (err) {
    container.innerHTML = `<div class="empty-state text-danger">Modrinth search error: ${err.message}</div>`;
  }
}
window.searchModrinthMods = searchModrinthMods;

// Universal 1-click installer from Modrinth (Plugins or Mods)
async function installModrinthItem(projectId, projectTitle, targetType = 'plugin', btnEl = null, versionId = null) {
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = 'Installing...';
  }
  showToast(`Downloading "${projectTitle}" from Modrinth directly into /${targetType === 'mod' ? 'mods' : 'plugins'}/...`);
  try {
    const res = await fetch('/api/modrinth/install', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId,
        projectTitle,
        targetType,
        versionId,
        mcVersion: currentSoftwareState?.version || '26.2',
        loader: currentSoftwareState?.loader || (activeModLoader !== 'all' ? activeModLoader : '')
      })
    });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || `Installed "${projectTitle}".`);
      if (btnEl) {
        btnEl.textContent = 'Installed';
        btnEl.className = 'btn-secondary-sm';
      }
      if (targetType === 'mod') await loadMods();
      else await loadPlugins();
      
      // Re-evaluate current details modal if open
      if (currentDetailProject && currentDetailProject.id === projectId) {
        document.getElementById('detail-installed-badge')?.classList.remove('hidden');
        const detailBtn = document.getElementById('detail-btn-install-latest');
        if (detailBtn) {
          detailBtn.textContent = 'Installed';
          detailBtn.className = 'btn-secondary-sm';
          detailBtn.disabled = true;
        }
        renderDetailVersionsList();
      }
    } else {
      showToast('Installation error: ' + data.error);
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = 'Retry Install';
      }
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = 'Install';
    }
  }
}
window.installModrinthItem = installModrinthItem;

// -------------------------------------------------------------
// Modrinth Project Full Details & Version History Modal
// -------------------------------------------------------------
let currentDetailProject = null;
let currentDetailVersions = [];
let currentDetailType = 'plugin';

function simpleMarkdownToHtml(md) {
  if (!md) return '';
  const blocks = String(md).split(/```[^\n]*\n([\s\S]*?)```/g);
  return blocks.map((block, i) => {
    const safe = escapeHtml(block);
    if (i % 2) return `<pre><code>${safe}</code></pre>`;
    return safe.replace(/^###? (.*)$/gm, '<h3>$1</h3>')
      .replace(/^# (.*)$/gm, '<h2>$1</h2>')
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
      .replace(/\n/g, '<br>');
  }).join('');
}

async function openModrinthDetail(projectId, targetType = 'plugin') {
  currentDetailType = targetType;
  const modal = document.getElementById('modrinth-detail-modal');
  if (!modal) return;

  // Reset to Overview tab
  document.querySelectorAll('.detail-tab-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('tab-btn-detail-overview')?.classList.add('active');
  document.getElementById('detail-view-overview')?.classList.remove('hidden');
  document.getElementById('detail-view-versions')?.classList.add('hidden');

  // Set loading placeholder
  modal.classList.remove('hidden');
  document.getElementById('detail-project-title').textContent = 'Loading...';
  document.getElementById('detail-project-author').textContent = 'Fetching Modrinth data...';
  document.getElementById('detail-project-type').textContent = targetType;
  document.getElementById('detail-installed-badge')?.classList.add('hidden');
  document.getElementById('detail-stats-bar').innerHTML = '';
  document.getElementById('detail-links-bar').innerHTML = '';
  document.getElementById('detail-short-desc').textContent = '';
  document.getElementById('detail-gallery-wrap')?.classList.add('hidden');
  document.getElementById('detail-gallery-scroller').innerHTML = '';
  document.getElementById('detail-body-content').innerHTML = '<div class="empty-state">Loading project details...</div>';
  document.getElementById('detail-versions-list').innerHTML = '<div class="empty-state">Loading version history...</div>';
  document.getElementById('detail-versions-count').textContent = '0';

  const installLatestBtn = document.getElementById('detail-btn-install-latest');
  if (installLatestBtn) {
    installLatestBtn.disabled = true;
    installLatestBtn.textContent = 'Install Latest';
  }

  try {
    const [projRes, versRes] = await Promise.all([
      fetch(`/api/modrinth/project/${encodeURIComponent(projectId)}`),
      fetch(`/api/modrinth/project/${encodeURIComponent(projectId)}/versions`)
    ]);

    if (!projRes.ok) throw new Error('Failed to load project details');
    const project = await projRes.json();
    currentDetailProject = project;

    const versions = versRes.ok ? await versRes.json() : [];
    currentDetailVersions = versions || [];

    // Header info
    const iconUrl = project.icon_url || '/icons/marketplace-fallback.svg';
    const iconEl = document.getElementById('detail-project-icon');
    if (iconEl) iconEl.src = iconUrl;
    document.getElementById('detail-project-title').textContent = project.title || projectId;
    document.getElementById('detail-project-author').textContent = `by ${project.team || project.organization || project.user_id || 'Modrinth Creator'}`;
    document.getElementById('detail-project-type').textContent = targetType;

    // Check if installed
    const installed = isItemInstalled(project.title, project.slug, targetType, project.id);
    const instBadge = document.getElementById('detail-installed-badge');
    if (installed) {
      if (instBadge) instBadge.classList.remove('hidden');
      if (installLatestBtn) {
        installLatestBtn.disabled = true;
        installLatestBtn.textContent = 'Installed';
        installLatestBtn.className = 'btn-secondary-sm';
      }
    } else {
      if (instBadge) instBadge.classList.add('hidden');
      if (installLatestBtn) {
        installLatestBtn.disabled = false;
        installLatestBtn.textContent = 'Install Latest';
        installLatestBtn.className = 'btn-primary-sm';
        installLatestBtn.onclick = () => installModrinthItem(project.id, project.title, targetType, installLatestBtn);
      }
    }

    // Stats bar
    const statsBar = document.getElementById('detail-stats-bar');
    const dCount = project.downloads ? Number(project.downloads).toLocaleString() : '0';
    const fCount = project.followers ? Number(project.followers).toLocaleString() : '0';
    const licenseName = project.license?.name || project.license?.id || 'Custom';
    statsBar.innerHTML = `
      <div class="detail-stat-chip">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        <span><strong>${dCount}</strong> downloads</span>
      </div>
      <div class="detail-stat-chip">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
        <span><strong>${fCount}</strong> followers</span>
      </div>
      <div class="detail-stat-chip">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 12h6"/></svg>
        <span>License: <strong>${licenseName}</strong></span>
      </div>
      <div class="detail-stat-chip">
        <span>Server: <strong>${project.server_side || 'supported'}</strong></span>
      </div>
    `;

    // Links bar
    const linksBar = document.getElementById('detail-links-bar');
    let linksHtml = `
      <a class="detail-ext-link" href="https://modrinth.com/${targetType}/${encodeURIComponent(project.slug || project.id)}" target="_blank" rel="noopener noreferrer">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
        <span>Modrinth Page</span>
      </a>
    `;
    if (project.source_url) {
      linksHtml += `
        <a class="detail-ext-link" href="${project.source_url}" target="_blank" rel="noopener noreferrer">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22"/></svg>
          <span>Source Code</span>
        </a>
      `;
    }
    if (project.discord_url) {
      linksHtml += `
        <a class="detail-ext-link" href="${project.discord_url}" target="_blank" rel="noopener noreferrer">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          <span>Discord</span>
        </a>
      `;
    }
    if (project.wiki_url) {
      linksHtml += `
        <a class="detail-ext-link" href="${project.wiki_url}" target="_blank" rel="noopener noreferrer">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z"/><path d="M6 6h10"/><path d="M6 10h10"/></svg>
          <span>Wiki Documentation</span>
        </a>
      `;
    }
    linksBar.innerHTML = linksHtml;

    // Short Description
    document.getElementById('detail-short-desc').textContent = project.description || 'No description available.';

    // Gallery
    const galleryWrap = document.getElementById('detail-gallery-wrap');
    const galleryScroller = document.getElementById('detail-gallery-scroller');
    if (project.gallery && project.gallery.length > 0) {
      if (galleryWrap) galleryWrap.classList.remove('hidden');
      if (galleryScroller) {
        galleryScroller.innerHTML = project.gallery.map(img => `
          <img class="detail-gallery-thumb" src="${img.url}" alt="${img.title || 'Screenshot'}" title="${img.title || ''}" onclick="window.open('${img.url}', '_blank')">
        `).join('');
      }
    } else {
      if (galleryWrap) galleryWrap.classList.add('hidden');
    }

    // Body content
    const bodyContent = document.getElementById('detail-body-content');
    if (project.body) {
      bodyContent.innerHTML = simpleMarkdownToHtml(project.body);
    } else {
      bodyContent.innerHTML = `<p>${project.description || 'No detailed documentation available.'}</p>`;
    }

    // Version count and render
    document.getElementById('detail-versions-count').textContent = versions.length;
    renderDetailVersionsList();
    document.getElementById('tab-btn-detail-versions')?.click();

  } catch (err) {
    document.getElementById('detail-body-content').innerHTML = `<div class="empty-state text-danger">Error loading details: ${err.message}</div>`;
  }
}
window.openModrinthDetail = openModrinthDetail;

function renderDetailVersionsList() {
  const container = document.getElementById('detail-versions-list');
  if (!container) return;

  const searchVal = document.getElementById('detail-version-search')?.value.toLowerCase().trim() || '';
  const compatToggle = document.getElementById('detail-version-compat-toggle');
  const compatOnly = compatToggle ? compatToggle.checked : true;
  const currentMcVer = currentSoftwareState?.version || '26.2';

  const tagEl = document.getElementById('detail-compat-ver-tag');
  if (tagEl) tagEl.textContent = currentMcVer;

  let filtered = currentDetailVersions.filter(v => {
    if (searchVal) {
      const matchNum = (v.version_number || '').toLowerCase().includes(searchVal);
      const matchName = (v.name || '').toLowerCase().includes(searchVal);
      if (!matchNum && !matchName) return false;
    }
    const loaders = (v.loaders || []).map(l => l.toLowerCase());
    const pluginLoaders = ['paper', 'spigot', 'bukkit', 'purpur', 'folia'];
    const expectedLoader = currentSoftwareState?.loader || '';
    const loaderMatch = currentDetailType === 'plugin' ? loaders.some(l => pluginLoaders.includes(l)) : Boolean(expectedLoader && loaders.includes(expectedLoader));
    if (!loaderMatch) return false;
    if (compatOnly && !(v.game_versions || []).includes(currentMcVer)) return false;
    return true;
  });

  if (filtered.length === 0) {
    const declaredVersions = [...new Set(currentDetailVersions.flatMap(v => v.game_versions || []))];
    const declaredSummary = declaredVersions.slice(-8).join(', ');
    const hasDeclaredMatch = declaredVersions.includes(currentMcVer);
    const explanation = compatOnly && !hasDeclaredMatch
      ? `The author has not declared support for Minecraft ${escapeHtml(currentMcVer)}.${declaredSummary ? ` Listed Minecraft versions: ${escapeHtml(declaredSummary)}${declaredVersions.length > 8 ? ' (and earlier)' : ''}.` : ''} This does not prove compatibility or incompatibility with your server.`
      : 'No releases match your search. Try another version number or clear the search.';
    container.innerHTML = `<div class="empty-state">${explanation}</div>`;
    if (compatOnly) {
      const showAll = document.createElement('button');
      showAll.type = 'button';
      showAll.className = 'btn-secondary-sm';
      showAll.textContent = 'Show all releases';
      showAll.addEventListener('click', () => { compatToggle.checked = false; renderDetailVersionsList(); });
      container.appendChild(showAll);
    }
    return;
  }

  container.innerHTML = filtered.map(v => {
    const vType = (v.version_type || 'release').toLowerCase();
    const badgeClass = vType === 'release' ? 'vtype-release' : (vType === 'beta' ? 'vtype-beta' : 'vtype-alpha');
    const publishedDate = v.date_published ? new Date(v.date_published).toLocaleDateString() : '';
    const primaryFile = v.files?.find(f => f.primary) || v.files?.[0];
    const sizeStr = primaryFile ? `${(primaryFile.size / 1024).toFixed(0)} KB` : '';
    const gvStr = (v.game_versions || []).slice(0, 4).join(', ') + ((v.game_versions || []).length > 4 ? ` +${v.game_versions.length - 4}` : '');
    const loadersStr = (v.loaders || []).join(', ');

    // Check if this specific version is installed
    const isInstalledVer = (currentDetailType === 'mod' ? allMods : allPlugins).some(item => {
      const fn = (item.filename || '').toLowerCase();
      const vn = (v.version_number || '').toLowerCase();
      return Boolean(primaryFile && fn === primaryFile.filename.toLowerCase());
    });

    const changelogHtml = v.changelog ? `
      <button type="button" class="btn-toggle-changelog" onclick="toggleChangelog('${v.id}')">View Changelog ▾</button>
      <div id="changelog-${v.id}" class="version-changelog-drawer hidden">${v.changelog.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>
    ` : '';

    return `
      <div class="version-item-card ${isInstalledVer ? 'is-installed-version' : ''}">
        <div class="version-row-top">
          <div class="version-title-group">
            <span class="version-tag-number">${v.version_number}</span>
            <span class="badge-vtype ${badgeClass}">${vType}</span>
            <span class="version-name-label">${v.name && v.name !== v.version_number ? v.name : ''}</span>
          </div>
          <div class="version-row-actions">
            ${isInstalledVer 
              ? '<button class="btn-secondary-sm" disabled>✓ Installed</button>'
              : `<button class="btn-primary-sm" onclick="installModrinthVersion('${v.project_id}', '${(currentDetailProject?.title || '').replace(/'/g, "\\'")}', '${currentDetailType}', '${v.id}', '${v.version_number}', this)">Install Build</button>`
            }
          </div>
        </div>
        <div class="version-meta-tags">
          <span class="tag-mini">MC: ${gvStr || 'Any'}</span>
          <span class="tag-mini">Loaders: ${loadersStr || 'Any'}</span>
          <span>&middot; ${publishedDate}</span>
          <span>&middot; ${sizeStr}</span>
          ${changelogHtml}
        </div>
      </div>
    `;
  }).join('');
}
window.renderDetailVersionsList = renderDetailVersionsList;

function toggleChangelog(id) {
  const el = document.getElementById(`changelog-${id}`);
  if (el) el.classList.toggle('hidden');
}
window.toggleChangelog = toggleChangelog;

async function installModrinthVersion(projectId, projectTitle, targetType, versionId, versionNumber, btnEl) {
  const chosen = currentDetailVersions.find(v => v.id === versionId);
  const compatible = chosen?.game_versions?.includes(currentSoftwareState?.version);
  let allowUnsupported = false;
  if (!compatible) {
    if (targetType === 'mod') { showToast('Choose a mod release that supports this Minecraft version.'); return; }
    allowUnsupported = await showConfirmModal({ title: 'Compatibility not declared', message: `This release does not list Minecraft ${currentSoftwareState?.version}. It may fail to load.`, confirmText: 'Install this release', isDanger: true });
    if (!allowUnsupported) return;
  }
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = 'Installing...';
  }
  showToast(`Installing "${projectTitle}" (v${versionNumber})...`);
  try {
    const res = await fetch('/api/modrinth/install', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId,
        projectTitle,
        targetType,
        versionId,
        allowUnsupported
      })
    });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || `Installed v${versionNumber}`);
      if (btnEl) {
        btnEl.textContent = '✓ Installed';
        btnEl.className = 'btn-secondary-sm';
      }
      if (targetType === 'mod') await loadMods();
      else await loadPlugins();

      // Refresh Detail Modal
      const instBadge = document.getElementById('detail-installed-badge');
      if (instBadge) instBadge.classList.remove('hidden');
      const installLatestBtn = document.getElementById('detail-btn-install-latest');
      if (installLatestBtn) {
        installLatestBtn.disabled = true;
        installLatestBtn.textContent = 'Installed';
        installLatestBtn.className = 'btn-secondary-sm';
      }
      renderDetailVersionsList();
    } else {
      showToast('Install error: ' + data.error);
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = 'Retry Build';
      }
    }
  } catch (err) {
    showToast('Failed to install version: ' + err.message);
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = 'Retry Build';
    }
  }
}
window.installModrinthVersion = installModrinthVersion;

// Detail Modal tab switching & close events
document.getElementById('tab-btn-detail-overview')?.addEventListener('click', () => {
  document.querySelectorAll('.detail-tab-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('tab-btn-detail-overview')?.classList.add('active');
  document.getElementById('detail-view-overview')?.classList.remove('hidden');
  document.getElementById('detail-view-versions')?.classList.add('hidden');
});

document.getElementById('tab-btn-detail-versions')?.addEventListener('click', () => {
  document.querySelectorAll('.detail-tab-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('tab-btn-detail-versions')?.classList.add('active');
  document.getElementById('detail-view-overview')?.classList.add('hidden');
  document.getElementById('detail-view-versions')?.classList.remove('hidden');
  renderDetailVersionsList();
});

document.getElementById('btn-detail-close')?.addEventListener('click', () => {
  document.getElementById('modrinth-detail-modal')?.classList.add('hidden');
});

document.getElementById('modrinth-detail-modal')?.addEventListener('click', (e) => {
  if (e.target.id === 'modrinth-detail-modal') {
    e.target.classList.add('hidden');
  }
});

document.getElementById('detail-version-search')?.addEventListener('input', () => {
  renderDetailVersionsList();
});

document.getElementById('detail-version-compat-toggle')?.addEventListener('change', () => {
  renderDetailVersionsList();
});
window.installModrinthPlugin = function(projectId, projectTitle, btnEl) {
  return installModrinthItem(projectId, projectTitle, 'plugin', btnEl);
};

// Direct JAR Upload & URL Installer (Plugins or Mods based on active ecosystem)
let stagedJarFile = null;

function setupJarUpload() {
  const modal = document.getElementById('install-plugin-modal');
  const titleEl = document.getElementById('install-modal-title');
  const openBtn = document.getElementById('btn-open-install-plugin');
  const closeBtn = document.getElementById('btn-plugin-install-close');
  const tabUploadBtn = document.getElementById('modal-tab-upload-btn');
  const tabUrlBtn = document.getElementById('modal-tab-url-btn');
  const viewUpload = document.getElementById('modal-view-upload');
  const viewUrl = document.getElementById('modal-view-url');
  const dropzone = document.getElementById('jar-dropzone');
  const fileInput = document.getElementById('jar-file-input');
  const selectedInfo = document.getElementById('selected-jar-info');
  const selectedName = document.getElementById('selected-jar-name');
  const selectedSize = document.getElementById('selected-jar-size');
  const uploadConfirmBtn = document.getElementById('btn-upload-jar-confirm');
  const urlConfirmBtn = document.getElementById('btn-plugin-install-confirm');

  function resetModalState() {
    stagedJarFile = null;
    if (fileInput) fileInput.value = '';
    selectedInfo?.classList.add('hidden');
    if (uploadConfirmBtn) {
      uploadConfirmBtn.disabled = true;
      uploadConfirmBtn.textContent = 'Upload & Install .jar';
    }
    const urlInput = document.getElementById('plugin-url-input');
    const nameInput = document.getElementById('plugin-name-input');
    if (urlInput) urlInput.value = '';
    if (nameInput) nameInput.value = '';
  }

  function activateTab(tab) {
    if (tab === 'upload') {
      tabUploadBtn?.classList.add('active');
      tabUrlBtn?.classList.remove('active');
      viewUpload?.classList.remove('hidden');
      viewUrl?.classList.add('hidden');
    } else {
      tabUrlBtn?.classList.add('active');
      tabUploadBtn?.classList.remove('active');
      viewUrl?.classList.remove('hidden');
      viewUpload?.classList.add('hidden');
    }
  }

  openBtn?.addEventListener('click', () => {
    const isMod = currentSoftwareState.type === 'mods' || (currentSoftwareState.type === 'hybrid' && currentHybridSegment === 'mods');
    if (titleEl) titleEl.textContent = isMod ? 'Install Mod (.jar or URL)' : 'Install Plugin (.jar or URL)';
    if (uploadConfirmBtn) uploadConfirmBtn.textContent = isMod ? 'Upload & Install Mod .jar' : 'Upload & Install Plugin .jar';
    resetModalState();
    activateTab('upload');
    modal?.classList.remove('hidden');
  });

  closeBtn?.addEventListener('click', () => {
    modal?.classList.add('hidden');
    resetModalState();
  });

  tabUploadBtn?.addEventListener('click', () => activateTab('upload'));
  tabUrlBtn?.addEventListener('click', () => activateTab('url'));

  // Dropzone click -> trigger input
  dropzone?.addEventListener('click', () => fileInput?.click());

  // Drag & drop
  ['dragenter', 'dragover'].forEach(evt => {
    dropzone?.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.add('dragover');
    });
  });

  ['dragleave', 'dragend'].forEach(evt => {
    dropzone?.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.remove('dragover');
    });
  });

  dropzone?.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    dropzone.classList.remove('dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) handleJarFile(file);
  });

  fileInput?.addEventListener('change', (e) => {
    const file = e.target?.files?.[0];
    if (file) handleJarFile(file);
  });

  function handleJarFile(file) {
    if (!file.name.toLowerCase().endsWith('.jar')) {
      showToast('Please select a valid .jar file.');
      return;
    }
    stagedJarFile = file;
    if (selectedName) selectedName.textContent = file.name;
    if (selectedSize) selectedSize.textContent = `${(file.size / 1024).toFixed(1)} KB`;
    selectedInfo?.classList.remove('hidden');
    if (uploadConfirmBtn) uploadConfirmBtn.disabled = false;
  }

  uploadConfirmBtn?.addEventListener('click', () => {
    if (!stagedJarFile) {
      showToast('Please select a .jar file to upload.');
      return;
    }

    const isMod = currentSoftwareState.type === 'mods' || (currentSoftwareState.type === 'hybrid' && currentHybridSegment === 'mods');
    const targetEndpoint = isMod ? '/api/mods/upload' : '/api/plugins/upload';
    const originalText = uploadConfirmBtn.textContent;
    uploadConfirmBtn.disabled = true;
    uploadConfirmBtn.textContent = 'Uploading...';
    showToast(`Uploading ${stagedJarFile.name}...`);

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64Data = reader.result.split(',')[1];
        const res = await fetch(targetEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filename: stagedJarFile.name,
            contentBase64: base64Data
          })
        });
        const data = await res.json();
        if (res.ok) {
          showToast(data.message || 'File uploaded and installed successfully.');
          modal?.classList.add('hidden');
          resetModalState();
          if (isMod) loadMods();
          else loadPlugins();
        } else {
          showToast('Upload failed: ' + (data.error || 'Server error'));
          uploadConfirmBtn.disabled = false;
          uploadConfirmBtn.textContent = originalText;
        }
      } catch (err) {
        showToast('Network error: ' + err.message);
        uploadConfirmBtn.disabled = false;
        uploadConfirmBtn.textContent = originalText;
      }
    };
    reader.onerror = () => {
      showToast('Failed to read file from disk.');
      uploadConfirmBtn.disabled = false;
      uploadConfirmBtn.textContent = originalText;
    };
    reader.readAsDataURL(stagedJarFile);
  });

  // URL installer tab handler
  urlConfirmBtn?.addEventListener('click', async () => {
    const url = document.getElementById('plugin-url-input')?.value.trim();
    const filename = document.getElementById('plugin-name-input')?.value.trim();
    if (!url || !url.startsWith('https://')) {
      showToast('Please provide a secure HTTPS direct jar URL.');
      return;
    }
    const isMod = currentSoftwareState.type === 'mods' || (currentSoftwareState.type === 'hybrid' && currentHybridSegment === 'mods');
    const targetEndpoint = isMod ? '/api/mods/install-url' : '/api/plugins/install-url';

    urlConfirmBtn.disabled = true;
    urlConfirmBtn.textContent = 'Installing...';
    showToast(`Downloading ${isMod ? 'mod' : 'plugin'} jar...`);
    try {
      const res = await fetch(targetEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, filename })
      });
      const data = await res.json();
      if (res.ok) {
        showToast(data.message || `${isMod ? 'Mod' : 'Plugin'} installed.`);
        modal?.classList.add('hidden');
        resetModalState();
        if (isMod) loadMods();
        else loadPlugins();
      } else {
        showToast('Install failed: ' + (data.error || 'Unknown error'));
      }
    } catch (err) {
      showToast('Network error: ' + err.message);
    } finally {
      urlConfirmBtn.disabled = false;
      urlConfirmBtn.textContent = 'Download & Install';
    }
  });
}
window.setupJarUpload = setupJarUpload;

document.getElementById('btn-refresh-plugins')?.addEventListener('click', () => {
  showToast('Refreshing extensions...');
  refreshActiveEcosystem();
});

// -------------------------------------------------------------
// Modular Plugin Settings & Universal Raw Editor
// -------------------------------------------------------------
let activePluginModules = [];
let selectedModuleId = null;

async function loadPluginModules() {
  try {
    const resMods = await fetch('/api/plugin-configs/modules');
    if (!resMods.ok) throw new Error('Could not load plugin settings.');
    const data = await resMods.json();
    activePluginModules = (data.modules || []).filter(module => module.exists);

    // Update Overview Stats
    const statMods = document.getElementById('stat-cfg-modules-count');
    const statFiles = document.getElementById('stat-cfg-files-count');
    const statVoice = document.getElementById('stat-cfg-voice-status');

    if (statMods) statMods.textContent = activePluginModules.length;
    if (statFiles) statFiles.textContent = activePluginModules.length;

    const voiceMod = activePluginModules.find(m => m.id === 'voicechat');
    if (voiceMod && voiceMod.currentValues?.port && statVoice) {
      statVoice.textContent = `${voiceMod.currentValues.port} UDP`;
    } else if (statVoice) {
      statVoice.textContent = 'Not installed';
    }

    const chipsContainer = document.getElementById('plugin-modules-chips');
    if (!chipsContainer) return;
    chipsContainer.innerHTML = '';

    if (activePluginModules.length === 0) {
      chipsContainer.innerHTML = '<span class="empty-state">No plugin configuration modules loaded.</span>';
      document.getElementById('plugin-module-form-container').replaceChildren();
      selectedModuleId = null;
      loadConfigCatalog();
      return;
    }

    if (!activePluginModules.some(m => m.id === selectedModuleId)) selectedModuleId = activePluginModules[0].id;
    activePluginModules.forEach((m, idx) => {
      const chip = document.createElement('button');
      chip.className = `module-chip ${(!selectedModuleId && idx === 0) || selectedModuleId === m.id ? 'active' : ''}`;
      chip.innerHTML = `
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect width="18" height="18" x="3" y="3" rx="2"/><path d="m9 12 2 2 4-4"/>
        </svg>
        <span>${m.name}</span>
      `;
      chip.addEventListener('click', () => {
        selectedModuleId = m.id;
        document.querySelectorAll('.module-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        renderModuleForm(m.id);
      });
      chipsContainer.appendChild(chip);
    });

    const targetModuleId = selectedModuleId || activePluginModules[0].id;
    selectedModuleId = targetModuleId;
    renderModuleForm(targetModuleId);
    loadConfigCatalog();
  } catch (err) {
    showToast('Failed to load plugin modules: ' + err.message);
  }
}
window.loadPluginModules = loadPluginModules;

function renderModuleForm(moduleId) {
  const mod = activePluginModules.find(m => m.id === moduleId);
  const container = document.getElementById('plugin-module-form-container');
  if (!container || !mod) return;

  const fields = mod.fields || mod.schema || [];
  const currentValues = mod.currentValues || mod.values || {};

  let fieldsHtml = '';
  fields.forEach(field => {
    const val = currentValues[field.key] !== undefined ? currentValues[field.key] : field.default;
    const fieldId = `mod-field-${mod.id}-${field.key.replace(/\./g, '-')}`;

    let inputControl = '';
    if (field.type === 'boolean') {
      const checked = Boolean(val) ? 'checked' : '';
      inputControl = `
        <label class="switch-toggle">
          <input type="checkbox" id="${fieldId}" data-key="${field.key}" data-type="boolean" ${checked}>
          <span class="switch-slider"></span>
        </label>
      `;
    } else if (field.type === 'select') {
      const opts = (field.options || []).map(opt => `<option value="${opt}" ${String(val) === String(opt) ? 'selected' : ''}>${opt}</option>`).join('');
      inputControl = `
        <select id="${fieldId}" class="clean-select" data-key="${field.key}" data-type="select" style="min-width: 140px; background:var(--bg-input); color:#fff; border:1px solid var(--border); padding:6px 12px; border-radius:4px;">
          ${opts}
        </select>
      `;
    } else if (field.type === 'range' || (field.type === 'number' && field.min !== undefined && field.max !== undefined)) {
      inputControl = `
        <div style="display: flex; align-items: center; gap: 12px; width: 100%;">
          <input type="range" id="${fieldId}" data-key="${field.key}" data-type="number" min="${field.min || 0}" max="${field.max || 100}" step="${field.step || 1}" value="${val}" class="styled-slider" oninput="document.getElementById('${fieldId}-badge').textContent = this.value">
          <span class="slider-badge" id="${fieldId}-badge">${val}</span>
        </div>
      `;
    } else if (field.type === 'number') {
      inputControl = `<input type="number" id="${fieldId}" data-key="${field.key}" data-type="number" value="${val}" style="background:var(--bg-input); color:#fff; border:1px solid var(--border); padding:6px 10px; border-radius:4px; font-family:var(--font-mono);">`;
    } else {
      inputControl = `<input type="text" id="${fieldId}" data-key="${field.key}" data-type="string" value="${val || ''}" style="background:var(--bg-input); color:#fff; border:1px solid var(--border); padding:6px 10px; border-radius:4px;">`;
    }

    fieldsHtml += `
      <div class="prop-item">
        <div class="prop-meta">
          <span class="prop-title">${field.label}</span>
          <span class="prop-info">${field.description || ''} (<code>${field.key}</code>)</span>
        </div>
        <div class="prop-input-wrap">
          ${inputControl}
        </div>
      </div>
    `;
  });

  container.innerHTML = `
    <div class="card-header-flex mb-4">
      <div class="card-header-title-group">
        <div class="card-icon-bubble bubble-emerald">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12"/>
          </svg>
        </div>
        <div>
          <h3 class="card-main-heading">${mod.name} Configuration</h3>
          <p class="card-sub-heading">${mod.description} &middot; <code>${mod.configFile}</code></p>
        </div>
      </div>
      <button class="btn-primary-sm" onclick="saveModuleConfig('${mod.id}', this)">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
        <span>Save changes</span>
      </button>
    </div>
    <div class="prop-list">
      ${fieldsHtml}
    </div>
  `;
}

async function saveModuleConfig(moduleId, saveButton = null) {
  const mod = activePluginModules.find(m => m.id === moduleId);
  if (!mod) return;

  const btn = saveButton || document.querySelector('#plugin-module-form-container .card-header-flex button');
  const originalText = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Saving...';
  }

  const fields = mod.fields || mod.schema || [];
  const values = {};
  fields.forEach(field => {
    const fieldId = `mod-field-${mod.id}-${field.key.replace(/\./g, '-')}`;
    const el = document.getElementById(fieldId);
    if (!el) return;

    if (field.type === 'boolean') {
      values[field.key] = el.checked;
    } else if (field.type === 'number' || field.type === 'range') {
      values[field.key] = parseFloat(el.value);
    } else {
      values[field.key] = el.value;
    }
  });

  try {
    const res = await fetch('/api/plugin-configs/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ moduleId, values })
    });
    const data = await res.json();
    if (res.ok) {
      showToast(`${mod.name} settings saved successfully.`);
      loadPluginModules();
    } else {
      showToast('Save failed: ' + data.error);
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = originalText || `Save changes`;
    }
  }
}
window.saveModuleConfig = saveModuleConfig;

// Universal Raw Plugin Config Browser Modal
const rawPluginModal = document.getElementById('raw-plugin-modal');
const rawPluginSelect = document.getElementById('raw-plugin-file-select');
const rawPluginTextarea = document.getElementById('raw-plugin-textarea');

document.getElementById('btn-open-raw-config-selector')?.addEventListener('click', async () => {
  if (rawPluginModal) rawPluginModal.classList.remove('hidden');
  try {
    const res = await fetch('/api/plugin-configs/files');
    const data = await res.json();
    if (res.ok && rawPluginSelect) {
      rawPluginSelect.innerHTML = '';
      if (!data.files || data.files.length === 0) {
        rawPluginSelect.innerHTML = '<option value="">No config files found</option>';
        return;
      }
      data.files.forEach(f => {
        const opt = document.createElement('option');
        opt.value = f;
        opt.textContent = f;
        rawPluginSelect.appendChild(opt);
      });
      rawPluginSelect.value = data.files[0];
      loadRawConfigFile(data.files[0]);
    }
  } catch (err) {
    showToast('Failed to load plugin configs list: ' + err.message);
  }
});

rawPluginSelect?.addEventListener('change', (e) => {
  if (e.target.value) loadRawConfigFile(e.target.value);
});

async function loadRawConfigFile(filePath) {
  if (!filePath) return;
  try {
    const res = await fetch(`/api/plugin-configs/file?path=${encodeURIComponent(filePath)}`);
    const data = await res.json();
    if (res.ok && rawPluginTextarea) {
      rawPluginTextarea.value = data.content || '';
    }
  } catch (err) {
    showToast('Failed to load file: ' + err.message);
  }
}

document.getElementById('btn-raw-plugin-close')?.addEventListener('click', () => {
  if (rawPluginModal) rawPluginModal.classList.add('hidden');
});

document.getElementById('btn-raw-plugin-save')?.addEventListener('click', async () => {
  const filePath = rawPluginSelect?.value;
  const content = rawPluginTextarea?.value;
  if (!filePath) return;

  const btn = document.getElementById('btn-raw-plugin-save');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Saving...';
  }

  try {
    const res = await fetch('/api/plugin-configs/file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: filePath, content })
    });
    const data = await res.json();
    if (res.ok) {
      showToast('Config file saved successfully.');
    } else {
      showToast('Save failed: ' + data.error);
    }
  } catch (err) {
    showToast('Network error: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Save Config File';
    }
  }
});

// Copy Host Address
document.getElementById('copy-host-btn')?.addEventListener('click', (event) => {
  copyServerAddress(event, getServerAddress(false));
});

// Global Modal Dismissal: Escape key and Backdrop click (Section 7 & 39)
const ALL_MODAL_IDS = [
  'editor-modal',
  'create-modal',
  'port-modal',
  'world-modal',
  'install-plugin-modal',
  'raw-plugin-modal',
  'confirm-modal',
  'server-create-modal',
  'move-modal',
  'player-inventory-modal',
  'downgrade-warning-modal',
  'memory-settings-modal'
];

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    ALL_MODAL_IDS.forEach((id) => {
      const m = document.getElementById(id);
      if (m && !m.classList.contains('hidden')) {
        m.classList.add('hidden');
      }
    });
  }
});

ALL_MODAL_IDS.forEach((id) => {
  const el = document.getElementById(id);
  if (el) {
    el.addEventListener('click', (e) => {
      if (e.target === el) {
        el.classList.add('hidden');
      }
    });
  }
});

// Boot check
// Navigation uses the same sidebar on desktop and mobile.
function syncMobileNavigation() {}

// Keep focus inside dialogs and return it to the control that opened them.
const dialogFocus = new WeakMap();
const dialogFocusable = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]';
document.querySelectorAll('.modal-overlay').forEach((modal) => {
  const dialog = modal.querySelector('.modal-window');
  if (!dialog) return;
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.tabIndex = -1;
  const heading = dialog.querySelector('.modal-heading');
  if (heading) {
    if (!heading.id) heading.id = `${modal.id}-heading`;
    dialog.setAttribute('aria-labelledby', heading.id);
  }
  let visible = !modal.classList.contains('hidden');
  new MutationObserver(() => {
    const opened = !modal.classList.contains('hidden');
    if (opened === visible) return;
    visible = opened;
    if (opened) {
      dialogFocus.set(modal, document.activeElement);
      const first = Array.from(dialog.querySelectorAll(dialogFocusable)).find(el => el.getClientRects().length);
      (first || dialog).focus();
    } else {
      const previous = dialogFocus.get(modal);
      if (previous?.isConnected && previous.getClientRects().length) previous.focus();
    }
  }).observe(modal, { attributes: true, attributeFilter: ['class'] });
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const controls = Array.from(dialog.querySelectorAll(dialogFocusable)).filter(el => el.getClientRects().length);
    const first = controls[0], last = controls.at(-1);
    if (!first) { event.preventDefault(); dialog.focus(); return; }
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog)) {
      event.preventDefault(); first.focus();
    }
  });
});
// Authentication starts after workspace.js has registered its pages.
