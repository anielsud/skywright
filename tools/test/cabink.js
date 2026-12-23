// Node suite: the cabin light's bake in compiled code (kern/cabin.cpp, src/cabinK.js) against the JavaScript it replaced
// (ref/cabinLight.js): every value on every vertex the same, for a cockpit of each kind and for a made-up cabin with what the
// stock ones haven't got (no index, no normals, inside-out skins, a mirrored part). The displays get a painted picture
// here, each way a texture can wrap: Node's canvases are blank.
import * as THREE from 'three';
import { buildDesign } from '../../src/hangar.js';
import { cabinOf, cabinValues } from '../../src/cabinLight.js';
import { cabinRef } from './ref/cabinLight.js';
import { randomBuilds } from './meshcheck.js';

export const nodeSuite = { files: ['src/cabinLight.js', 'src/cabinK.js', 'src/interior.js', 'src/kernMod.js', 'kern/cabin.cpp', 'kern/interior.h', 'kern/mem.h', 'kern/simd.h', 'kern/common.h', 'vendor/kern/cabin.js', 'src/partDetail.js', 'src/crew.js', 'src/design.js', 'src/hangar.js', 'tools/test/ref/cabinLight.js', 'tools/test/meshcheck.js', 'tools/test/cabink.js'] };
const KINDS = { Kestrel: 'a bubble', Jumbo: 'a deep deck with its lamps', 'Twin Pod': 'two cockpits', 'Dune Buggy': 'a cab whose air leaks out', Speedboat: 'an open boat, two aboard' }; // (all 22 presets and cockpitcheck's builds passed when it was written)
export function cases({ presets }) { return presets.filter((d) => KINDS[d.name]).map((d) => ({ id: d.name, cost: 3, key: 'crew:' + d.name })).concat({ id: 'made up', cost: 1 }, ...ODD.map((id) => ({ id, cost: 3 }))); }
const ODD = ['random 3', 'random 10'], odd = (id) => randomBuilds(20, 7).find((d) => d.name.startsWith(id + ' ')); // (cockpitcheck's: big skins that lie along the voxels' outermost faces, meshes cut away whole)

// a picture on every display: noise, laid on askew. Each its own new texture (what a texture gives is kept with it, and vehicles
// share them); returns what puts the old ones back
function paint(root) {
  const px = new Uint8ClampedArray(64 * 48 * 4), was = new Map(); for (let i = 0, q = 7; i < px.length; i++) px[i] = (q = (q * 16807) % 2147483647) >> 8; let n = 0;
  root.traverse((o) => { const m = o.material, k = m?.emissiveMap ? 'emissiveMap' : m?.isMeshBasicMaterial && m.map ? 'map' : null; if (!k || was.has(m)) return; was.set(m, [k, m[k]]); const t = m[k] = new THREE.Texture({ width: 64, height: 48, px });
    [t.wrapS, t.wrapT] = [[THREE.RepeatWrapping, THREE.MirroredRepeatWrapping], [THREE.ClampToEdgeWrapping, THREE.RepeatWrapping], [THREE.MirroredRepeatWrapping, THREE.ClampToEdgeWrapping]][n % 3]; t.flipY = n++ % 2 === 0; t.repeat.set(1.7, 2.3); t.offset.set(0.13, -0.4); t.rotation = 0.3; });
  return () => { for (const [m, [k, t]] of was) m[k] = t; };
}
function madeUp() {
  const root = new THREE.Group(), part = new THREE.Group(), std = (o) => new THREE.MeshStandardMaterial(o), add = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); part.add(o); return o; };
  part.userData.interior = [{ box: [0, 0.6, 0], size: [1.5, 1.3, 1.9] }]; part.userData.seats = [{ p: [0, 0.2, 0.3] }]; part.userData.cabinLamps = [{ p: [0, 1.1, 0.2], k: 0.5 }, { p: [0.4, 1.1, -0.4], d: [0, -1, 0.2], cone: [0.5, 0.9], k: 1 }];
  const box = (x, y, z) => new THREE.BoxGeometry(x, y, z, 9, 9, 9), floor = box(1.7, 0.05, 2.1), wall = box(0.05, 1.3, 2.1), bare = new THREE.SphereGeometry(0.2, 12, 8).toNonIndexed(); bare.deleteAttribute('normal');
  add(floor, std({}), 0, 0, 0); add(floor, std({ side: THREE.BackSide }), 0, 1.25, 0); add(wall, std({ side: THREE.DoubleSide }), 0.8, 0.6, 0); add(wall, std({}), -0.8, 0.6, 0); add(box(1.7, 0.6, 0.05), std({}), 0, 0.3, -1); add(box(1.7, 1.3, 0.05), std({}), 0, 0.6, 1);
  add(bare, std({}), 0.3, 0.3, -0.5); add(new THREE.PlaneGeometry(0.6, 0.3), std({ emissive: 0xffffff, emissiveMap: new THREE.Texture() }), 0, 0.5, -0.9); add(new THREE.PlaneGeometry(1.7, 0.7), std({ transparent: true, opacity: 0.3 }), 0, 0.92, -1);
  const skin = (w, h, x, y, z, rx, ry) => { add(new THREE.PlaneGeometry(w, h), std({}), x, y, z).rotation.set(rx, ry, 0); }; for (const k of [0, 0.01, 0.02, 0.03]) { skin(9, 7, 0, 1.75 + k, 0, Math.PI / 2 + 0.02, 0.01); skin(9, 7, 0, -0.55 - k, 0, Math.PI / 2 - 0.02, 0.015); skin(7, 3, 1.38 + k, 0.6, 0, 0.02, Math.PI / 2 + 0.01); } // (big skins reaching out of the voxels, nearly along their faces)
  part.position.set(3, 1, -2); part.rotation.set(0.1, 0.4, 0.2); part.scale.set(-1.2, 1.1, 1); root.add(part); return root;
}
export async function runCase(c, { presets }) {
  let root; if (c.id === 'made up') root = madeUp(); else { root = new THREE.Group(); buildDesign(structuredClone(presets.find((d) => d.name === c.id) || odd(c.id)), root, { cabin: false }); } const unpaint = paint(root);
  const objs = [...root.children], t0 = performance.now(), V = cabinOf(objs, root), A = cabinValues(V), t1 = performance.now(), B = cabinRef(objs, root), t2 = performance.now(), bad = []; unpaint(); let n = 0, glow = 0, lamp = 0;
  if (!A) return [{ name: `${c.id}: the module starts here`, ok: false, why: 'WebAssembly with SIMD' }];
  if (A.meshes.length !== B.meshes.length) bad.push(`${A.meshes.length} meshes lit / ${B.meshes.length}`);
  for (const b of B.meshes) { const a = A.meshes.find((q) => q.i === b.i); if (!a) { bad.push(`mesh ${b.i} not lit`); continue; }
    for (const k of ['L', 'S', 'Lm']) { const x = a[k], y = b[k]; if (!x !== !y || x?.length !== y?.length || x?.constructor !== y?.constructor) { bad.push(`mesh ${b.i} ${k}: another shape`); continue; } let d = 0, w = 0; for (let i = 0; i < (y?.length || 0); i++) if (x[i] !== y[i]) { d++; w = Math.max(w, Math.abs(x[i] - y[i])); } n += y?.length || 0; if (d) bad.push(`mesh ${b.i} ${k}: ${d} of ${y.length} differ, by ${w} at most`); }
    for (let i = 1; i < b.L.length; i += 2) if (b.L[i]) glow++; for (const v of b.Lm || []) if (v) lamp++; }
  for (const k of ['interiors', 'samples', 'probes', 'h', 'avg', 'open', 'seatsOnly']) if ((A.stats[k] || 0) !== (B.stats[k] || 0)) bad.push(`${k} ${A.stats[k]} / ${B.stats[k]}`);
  const some = B.stats.samples > 100 && glow > 0 && (!c.id.match(/Jumbo|made/) || lamp > 0); // (it has something to say)
  return [{ name: `${c.id}: its cabin light is the JavaScript's, every value`, ok: some && !bad.length, why: bad.slice(0, 3).join('; ') || `${B.meshes.length} meshes, ${n} values (${glow} glow, ${lamp} lamps), ${B.stats.samples} points; ${(t1 - t0).toFixed(0)} ms, JavaScript ${(t2 - t1).toFixed(0)}` }];
}
