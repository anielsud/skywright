// Motorbike parts (the Bike tab): two frames with their bodywork, fork wheels that steer on telescopic forks, swingarm
// wheels on a monoshock, two engines. They register into PARTS like parts.js's own (same fields, same
// build(color, { detail }) contract), so the hangar, physics and save codes treat them like any other part. Physics:
// the wheels are ordinary car wheels (one ray each, straight down from the part's origin); two of them in line on the
// centreline make the vehicle a bike (kern/made.h). Visual: the wheel parts carry their own moving rig (kern/craft.h moves
// it): the fork turns about its raked steering head and its lower legs slide up the
// outer tubes as the wheel rises; the swingarm swings about its pivot and the shock squeezes. Their mounts (steering
// stem, swingarm pivot, shock top, engine and exhaust hangers) are feet that kern/fittings.h carries to whatever the kid
// bolted them under, so a bike built from any parts holds together. The rider is crew.js's ('bars' seats).
import * as THREE from 'three';
import { def } from './parts.js';
import { V } from './partDetail.js';

// ---------- geometry helpers ----------
export const xCyl = (r, x0, x1, y = 0, z = 0, segs = 16) => { const g = new THREE.CylinderGeometry(r, r, Math.abs(x1 - x0), segs); g.rotateZ(Math.PI / 2); g.translate((x0 + x1) / 2, y, z); return g; };
export const box = (sx, sy, sz, x, y, z) => { const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(x, y, z); return g; };
export const _up = V(0, 1, 0);

// ---------- wheels ----------

// ---------- the front wheel: telescopic fork that steers ----------
export const _z = V(0, 0, 1);

// ---------- the rear wheel: swingarm on a monoshock ----------

// ---------- engines ----------

// ---------- frames and bodywork ----------

// ---------- the parts ----------
// Stock geometry (shared with design.js's presets): fork and swingarm wheels for each kind of bike.
export const DIRT_F = { r: 0.37, w: 0.09, h: 0.1, len: 0.32, Lf: 0.92, rake: 0.47, fx: 0.105, ro: 0.03, rin: 0.024, Hc: 0.17, outerL: 0.58, overlap: 0.24, bars: 'mx', fender: 'high', plate: true, discs: [-0.062], discR: 0.135, spokes: true, knobby: true, tubeIn: 'gold', lugC: 0x1c1d20, clampC: 0xe8601c, rimC: 0x1a1a1c };
export const DIRT_R = { r: 0.35, w: 0.12, h: 0.1, len: 0.32, P: [-0.08, -0.58], ax: 0.1, aw: 0.035, ah: 0.07, pfx: 0.135, shockTop: [0.36, -0.62], shockLug: [0, 0.12], spokes: true, knobby: true, discs: [0.065], discR: 0.11, sprocket: -0.072, sprR: 0.1, armC: 'alu', rimC: 0x1a1a1c };
export const SPORT_F = { r: 0.31, w: 0.12, h: 0.085, len: 0.22, Lf: 0.72, rake: 0.42, fx: 0.105, ro: 0.032, rin: 0.025, Hc: 0.14, outerL: 0.44, overlap: 0.2, bars: 'clip', fender: 'hug', discs: [-0.07, 0.07], discR: 0.155, spokes: false, knobby: false, tubeIn: 'gold', lugC: 0x15161a, clampC: 0x2b2d31, rimC: 0x15161a, tubeC: 0x15161a };
export const SPORT_R = { r: 0.32, w: 0.19, h: 0.1, len: 0.22, P: [-0.02, -0.56], ax: 0.155, aw: 0.04, ah: 0.09, pfx: 0.172, shockTop: [0.25, -0.58], shockLug: [0, 0.13], spokes: false, knobby: false, discs: [0.085], discR: 0.11, sprocket: -0.12, sprR: 0.1, armC: 'alu', rimC: 0x15161a, hubW: 0.2, springC: 0xc8102e };
// where the stock frames put their head tubes: the stock fork's top clamp at full extension (fork part at FORK_AT)
export const DIRT_AT = { fork: [0, -0.2, -0.74], rear: [0, -0.22, 0.74], engine: [0, -0.32, -0.07] };
export const SPORT_AT = { fork: [0, -0.18, -0.7], rear: [0, -0.17, 0.7], engine: [0, -0.24, -0.08] };

def({ id: 'b_dirt', cat: 'bike', name: 'Dirt Bike Frame', desc: 'Motocross frame with tank, seat, shrouds and a high fender. Add a fork wheel in front, a swingarm wheel behind and an engine.', mass: 150, hp: 900, color: 0xe8601c, stand: 'box', riderDrag: 0.55 });
def({ id: 'b_sport', cat: 'bike', name: 'Sport Bike Frame', desc: 'Racing frame with a full fairing, a screen and a tail. Add a road fork wheel, a road swingarm wheel and the four-cylinder engine.', mass: 185, hp: 1100, color: 0x1d4e89, stand: 'paddock', riderDrag: 0.36 });
const forkDef = (id, name, desc, o, mass) => def({ id, cat: 'bike', name, desc, mass, hp: 700, color: o.knobby ? 0xe8601c : 0x1d4e89, attach: 'gear',
  gear: { len: o.len, r: o.r, steer: true, brake: true, drive: false, limit: o.knobby ? 11 : 8, k: 3 } });
const swingDef = (id, name, desc, o, mass) => def({ id, cat: 'bike', name, desc, mass, hp: 800, color: 0x1a1a1c, attach: 'gear',
  gear: { len: o.len, r: o.r, steer: false, brake: true, drive: true, limit: o.knobby ? 11 : 8, k: 3, grip: 1.15 } });
forkDef('b_fork_dirt', 'Dirt Fork Wheel', 'Knobby front wheel on long-travel forks with wide bars and a number plate. It steers. Put it at the front of a bike.', DIRT_F, 16);
forkDef('b_fork_road', 'Road Fork Wheel', 'Sticky front wheel on stiff racing forks with low clip-on bars and twin brakes. It steers.', SPORT_F, 18);
swingDef('b_swing_dirt', 'Dirt Swingarm Wheel', 'Knobby back wheel on a swingarm with a big shock and a chain. The engine drives it.', DIRT_R, 18);
swingDef('b_swing_road', 'Road Swingarm Wheel', 'Fat slick back wheel on a racing swingarm with a shock. The engine drives it.', SPORT_R, 22);
// Engines: the 'drive' engine type, like the Car Engine: it pushes through the driven wheels. sound: the engine voice
// (motorSound.js: a single-cylinder thumper, a screaming inline four).
def({ id: 'b_single', cat: 'bike', name: 'Dirt Bike Engine', desc: 'Big single-cylinder thumper with a high pipe. Drives the back wheel. Full gas for a wheelie!', mass: 34, hp: 700, color: 0x2b2d31,
  engine: { type: 'drive', thrust: 2300, vmax: 44, sound: 'dirtbike', idleRpm: 1400, maxRpm: 2700, cyl: 1 } });
def({ id: 'b_four', cat: 'bike', name: 'Sport Bike Engine', desc: 'Screaming four-cylinder racing engine. Very fast!', mass: 60, hp: 900, color: 0x2b2d31,
  engine: { type: 'drive', thrust: 2700, vmax: 70, sound: 'sportbike', idleRpm: 1300, maxRpm: 2700, cyl: 4 } });
