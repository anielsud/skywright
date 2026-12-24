// Landing gear: legs, floats and skids. Their detail (1, 2) is a tree the flight moves; on a vehicle the assembly makes the leg again on its way to the skin it meets.
import * as THREE from 'three';
import { M } from '../../../src/materials.js';
import { PM } from '../../../src/planeMaterials.js';
import { revolve, smoothProfile } from '../../../src/parts.js';
import { gearLegDetailed, strutLegs } from '../../../src/gearK.js';

function wheel(r, w) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.TorusGeometry(r * 0.72, r * 0.3, 12, 24), PM.tyre());
  tire.scale.z = w / (r * 0.6); tire.rotation.y = Math.PI / 2; g.add(tire);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.48, r * 0.48, w * 0.8, 16), M.aluminum());
  hub.rotation.z = Math.PI / 2; g.add(hub);
  return g;
}

export function gearLeg({ len, r, w = null, color = 0xdddddd, fairing = false, bogie = false, steer = false, tail = false, lv = 0 }) {
  if (lv) return gearLegDetailed({ len, r, w, color, fairing, bogie, steer, tail });
  const g = new THREE.Group();
  const strut = new THREE.Group();
  const sm = new THREE.Mesh(new THREE.CylinderGeometry(0.05 + r * 0.08, 0.05 + r * 0.08, len, 10), M.steel());
  sm.position.y = -len / 2; strut.add(sm);
  const oleo = new THREE.Mesh(new THREE.CylinderGeometry(0.07 + r * 0.1, 0.07 + r * 0.1, len * 0.45, 10), PM.skin(color));
  oleo.position.y = -len * 0.25; strut.add(oleo);
  const wheels = new THREE.Group(); wheels.position.y = -len; strut.add(wheels);
  const ww = w || r * 0.6;
  if (bogie) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, r * 3.2), M.steel()); wheels.add(beam);
    for (const dz of [-1, 1]) for (const dx of [-1, 1]) { const wh = wheel(r, ww); wh.position.set(dx * ww * 0.75, 0, dz * r * 1.2); wheels.add(wh); }
  } else {
    const wh = wheel(r, ww); wheels.add(wh);
    if (fairing) {
      const sp = new THREE.Mesh(revolve(smoothProfile([[-r * 1.3, 0], [-r, r * 0.45], [0, r * 0.62], [r * 1.5, 0.02]], 16), { segs: 20, sx: 0.55, sy: 1.0 }), PM.skin(color));
      wheels.add(sp);
    } else {
      const fork = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.06, 0.06, 0.06), M.steel()); fork.position.y = r * 0.2; wheels.add(fork);
    }
  }
  g.add(strut);
  g.userData.strut = strut; g.userData.wheels = wheels; g.userData.steer = steer;
  return g;
}

function float_({ len, r, color, lv = 0 }) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(revolve(smoothProfile([[-len / 2, 0.02], [-len / 2 + 0.6, r * 0.8], [0, r], [len / 2 - 0.5, r * 0.7], [len / 2, 0.05]], 30), { segs: 20, sy: 0.8, cap: true, yOff: (z) => (z < -len / 2 + 0.8 ? (z + len / 2 - 0.8) * -0.2 : 0) }), PM.skin(color));
  body.position.y = -1.0; g.add(body);
  if (lv) return strutLegs(g, { stations: [-len * 0.18, len * 0.18], y: -1.0 + r * 0.78, w: 0.05, c: 0.13, kind: 'float' }, color); // N-struts (kern/fit.h finds the skin they go to)
  for (const dz of [-len * 0.18, len * 0.18]) {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.0, 8), M.steel()); st.position.set(0, -0.5, dz); g.add(st);
  }
  return g;
}

function skid({ len, h, color, lv = 0 }) {
  const g = new THREE.Group();
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, len, 10), M.paint(color)); tube.rotation.x = Math.PI / 2; tube.position.y = -h; g.add(tube);
  if (lv) { // detail: the toe curls up from the end of the skid tube (the plain part's quarter-torus floated beside it)
    const toe = new THREE.TorusGeometry(0.22, 0.06, 8, 12, Math.PI / 2); toe.rotateZ(-Math.PI / 2); toe.rotateY(Math.PI / 2); toe.translate(0, -h + 0.22, -len / 2);
    g.add(new THREE.Mesh(toe, M.paint(color)));
    return strutLegs(g, { stations: [-len * 0.25, len * 0.25], y: -h + 0.03, w: 0.07, c: 0.12, kind: 'skid' }, color); // cross tubes (kern/fit.h finds the skin they go to)
  }
  const tipF = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.06, 8, 12, Math.PI / 2), M.paint(color)); tipF.rotation.y = Math.PI / 2; tipF.position.set(0, -h + 0.22, -len / 2); g.add(tipF);
  for (const dz of [-len * 0.25, len * 0.25]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, h, 8), M.steel()); st.position.set(0, -h / 2, dz); g.add(st); }
  return g;
}

// how each leg is made
const LEGS = {
  g_nose: { len: 0.95, r: 0.22, steer: true, fairing: false },
  g_main: { len: 1.05, r: 0.28, fairing: true },
  g_tail: { len: 0.38, r: 0.12, steer: true, tail: true },
  g_bush: { len: 1.2, r: 0.45, w: 0.4 },
  g_retract: { len: 1.5, r: 0.36 },
  g_retract_nose: { len: 1.6, r: 0.3, steer: true },
  g_bogie: { len: 2.8, r: 0.6, bogie: true },
};
export const MODELS = { ...Object.fromEntries(Object.entries(LEGS).map(([id, o]) => [id, (c, lv) => gearLeg({ ...o, color: c, lv })])), g_float: (c, lv) => float_({ len: 5.2, r: 0.4, color: c, lv }), g_skid: (c, lv) => skid({ len: 3.0, h: 1.0, color: c, lv }) };
