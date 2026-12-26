// (tools/test/thingsk.js: what the page made for the street's and the birds' drawing before kern/roam.h did: src/vehicles.js, signals.js, traffic.js and trafficModels.js of 579d65166)
// dressed(T, tier): a Traffic given it all, as its constructors gave it; PICS: the pictures the C++ is to be handed for the same (node/stage.mjs), so that one is known by the other
import * as THREE from 'three';
import { M as SHOP, glowTexture, grimeTexture, panelTexture } from '../../../../src/materials.js';
import { mergeGeometries } from '../../../../src/shapes.js';
import { trafficModels } from '../trafficModels.js';
import { buildingMaterial, wallPx } from '../../../../src/buildings.js';
import { PICS } from '../../node/stage.mjs';
import { plane, helicopter } from '../../../traffic/rigs.mjs';
import { NAV_U, lampLight } from '../../../../src/navLights.js';

// what a rig was: its meshes near and far under one root, what turns, its lamps as points; its pictures, for the C++ to be handed the same
const WALLS = {}; // (the World's own as it would be at each quality)
function rig(W, was, R) {
  if (!was?.nav) return was; const q = W.qName, walls = (WALLS[q] ||= buildingMaterial({ cellPx: wallPx(q), interiors: false, lean: q === 'low' })), { nav } = was, g = new THREE.BufferGeometry(), of = (L, w, at, n) => L.filter((_, i) => i % w >= at && i % w < at + n), a = (k, L, n) => g.setAttribute(k, new THREE.BufferAttribute(L, n)); a('position', nav.at, 3); a('color', of(nav.col, 4, 0, 3), 3); a('lamp', of(nav.lam, 8, 0, 4), 4); a('dir', of(nav.lam, 8, 4, 3), 3); a('on', nav.on, 1); Object.defineProperty(g.attributes.on, 'version', { get: () => nav.ver });
  const P = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: NAV_U })), obj = new THREE.Object3D(); P.renderOrder = 5; P.onBeforeRender = (r, scene) => lampLight(scene); obj.near = R.near; obj.far = R.far; obj.dist = 800; obj.add(R.near, R.far, P); nav.points = P;
  R.far.traverse((o) => { if (o.isMesh) o.material = walls; }); R.near.traverse((o) => { const m = o.material, art = m?.look?.livery && m.look.U.find((u) => u.livArt)?.livArt.value; if (!m) return; for (const k in m) { const t = m[k]; if (t?.isTexture && t.image?.width && !t.image.data) PICS[`pictures/${t.userData.picture || 'traffic-reg'}.webp`] = t.image; } if (art) PICS['pictures/traffic-livery.webp'] = art.image; });
  return Object.assign(was, { obj, spins: R.spins });
}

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
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); T.birds = { geometry: g, material: new THREE.MeshStandardMaterial({ color: gull ? 0xe8e8e8 : 0x2a2a2a, side: THREE.DoubleSide, roughness: 1 }) }; if (T.movers.nB) T.boats = boats(T.movers.nB); rig(T.world, T.pattern, plane()); rig(T.world, T.heli, helicopter()); return T;
}
// (geometry: the kinds of boat there are, one after another, parts: each boat's stretch of it)
function boats(n) {
  const part = (g, col, f) => { f(g); const c = new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let k = 0; k < n; k++) a.set([c.r, c.g, c.b], k * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const shape = (cab, mast) => mergeGeometries([
    part(new THREE.BoxGeometry(3.4, 1.4, 10), 0xf2f2ee, (g) => g.translate(0, 0.4, 0)),
    part(new THREE.ConeGeometry(1.7, 3, 4), 0xf2f2ee, (g) => { g.scale(1, 1, 0.45); g.rotateY(Math.PI / 4); g.rotateX(-Math.PI / 2); g.translate(0, 0.4, -6.4); }),
    part(new THREE.BoxGeometry(2.6, 1.6, 3.5), cab, (g) => g.translate(0, 1.8, 0.8)),
    ...(mast ? [part(new THREE.CylinderGeometry(0.08, 0.1, 12), 0xdddddd, (g) => g.translate(0, 7, 0))] : []),
  ]);
  const paint = SHOP.paint(0xffffff).clone(); paint.vertexColors = true; PICS['pictures/grime.webp'] = grimeTexture().image; PICS['pictures/panels.webp'] = panelTexture().image;
  const shapes = new Map(), kinds = [], parts = []; let vs = 0, is = 0;
  for (let i = 0; i < n; i++) {
    const cab = i % 2 ? 0x1d4e89 : 0xc8102e, mast = i % 3 === 0, key = cab + '|' + mast; let s = shapes.get(key);
    if (!s) { const g = shape(cab, mast); shapes.set(key, (s = { vs, vc: g.attributes.position.count, is, ic: g.index.count })); vs += s.vc; is += s.ic; kinds.push(g); } parts.push({ part: i, ...s });
  }
  return { geometry: mergeGeometries(kinds), parts, material: paint, sail: { geometry: new THREE.PlaneGeometry(5, 10).rotateY(Math.PI / 2).translate(0, 7, 1.5), material: new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide }) } };
}
