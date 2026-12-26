// A design as the page and the compiled code hand it to each other (kern/bench.h, kern/yard.h), and what the workbench says of one, in words. The page's own: no game in here.
const PART = 112; // (bytes: kern/bench.h Part)
export { PART };
// each part's number: the parts list's own order (bench.js), then any a design has that the game no longer knows
const numberOf = new Map(); export const names = [], number = (id) => { let k = numberOf.get(id); if (k === undefined) { numberOf.set(id, (k = names.length)); names.push(id); } return k; };
let nameOf = (id) => id; export const saysOf = (fn) => { nameOf = fn; }; // (a part's name, for what's said)
const given = (v) => v ?? NaN, ONE = [1, 1, 1];
// a design's parts, written at p and read there
export function partsTo(buffer, p, L) {
  const I = new Int32Array(buffer, p, L.length * 28), D = new Float64Array(buffer, p, L.length * 14);
  L.forEach((q, i) => { I.set([number(q.id), q.mirror ? 1 : 0, q.color ?? -1, q.parent ?? -1], i * 28); D.set([...q.pos, ...q.quat, ...(q.scale || ONE), given(q.power), given(q.burn)], i * 14 + 2); });
}
export function partsAt(buffer, p, n) {
  const I = new Int32Array(buffer, p, n * 28), D = new Float64Array(buffer, p, n * 14); return Array.from({ length: n }, (_, i) => {
    const a = i * 28, d = i * 14 + 2, q = { id: names[I[a]], pos: [D[d], D[d + 1], D[d + 2]], quat: [D[d + 3], D[d + 4], D[d + 5], D[d + 6]], mirror: I[a + 1] === 1, color: I[a + 2] < 0 ? null : I[a + 2], parent: I[a + 3] };
    if (D[d + 7] !== 1 || D[d + 8] !== 1 || D[d + 9] !== 1) q.scale = [D[d + 7], D[d + 8], D[d + 9]]; if (!Number.isNaN(D[d + 10])) q.power = D[d + 10]; if (!Number.isNaN(D[d + 11])) q.burn = D[d + 11]; return q; });
}
// a part as it goes over the border (kern/yard.h Yard::parts): 16 numbers, every one a number
export const partOver = (q) => [number(q.id), (q.mirror ? 1 : 0) | (q.power == null ? 0 : 2) | (q.burn == null ? 0 : 4), q.color ?? -1, q.parent ?? -1, ...q.pos, ...q.quat, ...(q.scale || ONE), q.power ?? 0, q.burn ?? 0];

// ---- what a design amounts to
const LOOK = ['bike', 'boat', 'marine', 'waterline', 'car', 'rocket', 'vertical', 'grip', 'motors', 'driveWheels', 'wheels', 'heli', 'hover', 'rotors', 'tailRotors', 'mass', 'com', 'col', 'margin', 'stall', 'thrust', 'tw', 'wingArea', 'finArea', 'engines', 'props', 'jets', 'rockets', 'gear', 'floats', 'smoke', 'ctrl', 'sort', 'says'];
const TRUTHS = new Set(['car', 'rocket', 'vertical', 'heli']), POINTS = new Set(['com', 'col', 'ctrl']), HOW = ['bad', 'warn', 'info', 'good'], PUSH = ['engines', 'rockets', 'jets'];
const SAYS = [ // (S_*)
  'Start by adding a body from the parts list.',
  'The rotor can’t lift this much. Use a bigger rotor, more Power, or a lighter build.', 'Only just enough rotor lift: it will be slow to climb.', 'No tail rotor: it will spin round and round! Put one at the end of the tail.', 'The rotor is below the middle of the helicopter. Mount it on top.',
  'The rotor isn’t over the middle, so it will tip. Move it over the yellow dot.', 'No skids: it will sit on its belly. Add Helicopter Skids from Gear.', 'Ready to hover! Throttle to the middle to hold height.',
  (k) => `Its ${PUSH[k]} push it along and the wheels just roll. Add an engine from the Bike tab to drive the wheels.`, 'No engine: it can only roll downhill. Add an engine from the Bike tab.', 'The engine needs a wheel to push on. Use a Swingarm Wheel at the back.', 'The front wheel doesn’t steer. Use a Fork Wheel at the front.',
  'Heavy for its engine: it will be slow. Add Power or a bigger engine.', 'Ready to ride! Gas to go, brake to stop, steer to lean into the turns. Full gas for a wheelie!',
  (k) => `Its ${PUSH[k]} push it along and the wheels just roll. Add a Car Engine from the Car tab to drive the wheels.`, 'No engine: it can only roll downhill. Add a Car Engine from the Car tab.', 'The Car Engine needs Car Wheels to push on. Add some from the Car tab.', 'Fewer than 3 wheels: it will tip over. Use 4.',
  'Nothing steers. Use Steering Wheels at the front.', 'Heavy for its engine: it will be slow. Add Power or another engine.', 'Ready to drive! Gas to go, brake to stop (keep holding it to reverse), stick to steer.',
  'No engines: it’s a glider. It will start in the air.', 'Too heavy for its hull: it will sink! Use a bigger hull or fewer heavy parts.', 'No motor. Add an Outboard Motor, a Prop & Rudder or a Water Jet from the Boat tab.', (k) => `The ${nameOf(names[k])}'s propeller is out of the water. Put it at the back, down low.`,
  'Amphibious! It floats: in the water its wheels paddle it along slowly. Add an Outboard Motor to go faster.', 'Amphibious! It drives on land and floats on the water.', 'Ready to go boating! Gas to go, brake to slow down (keep holding it to reverse), stick to steer.',
  'Rocket plane: it steers like a rocket when the nose is up or the rockets are burning, and like a plane when the wings carry it.', 'Rocket ready! It launches standing up: full throttle, keep the nose pointing at the sky.', 'Not enough thrust to lift off. Add rockets or more Power.',
  'No wings. Only Arcade mode will get this off the ground.', 'Tail-heavy: the centre of mass is behind the lift. Expect flips in Sim mode. Move wings back or add weight up front.', 'Very nose-heavy. It will be hard to lift the nose. Move wings forward.', 'No vertical fin: it will yaw around in Pilot and Sim modes.',
  'Underpowered. Add engines or lose weight.', 'Thrust-to-weight over 1: it can climb straight up!', 'No landing gear: it will belly-slide on take-off. Starting in the air is easier.', 'Lopsided! It will roll or yaw in Sim mode (Arcade forgives this).', 'Looks flyable. Have fun!'];
// Look at p; point: what makes one of three numbers
export function lookAt(buffer, p, point = (x, y, z) => ({ x, y, z })) {
  const D = new Float64Array(buffer, p, LOOK.length + POINTS.size * 2), o = {}; let k = 0; for (const n of LOOK) { if (POINTS.has(n)) { o[n] = point(D[k], D[k + 1], D[k + 2]); k += 3; } else { o[n] = TRUTHS.has(n) ? D[k] !== 0 : D[k]; k++; } }
  const c = o.ctrl, S = new Int32Array(buffer, p + k * 8, o.says * 3); o.ctrl = { pitch: c.x, yaw: c.y, roll: c.z }; o.warnings = Array.from({ length: o.says }, (_, i) => { const t = SAYS[S[i * 3 + 1]]; return [HOW[S[i * 3]], typeof t === 'function' ? t(S[i * 3 + 2]) : t]; }); delete o.says;
  if (o.bike) o.bike = true; else delete o.bike; if (o.boat) o.boat = true; else { delete o.boat; delete o.marine; delete o.waterline; } return o;
}
