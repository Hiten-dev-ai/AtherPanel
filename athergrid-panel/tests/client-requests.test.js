const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
function fixture() {
  let last, logins = 0;
  const window = { location: { href: 'https://panel.example/', origin: 'https://panel.example' },
    fetch: async (url, options) => { last = { url, options }; return { status: String(url).includes('expired') ? 401 : 200, json: async () => ({ value: 1 }) }; } };
  const context = vm.createContext({ window, URL, Request, Headers, DOMException, localStorage: { getItem: () => null }, showLogin: () => { logins++; } });
  vm.runInContext(source.slice(0, source.indexOf('let sseSource')), context);
  return { context, window, last: () => last, logins: () => logins };
}
test('API scope header is never sent to a third-party API', async () => {
  const f = fixture();
  await f.window.fetch('https://third-party.example/api/data');
  assert.equal(f.last().options.headers, undefined);
  await f.window.fetch('/api/files/list');
  assert.equal(f.last().options.headers['X-Server-Id'], 'athergrid-main');
});
test('old response cannot populate UI after changing servers', async () => {
  const f = fixture();
  const response = await f.window.fetch('/api/files/list');
  vm.runInContext("activeServerId = 'second-server'", f.context);
  await assert.rejects(response.json(), error => error.name === 'AbortError');
});
test('session expiry returns the user to login', async () => {
  const f = fixture();
  await f.window.fetch('/api/files/expired');
  assert.equal(f.logins(), 1);
});

test('tab click updates mobile selection and clears installed extension filters', () => {
  const buttons = ['tab-servers', 'tab-dashboard', 'tab-plugins'].map(tab => ({
    dataset: { tab }, classList: { add() {}, remove() {} },
    addEventListener(type, callback) { this.click = callback; },
    setAttribute() {}, removeAttribute() {}
  }));
  const inputs = { 'plugin-search-input': { value: 'missing' }, 'mod-search-input': { value: 'missing' } };
  let selected, refreshed = false;
  const context = vm.createContext({
    localStorage: { setItem() {} },
    document: {
      body: { classList: { toggle() {} } },
      querySelectorAll: selector => selector === '.nav-btn' ? buttons : [],
      getElementById: id => inputs[id] || { classList: { add() {} } },
      querySelector: () => ({ scrollTo() {} })
    }, closeSidebar() {}, mobileViewport: () => true, syncMobileNavigation: tab => { selected = tab; },
    refreshActiveEcosystem: () => { refreshed = true; }
  });
  const begin = source.indexOf("document.querySelectorAll('.nav-btn').forEach((btn) => {");
  vm.runInContext(source.slice(begin, source.indexOf('// Navigation helper', begin)), context);
  buttons[1].click();
  assert.equal(selected, 'tab-dashboard');
  buttons[2].click();
  assert.equal(selected, 'tab-plugins');
  assert.equal(inputs['plugin-search-input'].value, '');
  assert.equal(inputs['mod-search-input'].value, '');
  assert.equal(refreshed, true);
});
