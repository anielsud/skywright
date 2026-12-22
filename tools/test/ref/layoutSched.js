// The layout streamer's rules as they were in JavaScript (src/layout/runtime.js before #642's kern/stream.h): what
// tools/test/streamk.js compares the compiled ones with. Fetching, meshing and drawing are the test's.
const FINE_D = 900, LOAD_D = 2500, DROP_D = 4000, AHEAD = 4, FADE_S = 2, FADE_N = 12, WIN = 22;
export class Sched {
  constructor(size, pieces) { this.size = size; this.index = new Set(pieces.map((c) => c.ix + ',' + c.iz)); this.chunks = new Map(); this.queue = new Map(); this.cam = { x: 0, z: 0 }; this.vel = { x: 0, z: 0, t: 0, px: 0, pz: 0 }; this.need = new Set(); this.fading = new Set(); this.drawn = new Set(); this.dirty = true; this.nearT = new Map(); }
  dAhead(x, z) { const a = this.cam, v = this.vel, ex = v.x * AHEAD, ez = v.z * AHEAD, l = ex * ex + ez * ez, t = l ? Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / l)) : 0; return Math.hypot(x - a.x - ex * t, z - a.z - ez * t); }
  prio(c, level) { const d = this.dAhead(c.cx, c.cz); return level === 'fine' ? (d < FINE_D || this.need.has(c.k) ? d : 2e5 + d) : 1e5 + d; }
  look(x, z, t0) {
    const v = this.vel; this.cam = { x, z }; const dt = (t0 - v.t) / 1000; if (!v.t || dt > 2) Object.assign(v, { t: t0, px: x, pz: z });
    else if (dt > 0.05) { const vx = (x - v.px) / dt, vz = (z - v.pz) / dt, k = Math.min(1, dt / 0.5); if (Math.hypot(vx, vz) > 3000) { v.x = v.z = 0; } else { v.x += (vx - v.x) * k; v.z += (vz - v.z) * k; } Object.assign(v, { t: t0, px: x, pz: z }); }
  }
  // (now: a chunk still on the track isn't dropped, which was fetched again at once: a fast jet's 4 s ahead reach past DROP_D)
  scan() {
    const x = this.cam.x, z = this.cam.z, ex = x + this.vel.x * AHEAD, ez = z + this.vel.z * AHEAD, L = this.lastScan, drop = [], load = [];
    if (L && Math.hypot(x - L[0], z - L[1]) < 100 && Math.hypot(ex - L[2], ez - L[3]) < 100) return [drop, load]; this.lastScan = [x, z, ex, ez]; const S = this.size;
    for (const c of this.chunks.values()) if (c.in && Math.hypot(c.cx - x, c.cz - z) > DROP_D && this.dAhead(c.cx, c.cz) > LOAD_D) drop.push(c.k);
    for (let i = Math.floor((Math.min(x, ex) - LOAD_D) / S); i <= Math.floor((Math.max(x, ex) + LOAD_D) / S); i++) for (let j = Math.floor((Math.min(z, ez) - LOAD_D) / S); j <= Math.floor((Math.max(z, ez) + LOAD_D) / S); j++) { const k = i + ',' + j; if (this.index.has(k) && !this.chunks.has(k) && this.dAhead((i + 0.5) * S, (j + 0.5) * S) <= LOAD_D) load.push(k); }
    return [drop, load];
  }
  hold(k) { const [ix, iz] = k.split(',').map(Number), S = this.size, c = { k, ix, iz, cx: (ix + 0.5) * S, cz: (iz + 0.5) * S, asked: new Set(), d: {}, shown: null }; this.chunks.set(k, c); return c; }
  drop(k) { for (const lv of ['fine', 'coarse']) this.queue.delete(k + ':' + lv); this.fading.delete(this.chunks.get(k)); this.chunks.delete(k); this.drawn.delete(k); }
  ask(c, level) { if (c.asked.has(level)) return; c.asked.add(level); this.queue.set(c.k + ':' + level, [c, level]); }
  next(sparing) { let best = null, bp = Infinity; for (const [q, [c, level]] of this.queue) { if (c.wait) continue; const p = this.prio(c, level); if (p < bp) { bp = p; best = q; } } if (best == null || (sparing && bp >= 2e5)) return null; const [c, level] = this.queue.get(best); this.queue.delete(best); return c.k + ':' + level; }
  have(c, level) { c.d[level] = 1; this.dirty = true; }
  due() {
    const { x, z } = this.cam, due = []; if (!this.dirty && this.dueAt && Math.abs(x - this.dueAt[0]) < 20 && Math.abs(z - this.dueAt[1]) < 20) return due; this.dueAt = [x, z]; this.dirty = false;
    for (const c of this.chunks.values()) { if (!Object.keys(c.d).length) continue; const d = Math.hypot(c.cx - x, c.cz - z), want = d < FINE_D ? 'fine' : 'coarse'; if (want === 'coarse' && c.shown) this.ask(c, 'coarse');
      const lv = c.d[want] ? want : !c.shown ? Object.keys(c.d)[0] : null;
      if (c.shown === 'fine' && c.gf > 0) { if (lv === 'coarse') { if (c.gfDir >= 0) { c.gfDir = -1; this.fading.add(c); } continue; } if (want === 'fine' && c.gfDir < 0) { c.gfDir = 1; this.fading.add(c); } }
      if (lv && lv !== c.shown) due.push([d, c.k, lv]); }
    return due.sort((a, b) => a[0] - b[0]).map((e) => e[1] + ':' + e[2]);
  }
  show(c, level) { c.shown = level; if (level === 'fine') { c.gf = 0; c.gfDir = 1; c.gfStep = 0; this.fading.add(c); } else { c.gf = 1; c.gfDir = 0; c.gfStep = FADE_N; this.fading.delete(c); } this.drawn.add(c.k); }
  fadeOn(now) {
    const dt = Math.min(0.1, Math.max(0, (now - (this.fadeT || now)) / 1000)); this.fadeT = now;
    for (const c of this.fading) { c.gf = Math.min(1, Math.max(0, c.gf + c.gfDir * dt / FADE_S)); c.gfStep = Math.round(c.gf * FADE_N); if ((c.gfDir > 0 && c.gf >= 1) || (c.gfDir < 0 && c.gf <= 0)) { this.fading.delete(c); if (c.gfDir < 0) this.dirty = true; c.gfDir = 0; } }
  }
  covered(x0, z0, x1, z1) { const S = this.size, i1 = Math.max(Math.floor(x0 / S), Math.floor((x1 - 1e-3) / S)), j1 = Math.max(Math.floor(z0 / S), Math.floor((z1 - 1e-3) / S)); for (let j = Math.floor(z0 / S); j <= j1; j++) for (let i = Math.floor(x0 / S); i <= i1; i++) if (!this.drawn.has(i + ',' + j)) return false; return true; }
  window() { const S = this.size, ox = Math.floor(this.cam.x / S) - (WIN >> 1), oz = Math.floor(this.cam.z / S) - (WIN >> 1), out = new Uint32Array(16); for (const k of this.drawn) { const [ix, iz] = k.split(',').map(Number), i = ix - ox, j = iz - oz; if (i >= 0 && j >= 0 && i < WIN && j < WIN) { const b = j * WIN + i; out[b >>> 5] |= 1 << (b & 31); } } return [ox, oz, ...out].join(); }
  late(t0) { const { x, z } = this.cam, S = this.size; let waiting = 0, late = 0; for (const [c, level] of this.queue.values()) if (level === 'fine' && Math.hypot(c.cx - x, c.cz - z) < FINE_D) waiting++;
    const seen = new Set(), r = 2; for (let i = Math.floor(x / S) - r; i <= Math.floor(x / S) + r; i++) for (let j = Math.floor(z / S) - r; j <= Math.floor(z / S) + r; j++) { const k = i + ',' + j; if (!this.index.has(k) || Math.hypot((i + 0.5) * S - x, (j + 0.5) * S - z) >= FINE_D) continue; seen.add(k); if (!this.nearT.has(k)) this.nearT.set(k, t0); if (this.chunks.get(k)?.shown !== 'fine' && t0 - this.nearT.get(k) > 2000) late++; }
    for (const k of this.nearT.keys()) if (!seen.has(k)) this.nearT.delete(k); return { waiting, late }; }
}
