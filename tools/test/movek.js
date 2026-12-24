// Node suite: a vehicle built in compiled code moves (kern/build/motion.h, src/craftV.js) as the one built of objects does: both by the same numbers (its controls,
// engines, wheels, gear, flaps), and every triangle of each in the same place at each moment looked at.
import * as THREE from 'three';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { Craft } from '../../src/craftV.js';
import { drawnAlike, lotsIn, lotsOf, MORE, shop, Sums } from './wholek.js';
import { pose } from './craftk.js';
export const nodeSuite = { files: ['kern/build/motion.h', 'kern/build/drawn.h', 'kern/craft.h', 'vendor/kern/works.js', 'vendor/kern/game.js', 'src/craftV.js', 'src/craftK.js', 'src/shop.js', 'tools/test/movek.js', 'tools/test/wholek.js'] };
export const cases = ({ presets }) => [...presets, ...MORE].map((p, k) => ({ id: p.name, k, cost: 2 }));
// its folding legs, which it draws by themselves: where their corners are
function legsOf(ac) {
  const S = new Sums(), inv = ac.root.matrixWorld.clone().invert(), m = new THREE.Matrix4(); for (const p of ac.parts) if (p.gear?.retract && p.gear.strut) { const see = (o) => { if (!o.visible) return; if (o.isMesh) { const g = o.geometry, x = g.index?.array, at = m.multiplyMatrices(inv, o.matrixWorld).elements.slice(), n = x ? x.length : g.attributes.position.count, t = o.material.side === THREE.DoubleSide && !o.material.transparent ? 2 : 1; for (let e = 0; e < t; e++) for (let i = 0; i < n; i++) S.corner([g.attributes.position.array], x ? x[i] : i, at, []); } o.children.forEach(see); }; let up = true; for (let q = p.gear.strut.parent; q; q = q.parent) up &&= q.visible; if (up) see(p.gear.strut); } return S;
}
const flat = { groundAt: () => ({ h: 0, n: new THREE.Vector3(0, 1, 0), type: 'grass' }), maxGround: () => 0, windAt: () => new THREE.Vector3(), night: false };
export function runCase(c, { presets }) {
  const d = [...presets, ...MORE][c.k], rnd = Math.random; globalThis.__noLean = globalThis.__noCabinLight = true; try {
    const ac = new Aircraft(structuredClone(d), REALISM.pilot); ac.spawn(flat, new THREE.Vector3(), 0); pose(ac, 0, 1 / 30); ac.toDraw(); const P = shop(), V = P.build(d.parts, { livery: d.livery }); P.crew(V); P.draw(V); const M = new Craft(P, V, ac), bad = [], E = ac.batch.entries.slice(), n = E.length, across = 16, w = 64, id = new Map(E.map((e, i) => [e, i])); let lots = 0;
    ac.craft.slots((e) => id.get(e), across, w, w * Math.ceil(n / across) * 4); const row = (T, i) => { const at = ((i % across) * 4 + Math.floor(i / across) * w) * 4, m = [...T.subarray(at, at + 16)]; return m[15] ? m : null; };
    Math.random = () => 0.5; for (let f = 1; f < 100; f++) { const h = f % 17 === 0 ? 0.2 : 1 / 30; pose(ac, f, 1 / 30); ac.updateVisuals(h, flat); M.step(h); if (f !== 1 && f !== 45 && f !== 99) continue;
      const T = ac.craft.table().slice(), U = M.table().slice(), A = lotsOf(ac.batch, P, (e) => row(T, id.get(e))), legs = new Sums(), B = lotsIn(P, V, false, (r) => row(U, r), legs), w = drawnAlike(A, B); ac.root.updateMatrixWorld(true); const L = legsOf(ac), far = Math.max(...[0, 1, 2, 24, 25, 26, 48, 49, 50, 72, 73, 74].map((k) => Math.abs(L.s[k] - legs.s[k]) / (L.n || 1))); if (L.n !== legs.n || !(far < 1e-3)) w.push(`legs: ${legs.n} corners not ${L.n}, ${far.toExponential(1)} off`); lots = A.size; if (w.length) bad.push(`frame ${f}: ${w.length} of ${A.size}: ${w.slice(0, 3).join('; ')}`); }
    const rows = M.nR; M.end(); P.end(V); return [{ name: `${c.id}: moves as the JavaScript's does`, ok: lots > 0 && !bad.length, why: bad.join(' | ') || `${lots} lots, ${rows} rows not ${n}` }];
  } finally { Math.random = rnd; delete globalThis.__noLean; delete globalThis.__noCabinLight; }
}
