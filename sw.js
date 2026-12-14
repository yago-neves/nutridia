// Service worker: cache offline do app + clique na notificação abre a refeição
const CACHE = 'nutridia-v10';
const ARQUIVOS = ['./', 'index.html', 'app.js', 'taco.js', 'complementar.js', 'foods.js', 'importar.js', 'combinar.js', 'icon.svg', 'manifest.webmanifest'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// rede primeiro (pega atualizações), cache quando offline.
// cache:'no-cache' revalida com o servidor; sem isso o cache HTTP do navegador devolvia JS antigo.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const req = e.request.mode === 'navigate' ? e.request : new Request(e.request, { cache: 'no-cache' });
  e.respondWith(fetch(req).then(r => { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const mealId = e.notification.data?.mealId;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    const aberto = cs[0];
    if (aberto) { aberto.focus(); if (mealId) aberto.postMessage({ abrirRefeicao: mealId }); return; }
    return self.clients.openWindow(mealId ? `./?refeicao=${encodeURIComponent(mealId)}` : './');
  }));
});
