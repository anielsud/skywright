// Offline cache: network-first for the page, stale-while-revalidate for scripts and assets.
const CACHE = 'skywright-v3';
// real-world location data (assets/real/, ~15 MB a place): not precached, cached on first use in its own cache,
// which survives releases so a new version doesn't download the mountains again
const REAL = 'skywright-real-v1';
// hangar textures and props (assets/hangar/, 3-8 MB by quality): also cached on first use, in a cache that survives releases
const HANGAR = 'skywright-hangar-v1';
// geodata streamed past a real place's baked squares (src/geostream.js: elevation and satellite tiles from other hosts):
// fetched and cached by the game itself in this cache, which also survives releases. Not intercepted here.
const GEO = 'skywright-geo-v1';
// everything else under assets/ and tex/ (textures, sounds, models, boot data): downloaded at launch by the game
// (src/predownload.js, from assets/manifest.json) into these three caches, which it keeps current (each file's hash):
// served from them without asking the network again. A request with ?sky-dl=1 is the game's download: straight to the
// network (a changed file must not come from the cache), stored by the game itself.
const ASSETS = 'skywright-assets-v1';
// the new roads' squares (some 19,000 files): a cache for each of their six kinds, as src/packs.js keeps them (one of them all can't be listed)
const SQUARES = 'skywright-squares-', SQ = /\/assets\/real\/\w+\/squares\/([nftpgd])\//;
const MANAGED = /\/(assets|tex)\//;
const GEO_HOSTS = /^https:\/\/(s3\.amazonaws\.com\/elevation-tiles-prod|tiles\.maps\.eox\.at)\//;
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'icon.svg',
  'vendor/three.module.min.js', 'vendor/peerjs.min.js', 'vendor/addons/BufferGeometryUtils.js', 'vendor/addons/OrbitControls.js', 'vendor/addons/meshopt_simplifier.module.js',
];
// (textures, sounds and the rest of assets/: the game's download at launch, src/predownload.js, not this list)
// precache: the page's own files, for offline (bypassing the HTTP cache so a new deploy precaches fresh files)
const precache = () => caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))));
// An update precaches before it takes over (one consistent version: the page reloads into it, page/updates.js autoCheckUpdate).
// The very first install takes over at once and precaches after: the page reloads into it straight away, cross-origin
// isolated (index.html), not after the whole game has downloaded a second time.
self.addEventListener('install', (e) => { e.waitUntil((self.registration.active ? precache() : Promise.resolve()).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== REAL && k !== HANGAR && k !== GEO && k !== ASSETS && !k.startsWith(SQUARES)).map((k) => caches.delete(k)))).then(() => self.clients.claim()).then(() => caches.open(CACHE)).then((c) => c.match('index.html')).then((had) => (had ? null : precache().catch(() => {})))); }); // (not precached at install: now, in control already)
// Cross-origin isolation (#404: SharedArrayBuffer, the worker pool's shared ground). GitHub Pages can't send headers, so
// every response served here gets COOP/COEP (the page, and the workers' scripts: a worker is isolated by its own
// script's headers). Everything the game fetches from other hosts is CORS (geostream.js, analytics.js), which
// require-corp allows. A page this didn't serve (the first visit, a hard reload) reloads once through it: index.html.
const iso = (resp) => {
  if (!resp || resp.type === 'opaque' || resp.type === 'opaqueredirect' || !resp.status) return resp;
  const h = new Headers(resp.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp');
  return new Response([101, 204, 205, 304].includes(resp.status) ? null : resp.body, { status: resp.status, statusText: resp.statusText, headers: h });
};
// a refusal: GitHub Pages' rate limit (429) or a server error
const refused = (r) => !!r && (r.status === 429 || r.status >= 500);
// What this worker did with the page's requests (#469: a flight start's load_ms, by where its files came from): counts
// since the page last asked with reset (main.js: a start's load), by group (the page's diag.js groups, coarser):
//   cache (answered from a cache), net (from the network: fetched, ok), refused (a 429/5xx from the network), s429
//   (of those, 429s), retry (a fetch tried again: fetchRetry), wait_ms (time spent waiting to retry), stale (a refusal
//   answered with the stored copy), fail (a network error), net_ms (the network fetches' time, summed), match_ms (the
//   assets' cache lookups' time, summed: #409's slow lookup).
// Asked by a message { sky: 'stats', reset } with a port: the counts back on it ({ up_s: how long this worker has run:
// a worker the browser stopped and started again has lost its counts }).
const T_UP = Date.now(); let ST = {};
const grp = (u) => (u.includes('/assets/real/') ? (u.includes('/layout/') ? 'layout' : 'real') : MANAGED.test(u) ? 'assets' : 'code');
const st = (u, k, v = 1) => { const G = (ST[grp(u)] ||= {}); G[k] = (G[k] || 0) + v; };
self.addEventListener('message', (e) => { const d = e.data; if (d?.sky !== 'stats') return; e.ports[0]?.postMessage({ up_s: Math.round((Date.now() - T_UP) / 1000), by: ST }); if (d.reset) ST = {}; });
// a fetch from the network, counted (st)
async function netFetch(req, init) {
  const t0 = Date.now(), u = req.url || String(req);
  try { const r = await fetch(req, init); st(u, refused(r) ? 'refused' : 'net'); if (r.status === 429) st(u, 's429'); st(u, 'net_ms', Date.now() - t0); return r; } catch (err) { st(u, 'fail'); throw err; }
}
// a fetch tried again on a refusal (twice: after Retry-After, at most 5 s, else 1 s then 2 s), for a file with no stored copy
async function fetchRetry(req, init) {
  let r;
  for (let t = 0; t < 3; t++) {
    r = await netFetch(req, init); if (!refused(r) || t === 2) return r;
    const ra = +r.headers.get('Retry-After'), w = Math.min(5000, ra > 0 ? ra * 1000 : 1000 * (t + 1)); st(req.url, 'retry'); st(req.url, 'wait_ms', w); await new Promise((res) => setTimeout(res, w));
  }
  return r;
}
self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET') return;
  if (req.url.includes('/assets/music/') || GEO_HOSTS.test(req.url)) return; // streamed media uses range requests: leave them to the network + HTTP cache
  const isDoc = req.mode === 'navigate', url = new URL(req.url), mine = url.origin === location.origin;
  if (mine && url.searchParams.has('sky-dl')) { e.respondWith(fetch(req).then(iso)); return; } // (the game's download: src/predownload.js)
  const managed = mine && MANAGED.test(url.pathname);
  const store = SQ.test(url.pathname) ? SQUARES + SQ.exec(url.pathname)[1] : req.url.includes('/assets/real/') ? REAL : req.url.includes('/assets/hangar/') ? HANGAR : managed ? ASSETS : CACHE;
  const put = (resp) => { if (resp.ok) { const copy = resp.clone(); caches.open(store).then((c) => c.put(req, copy)); } return resp; };
  // a refusal (429: GitHub Pages' rate limit; 5xx) is never what the game gets if a copy is stored: the copy instead.
  // With none stored, tried again a couple of times first (Retry-After, at most 5 s)
  const stored = async (cached) => cached || (isDoc ? await caches.match('index.html') : null) || null;
  const orStored = (cached) => async (r) => { if (!refused(r)) return r; const c = await stored(cached); if (c) st(req.url, 'stale'); return c || r; };
  // Code and styles (and the page) are network-first, so one load always gets one consistent version: with
  // stale-while-revalidate each file updated on its own, and a release could run new main.js with an old style.css.
  // The cache answers when offline, or if the network is slower than 3 s.
  const code = isDoc || /\.(js|css|html|webmanifest)(\?|$)/.test(new URL(req.url).pathname) && new URL(req.url).origin === location.origin;
  if (code) {
    e.respondWith(caches.match(req).then((cached) => {
      const net = (cached ? netFetch(req, { cache: 'no-cache' }) : fetchRetry(req, { cache: 'no-cache' })).then(put).then(orStored(cached));
      const fallback = async () => (await stored(cached)) || net;
      if (!cached && !isDoc) return net.catch(() => caches.match(req));
      return Promise.race([net, new Promise((res) => setTimeout(() => res(null), 3000))]).then((r) => r || fallback()).catch(fallback);
    }).then(iso));
    return;
  }
  // assets/ and tex/: the cached copy as it is (the download at launch keeps it current); fetched and kept if not there.
  // Looked up in its own cache by its exact address without the query, never with ignoreSearch: that makes Chrome read
  // every entry of the caches (~12k files after the download): 1.5-2 s a lookup on a Mac, one after another, so a New
  // York start's ~200 files took ~57 s at 4x CPU throttling, ~71 s on the tablet (#409). An exact lookup: ~0.3 ms.
  if (managed) {
    const key = url.origin + url.pathname;
    const t0 = Date.now(); e.respondWith(caches.open(store).then((c) => c.match(key)).then((cached) => { st(key, 'match_ms', Date.now() - t0); if (cached) st(key, 'cache'); return cached || fetchRetry(req).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(store).then((c) => c.put(key, copy)); } return r; }); }).then(iso));
    return;
  }
  // everything else: stale-while-revalidate
  e.respondWith(caches.match(req).then((cached) => {
    const net = (cached ? netFetch(req, { cache: 'no-cache' }) : fetchRetry(req, { cache: 'no-cache' })).then(put).then(orStored(cached)).catch(() => cached); // revalidate (cheap 304s), never trust a stale HTTP cache
    if (cached) st(req.url, 'cache'); return cached || net;
  }).then(iso));
});
