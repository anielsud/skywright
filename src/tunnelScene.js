// The wind tunnel building (visual only), as pieces for the room C++ draws (kern/shed.h; shedK.js RoomK.still): a glass-walled test section with a turntable and the sting that holds the
// model, the contraction with its honeycomb upstream, the diffuser and the big fan behind a grille downstream, light strips over the glass, and a control desk with dials beside it; the
// smoke's rake and the arrows with it. Air blows along +Z (from the contraction to the fan); the model's centre of mass sits at (0, Y0, 0). The shapes are a stored model, one per material
// (tools/models/tunnel.mjs). What moves (role: the arrows, the fan, the needles) C++ moves (kern/tunnelRun.h).
//   a piece: { g: its geometry, kind (shedK.js), at: its matrix, col, clear, metal, basic: lit by itself, plain: no tone map, side, depth, order, map, role }
import * as THREE from 'three';
import { tunnelModel } from './hangarEnv.js';
import { BATCH, GLASS, OVER } from './shedK.js';

export const Y0 = 5; // height of the model's centre (the test section is 10 high)
export const FAN = { y: 6.6, z: 26 }; // the fan's axle: its height, and the wall it stands in
export const SECTION = { x0: -8, x1: 8, y0: 0, y1: 10, z0: -14, z1: 14 };
const FRONT = 0, BACK = 1, BOTH = 2, ARROWS = [0x4cd486, 0xff5a4f, 0xc58cff, 0xffd400], SHAFT = 1, HEAD = 5, FAN_ = 9, NEEDLE = 10; // (roles: kern/shed.h Piece)

const col = (c) => new THREE.Color(...[].concat(c)).toArray(), std = (color, metal = 0, more = {}) => ({ col: col(color), metal, ...more }), lit = (color, more = {}) => ({ col: col(color), basic: true, ...more });
const at = (x = 0, y = 0, z = 0) => new THREE.Matrix4().makeTranslation(x, y, z), turned = (m, x, y, z) => m.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z)));
// a painted sign's picture; the caller disposes it with the room
function signPicture(lines, w = 1024, h = 256, bg = '#11161d', fg = '#ffcf4a') {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = fg; g.lineWidth = 10; g.strokeRect(14, 14, w - 28, h - 28);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach(([t, size, y]) => { g.font = `800 ${size}px system-ui, sans-serif`; g.fillText(t, w / 2, y); });
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; return tex;
}

// rake: where the smoke's nozzles and pipes are (TunnelK.rake) -> { pieces, lamps, sign }
export function tunnelRoom(rake) {
  const S = SECTION, L = [], add = (g, look, m = at(), more = {}) => L.push({ kind: BATCH, side: FRONT, depth: true, order: 0, clear: 1, metal: 0, ...look, ...more, g, at: m });
  const LOOK = {
    floor: std(0x34373c), dark: std(0x15181c), wall: std(0x262b31, 0, { side: BACK }), steel: std(0x7d848c, 0.85), frame: std(0x3e454d, 0.7), yellow: std(0xe0a400, 0.2), stripe: std(0xd8dde2), duct: std(0x4b525a, 0.6), blade: std(0x2c3136, 0.5), desk: std(0x2a2f36, 0.2),
    glass: std(0xd8ecff, 0, { kind: GLASS, clear: 0.1, depth: false, side: BOTH, order: 6 }), lamp: lit([2.6, 2.6, 2.4]), screen: lit([0.08, 0.35, 0.55]), led: lit([0.3, 2.2, 0.6]), red: lit([2.4, 0.25, 0.15]), dial: std(0xf2efe6), needle: lit(0xff3020),
  };
  const M = tunnelModel(), put = (shapes, m, more) => { for (const [k, g] of Object.entries(shapes)) add(g, LOOK[k], m, more); };
  put(M.hall);
  for (const x of [S.x0, S.x1]) add(new THREE.PlaneGeometry(28, 10), LOOK.glass, turned(at(x, 5, 0), 0, Math.PI / 2, 0));
  add(new THREE.PlaneGeometry(16, 28), LOOK.glass, turned(at(0, 10, 0), Math.PI / 2, 0, 0));
  put(M.fan, at(0, FAN.y, FAN.z + 1.2), { role: FAN_ }); // (spins)
  for (let k = 0; k < 3; k++) { const m = turned(turned(at(-12.78, 2.05, 0.8 + k * 2.2), 0, -Math.PI / 2, 0), -0.45, 0, 0); put(M.dial, m); add(M.needle.needle, LOOK.needle, m, { role: NEEDLE + k }); } // three dials on the desk: lift, drag, speed (needles turn)
  const sign = signPicture([['WIND TUNNEL', 120, 105], ['TEST SECTION 1  ·  AIR FLOWS THIS WAY  →', 44, 195]]); add(new THREE.PlaneGeometry(9, 2.25), lit(0xffffff, { map: sign, plain: true }), turned(at(-14.5, 13.5, 0), 0, Math.PI / 2, 0));
  add(new THREE.SphereGeometry(0.22, 20, 12), std(0xcfd5db, 1), at(0, Y0 - 0.18, 0)); // the ball the model hangs on
  add(rakeShape(rake), std(0x9aa3ac, 0.9));
  // the arrows at the middle of the mass: lift, drag, side push, weight
  const shaft = new THREE.CylinderGeometry(0.055, 0.055, 1, 10); shaft.translate(0, 0.5, 0); const head = new THREE.ConeGeometry(0.16, 0.34, 14); head.translate(0, 0.17, 0);
  ARROWS.forEach((c, i) => { const look = lit(c, { kind: OVER, clear: 0.92, plain: true, depth: false, order: 30 }); add(shaft, look, at(0, Y0, 0), { role: SHAFT + i }); add(head, look, at(0, Y0, 0), { role: HEAD + i }); });
  // the lamps (always these)
  const V = (x, y, z) => new THREE.Vector3(x, y, z), lamp = (color, intensity, position, to) => ({ color: new THREE.Color(color), intensity, position, target: { position: to }, visible: true });
  const lamps = { dome: { color: new THREE.Color(0xc4d8ff), groundColor: new THREE.Color(0x23262b), intensity: 0.9, position: V(0, 1, 0) }, sun: lamp(0xfff4e6, 2.3, V(-9, 22, -10), V(0, Y0, 0)), key: lamp(0x9fc4ff, 0.7, V(12, 8, 14), V(0, 0, 0)) };
  return { pieces: L, lamps, sign };
}

// the smoke rake: one nozzle per streamline seed, on vertical feed pipes from a manifold on the floor, all in one shape
function rakeShape(P) {
  const parts = []; let n = 0;
  for (let i = 0; i < P.length; i += 5) {
    const [what, x, y, z, len] = P.subarray(i, i + 5), g = what === 3 ? new THREE.BoxGeometry(len, 0.18, 0.3) : what === 1 ? new THREE.CylinderGeometry(0.045, 0.045, len, 8) : what === 2 ? new THREE.CylinderGeometry(0.03, 0.03, len, 6) : new THREE.CylinderGeometry(0.035, 0.05, len, 8);
    if (what === 0 || what === 2) g.rotateX(Math.PI / 2); g.translate(x, y, z); const q = g.toNonIndexed(); n += q.attributes.position.count; parts.push(q);
  }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0; for (const g of parts) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); return out;
}
