// Service worker de Facturación: deja instalar la app y abrirla sin cobertura.
// La página y sus archivos: primero la copia guardada (abre al instante) y por detrás se pregunta al servidor;
// si algo cambió se guarda y se avisa a la app («Actualización lista · toca para recargar»).
// Las tipografías y las librerías de PDF (cdnjs) y Excel (sheetjs): de la copia guardada, que se refresca por detrás.
// Supabase y WhatsApp no se tocan: van siempre a la red.
// Al actualizarse solo borra sus cachés (facturas-*): en la misma web hay otras apps con las suyas.
const CACHE = 'facturas-v13';
const APP = ['./', './index.html', './pin.js', './cruce-partes.js', './cruce-partes-panel.js', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
const LIBS = /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdnjs\.cloudflare\.com|cdn\.sheetjs\.com)\//;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(APP)).catch(() => null).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('facturas-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    const nav = req.mode === 'navigate';
    e.respondWith(caches.open(CACHE).then(async c => {
      const guardada = await c.match(req, { ignoreSearch: nav });
      const red = (nav ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(req, { cache: 'no-cache' })).then(async r => {
        if (r.ok) {
          await c.put(req, r.clone());
          if (guardada && distinta(guardada, r)) await avisarVersion();
        }
        return r;
      });
      if (guardada) { e.waitUntil(red.catch(() => {})); return guardada; }
      return red.catch(() => caches.match(req).then(r => r || caches.match('./index.html')));
    }));
    return;
  }
  if (LIBS.test(req.url)) {
    e.respondWith(caches.open(CACHE).then(async c => {
      const guardada = await c.match(req);
      const red = fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; }).catch(() => guardada);
      return guardada || red;
    }));
  }
});

// ¿El archivo del servidor es otro que el guardado? (GitHub Pages manda ETag y Last-Modified)
function distinta(vieja, nueva) {
  const a = vieja.headers.get('etag'), b = nueva.headers.get('etag');
  if (a && b) return a !== b;
  const c = vieja.headers.get('last-modified'), d = nueva.headers.get('last-modified');
  return !!(c && d && c !== d);
}

async function avisarVersion() {
  for (const cl of await self.clients.matchAll({ type: 'window' })) cl.postMessage({ tipo: 'actualizacion' });
}