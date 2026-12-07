// Shader programs compiled ahead of a flight start, from the sources this device's last start at the place used (#501).
//
// Why: a device without KHR_parallel_shader_compile (the tablet's Adreno) compiles and links each program in the
// browser's GPU process, one after another, ~75-130 ms each (worst ~1.3 s), and a New York Low start makes ~140 of
// them: 10-20 s of its 34 s, paid after the World is built (renderer.compile, then the first frame and the settle
// waiting on the links). Chrome's own program cache doesn't save it there: every new session paid it again
// (flight_ready 1.303-1.363). The program sources are the same text start after start (and mostly the same after an
// update), so this keeps them (IndexedDB, per place and tier) and compiles them again early in the next session: one
// at a time while the hangar sits idle, then back to back while a start's data loads and the World is built (the GPU
// process works through them while the page's main thread builds the World). When three.js then asks for a program
// with the same sources it gets the one already linked: its compile and link cost nothing on the start's path.
//
// How: the WebGL context's program calls are wrapped. three.js makes a program as createShader / shaderSource /
// compileShader (x2), createProgram, attachShader (x2), bindAttribLocation (sometimes), linkProgram. A shader whose
// source is pooled isn't compiled when asked; at linkProgram, if the pair (and the attribute bindings) is pooled, the
// three.js program object stands for the pooled program from then on (every call that takes a program is passed the
// pooled one: useProgram, getUniformLocation, getProgramParameter...), else the deferred shaders are compiled and it
// links as before. A pooled program serves one three.js program at a time (two sharing one GL program would each
// think the uniform values they set are still there); it goes back to the pool when three.js deletes its program.
// No pass/fail on timing anywhere: flight_ready reports pool_* counts (startStats.js).
const DB = 'skywright-programs', STORE = 'v1', MAX_PLACES = 6;
const S = { n: 0, hangar: 0, ready: 0, hit: 0, miss: 0 }; // this start's counts (reset at a start)
let gl = null, R = null, mode = 'off', quiet = () => false, timer = 0, ext = null;
const pool = new Map(); // vs text -> Map(fs text -> entry); entry: { vs, fs, binds, prog, fence, state: 'queued'|'issued'|'done', owner }
const queue = []; // entries not yet issued, in the recorded order
const alias = new WeakMap(); // three.js's program object -> the pooled program standing for it
const live = new Map(); // three.js's program object (linked, pooled or not) -> { vs, fs, binds }: what a start records
const srcOf = new WeakMap(), attached = new WeakMap(), bindsOf = new WeakMap(), deferred = new WeakSet(), ours = new WeakSet();
let base = null; // the programs live before the first start (the hangar's): not recorded
const loaded = new Set(); // place keys read from IndexedDB this session
const entryFor = (vs, fs) => pool.get(vs)?.get(fs);

// once, at boot: renderer, and the hangar's "nothing happening" test for the idle compiles
export function install(renderer, isQuiet) {
  if (gl) return; R = renderer; gl = renderer.getContext(); quiet = isQuiet || quiet;
  if (typeof WebGL2RenderingContext === 'undefined' || !(gl instanceof WebGL2RenderingContext)) { gl = null; return; } // (fences: WebGL2)
  ext = gl.getExtension('KHR_parallel_shader_compile');
  const o = {}; for (const k of ['createShader', 'shaderSource', 'compileShader', 'attachShader', 'bindAttribLocation', 'linkProgram', 'deleteProgram', 'createProgram', 'deleteShader']) o[k] = gl[k].bind(gl);
  gl.__poolRaw = o;
  gl.createShader = (t) => { const sh = o.createShader(t); if (sh) typeOf.set(sh, t); return sh; };
  gl.shaderSource = (sh, s) => { srcOf.set(sh, s); return o.shaderSource(sh, s); };
  gl.compileShader = (sh) => { if (pool.has(srcOf.get(sh)) || poolFs.has(srcOf.get(sh))) { deferred.add(sh); return; } return o.compileShader(sh); };
  gl.attachShader = (p, sh) => { let a = attached.get(p); if (!a) attached.set(p, (a = [])); a.push(sh); return o.attachShader(p, sh); };
  gl.bindAttribLocation = (p, i, n) => { let b = bindsOf.get(p); if (!b) bindsOf.set(p, (b = [])); b.push(i + '=' + n); return o.bindAttribLocation(p, i, n); };
  gl.linkProgram = (p) => {
    const sh = attached.get(p) || [], vsh = sh.find((x) => typeOf.get(x) === gl.VERTEX_SHADER), fsh = sh.find((x) => typeOf.get(x) === gl.FRAGMENT_SHADER);
    const vs = srcOf.get(vsh), fs = srcOf.get(fsh), binds = (bindsOf.get(p) || []).join(';');
    if (vs == null || fs == null) { for (const x of sh) if (deferred.has(x)) { deferred.delete(x); o.compileShader(x); } return o.linkProgram(p); }
    live.set(p, { vs, fs, binds });
    const e = entryFor(vs, fs);
    if (e && e.binds === binds && !e.owner && e.state !== 'queued' && e.prog) { e.owner = p; alias.set(p, e.prog); S.hit++; return; }
    if (e && e.state === 'queued') { const i = queue.indexOf(e); if (i >= 0) queue.splice(i, 1); drop(e); } // (asked for before its turn: three.js compiles it now, not twice)
    S.miss++;
    for (const x of sh) if (deferred.has(x)) { deferred.delete(x); o.compileShader(x); }
    return o.linkProgram(p);
  };
  gl.deleteProgram = (p) => {
    live.delete(p);
    const q = alias.get(p); if (q) { alias.delete(p); for (const m of pool.values()) for (const e of m.values()) if (e.prog === q) e.owner = null; }
    return o.deleteProgram(p);
  };
  // every call that takes a program: the pooled program for a three.js program standing on one
  for (const k of ['useProgram', 'getProgramParameter', 'getProgramInfoLog', 'getUniformLocation', 'getAttribLocation', 'getActiveUniform', 'getActiveAttrib', 'getUniformBlockIndex', 'uniformBlockBinding', 'getActiveUniformBlockParameter', 'getActiveUniformBlockName', 'getActiveUniforms', 'getUniformIndices', 'getFragDataLocation', 'validateProgram', 'getUniform', 'getTransformFeedbackVarying', 'transformFeedbackVaryings', 'getAttachedShaders', 'detachShader']) {
    const f = gl[k]?.bind(gl); if (!f) continue;
    gl[k] = (p, ...a) => f(p && alias.get(p) || p, ...a);
  }
  gl.canvas.addEventListener?.('webglcontextlost', () => { mode = 'off'; pool.clear(); poolFs.clear(); queue.length = 0; }, false);
}
const poolFs = new Map(); // fs text -> count of pool entries using it (a fragment shader pooled with another vertex shader)
const typeOf = new WeakMap(); // (recorded at createShader: asking GL would wait on the GPU process)
function drop(e) {
  const m = pool.get(e.vs); m?.delete(e.fs); if (m && !m.size) pool.delete(e.vs);
  const c = (poolFs.get(e.fs) || 1) - 1; if (c > 0) poolFs.set(e.fs, c); else poolFs.delete(e.fs);
}
function add(vs, fs, binds) {
  if (entryFor(vs, fs)) return;
  for (const v of live.values()) if (v.vs === vs && v.fs === fs) return; // (three.js has it already)
  const e = { vs, fs, binds, prog: null, fence: null, state: 'queued', owner: null };
  let m = pool.get(vs); if (!m) pool.set(vs, (m = new Map())); m.set(fs, e); poolFs.set(fs, (poolFs.get(fs) || 0) + 1);
  queue.push(e);
}
// compile and link one pooled program (raw calls: these never alias), and a fence to know when the GPU process is done
function issue(e) {
  const o = gl.__poolRaw, p = o.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, e.vs], [gl.FRAGMENT_SHADER, e.fs]]) { const sh = o.createShader(t); o.shaderSource(sh, s); o.compileShader(sh); o.attachShader(p, sh); o.deleteShader(sh); }
  if (e.binds) for (const b of e.binds.split(';')) { const i = b.indexOf('='); o.bindAttribLocation(p, +b.slice(0, i), b.slice(i + 1)); }
  o.linkProgram(p); ours.add(p);
  e.prog = p; e.state = 'issued';
  try { e.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); } catch { e.fence = null; }
}
function finished(e) {
  if (e.state === 'done') return true;
  if (ext) { if (!gl.getProgramParameter(e.prog, ext.COMPLETION_STATUS_KHR)) return false; } // (non-blocking where the extension is)
  else if (e.fence) { if (gl.getSyncParameter(e.fence, gl.SYNC_STATUS) !== gl.SIGNALED) return false; }
  if (e.fence) { gl.deleteSync(e.fence); e.fence = null; }
  e.state = 'done'; return true;
}
const inFlight = [];
// one round: retire what the GPU process has finished, then issue up to the mode's limit
function pump() {
  timer = 0; if (!gl || mode === 'off') return;
  while (inFlight.length && finished(inFlight[0])) inFlight.shift();
  const max = mode === 'load' ? 2 : quiet() ? 1 : 0;
  while (queue.length && inFlight.length < max) { const e = queue.shift(); issue(e); inFlight.push(e); }
  if (queue.length || inFlight.length) timer = setTimeout(pump, mode === 'load' ? 0 : inFlight.length ? 16 : 500);
}
const kick = () => { if (!timer && gl && mode !== 'off' && (queue.length || inFlight.length)) timer = setTimeout(pump, 0); };

// The hangar: compile a place's recorded programs while nothing happens there (quiet()). Starts its read if needed.
export function idle(place) { if (!gl) return; mode = 'idle'; if (!loaded.has(place)) load(place).then(kick); kick(); } // (every hangar frame: cheap)
// A start pressed: back to back from now (the main thread is busy with the data and the World, the GPU process isn't)
export function starting(place) {
  if (!gl) return;
  if (!base) base = new Set(live.values());
  for (const k in S) S[k] = 0;
  for (const e of inFlight) finished(e); S.hangar = count((e) => e.state === 'done'); // (compiled while the hangar sat idle)
  mode = 'load'; if (!loaded.has(place)) load(place).then(kick); kick();
}
// Right before the World build blocks the page: everything left issued now, so the GPU process has it all to work on
// meanwhile (a start that never reaches here leaves the queue for the hangar)
export function flushAll() { if (!gl || mode === 'off') return; while (queue.length) { const e = queue.shift(); issue(e); inFlight.push(e); } kick(); }
// The start's own compile (renderer.compile) begins: what's left was not wanted by this scene; back to the hangar's pace later
export function stop() {
  if (!gl) return; for (const e of inFlight) finished(e);
  S.n = count(() => true); S.ready = count((e) => e.state === 'done');
  mode = 'off'; if (timer) { clearTimeout(timer); timer = 0; }
}
const count = (f) => { let n = 0; for (const m of pool.values()) for (const e of m.values()) if (f(e)) n++; return n; };
// flight_ready's pool_* fields (none on a WebGL1 context): n (programs pooled, all places, when the start's own compile
// began), hangar (of those, compiled before Start was pressed), done (compiled by the time the start's compile began:
// the rest it waits for), hit (three.js programs served from the pool during the start), miss (linked by three.js
// itself: new or changed sources)
export function take() { return gl ? { pool_n: S.n, pool_hangar: S.hangar, pool_done: S.ready, pool_hit: S.hit, pool_miss: S.miss } : {}; }

// ---- the record: per place and tier, the sources of the programs a start there used
const db = typeof indexedDB === 'undefined' ? null : new Promise((res) => {
  try { const rq = indexedDB.open(DB, 1); rq.onupgradeneeded = () => rq.result.createObjectStore(STORE); rq.onsuccess = () => res(rq.result); rq.onerror = rq.onblocked = () => res(null); } catch { res(null); }
});
const idb = (how, fn) => db?.then((d) => d && new Promise((res) => { try { const tx = d.transaction(STORE, how), st = tx.objectStore(STORE), rq = fn(st); tx.oncomplete = () => res(rq?.result); tx.onerror = tx.onabort = () => res(null); } catch { res(null); } })) ?? Promise.resolve(null);
const SEP = '\u0000'; // (never in GLSL source)
function load(place) {
  if (!place || loaded.has(place)) return Promise.resolve(); loaded.add(place);
  return idb('readonly', (st) => st.get(place)).then(async (blob) => {
    if (!blob || !gl) return;
    let text; try { text = await new Response(typeof DecompressionStream === 'function' && blob.type === 'gzip' ? blob.stream().pipeThrough(new DecompressionStream('gzip')) : blob).text(); } catch { return; }
    const parts = text.split(SEP), head = JSON.parse(parts[0]);
    for (const [v, f, b] of head.list) if (parts[v + 1] != null && parts[f + 1] != null) add(parts[v + 1], parts[f + 1], b);
  }).catch(() => {});
}
// What this place's start used (every program three.js has linked since the hangar, live now): kept for next time.
// note() at flight_ready and again as the flight ends (programs made in flight too); save() writes it (flight end, page hidden).
const notes = new Map(); // place -> Map(vs+fs pair key object -> { vs, fs, binds })
export function note(place) {
  if (!gl || !place) return; let m = notes.get(place); if (!m) notes.set(place, (m = new Map()));
  for (const v of live.values()) if (!base?.has(v)) m.set(v, v);
}
export function save() {
  if (!gl) return;
  for (const [place, m] of notes) {
    notes.delete(place);
    const texts = [], idx = new Map(), at = (s) => { let i = idx.get(s); if (i == null) { idx.set(s, (i = texts.length)); texts.push(s); } return i; }, list = [], seen = new Set();
    for (const v of m.values()) { const a = at(v.vs), b = at(v.fs), k = a + ',' + b + ',' + v.binds; if (!seen.has(k)) { seen.add(k); list.push([a, b, v.binds]); } }
    if (!list.length) continue;
    const raw = new Blob([JSON.stringify({ list }), ...texts.flatMap((t) => [SEP, t])]);
    const put = (blob) => idb('readwrite', (st) => { const r = st.put(blob, place); const ks = st.getAllKeys(); ks.onsuccess = () => { const all = ks.result.filter((k) => k !== place); if (all.length >= MAX_PLACES) st.delete(all[0]); }; return r; });
    if (typeof CompressionStream === 'function') new Response(raw.stream().pipeThrough(new CompressionStream('gzip'))).blob().then((b) => put(new Blob([b], { type: 'gzip' }))).catch(() => put(raw));
    else put(raw);
  }
}
export const STATS = S;
export const _test = { pool, queue, live, alias, add, pump, setMode: (m) => { mode = m; } }; // (tools/test/programpool.js)
