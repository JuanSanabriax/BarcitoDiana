const CACHE_NAME = 'barcito-diana-shell-v1';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png',
];

const BYPASS_HOSTS = [
  'googleapis.com',
  'gstatic.com',
  'firebaseio.com',
  'firebaseapp.com',
  'google.com',
  'googleusercontent.com',
  'cloudfunctions.net',
  'firebasestorage.googleapis.com',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => undefined))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Never intercept external origins, Firebase Auth handlers, APIs, Vite dev modules, or browser extensions
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.startsWith('/__/auth') ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/@vite') ||
    url.pathname.startsWith('/@react-refresh') ||
    url.pathname.startsWith('/@fs/') ||
    url.pathname.startsWith('/@id/') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/')
  ) {
    return;
  }
  if (BYPASS_HOSTS.some((h) => url.hostname.endsWith(h))) return;

  // Navigation requests: network-first with cached app shell fallback
  if (req.mode === 'navigate' || req.headers.get('accept')?.includes('text/html')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy)).catch(() => undefined);
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match('/index.html');
          if (cached) return cached;
          return new Response(
            '<!doctype html><html lang="es"><meta charset="utf-8"/><title>Sin conexión — Barcito de Diana</title><body style="font-family:system-ui,sans-serif;background:#FAFAFA;color:#18181B;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px"><main style="max-width:420px;background:#fff;border:1px solid #E7E5E4;border-radius:10px;padding:24px"><h1>Modo sin conexión</h1><p style="color:#52525B;font-size:14px">El servidor no respondió. Vuelve a intentar cuando tengas red.</p><button onclick="location.reload()" style="background:#9A3412;color:#fff;border:0;border-radius:8px;padding:10px 16px;font-weight:600;cursor:pointer">Reintentar</button></main></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        })
    );
    return;
  }

  // Static local assets: stale-while-revalidate
  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => undefined);
          }
          return res;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
