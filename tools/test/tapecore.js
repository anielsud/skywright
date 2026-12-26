// A renderer made of maps, for the Node suites of what the C++ draws (kern/pen.h): it takes a layer's records as the real one does (gfx/core), keeps
// what they make, and says what the real one would refuse: an id made twice or used when it's gone, something dropped while it's in use, numbers
// past a set's end, a record of the wrong length. ctx: what a layer's Pen (src/gfx/pen.js) needs of the page.
import { PARAM_WORDS } from '../../src/gfx/gfx.js';
import { MATS, paramsOf } from '../../src/gfx/matNames.js';
const NAME = { 0x0101: 'mesh', 0x0110: 'tex', 0x0130: 'mi', 0x0140: 'draw', 0x0150: 'set', 0x0170: 'target', 0x0180: 'view', 0x0160: 'skin' };
export class TapeCore {
  constructor() { this.mesh = new Map(); this.tex = new Map(); this.mi = new Map(); this.draw = new Map(); this.set = new Map(); this.target = new Map(); this.view = new Map(); this.skin = new Map(); this.materials = new Map(); /* (those C++ made: number -> how many bytes) */ this.warm = []; this.bad = []; this.given = new Set(); this.records = 0; this.words = 0; }
  // something the page made: its id
  give(kind, id, o = {}) { this[kind].set(id, o); this.given.add(kind + id); return id; }
  ctx(def = { order: 5, bits: 1 }, casts = false) { return { def, casts, gfx: { sent: { drawables: 0, meshes: 0, textures: 0, sets: 0, mis: 0, meshBytes: 0, texBytes: 0, instBytes: 0 }, records: (mem, at, words, count) => this.apply(mem, at, words, count) } }; }
  // ids for a layer's materials by name, and back
  static mats(names) { return Object.fromEntries(names.map((n) => [n, MATS.indexOf(n) + 1000])); }
  matOf(id) { return this.named?.get(id) || MATS[id - 1000]; } // (named: a page's own numbers of them)
  no(why) { if (this.bad.length < 20) this.bad.push(why); }
  live(kind, id) { const o = this[kind].get(id); if (!o) this.no(`${kind} ${id} isn't there`); return o; }
  make(kind, id, o) { if (!id || this[kind].has(id)) this.no(`${kind} ${id} made twice`); this[kind].set(id, o); return o; }
  drop(kind, id) {
    if (!this.live(kind, id)) return; const used = (k, f) => { for (const [i, o] of this[k]) if (f(o)) this.no(`${kind} ${id} dropped while ${k} ${i} uses it`); }; if (this.given.has(kind + id)) this.no(`${kind} ${id} is the page's`);
    if (kind === 'mesh') used('draw', (o) => o.mesh === id); if (kind === 'mi') used('draw', (o) => o.mi === id); if (kind === 'draw') used('set', (o) => o.draw === id); if (kind === 'tex') { used('mi', (o) => Object.values(o.tex).includes(id)); used('target', (o) => o.colour === id || o.depth === id); } if (kind === 'skin') used('draw', (o) => o.skin === id); if (kind === 'target') used('view', (o) => o.target === id);
    this[kind].delete(id);
  }
  // the texture an instance reads by a name, and how
  texOf(mi, name) { const m = this.mi.get(mi), p = paramsOf(m.name).find(([n]) => n === name); return p ? { id: m.tex[p[1]], how: m.how[p[1]] } : null; }
  par(mi, name) { const m = this.mi.get(mi), p = paramsOf(m.name).find(([n]) => n === name); return m.par[p[1]]; }
  apply(mem, at, words, count) {
    const u = new Uint32Array(mem, at, words), f = new Float32Array(mem, at, words); let k = 0, n = 0; this.records += count; this.words += words;
    while (k < words) {
      const op = u[k] & 0xffff, far = u[k] >>> 31, flags = (u[k] >>> 16) & 0x7fff, size = u[k + 1] / 4, p = k + 2, box = (q) => ({ center: [...f.subarray(q, q + 3)], half: [...f.subarray(q + 3, q + 6)] }); let used = size;
      const data = (head, bytes) => { const a = far ? u[p + size - 2] : at + (p + head) * 4, have = far ? u[p + size - 1] & ~1 : (size - head) * 4; if (far && u[p + size - 1] & 1) this.owned?.push(a); /* (a block that is the core's from here on) */ if (have !== ((bytes + 3) & ~3)) this.no(`record ${op.toString(16)}: ${have} bytes, not ${bytes}`); used = far ? head + 2 : head + ((bytes + 3) >> 2); return mem.slice(a, a + bytes); };
      if (op === 0x0101) { const na = u[p + 3] >>> 24, nb = (u[p + 3] >>> 16) & 255, M = this.make('mesh', u[p], { verts: u[p + 1], nix: u[p + 2], writes: 0, had: {}, bufs: Array(nb).fill(null), ix: null, wide: (u[p + 3] & 255) * 2, prim: (u[p + 3] >>> 8) & 255, box: box(p + 4), attrs: [] }); used = 10 + na * 3; for (let a = 0; a < na; a++) { const w = u[p + 10 + a * 3]; M.attrs.push({ slot: w & 255, buf: (w >>> 8) & 255, type: (w >>> 16) & 255, at: u[p + 11 + a * 3], stride: u[p + 12 + a * 3] }); } }
      else if (op === 0x0102) { const M = this.live('mesh', u[p]), d = data(4, u[p + 3]); if (M) { M.writes++; /* (whole, or a run of it: had: how far it came, run after run) */
        const q = u[p + 1], ix = q === 0xff, A = ix || M.attrs.find((x) => x.buf === q), all = ix ? M.nix * M.wide : A ? M.verts * A.stride : 0, off = u[p + 2], end = off + d.byteLength; if (!A || end > all) { this.no(`mesh ${u[p]} buffer ${q}: bytes to ${end} of ${all}`); } else {
          if (off <= (M.had[q] || 0)) M.had[q] = Math.max(M.had[q] || 0, end); let B = ix ? M.ix?.buffer : M.bufs[q]; if (d.byteLength === all) B = d; else { B ||= new ArrayBuffer(all); new Uint8Array(B, off).set(new Uint8Array(d)); }
          if (ix) { M.ix = new (M.wide === 4 ? Uint32Array : Uint16Array)(B); for (const v of new M.ix.constructor(d)) if (v >= M.verts) { this.no(`mesh ${u[p]}: a corner ${v} of ${M.verts}`); break; } } else M.bufs[q] = B; } } }
      else if (op === 0x0110) { this.make('tex', u[p], { w: u[p + 1], h: u[p + 2], layers: u[p + 3], format: u[p + 4] & 255, levels: (u[p + 4] >>> 16) & 255, usage: u[p + 4] >>> 24 }); used = 5; }
      else if (op === 0x0111) { /* (all of it, or a part) */
        const T = this.live('tex', u[p]), d = data(9, u[p + 8]), [x, y] = [u[p + 2], u[p + 3]], [w, h] = [u[p + 5], u[p + 6]]; if (T) {
          T.writes = (T.writes || 0) + 1; const z = { 1: 4, 2: 4, 4: 16, 5: 1 }[T.format]; if (T.layers > 1 || u[p + 1]) { /* (a layered one, or a smaller level of one: always whole) */ const v = u[p + 1], side = (n) => Math.max(1, n >> v); if (v >= T.levels || x || y || u[p + 4] || w !== side(T.w) || h !== side(T.h) || u[p + 7] !== T.layers || d.byteLength !== w * h * z * T.layers) this.no(`texture ${u[p]}: level ${v}, ${d.byteLength} bytes for ${w} x ${h} x ${u[p + 7]} of ${T.w} x ${T.h} x ${T.layers}, ${T.levels} levels`); else if (v) (T.mips ||= [])[v] = d; else T.data = d; } else { const whole = !x && !y && w === T.w && h === T.h; if (u[p + 1] || x + w > T.w || y + h > T.h || (z ? d.byteLength !== w * h * z : !whole) || (!whole && !T.data)) this.no(`texture ${u[p]}: ${d.byteLength} bytes for ${w} x ${h} at ${x}, ${y} of ${T.w} x ${T.h}`);
          else if (whole) T.data = d; else { const D = new Uint8Array(T.data.byteLength), S = new Uint8Array(d); D.set(new Uint8Array(T.data)); for (let k = 0; k < h; k++) D.set(S.subarray(k * w * z, (k + 1) * w * z), ((y + k) * T.w + x) * z); T.data = D.buffer; } }
        }
      }
      else if (op === 0x0113) { const T = this.live('tex', u[p]); if (T) { if (!T.data || T.levels < 2) this.no(`texture ${u[p]}: no smaller levels to make`); T.mips = true; } used = 1; }
      else if (op === 0x0120) { if (this.materials.has(u[p])) this.no(`material ${u[p]} made twice`); this.materials.set(u[p], (size - 1) * 4 - (flags & 3)); this.files?.push({ id: u[p], bytes: mem.slice(at + (p + 1) * 4, at + (p + 1) * 4 + this.materials.get(u[p])), names: [] }); used = size; } /* (whoever makes it says which it is: named) */
      else if (op === 0x0121) { this.files?.findLast((q) => q.id === u[p]).names.push([String.fromCharCode(...new Uint8Array(mem, at + (p + 3) * 4, u[p + 2])), u[p + 1]]); used = size; }
      else if (op === 0x0123) { if (!this.materials.delete(u[p])) this.no(`material ${u[p]} isn't there`); for (const [i, o] of this.mi) if (o.of === u[p]) this.no(`material ${u[p]} dropped while mi ${i} uses it`); this.named?.delete(u[p]); used = 1; }
      else if (op === 0x0124) { for (let q = 0; q < u[p]; q++) this.warm.push([u[p + 2 + q * 2], u[p + 3 + q * 2], u[p + 1]]); used = 2 + u[p] * 2; }
      else if (op === 0x0172) { this.live('target', u[p + 1]); (this.asks ||= []).push({ id: u[p], target: u[p + 1], x: u[p + 2], y: u[p + 3], w: u[p + 4], h: u[p + 5] }); used = 6; }
      else if (op === 0x0250 || op === 0x0251) { this[op & 1 ? 'post' : 'shade'] = [...u.subarray(p, p + 4), ...f.subarray(p + 4, p + 12)]; used = 12; } /* (the sun's shadows, the effects on the whole picture: as last said) */
      else if (op === 0x0130) { this.make('mi', u[p], { of: u[p + 1], name: this.matOf(u[p + 1]) || `material ${u[p + 1]}`, tex: {}, how: {}, par: {} }); if (!this.matOf(u[p + 1])) this.no(`material ${u[p + 1]} isn't there`); used = 2; }
      else if (op === 0x0131 || op === 0x0132) { const M = this.live('mi', u[p]), pid = u[p + 1] & 0xffff; if (M && !paramsOf(M.name).some(([, q]) => q === pid)) this.no(`${M.name} has no parameter ${pid}`); if (op === 0x0132) { this.live('tex', u[p + 2]); if (M) { M.tex[pid] = u[p + 2]; M.how[pid] = u[p + 3]; } used = 4; } else { const w = PARAM_WORDS[(u[p + 1] >>> 16) & 255] * u[p + 2]; if (M) M.par[pid] = [...f.subarray(p + 3, p + 3 + w)]; used = 3 + w; } }
      else if (op === 0x0140) { this.live('mesh', u[p + 1]); this.live('mi', u[p + 2]); this.make('draw', u[p], { mesh: u[p + 1], mi: u[p + 2], from: u[p + 4], count: u[p + 5], bits: u[p + 6] & 255, order: (u[p + 6] >>> 8) & 255, shown: !((u[p + 6] >>> 16) & 8), cast: !!((u[p + 6] >>> 16) & 2), cull: !!((u[p + 6] >>> 16) & 1), m: [...f.subarray(p + 7, p + 23)] }); used = 23; }
      else if (op === 0x0133) { const M = this.live('mi', u[p]), mask = u[p + 1], o = u[p + 2]; if (M) { const S = (M.state ||= { back: null }); if (mask & 1) { S.cull = o & 255; S.both = (u[p + 3] >>> 16) & 255; } if (mask & 2) S.writes = (o >>> 8) & 255; if (mask & 4) S.tests = (o >>> 16) & 255; if (mask & 16) S.back = [f[p + 4], f[p + 5]]; if (mask & 256) S.least = f[p + 6]; if (mask & ~407) this.no(`a state of ${mask} isn't known here`); } used = 7; }
      else if (op === 0x0142) { const D = this.live('draw', u[p]); this.live('mi', u[p + 1]); if (D) D.mi = u[p + 1]; used = 2; }
      else if (op === 0x0150) { const D = this.live('draw', u[p + 1]), cap = u[p + 2]; if (!(cap >= 1 && cap <= 32767)) this.no(`a set of ${cap}`); for (const s of this.set.values()) if (s.draw === u[p + 1]) this.no(`draw ${u[p + 1]} has a set`); if (D) for (const [i, o] of this.draw) if (o.mi === D.mi && i !== u[p + 1]) this.no(`the material instance of draw ${u[p + 1]} is draw ${i}'s too`); const M = D && this.mi.get(D.mi); if (M && !paramsOf(M.name).some(([n, q]) => q === u[p + 5] && /inst/i.test(n))) this.no(`${M.name}: its set by parameter ${u[p + 5]}`);
        this.make('set', u[p], { draw: u[p + 1], cap, texels: u[p + 3], count: u[p + 6], box: box(p + 7), rec: new Float32Array(cap * u[p + 3] * 4), has: 0, blocks: null, kept: false }); used = 13; }
      else if (op === 0x0151) { const S = this.live('set', u[p]); if (S) { const w = S.texels * 4, d = new Float32Array(data(3, u[p + 2] * w * 4)); if (u[p + 1] + u[p + 2] > S.cap) this.no(`set ${u[p]}: records to ${u[p + 1] + u[p + 2]} of ${S.cap}`); else S.rec.set(d, u[p + 1] * w); S.has = u[p + 1] + u[p + 2]; } }
      else if (op === 0x0152) { const S = this.live('set', u[p]); if (S) { S.count = u[p + 1]; if (S.count > S.cap) this.no(`set ${u[p]}: ${S.count} of ${S.cap}`); } used = 2; }
      else if (op === 0x0154) { const S = this.live('set', u[p]); if (S) S.box = box(p + 1); used = 7; }
      else if (op === 0x0155) { const S = this.live('set', u[p]), nb = u[p + 1], d = data(4, nb * 32); if (S) { const w = new Uint32Array(d), g = new Float32Array(d); S.within = f[p + 2]; S.blocks = Array.from({ length: nb }, (_, b) => ({ first: w[b * 8], n: w[b * 8 + 1], box: [...g.subarray(b * 8 + 2, b * 8 + 8)] })); let end = 0; for (const b of S.blocks) { if (b.first < end || b.first + b.n > S.cap) this.no(`set ${u[p]}: a block at ${b.first}, ${b.n} long, after ${end}`); end = b.first + b.n; } } }
      else if (op === 0x0160) { if (!(u[p + 1] >= 1 && u[p + 1] <= 256)) this.no(`a skin of ${u[p + 1]} bones`); this.make('skin', u[p], { n: u[p + 1], m: null, sent: 0 }); used = 2; }
      else if (op === 0x0161) { const S = this.live('skin', u[p]), n = u[p + 2], d = new Float32Array(data(3, n * 64)); if (S) { if (u[p + 1] + n > S.n) this.no(`skin ${u[p]}: bones to ${u[p + 1] + n} of ${S.n}`); if (!d.every(Number.isFinite)) this.no(`skin ${u[p]}: a bone that isn't a number`); (S.m ||= new Float32Array(S.n * 16)).set(d, u[p + 1] * 16); S.sent++; } }
      else if (op === 0x0163) { const D = this.live('draw', u[p]); this.live('skin', u[p + 1]); if (D) { D.skin = u[p + 1]; const M = this.mesh.get(D.mesh), has = (s) => M?.attrs.some((a) => a.slot === s); if (!has(5) || !has(6)) this.no(`draw ${u[p]}: a skin, and no bones in its mesh`); } used = 2; }
      else if (op === 0x0170) { this.live('tex', u[p + 1]); if (u[p + 2]) this.live('tex', u[p + 2]); this.make('target', u[p], { colour: u[p + 1], depth: u[p + 2] }); used = 6; }
      else if (op === 0x0180) { if (u[p + 2]) this.live('target', u[p + 2]); /* (none: the screen) */ this.make('view', u[p], { target: u[p + 2], kind: u[p + 3], asked: 0 }); used = 4; }
      else if (op === 0x0182) { const V = this.live('view', u[p]); if (V) V.asked++; used = 2; }
      else if (op === 0x0204) { const V = this.live('view', u[p]); if (V) V.size = [u[p + 3], u[p + 4]]; used = 5; }
      else if (op === 0x0201) { const V = this.live('view', u[p]); if (V) V.camera = [...new Float64Array(mem.slice(at + (p + 2) * 4, at + (p + 70) * 4))]; used = 70; } else if (op === 0x0202) { const V = this.live('view', u[p]); if (V) V.clear = [u[p + 1], ...f.subarray(p + 2, p + 6)]; used = 6; } else if (op === 0x0203) { const V = this.live('view', u[p]); if (V) V.bits = u[p + 1]; used = 2; }
      else if (op === 0x0210) { used = 1 + u[p] * 17; for (let q = 0; q < u[p]; q++) { const D = this.live('draw', u[p + 1 + q * 17]); if (D) D.m = [...f.subarray(p + 2 + q * 17, p + 18 + q * 17)]; } }
      else if (op === 0x0212) { used = 1 + u[p]; for (let q = 1; q <= u[p]; q++) { const D = this.live('draw', u[p + q] & 0x7fffffff); if (D) D.shown = u[p + q] >>> 31 === 1; } }
      else if (op === 0x0213) { const D = this.live('draw', u[p]); if (D) { D.from = u[p + 1]; D.count = u[p + 2]; if (D.count !== 0xffffffff && D.from + D.count > (this.mesh.get(D.mesh)?.nix ?? 0)) this.no(`draw ${u[p]}: to ${D.from + D.count} of its mesh`); } used = 3; }
      else if (op === 0x0214) { const D = this.live('draw', u[p]); if (D) { D.order = u[p + 1] & 63; D.rank = u[p + 1] >>> 16; } used = 2; }
      else if (op === 0x0216) { const D = this.live('draw', u[p]), fl = u[p + 1]; used = fl & 8 ? 10 : fl & 4 ? 9 : 8; if (D) D.within = { near: fl & 8 ? f[p + 9] : 0, flags: fl, box: [...f.subarray(p + 2, p + 8)], inView: !!(fl & 1), nearFirst: !!(fl & 2), far: fl & 4 ? f[p + 8] : 0 }; }
      else if (op === 0x021c) { const D = this.live('draw', u[p]), k = u[p + 1], fl = u[p + 3], lv = fl & 16 ? 1 : 0, w = p + 4 + lv; used = 4 + lv + k * 8; if (D) { D.parts = { near: f[p + 2], flags: fl & 255, cull: !!(fl & 1), far: !!(fl & 2), gap: fl >>> 8, levels: lv ? f[p + 4] : 0, list: Array.from({ length: k }, (_, i) => { const q = w + i * 8; return { from: u[q], count: lv ? u[q + 1] & 0x3fffffff : u[q + 1], level: lv ? u[q + 1] >>> 30 : 0, box: [...f.subarray(q + 2, q + 8)] }; }) }; let end = 0; const all = this.mesh.get(D.mesh)?.nix ?? 0; for (const q of [...D.parts.list].sort((a, b) => a.from - b.from)) { /* (sorted, and cut to what of it is drawn, by the renderer) */ if (!lv && q.from < end) this.no(`draw ${u[p]}: a piece at ${q.from}, before ${end}`); end = q.from + q.count; if (end > all) this.no(`draw ${u[p]}: a piece to ${end} of ${all}`); } } }
      else if (op === 0x021d) { used = 1 + u[p] * 2; for (let q = 0; q < u[p]; q++) { const D = this.live('draw', u[p + 1 + q * 2]); if (D) D.cast = !!(u[p + 2 + q * 2] & 2); } }
      else if (op === 0x0217) { used = 12; const g = new Float64Array(mem.slice(at + (p + 4) * 4, at + (p + 12) * 4)); this.occ = { on: !!u[p], max: u[p + 1], corners: u[p + 2], r: g[0], tile: g[1], x0: g[2], z0: g[3] }; }
      else if (op === 0x0218) { const D = this.live('draw', u[p]), n = u[p + 1], w = new Float64Array(mem.slice(at + (p + 2) * 4, at + (p + 2 + n * 38) * 4)), v = new Int32Array(w.buffer); used = 2 + n * 38; if (D) { D.hides = Array.from({ length: n }, (_, i) => ({ x: w[i * 19], y: w[i * 19 + 1], z: w[i * 19 + 2], hl: w[i * 19 + 5], dk: v[i * 38 + 37] })); D.live = undefined; } }
      else if (op === 0x0219) { const D = this.live('draw', u[p]), n = u[p + 1]; used = 2 + n * 12; if (D) D.tested = [...new Float64Array(mem.slice(at + (p + 2) * 4, at + (p + 2 + n * 12) * 4))]; }
      else if (op === 0x021a) { used = 1 + u[p]; for (let q = 1; q <= u[p]; q++) { const D = this.live('draw', u[p + q] & 0x7fffffff); if (D) { if (!D.hides) this.no(`draw ${u[p + q] & 0x7fffffff} hides nothing`); D.live = u[p + q] >>> 31 === 1; } } }
      else if (op === 0x021b) { used = 1 + u[p]; this.dead ||= new Set(); if (flags & 1) this.dead.clear(); for (let q = 1; q <= u[p]; q++) if (u[p + q] >>> 31) this.dead.add(u[p + q] & 0x7fffffff); else this.dead.delete(u[p + q] & 0x7fffffff); }
      else if (op === 0x0220) { if (flags) this.live('view', flags); used = 1 + u[p] * 5; for (let q = p + 1; q < p + used; q += 5) (this.slots ||= new Map()).set(u[q], [...f.subarray(q + 1, q + 5)]); } /* (the frame-wide numbers: slots) */
      else if ([0x0103, 0x0112, 0x0134, 0x0141, 0x0153, 0x0171, 0x0181, 0x0162].includes(op)) { this.drop({ 0x0103: 'mesh', 0x0112: 'tex', 0x0134: 'mi', 0x0141: 'draw', 0x0153: 'set', 0x0171: 'target', 0x0181: 'view', 0x0162: 'skin' }[op], u[p]); used = 1; }
      else if (op === 0x0252) { used = 43; this.screen = { flags: u[p], mats: [...u.subarray(p + 1, p + 6)].map((m) => this.named?.get(m) ?? m), n: [...f.subarray(p + 6, p + 43)] }; } /* (the effects on the whole picture) */
      else this.no(`record ${op.toString(16)} isn't known here`);
      if (used !== size) this.no(`record ${op.toString(16)}: ${size} words, not ${used}`); k = p + size; n++;
    }
    if (n !== count) this.no(`${n} records, not ${count}`);
  }
  // what is still there that the page didn't make (none once a layer is dropped)
  left() { const L = []; for (const kind of Object.values(NAME)) for (const id of this[kind].keys()) if (!this.given.has(kind + id)) L.push(kind + ' ' + id); return L; }
  // whether all of a mesh has come
  whole(id) { const M = this.mesh.get(id); return !!M && M.bufs.every((_, k) => M.had[k] === M.verts * M.attrs.find((a) => a.buf === k).stride) && (!M.nix || M.had[255] === M.nix * M.wide); }
  // the shown drawables with their sets
  shown() { const by = new Map(); for (const s of this.set.values()) by.set(s.draw, s); return [...this.draw].filter(([, d]) => d.shown).map(([id, d]) => ({ id, ...d, name: this.mi.get(d.mi)?.name, set: by.get(id) || null })); }
}
