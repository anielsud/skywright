// Vehicles no stock one is like, for the suites that build them all: every leg, every joint, cockpits set into each other.
import * as THREE from 'three';
const at = (id, x, y, z, parent = 0, o = {}) => ({ id, pos: [x, y, z], quat: [0, 0, 0, 1], mirror: false, color: 0x3366aa, parent, ...o }), turn = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)).toArray();
const two = (id, x, y, z, parent = 0, o = {}) => [at(id, x, y, z, parent, o), at(id, -x, y, z, parent, { ...o, mirror: true })];
// what no stock vehicle has
const MADE = [
  { name: 'every leg', parts: [at('fus_light', 0, 0, 0, -1), ...two('w_taper', 0.4, -0.3, 0), at('g_nose', 0, -0.5, -1.6), ...two('g_bush', 0.9, -0.4, 0.3, 1), at('g_tail', 0, -0.2, 3), ...two('g_retract', 2.2, -0.35, 0.2, 1, { quat: turn(0.1, 0, 0.2) }), ...two('g_main', 3, -0.35, 0.9, 1), at('g_main', 0, -0.5, 1), ...two('x_tank', 1.6, -1.1, 0, 1), at('g_bogie', 0, -0.4, 1.8, 0, { scale: [0.5, 0.5, 0.5] })] },
  { name: 'on floats', parts: [at('fus_sport', 0, 0, 0, -1), ...two('w_trainer', 0.4, 0.3, 0), ...two('g_float', 1.2, -0.6, 0), at('ck_fighter', 0, 0.45, -0.6), at('e_jet_small', 0, 1.6, 1.5), at('e_electric', 0, 0, -3.6)] },
  { name: 'on skids', parts: [at('fus_heli', 0, 0, 0, -1), ...two('g_skid', 0.7, -0.7, 0), at('r_main', 0, 1.3, 0), at('fus_boom', 0, 0.3, 3), at('r_tail', 0.4, 0.4, 5.4, 4), ...two('x_smoke', 0.9, 0.8, 1)] },
  { name: 'a car of parts', parts: [at('b_buggy', 0, 0, 0, -1), at('ck_open', 0, 0.3, 0), at('c_motor', 0, 0.6, 1.3), ...two('c_wheel_steer', 0.9, -0.1, -1.4), ...two('c_wheel', 0.9, -0.1, 1.4), at('c_monster', 0, 0.4, -2.6)] },
];
// the joints none of them has: an open cockpit, a glass nose and a rotor's mast on a body with a skin, booms through a wing (one mirrored, leaning), a body on a body, an engine on its back
const LEAN = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05, 0.1, 0.2)).toArray();
const JOINTS = { name: 'every joint', parts: [at('fus_light', 0, 0, 0, -1), at('ck_open', 0, 0.62, -1.6), at('ck_glassnose', 0, 0, -3.7), at('r_main', 0, 1.1, 0.6), at('w_ellipse', 0.4, -0.3, 0), at('w_ellipse', -0.4, -0.3, 0, 0, { mirror: true }), at('fus_boom', 2.6, -0.3, 0.6, 4, { scale: [0.9, 1.1, 1] }), at('fus_boom', -2.6, -0.3, 0.6, 5, { mirror: true, quat: LEAN }), at('fus_glider', 0.9, 0.5, 2.2, 0, { quat: LEAN, scale: [1.2, 1, 0.9] }), at('g_retract', 0.75, 0.1, 3.2), at('e_jet_small', 0, 0.7, 2.2), at('ck_bubble', 0.9, 1, 1.4, 8, { quat: LEAN })] };
export const ODD = [...MADE, JOINTS, { name: 'two cockpits in one', parts: [at('fus_light', 0, 0, 0, -1), at('ck_bubble', -0.25, 0.4, -0.5), at('ck_bubble', 0.25, 0.42, -0.3), at('ck_fighter', 0, 0.5, 0.5), at('w_trainer', 0.4, 0.3, 0)] }];
