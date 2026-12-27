// What a vehicle that can't stand by itself is shown on (kern/stands.h), against what the page made of the same vehicle before (ref/stands): each piece's points, normals, places in its picture, corners and paint; how high it holds it; the swing arm's
// place; what the launch pad collides with. Every stock vehicle, some of them changed, and the pad's own over its trench.
import * as THREE from 'three';
import { Built } from '../../src/built.js';
import { analyze } from '../../src/design.js';
import { uprightStage } from '../../src/launchStand.js';
import { uprightStage as before } from './ref/stands/launchStand.js';
import { STOCK_FIT } from '../../src/launchpad.js';

export const nodeSuite = { files: ['kern/stands.h', 'kern/geom.h', 'kern/bench.h', 'kern/made.h', 'kern/build/solid.h', 'src/launchStand.js', 'src/bench.js', 'src/materials.js', 'tools/test/ref/stands/*', 'tools/test/standk.js'] };
export const cases = () => [{ id: 'stock', cost: 3 }, { id: 'pad', cost: 1 }];
const FAR = 2e-5;
function apart(a, b) {
  if (!a || !b) return a || b ? `${a ? 'one' : 'none'} now, ${b ? 'one' : 'none'} before` : ''; if (Math.abs(a.y - b.y) > 1e-9) return `held at ${a.y}, was ${b.y}`; if (!!a.info !== !!b.info) return 'what it collides with';
  if (a.info) { const n = ({ info: { c, tower: t, ...r } }) => [c.x, c.y, t.x, t.z, t.w, t.top, r.H, r.rIn, r.rOut, r.legR], x = n(a), y = n(b); for (let k = 0; k < x.length; k++) if (!(Math.abs(x[k] - y[k]) < 1e-9)) return `its deck and tower: ${x} / ${y}`; if (a.stand.userData.arm.position.distanceTo(b.stand.userData.arm.position) > 1e-9) return 'the arm is elsewhere'; }
  const list = (s) => { const L = []; s.stand.updateMatrixWorld(true); s.stand.traverse((o) => { if (o.isMesh) L.push(o); }); const key = (o) => `${o.parent === s.stand.userData.arm} ${o.material.color.getHex()} ${o.material.metalness} ${o.material.roughness} ${o.material.clearcoat}`; return new Map(L.map((o) => [key(o), o])); }, A = list(a), B = list(b); if (A.size !== B.size) return `${A.size} pieces, ${B.size} before: ${[...A.keys()]} / ${[...B.keys()]}`;
  for (const [k, o] of A) {
    const q = B.get(k); if (!q) return `nothing was painted ${k}`; const I = o.geometry.index.array, J = q.geometry.index.array; if (I.length !== J.length) return `${k}: ${I.length / 3} triangles, not ${J.length / 3}`; for (let i = 0; i < I.length; i++) if (I[i] !== J[i]) return `${k}: corner ${i}`;
    for (const n of ['position', 'normal', 'uv']) { const x = o.geometry.attributes[n].array, y = q.geometry.attributes[n].array; if (x.length !== y.length) return `${k}: ${n}s, how many`; for (let i = 0; i < x.length; i++) if (!(Math.abs(x[i] - y[i]) < FAR)) return `${k}: ${n} ${i}: ${x[i]}, not ${y[i]}`; }
    if (o.castShadow !== q.castShadow || o.receiveShadow !== q.receiveShadow) return `${k}: its shadow`;
  } return '';
}
const both = (d, how = {}) => { const a = new THREE.Group(), b = new THREE.Group(), B = how.fit ? null : new Built(d, { crew: false, lit: false }); if (B) b.add(B.root); const old = before(d, b, undefined, { ...how, built: B }), turned = b.rotation.x; if (B) a.add(B.root); const now = uprightStage(d, a, { ...how, built: B }), out = apart(now, old) || (a.rotation.x !== turned ? 'turned another way' : ''); B?.end(); return [out, now]; };
export async function runCase(c, { presets }) {
  if (c.id === 'pad') { const d = presets.find((p) => analyze(p).vertical), out = []; for (const floor of [0, -3.2]) { const [why] = both(d, { fit: STOCK_FIT, floor }); out.push({ name: `the pad's, its foot at ${floor}`, ok: !why, why }); } return out; }
  const bad = [], kinds = { rocket: 0, bike: 0, boat: 0, none: 0 }; let n = 0;
  for (const p of presets) for (const how of ['', 'wide', 'scaled']) {
    const d = structuredClone(p), st = analyze(d); if (how && !(st.vertical || st.bike || st.boat)) continue; if (how) d.parts.forEach((q, i) => { const k = how === 'wide' ? [1.3, 1, 1.1] : [0.8 + (i % 3) * 0.1, 0.9, 1.2]; q.scale = (q.scale || [1, 1, 1]).map((v, j) => v * k[j]); });
    const [why, now] = both(d); n++; kinds[!now ? 'none' : now.info ? 'rocket' : st.bike ? 'bike' : 'boat']++; if (why) bad.push(`${p.name} ${how}: ${why}`);
  }
  return [{ name: 'every stand is as it was', ok: !bad.length && kinds.rocket > 0 && kinds.bike > 2 && kinds.boat > 0 && kinds.none > 3, why: `${n} vehicles, ${JSON.stringify(kinds)}; ${bad.slice(0, 5).join('; ')}` }];
}
