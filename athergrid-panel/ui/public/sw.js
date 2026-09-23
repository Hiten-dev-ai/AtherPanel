// React migration: retire the old cached HTML/CSS, keep server push delivery.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil((async () => {
  await Promise.all((await caches.keys()).filter(name => name.startsWith('atherpanel-')).map(name => caches.delete(name)));
  await self.clients.claim();
})()));
// No API or HTML caching: each launch uses the current release and session.
self.addEventListener('push', event => {
  let data = { title: 'AtherPanel', body: 'Your Minecraft server has an update.' };
  try { if (event.data) data = { ...data, ...event.data.json() }; } catch {}
  const url = new URL(data.url || '/', self.location.origin);
  event.waitUntil(self.registration.showNotification(data.title, { body: data.body, icon: '/icons/athergrid-192.png', badge: '/icons/athergrid-192.png', tag: data.tag, data: { url: url.origin === self.location.origin ? url.href : '/' } }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => { const url = new URL(event.notification.data?.url || '/', self.location.origin); if (url.origin !== self.location.origin) return; const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }); const panel = clients.find(c => new URL(c.url).origin === self.location.origin); if (panel) { await panel.navigate(url.href); await panel.focus(); } else await self.clients.openWindow(url.href); })());
});
