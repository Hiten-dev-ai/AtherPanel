'use strict';

// The existing controller owns operations; this layer owns the workspace layout.
const byId = id => document.getElementById(id);
const make = (tag, text, className = '') => { const e = document.createElement(tag); e.textContent = text; e.className = className; return e; };
async function workspaceApi(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed.');
  return data;
}

// Order the sidebar by the actual flow through a server.
const menu = document.querySelector('.sidebar-menu');
['dashboard', 'console', 'logs', 'files', 'players', 'plugins', 'plugin-configs', 'worlds', 'backups', 'software', 'hardware', 'ports', 'properties'].forEach(tab => {
  const item = document.querySelector(`.nav-btn[data-tab="tab-${tab}"]`);
  if (item) menu.append(item);
});
byId('mobile-sidebar-toggle')?.setAttribute('aria-label', 'Open navigation');
byId('sw-heap-allocation')?.closest('.kv-item')?.remove();
byId('ram-allocation-footer')?.remove();
byId('memory-settings-modal')?.remove();

let hardwareLimits = null;
async function loadHardware() {
  hardwareLimits = null;
  const save = byId('hardware-form').querySelector('[type=submit]');
  save.disabled = true;
  byId('hardware-message').textContent = '';
  try {
    const d = await workspaceApi('/api/server/hardware');
    hardwareLimits = d;
    byId('hardware-capacity').textContent = `${d.cpuThreads} CPU threads · ${formatRamMb(d.totalMb)} VPS RAM · ${formatRamMb(d.reserveMb)} reserved for the system${d.reservedByOthersMb ? ` · ${formatRamMb(d.reservedByOthersMb)} reserved by other servers` : ''}. This server can use up to ${formatRamMb(d.maxAllowedMb)}.`;
    byId('hardware-threads').max = d.cpuThreads;
    byId('hardware-threads').value = d.threads;
    for (const [id, value] of [['hardware-min', d.currentMinMb], ['hardware-max', d.currentMaxMb]]) {
      byId(id).max = d.maxAllowedMb;
      byId(id).value = value;
    }
    save.disabled = d.maxAllowedMb < 512;
    window.refreshHardwareSliders?.();
  } catch (e) { byId('hardware-capacity').textContent = e.message; }
}
byId('hardware-economy')?.addEventListener('click', () => {
  if (!hardwareLimits) return;
  byId('hardware-min').value = 512;
  byId('hardware-message').textContent = 'Starting RAM set to 512 MB. Your maximum stays available for busy periods. Save to apply on the next start.';
});
byId('hardware-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (!hardwareLimits) return;
  const minMb = Number(byId('hardware-min').value), maxMb = Number(byId('hardware-max').value), threads = Number(byId('hardware-threads').value);
  if (minMb > maxMb) { byId('hardware-message').textContent = 'Starting RAM cannot exceed maximum RAM.'; return; }
  const button = event.submitter; button.disabled = true;
  try {
    const d = await workspaceApi('/api/server/hardware', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ minMb, maxMb, threads }) });
    byId('hardware-message').textContent = d.message;
  } catch (e) { byId('hardware-message').textContent = e.message; }
  finally { button.disabled = false; }
});

let archiveContent = '', logRequest = 0;
async function loadLogArchive() {
  const request = ++logRequest;
  byId('logs-message').textContent = 'Loading logs…';
  byId('logs-download').classList.add('hidden');
  byId('logs-content').textContent = '';
  try {
    const data = await workspaceApi('/api/server/logs');
    if (request !== logRequest) return;
    byId('logs-file').replaceChildren();
    for (const file of data.files) byId('logs-file').add(new Option(`${file.name} · ${formatBytes(file.size)}`, file.name));
    if (!data.files.length) { byId('logs-message').textContent = 'No log files yet. Start the server to create a log.'; return; }
    await readArchive();
  } catch (e) { if (request === logRequest) byId('logs-message').textContent = e.message; }
}
async function readArchive() {
  const name = byId('logs-file').value;
  if (!name) return;
  const request = ++logRequest;
  byId('logs-message').textContent = 'Reading log…';
  byId('logs-content').textContent = '';
  const url = `/api/server/logs/read?name=${encodeURIComponent(name)}&serverId=${encodeURIComponent(activeServerId)}`;
  byId('logs-download').href = `${url}&download=1`;
  byId('logs-download').classList.remove('hidden');
  try {
    const data = await workspaceApi(url);
    if (request !== logRequest) return;
    archiveContent = data.content;
    byId('logs-message').textContent = data.truncated ? 'Showing the last 4 MB. Download to read the complete log.' : '';
    filterArchive();
  } catch (e) { if (request === logRequest) byId('logs-message').textContent = e.message; }
}
function filterArchive() {
  const query = byId('logs-search').value.toLowerCase();
  byId('logs-content').textContent = (query ? archiveContent.split('\n').filter(line => line.toLowerCase().includes(query)).join('\n') : archiveContent) || 'No matching lines.';
}
byId('logs-refresh').addEventListener('click', loadLogArchive);
byId('logs-file').addEventListener('change', readArchive);
byId('logs-search').addEventListener('input', filterArchive);

// Command completion occupies space only while choosing a command.
const commands = [
  ['list', 'Players online'], ['tps', 'Server tick rate'], ['spark tps', 'Detailed tick rate'],
  ['save-all', 'Save worlds'], ['weather clear', 'Clear weather'], ['weather rain', 'Rain'],
  ['time set day', 'Daytime'], ['time set night', 'Nighttime'], ['whitelist list', 'View whitelist'],
  ['whitelist add <player>', 'Allow a player'], ['whitelist remove <player>', 'Remove a player'],
  ['kick <player> <reason>', 'Disconnect a player'], ['say <message>', 'Send a server message'],
  ['gamemode survival <player>', 'Survival mode'], ['gamemode creative <player>', 'Creative mode'],
  ['gamerule keepInventory true', 'Keep inventory on death'], ['help', 'Server command help']
];
let pickedCommand = '';
function renderCommandPicker(force = false) {
  const query = consoleInput.value.replace(/^\//, '').toLowerCase();
  const panel = byId('command-picker');
  panel.replaceChildren();
  const matches = commands.filter(([command, description]) => !query || command.toLowerCase().startsWith(query) || description.toLowerCase().includes(query));
  if ((!query && !force) || !matches.length) { panel.classList.add('hidden'); byId('command-picker-toggle').setAttribute('aria-expanded', 'false'); return; }
  for (const [command, description] of matches.slice(0, 8)) {
    const button = make('button', '', 'command-option'); button.type = 'button';
    button.append(make('code', `/${command}`), make('span', description));
    button.addEventListener('click', () => {
      pickedCommand = command;
      consoleInput.value = command;
      panel.classList.add('hidden');
      byId('command-picker-toggle').setAttribute('aria-expanded', 'false');
      consoleInput.focus();
      const placeholder = command.match(/<[^>]+>/);
      if (placeholder) consoleInput.setSelectionRange(placeholder.index, placeholder.index + placeholder[0].length);
    });
    panel.append(button);
  }
  panel.classList.remove('hidden'); byId('command-picker-toggle').setAttribute('aria-expanded', 'true');
}
byId('command-picker-toggle').addEventListener('click', () => {
  if (!byId('command-picker').classList.contains('hidden')) { byId('command-picker').classList.add('hidden'); byId('command-picker-toggle').setAttribute('aria-expanded', 'false'); }
  else renderCommandPicker(true);
});
consoleInput.addEventListener('input', () => renderCommandPicker());
consoleInput.addEventListener('keydown', event => {
  if (event.key === 'Escape') { byId('command-picker').classList.add('hidden'); byId('command-picker-toggle').setAttribute('aria-expanded', 'false'); }
  if (event.key === 'Tab' && !byId('command-picker').classList.contains('hidden')) { event.preventDefault(); byId('command-picker').querySelector('button')?.click(); }
});
consoleForm.addEventListener('submit', event => {
  if (/<[^>]+>/.test(consoleInput.value)) { event.preventDefault(); event.stopImmediatePropagation(); showToast('Replace the highlighted placeholders before sending.'); consoleInput.focus(); }
  else { pickedCommand = ''; byId('command-picker').classList.add('hidden'); }
}, true);
window.addEventListener('online', () => { if (!appLayout.classList.contains('hidden') && !document.body.classList.contains('server-selection')) startConsoleStream(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && !appLayout.classList.contains('hidden') && !document.body.classList.contains('server-selection') && sseSource?.readyState === EventSource.CLOSED) startConsoleStream(); });
setInterval(() => {
  if (!document.hidden && !appLayout.classList.contains('hidden') && !document.body.classList.contains('server-selection') && sseSource?.readyState === EventSource.CLOSED) startConsoleStream();
}, 5000);

// Files: a folder-first list with the same accessible actions on every screen.
let fileSort = 'name';
const sorter = make('select', '', 'file-sort'); sorter.setAttribute('aria-label', 'Sort files');
for (const [value, label] of [['name', 'Name'], ['modified', 'Recently changed'], ['size', 'Largest first']]) sorter.add(new Option(label, value));
byId('fm-search-input')?.parentElement.append(sorter);
sorter.addEventListener('change', () => { fileSort = sorter.value; renderFilesTable(); });
renderFilesTable = function () {
  const tbody = byId('fm-tbody');
  if (!tbody) return;
  const table = tbody.closest('table'); table.classList.add('file-list');
  table.querySelector('thead').innerHTML = '<tr><th><input type="checkbox" aria-label="Select all visible files" id="file-select-visible"></th><th>Name</th><th>Actions</th></tr>';
  tbody.replaceChildren();
  byId('fm-batch-bar')?.classList.add('hidden');
  const rows = currentDirectoryItems.filter(item => !fmSearchQuery || item.name.toLowerCase().includes(fmSearchQuery.toLowerCase())).sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || (fileSort === 'modified' ? new Date(b.mtime) - new Date(a.mtime) : fileSort === 'size' ? (b.sizeBytes || 0) - (a.sizeBytes || 0) : a.name.localeCompare(b.name)));
  byId('fm-item-count').textContent = `${rows.length} items`;
  const addRow = (item, parent = false) => {
    const rel = parent ? currentPath.split('/').slice(0, -1).join('/') : [currentPath, item.name].filter(Boolean).join('/');
    const row = make('tr', ''); const selectCell = make('td', '');
    if (!parent) {
      const check = make('input', ''); check.type = 'checkbox'; check.className = 'fm-row-checkbox'; check.dataset.path = rel;
      check.setAttribute('aria-label', `Select ${item.name}`); check.addEventListener('change', onFileCheckboxChange); selectCell.append(check);
    }
    const cell = make('td', ''); const opener = make('button', '', 'file-open'); opener.type = 'button'; opener.title = item.name;
    const icon = make('span', '', 'file-icon'); icon.innerHTML = getFileIcon(item); icon.setAttribute('aria-hidden', 'true');
    const label = make('span', '', 'file-label'); label.append(make('strong', parent ? 'Parent folder' : item.name));
    if (!parent) label.append(make('small', `${item.isDirectory ? 'Folder' : formatBytes(item.sizeBytes)} · ${new Date(item.mtime).toLocaleDateString()}`));
    opener.append(icon, label);
    const editable = !item.isDirectory && /\.(ya?ml|properties|json|txt|log|toml|conf)$/i.test(item.name);
    opener.addEventListener('click', () => item.isDirectory ? loadFiles(rel) : editable ? openFileEditor(rel) : showToast('Use the action menu to download this file.'));
    cell.append(opener); const action = make('td', '');
    if (!parent) {
      const details = make('details', '', 'file-menu'); const summary = make('summary', '•••'); summary.setAttribute('aria-label', `Actions for ${item.name}`); details.append(summary);
      const actions = make('div', '', 'file-menu-actions');
      const add = (text, callback, danger = false) => { const b = make('button', text, danger ? 'text-danger' : ''); b.type = 'button'; b.addEventListener('click', () => { details.open = false; callback(); }); actions.append(b); };
      if (editable) add('Edit', () => openFileEditor(rel));
      if (item.isDirectory) add('Open folder', () => loadFiles(rel));
      add('Copy to…', () => window.copyFileItems([rel]));
      add('Move to…', () => promptMoveItem(rel, item.name));
      if (!item.isDirectory) { const download = make('a', 'Download'); download.href = `/api/files/download?serverId=${encodeURIComponent(activeServerId)}&path=${encodeURIComponent(rel)}`; download.download = item.name; actions.append(download); }
      add('Delete', () => deleteFileItem(rel, item.name), true);
      details.append(actions); details.addEventListener('toggle', () => { if (details.open) tbody.querySelectorAll('details').forEach(d => { if (d !== details) d.open = false; }); }); action.append(details);
    }
    row.append(selectCell, cell, action); tbody.append(row);
  };
  const back = byId('fm-back'); if (back) back.disabled = !currentPath;
  rows.forEach(item => addRow(item));
  if (!rows.length) { const tr = make('tr', ''); const td = make('td', fmSearchQuery ? 'No files match your search.' : 'This folder is empty.', 'empty-state'); td.colSpan = 3; tr.append(td); tbody.append(tr); }
  byId('file-select-visible').addEventListener('change', event => { tbody.querySelectorAll('.fm-row-checkbox').forEach(c => c.checked = event.target.checked); onFileCheckboxChange(); });
  byId('fm-footer-stats').textContent = `${currentDirectoryItems.filter(f => f.isDirectory).length} folders · ${currentDirectoryItems.filter(f => !f.isDirectory).length} files`;
};

// Search the curated plugin modules and their supported settings.
let configCatalog = [];
const configSearch = make('input', ''); configSearch.type = 'search'; configSearch.placeholder = 'Search plugins and settings…'; configSearch.setAttribute('aria-label', 'Search plugin settings'); configSearch.id = 'config-search';
byId('plugin-modules-chips').before(configSearch);
const catalog = make('div', '', 'config-catalog'); byId('plugin-modules-chips').after(catalog);
async function loadConfigCatalog() {
  catalog.replaceChildren(); catalog.hidden = true;
  renderConfigCatalog();
}
function renderConfigCatalog() {
  const query = configSearch.value.toLowerCase();
  byId('plugin-modules-chips').querySelectorAll('button').forEach(b => b.hidden = !b.textContent.toLowerCase().includes(query));
  catalog.replaceChildren();
  const list = configCatalog.filter(file => !file.split('/').some(part => part.startsWith('.')) && (!query || file.toLowerCase().includes(query)));
  for (const file of list) {
    const button = make('button', file, 'config-file'); button.type = 'button';
    button.addEventListener('click', () => openConfigFields(file)); catalog.append(button);
  }
  if (!list.length) catalog.append(make('p', 'No matching configuration files.'));
  byId('plugin-module-form-container').querySelectorAll('.prop-item').forEach(row => row.hidden = Boolean(query) && !row.textContent.toLowerCase().includes(query));
}
configSearch.addEventListener('input', renderConfigCatalog);
async function openConfigFields(file) {
  const container = byId('plugin-module-form-container');
  container.replaceChildren(make('p', 'Loading settings…'));
  try {
    const data = await workspaceApi(`/api/plugin-configs/fields?path=${encodeURIComponent(file)}`);
    const form = make('form', '', 'config-fields'); form.append(make('h3', file));
    form.append(make('p', 'Changes take effect after a plugin reload or server restart.', 'field-help'));
    const search = make('input', ''); search.type = 'search'; search.placeholder = 'Find a setting…'; search.setAttribute('aria-label', 'Find a setting'); form.append(search);
    const controls = [];
    for (const field of data.fields) {
      const row = make('label', '', 'config-field'); row.append(make('span', field.path.join(' › ')));
      const input = make('input', ''); input.type = field.type === 'boolean' ? 'checkbox' : field.type === 'number' ? 'number' : /password|secret|token/i.test(field.path.join('.')) ? 'password' : 'text';
      if (field.type === 'boolean') input.checked = field.value; else input.value = field.value;
      if (field.type === 'number') input.step = 'any';
      row.append(input); form.append(row); controls.push({ field, input });
    }
    search.addEventListener('input', () => form.querySelectorAll('.config-field').forEach(row => row.hidden = !row.textContent.toLowerCase().includes(search.value.toLowerCase())));
    const footer = make('div', '', 'config-save'); const save = make('button', 'Save changes', 'btn-primary-sm'); save.type = 'submit';
    const raw = make('button', 'Open text editor', 'btn-secondary-sm'); raw.type = 'button'; raw.addEventListener('click', async () => {
      rawPluginSelect.replaceChildren(new Option(file, file)); rawPluginModal.classList.remove('hidden'); await loadRawConfigFile(file);
    }); footer.append(save, raw); form.append(footer);
    if (!data.fields.length) form.prepend(make('p', 'Use the text editor for lists and complex configuration.'));
    form.addEventListener('submit', async event => {
      event.preventDefault(); save.disabled = true;
      try {
        await workspaceApi('/api/plugin-configs/fields', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: file, revision: data.revision, fields: controls.map(({ field, input }) => ({ path: field.path, value: field.type === 'boolean' ? input.checked : field.type === 'number' ? Number(input.value) : input.value })) }) });
        showToast('Settings saved. Restart the server when ready.'); await openConfigFields(file);
      } catch (e) { showToast(e.message); } finally { save.disabled = false; }
    });
    container.replaceChildren(form); container.scrollIntoView({ block: 'start', behavior: 'smooth' });
  } catch (e) {
    container.replaceChildren(make('p', e.message));
    const raw = make('button', 'Open text editor', 'btn-secondary-sm'); raw.type = 'button';
    raw.addEventListener('click', async () => { rawPluginSelect.replaceChildren(new Option(file, file)); rawPluginModal.classList.remove('hidden'); await loadRawConfigFile(file); });
    container.append(raw);
  }
}

// Condense misleading/decorative summaries while preserving actionable status.
document.querySelectorAll('.players-stats-grid').forEach(e => e.classList.add('unnecessary-summary'));
document.querySelectorAll('#tab-dashboard .metric-badge').forEach(e => e.remove());
byId('console-filter-input').placeholder = 'Filter logs…';
byId('prop-search-input').placeholder = 'Find a setting…';
byId('modrinth-search-input').placeholder = 'Search plugins…';
byId('modrinth-mods-search-input').placeholder = 'Search mods…';
byId('plugin-search-input').placeholder = 'Find installed plugins…';

// PWA/phone keyboard: keep the command line inside the visible screen.
function viewportHeight() { document.documentElement.style.setProperty('--workspace-height', `${window.visualViewport?.height || window.innerHeight}px`); }
window.visualViewport?.addEventListener('resize', viewportHeight); window.addEventListener('resize', viewportHeight); viewportHeight();

// Authentication starts after the account and interaction components are ready.
