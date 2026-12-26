// Rooftop helipads (New York): a raised steel deck on a skyscraper's flat roof, with the H in its circle, green edge lights, a safety net around it, flood lights, a windsock and a little stair house with a
// stair down to the roof. Helicopters start on the first one (loc.city.helipads[0].start: 55 Water Street, by the harbour); the others are places to land on.
//
// Made in C++ (kern/placeBuilt.h helipads) on their pinned roofs (kern/looks.h SITES; the suite partmodels holds them to the tallest flat roof the city's builder finds at each point, h.roof), so every flight has the
// pads, whenever their buildings are made. Those buildings have no damage key: destruction.js never knocks them down (and leaves them standing when a neighbour falls). The deck is triangles skids and hull points
// stand on (env.surfRay / env.surfPoint), the stair house and the windsock's mast are solid (kern/hits.h). Drawn by kern/sited.h.
import * as THREE from 'three';
import { textAt } from './placeK.js';

const SIZE = 168; // (kern/sitesBuild.h Deck)
// { p: where they lie, pads: where each stands: pos the middle of its H, x, z; y its deck's height; the way a helicopter faces there; D half the deck's size; start: helicopters start on it }, or null: none here
export function helipads(world) {
  const { E } = world.building, p = E.btDecks() >>> 0; if (!p) return null; const n = new Int32Array(E.memory.buffer, p + 8 * SIZE, 1)[0];
  const pads = Array.from({ length: n }, (_, k) => { const at = p + k * SIZE, [ux, uz, x, z, , heading, , , , roofY, y, D] = new Float64Array(E.memory.buffer, at, 12); return { name: textAt(E, at + 124), start: new Int32Array(E.memory.buffer, at + 120, 1)[0] !== 0, pos: new THREE.Vector3(x, 0, z), ux, uz, roofY, y, D, heading }; });
  return { p, pads, start: pads.find((q) => q.start) || null };
}
