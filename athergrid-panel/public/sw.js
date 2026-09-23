// AtherPanel Service Worker
const CACHE_NAME = 'atherpanel-v14';
const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/style.css',
  '/design.css',
  '/app.js',
  '/workspace.js',
  '/workspace.css',
  '/refinement.js',
  '/refinement.css',
  '/manifest.json',
  '/icons/athergrid.svg',
  '/icons/athergrid-180.png',
  '/icons/athergrid-192.png',
  '/icons/athergrid-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS_TO_CACHE);
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// Network-first fetch handler for real-time dashboard data
self.addEventListener('fetch', (event) => {
  // Let the browser own long-lived event streams, including reconnection.
  if (new URL(event.request.url).pathname === '/api/console/stream') return;
  if (event.request.url.includes('/api/')) {
    event.respondWith(fetch(event.request));
    return;
  }
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});

// Push notification event
self.addEventListener('push', (event) => {
  let data = { title: 'AtherPanel Alert', body: 'Minecraft server update', icon: '/icons/athergrid-192.png', url: '/' };
  try {
    if (event.data) {
      data = event.data.json();
    }
  } catch (_) {}

  const options = {
    body: data.body,
    icon: data.icon || '/icons/athergrid-192.png',
    badge: '/icons/athergrid-192.png',
    vibrate: [100, 50, 100],
    data: { url: data.url || '/' },
  };

  event.waitUntil(
    self.registration.showNotification(data.title, options)
  );
});

// Notification click event
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const urlToOpen = event.notification.data ? event.notification.data.url : '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (let client of windowClients) {
        if (client.url === urlToOpen && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(urlToOpen);
      }
    })
  );
});
