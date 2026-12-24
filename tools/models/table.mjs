// The stored parts (partModels.js: a header in JSON) as the one table the compiled code reads (kern/build/model.h): lists of fixed records, and what each
// part says of itself as numbers in a fixed order. tableOf(H) -> { bytes, words }: words: every name in it, by its number.
/* a tag's layout: a string a field: n number, w word, o node, m paint, b yes or no, v3/v4/m4 so many numbers; [x] a list, its length first (-1: none); { } its fields in this order; ? may not be there (NaN, -1) */
const SEC = { x: 'n', y: 'n', zLE: 'n', chord: 'n' }, RING = { z: 'n', hw: 'n', top: 'n', bot: 'n', n: 'n' };
export const LAYOUT = {
  body: { prof: [['n']], sx: 'n', sy: 'n', rise: ['n'], segs: 'n', skin: 'o' }, controls: [{ obj: 'o', strip: 'n', role: 'w', pivot: 'o', inv: 'm4', secs: [SEC] }],
  surfaces: [{ pos: 'v3', n: 'v3', f: 'v3', s: 'v3', area: 'n', role: 'w', chord: 'n', ar: 'n' }], slats: [{ obj: 'o', chord: 'n' }], spoilers: [{ obj: 'o' }], exhaust: { from: ['v3'], r: 'n' },
  feet: [{ p: 'v3', d: 'v3', r: 'n', kind: 'w', mat: 'm', on: 'w', reach: 'n', back: 'n' }], tube: { prof: [['n']], sx: 'n', sy: 'n', rise: ['n'], z0: 'n', z1: 'n', secs: ['n'] }, noseCap: { obj: 'o', front: 'v3' }, capsuleSeat: 'v3',
  seats: [{ p: 'v3', s: 'n', role: 'w', ctl: 'w', rider: 'w', knees: 'w', stance: 'w', lean: 'n', ground: 'n', hz0: 'n', pegs: ['v3'], legs: { hip: 'n', knee: 'n' }, saddle: [RING], around: [[RING]], helm: { col: 'v3', tilt: 'n' }, fit: { at: 'v3', dims: 'v4', floor: 'n', feet: 'w' },
    controls: { stickBase: 'v3', stickLen: 'n', collBase: 'v3', collLen: 'n', pedZ: 'n', pedY: 'n', thrBase: 'v3', thrLen: 'n', colBase: 'v3', colLen: 'n', col: 'v3', tilt: 'n', qr: 'n', toeBrakes: 'n', grips: 'w' }, harness: 'b', adjust: { pedZ: ['n'], seatZ: ['n'], seatY: ['n'] },
    obstacles: [{ name: 'w', box: 'v3', size: 'v3', rot: 'v3', plane: 'v3', at: 'v3', capsule: ['v3'], r: 'n', inside: [['n']], below: 'w', top: 'n', ey: 'n', wBelow: 'n', parts: ['w'] }] }],
  corner: { r: 'n', w: 'n', len: 'n', arm: 'n', strut: 'o', fixed: 'o', part: 'o', steer: 'b', mats: { arm: 'm', dark: 'm', shock: 'm', chrome: 'm', spring: 'm' } }, bikeEngine: { four: 'b' }, rigid: ['o'], hug: ['o'], grips: [{ o: 'o', p: 'v3' }],
  bike: { steer: 'o', slide: 'o', arm: 'o', spin: 'o', body: 'o', shaft: 'o', spring: 'o', rakeQ: 'v4', ca: 'n', Lf: 'n', lug: 'v3', top: 'v3', py: 'n', La: 'n', len: 'n', bL: 'n', sL: 'n' },
  fit: [{ kind: 'w', p: 'v3', w: 'n', d: 'n', noTub: 'b' }], tubFit: { hi: 'b' }, occluders: [['n']], cabinLamps: [{ p: 'v3', d: 'v3', cone: ['n'], k: 'n', r: 'n' }], interior: [{ below: 'w', inside: [['n']], box: 'v3', size: 'v3' }],
  trim: 'w', openOk: 'w', floatOk: 'w', route: 'w', bikeWheel: 'w', axleHalf: 'n', hugMin: 'n', seatRail: 'n', ...Object.fromEntries(['spinnerMesh', 'spinner', 'disc', 'prop', 'fan', 'flame', 'flameCore', 'strut', 'spike', 'bulb', 'navHead', 'wheels', 'wheelsFixed', 'rim', 'screen'].map((k) => [k, 'o'])),
};
export const YES = ['cosmetic', 'decal', 'planeLight', 'near', 'isDisc', 'ab', 'glassSkirt', 'noShadow', 'footTarget', 'keepShape', 'steer', 'rigFallback', 'hull', 'cabinDeep', 'screenGlass', 'ownTub', 'navLens']; // (a tag that is only yes: a bit each)
export const TAGS = Object.keys(LAYOUT).concat('navLensOf'); /* (navLens is yes on the lens itself, and which it is on its part) */
import { REST } from '../../src/liveDisplays.js';
const SIGNALS = Object.keys(REST), ODD = { z: -0, i: Infinity, j: -Infinity, n: NaN }, WIDE = { v3: 3, v4: 4, m4: 16 };
export const KINDS = [['Float32Array', 4], ['Uint16Array', 2], ['Uint32Array', 4], ['Float64Array', 8], ['Int8Array', 1], ['Uint8Array', 1]], ATTRS = ['position', 'normal', 'uv', 'uv1'];

export function tableOf(H, base, bytes) { // (base, bytes: where the arrays begin in the file, and it: numbers a tag keeps as an array are read out)
  const words = [''], wn = new Map([['', 0]]), word = (s) => { if (!wn.has(s)) { wn.set(s, words.length); words.push(s); } return wn.get(s); }, nums = [], says = [], nodes = [], places = [], lists = [], paints = [], args = [], panels = [], items = [], screens = [];
  const arrayOf = (k) => { const [at, n, kind] = H.arrays[k], b = KINDS[kind][1], o = base + at, w = new Uint8Array(n * b); for (let j = 0; j < b; j++) for (let i = 0; i < n; i++) w[i * b + j] = bytes[o + j * n + i]; return [...new globalThis[KINDS[kind][0]](w.buffer)]; };
  const lay = (v, L, same) => {
    if (v?.$ === 'is') v = same[v.k] = v.v; else if (v?.$ === 'same') { if (!(v.v in same)) throw new Error('a repeat before what it repeats'); v = same[v.v]; } if (v?.$ === 'num') v = v.v === 'u' ? undefined : ODD[v.v]; if (v?.$ === 'array') v = arrayOf(v.v);
    if (Array.isArray(L)) { if (v == null) { nums.push(-1); return; } if (!Array.isArray(v)) throw new Error(`not a list: ${JSON.stringify(v).slice(0, 200)}`); nums.push(v.length); for (const q of v) lay(q, L[0], same); return; }
    if (typeof L === 'object') { nums.push(v == null ? 0 : 1); if (v == null) return; const more = Object.keys(v).filter((k) => !(k in L)); if (more.length) throw new Error(`no place for ${more}`); for (const k in L) lay(v[k], L[k], same); return; }
    if (WIDE[L]) { const a = v == null ? [] : Array.isArray(v) ? v : v.v; for (let k = 0; k < WIDE[L]; k++) lay(a.length ? a[k] : NaN, 'n', same); return; }
    if (v == null) { nums.push(L === 'n' ? NaN : L === 'b' || L === 'w' ? 0 : -1); return; }
    if (L === 'o' || L === 'm') { if (v.$ !== (L === 'o' ? 'node' : 'mat')) throw new Error(`not a ${L}: ${JSON.stringify(v)}`); nums.push(v.v); return; } if (L === 'w') { nums.push(word(v)); return; } if (L === 'b') { nums.push(v ? 1 : 0); return; }
    if (typeof v !== 'number') throw new Error(`not a number: ${JSON.stringify(v)}`); nums.push(v);
  };
  /* a paint: [factory, name, how many it is asked with, where they are], a copy of its own a build; what it's asked with: [kind, value]: 0 none, 1 number, 2 word, 3 the part's colour, 4 another paint, 5 yes or no, 6 a list of numbers: where, its length first */
  const flat = (x) => { const L = x && typeof x === 'object' ? (Array.isArray(x) ? x : Object.values(x)).flat(3) : null; return L?.every((q) => typeof q === 'number') ? L : null; };
  const FACT = { M: 0, PM: 1, N: 2 }, paintOf = ([f, name, a, own]) => { const A = a.map((x) => (x == null ? [0, 0] : x === '$c' ? [3, 0] : x?.m ? [4, inner(x.m)] : typeof x === 'string' ? [2, word(x)] : typeof x === 'boolean' ? [5, x ? 1 : 0] : typeof x === 'number' ? [1, x] : flat(x) ? [6, (nums.push(flat(x).length, ...flat(x)), nums.length - flat(x).length - 1)] : (() => { throw new Error(`a paint asked with ${JSON.stringify(x)}`); })())), first = args.length / 2; args.push(...A.flat()); return [FACT[f], word(name), A.length, first, own ? 1 : 0]; };
  const late = [], inner = (m) => { late.push(m); return H.mats.length + late.length - 1; }; for (const m of H.mats) paints.push(paintOf(m)); for (let k = 0; k < late.length; k++) paints.push(paintOf(late[k])); // (a paint in another's asking: after them all)
  /* a live panel (liveDisplays.js): [paint, 1 dark 2 plain, its moving pieces: from, how many, its screens: from, how many]. A piece: [points, colours, uvs, corners (arrays), what it follows: 0 nothing 1 a number 2 a signal, which signal, 0 1 turns 2 a lamp, 1 the short way round 2 a ball, its numbers: where]:
     place (16), turn (6), damping, pivot (2), the number; a ball's: r, ring, k, N, L0, L1, ptr, how many bars, 3 each. A screen: [shows another's (-1), what draws it, what says it changed, round, its pixels (2), its numbers: where]: place (16), w, h, hz, z, glow */
  const sigOf = (n) => { const k = SIGNALS.indexOf(n); if (k < 0) throw new Error(`no signal ${n}`); return k; };
  const panelOf = (L) => { panels.push(L.m ?? -1, (L.dark ? 1 : 0) | (L.o.basic ? 2 : 0), items.length / 9, L.items.length, screens.length / 7, L.screens.length);
    for (const q of L.items) { const turns = q.xf && q.xf !== 'lamp'; items.push(...q.s, q.src === null ? 0 : typeof q.src === 'number' ? 1 : 2, typeof q.src === 'string' ? sigOf(q.src) : -1, q.xf === 'lamp' ? 2 : turns ? 1 : 0, (q.wrap ? 1 : 0) | (q.ball ? 2 : 0), nums.length);
      nums.push(...q.m, ...(turns ? q.xf : [0, 0, 0, 0, 0, 0]), q.w, ...q.pivot, typeof q.src === 'number' ? q.src : NaN); if (q.ball) { const b = q.ball; nums.push(b.r, b.ring, b.k, b.N, b.L0, b.L1, b.ptr, b.bars.length, ...b.bars.flat()); } }
    for (const q of L.screens) { screens.push(q.same, word(q.draw), word(q.key || ''), q.round ? 1 : 0, ...q.px, nums.length); nums.push(...q.m, q.w, q.h, q.hz, q.z, q.glow); } return panels.length / 6 - 1; };
  const trees = H.trees.map((T, t) => {
    const first = places.length / 10, same = [], mine = []; T.forEach((d, i) => {
      if (d.h !== undefined && d.h >= i) throw new Error('a node before what it is on');
      if (d.t === 3 && d.L) mine[d.l[0]] = panelOf(d.L); const u = d.u || {}, says0 = says.length / 3; let yes = 0;
      for (const k in u) { let v = u[k]; const y = YES.indexOf(k); if (y >= 0 && (typeof v === 'boolean' || typeof v === 'number')) { if (v) yes |= 1 << y; continue; } const tag = TAGS.indexOf(k === 'navLens' ? 'navLensOf' : k); if (tag < 0) throw new Error(`tag ${k} has no layout`); says.push(tag, nums.length, 0); lay(v, k === 'navLens' ? 'o' : LAYOUT[k], same); says[says.length - 1] = nums.length; }
      const m = d.t === 1 ? (Array.isArray(d.m) ? d.m : [d.m]) : [], m0 = m.length > 1 ? lists.length : m[0] ?? -1; if (m.length > 1) lists.push(...m); const f = d.t === 3 ? [false, d.l[1] !== 2, true] : d.f ? d.f.map(Boolean) : [false, false, true]; if (d.t === 3) yes = (1 << YES.indexOf('near')) | (1 << YES.indexOf('keepShape')); /* (a live panel's: its shape a head-up display's glass, its paint the panel, `paints` which of the panel's: 0 needles 1 screens 2 head-up display) */
      places.push(...(d.p || [0, 0, 0]), ...(d.q || (d.r ? turned(d.r) : [0, 0, 0, 1])), ...(d.s || [1, 1, 1])); /* kind, on, name, shape, paint, how many paints, order, shown bits, yes bits, what it says: from, how many */
      nodes.push(d.t || 0, d.h ?? -1, word(d.n || ''), d.t === 1 || d.t === 3 ? d.g ?? -1 : -1, d.t === 3 ? mine[d.l[0]] : m0, d.t === 3 ? d.l[1] : m.length, d.t === 3 && d.l[1] === 2 ? 2 : d.o || 0, (f[0] ? 1 : 0) | (f[1] ? 2 : 0) | (f[2] ? 4 : 0) | (d.r ? 8 : 0), yes, says0, says.length / 3 - says0);
    }); return [first, T.length];
  });
  const keep = (L) => (L ? nums.push(...L) - L.length : -1), geos = H.geos.map((g) => { const r = ATTRS.map((k) => { const a = g.a.find((q) => q[0] === k); return a ? a[2] : -1; }); if (Object.keys(g.u || {}).some((k) => k !== 'L0')) throw new Error('a shape that says something else'); if (g.a.some((q) => !ATTRS.includes(q[0]) || q[1] !== (q[0].startsWith('uv') ? 2 : 3))) throw new Error('a shape with another attribute'); return [...r, g.i ?? -1, word(g.k || ''), keep(g.k === 'CylinderGeometry' && g.q ? [g.q.radiusTop, g.q.radiusBottom, g.q.height] : null), keep(g.u ? [g.u.L0] : null)]; }); // (a round bar's sizes, a spring's length as made: where, -1 none)
  const parts = Object.entries(H.parts).map(([id, t]) => [word(id), ...t]);
  // (its head: how many of each list, and where it begins)
  const L = [[Int32Array, parts.flat(), 4], [Int32Array, trees.flat(), 2], [Int32Array, nodes, 11], [Float64Array, places, 10], [Int32Array, says, 3], [Float64Array, nums, 1], [Int32Array, lists, 1], [Int32Array, geos.flat(), 8], [Int32Array, paints.flat(), 5], [Float64Array, args, 2], [Int32Array, H.arrays.flat(), 3], [Int32Array, panels, 6], [Int32Array, items, 9], [Int32Array, screens, 7]];
  let at = 8 + L.length * 8; const head = new Int32Array(2 + L.length * 2); head[0] = 0x314d4b53; head[1] = L.length; L.forEach(([T, A, z], k) => { at = (at + 7) & ~7; head[2 + k * 2] = A.length / z; head[3 + k * 2] = at; at += A.length * T.BYTES_PER_ELEMENT; });
  const out = new Uint8Array((at + 7) & ~7); out.set(new Uint8Array(head.buffer)); L.forEach(([T, A], k) => out.set(new Uint8Array(T.from(A).buffer), head[3 + k * 2])); return { bytes: out, words };
}
// three's Euler (x then y then z) as a quaternion
function turned([x, y, z]) { const c = Math.cos, s = Math.sin, a = c(x / 2), b = c(y / 2), d = c(z / 2), e = s(x / 2), f = s(y / 2), g = s(z / 2); return [e * b * d + a * f * g, a * f * d - e * b * g, a * b * g + e * f * d, a * b * d - e * f * g]; }
