const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('Push alerts reach active subscription owners and expired endpoints are removed', async () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const start = source.indexOf('async function sendPushNotification(');
  const end = source.indexOf('\n// -------------------------------------------------------------', start);
  assert.ok(start > 0 && end > start);
  const sent = [], removed = [], notices = [];
  const context = {
    __dirname, path,
    require: () => ({ notificationStore: () => ({ add: (...args) => notices.push(args) }) }),
    fs: { readFileSync: () => JSON.stringify([{ id: 'active', active: true }, { id: 'disabled', active: false }]) },
    getSubscriptions: () => [
      { userId: 'active', endpoint: 'https://push.example/ok', keys: {} },
      { userId: 'active', endpoint: 'https://push.example/expired', keys: {} },
      { userId: 'disabled', endpoint: 'https://push.example/disabled', keys: {} },
      { endpoint: 'https://push.example/legacy', keys: {} },
    ],
    removeSubscription: endpoint => removed.push(endpoint),
    webpush: { sendNotification: async (subscription, payload, options) => {
      sent.push({ subscription, payload: JSON.parse(payload), options });
      if (subscription.endpoint.endsWith('/expired')) throw { statusCode: 410 };
    } },
  };
  vm.createContext(context);
  vm.runInContext(source.slice(start, end), context);
  await context.sendPushNotification('Server status', 'Survival stopped.', undefined, '/#dashboard');
  assert.equal(sent.length, 2);
  assert.ok(sent.every(item => !('userId' in item.subscription)));
  assert.equal(sent[0].payload.url, '/#dashboard');
  assert.equal(sent[0].options.TTL, 3600);
  assert.equal(notices.length, 1);
  assert.deepEqual(Array.from(notices[0][3]), ['active']);
  assert.deepEqual(notices[0].slice(0, 3), ['Server status', 'Survival stopped.', '/#dashboard']);
  assert.deepEqual(removed, ['https://push.example/expired']);
});
