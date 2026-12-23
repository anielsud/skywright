// The sport bike's frame. (index.mjs: how these become models.)
import * as THREE from 'three';
import { DIRT_AT, DIRT_F, SPORT_AT, SPORT_F, box, xCyl } from '../../../src/bikeParts.js';
import * as CK from './cabkit.mjs';
import { M } from '../../../src/materials.js';
import { Bag, V, bar, pipe, tube } from '../../../src/partDetail.js';
import { anod, glass, plastic, seatMat } from '../../../src/partMaterials.js';
import { PM } from '../../../src/planeMaterials.js';
import { chaikin, superLoft } from './common.mjs';

export const MODELS = {};

export const BLACK = 0x17181b;

// A flat shape drawn in the side view ([[z, y], ...]) and given a thickness across the bike, centred on x.
export function side(pts, x, depth, bevel = 0.006) {
  const sh = new THREE.Shape(); pts.forEach(([z, y], i) => (i ? sh.lineTo(z, y) : sh.moveTo(z, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.002, depth - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, -Math.max(0.002, depth - 2 * bevel) / 2); g.rotateY(-Math.PI / 2); g.translate(x, 0, 0);
  return g;
}

// Frame-local: forward -Z, up +Y; the head tube lies on the stock fork's steering axis. Seats are declared for crew.js
// ('bars': hands on the fork's grips, feet on the pegs). The frame's mass includes its rider's.
export function headTube(b, T, a, Hc, m) {
  const p0 = T.clone().addScaledVector(a, -Hc + 0.024), p1 = T.clone().addScaledVector(a, -0.032);
  b.add(bar(p0, p1, 0.068, 0.068, true, 18), m);
  return [p0, p1];
}

function sportFrame(c, lv) {
  const g = new THREE.Group(), b = new Bag(), alu = M.aluminum(), paint = PM.carPaint(c, 'satin'), blk = plastic(BLACK), dark = anod(0x2b2d31);
  const rake = SPORT_F.rake, a = V(0, Math.cos(rake), Math.sin(rake)), T = SPORT_T;
  const [h0, h1] = headTube(b, T, a, SPORT_F.Hc, alu);
  for (const sx of [-1, 1]) { // twin aluminium spars round the engine to the pivot
    b.add(superLoft([{ z: -0.42, hw: 0.04, top: 0.24, bot: 0.12, n: 6 }, { z: -0.2, hw: 0.04, top: 0.21, bot: 0.06, n: 6 }, { z: 0.02, hw: 0.04, top: 0.12, bot: -0.02, n: 6 }, { z: 0.13, hw: 0.04, top: 0.01, bot: -0.27, n: 6 }].map((s) => ({ ...s, hw: 0.025 })), 12, !!lv).translate(sx * 0.155, 0, 0), alu);
    b.add(bar(h1.clone().lerp(h0, 0.5), V(sx * 0.155, 0.18, -0.41), 0.05, 0.08), alu); // head stock gussets
    b.add(box(0.02, 0.15, 0.12, sx * 0.172, -0.19, 0.14), alu); // pivot plates
    b.add(side([[0.12, -0.13], [0.3, -0.19], [0.32, -0.25], [0.12, -0.27]], sx * 0.185, 0.012, 0.003), alu); // rearset hangers
    b.add(bar(V(sx * 0.19, -0.215, 0.27), V(sx * 0.27, -0.215, 0.27), 0.022, 0.022, true, 10), dark); // pegs
    b.add(tb3(sx), dark);
  }
  function tb3(sx) { return (lv ? pipe : tube)([V(sx * 0.155, 0.08, 0.0), V(sx * 0.1, 0.17, 0.4), V(sx * 0.07, 0.22, 0.75)], 0.012, 8, 20); } // subframe
  b.add(xCyl(0.012, -0.15, 0.15, 0.1, 0.12), dark); // shock top cross member
  // bodywork: the nose with its headlights and screen, the side panels and belly pan, tank, seat, tail
  const nose = chaikin([{ z: -0.9, hw: 0.04, top: 0.22, bot: 0.15, n: 2.5 }, { z: -0.84, hw: 0.15, top: 0.31, bot: 0.15, n: 3 }, { z: -0.7, hw: 0.24, top: 0.38, bot: 0.15, n: 3.5 }, { z: -0.54, hw: 0.29, top: 0.41, bot: 0.12, n: 4 }, { z: -0.44, hw: 0.29, top: 0.39, bot: 0.02, n: 4 }], 2);
  b.add(superLoft(nose, lv ? 36 : 14, !!lv), paint);
  for (const sx of [-1, 1]) b.add(side([[-0.44, 0.08], [-0.4, -0.1], [-0.32, -0.27], [-0.1, -0.31], [0.15, -0.27], [0.12, -0.05], [0.02, 0.06], [-0.25, 0.1]], sx * 0.215, 0.02), paint); // side panels, set in behind the front cowl where the rider's knees go (clear of the road at full lean)
  b.add(superLoft([{ z: -0.27, hw: 0.2, top: -0.22, bot: -0.46, n: 2.2 }, { z: 0.13, hw: 0.2, top: -0.22, bot: -0.43, n: 2.2 }], 20, !!lv), paint); // belly pan, meeting the side panels
  if (lv) for (const sx of [-1, 1]) { const vent = side([[-0.3, -0.06], [-0.12, -0.12], [-0.12, -0.16], [-0.3, -0.12]], sx * 0.226, 0.004, 0.001); b.add(vent, blk); }
  const tank = chaikin([{ z: -0.34, hw: 0.1, top: 0.3, bot: 0.15, n: 3 }, { z: -0.26, hw: 0.17, top: 0.36, bot: 0.1, n: 3.5 }, { z: -0.1, hw: 0.18, top: 0.355, bot: 0.08, n: 4 }, { z: 0.05, hw: 0.13, top: 0.27, bot: 0.1, n: 3.5 }], 1);
  const saddle = chaikin([{ z: 0.0, hw: 0.11, top: 0.235, bot: 0.12, n: 3 }, { z: 0.12, hw: 0.13, top: 0.215, bot: 0.11, n: 4 }, { z: 0.36, hw: 0.11, top: 0.235, bot: 0.12, n: 4 }], 1);
  b.add(superLoft(tank, lv ? 28 : 12, !!lv), paint); // tank
  b.add(superLoft(saddle, 20, !!lv), seatMat());
  b.add(superLoft(chaikin([{ z: 0.3, hw: 0.13, top: 0.25, bot: 0.06, n: 3.5 }, { z: 0.55, hw: 0.11, top: 0.33, bot: 0.14, n: 3.5 }, { z: 0.82, hw: 0.06, top: 0.37, bot: 0.24, n: 3 }, { z: 0.88, hw: 0.03, top: 0.35, bot: 0.27, n: 2.5 }], 1), lv ? 28 : 12, !!lv), paint); // tail
  if (lv) {
    const scr = superLoft(chaikin([{ z: -0.66, hw: 0.17, top: 0.39, bot: 0.36, n: 2.4 }, { z: -0.56, hw: 0.2, top: 0.5, bot: 0.4, n: 2.6 }, { z: -0.47, hw: 0.19, top: 0.52, bot: 0.38, n: 2.6 }], 1), 24, true);
    b.add(scr, glass()); // the screen
    { // the TFT dash under the screen, ahead of the top clamp on a bracket off the nose: revs, speed, gear (live: liveDisplays.js)
      const lp = CK.livePanel(), m = CK.faceM(V(0, 0.445, -0.505), V(0, 0.62, 0.78));
      CK.screen(b, b, m, 0.11, 0.055, 'engine', { d: 0.022, border: 0.008, housing: dark, fittings: false, live: { panel: lp, draw: 'bikeTFT', px: [256, 128] } }); // (in the bike's dark anodising: one more draw call, the display)
      b.add(bar(V(0, 0.395, -0.51), V(0, 0.43, -0.505), 0.014, 0.02, true, 6), dark); lp.to(g); }
    for (const sx of [-1, 1]) { // twin headlights in the nose, mirrors on stalks
      const l = new THREE.SphereGeometry(0.06, 16, 10); l.scale(1.3, 0.55, 0.5); l.rotateX(-Math.PI / 2 - 0.35); l.translate(sx * 0.1, 0.25, -0.8); b.add(l, M.light(0xfff4dd));
      b.add(bar(V(sx * 0.27, 0.36, -0.5), V(sx * 0.33, 0.42, -0.47), 0.012, 0.012, true, 6), dark);
      const mr = new THREE.SphereGeometry(0.05, 12, 8); mr.scale(1, 0.55, 0.45); mr.translate(sx * 0.35, 0.43, -0.47); b.add(mr, paint);
    }
    const tl = superLoft([{ z: 0.87, hw: 0.05, top: 0.33, bot: 0.29, n: 3 }, { z: 0.895, hw: 0.04, top: 0.325, bot: 0.295, n: 3 }], 12, true); b.add(tl, M.light(0xff2010));
    b.add(box(0.12, 0.012, 0.16, 0, 0.17, 0.92), blk); b.add(box(0.11, 0.008, 0.07, 0, 0.17, 1.0), M.paint(0xf2f2ee, 'matte')); // number plate hanger
    b.add(bar(V(0, 0.27, 0.86), V(0, 0.17, 0.9), 0.04, 0.02), blk);
  }
  b.to(g);
  // the rider (crew.js rideGeometry): on the saddle, knees gripping the tank above the side panels (their outer faces
  // as a box), feet on the rearsets, reaching over the nose to the clip-ons
  const panels = [{ z: -0.44, hw: 0.226, top: 0.08, bot: -0.08, n: 10 }, { z: -0.32, hw: 0.226, top: 0.095, bot: -0.27, n: 10 }, { z: -0.1, hw: 0.226, top: 0.09, bot: -0.31, n: 10 }, { z: 0.02, hw: 0.226, top: 0.06, bot: -0.3, n: 10 }, { z: 0.12, hw: 0.226, top: -0.05, bot: -0.28, n: 10 }];
  g.userData.seats = [{ p: [0, 0.225, 0.2], s: 1, ctl: 'bars', rider: 'sport', pegs: [[-0.24, -0.205, 0.27], [0.24, -0.205, 0.27]], ground: -0.62, saddle, around: [tank, panels, nose], knees: 'grip', lean: 0.95,
    legs: { hip: 1.15, knee: 1.2 }, hz0: 0.08 }]; // (a racing crouch on rearsets: hips back on the seat, legs folded tight, knees to the tank)
  return g;
}

const topClamp = (F, at) => V(at[0], at[1] - F.len + F.Lf * Math.cos(F.rake), at[2] + F.Lf * Math.sin(F.rake));

export const DIRT_T = topClamp(DIRT_F, DIRT_AT.fork), SPORT_T = topClamp(SPORT_F, SPORT_AT.fork);

MODELS.b_sport = (c, lv) => sportFrame(c, lv);
