// Everything the game reads from assets/ and tex/, downloaded at launch before the hangar opens (#475 follow-up): the
// owner's call, "pre-download all chunks and assets on app launch, and show an accurate progress bar". A flight then never
// fetches mid-air, and the tablet spends no time on it then.
//  - What: assets/manifest.json (tools/manifest.py, made by the deploy): every file with its size and a hash of its bytes.
//    Not on a local server (localhost, 127.*: the tests; no service worker there either) nor without a manifest: nothing
//    downloaded up front, the game fetches as it goes, as before.
//  - What's needed: a file not in its cache, or whose hash isn't the one downloaded last (a release changed it). The
//    hashes downloaded are kept in the assets cache (STATE), written as it goes, so a download cut short resumes.
//  - Where: the caches sw.js reads (same names): assets/real/ in REAL, assets/hangar/ in HANGAR, the rest in ASSETS, all
//    kept across releases. sw.js serves these from the cache without asking the network again (they're kept current here).
//    Fetched with ?sky-dl=1: sw.js passes that straight to the network (a changed file must not come from the cache).
//  - Progress: the bytes of the bodies as they arrive, over the needed files' sizes (exact: each file's own size is
//    counted when it's in, whatever its body measured).
//  - Afterwards: files the manifest no longer lists are deleted from those caches (old chunk files: they'd pile up).
//  - A launch whose manifest is the last one downloaded in full (DONE, its text's hash) looks at nothing else.
// predownload(onProgress(done, total, filesDone, filesTotal)) -> { files, bytes, total, ms, failed, none }
export const REAL = 'skywright-real-v1', HANGAR = 'skywright-hangar-v1', ASSETS = 'skywright-assets-v1'; // (sw.js's names)
export const storeOf = (path) => (path.startsWith('assets/real/') ? REAL : path.startsWith('assets/hangar/') ? HANGAR : ASSETS);
const STATE = 'predownload-state.json', PAR = 12, TRIES = 3;
const DONE = 'skywright.downloaded'; // (localStorage: the key of the last manifest downloaded in full)
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const textKey = (t) => { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193); return (h >>> 0).toString(16) + ':' + t.length; };
const base = () => new URL('./', document.baseURI).href; // (the site's root: paths in the manifest are relative to it)

export async function predownload(onProgress = () => {}) {
  const t0 = performance.now(), out = { files: 0, bytes: 0, total: 0, ms: 0, failed: 0, none: false };
  if (typeof caches === 'undefined' || location.protocol === 'file:' || /^(localhost|127\.)/.test(location.hostname)) { out.none = true; return out; } // (a local server, the tests: no manifest there, as no service worker: main.js)
  let man, key; try { const r = await fetch('assets/manifest.json?sky-dl=1', { cache: 'no-store' }); if (!r.ok) throw new Error(r.status); const text = await r.text(); key = textKey(text); man = JSON.parse(text); } catch { out.none = true; return out; }
  if (lsGet(DONE) === key) { out.ms = Math.round(performance.now() - t0); return out; } // (this very manifest all downloaded already: nothing to look at, ~2.4 s of cache reads saved a launch)
  navigator.storage?.persist?.().catch(() => {}); // (a few hundred MB: not to be evicted when the device is short of space)
  const root = base(), C = { [REAL]: await caches.open(REAL), [HANGAR]: await caches.open(HANGAR), [ASSETS]: await caches.open(ASSETS) };
  const rel = (url) => { const u = new URL(url); u.search = ''; return u.href.startsWith(root) ? u.href.slice(root.length) : null; };
  let state = {}; try { const s = await C[ASSETS].match(root + STATE); if (s) state = await s.json(); } catch { state = {}; }
  const have = new Set(); for (const c of Object.values(C)) for (const k of await c.keys()) { const p = rel(k.url); if (p) have.add(p); }
  const want = new Set(man.files.map((f) => f[0])), todo = man.files.filter(([p, , h]) => !(have.has(p) && state[p] === h));
  const total = todo.reduce((n, f) => n + f[1], 0); out.total = total;
  let done = 0, nDone = 0, dirty = 0, saving = null;
  const save = () => (saving ??= C[ASSETS].put(root + STATE, new Response(JSON.stringify(state), { headers: { 'Content-Type': 'application/json' } })).catch(() => {}).finally(() => { saving = null; }));
  onProgress(0, total, 0, todo.length);
  const one = async ([p, size, h]) => {
    for (let t = 1; t <= TRIES; t++) {
      let got = 0;
      try {
        const r = await fetch(root + p + '?sky-dl=1', { cache: 'no-store' }); if (!r.ok) throw new Error(p + ' ' + r.status);
        const rd = r.body.getReader(), parts = [];
        for (;;) { const { done: end, value } = await rd.read(); if (end) break; parts.push(value); got += value.byteLength; done += value.byteLength; onProgress(done, total, nDone, todo.length); }
        await C[storeOf(p)].put(root + p, new Response(new Blob(parts), { status: 200, headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' } }));
        done += size - got; nDone++; out.files++; state[p] = h; onProgress(done, total, nDone, todo.length); // (its own size counted, whatever the body measured)
        if (++dirty % 200 === 0) save(); // (so a download cut short resumes from here)
        return;
      } catch (e) {
        done -= got; // (its partial bytes off again: counted on the next try)
        if (t === TRIES) { out.failed++; console.warn('[predownload]', p, e?.message || e); return; }
        await new Promise((res) => setTimeout(res, 500 * t));
      }
    }
  };
  let q = 0; await Promise.all(Array.from({ length: Math.min(PAR, todo.length) }, async () => { while (q < todo.length) await one(todo[q++]); }));
  out.bytes = done;
  // (files the manifest no longer lists: deleted, and forgotten)
  for (const c of Object.values(C)) for (const k of await c.keys()) { const p = rel(k.url); if (p && p !== STATE && /^(assets|tex)\//.test(p) && !want.has(p)) { await c.delete(k); delete state[p]; } }
  await saving; await save();
  if (!out.failed) lsSet(DONE, key); // (all in: the next launch with this manifest only fetches it)
  out.ms = Math.round(performance.now() - t0);
  return out;
}
