// What a vehicle that can't stand by itself is shown on: a launcher on its launch stand, a motorbike on a bike stand, a boat on its trailer. What each is and how high it holds the vehicle: kern/stands.h. Here: meshes of it.
import * as THREE from 'three';
import { mod, partsIn, put } from './bench.js';
import { M } from './materials.js';

// What the launch stand is sized by, measured from the vehicle standing nose up: its middle (c), the footprint of its lower
// third (Rf), its lowest and highest points (y0, y1), where it rests (yRest) and how far the swing arm reaches from the tower to its skin
export function standFit(built) { return built.stood(); }

const FINISH = ['gloss', 'metal', 'matte'], HEAD = 23, PIECE = 11; // (kern/stands.h: its finishes, its rows)
const paint = (colour, finish, metalness, roughness) => (FINISH[finish] ? M.paint(colour, FINISH[finish]) : M.plain(colour, metalness, roughness));

// root: the group the vehicle stands in, turned as it needs; built: the vehicle there. -> null for one that stands by itself, else { stand, y, info }: the stand (world space: add it to the scene), the height to set root.position.y to,
// and for a launcher the shapes it collides with (deck ring, tower). The flight's launch pad (launchpad.js) stands the same one on its pad: floor drops the flame deflector's foot into its flame trench; stand.userData.arm is the swing arm (a group
// pivoting at the tower, so it can swing away at ignition); fit: the vehicle's measurements when they're known (standFit: the pad's stock Rocket), built then not looked at.
export function uprightStage(design, root, { floor = 0, fit = null, built = null } = {}) {
  const E = mod(), L = design.parts, f = fit && put(E, [fit.c.x, fit.c.y ?? 0, fit.c.z, fit.Rf, fit.yRest, fit.y0, fit.y1, fit.reach]), p = E.hgStand(partsIn(E, L), L.length, design.vertical ? 1 : 0, built ? built.shop.E.nth : 0, built ? built.V : 0, f || 0, floor) >>> 0;
  const [kind, y, px, py, pz, , , , , , , cx, , cz, H, rIn, rOut, legR, x, z, w, top, n] = new Float64Array(E.memory.buffer, p, HEAD), D = new Float64Array(E.memory.buffer, p + HEAD * 8, n * PIECE);
  root.rotation.set(kind === 1 ? Math.PI / 2 : 0, 0, 0); root.position.set(0, 0, 0); root.updateMatrixWorld(true); if (!kind) return null;
  const stand = new THREE.Group(), arm = new THREE.Group(); if (kind === 1) { arm.position.set(px, py, pz); stand.add(arm); stand.userData.arm = arm; }
  for (let k = 0; k < n; k++) {
    const [own, colour, finish, metal, rough, nv, ni, P, N, U, I] = D.subarray(k * PIECE), g = new THREE.BufferGeometry(), take = (at, z) => new THREE.BufferAttribute(new Float32Array(E.memory.buffer, at, nv * z).slice(), z);
    g.setAttribute('position', take(P, 3)); g.setAttribute('normal', take(N, 3)); g.setAttribute('uv', take(U, 2)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(E.memory.buffer, I, ni).slice(), 1)); const o = new THREE.Mesh(g, paint(colour, finish, metal, rough)); o.castShadow = o.receiveShadow = true; (own ? arm : stand).add(o);
  }
  return { stand, y, info: kind === 1 ? { c: new THREE.Vector2(cx, cz), H, rIn, rOut, legR, tower: { x, z, w, top } } : null };
}
