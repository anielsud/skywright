// Node suite: a vehicle's paints made by their names in C++ (kern/build/shop.h, paint.h): every paint of every part at every detail, in several colours, and every one a step of the
// build asks for by itself: all made, their numbers finite, their pictures there, the same made again, and a name nobody knows an error.
import { shop } from '../../src/built.js';
import { KIT } from '../../src/paints.js';
import { PARTS } from '../../src/parts.js';
export const nodeSuite = { files: ['kern/build/shop.h', 'kern/build/paint.h', 'kern/build/coat.h', 'src/paints.js', 'src/materials.js', 'src/planeMaterials.js', 'src/partMaterials.js', 'src/cabKit.js', 'src/partDetail.js', 'src/jetCockpit.js', 'src/bubbleCockpit.js', 'src/gearK.js', 'src/named.js', 'src/pictures.js', 'tools/test/paintk.js'], headless: true };
export const cases = () => [{ id: 'paints', cost: 3 }];

const NUMS = 24;
export async function runCase() {
  const out = [], ok = (name, good, why = '') => out.push({ name: `paints: ${name}`, ok: !!good, why: String(why) }), S = shop(), E = S.E, W = S.F.words, ids = Object.keys(PARTS).filter((id) => S.F.has(id));
  for (const id of ids) for (const detail of [0, 1, 2]) for (const colour of [0xf4f4f0, 0x1d4e89, 0x000000, 0xc8102e]) S.ready(id, detail, colour);
  // all of the kit in three colours, then every paint asked for: its record as made
  const all = () => {
    E.areset(); for (let k = 0; k < KIT.length; k++) for (const colour of [-1, 0x336699, 0xdddddd]) E.paintKitted(k, colour); S.paints.made();
    E.areset(); const q0 = E.paintsAsked(0) >>> 0, [n, at] = new Uint32Array(E.memory.buffer, q0, 2), L = Array.from({ length: n }, (_, i) => { const [paint, shop_, name] = new Int32Array(E.memory.buffer, at + i * 20, 3); return { paint, shop: shop_, name }; });
    return L.map((q) => { const p = E.paintAt(q.paint) >>> 0; return { ...q, says: q.shop === 3 ? `kit ${KIT[q.name]}` : W[q.name], D: new Float64Array(E.memory.buffer, p, NUMS).slice(), I: new Int32Array(E.memory.buffer, p + NUMS * 8, 20).slice() }; });
  };
  const A = all(), B = all(), seen = new Set(A.map((q) => (q.shop === 3 ? 'kit ' + q.name : `${q.shop} ${q.name}`)));
  ok('every name of the parts\' and the steps\'', seen.size >= 100 && KIT.every((k, i) => seen.has('kit ' + i)), `${A.length} paints of ${seen.size} names`);
  { const bad = A.filter((q) => !q.D.every(Number.isFinite)).map((q) => q.says); ok('their numbers finite', !bad.length, bad.slice(0, 6).join(', ')); }
  { let bad = '', n = 0; for (const q of A) for (let i = 6; i < 14; i++) if (q.I[i]) { n++; if (!S.paints.pics[q.I[i]]) bad ||= `${q.says}: picture ${q.I[i]} is not there`; } ok('their pictures there', !bad && n > 0, bad || `${n}`); }
  ok('the same made again', A.length === B.length && A.every((q, i) => q.D.join() === B[i].D.join() && q.I.join() === B[i].I.join()), `${A.length} and ${B.length}`);
  E.areset(); let threw = ''; const w = W.indexOf('body'); E.paintNamed(2, w); try { S.paints.made(); } catch (e) { threw = e.message; } ok('a name nobody knows is an error', /no paint body/.test(threw), threw); return out;
}
