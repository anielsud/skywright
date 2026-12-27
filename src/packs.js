// The site's packs (assets/packs/, made by the deploy: tools/manifest.py) as a device keeps them: which of a manifest's files are in its caches and
// up to date, and a pack fetched whole, cut into its files and put there. Asked by the download at launch (predownload.js, on the page) and by the
// one after it (packWorker.js, a thread of its own); siteBytes() is how the page reads a file that is on the site in a pack only.
//   manifest  { v, total, files: [[path, bytes, hash, pack, place in it], ...], packs: [[path, bytes, hash, later, x, z], ...] }: later: 1 not wanted before
//             the hangar opens; x, z: the middle (m) of the piece of a place such a pack covers
//   zipped    man.zip { path: [pack, place, bytes there] }: gzipped in that pack, unzipped here, and kept and hashed as the file it is. Its entry in
//             files names a pack that is the file by itself, for code from before this (tools/manifest.py): passed over here
//   early     what the page asked for before any of this began (tools/manifest.py EARLY) is a pack that is the file by itself: the copy sw.js has by now is
//             kept if it is the manifest's (its hash), and only another one is fetched
//   caches    the ones sw.js reads (same names): the squares' files in a cache a kind (SQUARES + n, f, t, p, g or d), the rest of assets/real/ in REAL,
//             assets/hangar/ in HANGAR, all else in ASSETS. Chrome lists no cache of some 27,000 files ("Operation too large"), which the whole
//             city's squares and REAL together were; one that can't be listed is taken to hold what was written down
//   STATE     the hashes downloaded, kept in ASSETS: written as each pack is in, so a download cut short goes on from the next
//   requests  with ?sky-dl=1: sw.js passes them straight to the network
export const REAL = 'skywright-real-v1', HANGAR = 'skywright-hangar-v1', ASSETS = 'skywright-assets-v1'; // (sw.js's names)
export const SQUARES = 'skywright-squares-', STORES = [REAL, HANGAR, ASSETS, ...[...'nftpgd'].map((k) => SQUARES + k)]; const SQ = /^assets\/real\/\w+\/squares\/([nftpgd])\//;
export const storeOf = (path) => (SQ.test(path) ? SQUARES + SQ.exec(path)[1] : path.startsWith('assets/real/') ? REAL : path.startsWith('assets/hangar/') ? HANGAR : ASSETS);
const STATE = 'predownload-state.json', TRIES = 3, AGAIN = 60000; // (ms)
const TYPES = { json: 'application/json', js: 'text/javascript', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', ogg: 'audio/ogg', mp3: 'audio/mpeg', glb: 'model/gltf-binary', svg: 'image/svg+xml', txt: 'text/plain', gz: 'application/gzip' };
const typeOf = (p) => TYPES[p.slice(p.lastIndexOf('.') + 1).toLowerCase()] || 'application/octet-stream';

// b gunzipped, which must be size bytes long
async function unzip(b, size, path) {
  const out = new Uint8Array(size); let n = 0; try {
    const rd = new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    for (;;) { const { done, value } = await rd.read(); if (done) break; if (n + value.byteLength > size) throw new Error('longer than the manifest says'); out.set(value, n); n += value.byteLength; }
    if (n !== size) throw new Error(`${n} of ${size} bytes`);
  } catch (e) { throw new Error(`${path}: not unzipped: ${e?.message || e}`); }
  return out;
}

export class Packs {
  // root: the site's address, which the manifest's paths are from
  constructor(root, man) { const Z = man.zip; this.root = root; this.man = Z ? { ...man, files: man.files.map((f) => (Z[f[0]] ? [f[0], f[1], f[2], ...Z[f[0]]] : f)) } : man; this.state = {}; this.C = null; }
  // the bytes of file f, out of its pack's
  async cut(buf, [p, z, , , o, n]) { return n ? unzip(buf.subarray(o, o + n), z, p) : buf.subarray(o, o + z); }
  async open(all = true) {
    const C = (this.C = {}); for (const k of STORES) C[k] = await caches.open(k); try { const s = await C[ASSETS].match(this.root + STATE); if (s) this.state = await s.json(); } catch { this.state = {}; }
    const have = new Set(), dark = new Set(); if (all) for (const s of STORES) { const L = await this.list(C[s]); if (L) for (const k of L) { const p = this.rel(k.url); if (p) have.add(p); } else dark.add(s); }
    // what is still to come: pack -> its files that aren't here, or not as they are now
    this.todo = new Map(); if (all) for (const p in this.state) if (!have.has(p) && !dark.has(storeOf(p))) delete this.state[p]; for (const f of this.man.files) if (this.state[f[0]] !== f[2]) { const L = this.todo.get(f[3]); if (L) L.push(f); else this.todo.set(f[3], [f]); } return this;
  }
  list(c) { return c.keys().catch((e) => { console.warn(`[packs] a cache that can't be listed: ${e?.message || e}`); return null; }); }
  rel(url) { const u = new URL(url); u.search = ''; return u.href.startsWith(this.root) ? u.href.slice(this.root.length) : null; }
  // the packs with something to come: later or not
  due(later) { return [...this.todo.keys()].filter((k) => !!this.man.packs[k][3] === later).sort((a, b) => a - b); }
  // the copy there is of file f, if it is this one: its bytes, or null (from its cache, or sw.js puts it there now)
  async here([p, z, h]) {
    try { const r = await fetch(this.root + p); if (!r.ok) return null; const b = new Uint8Array(await r.arrayBuffer()); if (b.length !== z) return null;
      const d = new Uint8Array(await crypto.subtle.digest('SHA-1', b)); let s = ''; for (let i = 0; i < 6; i++) s += d[i].toString(16).padStart(2, '0'); return s === h && (await this.C[storeOf(p)].match(this.root + p)) ? b : null; } catch { return null; }
  }
  // pack k fetched and its files put away. files: which of them (none said: those still to come). got(n): bytes in (or, below 0, to be fetched again)
  // -> its bytes
  async take(k, got = () => {}, files = this.todo.get(k) || []) {
    const [path, size] = this.man.packs[k];
    if (files.length === 1 && files[0][0] === path) { const b = await this.here(files[0]); if (b) { got(size); this.state[path] = files[0][2]; this.todo.delete(k); return b; } }
    for (let t = 1; ; t++) {
      let n = 0; try {
        const r = await fetch(this.root + path + '?sky-dl=1', { cache: 'no-store' }); if (!r.ok) throw new Error(path + ' ' + r.status); const buf = new Uint8Array(size), rd = r.body.getReader();
        for (;;) { const { done, value } = await rd.read(); if (done) break; if (n + value.byteLength > size) throw new Error(path + ': longer than the manifest says'); buf.set(value, n); n += value.byteLength; got(value.byteLength); }
        if (n !== size) throw new Error(`${path}: ${n} of ${size} bytes`);
        const cuts = await Promise.all(files.map((f) => this.cut(buf, f))); // (all of them before any is kept)
        await Promise.all(files.map(([p, , h], i) => this.C[storeOf(p)].put(this.root + p, new Response(new Blob([cuts[i]]), { status: 200, headers: { 'Content-Type': typeOf(p) } })).then(() => { this.state[p] = h; }))); this.todo.delete(k); return buf;
      } catch (e) { got(-n); if (t === TRIES) throw e; await new Promise((res) => setTimeout(res, 1000 * t)); }
    }
  }
  // what is in, written down (one writing at a time; what comes meanwhile is in the next)
  save() { return (this.saving ??= this.C[ASSETS].put(this.root + STATE, new Response(JSON.stringify(this.state), { headers: { 'Content-Type': 'application/json' } })).catch(() => {}).finally(() => { this.saving = null; })); }
  // files the manifest no longer lists: deleted, and forgotten
  async tidy() { const want = new Set(this.man.files.map((f) => f[0])); for (const c of Object.values(this.C)) for (const k of (await this.list(c)) || []) { const p = this.rel(k.url); if (p && p !== STATE && /^(assets|tex)\//.test(p) && !want.has(p)) { await c.delete(k); delete this.state[p]; } } }
}

// ---- the thread's side (packWorker.js): the packs that were not wanted at launch (and any it couldn't get), one after another, nearest first; and any file asked for, at once
export class Later {
  constructor(post) { this.post = post; this.at = null; this.asked = []; this.busy = null; this.go = false; this.P = null; this.failed = new Set(); }
  async start(root) {
    const r = await fetch(root + 'assets/manifest.json?sky-dl=1', { cache: 'no-cache' }).catch(() => null); this.P = r?.ok ? await new Packs(root, await r.json()).open(false) : null; this.of = new Map(this.P?.man.files.map((f) => [f[0], f])); // (open(false): by what was written down, without reading through the caches; a file that is gone from them all the same is found so when it is asked for)
  }
  // m: { root, go } begin (go: the rest of the packs too); { at: [x, z] } where the player is; { id, path } a file wanted -> { id, b } or { id, gone, why }
  async on(m) {
    if (m.at) this.at = m.at; if (m.go) this.go = true; if (m.root) this.began ??= this.start(m.root); await this.began; if (m.id !== undefined) this.ask(m); if (m.id !== undefined || m.go) this.run();
  }
  async ask({ id, path }) {
    const f = this.of.get(path); if (!f) { this.post({ id, gone: true, why: 'not on the site' }); return; } const k = f[3];
    if (!this.P.todo.has(k)) { const c = await this.P.C[storeOf(path)].match(this.P.root + path).catch(() => null); if (c) { const b = await c.arrayBuffer(); this.post({ id, b }, [b]); return; } this.P.todo.set(k, this.P.man.files.filter((q) => q[3] === k)); } // (its pack was in, and it is gone from the cache: the pack again)
    this.asked.push({ id, f }); this.run();
  }
  next() {
    if (this.asked.length) return this.asked[0].f[3]; if (!this.go || !this.P) return -1; const [x, z] = this.at || [0, 0], far = (k) => { const p = this.P.man.packs[k]; return Math.hypot((p[4] || 0) - x, (p[5] || 0) - z); }; let best = -1; for (const k of this.P.todo.keys()) if (!this.failed.has(k) && (best < 0 || far(k) < far(best))) best = k; return best;
  }
  async run() {
    if (this.busy !== null) return; for (;;) {
      const k = this.next(); if (k < 0) break; this.busy = k; let b = null, why = ''; try { b = await this.P.take(k); this.P.save(); } catch (e) { why = String(e?.message || e); this.failed.add(k); }
      const mine = this.asked.filter((q) => q.f[3] === k); this.asked = this.asked.filter((q) => q.f[3] !== k); for (const { id, f } of mine) { if (!b) { this.post({ id, why }); continue; } try { const c = (await this.P.cut(b, f)).slice().buffer; this.post({ id, b: c }, [c]); } catch (e) { this.post({ id, why: e.message }); } }
      this.post({ in: k, bytes: b?.length || 0, left: this.P.todo.size }); }
    this.busy = null; if (this.go && this.P && !this.P.todo.size) { this.go = false; await this.P.saving; await this.P.save(); this.post({ done: true }); }
    else if (this.go && this.failed.size) setTimeout(() => { this.failed.clear(); this.run(); }, AGAIN); // (no network for a while: again later)
  }
}

// ---- the page's side
let W = null, ids = 0; const waits = new Map(), BG = { on: false, left: 0, bytes: 0 }; export { BG as LATER };
const local = () => typeof location === 'undefined' || typeof Worker === 'undefined' || typeof caches === 'undefined' || location.protocol === 'file:' || /^(localhost|127\.)/.test(location.hostname); // (a local server, the tests: no manifest and no packs there, each file by itself)
const base = () => new URL('./', document.baseURI).href;
function thread() {
  if (W) return W; W = new Worker(new URL('./packWorker.js', import.meta.url), { type: 'module' }); const all = (why) => { for (const w of waits.values()) w.no(Object.assign(new Error(why))); waits.clear(); };
  W.onmessage = ({ data: d }) => { if (d.in !== undefined) { BG.left = d.left; BG.bytes += d.bytes; } if (d.done) { BG.on = false; BG.ended?.(); } if (d.id === undefined) return; const w = waits.get(d.id); waits.delete(d.id); if (d.b) w?.yes(d.b); else w?.no(Object.assign(new Error(d.why), { gone: !!d.gone })); };
  W.onerror = (e) => { console.error(`[packs] the download's thread failed: ${e.message || 'not loaded'}`); BG.on = false; W = null; all('the download failed'); }; W.postMessage({ root: base() }); return W;
}
// the packs not wanted at launch, from now on; ended: called once every one is in
export function fetchLater(left, ended) { if (local() || !left) return; BG.on = true; BG.left = left; BG.ended = ended; thread().postMessage({ go: true }); }
// where the player is: what is nearest there comes first
export function nearFirst(x, z) { if (BG.on) W?.postMessage({ at: [x, z] }); }
const asked = (path) => new Promise((yes, no) => { const id = ++ids; waits.set(id, { yes, no }); thread().postMessage({ id, path }); });
// a file's bytes, wherever it is: in the caches, on the way in a pack (which then comes next), or by itself on a local server. url: from the page's
// folder, a query allowed. An error's gone: there is no such file
export async function siteBytes(url) {
  const path = url.split('?')[0]; if (BG.on) return asked(path);
  let r, bad; try { r = await fetch(url); } catch (e) { bad = e; } if (r?.ok) return r.arrayBuffer(); if (!local()) return asked(path); // (not by itself on the site, and not in the caches: its pack again)
  if (bad) throw bad; throw Object.assign(new Error(`${r.status}`), { gone: r.status === 404 || r.status === 410 });
}
