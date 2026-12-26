/* Service worker do Cursário: abre o app sem internet depois da primeira visita.
   Arquivos com ?v= (versionados) e o SDK do Firebase usam cache primeiro; o resto usa rede primeiro.
   Não intercepta chamadas ao Firestore/Auth (API) nem guarda dados de conta. */
var V = 'estudos-20261226j';
self.addEventListener('install', function (e) { self.skipWaiting(); e.waitUntil(caches.open(V).then(function (c) { return c.addAll(['./', 'privacidade.html', 'icon-192.png']).catch(function () { }); })); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf('estudos-') === 0 && k !== V; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
function put(req, res) { if (res && res.ok) { var cp = res.clone(); caches.open(V).then(function (c) { c.put(req, cp); }); } return res; }
self.addEventListener('fetch', function (e) {
  var r = e.request, u = new URL(r.url);
  if (r.method !== 'GET') return;
  var sdk = u.hostname === 'www.gstatic.com' && u.pathname.indexOf('/firebasejs/') === 0;
  var own = u.origin === self.location.origin;
  if (!sdk && !own) return;
  if (sdk || (own && u.search.indexOf('v=') >= 0)) {
    e.respondWith(caches.match(r).then(function (hit) { return hit || fetch(r).then(function (res) { return put(r, res); }); }));
    return;
  }
  e.respondWith(fetch(r).then(function (res) { return put(r, res); }).catch(function () { return caches.match(r).then(function (hit) { return hit || (r.mode === 'navigate' ? caches.match('./') : Response.error()); }); }));
});
