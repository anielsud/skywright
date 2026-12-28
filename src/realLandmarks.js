// Landmarks of real places that OpenStreetMap can't draw by itself:
//  - the big bridges' structure (towers, cables, trusses): models (bridges.js), what is solid of them, which of their levels is drawn;
//  - the Statue of Liberty (loc.city.statue): TT3D's photogrammetry scan of the statue and the top of her pedestal
//    (Sketchfab, CC BY 4.0; tools/liberty/statue.mjs: assets/landmarks/liberty.glb, three levels of detail), the torch 93 m up,
//    the flame lit at night. What the scan stands on is with the bridges' models.
import * as THREE from 'three';
import { toLocal } from './realworld.js';
import { WorldK } from './worldK.js';
import { boxesOf } from './hitsK.js';

// where the statue stands and which way she faces ((fx, fz): game frame), the ground there, her feet
export function scanAt(world, cfg) {
  const meta = world.real.meta, [x, z] = toLocal(meta, cfg.lat, cfg.lon), g = world.sampleGrid(x, z), th = THREE.MathUtils.degToRad(meta.north || 0), br = THREE.MathUtils.degToRad(cfg.facing), E = Math.sin(br), N = Math.cos(br);
  return { x, z, g, fx: E * Math.cos(th) - N * Math.sin(th), fz: -(E * Math.sin(th) + N * Math.cos(th)), y0: g + 46.9 };
}
export class Landmarks {
  constructor(world, D) {
    this.w = world;
    this.boxes = boxesOf(world, WorldK.of(world).E); // (what is solid of them, the bridges' and the statue's: made in C++)
    this.bridges = D.bridges || null; // (drawn by gfx/layers/landmarkBridges.js, the statue by sites.js, of what kern/cityShown.h makes of their files)
    const statue = world.loc.city?.statue; if (statue) { const { x, z, y0 } = scanAt(world, statue); this.statuePos = new THREE.Vector3(x, y0 + 46, z); }
  }

}
