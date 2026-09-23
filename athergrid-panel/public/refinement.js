'use strict';
(() => {
  const el = (tag, className = '', text = '') => { const node = document.createElement(tag); node.className = className; node.textContent = text; return node; };
  const button = (text, action, cls = 'btn-secondary-sm') => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', action); return b; };
  const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const api = workspaceApi;
  let me, accountSection = 'profile';

  // One anchored popover for action menus and selects, above scroll containers.
  let floating = null;
  function dismiss(returnFocus = false) {
    if (!floating) return;
    const old = floating; floating = null; old.panel.remove(); old.anchor.setAttribute('aria-expanded', 'false');
    old.cleanup?.(); if (returnFocus && old.anchor.isConnected) old.anchor.focus();
  }
  function popup(anchor, content, role = 'menu', cleanup) {
    if (floating?.anchor === anchor) { dismiss(); return; }
    dismiss();
    const panel = el('div', 'ag-popover'); panel.setAttribute('role', role); panel.append(...content);
    document.body.append(panel); anchor.setAttribute('aria-expanded', 'true');
    const r = anchor.getBoundingClientRect(), width = Math.min(Math.max(r.width, 200), innerWidth - 24);
    panel.style.width = `${width}px`;
    panel.style.maxHeight = `${Math.max(120, Math.min(320, innerHeight - 32))}px`;
    panel.style.left = `${Math.max(12, Math.min(r.left, innerWidth - width - 12))}px`;
    const height = panel.getBoundingClientRect().height;
    panel.style.top = `${Math.max(12, r.bottom + height + 8 < innerHeight ? r.bottom + 6 : r.top - height - 6)}px`;
    floating = { panel, anchor, cleanup };
    panel.querySelector('button:not(:disabled),a')?.focus({ preventScroll: true });
  }
  document.addEventListener('pointerdown', event => { if (floating && !floating.panel.contains(event.target) && !floating.anchor.contains(event.target)) dismiss(); });
  document.addEventListener('scroll', event => { if (floating && !floating.panel.contains(event.target)) dismiss(); }, true);
  window.addEventListener('resize', () => dismiss());
  document.addEventListener('keydown', event => {
    if (!floating) return;
    if (event.key === 'Escape') { event.preventDefault(); dismiss(true); }
    if (event.key === 'Tab') dismiss();
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      const opts = [...floating.panel.querySelectorAll('button:not(:disabled),a')]; if (!opts.length) return;
      event.preventDefault(); const i = opts.indexOf(document.activeElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? opts.length - 1 : (i + (event.key === 'ArrowUp' ? -1 : 1) + opts.length) % opts.length;
      opts[next].focus();
    }
  });

  // Keep native select values/events as the data contract, render a custom trigger.
  const enhanced = new WeakMap();
  function enhanceSelect(select) {
    if (enhanced.has(select) || select.multiple || select.size > 1) return;
    const trigger = button('', () => {
      sync();
      const options = [...select.options].filter(option => !option.hidden).map(option => {
        const b = button(option.textContent, () => { select.value = option.value; select.dispatchEvent(new Event('change', { bubbles: true })); sync(); dismiss(true); }, 'ag-option');
        b.disabled = option.disabled || (option.parentElement.tagName === 'OPTGROUP' && option.parentElement.disabled); b.setAttribute('role', 'option'); b.setAttribute('aria-selected', String(option.selected)); return b;
      });
      popup(trigger, options, 'listbox');
    }, 'ag-select');
    const sync = () => {
      const text = select.selectedOptions[0]?.textContent || 'Select…'; if (trigger.textContent !== text) trigger.textContent = text;
      trigger.disabled = select.disabled || !select.options.length;
      trigger.setAttribute('aria-label', select.getAttribute('aria-label') || select.labels?.[0]?.textContent?.trim() || select.name || 'Choose an option');
      trigger.hidden = select.hidden || select.classList.contains('hidden') || select.style.display === 'none';
    };
    trigger.setAttribute('aria-haspopup', 'listbox'); trigger.setAttribute('aria-expanded', 'false');
    select.classList.add('ag-native-select'); select.tabIndex = -1; select.setAttribute('aria-hidden', 'true'); select.after(trigger);
    select.addEventListener('change', sync);
    // Existing controllers assign select.value directly when loading saved settings.
    for (const property of ['value', 'selectedIndex']) {
      const native = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, property);
      Object.defineProperty(select, property, { configurable: true, get() { return native.get.call(this); }, set(value) { native.set.call(this, value); sync(); } });
    }
    select.addEventListener('invalid', () => trigger.focus());
    trigger.addEventListener('focus', sync);
    const observer = new MutationObserver(sync); observer.observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'selected', 'label', 'hidden', 'class', 'style'] });
    enhanced.set(select, { sync, observer }); sync();
  }
  const enhanceTree = root => { if (root instanceof Element) { if (root.matches('select')) enhanceSelect(root); root.querySelectorAll('select').forEach(enhanceSelect); } };
  enhanceTree(document.body);
  new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(enhanceTree))).observe(document.body, { childList: true, subtree: true });

  // Files remain a list. Menus float independently so opening one never expands a row.
  document.addEventListener('click', event => {
    const summary = event.target.closest('.file-menu summary'); if (!summary) return;
    event.preventDefault(); if (floating?.anchor === summary) { dismiss(); return; }
    const actions = summary.parentElement.querySelector('.file-menu-actions');
    if (!actions) return;
    const host = actions.parentElement;
    popup(summary, [actions], 'menu', () => host.append(actions));
  });
  document.addEventListener('click', event => { if (floating && event.target.closest('.file-menu-actions button,.file-menu-actions a')) dismiss(); });
  window.copyFileItems = paths => {
    if (!paths.length) return;
    window.fileTransferMode = 'copy'; moveSourcePaths = paths;
    openMoveModal(`Copy ${paths.length === 1 ? paths[0].split('/').pop() : `${paths.length} items`} to…`);
    byId('btn-move-confirm').textContent = 'Copy here';
  };
  const originalMove = promptMoveItem;
  promptMoveItem = (filePath, name) => { byId('btn-move-confirm').textContent = 'Move here'; originalMove(filePath, name); };
  window.promptMoveItem = promptMoveItem;
  byId('btn-batch-move').addEventListener('click', () => { byId('btn-move-confirm').textContent = 'Move here'; });
  const copyBatch = button('Copy', () => window.copyFileItems(getSelectedFilePaths()));
  byId('btn-batch-move').before(copyBatch);
  const back = button('←', () => loadFiles(currentPath.split('/').slice(0, -1).join('/')), 'fm-back');
  back.id = 'fm-back'; back.title = 'Back to parent folder'; back.setAttribute('aria-label', 'Back to parent folder'); back.disabled = true;
  document.querySelector('.breadcrumbs-wrap').prepend(back);
  const toolbar = document.querySelector('.fm-toolbar'); toolbar.append(sorter, enhanced.get(sorter) ? sorter.nextElementSibling : document.createTextNode(''));
  const filesActions = document.querySelector('#tab-files .header-actions');
  const addFile = button('Add', () => popup(addFile, ['btn-fm-upload', 'btn-fm-new-folder', 'btn-fm-new-file'].map(id => button(byId(id).textContent.trim().replace(/^\+\s*/, ''), () => { dismiss(); byId(id).click(); }, 'ag-option'))), 'btn-primary-sm');
  filesActions.querySelectorAll('button').forEach(b => b.classList.add('file-create-source')); filesActions.append(addFile);
  document.addEventListener('change', event => {
    if (!event.target.matches('.fm-row-checkbox,#file-select-visible')) return;
    const checks = [...document.querySelectorAll('.fm-row-checkbox')], all = byId('file-select-visible');
    if (all) { all.checked = checks.length > 0 && checks.every(c => c.checked); all.indeterminate = checks.some(c => c.checked) && !all.checked; }
  });

  // Only the explicitly supported plugin modules remain in the settings screen.
  catalog.hidden = true;
  const rawButton = [...document.querySelectorAll('#tab-plugin-configs button')].find(b => b.textContent.includes('Universal Config Browser')); rawButton?.remove();
  byId('tab-plugin-configs').querySelector('h1').textContent = 'Plugin settings';
  ['console-stream-status', 'console-line-count', 'btn-download-logs', 'clear-console-btn', 'hardware-economy'].forEach(id => byId(id)?.remove());

  // Sliders display exact allocations without making the user translate MB.
  const hwForm = byId('hardware-form');
  const allocationGrid = el('div', 'allocation-grid');
  for (const [id, name] of [['hardware-threads', 'CPU threads'], ['hardware-min', 'Starting RAM'], ['hardware-max', 'Maximum RAM']]) {
    const input = byId(id), label = hwForm.querySelector(`label[for="${id}"]`), group = el('div', 'allocation-control');
    label.textContent = name; const output = el('output'); output.htmlFor = id; output.id = `${id}-value`;
    const heading = el('div', 'allocation-heading'); heading.append(label, output);
    input.type = 'range'; input.disabled = true;
    const ticks = el('div', 'allocation-scale'); ticks.append(el('span', '', id === 'hardware-threads' ? '1 thread' : '512 MB'), el('span', 'allocation-upper', ''));
    group.append(heading, input, ticks); allocationGrid.append(group);
    input.addEventListener('input', () => {
      if (id === 'hardware-min' && +input.value > +byId('hardware-max').value) byId('hardware-max').value = input.value;
      if (id === 'hardware-max' && +input.value < +byId('hardware-min').value) byId('hardware-min').value = input.value;
      window.refreshHardwareSliders();
    });
  }
  hwForm.querySelectorAll('.field-help').forEach(p => p.remove());
  byId('hardware-capacity').after(allocationGrid);
  allocationGrid.after(el('p', 'field-help', 'Starting RAM grows only as needed. Saved limits apply on the next server start.'));
  window.refreshHardwareSliders = () => {
    for (const input of allocationGrid.querySelectorAll('input')) {
      const cpu = input.id === 'hardware-threads'; input.disabled = !hardwareLimits || hardwareLimits.maxAllowedMb < 512;
      const value = cpu ? `${input.value} / ${input.max}` : formatRamMb(+input.value);
      byId(`${input.id}-value`).textContent = value; input.setAttribute('aria-valuetext', value);
      input.style.setProperty('--fill', `${Math.max(0, Math.min(100, (+input.value - +input.min) / Math.max(1, +input.max - +input.min) * 100))}%`);
      input.parentElement.querySelector('.allocation-upper').textContent = cpu ? `${input.max} threads` : formatRamMb(+input.max);
    }
  };

  // Profile is anchored at the bottom, like the reference workspace.
  const footer = document.querySelector('.sidebar-footer');
  const accountButton = button('', () => openSettings('profile'), 'account-launcher');
  accountButton.setAttribute('aria-label', 'Account settings'); accountButton.title = 'Account settings';
  const avatar = el('span', 'account-avatar', 'A'), accountCopy = el('span', 'account-copy');
  accountCopy.append(el('strong', '', 'Account'), el('small', '', 'Settings')); accountButton.append(avatar, accountCopy);
  footer.prepend(accountButton); document.querySelector('.user-meta').classList.add('hidden');
  const settings = el('section', 'tab-pane'); settings.id = 'tab-account';
  const title = el('div', 'page-header flex-between'); title.append(el('h1', '', 'Settings'));
  const exitSettings = button('Back', () => navigateToTab('tab-servers')); title.append(exitSettings);
  const settingsLayout = el('div', 'settings-layout'), settingsNav = el('nav', 'settings-navigation'), settingsPanel = el('div', 'settings-panel');
  settingsNav.setAttribute('aria-label', 'Settings sections');
  for (const [id, text, glyph] of [['profile', 'Profile', '◎'], ['appearance', 'Appearance', '◐'], ['personal', 'Preferences', '☷'], ['users', 'Users', '♙']]) {
    const b = button(`${glyph}  ${text}`, () => openSettings(id), 'settings-section'); b.dataset.section = id; settingsNav.append(b);
  }
  settingsLayout.append(settingsNav, settingsPanel); settings.append(title, settingsLayout); document.querySelector('.content-scroll').append(settings);
  const homeAccount = button('Account settings', () => openSettings('profile'));
  byId('tab-servers').querySelector('.page-header').append(homeAccount);
  function field(form, name, labelText, value = '', type = 'text', required = false) {
    const label = el('label', 'account-field'), caption = el('span', '', labelText), input = el('input');
    input.name = name; input.type = type; input.value = value; input.required = required;
    if (type === 'password') { input.minLength = name === 'currentPassword' ? 1 : 12; input.autocomplete = name === 'currentPassword' ? 'current-password' : 'new-password'; }
    label.append(caption, input); form.append(label); return input;
  }
  function applyPreferences(prefs) {
    const dark = prefs.theme === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : prefs.theme !== 'light';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'; document.documentElement.dataset.accent = prefs.accent;
    document.documentElement.dataset.density = prefs.density; document.documentElement.dataset.motion = prefs.reducedMotion ? 'reduced' : 'normal';
    document.documentElement.dataset.consoleWrap = String(prefs.consoleWrap);
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (me) applyPreferences(me.preferences); });
  window.loadAccount = async () => {
    try { me = (await api('/api/account')).user; avatar.textContent = me.displayName.split(/\s+/).map(s => s[0]).join('').slice(0, 2).toUpperCase(); accountCopy.querySelector('strong').textContent = me.displayName; byId('user-display').textContent = me.displayName; applyPreferences(me.preferences); } catch (_) {}
  };
  async function openSettings(section) {
    accountSection = section; dismiss(); closeSidebar();
    document.body.classList.toggle('account-home', document.body.classList.contains('server-selection') || document.body.classList.contains('account-home'));
    document.body.classList.remove('server-selection'); document.body.classList.add('account-view');
    document.querySelectorAll('.tab-pane,.nav-btn').forEach(n => n.classList.remove('active')); settings.classList.add('active'); activeTabId = 'tab-account';
    document.querySelector('.content-scroll').scrollTop = 0;
    settingsNav.querySelectorAll('button').forEach(b => { b.classList.toggle('active', b.dataset.section === section); b.setAttribute('aria-current', b.dataset.section === section ? 'page' : 'false'); });
    settingsPanel.replaceChildren(el('p', '', 'Loading…'));
    try { me = (await api('/api/account')).user; if (accountSection !== section) return; await renderSettings(section); }
    catch (e) { settingsPanel.replaceChildren(el('p', 'form-error', e.message)); }
  }
  document.querySelectorAll('.nav-btn').forEach(b => b.addEventListener('click', () => { document.body.classList.remove('account-view', 'account-home'); dismiss(); }));
  async function renderSettings(section) {
    settingsPanel.replaceChildren();
    if (section === 'users') { await renderUsers(); return; }
    const form = el('form', 'account-form content-card'); settingsPanel.append(form);
    form.append(el('h2', '', section === 'profile' ? 'Your profile' : section === 'appearance' ? 'Appearance' : 'Personal preferences'));
    if (section === 'profile') {
      const summary = el('div', 'profile-summary'); summary.append(el('span', 'account-avatar large', avatar.textContent), el('div', '', `${me.displayName} · Admin`)); form.append(summary);
      field(form, 'displayName', 'Display name', me.displayName, 'text', true);
      field(form, 'username', 'Username', me.username, 'text', true);
      field(form, 'email', 'Email', me.email, 'email');
      const details = el('details', 'password-details'), summaryPassword = el('summary', '', 'Change password'); details.append(summaryPassword); form.append(details);
      field(details, 'currentPassword', 'Current password', '', 'password');
      field(details, 'password', 'New password · at least 12 characters', '', 'password');
    } else if (section === 'appearance') {
      for (const [key, label, choices] of [['theme', 'Theme', ['dark', 'light', 'system']], ['accent', 'Accent colour', ['blue', 'green', 'violet', 'amber']], ['density', 'Spacing', ['compact', 'comfortable']]]) {
        const group = el('fieldset', 'appearance-choices'); group.append(el('legend', '', label));
        choices.forEach(value => { const l = el('label', `appearance-choice accent-${value}`), r = el('input'); r.type = 'radio'; r.name = key; r.value = value; r.checked = me.preferences[key] === value; l.append(r, el('span', '', value[0].toUpperCase() + value.slice(1))); group.append(l); });
        form.append(group);
      }
      const preview = el('div', 'appearance-preview', 'AtherPanel · Your workspace, your style'); form.append(preview);
      form.addEventListener('change', () => { const data = Object.fromEntries(new FormData(form)); preview.dataset.accent = data.accent; preview.dataset.theme = data.theme; });
    } else {
      for (const [key, text] of [['consoleWrap', 'Wrap long console lines'], ['reducedMotion', 'Reduce motion']]) {
        const label = el('label', 'preference-toggle'), input = el('input'); input.type = 'checkbox'; input.name = key; input.checked = me.preferences[key]; label.append(el('span', '', text), input); form.append(label);
      }
    }
    const message = el('p', 'form-message'); message.setAttribute('role', 'status');
    const save = el('button', 'btn-primary-sm', 'Save changes'); save.type = 'submit'; form.append(message, save);
    form.addEventListener('submit', async event => {
      event.preventDefault(); save.disabled = true; message.textContent = '';
      try {
        const values = Object.fromEntries(new FormData(form));
        const body = section === 'profile' ? values : { preferences: section === 'appearance' ? values : { consoleWrap: !!values.consoleWrap, reducedMotion: !!values.reducedMotion } };
        me = (await api('/api/account', json('PATCH', body))).user; await window.loadAccount(); message.textContent = 'Saved.';
        form.querySelectorAll('input[type=password]').forEach(i => i.value = '');
      } catch (e) { message.textContent = e.message; } finally { save.disabled = false; }
    });
  }
  async function renderUsers() {
    const data = await api('/api/users'); if (accountSection !== 'users') return;
    const header = el('div', 'users-heading'); header.append(el('h2', '', `Users (${data.users.length})`), button('Add user', () => editUser(), 'btn-primary-sm'));
    const search = el('input', 'users-search'); search.type = 'search'; search.placeholder = 'Search users…'; search.setAttribute('aria-label', 'Search users');
    const list = el('div', 'users-list'); settingsPanel.replaceChildren(header, search, list);
    const render = () => {
      list.replaceChildren(); const query = search.value.toLowerCase();
      for (const user of data.users.filter(u => `${u.username} ${u.displayName} ${u.email}`.toLowerCase().includes(query))) {
        const row = el('div', 'user-item'), identity = el('div', 'user-identity'); identity.append(el('strong', '', user.displayName), el('small', '', `${user.username} · Admin${user.active ? '' : ' · Disabled'}${user.id === me.id ? ' · You' : ''}`));
        const actions = el('div', 'user-actions'); actions.append(button('Edit', () => editUser(user)));
        if (user.id !== me.id) actions.append(button('Delete', async () => { if (!await showConfirmModal({ title: 'Delete user', message: `Remove ${user.username}'s access to this panel?`, confirmText: 'Delete user', isDanger: true })) return; try { await api(`/api/users/${user.id}`, { method: 'DELETE' }); await renderUsers(); } catch (e) { showToast(e.message); } }, 'btn-danger-sm'));
        row.append(el('span', 'account-avatar', user.displayName.slice(0, 2).toUpperCase()), identity, actions); list.append(row);
      }
      if (!list.children.length) list.append(el('p', '', 'No users match your search.'));
    }; search.addEventListener('input', render); render();
  }
  function editUser(user) {
    const form = el('form', 'account-form content-card'); settingsPanel.replaceChildren(form);
    form.append(el('h2', '', user ? 'Edit user' : 'Add user'), el('p', 'field-help', 'Admin accounts can manage every server and user.'));
    field(form, 'username', 'Username', user?.username || '', 'text', true);
    field(form, 'displayName', 'Display name', user?.displayName || '', 'text', true);
    field(form, 'email', 'Email', user?.email || '', 'email');
    field(form, 'password', user ? 'New password (leave blank to keep)' : 'Password · at least 12 characters', '', 'password', !user);
    const label = el('label', 'preference-toggle'), active = el('input'); active.type = 'checkbox'; active.checked = user?.active ?? true; active.disabled = user?.id === me.id; label.append(el('span', '', 'Account enabled'), active); form.append(label);
    const error = el('p', 'form-message'); error.setAttribute('role', 'status'); const actions = el('div', 'user-actions'), save = el('button', 'btn-primary-sm', user ? 'Save user' : 'Create user'); save.type = 'submit';
    actions.append(button('Cancel', () => renderUsers().catch(e => { error.textContent = e.message; })), save); form.append(error, actions);
    form.addEventListener('submit', async event => { event.preventDefault(); save.disabled = true; try { await api(user ? `/api/users/${user.id}` : '/api/users', json(user ? 'PATCH' : 'POST', { ...Object.fromEntries(new FormData(form)), active: active.checked })); await window.loadAccount(); await renderUsers(); } catch (e) { error.textContent = e.message; save.disabled = false; } });
  }

  // Shorten shared labels and give all fields accessible names.
  const placeholders = { 'console-filter-input': 'Filter logs…', 'logs-search': 'Find in log…', 'fm-search-input': 'Search files…', 'plugin-search-input': 'Search installed plugins…', 'prop-search-input': 'Search settings…', 'backup-search-input': 'Search archives…', 'ports-search-input': 'Search ports…' };
  Object.entries(placeholders).forEach(([id, text]) => { if (byId(id)) { byId(id).placeholder = text; byId(id).setAttribute('aria-label', text.replace('…', '')); } });
  document.querySelectorAll('input[placeholder]').forEach(input => { input.placeholder = input.placeholder.replace(/\.\.\./g, '…'); if (!input.labels?.length && !input.getAttribute('aria-label')) input.setAttribute('aria-label', input.placeholder.replace('…', '')); });
  document.querySelectorAll('.nav-btn').forEach(b => { b.title = b.textContent.trim(); b.setAttribute('aria-label', b.textContent.trim()); });
  byId('btn-logout').setAttribute('aria-label', 'Sign out');
  // Keep toolbar actions secondary and close the popover when another control is used.
  for (const selector of ['#tab-ports .header-actions-group', '#tab-players .header-actions-group']) {
    const group = document.querySelector(selector); if (!group) continue;
    const controls = [...group.querySelectorAll('button')]; if (controls.length < 2) continue;
    controls.forEach(b => b.classList.add('toolbar-source'));
    const more = button('Actions', () => popup(more, controls.map(source => { const item = button(source.textContent.trim(), () => { dismiss(); source.click(); }, 'ag-option'); item.disabled = source.disabled; return item; }))); group.append(more);
  }
  const core = byId('sw-builds-list')?.closest('.content-card'); core?.classList.add('software-changelog');
  const originalFetchStatus = fetchStatus;
  fetchStatus = async () => { await originalFetchStatus(); btnRestart?.classList.remove('hidden'); if (btnRestart) btnRestart.disabled = powerActionPending || !btnStop || btnStop.classList.contains('hidden'); };
  checkAuth();
})();
