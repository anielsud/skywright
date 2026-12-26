// (tools/test/thingsk.js: what the page made for the street's and the birds' drawing before kern/roam.h did: src/vehicles.js, signals.js, traffic.js and trafficModels.js of 579d65166)
// dressed(T, tier): a Traffic given it all, as its constructors gave it; PICS: the pictures the C++ is to be handed for the same (node/stage.mjs), so that one is known by the other
import * as THREE from 'three';
import { glowTexture } from '../../../../src/materials.js';
import { trafficModels } from '../trafficModels.js';
import { PICS } from '../../node/stage.mjs';

// the contact shadow's alpha (its canvas's texels, as numbers: Node draws nothing)
function blobTexture() {
  const W = 64, H = 128, out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = Math.abs((x + 0.5) / W * 2 - 1), v = Math.abs((y + 0.5) / H * 2 - 1), d = Math.hypot(Math.max(0, u - 0.5) / 0.5, Math.max(0, v - 0.72) / 0.28), a = Math.max(0, 1 - d) ** 0.9; out.set([255, 255, 255, Math.round(a * 255)], (y * W + x) * 4);
  }
  const t = new THREE.DataTexture(out, W, H); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
let blob = null;
export async function dressed(T, high) {
  const M = await trafficModels('low'), V = T.vehicles, half = high ? '' : '_half'; if (!M) throw new Error('no car models'); PICS[`assets/traffic/atlas${half}.webp`] = M.material.map.image; PICS[`assets/traffic/data${half}.webp`] = M.material.roughnessMap.image;
  V.shapes = []; V.paint = M.material; for (const t of V.K.types) { const g = M.geo[t]; if (g) V.shapes.push(...g.lod, ...g.wheels); } for (const g of V.shapes) g.boundingSphere || g.computeBoundingSphere();
  V.blob = { shape: V.K.nShapes - 1, geometry: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0.15, 0), material: new THREE.MeshBasicMaterial({ map: (blob ||= blobTexture()), color: 0x000000, transparent: true, opacity: high ? 0.5 : 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }) };
  V.lamps = new THREE.PointsMaterial({ size: 1.4, map: glowTexture(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(3, 3, 3) });
  if (V.signals.p) {
    const pole = new THREE.CylinderGeometry(0.09, 0.11, 5.2, 6).translate(0, 2.6, 0), arm = new THREE.BoxGeometry(0.08, 0.08, 3.2).translate(0, 5.0, 1.6), head = new THREE.BoxGeometry(0.34, 1.0, 0.28).translate(0, 4.4, 3.0), metal = new THREE.MeshStandardMaterial({ color: 0x2f3a34, roughness: 0.6, metalness: 0.4 }), lamp = new THREE.CircleGeometry(0.11, 10).translate(0, 0, 0.145);
    V.signals.parts = [[pole, metal], [arm, metal], [head, new THREE.MeshStandardMaterial({ color: 0x1a1a14, roughness: 0.5 })], [lamp, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), true]].map(([geometry, material, lit = false]) => ({ geometry, material, lit }));
  }
  const g = new THREE.BufferGeometry(), gull = T.world.loc.id === 'islands', v = [0, 0, -0.25, 0, 0, 0.3, -1.1, 1, 0.1, 0, 0, -0.25, 1.1, 1, 0.1, 0, 0, 0.3, 0, 0, -0.35, 0, 0.05, 0.35, 0, -0.1, 0.4];
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); T.birds = { geometry: g, material: new THREE.MeshStandardMaterial({ color: gull ? 0xe8e8e8 : 0x2a2a2a, side: THREE.DoubleSide, roughness: 1 }) }; return T;
}
