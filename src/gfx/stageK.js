// The page's side of setting the layers up (kern/stage.h, setup.h: the design is told there; layers.js and the layers' own modules ask here). What is left to the page: the files fetched
// and written where the C++ says, the pictures the browser has decoded, what the C++ is told of the view, and a layer set up and drawn there as one of the page's list (drawn).
import { noWorld } from '../worldK.js';
import { keep, letGo } from '../lentK.js';
import { air } from '../airK.js';
import { show } from '../showK.js';
import { Pen, begun } from './pen.js';
import { paramsOf } from './matNames.js';
import { MOON } from '../moon.js';
import { EARTH } from '../globe.js';
import { pictureIn, pictureOnce } from '../pictures.js';
import { roomPicture } from '../roomPictures.js';
import { registerLayer } from './layers.js';
import { wallsOf, bakeWalls, flatWalls } from './walls.js';
import { sendLayers } from './stored.js';
import { TEXFMT } from './gfx.js';
import { NCELL } from '../facades.js';
import { HDR, SHADE, LOOK, GROUND_LOOK, PTS } from './quality.js';

export const MATERIAL_DIR = new URL('../../assets/gfx/materials/', import.meta.url).href;
/* (#642 readiness 2) a material download's tries after a network failure: 0.5 s, 1, 2, 4, 8, then every 15 s, about a minute in all, the layer waiting meanwhile (made late, not
   failed: the city, or the player's vehicle, no longer gone for the whole flight on a flaky connection) */
export const RETRY = { fetch: 9 };
const netError = (e) => e instanceof TypeError || /HTTP (5\d\d|408|429)|Failed to fetch|NetworkError|network/i.test(String(e?.message || e));
export async function materialFile(name, dir = MATERIAL_DIR) {
  for (let n = 0; ; n++) try { const r = await fetch(new URL(name + '.filamat', dir).href); if (!r.ok) throw new Error(`material ${name}: HTTP ${r.status}`); return new Uint8Array(await r.arrayBuffer()); }
  catch (e) { if (n >= RETRY.fetch || !netError(e)) throw e; await new Promise((f) => setTimeout(f, Math.min(15000, 500 * 2 ** n))); }
}
// ---- pictures: from where the page has them already
const LATE = { 'moon/moon_256.jpg': () => { const im = MOON.face?.image; return im?.complete && im.naturalWidth ? im : null; }, 'earth/earth_day.jpg': () => EARTH.day?.image, 'earth/earth_lights.jpg': () => EARTH.lights?.image }; // (moon.js, globe.js: asked for when they are to be seen; looked for each frame till then)
const turned = (im) => { const c = new OffscreenCanvas(im.width, im.height), x = c.getContext('2d'); x.translate(0, im.height); x.scale(1, -1); x.drawImage(im, 0, 0); return c; };
const pixels = (im) => { const c = new OffscreenCanvas(im.width, im.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); return x.getImageData(0, 0, im.width, im.height).data; };
const fetched = async (file) => { const r = await fetch(file); if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`); return createImageBitmap(await r.blob(), { premultiplyAlpha: 'none' }); /* (a cut-out's colours under what is clear: read between the texels at its edge) */ };
const ONCE = { has: (file) => /^pictures\/(signs|stunt-|tunnel-sign|hangar-)/.test(file), flip: (file) => !file.includes('signs-text') }; // (big, and only the renderer's: decoded the way up it wants, and let go of)
export const FILES = { material: materialFile, picture: (file) => { if (file.startsWith('assets/hangar/')) return roomPicture(file); if (!file.startsWith('pictures/')) return fetched(file); const n = file.replace(/^pictures\/|\.webp$/g, ''); return ONCE.has(file) ? pictureOnce(n, { flip: ONCE.flip(file) }) : pictureIn(n); }, late: (file) => LATE[file](), turned, pixels, walls: wallsOf }; // (tests give their own)

const IN = 15, KEPT = 16, NOT = 0, ASKED = 1, HERE = 2, READ = new Set(['pictures/jet-ladder.webp', 'pictures/jet-tape.webp', 'tex/lots_d.webp', 'tex/track_d.webp', 'tex/track_n.webp', 'tex/tunnel.webp', 'tex/partgrit.webp']), DAY = 'earth/', WALLS = 'walls/'; // (Stage's In, Kept; those the C++ makes its texture of itself; stored top row first, read the other way up)
const VIEW = { flight: 1, hangar: 2 }, TIER = ['low', 'medium', 'high', 'ultra'];
const OUTS = 'shadowed shadows posted post screen shadeOn fill lookOn env glass pave hemi envK hdrOn gain threshold pts outputs programs asked busy film'.split(' '); // (Stage's Out, all of it: one left out of the count was read as undefined, and the grade came twice at High)
export const O = Object.fromEntries(OUTS.map((k, i) => [k, IN + i]));
let NAMES = null; // (outputs.h's names, by their numbers)
function names(E) {
  if (NAMES) return NAMES; const all = (what) => { const L = []; for (let i = 0; ; i++) { const a = E.stageName(what, i) >>> 0; if (!a) break; const b = new Uint8Array(E.memory.buffer); let e = a; while (b[e]) e++; L.push(new TextDecoder().decode(b.slice(a, e))); } return L; }, no = (L) => new Map(L.map((n, i) => [n, i]));
  const [layers, facts, maps, pics, mats] = [0, 1, 2, 3, 4].map(all); return (NAMES = { layers: no(layers), facts, maps: no(maps), pics, mats, mat: no(mats) });
}

export class StageK {
  constructor(gfx) {
    const E = (this.E = noWorld().E); this.gfx = gfx; this.N = names(E); this.p = E.stageNew() >>> 0; this.at = E.stageIn(this.p) >>> 0; this.kept = E.stageKept(this.p) >>> 0; this.said = E.stageFacts(this.p) >>> 0; this.pen = new Pen({ def: { order: 0, bits: 1 }, casts: false, gfx }, E, this.p);
    this.nm = this.N.mats.length; this.waits = new Map(); this.holds = new Set(); this.late = new Map(); this.sky = new Map(); this.chain = Promise.resolve(); this.last = null; gfx.onRead = (r) => this.read(r); // (waits: a file -> who asked; late: pictures looked for; sky: a World's weather -> it)
  }
  get v() { const b = this.E.memory.buffer; if (b !== this.buf) { this.buf = b; this.f = new Float64Array(b, this.at, IN + OUTS.length); this.k = new Uint32Array(b, this.kept, (KEPT / 4) * (this.nm * 3 + this.N.pics.length)); this.kb = new Uint8Array(b, this.kept, KEPT * (this.nm * 3 + this.N.pics.length)); } return this.f; }
  out(name) { return this.v[O[name]]; }
  // ---- files
  // a material's number by its file's name, and back
  fileOf(name) { const m = this.N.mat.get(name); if (m) return m; const t = /^(.*)_(sh|hdr)$/.exec(name), b = t && this.N.mat.get(t[1]); return b ? b + this.nm * (t[2] === 'sh' ? 1 : 2) : -1; }
  nameOf(f) { return f < this.nm * 3 ? this.N.mats[f % this.nm] + ['', '_sh', '_hdr'][(f / this.nm) | 0] : this.N.pics[f - this.nm * 3]; }
  idOf(f) { this.v; return this.k[f * 4]; }
  state(f) { this.v; return this.kb[f * KEPT + 8]; }
  // after each call that writes records (once: they are there till the next begins): those sent, and what it asked for sent for
  serve() {
    this.pen.send(); if (!this.v[O.asked]) return; const E = this.E, a = E.stageWants(this.p) >>> 0, L = new Int32Array(E.memory.buffer, a, new Int32Array(E.memory.buffer, a, 1)[0] + 1).slice(1);
    for (const f of L) if (f < this.nm * 3) { const bytes = FILES.material(this.nameOf(f)); bytes.catch(() => {}); this.chain = this.chain.then(() => bytes).then((b) => this.came(f, b), (e) => this.lost(f, e)); } /* (in the order asked for, the downloads side by side) */
    else { const file = this.nameOf(f); if (file.startsWith(WALLS)) Promise.resolve().then(() => FILES.walls(file.slice(WALLS.length), this.gfx)).then((P) => this.walls(f, P)).catch((e) => this.lost(f, e)); else if (!(file in LATE)) Promise.resolve().then(() => FILES.picture(file)).then((im) => this.picture(f, im), (e) => this.lost(f, e)); else this.late.set(f, file); }
  }
  came(f, b) {
    if (this.gfx.dead) return; const E = this.E, a = E.stageRoom(this.p, f, b.byteLength, 0) >>> 0; if (!a) return; /* (nobody wants it now) */ new Uint8Array(E.memory.buffer, a, b.byteLength).set(b); const id = E.stageCame(this.p, f) >>> 0, n = this.nameOf(f); this.gfx.adopt(id, paramsOf(n), n); this.serve(); this.settle(f);
  }
  picture(f, im) {
    if (this.gfx.dead) return; if (!im) return this.lost(f, new Error('no picture')); const E = this.E, g = this.gfx, file = this.nameOf(f), w = im.width, h = im.height;
    if (READ.has(file)) { const d = FILES.pixels(im), a = E.stageRoom(this.p, f, w, h) >>> 0; if (!a) return; new Uint8Array(E.memory.buffer, a, d.length).set(d); E.stageCame(this.p, f); this.serve(); }
    else { const id = E.stagePlace(this.p, f, w, h) >>> 0; if (!id) return; this.serve(); g.flush(); /* (there before its pixels go straight into it) */ g.uploadImage(id, file.startsWith(DAY) ? FILES.turned(im) : im); if (Math.max(w, h) > 1) g.generateMipmaps(id); if (ONCE.has(file)) im.close?.(); }
    this.settle(f);
  }
  // the ways the building walls are put together (kern/facade.h), as the page has them
  // the building walls of a quality: baked, and put into the textures they are given (kern/walls.h Pic: their order; the averages after them)
  walls(f, P) {
    if (this.gfx.dead) return; const L = P.lean, B = L ? { ...flatWalls(P, /high|ultra/.test(this.nameOf(f))), ...L } : bakeWalls(P), E = this.E, g = this.gfx, a = E.stageWalls(this.p, f, P.px, B.n, L ? L.levels.length : B.levels, TEXFMT[L ? L.format : 'srgba8']) >>> 0; if (!a) return; this.serve(); g.flush(); const [solid, colours, data, , mean, , codes, lean, lcodes] = new Uint32Array(E.memory.buffer, a, 9).slice(), all = { width: B.w, height: B.h }; new Uint8Array(E.memory.buffer, a + 36, P.avg.length).set(P.avg);
    for (const [id, d] of [[solid, B.packed], [colours, P.map], [data, P.data]]) if (id) { g.textureData(id, d, all); g.generateMipmaps(id); } g.textureData(mean, P.avg, { width: NCELL, height: P.avg.length / (NCELL * 4) }); for (const [id, d] of [[codes, B.table], [lcodes, B.codes]]) g.textureData(id, d, { width: NCELL, height: 2 });
    if (L) { sendLayers(g, lean, L); return this.settle(f); }
    g.textureData(lean, B.lean, { width: B.n, height: B.n, depth: B.layers }); B.mips.forEach((m, i) => g.textureData(lean, m.data, { level: i + 1, width: m.size, height: m.size, depth: B.layers })); this.settle(f);
  }
  lost(f, e) { if (this.gfx.dead) return; this.why = e; if (f >= this.nm * 3) console.warn(`${this.nameOf(f)}: ${e?.message || e}: drawn without it`); this.E.stageLost(this.p, f); this.serve(); this.settle(f, e); }
  settle(f, e = null) {
    const W = this.waits.get(f); this.waits.delete(f); if (W) for (const [yes, no] of W) if (e) no(e); else yes(this.idOf(f));
    for (const h of [...this.holds]) { const r = this.E.stageReady(this.p, h.p); if (r) { this.holds.delete(h); if (r > 0) h.yes(); else h.fail(e || this.why || new Error('no material')); } }
  }
  // a frame: the pictures the page itself is after, once they are in
  frame() { if (this.late.size) for (const [f, file] of [...this.late]) { const im = FILES.late(file); if (im) { this.late.delete(f); this.picture(f, im); } } }
  // what a layer takes: null, it isn't drawn at this quality; ready: all of it here. more: a picture (kern/stage.h PICT) it takes besides
  hold(id, more = null) { const no = this.N.layers.get(id), p = this.E.holdNew(this.p, no, more === null ? -1 : this.N.pics.indexOf(more)) >>> 0; if (!p) return null; const h = { p, no }; h.ready = new Promise((yes, no_) => { h.yes = yes; h.fail = no_; }); h.ready.catch(() => {}); this.holds.add(h); this.serve(); if (this.E.stageReady(this.p, p)) this.settle(-1); return h; }
  let(h) { this.holds.delete(h); this.E.holdLet(this.p, h.p); this.serve(); }
  // a material for a layer of the page's own: { f, id: a promise }; f -1: it isn't among the layer's OUTPUTS
  material(id, name, twin, sure = false) {
    const m = this.fileOf(name); if (m < 0) throw new Error('no material ' + name); const f = this.E.stageAsk(this.p, this.N.layers.get(id) || 0, m, twin ? 1 : 0, sure ? 1 : 0); this.serve(); if (f < 0) return { f };
    return { f, id: this.state(f) === HERE ? Promise.resolve(this.idOf(f)) : new Promise((yes, no) => { if (!this.waits.has(f)) this.waits.set(f, []); this.waits.get(f).push([yes, no]); }) };
  }
  drop(f) { this.E.stageLet(this.p, f); this.serve(); }
  // ---- the view, and what may change within it: { view, map, tier, facts, look (main.js's), sun, shadows, post, smooth, pace }, ids: its layers
  tell(o) {
    const v = this.v, u = o.grade, b = o.bloom; const now = [VIEW[o.view] || 0, TIER.indexOf(o.tier), o.map == null ? -2 : this.N.maps.get(o.map) ?? -1, o.sun, +o.shadows, +o.post, +o.smooth, u ? 1 : 0, u?.saturation.value || 0, u?.contrast.value || 0, u?.warmth.value || 0, b?.strength ?? 0.5, b?.threshold ?? 4, o.pace, Math.log2(this.gfx.caps.maxAnisotropy || 16)];
    let same = true; for (let i = 0; i < IN; i++) if (v[i] !== now[i]) { v[i] = now[i]; same = false; } return !same;
  }
  view(o, ids) { this.tell(o); const E = this.E, F = this.N.facts.map((n) => (o.facts.has(n) ? +!!o.facts.get(n) : 2)); new Uint8Array(E.memory.buffer, this.said, F.length).set(F); E.areset(); const L = ids.map((i) => this.N.layers.get(i) || 0), a = E.aalloc(L.length * 4) >>> 0; new Int32Array(E.memory.buffer, a, L.length).set(L); E.stageView(this.p, a, L.length); this.serve(); this.told(); if (this.out('shadeOn')) Object.assign(SHADE, { on: true, fill: this.out('fill') }); if (this.out('lookOn')) Object.assign(LOOK, { on: true, env: this.out('env'), glass: this.out('glass') }); Object.assign(GROUND_LOOK, { pave: this.out('pave'), hemi: this.out('hemi'), env: this.out('envK'), film: this.out('film') }); }
  now(o) { if (!this.tell(o)) return; this.E.stageNow(this.p); this.serve(); this.told(); }
  told() { PTS.k = this.out('pts'); HDR.gain = this.out('gain'); if (this.out('hdrOn')) { HDR.on = true; HDR.threshold = this.out('threshold'); } }
  // what is warmed: [a file's name, its variants, its material's number]
  warmed() { this.v; const L = []; for (let f = 0; f < this.nm * 3; f++) { const w = this.kb[f * KEPT + 9]; if (w) L.push([this.nameOf(f), w, this.k[f * 4]]); } return L; }
  // whose a material of the core's is
  whose(id) { this.v; for (let f = 0; f < this.nm * 3; f++) if (this.k[f * 4] === id) return this.nameOf(f); return null; }
  users(f) { this.v; return this.k[f * 4 + 1]; }
  // what of the sky's table came back: a World's light made of it
  read(r) { const E = this.E, a = E.stageReadRoom(r.data.byteLength) >>> 0; new Float32Array(E.memory.buffer, a, r.data.length).set(r.data); const w = E.stageRead(this.p, r.requestId, a) >>> 0; if (w) this.sky.get(w)?.world.applyLighting(); }
}
const STAGES = new WeakMap(); export const stageOf = (gfx) => { const g = gfx.raw || gfx; let S = STAGES.get(g); if (!S) STAGES.set(g, (S = new StageK(g))); return S; }; // (one a renderer)

// ---- a layer set up and drawn in C++ (kern/setup.h): registered as any other (layers.js), its materials and pictures held from its making to its end, its struct one line of the frame's
// (src/showK.js). of(ctx) -> what it is of: { E: the module whose it is, a: its addresses (setup.h layerNew), wx: the weather it reads }, null: none yet (asked again each frame), false: not on this flight. feed(ctx, v, frame):
// its numbers for a frame -> to be seen (streams: also asked in a page frame the renderer skips, for what it sends meanwhile); null: not a line of this frame at all. more(ctx): a picture it takes that only the page knows of. a may be a function: what it puts in the module's arena lies there till the layer is made. over(ctx, C): it is gone. tiers: the quality may change while it is up (the hangar's): it is made again once what that one takes is there, drawn as it was till then. still(ctx, C) -> false: what it is of is another one now, it is made again
export function drawn(id, { of, feed = (ctx) => ctx.on, made = null, still = null, over = null, streams = false, tiers = false, more = null, ...def }) {
  registerLayer({
    id, views: ['flight'], ...def,
    async create(ctx) { ctx.C = null; if (of(ctx) === false) return; const S = (ctx.stage = stageOf(ctx.gfx)); if (!(ctx.hold = S.hold(id, more?.(ctx) ?? null))) return; ctx.tier = S.v[1]; await ctx.hold.ready; ctx.held = true; make(ctx); },
    update(ctx, frame) { if (!ctx.held) return; if (tiers && ctx.tier !== ctx.stage.v[1]) again(ctx); if (ctx.C && still && !still(ctx, ctx.C)) end(ctx); if (!ctx.C && !make(ctx)) return; const on = feed(ctx, ctx.C.line.v, frame); if (on != null) ctx.C.line.go(on); },
    ...(streams ? { stream(ctx, frame) { const C = ctx.C; if (frame.draw || !C || !frame.camera || (still && !still(ctx, C)) || feed(ctx, C.line.v, frame) == null) return; const p = frame.camera.position; C.E.showStream(C.line.at, p.x, p.y, p.z); C.pen.send(); } } : {}),
    dispose(ctx) { end(ctx); if (ctx.hold) ctx.stage.let(ctx.hold); if (ctx.next) ctx.stage.let(ctx.next); ctx.hold = ctx.next = null; },
  });
  function end(ctx) {
    const C = ctx.C, S = ctx.stage; if (!C) return; ctx.C = null; C.line.end(); C.E.layerEnd(C.E === S.E ? S.p : 0, ctx.hold.no, C.p); C.pen.p = 0; C.pen.send(); ctx.pen = null; over?.(ctx, C); if (C.E !== S.E) letGo(C.E);
    if (C.wx) { const p = C.wx.p; C.wx.let(); if (!--C.sky.n) S.sky.delete(p); }
  }
  function again(ctx) {
    const S = ctx.stage; if (ctx.next) S.let(ctx.next); ctx.tier = S.v[1]; const h = (ctx.next = S.hold(id)); h?.ready.then(() => { if (ctx.next !== h) return; end(ctx); S.let(ctx.hold); ctx.hold = h; ctx.next = null; make(ctx); }, () => {});
  }
  function make(ctx) {
    const o = of(ctx); if (!o) return false; const S = ctx.stage, { E, a = [], wx = null } = o; if (E !== S.E) keep(E); /* (its World may go first) */ begun(E); /* (before its first records: what is made ahead of that would be another renderer's) */ E.areset(); const L = typeof a === 'function' ? a(E) : a, at = E.aalloc(L.length * 8 + 8) >>> 0; new Float64Array(E.memory.buffer, at, L.length).set(L);
    const C = (ctx.C = { E, p: 0, wx, sky: null }); if (wx) { wx.hold(); C.sky = S.sky.get(wx.p); if (!C.sky) S.sky.set(wx.p, (C.sky = { n: 0, world: ctx.flight.world })); C.sky.n++; }
    ctx.pen = C.pen = new Pen(ctx, E, (C.p = E.layerNew(S.p, ctx.hold.p, at) >>> 0), null); C.pen.send(); C.line = show().line(E.layerKind(ctx.hold.no), E, C.p, C.pen, ctx.def); made?.(ctx, C); return true;
  }
}
// what the sky's, the clouds' and the weather's layers are of: the frame's air, their World's weather; more: what else
export const aloft = (more) => ({ life: 'world', of(ctx) { const wx = ctx.flight?.world?.wx; if (!wx) return false; const A = air(); return { E: A.E, a: [A.p, more ? more(ctx, wx) : wx.p], wx }; }, feed(ctx, v, frame) { inAir(ctx, frame); return ctx.on; } });
export const inAir = (ctx, { camera, n }) => air().step(ctx.flight, ctx.scene || ctx.flight?.scene, camera, n);
