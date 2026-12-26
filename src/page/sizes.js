// How a part is resized and tuned, as the hangar's sliders show it. Long round extras resize like bodies; wings and tails by span and chord; everything else by one uniform Size.
// (What a size weighs and pushes is the game's: kern/bench.h.)
import { PARTS } from './lists.js';

export const partScale = (p) => p.scale || [1, 1, 1];
const isFin = (id) => PARTS[id].attach === 'fin'; // fins are built span-up (+Y), thickness along X
// The sliders a part offers: [key, label, min, max]
export function sizeSliders(id) {
  const d = PARTS[id]; if (!d) return [];
  if (d.cat === 'fuselage' || d.round) return [['len', 'Length', 0.5, 3], ['dia', 'Diameter', 0.5, 2.5]];
  if (d.wing) return [['span', 'Span', 0.5, 2.5], ['chord', 'Chord', 0.5, 2]];
  return [['size', 'Size', 0.5, 2.5]];
}
// Which local scale components ([x, y, z]) a slider drives. Chord also scales thickness so the airfoil keeps its shape.
export function sizeAxes(id, key) {
  if (key === 'len') return [2];
  if (key === 'dia') return [0, 1];
  if (key === 'span') return [isFin(id) ? 1 : 0];
  if (key === 'chord') return [2, isFin(id) ? 0 : 1];
  return [0, 1, 2];
}
export const sizeValue = (p, key) => partScale(p)[sizeAxes(p.id, key)[0]];
export const thrustScale = (p) => { const [sx, sy, sz] = partScale(p); return Math.cbrt(sx * sy * sz) ** 2; }; // thrust grows with intake / prop disc area
// Engine tuning: power multiplies stock thrust (0.25–3); rockets also carry a burn time in seconds.
export const POWER_RANGE = [0.2, 3], BURN_RANGE = [5, 120];
export const partPower = (p) => p.power ?? 1;
export const partBurn = (p) => p.burn ?? PARTS[p.id].engine?.burn ?? 0;
