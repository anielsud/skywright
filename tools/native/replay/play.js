/* A recording played by the render core as WebAssembly in this browser (README.md here; app/player.cpp is the native one, step for step the same). */
import make from '/vendor/gfx/skygfx.js';
const say = (s) => { document.getElementById('say').textContent = s; }, post = async (path, body) => { for (let k = 0; ; k++) try { return await fetch(path, { method: 'POST', body }); } catch (e) { if (k === 20) throw e; await sleep(3000); } }, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), raf = () => new Promise(requestAnimationFrame);
/* the file, unzipped as it comes, n bytes at a time */
function reader(stream) { const R = stream.pipeThrough(new DecompressionStream('gzip')).getReader(); let have = [], n = 0;
  return async (want) => { while (n < want) { const { done, value } = await R.read(); if (done) return null; have.push(value); n += value.length; } const out = new Uint8Array(want); let at = 0; while (at < want) { const b = have[0], k = Math.min(b.length, want - at); out.set(b.subarray(0, k), at); at += k; if (k === b.length) have.shift(); else have[0] = b.subarray(k); } n -= want; return out; }; }
async function one(name, w, h) {
  const old = document.querySelector('canvas'), canvas = document.createElement('canvas'); canvas.id = 'c'; canvas.width = w; canvas.height = h; old.replaceWith(canvas);
  const M = await make({ locateFile: (f) => '/vendor/gfx/' + f }), str = (p) => M.UTF8ToString(p), sel = M._malloc(8); M.stringToUTF8('#c', sel, 8);
  const t0 = performance.now(), rc = M._sg_web_create(sel, w, h, (location.hash === '#go-plain' ? 0 : 1) | 4), createMs = performance.now() - t0; if (rc) return { failed: str(M._sg_last_error()) };
  const st = M._malloc(1024), ev = M._malloc(1 << 16); let samples = M.sgGL?.currentContext?.GLctx.getParameter(0x80A9), errors = 0, error = '', U, F; const stats = () => { M._sg_stats(st); U = new Uint32Array(M.HEAPU8.buffer, st, 81); F = new Float32Array(M.HEAPU8.buffer, st, 81); }, drain = () => { while (M._sg_events(ev, 1 << 16)); stats(); if (U[5] > errors) { error ||= str(M._sg_last_error()); errors = U[5]; } };
  const next = reader((await fetch('/' + name)).body), entry = async () => { const h = await next(12); if (!h) return null; const [kind, bytes, count] = new Uint32Array(h.buffer); return { kind, bytes, count, b: bytes ? await next(bytes) : null }; };
  const put = (e) => { const p = M._malloc(e.bytes) >>> 0; M.HEAPU8.set(e.b, p); return p; }; let e, load = 0, loadFrames = 0, big = 0; const all = [];
  while ((e = await entry()) && e.kind !== 3) { const p = e.count ? put(e) : 0, t = performance.now(); if (p) M._sg_tape(p, e.bytes, e.count); if (e.kind === 2) { M._sg_frame(0, 0); loadFrames++; } load += performance.now() - t; if (p) M._free(p); drain(); if ((big += e.bytes) > 2e7) { big = 0; await sleep(0); } }
  while ((e = await entry())) all.push({ kind: e.kind, bytes: e.bytes, count: e.count, p: e.count ? put(e) : 0 });
  const t2 = performance.now(); for (let still = 0, forced = -1; still < 30 && performance.now() - t2 < 180000;) { await raf(); M._sg_frame(0, 0); stats(); still = U[56] || U[71] !== forced ? 0 : still + U[1]; forced = U[71]; drain(); } const settleMs = performance.now() - t2;
  const gap = [], core = [], gpu = []; let at = 0, last = 0, ticks = 0; const g0 = performance.now();
  while (at < all.length) {
    const vsync = await raf(), t = performance.now(); ticks++;
    if (M._sg_frame_ready()) for (let frame = false; at < all.length && !frame; at++) { const e = all[at]; if (e.count) M._sg_tape(e.p, e.bytes, e.count); frame = e.kind === 2; }
    M._sg_frame(0, 0); const ms = performance.now() - t; stats(); if (U[1]) { if (last) gap.push(vsync - last); last = vsync; core.push(ms); gpu.push(F[7]); } drain();
  }
  const secs = (performance.now() - g0) / 1000, out = { samples, createMs, loadMs: load, loadFrames, settleMs, secs, ticks, drawn: core.length, draws: U[3], triangles: U[4], errors, escaped: U[71], error, gap, core, gpu, agent: navigator.userAgent };
  out.picture = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.9)); M._sg_web_destroy(); return out;
}
export async function all() {
  try { document.documentElement.requestFullscreen?.().catch(() => 0); navigator.wakeLock?.request('screen').catch(() => 0); const T = (await (await fetch('/tests.txt')).text()).trim().split('\n').map((l) => l.split(' '));
    for (const go of [1, 2]) for (const [name, w, h] of T) { say(`${name}, ${go} of 2`); await sleep(go === 1 ? 3000 : 15000); const { picture, ...r } = await one(name, +w, +h), q = `?by=browser&name=${name}&go=${go}`; if (picture) await post('/picture' + q, picture); await post('/result' + q, JSON.stringify(r)); }
    say('DONE'); document.title = 'DONE'; } catch (e) { say('Failed: ' + e); await fetch('/failed', { method: 'POST', body: String(e?.stack || e) }); document.title = 'DONE'; }
}
