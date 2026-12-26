// Node suite: New York as kern/cityStream.h has it built, against the JavaScript that did (ref/realCity.js, ref/cityDraw.js, ref/cityKern.js), on the same World: a scripted flight with
// the stepped clock at every tier, the tall groups away from the start left for later, buildings damaged and put back on the way. At each stop, once both have made all they want: the same
// drawables, by the same program, of the same bytes; the same solids; the same things known of them (helipads, setbacks, counts).
import { createHash } from 'node:crypto';
import { TapeCore } from './tapecore.js';
import { known } from './cityLook.js';
import { keptLine } from './keptLine.js';
export const nodeSuite = { files: ['kern/cityStream.h', 'kern/cityTables.h', 'kern/cityDraw.h', 'kern/town.h', 'kern/cityBuild.h', 'kern/cityJobs.h', 'kern/queue.h', 'src/realCity.js', 'src/farCity.js', 'src/solidsK.js', 'src/worldK.js', 'src/jobsK.js', 'tools/test/cityTalk.js', 'tools/test/cityLook.js', 'tools/test/ref/realCity.js', 'tools/test/ref/cityDraw.js', 'tools/test/ref/cityKern.js', 'tools/test/citystream.js'], headless: true };
export const cases = () => ['low', 'medium', 'high', 'ultra', 'medium workers'].map((id) => ({ id, world: 'nyc ' + id, cost: 40 }));
const HOUR = [1, 0.2, 0.3, 0.5, 0.5, 0.5, 0.5, 0.1, 0.1, 0.1, 0.1], own = (value) => ({ value, writable: true, configurable: true }), hash = (...L) => { const h = createHash('md5'); for (const A of L) if (A) h.update(new Uint8Array(A.buffer || A, A.byteOffset || 0, A.byteLength)); return h.digest('base64').slice(0, 12); };
const num = String, nums = (L) => (L ? Array.prototype.join.call(L, ' ') : '-');
// what a list has that the other hasn't, both ways
export function apart(a, b) { const n = new Map(); for (const x of a) n.set(x, (n.get(x) || 0) + 1); const more = []; for (const x of b) { const k = n.get(x) || 0; if (k) n.set(x, k - 1); else more.push(x); } return { gone: [...n].flatMap(([x, k]) => Array(k).fill(x)), more }; }

const blow = (w, s, n, v) => { if (w.geo) w.geo.flag(s, n, v); else (w.dmgW ||= []).push([s, n, v]); }; // (as src/destruction.js did)

// the stream pool's workers, in this thread (src/streamWorker.js): each does its jobs one after another, but how many are done a frame, and whose answer comes first, is drawn by lot
class Hand {
  constructor(R) { this.inbox = []; this.out = []; this.run = new R(); Hand.all.push(this); }
  postMessage(m) { if (this.dead) return; const c = (a) => (a.buffer instanceof SharedArrayBuffer ? a : a.slice()); this.inbox.push({ ...m, b: c(m.b), ext: (m.ext || []).map(c) }); }
  one() { const m = this.inbox.shift(), r = this.run.run(m.kind, m.b, m.ext); if (m.n || r.end) this.out.push({ n: m.n, r, kd: m.kd, tq: m.tq, ts: 0, te: 0, wb: 0, wbk: {}, wbn: {}, wn: 0 }); }
  static all = [];
  static turn(R) { for (const h of Hand.all) { for (let k = Math.floor(R() * 4); k-- && h.inbox.length;) h.one(); } const L = Hand.all.filter((h) => h.out.length); while (L.length && R() < 0.8) { const h = L[Math.floor(R() * L.length)]; h.onmessage({ data: h.out.shift() }); if (!h.out.length) L.splice(L.indexOf(h), 1); } }
}

// one of the two, with a renderer of its own
export class Side {
  constructor(name, make, W, D, group, q, { Pen }) {
    this.name = name; this.w = W; this.city = make(W, D, group); this.C = new TapeCore(); const K = (this.K = this.city.core), leanTier = (q) => (q === 'low' ? '' : '_r'), wallTier = (q) => (q === 'medium' ? '_m' : leanTier(q)), lr = leanTier(q), wr = wallTier(q), light = q === 'low' || q === 'medium';
    const names = ['building_low_dd', 'building_low_fdd', 'far_city_low' + lr, ...(light ? ['furn_lean' + lr, 'furn_lean_cut' + lr] : ['building_low_f']), ...['', '_p', '_gf', '_cut', '_fu'].map((k) => 'facade_lean' + k + wr)];
    if (!K.frame) keptLine(K, 'city'); K.casts(q === 'high' || q === 'ultra'); this.pen = new Pen(this.C.ctx({ order: 5, bits: 1 }, true), K.E, K.p); K.hold(this.pen); this.pen.mats(TapeCore.mats(names)); for (let k = 0; k < 9; k++) K.pic(k, this.C.give('tex', 900 + k)); this.kept = new WeakMap(); this.hit = new Set(); /* (the buildings damaged: destruction.js ents) */
  }
  frame(show, cam, drawn = true) { this.K.frame([cam.x, cam.y, cam.z, 0, 15, 3, 250, 0, 1e12, 1, 900, 32, 3, 400, ...HOUR], drawn); show().frame(this.pen.ctx.gfx); }
  meshOf(id) { const M = this.C.mesh.get(id), k = M.writes; let e = this.kept.get(M); if (e?.k !== k) this.kept.set(M, (e = { k, h: `${M.verts} ${M.nix} ${M.wide} ${hash(...M.bufs)} ${hash(M.ix)}` })); return e.h; }
  // every drawable, as a line (a hidden one: what it is and its mesh; the rest is sent when it's shown)
  drawn() {
    const { C } = this, set = new Map([...C.set.values()].map((s) => [s.draw, s])), recs = (s) => { const w = s.texels * 4, L = []; for (let k = 0; k < s.count; k++) L.push(hash(s.rec.subarray(k * w, k * w + w))); return L.sort().join(''); };
    return [...C.draw].map(([id, d]) => { const s = set.get(id); return [C.mi.get(d.mi).name, d.shown ? 'on' : 'off', d.cast ? 'casts' : '', nums(d.m.slice(12)), num(d.m[0]), 'mesh', this.meshOf(d.mesh), ...(d.shown ? [d.from, d.count, 'within', JSON.stringify(d.within ?? 0), 'tested', nums(d.tested?.slice(0, 6)), 'parts', d.parts ? `${d.parts.near} ${d.parts.flags} ${d.parts.levels} ${d.parts.list.length} ${hash(Buffer.from(d.parts.list.map((p) => `${p.from} ${p.count} ${p.level} ${nums(p.box)}`).join()))}` : '-', 'hides', d.hides ? `${d.live} ${d.hides.map((h) => `${num(h.x)} ${num(h.y)} ${num(h.z)} ${num(h.hl)}`).sort().join(',')}` : '-', 'set', s ? `${s.count} ${hash(Buffer.from(recs(s)))}` : '-'] : ['hidden'])].join(' '); });
  }
  // every solid, as a line
  solid() { const G = this.city.grid, [L] = G.values(); return L.map((e) => [nums(e.slice(0, 9)), e.tile, e.dk, e.below, e.through ? 'through' : '', JSON.stringify(e.passage ?? 0), e.fixed, JSON.stringify(e.look ?? 0), e.type].join(' ')); }
  // some irregular buildings' boxes, worked out as something touches them (src/realCity.js lazyBoxes), once the building lines about their tiles are in; as a line each. but: not those damaged on the way (a wreck asks for its buildings' boxes, so on one side they are worked out by now)
  async boxes(prime, but) {
    const [L] = this.city.grid.values(), K = L.filter((e) => e.dk && !but.has(e.dk) && Object.getOwnPropertyDescriptor(e, 'parts')?.get).map((e) => [e.dk + ' ' + nums(e.slice(0, 4)), e]).sort((a, b) => (a[0] < b[0] ? -1 : 1)).filter((_, i) => i % 40 === 0); await prime([...new Set(K.map(([, e]) => e.tile).filter(Boolean))]);
    return K.map(([k, e]) => `${k} ${JSON.stringify(e.parts?.map((q) => [q.x, q.z, q.ux, q.uz, q.hl, q.hw]) ?? 0)}`);
  }
}

export async function runCase(c) {
  const { nodeWorld } = await import('./node/world.mjs'), { CityScenery: Old } = await import('./ref/realCity.js'), { CityScenery: New } = await import('../../src/realCity.js'), { show } = await import('../../src/showK.js'), { mulberry32 } = await import('../../src/noise.js'), pen = await import('../../src/gfx/pen.js'), { stepping, stepTick, STEP } = await import('../../src/stepClock.js');
  const out = [], [q, how] = c.id.split(' '), bad = new Map(), no = (k, why) => { (bad.get(k) || bad.set(k, []).get(k)).push(why); }, ok = (name, k, more = '', and = true) => { const L = bad.get(k) || []; out.push({ name: `${c.id}: ${name}`, ok: !L.length && !!and, detail: `${L.length} wrong${L.length ? ': ' + L.slice(0, 4).join(' | ').slice(0, 1800) : ''} ${more}` }); };
  const { world: W0 } = await nodeWorld('nyc', q), was = W0.towns.city, fitted = q !== 'medium', sees = { position: null, quaternion: { x: 0, y: 0, z: 0, w: 1 } }; was.free();
  let D = W0.real, N = D; /* (as the game has it: on the new streets, with the far city: the old one's as JavaScript opened them (ref/place/startFiles.js), the new one's as a start loads them (kern/placeOpen.h). Medium: the old streets' part of it, as a place without them) */
  if (fitted) { const { loadSquares, withFits, withFar } = await import('./ref/place/startFiles.js'), { LOCATIONS } = await import('../../src/world.js'), { started, plain } = await import('./node/world.mjs'), { D: G } = await started('nyc', q), loc = LOCATIONS.nyc; if (G !== D) throw new Error('another place'); N = Object.create(D, { squares: own(G.squares), farCity: own(G.farCity) }); plain(D); D = Object.create(D, { squares: own(await loadSquares(loc).then(withFits)) }); await withFar(D, loc); }
  const states = new Map(), were = new Set(), at = [-1500, 2500], mk = () => Object.create(W0, { startAt: own(at), startHeli: own(true), later: own([]), cam: own(sees), destruct: own({ states, back() {}, /* (the new one's, till it has a wreck of its own) */ restore(e) { const s = states.get(e.dk); if (s) for (const x of S) if (x.city.grid === e.of) { x.hit.forEach((o) => o.dk === e.dk && x.hit.delete(o)); x.hit.add(e); } if (s) for (const [w, a, n] of e.rng || []) (w.dmgW ||= []).push([a, n, s.flag]); } }) });
  const A = new Side('old', (w) => new Old(w, D, W0.group), mk(), D, null, q, pen), work = how === 'workers', { Runner } = await import('../../src/jobsK.js'), draw = mulberry32(11); if (work) globalThis.Worker = class extends Hand { constructor() { super(Runner); } };
  const B = new Side('new', (w) => new New(w, N, W0.group), mk(), N, null, q, pen), S = [A, B];
  // the new one's buildings are marked as the game marks them (kern/touch.h): a wreck of its own, and what stands in the World is its city's
  const { Destruction } = await import('../../src/destruction.js'), { WorldK } = await import('../../src/worldK.js'), wreck = new Destruction(Object.create(W0, { towns: own({ city: B.city }), group: own({ add() {} }) })), hits = WorldK.of(W0).hits; Object.defineProperty(hits, 'grid', { value: B.city.grid, configurable: true }); B.w.destruct = wreck; wreck.here();
  for (let n = 0; fitted && !A.city.far && n < 5000; n++) await new Promise((f) => setTimeout(f, 1)); /* (the old one has it when it comes) */
  const say = (k, where, a, b) => { const { gone, more } = apart(a, b); if (gone.length || more.length) no(k, `${where}: ${gone.length} missing, ${more.length} too many of ${a.length}: ${gone[0] ?? '-'} <> ${more[0] ?? '-'}`); return a.length; };
  let here = false; /* (with workers: the test stepper's clock for a while, as a browser check has it: what was asked of them is given up and made here) */
  const cam = { x: at[0], y: 300, z: at[1] }, step = (dt = 1 / 30) => stepping(() => { sees.position = cam; stepTick(dt); for (const s of work ? [A] : S) s.city.update(dt, cam); }) ?? (work && (Hand.turn(draw), here ? stepping(() => B.city.update(dt, cam)) : B.city.update(dt, cam)));
  const idleOld = () => { const o = A.city; return !o.tallQ?.length && !o.tallJob && !o.tallArr?.length && o.ready && !o.cwTiles?.size && !o.farQ?.length && !o.farBusy && !o.farDone?.length && !o.relJob && !o.core.late; }, idleNew = () => { const w = B.city.waiting; return !w.tall && !w.low && !w.far && !w.relief; };
  const rest = async (where) => { let n = 0; for (let still = 0; n < 6000; n++) { step(); if (n % 8 === 7) await new Promise((f) => setTimeout(f, 0)); if (!idleOld() || !idleNew()) still = 0; else if (++still > 12) break; } if (n === 6000) no('rest', `${where}: ${idleOld()} ${idleNew()} ${JSON.stringify(B.city.waiting)}`); for (let k = 0, still = 0; k < 900 && still < 4; k++) { step(); const r = S.map((s) => s.C.records); for (const s of S) s.frame(show, cam); /* (the far city: a mesh gives way once what replaces it is in) */ still = !B.city.waiting.fed && !A.city.core.queue.length && S.every((s, i) => s.C.records === r[i] && !s.K.stats.up) ? still + 1 : 0; } return n; };
  const look = (where) => { c.look?.(where, A, B); const a = A.drawn(), n = say('draw', where, a, B.drawn()), m = say('solid', where, A.solid(), B.solid()); return `${n} ${m}`; }, seen = [];
  // the start: only the groups near it; the rest after
  for (const s of S) s.frame(show, cam); const plain = (o) => JSON.stringify(o, (k, v) => (['ms', 'lazy', 'load', 'lazyWork', 'lazyRedo'].includes(k) ? undefined : v instanceof Set ? [...v].sort() : v)), counts = (where) => { const a = known(A.city), b = known(B.city); say('known', where, Object.keys(a).map((k) => `${k} ${plain(a[k])}`), Object.keys(b).map((k) => `${k} ${plain(b[k])}`)); }; counts('at the start');
  const early = B.city.read(0)[0]; seen.push(look('at the start')); for (const s of S) while (s.w.later.length) s.w.later.shift()();
  if (q === 'high') { for (const s of S) s.city.tallFlush(); counts('every group'); } /* (asked for at once) */
  const STOPS = [[-1500, 300, 2500], [-1200, 200, 1500], [-5200, 90, 6800], [-5200, 2500, 6800], [2500, 150, -7000], [-1500, 60, 2500]]; let steps = 0;
  for (const [k, [x, y, z]] of STOPS.entries()) {
    const [x0, y0, z0] = [cam.x, cam.y, cam.z]; for (let i = 1; i <= 40; i++) { const t = i / 40; here = work && i % 13 > 9; if (work && i === 20 && k % 2) for (const s of S) { s.city.tallFlush(); s.city.farFlush(); } cam.x = x0 + (x - x0) * t; cam.y = y0 + (y - y0) * t; cam.z = z0 + (z - z0) * t; step(); if (i % 5 === 0) { for (const s of S) s.frame(show, cam, i % 10 === 0); await new Promise((f) => setTimeout(f, 0)); } }
    if (work && k === 3) { /* (a worker lost while it has jobs) */ cam.x += 3000; let h; for (let i = 0; i < 60 && !h; i++) { step(); h = Hand.all.find((x) => x.inbox.length); } if (!h) no('work', 'none had a job to lose'); h ||= Hand.all[0]; h.dead = true; h.inbox = []; h.out = []; const { warn } = console; console.warn = () => {}; h.onerror({ message: 'lost' }); console.warn = warn; cam.x -= 3000; step(); }
    here = false; /* (away and back: a tile stays a way past where it's wanted, so what is there hangs on how fast each made it on the way) */ const y1 = cam.x; cam.x += 60000; step(); cam.x = y1; step();
    steps += await rest(`stop ${k}`); if (k !== 0 && k !== 2 && k !== 4) seen.push(look(`stop ${k}`)); /* (else once damaged) */
    if (k === 0 || k === 2 || k === 4) { /* a few buildings near damaged, one gone; at the last put back */
      if (k === 4) { for (const e of A.hit) for (const [w, a, n] of e.rng || []) blow(w, a, n, 0); A.hit.clear(); A.K.hurt(null); wreck.reset(); states.clear(); }
      else { const [L] = A.city.grid.values(), near = L.filter((e) => e.dk?.[0] === 'c' && e.rng).sort((e, f) => Math.hypot(e[0] - x, e[2] - z) - Math.hypot(f[0] - x, f[2] - z) || (e.dk < f.dk ? -1 : 1)), dks = [...new Set(near.map((e) => e.dk))].filter((_, i) => i % 7 === 0).slice(0, 6); if (dks.length < 6) no('draw', 'nothing to damage');
        dks.forEach((dk, i) => { const e0 = near.find((e) => e.dk === dk), flag = i % 3 === 2 ? 255 : 1 + i; were.add(dk); states.set(dk, { ob: { x: e0[0], z: e0[2] }, dk, flag }); for (const e of A.city.grid.values().next().value) if (e.dk === dk) { A.hit.add(e); for (const [w, a, n] of e.rng || []) blow(w, a, n, flag); } A.K.hurt(dk); const E = wreck.here(), k = B.city.grid.find(e0[0], e0[2], dk); if (k < 0) no('draw', `${dk} not found`); else E.wrMark(wreck.p, E.wrHouse(wreck.p, k), flag); }); wreck.here().wrNotes(wreck.p, 0); }
      steps += await rest(`damage ${k}`); seen.push(look(`damage ${k}`));
    }
  }
  { const o = A.city, n = B.city, a = await A.boxes((T) => o.lines.prime(T.map((t) => o.tiles.get(t))), were), b = await B.boxes(async (T) => { for (const t of T) for (let i = 0; !n.linesOf(n.tiles.get(t)); i++) { if (i > 3000) { no('boxes', `tile ${t}'s lines never came`); break; } await new Promise((f) => setTimeout(f, 1)); } }, were), k = say('boxes', 'at the end', a, b); ok("the same boxes of irregular buildings", 'boxes', `${k} looked at`, k > 40); }
  const h = (s) => s.city.helipads.map((p) => (p.roof ? [num(p.roof.y), JSON.stringify(p.roof.box, (_, v) => (typeof v === 'number' ? num(v) : v)), nums(p.roof.P.flat()), p.roof.g].join(' ') : '-')); say('known', 'helipads', h(A), h(B));
  const c0 = B.city.read(0), cs = A.city.stats; say('known', 'stats', [cs.tall, cs.tris].map(String), [c0[0], c0[1]].map(String));
  if (fitted && !(A.city.far && B.city.far && B.city.far.info().shown)) no('rest', 'no far city'); ok('all of it made', 'rest', `${steps} steps`); ok('the same drawables, of the same bytes', 'draw', seen.join(', ')); ok('the same solids', 'solid'); ok('the same known of it', 'known'); if (work) { const n = B.city.read(0)[26]; ok('made in the workers', 'work', `${Hand.all.length} of them, ${n} tall groups`, n > 10); } ok('the rest of the skyline after the start', 'later', `${early} buildings, then ${c0[0]}`, early > 0 && early < c0[0]);
  for (const s of S) if (s.C.bad.length) no('refused', `${s.name}: ${s.C.bad.slice(0, 3)}`); ok('nothing refused', 'refused');
  /* (the World first, then the layer; the other way about) */ wreck.reset(); delete hits.grid; hits.look(); B.city.free(); B.pen.drop(); B.K.leave(true); A.pen.drop(); A.K.leave(false); A.city.free(); if (B.C.left().length) no('gone', B.C.left().slice(0, 4)); ok('nothing left', 'gone'); W0.towns.city = null; W0.dispose(); if (work) { delete globalThis.Worker; Hand.all.length = 0; } return out;
}
