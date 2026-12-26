// Node suite: a vehicle's paints made by their names in C++ (kern/build/shop.h) beside what the page described each as before (ref/paints.js, from materials.js, planeMaterials.js, named.js and
// the rest): every paint of every part at every detail, in several colours, and every one a step of the build asks for by itself: the same numbers, flags, look and traits, the same
// ones alike, the same pictures lying the same way.
import { shop } from '../../src/built.js';
import { Paints as Was, SHOPS, KIT } from './ref/paints.js';
import { KIT as NAMES } from '../../src/paints.js';
import { put } from '../../src/worksK.js';
export const nodeSuite = { files: ['kern/build/shop.h', 'kern/build/paint.h', 'kern/build/coat.h', 'src/paints.js', 'src/materials.js', 'src/planeMaterials.js', 'src/partMaterials.js', 'src/cabKit.js', 'src/partDetail.js', 'src/jetCockpit.js', 'src/bubbleCockpit.js', 'src/gearK.js', 'src/named.js', 'src/pictures.js', 'tools/test/ref/paints.js', 'tools/test/paintk.js'], headless: true };
export const cases = () => [{ id: 'paints', cost: 3 }];

const NUMS = 24, WORDS = ['type', 'side', 'flags', 'blend', 'src', 'dst', 'map', 'rough map', 'metal map', 'bump', 'glow map', 'alpha', 'ao', 'normal', 'look', 'kind', 'user', 'relief', 'whose', 'trait'], VALUES = 'r g b glowR glowG glowB glowK rough metal cc ccRough sheen sheenR sheenG sheenB sheenRough opacity env bump alphaTest offF offU ao grime'.split(' ');
const lies = (t) => { if (t.matrixAutoUpdate) t.updateMatrix(); return `${t.userData.picture || (t.image?.data ? [...t.image.data] : 'drawn')} ${t.image?.width}x${t.image?.height} ${t.colorSpace} a${Math.min(8, t.anisotropy)} ${t.wrapS} ${t.wrapT} ${t.minFilter} ${t.magFilter} ch${t.channel} flip ${t.flipY} ${t.matrix.elements.map((x) => +x.toFixed(9))}`; };
export async function runCase() {
  const out = [], ok = (name, good, why = '') => out.push({ name: `paints: ${name}`, ok: !!good, why: String(why) }), S = shop(), E = S.E, W = S.F.words, ids = Object.keys(S.F.has ? (await import('../../src/parts.js')).PARTS : {}).filter((id) => S.F.has(id));
  for (const id of ids) for (const detail of [0, 1, 2]) for (const colour of [0xf4f4f0, 0x1d4e89, 0x000000, 0xc8102e]) S.ready(id, detail, colour);
  E.areset(); for (let k = 0; k < KIT.length; k++) for (const colour of [-1, 0x336699, 0xdddddd]) E.paintKitted(k, colour); S.paints.made();
  E.areset(); const q0 = E.paintsAsked(0) >>> 0, [n, at] = new Uint32Array(E.memory.buffer, q0, 2), L = Array.from({ length: n }, (_, i) => { const [paint, shop_, name, from, args] = new Int32Array(E.memory.buffer, at + i * 20, 5), a = new Float64Array(E.memory.buffer, args >>> 0, from * 2).slice(); return { paint, shop: shop_, name, a }; });
  const ref = new Was({ memory: new WebAssembly.Memory({ initial: 4 }), n: 0, pictureNew() { return ++this.n; }, pictureSmall() {}, areset() { this.top = 1024; }, aalloc(b) { const p = this.top; this.top += (b + 15) & ~15; return p; } }, W), mats = new Map();
  const matOf = (q) => { if (mats.has(q.paint)) return mats.get(q.paint); const A = []; for (let i = 0; i < q.a.length; i += 2) { const k = q.a[i], v = q.a[i + 1]; A.push(k === 1 ? v : k === 2 ? W[v] : k === 4 ? matOf(L.find((o) => o.paint === v)) : k === 5 ? !!v : k === 6 ? JSON.parse(W[v]) : undefined); } const m = q.shop === 3 ? KIT[q.name][1](...A) : SHOPS[q.shop][W[q.name]](...A); mats.set(q.paint, m); return m; };
  const says = (q) => (q.shop === 3 ? `kit ${NAMES[q.name]}` : `${['M.', 'PM.', ''][q.shop]}${W[q.name]}`) + `(${[...q.a]})`, pair = (A, B, a, b) => { if (A.has(a) ? A.get(a) !== b : B.has(b)) return false; A.set(a, b); B.set(b, a); return true; }, [lA, lB, kA, kB, uA, uB, pA, pB] = Array.from({ length: 8 }, () => new Map());
  const bad = [], pics = [], seen = new Set(); for (const q of L) {
    const m = matOf(q), [d, w] = ref.record(m), p = E.paintAt(q.paint) >>> 0, D = new Float64Array(E.memory.buffer, p, NUMS).slice(), I = new Int32Array(E.memory.buffer, p + NUMS * 8, 20).slice(), no = (what, a, b) => bad.push(`${says(q)}: ${what} ${a}, now ${b}`); seen.add(q.shop === 3 ? 'kit ' + q.name : `${q.shop} ${W[q.name]}`);
    for (let i = 0; i < NUMS; i++) if (!(Math.abs(d[i] - D[i]) <= 4e-16)) no(VALUES[i], d[i], D[i]); /* (a colour's power is the browser's own in one, the module's in the other: the last bit) */ const lit = 1024; /* (P_FITTING: beside the record, below) */
    for (const i of [0, 1, 3, 4, 5, 17, 18, 19]) if (w[i] !== I[i]) no(WORDS[i], w[i], I[i]); if (w[2] !== (I[2] & ~lit)) no('flags', w[2], I[2] & ~lit);
    if (!w[14] !== !I[14] || (w[14] && !pair(lA, lB, w[14], I[14]))) no('look', w[14], I[14]); if (!pair(kA, kB, w[15], I[15])) no('kind', w[15], I[15]); if (!w[16] !== !I[16] || (w[16] && !pair(uA, uB, w[16], I[16]))) no('user', w[16], I[16]);
    for (let i = 6; i < 14; i++) { if (!w[i] !== !I[i]) { no(WORDS[i], w[i], I[i]); continue; } if (!w[i]) continue; const a = ref.pics[w[i]], b = S.paints.pics[I[i]]; if (lies(a) !== lies(b)) pics.push(`${says(q)}: ${WORDS[i]} ${lies(a)}, now ${lies(b)}`); if (!pair(pA, pB, w[i], I[i])) pics.push(`${says(q)}: ${WORDS[i]}: another's picture`); }
    const { kitSlot, FITTINGS } = await import('../../src/partDetail.js'), f = kitSlot(m); if ((f >= 0) !== !!(I[2] & lit)) no('a small fitting', f, I[2] & lit); else if (f >= 0 && (FITTINGS[f][2] !== D[8] || FITTINGS[f][3] !== D[7])) no('a small fitting\'s', FITTINGS[f], [D[7], D[8]]);
  }
  ok('each as it was', !bad.length, bad.length ? `${bad.length}: ${bad.slice(0, 6).join('; ')}` : `${n} paints of ${seen.size} names`); ok('its pictures as they were', !pics.length, pics.slice(0, 4).join('; ') || `${pA.size} pictures`);
  ok('every name of the parts\' and the steps\'', seen.size >= 100 && KIT.every((k, i) => k[0] === NAMES[i] && seen.has('kit ' + i)), `${seen.size}`);
  E.areset(); let threw = ''; const w = W.indexOf('body'); E.paintNamed(2, w); try { S.paints.made(); } catch (e) { threw = e.message; } ok('a name nobody knows is an error', /no paint body/.test(threw), threw); return out;
}
