// The page's side of the baked layout's chunks as it was in JavaScript (src/layout/runtime.js before kern/chunks.h): what is drawn at which level, the 4 x 4 squares of
// coarse chunks, the skirts, the water, when each is joined. Word for word (but for the order a square's chunks are laid in: their numbers', not that they came in), over the Layout of today (its fetching, its jobs, its stream). Beside what C++ does now: tools/test/chunksk.js.
//   Layout      its answers are arrays (block.js partsOf: { m, d }), given to arrive as { id, uid, level, m, B: those arrays }; its sink a Drawing's
//   Drawing     what kern/land.h does with what the sink was told, as a list: which meshes are shown (drawn: [{ kind, name, of }]), the first drawings that are in
import { Layout as Now } from '../../../../src/layout/runtime.js';
import { physIndex } from '../../../../src/layout/mesh.js';
import { COARSE, FINE, LEVEL } from '../../../../src/streamK.js';
import { STEP } from '../../../../src/stepClock.js';
import { shareable, isShared, canShare } from '../../../../src/ground.js';
import { grant, sub, spent } from '../../../../src/frameBudget.js';

const FINE_D = 900, BUDGET = 6, REMERGE = 400, MERGE_WAIT = 1000, BLOCK = 4, SIDES = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const sharePhys = (m, P) => { const sh = (a) => { if (isShared(a)) return a; const b = shareable(a.constructor, a.length); b.set(a); return b; }; if (!canShare()) return; m.pos = sh(m.pos); m.idx = sh(m.idx); m.phys = sh(m.phys); if (m.tk) m.tk = sh(m.tk); P.start = sh(P.start); P.list = sh(P.list); };
const akey = (i, j) => (i + 32768) * 65536 + (j + 32768);

export class Layout extends Now {
  constructor(...a) { super(...a); this.nDrawn = 0; this.skirts = new Map(); this.blocks = new Map(); this.blocksDirty = new Set(); this.wet = new Map(); this.waterVer = 0; }
  get drawn() { return { size: this.nDrawn }; }
  // a mesh arrived (d: what it's drawn with, draw.js; null: tools, nothing drawn)
  got(c, level, m, d) {
    if (this.gone) return;
    c.m[level] = m; if (d) { (c.d ||= {})[level] = d; } if (c.n == null || this.byNum[c.n] !== c) this.hold1(c, 2); this.sk.E.stHave(this.sk.p, c.n, d ? (level === 'fine' ? FINE : COARSE) : 0);
    const st = this.stats; this.ringCheck();
    if (level === 'fine' && !c.phys) { // physics starts with the fine mesh
      c.phys = m.index || physIndex(c.L, m); this.active.set(c.k, c); this.act.set(akey(c.ix, c.iz), c); this.on = true;
      sharePhys(m, c.phys); if (this.chunkSubs) for (const f of this.chunkSubs) f(c, true);
      if (d?.rails) this.lining?.rails(c, d.rails, (x, z) => this.w.sampleGrid(x, z));
      if (this.wallsOn && m.walls?.length) this.wallsFor(c, m.walls, d?.wall);
      if (d) d.rails = d.wall = null; /* (handed over: liningK.js) */
      const box = { x0: c.L.x0, z0: c.L.z0, x1: c.L.x0 + c.L.size, z1: c.L.z0 + c.L.size, k: c.k }; if (this.place) for (const f of this.subs) f(box); // (what stands on it re-placed: onActive)
    }
    if (!this.mats) return; // (no drawing: tools)
    // (drawn at the level wanted, or at whatever level came first: coarse shows until fine is in, never today's roads
    // after; behind the loading screen now, in flight by update, a frame after the physics, within its budget)
    if (this.eager()) { const want = Math.hypot(c.cx - this.cam.x, c.cz - this.cam.z) < FINE_D ? 'fine' : 'coarse'; if (level === want || !c.shown) this.show(c, c.d?.[want] ? want : level); }
    this.progress();
  }
  // the skirts about a drawn chunk (m: its mesh, either level: the same edge points): on each side whose neighbour isn't
  // drawn (and the neighbour's facing it, gone)
  skirtsFor(c, m) {
    for (const [dx, dz] of SIDES) { const nk = (c.ix + dx) + ',' + (c.iz + dz), back = nk + ':' + (-dx) + ',' + (-dz);
      if (this.sk.drawn(this.sk.num(c.ix + dx, c.iz + dz))) { if (this.skirts.delete(back)) this.skirtsDirty = true; continue; }
      const sk = this.skirt(c, m, dx, dz); if (sk) { this.skirts.set(c.k + ':' + dx + ',' + dz, sk); this.skirtsDirty = this.skirtsAdd = true; } }
  }
  // a wall on one side of a chunk from its edge to today's ground there: the two needn't meet, and without it the sky
  // showed through (#297: the white sliver at Lauterbrunnen's chunk, where a road's bank met today's ground metres off)
  skirt(c, m, dx, dz) {
    const L = c.L, P = m.pos, n = P.length / 3, w = this.w, out = [], nrm = [], idx = [];
    const onSide = (k) => (dx ? P[k * 3] === (dx < 0 ? L.x0 : L.x0 + L.size) : P[k * 3 + 2] === (dz < 0 ? L.z0 : L.z0 + L.size));
    const ks = []; for (let k = 0; k < n; k++) if (onSide(k)) ks.push(k); ks.sort((a, b) => (dx ? P[a * 3 + 2] - P[b * 3 + 2] : P[a * 3] - P[b * 3]));
    const was = this.on; this.on = false; const T = ks.map((k) => w.sampleGrid(P[k * 3], P[k * 3 + 2])); this.on = was; // (today's ground: World.sampleGrid without the layout)
    for (let q = 0; q + 1 < ks.length; q++) { const a = ks[q], b = ks[q + 1], ya = P[a * 3 + 1], yb = P[b * 3 + 1], lo = Math.min(ya, yb, T[q], T[q + 1]) - 0.3, hi = Math.max(ya, yb, T[q], T[q + 1]);
      if (hi - lo < 0.35) continue; const A = [P[a * 3], P[a * 3 + 2]], B = [P[b * 3], P[b * 3 + 2]];
      const b0 = out.length / 3, Nm = this.cl ? m.nrm : null, na = Nm ? [Nm[a * 3], Nm[a * 3 + 1], Nm[a * 3 + 2]] : [dx, 0, dz], nb = Nm ? [Nm[b * 3], Nm[b * 3 + 1], Nm[b * 3 + 2]] : [dx, 0, dz]; out.push(A[0], hi, A[1], B[0], hi, B[1], B[0], lo, B[1], A[0], lo, A[1]); nrm.push(...na, ...nb, ...nb, ...na); idx.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3); } /* (a quad's 4 corners, indexed: #480; with cliff detail (#565) lit as the ground at its top edge: a skirt where a cliff's lifted edge meets today's terrain, at the edge of the layout's reach, reads as that ground, not as a dark line) */
    return out.length ? { pos: out, nrm, idx } : null;
  }
  /* every skirt in one mesh (a draw, not one a chunk's side), made again when one comes or goes (update) */
  skirtMesh() {
    this.skirtsDirty = false;
    this.sink?.skirts(); /* (#642 P3: the core's draw side merges them, src/gfx/layers/layout.js) */
  }
  /* a block's coarse surfaces, in one mesh: a group (a draw) per material for all of them, not per chunk (made again when one
     comes, goes or turns fine: update) */
  blockMesh(B) {
    if (this.wet.delete('block ' + B.k)) this.waterVer++;
    for (const c of B.cs) this.dropWater(c);
    const ss = [...B.cs].map((c) => c.d.coarse.surf); if (!ss.length) { this.blocks.delete(B.k); this.sink?.block(B); return; }
    this.blockWater(B);
    this.sink?.block(B); /* (#642 P3: the core's draw side merges the surfaces and ribbons) */
  }
  /* the water of what is drawn (the ground's part under the water level; the sea is left out of a drawn chunk): a fine chunk's own by its key, a block's coarse chunks' together. waterVer:
     something came or went (gfx/layers/water.js takes it up in the same frame) */
  blockWater(B) { const parts = [...B.cs].sort((a, b) => a.n - b.n).map((c) => c.d.coarse.water).filter(Boolean); if (parts.length) { this.wet.set('block ' + B.k, { parts, cliff: false }); this.waterVer++; } }
  dropWater(c) { if (this.wet.delete(c.k)) this.waterVer++; }
  show(c, level) {
    const d = c.d?.[level]; if (!d) return;
    /* (New mode in flight, #642 readiness 2: held by the core's draw side until what it draws there is drawable, the block
       merged with it or the fine chunk's programs and textures in, src/gfx/layers/layout.js Sink.hold; before, today's
       ground was cut away at once and the water showed through the hole for seconds while the block waited its merge) */
    /* (readiness 3: also while eager() still holds once the flight shows, Sink.inFlight: eager lasts till the start's first
       view is drawn or 10 s from begin(), and the loading screen can lift before either (its give-up on a slow machine;
       a jump away from the start), when every chunk shown was cut at once with nothing drawn there yet) */
    if (!this.sk.drawn(c.n)) { if (this.sink?.hold && (!this.eager() || this.sink.inFlight?.())) this.sink.hold(c); else this.markDrawn(c, level); }
    if (level !== 'coarse') this.dropWater(c); /* (turning coarse, its fine water stays till its block's has it: blockMesh. The sea is cut out under the chunk all the while) */
    // the surface (ground, alleys, gravel, pavers); the carriageway, kerbs and pavements from the street ribbons below
    // (draw.js drawBuffers, in the worker: the main thread only wraps its arrays)
    /* (a coarse surface goes into its block's one mesh, BLOCK chunks a side (blockMesh); a fine one is its own) */
    const bk = Math.floor(c.ix / BLOCK) + ',' + Math.floor(c.iz / BLOCK);
    if (level === 'coarse') { (this.blocks.get(bk) || this.blocks.set(bk, { k: bk, cs: new Set(), mesh: null }).get(bk)).cs.add(c); this.blocksDirty.add(bk); }
    else if (this.blocks.get(bk)?.cs.delete(c)) this.blocksDirty.add(bk);
    if (d.water && level !== 'coarse') { this.wet.set(c.k, { parts: [d.water], cliff: !!c.cliff }); this.waterVer++; } /* (a coarse chunk's goes into its block's: blockWater) */
    c.shown = level; this.lining?.level(c, level);
    /* (#521: a chunk turning fine in flight fades in from the coarse level's look) */
    this.sk.E.stShow(this.sk.p, c.n, level === 'fine' ? FINE : COARSE, this.fades && !this.eager() && !STEP.on ? 1 : 0);
    this.sink?.chunk(c, level); /* (#642 P3: drawn by the core, src/gfx/layers/layout.js; a coarse one with its block) */
  }
  isDrawn(k) { const e = this.index.get(k); return !!e && this.sk.drawn(this.sk.num(e.ix, e.iz)); }
  /* a chunk's first drawing: the mask (today's ground and roads not drawn there) and the skirts start with it */
  markDrawn(c, level) {
    if (this.gone || this.sk.drawn(c.n)) return; /* (gone: the draw side lets go of what it held after the World is disposed) */
    this.sk.E.stMark(this.sk.p, c.n, 1); this.nDrawn++; this.winSync();
    this.skirtsFor(c, c.m[level]);
  }
  // a chunk's retaining walls (walls.js, worked out with its fine mesh: segments of SEG_N): drawn (their mesh made in the worker,
  // gpuParts.js wallMesh; null: tools, nothing drawn) and felt by the cars (wallBoxes: as a building's)
  wallsFor(c, S, W) { c.wallSeg = S; c.wallCells = null; if (W) this.lining?.walls(c, W); }
  // a chunk dropped (beyond DROP_D): its meshes, rails and skirts gone (its drawn neighbours given a skirt on that side),
  // its mask and physics off, its bytes freed; a mesh of it still on the way is let go (arrive: uid)
  unload(c) {
    const was = this.sk.drawn(c.n); if (this.byNum[c.n] === c) { this.sk.E.stDrop(this.sk.p, c.n); this.byNum[c.n] = null; }
    this.done = this.done.filter((r) => r.id !== c.k);
    this.lining?.drop(c);
    this.dropWater(c);
    { const bk = Math.floor(c.ix / BLOCK) + ',' + Math.floor(c.iz / BLOCK); if (this.blocks.get(bk)?.cs.delete(c)) this.blocksDirty.add(bk); }
    this.sink?.drop(c);
    for (const [dx, dz] of SIDES) if (this.skirts.delete(c.k + ':' + dx + ',' + dz)) this.skirtsDirty = true;
    if (was) { this.nDrawn--; this.winSync();
      for (const [dx, dz] of SIDES) { const nb = this.chunks.get((c.ix + dx) + ',' + (c.iz + dz)); if (!nb || !this.sk.drawn(nb.n) || !nb.shown) continue; const sk = this.skirt(nb, nb.m[nb.shown], -dx, -dz); if (sk) { this.skirts.set(nb.k + ':' + (-dx) + ',' + (-dz), sk); this.skirtsDirty = true; } } }
    if (c.phys && this.chunkSubs && this.act.has(akey(c.ix, c.iz))) for (const f of this.chunkSubs) f(c, false);
    this.active.delete(c.k); this.act.delete(akey(c.ix, c.iz)); this.chunks.delete(c.k); this.on = this.active.size > 0; if (this.stats) this.stats.dropped++;
  }
  // each frame: the camera's track; the chunks about it fetched and asked for (fine near, coarse further); the meshes
  // arrived drawn (a few a frame); each drawn at its level
  update(cam) {
    if (this.gone) return;
    const t0 = performance.now(), x = cam.position.x, z = cam.position.z; this.cam.x = x; this.cam.z = z;
    if (!this.stats) this.begin(x, z);
    if (this.mats) this.fadeOn(t0); let tS = performance.now(); sub('lay.fade', tS - t0); // (#521: the chunks fading in or out a step on)
    if (this.sk.look(x, z, t0)) this.winSync(); // (the camera's track: its speed smoothed over about half a second)
    this.scan(); { const t = performance.now(); sub('lay.scan', t - tS); tS = t; } // (stages timed for a long frame's record, diag.js)
    // (the drawings due, the nearest first: a level wanted that's in, or a chunk's first; then the arrived meshes (their
    // physics), the nearest first: within the frame's BUDGET, and at least one of the two)
    /* (none when nothing changed: no mesh in since, the camera within 20 m of the last look, nothing held over for want of budget;
       a fine one turning coarse fades out first (#521): kern/stream.h due) */
    const due = this.mats ? this.sk.due(this.fades && !STEP.on, t0) : []; let did = 0; this.pump(); // (what it asked for)
    const BG = due.length || this.done.length || this.blocksDirty.size || this.skirtsDirty ? grant('layout', BUDGET) : BUDGET; // (the frame's streaming share, frameBudget.js: when there's something to draw or merge)
    for (const q of due) { if (did && performance.now() - t0 >= BG) { this.sk.E.stLater(this.sk.p); break; } const c = this.byNum[q >> 2]; if (c) this.show(c, LEVEL[q & 3]); did++; }
    { const t = performance.now(); sub('lay.show', t - tS); tS = t; }
    for (let n = 0; this.done.length && ((!did && !n) || performance.now() - t0 < BG); n++) { let b = 0, bp = Infinity; this.done.forEach((r, q) => { const c = this.chunks.get(r.id), p = c && this.byNum[c.n] === c ? this.sk.E.stPrio(this.sk.p, c.n, r.level === 'fine' ? FINE : COARSE) : 0; if (p < bp) { bp = p; b = q; } }); this.arrive(this.done.splice(b, 1)[0]); }
    /* (#469: in flight the merges below (a block's rails 15-35 ms, its coarse surfaces 5-20, the skirts 6-18 at tablet speed)
       one a frame, and only with the frame's layout share left, unless one has waited MERGE_WAIT ms: they all fell in one
       frame with the arrivals before, 50-80 ms. Loading and the test stepper: all at once, as before) */
    const all = STEP.on || this.eager(), mt = performance.now(); let merges = 0; sub('lay.arrive', mt - tS); tS = mt;
    const may = () => all || (!merges && (mt - t0 < BG || mt - (this.mergeWait ??= mt) >= MERGE_WAIT)), did1 = () => { merges++; this.mergeWait = null; };
    // (a block's merged meshes rebuilt at most every REMERGE ms: while chunks arrive one after another (the start's ring), each
    // arrival re-merged its whole block again, #371)
    const now = performance.now();
    if (this.blocksDirty.size) for (const k of [...this.blocksDirty]) { const B = this.blocks.get(k); if (B && now - (B.at || -1e9) < REMERGE) continue; if (B && !may()) { this.mergeWait ??= mt; break; } this.blocksDirty.delete(k); if (B) { this.blockMesh(B); B.at = now; did1(); } }
    if (this.skirtsDirty && this.mats && (this.skirtsAdd || performance.now() - (this.skirtAt ?? -1e9) >= REMERGE)) { if (may()) { this.skirtMesh(); this.skirtAt = performance.now(); this.skirtsAdd = false; did1(); } else this.mergeWait ??= mt; } // (one gone only (a crack no longer there, its skirt hidden under the chunk drawn now): with the others at most every REMERGE ms, #469)
    { const t = performance.now(); sub('lay.merge', t - tS); tS = t; }
    const st = this.stats; this.progress(); if ((st.firstViewMs != null || !this.eager()) && this.mats) { st.frames++; // (in flight: what's waiting, what's late; also once the start's 10 s are over without its first view all drawn (progress gives up then, firstViewMs stays null): else the stand-ins below were drawn all flight, ~15 draws)
      if (t0 - (st.lookedAt ?? -1e9) < 250) { spent('layout'); this.note(t0); return; } st.lookedAt = t0; // (what's waiting and late: looked at 4 times a second, not every frame, #469)
      const { waiting, late } = this.sk.late(t0); st.backlog = Math.max(st.backlog, waiting);
      st.coarseNear = Math.max(st.coarseNear, late); if (late) st.coarseNearFrames++; st.chunks = this.chunks.size; }
    spent('layout'); this.note(t0);
  }
}

// ---- the draw side: gfx/layers/layout.js Sink's calls, and what kern/land.h does of them. inView: whether the flight is shown; ready(): whether every picture and program is in
export class Drawing {
  constructor(L, { inView = () => true, ready = () => true } = {}) { this.L = L; this.inView = inView; this.ready = ready; this.sets = []; this.held = []; this.drawn = new Map(); this.edge = null; this.blockOf = new Map(); L.sink = this; for (const c of L.chunks.values()) if (c.shown === 'fine') this.chunk(c, 'fine'); for (const B of L.blocks.values()) this.block(B); this.skirts(); }
  fineOf(n) { return this.sets.find((s) => s.kind === 'fine' && s.n === n); }
  gone(s) { this.sets.splice(this.sets.indexOf(s), 1); for (const [n, b] of this.blockOf) if (b === s) this.blockOf.delete(n); }
  chunk(c, level) {
    const s = this.fineOf(c.n), d = c.d?.fine; if (level !== 'fine') { if (s) s.leave = true; return; } if (d && this.drawn.get(c.n) === d && s) { s.leave = false; return; }
    if (s) this.gone(s); this.sets.push({ kind: 'fine', n: c.n, of: [d], cliff: !!(c.cliff && this.L.matCliff), in: false }); this.drawn.set(c.n, d);
  }
  block(B) {
    const cs = this.L.blocks.get(B.k) === B ? [...B.cs].filter((c) => c.d?.coarse).sort((a, b) => a.n - b.n) : [], was = this.sets.find((s) => s.kind === 'block' && s.k === B.k && !s.old); /* (in the order of their numbers: C++ asks which are in the square, and keeps no list) */
    if (was) { if (was.in) { was.old = true; for (const [n, b] of this.blockOf) if (b === was) this.blockOf.delete(n); } else this.gone(was); } if (!cs.length) return; const s = { kind: 'block', k: B.k, ns: cs.map((c) => c.n), of: cs.map((c) => c.d.coarse), in: false }; this.sets.push(s); for (const n of s.ns) this.blockOf.set(n, s);
  }
  skirts() { const S = [...this.L.skirts].map(([k, s]) => { const [c, d] = k.split(':'), q = SIDES.findIndex(([x, z]) => x + ',' + z === d), [i, j] = c.split(',').map(Number); return [this.L.sk.num(i, j) * 4 + q, s]; }).sort((a, b) => a[0] - b[0]).map(([, s]) => s); this.edge = S.length ? S : null; }
  drop(c) { this.drawn.delete(c.n); const s = this.fineOf(c.n); if (s) this.gone(s); this.held = this.held.filter((n) => n !== c.n); }
  hold(c) { if (!this.held.includes(c.n)) this.held.push(c.n); }
  inFlight() { return this.inView(); }
  mark(N) { for (const n of N) { const c = this.L.byNum[n]; if (c?.shown) this.L.markDrawn(c, c.shown); } }
  has(n) { const c = this.L.byNum[n], s = c?.shown === 'fine' ? this.fineOf(n) : this.blockOf.get(n); return !!s && s.in && !s.leave; }
  frame() {
    const now = this.ready(); for (const s of this.sets) s.in = now;
    const M = []; this.held = this.held.filter((n) => { if (!this.L.byNum[n]?.shown) return false; if (!this.has(n)) return true; M.push(n); return false; });
    for (const s of this.sets.filter((s) => (s.leave && this.has(s.n)) || (s.old && s.ns.every((n) => !this.L.byNum[n]?.shown || this.has(n))))) this.gone(s); this.shown = now ? this.sets.slice() : []; this.edgeShown = now ? this.edge : null; this.mark(M);
  }
  release() { this.L.sink = null; const H = this.held; this.held = []; this.mark(H); }
}
