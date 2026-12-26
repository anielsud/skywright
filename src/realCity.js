// A real city (New York), the page's side of kern/cityStream.h. Every OpenStreetMap building and building:part (© OpenStreetMap contributors, ODbL), baked by
// tools/realworld/city.py into a compact file of footprints and heights (city.bin.gz), becomes meshes drawn with the towns' building kit (buildings.js: the facade atlas,
// interior-mapped windows lit at night). Which of it is wanted and when, the jobs that make it, the workers' answers, what is drawn, solid and lettered, an irregular building's own boxes: C++.
// Here: a frame handed on, the rooftop helipads, what went wrong said, and a look at it from outside (tools, tests).
// The files it stands on must be there and be this game's: the baked setbacks and the far city, or the place doesn't load (kern/placeOpen.h, placeExtra.h FarFile)
import { STEP } from './stepClock.js';
import { crewed } from './crewK.js';
import { grant, spent } from './frameBudget.js';
import { FAR_WALLS } from './cityShared.js';
import { Signs } from './signs.js';
import { FAR_ON, FarCity } from './farCity.js';
import { toLocal } from './realworld.js';
import { SolidsK, finerSay } from './solidsK.js';
import { indexSegs } from './setback.js';
import { textAt } from './placeK.js';
import { Lasting } from './lastingK.js';
import { WorldK, noWorld } from './worldK.js';
import { CULL2 } from './gfx/layers/pieces.js';

const TIERS = ['low', 'medium', 'high', 'ultra'];
export const DRAWN_KINDS = ['group', 'cell', 'low', 'far', 'fa', 'furn', 'farcity'], MESHES = ['city', 'far', 'unit']; // (kern/town.h TK_*, kern/cityDraw.h LAY: as stats names them)
const STATS = ['meshes', 'drawables', 'twins', 'uploads', 'uploadBytes', 'ranges', 'rangeBytes', 'made', 'up'], MEM = ['geos', 'v', 'idx', 'vBytes', 'iBytes'];

// what is drawn of it (kern/cityDraw.h), had by the city and by the layer that draws it (gfx/layers/buildings.js)
export class CityK extends Lasting {
  constructor(p) { super(); this.E = noWorld().E; this.p = p; } // (p: kern/cityDraw.h City)
  end() { this.E.ctFree(this.p); }
  left() { this.E.ctLeave(this.p, 1); }
  // a building damaged (its key, 'c' and its record in city.bin; another place's: none of this city's), or null: all as they were
  hurt(dk) { if (this.live && (dk == null || dk[0] === 'c')) this.E.ctHurt(this.p, dk == null ? -1 : +dk.slice(1)); }
  // (tools, tests: what there is and was sent; pre, preTris: shown, by kind, before the renderer's own tests; mem: the meshes sent, by layout)
  get stats() {
    if (!this.live) return null; const { E } = this, of = (at, L) => Object.fromEntries(L.map((k, i) => [k, at[i]])), num = (at, n) => new Float64Array(E.memory.buffer, at >>> 0, n), S = of(num(E.ctInfo(this.p, 0, 0), STATS.length), STATS), M = num(E.ctInfo(this.p, 1, 0), 15).slice(), T = num(E.twTally(E.ctTown(this.p)), DRAWN_KINDS.length * 2);
    return { ...S, pre: of(T, DRAWN_KINDS), preTris: of(T.subarray(DRAWN_KINDS.length), DRAWN_KINDS), mem: Object.fromEntries(MESHES.map((k, i) => [k, of(M.subarray(i * 5), MEM)])) };
  }
}

// how the next World's city is made (tools, tests; kern/placeSkyline.h SKY_*). bakes: a bake's World, made without the files it is about to make: its city stands on them, so it has none (never on a page)
const [BARE, PLAIN, UNCUT, NEARLY, NO_FAR] = [4, 8, 16, 32, 64], off = (k) => globalThis[k] === false || (typeof process !== 'undefined' && process.env?.[k] === '0');
export const skyHow = (D) => (off('SKY_SETBACKS') || off('SKY_LAYOUT') ? BARE : 0) | (typeof document === 'undefined' ? PLAIN : 0) | (CULL2.on ? 0 : UNCUT) | (FAR_WALLS.on ? 0 : NEARLY) | (D.farCity ? 0 : NO_FAR);

export class CityScenery {
  // p: a city made with its World (kern/placeSkyline.h Skyline) (stands: then its tall buildings are made)
  constructor(world, D, group, p) {
    const W = (this.w = world), H = D.city.hdr, cfg = W.loc.city || {}, at = (o) => toLocal(D.meta, o.lat, o.lon), tier = Math.max(0, TIERS.indexOf(W.qName)), E = (this.E = WorldK.of(W).E); this.p = p; this.t0 = performance.now();
    const [core, solids, signs, S] = new Float64Array(E.memory.buffer, E.skSay(p) >>> 0, 6);
    this.D = D; this.city = D.city; this.group = group; this.tiles = new Map(H.tiles.map((t, i) => [t[0] + ',' + t[1], i]));
    // (rooftop helipads (helipad.js): the tallest flat roof at each point is found while the skyline is built (h.roof: the check of sites.js HELIPAD_ROOFS))
    this.helipads = (cfg.helipads || []).map((h) => { const [x, z] = at(h), L = h.look && at(h.look); return { ...h, x, z, look: L ? { x: L[0], z: L[1] } : null, roof: null }; });
    this.grid = new SolidsK(E, solids);
    this.core = new CityK(core); this.lowR = E.csTier(tier, 0); this.signs = tier ? new Signs(W, signs ? W.qName : '', signs, noWorld().E) : null; const street = E.csTier(tier, 1); W.awnD2 = street ? (street + 60) ** 2 : 0; // (signs.js: shop signs, billboards, street signs; Medium up. awnD2: the facade program's painted awnings only past the 3D ones' reach, kern/facade.h)
    this.S = S; const q = crewed(); if (q) E.csLanes(S, q); this.a = E.halloc(72) >>> 0; this.far = D.farCity ? new FarCity(this.core) : null; // (its jobs: the stream workers', crewK.js; far: every building past the reach of these)
  }
  // the tall buildings near anywhere the flight may start are made (kern/placeSkyline.h skylineOpen); the rest once it has started, first of World.later
  stands() {
    const { E, w: W } = this, LY = W.layout; this.roofs();
    if (new Float64Array(E.memory.buffer, E.skSay(this.p) >>> 0, 6)[5]) (W.later ??= []).unshift(() => { if (!this.S) return; E.csLater(this.S); LY.yieldFar = () => (this.held = !!this.S && !!E.csView(this.S, performance.now())); });
    const F = this.footStats, [index, tests, cells, verts] = this.read(5); this.loadWork = { index, tests, cells, verts, irr: F.irr, n: F.n }; /* (kern/citySetback.h WORK at load: tools/test/setbacks.js) */ this.says();
    this.msTall = performance.now() - this.t0;
  }

  mem(T, at, n) { return new T(this.E.memory.buffer, at >>> 0, n); }
  // what went wrong, once each: a job refused (kern/cityHost.h), a piece of its file that was opened in flight
  says() { const { E, S } = this, why = E.csSaid(S); if (why) console.error(textAt(E, why)); if (!this.said && E.csBroken(S)) { this.said = true; console.error(`assets/real/${this.w.loc.id}/${textAt(E, E.poWhy(this.D.p))}`); } }
  // the building lines of tile k (kern/cityStream.h linesOf) as setback.js asks them; null: not in yet
  linesOf(k) { const L = (this.lined ||= new Map()), I = L.get(k); if (I || !this.S) return I || null; const { E } = this, n = E.csLines(this.S, k); if (n < 0) return null; const A = this.mem(Float64Array, E.csLinesAt(this.S, k), n * 10), J = indexSegs(Array.from({ length: n }, (_, q) => Array.from(A.subarray(q * 10, q * 10 + 10))), this.D.setbacks.S); L.set(k, J); return J; }
  read(q, k = 0) { if (!this.S) return new Float64Array(0); const n = this.E.csRead(this.S, q, k); return this.mem(Float64Array, this.E.csAt(this.S), n).slice(); } // (numbers of it: kern/cityStream.h csRead)
  get waiting() { const [tall = 0, low = 0, far = 0, relief = 0, fed = 0] = this.read(15); return { tall, low, far, relief, fed }; } // (tall groups and low tiles not in yet, far copies, relief, what the drawing hasn't taken yet)
  get footStats() { const s = this.read(1), F = finerSay(this.E); return { n: s[3], irr: F.irr + s[4], boxes: F.boxes + s[5], max: Math.max(F.max, s[6]), lazyWork: F.work }; }
  roofs() { const q = this.read(16); for (let i = 0; i < q.length;) { const [k, y, g, n, cx, cz, ux, uz, hl, hw, ar] = q.subarray(i, i + 11); i += 11; const P = []; for (let e = 0; e < n; e++, i += 2) P.push([q[i], q[i + 1]]); const h = this.helipads[k]; if (!(h.roof && h.roof.y >= y)) h.roof = { y, box: cx === cx ? { cx, cz, ux, uz, hl, hw, ar } : null, P, g }; } } // (the rooftop helipads the roofs just built came under)
  update(dt, cam) {
    if (!cam || !this.S) return; const { E, S, w } = this, q = w.cam?.quaternion, work = E.csBusy(S), fixed = w.qName === 'low' || w.qName === 'medium' ? 3 : 5, ms = work ? grant('city', fixed + 4) : fixed; // (the frame's share of streaming: frameBudget.js)
    if (this.signs?.on) this.signs.update(); if (this.far) this.far.group.visible = FAR_ON.on; if (this.held && !E.csView(S, performance.now())) { this.held = false; w.layout.pump(); } /* (the groups in view built: the layout's far meshes go on) */
    this.mem(Float64Array, this.a, 9).set([cam.x, cam.y, cam.z, q ? -2 * (q.x * q.z + q.w * q.y) : 0, q ? 2 * (q.x * q.x + q.y * q.y) - 1 : 0, performance.now(), ms, STEP.on ? 1 : 0, FAR_ON.on ? 1 : 0]);
    const r = E.csFrame(S, this.a); if (r & 16) this.says(); if (r & 8) this.roofs();
    if (work) spent('city');
  }
  // the low tiles with buildings nearer than D m to (x, z) not built yet (logK.js)
  lateLow(x, z, D) { return this.S ? this.E.csLate(this.S, x, z, D) : 0; }
  get ready() { return !!this.S && !!this.E.csReady(this.S); } // (everything near the camera built)
  // (tools, tests: every tall group asked for made now; every far copy)
  tallFlush() { if (this.S) { this.E.csFlush(this.S); this.roofs(); } }
  farFlush() { if (this.S) this.E.csFarFlush(this.S); }
  // over (World.dispose): its jobs given up; then what it has in the session's memory. The rest goes with its place
  cwStop() { if (this.S) this.E.csStop(this.S); }
  free() { if (!this.S) return; this.E.csEnd(this.S); this.S = 0; if (this.signs?.p) this.signs.E.snFree(this.signs.p); this.signs?.free(); this.grid.free(); this.core.free(); this.E.skEnd(this.p); }
  info() { const c = this.read(0), S = this.core.stats; return { tall: c[0], tallTris: c[1], msTall: this.msTall, low: S?.pre.low ?? 0, waiting: this.waiting }; }
}
