#!/usr/bin/env node
/* What stands about, stored as it is drawn (kern/standing.h reads it, assets/traffic/stands.bin.gz: a file like the rigs', kern/rigs.h): the planes parked on an airport's apron and the stock boats
   moored in a marina, the two motorbikes before the race circuit's pits. Of each its pieces, one a paint; of a plane its stand-in from afar too (src/farLod.js), as faces: each its colour, how many corners, the corners. Paints alike but for what a corner can hold are one, across all of them.
     node --import ./tools/test/node/setup.mjs tools/traffic/stands.mjs      again whenever one of these designs, its parts or its paints change (the suite rigfile says so) */
import { readFileSync, writeFileSync } from 'node:fs'; import { gzipSync, gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { makePresets, analyze } from '../../src/design.js';
import { PARTS } from '../../src/parts.js';
import { scenery } from '../../src/scenery.js';
import { matKey, modeOf, PER_VERTEX, attrSig, sharedMaterial, fieldsOf } from '../../src/materialMerge.js';
import { Built } from '../../src/built.js';
import { uprightStage } from '../../src/launchStand.js';
import { packed, group, dials } from './rigs.mjs';

const PARKED = [2, 0, 4, 7]; // (kern/standing.h PLANES of them, then the small boats, then the big one, then the bikes)
const BIG = 'Fireboat', BIKES = ['Dirt Bike', 'Sport Bike'];
// far: how small a part its stand-in still has (m); detail 0: a boat's, seen from the quay
const plane = (d) => { const S = scenery(d, { err: 0.005, far: 1 }); return { near: S.group, far: group(), faces: Float64Array.from(S.far.flatMap(([f, col]) => [col, f.length, ...f.flat()])), spins: [], lamps: [], phase: -S.box.min.y }; }; // (phase: how high its origin stands)
const boat = (d) => ({ near: scenery(d, { detail: 0 }).group, far: group(), spins: [], lamps: [], phase: -(analyze(d).waterline ?? 0) });
// a motorbike before the pits, on its own stand (kern/stands.h)
const bike = (d) => { const { group: near } = scenery(d, { detail: 0, err: 0.002 }), B = new Built(d, { crew: false, lit: false }), root = new THREE.Group(); root.add(B.root); const on = uprightStage(d, root, { built: B }); on.stand.position.y -= on.y; near.add(on.stand); return { near, far: group(), spins: [], lamps: [], phase: on.y }; };
export function stands() {
  dials(); const all = makePresets(), boats = all.filter((d) => d.parts.some((p) => PARTS[p.id]?.boatHull) && analyze(d).boat), made = [...PARKED.map((i) => plane(all[i])), ...boats.filter((d) => d.name !== BIG).map(boat), boat(boats.find((d) => d.name === BIG)), ...BIKES.map((n) => bike(all.find((d) => d.name === n)))];
  const like = new Map(); for (const R of made) { R.near.updateMatrixWorld(true); R.near.traverse((o) => { if (!o.isMesh) return; const m = o.material, mode = modeOf(m), key = mode + '|' + matKey(m, PER_VERTEX[mode]) + '|' + attrSig(o.geometry.attributes); let b = like.get(key); if (!b) like.set(key, (b = { mode, L: [] })); b.L.push(o); }); }
  for (const { mode, L } of like.values()) {
    const several = new Set(L.map((o) => o.material)).size > 1, per = several ? mode : 'none', mat = several ? sharedMaterial(L[0].material, mode) : L[0].material;
    for (const o of L) { const g = new THREE.BufferGeometry(), A = { ...o.geometry.attributes, ...fieldsOf(o.material, per) }; for (const k in A) g.setAttribute(k, A[k]); g.setIndex(o.geometry.index); o.geometry = g; o.material = mat; }
  }
  return packed(made, true);
}
const at = new URL('../../assets/traffic/stands.bin.gz', import.meta.url);
export const stored = () => gunzipSync(readFileSync(at));
if (process.argv[1]?.endsWith('stands.mjs')) { const b = stands(), z = gzipSync(b, { level: 9 }); z[9] = 255; writeFileSync(at, z); console.log(`${b.length} bytes, ${z.length} packed`); process.exit(0); }
