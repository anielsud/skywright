// A design as the page has it: a name, a paint scheme and a list of parts, each with its place, its turn, its size and what it hangs on. What one amounts to, and all that's done to it in the hangar:
// compiled code (kern/bench.h, src/bench.js). The stock ones' parts, and the codes designs are shared by: compiled too (kern/stock.h, kern/share.h); here are the stock ones' names and words.
import * as THREE from 'three';
import { PARTS } from './parts.js';
import './vehicleParts.js';
import './bikeParts.js';
import './supersonicParts.js';
import './boatParts.js';
import './stockLiveries.js';
import { LIVERIES } from './liveries.js';
import { ROUND_EXTRAS, look } from './bench.js';
import { always } from './kernMod.js';
import { WASM } from '../vendor/kern/designs.js';

export const partScale = (p) => p.scale || [1, 1, 1];
export function partMatrix(p, out = new THREE.Matrix4()) {
  const [sx, sy, sz] = partScale(p);
  return out.compose(new THREE.Vector3(...p.pos), new THREE.Quaternion(...p.quat), new THREE.Vector3(p.mirror ? -sx : sx, sy, sz));
}

// ---------- resizing ----------
// Long round extras resize like bodies; wings/tails by span and chord; everything else by one uniform Size.
const isFin = (id) => PARTS[id].attach === 'fin'; // fins are built span-up (+Y), thickness along X
// The sliders a part offers: [key, label, min, max]
export function sizeSliders(id) {
  const d = PARTS[id]; if (!d) return [];
  if (d.cat === 'fuselage' || ROUND_EXTRAS.has(id)) return [['len', 'Length', 0.5, 3], ['dia', 'Diameter', 0.5, 2.5]];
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
export const POWER_RANGE = [0.25, 3], BURN_RANGE = [5, 120];
export const partPower = (p) => p.power ?? 1;
export const partBurn = (p) => p.burn ?? PARTS[p.id].engine?.burn ?? 0;
export function mirroredOf(p) {
  const m = { ...p, pos: [-p.pos[0], p.pos[1], p.pos[2]], quat: [p.quat[0], -p.quat[1], -p.quat[2], p.quat[3]], mirror: !p.mirror };
  if (p.scale) m.scale = [...p.scale]; // don't share the array with the original
  return m;
}

export function newPart(id, pos, opts = {}) {
  const q = opts.rot ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...opts.rot.map(THREE.MathUtils.degToRad))) : new THREE.Quaternion();
  return { id, pos: [...pos], quat: [q.x, q.y, q.z, q.w], mirror: !!opts.mirror, color: opts.color ?? PARTS[id].color, parent: opts.parent ?? -1 };
}

// what a design amounts to: its weight and balance, what kind of vehicle it is, what's wrong with it (bench.js LOOK: the names of it all)
export function analyze(design) { return look(design); }

// ---------- the stock ones ----------
// Every stock vehicle wears a livery (stockLiveries.js) but the boats: design.livery names its key. [name, words, livery, stands up], in kern/stock.h's order.
const STOCK = [
  ['Kestrel', 'Friendly high-wing trainer. The best first plane.', 'kestrel'],
  ['Viper', 'Afterburning jet fighter with a sharkmouth. Fast, twitchy, loud.', 'viper'],
  ['Tempest', 'Radial-engined warbird taildragger with invasion stripes and a checkerboard nose.', 'tempest'],
  ['Twin Pod', 'Two racing fuselages joined by one wing. Double the fun.', 'twinpod'],
  ['Albatross', 'Island-hopping float plane. Take off and land on water!', 'albatross'],
  ['Jumbo', 'Skywright Airlines four-engine airliner. Heavy, stable, majestic.', 'airline'],
  ['Centipede', 'Fourteen engines. Props AND jets. And a big grin. Because why not.', 'centipede'],
  ['Kite', 'Sailplane. No engine: find rising air over hills and glide forever.', 'kite'],
  ['Firecracker', 'Delta wing + two rocket boosters + a jet, painted with flames. Hold on tight.', 'firecracker'],
  ['Dragonfly', 'Rescue helicopter with a bubble nose. Throttle to the middle to hover, stick to fly around.', 'rescue'],
  ['Dune Buggy', 'Off-road racer: giant knobby tyres, a roll cage and a supercharged V8. Throttle to go, stick to steer, pull back to reverse.', 'buggy'],
  ['Stardust', 'Black rocket plane for the edge of space. Full throttle, pull up until you point at the sky, and hold on!', 'stardust'],
  ['Chomper', 'Monster truck with a shark grin and wheels taller than you. Throttle to go, stick to steer, pull back to reverse.', 'chomper'],
  ['Hornet', 'Pylon air racer: a big engine on a tiny plane, checkerboard and all. Very fast, very loud.', 'racer'],
  ['Rocket', 'A real space rocket! It starts standing up. Full throttle to launch, keep it pointing up, and fly all the way to space.', 'rocket', true],
  ['Dirt Bike', 'Motocross bike with knobby tyres and long bouncy forks. Gas to go, steer to lean into turns, full gas for a wheelie!', 'dirtbike'],
  ['Sport Bike', 'Racing motorbike with a full fairing and a fat slick tyre. Tuck in and go very fast. Brake hard for a stoppie!', 'sportbike'],
  ['SR-71 Blackbird', 'Mach 3 spy plane. It needs the whole runway! Full throttle lights the afterburners: climb above 60,000 ft and it keeps getting faster.', 'blackbird'],
  ['Speedboat', 'A fast speedboat with a big outboard motor. Full gas: the bow comes up, then it zooms up on the plane!'],
  ['Jet Ski', 'A zippy jet ski. Squirts water out the back to go, leans into the turns and leaves a big wake.'],
  ['Fireboat', 'A big red harbour fireboat. Press the smoke button (or Space) to fire the water cannons!'],
  ['Pontoon', 'A party boat: two big tubes, comfy couches and a sunshade. Slow, steady and almost impossible to tip over.'],
];
let mod = null; const kern = () => (mod ||= always('designs', WASM));
const chars = (E, p) => { const b = new Uint8Array(E.memory.buffer); let t = ''; for (; b[p]; p++) t += String.fromCharCode(b[p]); return t; };
// a run of numbers a call gave back: how many, then them
const given = (E, p) => new Float64Array(E.memory.buffer, p + 8, new Float64Array(E.memory.buffer, p, 1)[0]);
export function makePresets() {
  const E = kern(), D = given(E, E.stockAll() >>> 0); let k = 1; const take = (n) => Array.from(D.subarray(k, (k += n))), ids = new Map(), idAt = (p) => ids.get(p) ?? (ids.set(p, chars(E, p)), ids.get(p));
  return STOCK.map(([name, desc, livery, vertical]) => {
    const parts = Array.from({ length: D[k++] }, () => {
      const id = idAt(D[k++]), pos = take(3), quat = take(4), mirror = D[k++] === 1, color = D[k++], parent = D[k++], scale = take(3), power = D[k++], burn = D[k++], p = { id, pos, quat, mirror, color, parent };
      if (scale[0] === scale[0]) p.scale = scale; if (power === power) p.power = power; if (burn === burn) p.burn = burn; return p; });
    return { name, desc, parts, ...(livery ? { livery } : {}), ...(vertical ? { vertical } : {}) };
  });
}

// ---------- the share code ----------
const text = (o, t) => { o.push(t.length); for (let i = 0; i < t.length; i++) o.push(t.charCodeAt(i)); };
export function cloneDesign(d) { return JSON.parse(JSON.stringify(d)); }
export function encodeDesign(d) {
  const o = [], num = (v) => o.push(v ?? NaN), state = (v) => o.push(v === undefined ? 0 : v === null ? 2 : 1, v ?? NaN);
  text(o, String(d.name ?? '')); text(o, d.livery ? String(d.livery) : ''); o.push(d.vertical ? 1 : 0, d.parts.length);
  for (const p of d.parts) { text(o, p.id); o.push(...p.pos, ...p.quat, p.mirror ? 1 : 0); num(p.color); num(p.parent); o.push(p.scale ? 1 : 0, ...(p.scale || [0, 0, 0])); state(p.power); state(p.burn); }
  const E = kern(), at = E.shareRoom(o.length) >>> 0; new Float64Array(E.memory.buffer, at, o.length).set(o);
  const q = E.shareCode(at) >>> 0, n = new Int32Array(E.memory.buffer, q, 1)[0], b = new Uint8Array(E.memory.buffer, q + 4, n); let code = ''; for (let i = 0; i < n; i += 8192) code += String.fromCharCode(...b.subarray(i, i + 8192)); return code;
}
export function decodeDesign(s) {
  const E = kern(), code = String(s), at = E.shareRoom(code.length) >>> 0, A = new Float64Array(E.memory.buffer, at, code.length); for (let i = 0; i < code.length; i++) A[i] = code.charCodeAt(i);
  const p = E.shareRead(at, code.length, ...POWER_RANGE, ...BURN_RANGE) >>> 0; if (!p) throw new Error('not a design’s code');
  const D = given(E, p); let k = 0; const word = () => { let t = ''; for (let n = D[k++]; n > 0; n--) t += String.fromCharCode(D[k++]); return t; }, list = () => { const n = D[k++]; return n < 0 ? undefined : Array.from(D.subarray(k, (k += n)), (v) => (v === v ? v : null)); }, some = () => { const v = D[k++]; return v === v ? v : null; };
  const name = word(), livery = word(), vertical = D[k++] === 1, parts = [];
  for (let n = D[k++]; n > 0; n--) {
    const id = word(), q = { id, pos: list(), quat: list(), mirror: D[k++] === 1 }, long = D[k++], color = some(), parent = some(), scale = list(), power = some(), burn = some();
    q.color = long > 4 ? color : undefined; q.parent = long > 5 ? parent : undefined;
    if (scale.length) q.scale = scale; if (power !== null) q.power = power; if (burn !== null) q.burn = burn; if (PARTS[id]) parts.push(q);
  }
  return { name: name || 'Imported', ...(LIVERIES[livery] ? { livery } : {}), ...(vertical ? { vertical: true } : {}), parts };
}
