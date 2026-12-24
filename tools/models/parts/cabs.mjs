// The monster truck's cab and the helicopter's nose. (index.mjs: how these become models.)
import * as THREE from 'three';
import * as CK from './cabkit.mjs';
import { M } from '../../../src/materials.js';
import { Bag, V, bar, clipGeometry, pipe, ringLoft, shell, tube } from '../../../src/partDetail.js';
import { cabinLining, flightDeckGlass, tubePaint } from '../../../src/partMaterials.js';
import { PM } from '../../../src/planeMaterials.js';
import { hbox, heliCrewBay } from '../../../src/vehicleParts.js';
import { boxObstacle, capHoles, chaikin, insideRows, superLoft, tubeOfSections } from './common.mjs';

export const MODELS = {};

// Lamps: a housing standing proud of the face it is on, a chrome bezel and a glowing lens (domed when round). dir: the
// way the lamp faces along z (-1 forward, +1 back); x, y, z: the centre of its base on the face.
function lampRound(b, x, y, z, r, dir, color) {
  const bucket = new THREE.CylinderGeometry(r * 1.18, r * 1.3, r * 0.8, 20); bucket.rotateX(Math.PI / 2); bucket.translate(x, y, z + dir * r * 0.3); b.add(bucket, M.darkMetal());
  const bezel = new THREE.TorusGeometry(r * 1.1, r * 0.16, 8, 24); bezel.translate(x, y, z + dir * r * 0.7); b.add(bezel, M.chrome());
  const lens = new THREE.SphereGeometry(r * 1.05, 20, 8, 0, Math.PI * 2, 0, Math.PI * 0.32); lens.rotateX(dir * Math.PI / 2); lens.translate(x, y, z + dir * (r * 0.7 - r * 1.05 * Math.cos(Math.PI * 0.32))); b.add(capHoles(lens), M.light(color));
}

export function lampRect(b, x, y, z, w, h, dir, color) {
  const box = new THREE.BoxGeometry(w * 1.2, h * 1.2, 0.05); box.translate(x, y, z + dir * 0.015); b.add(box, M.darkMetal());
  const lens = new THREE.BoxGeometry(w, h, 0.03); lens.translate(x, y, z + dir * 0.045); b.add(lens, M.light(color));
  for (const k of [-1, 1]) { const rim = new THREE.BoxGeometry(w * 1.22, 0.008, 0.012); rim.translate(x, y + k * h * 0.6, z + dir * 0.042); b.add(rim, M.chrome()); }
}

function truckBody(c, lv) {
  const g = new THREE.Group();
  const S = chaikin([
    { z: -2.4, hw: 0.8, top: 0.4, bot: 0.02, n: 5 },
    { z: -2.28, hw: 0.9, top: 0.6, bot: -0.02, n: 6 },
    { z: -0.95, hw: 0.92, top: 0.7, bot: -0.02, n: 6 },
    { z: -0.75, hw: 0.92, top: 0.74, bot: -0.02, n: 6 },
    { z: -0.15, hw: 0.88, top: 1.38, bot: -0.02, n: 6 },
    { z: 0.75, hw: 0.88, top: 1.42, bot: -0.02, n: 6 },
    { z: 0.85, hw: 0.92, top: 0.8, bot: -0.02, n: 6 },
    { z: 2.25, hw: 0.92, top: 0.78, bot: -0.02, n: 6 },
    { z: 2.38, hw: 0.86, top: 0.72, bot: 0.02, n: 5 },
  ], 1);
  if (lv) truckCab(g, TRUCK, c); else g.add(new THREE.Mesh(superLoft(S, 48), PM.skin(c)));
  const b = new Bag(), tp = tubePaint(0x1a1b1e), dark = M.darkMetal();
  // ladder frame, axles, push bar, roof light mounts
  if (!lv) for (const sx of [-0.55, 0.55]) { const r = new THREE.BoxGeometry(0.12, 0.18, 4.6); r.translate(sx, -0.12, 0); b.add(r, dark); }
  // (detail: a tube chassis instead (truckCab); the axles come from the wheels actually fitted, see kern/build/rig.h)
  if (!lv) for (const z of [-1.75, 1.75]) { const ax = new THREE.CylinderGeometry(0.09, 0.09, 2.3, 10); ax.rotateZ(Math.PI / 2); ax.translate(0, -0.55, z); b.add(ax, dark); const diff = new THREE.SphereGeometry(0.2, 12, 10); diff.translate(0, -0.55, z); b.add(diff, dark);
    for (const sx of [-0.55, 0.55]) b.add(bar(V(sx, -0.2, z), V(sx * 1.2, -0.55, z), 0.06, 0.06, true, 6), M.paint(0xf2b705, 'gloss')); }
  const tb = lv ? pipe : tube;
  b.add(tb([V(-0.8, 0.05, -2.38), V(-0.6, 0.0, -2.62), V(0.6, 0.0, -2.62), V(0.8, 0.05, -2.38)], 0.06, 8, 30), tp);
  b.add(tb([V(-0.6, 0.0, -2.62), V(-0.5, 0.45, -2.6), V(0.5, 0.45, -2.6), V(0.6, 0.0, -2.62)], 0.045, 8, 30), tp);
  if (lv) b.add(pipe([V(-0.8, 0.05, 2.42), V(-0.6, 0.0, 2.62), V(0.6, 0.0, 2.62), V(0.8, 0.05, 2.42)], 0.06, 8, 30), tp); // rear bumper
  b.to(g);
  if (lv) { const tl = new Bag(); for (const sx of [-1, 1]) lampRect(tl, sx * 0.72, 0.5, 2.37, 0.12, 0.22, 1, 0xff2010); tl.to(g, true); }
  return g;
}

// Detail sections of the pickup: crisper than the plain part's (which physics reads), a flat hood with a cowl crease, a
// raked windscreen, a flat roof, an upright back window, and a bed at hood height.
const TRUCK = [
  { z: -2.42, hw: 0.84, top: 0.66, bot: 0.06, n: 8 }, { z: -2.36, hw: 0.9, top: 0.72, bot: 0.0, n: 8 }, { z: -1.2, hw: 0.92, top: 0.75, bot: 0.0, n: 8 },
  { z: -0.82, hw: 0.92, top: 0.77, bot: 0.0, n: 8 }, { z: -0.78, hw: 0.92, top: 0.79, bot: 0.0, n: 8 }, { z: -0.22, hw: 0.87, top: 1.4, bot: 0.0, n: 7 },
  { z: -0.12, hw: 0.87, top: 1.44, bot: 0.0, n: 7 }, { z: 0.66, hw: 0.87, top: 1.44, bot: 0.0, n: 7 }, { z: 0.74, hw: 0.88, top: 1.4, bot: 0.0, n: 7 },
  { z: 0.8, hw: 0.92, top: 0.82, bot: 0.0, n: 8 }, { z: 2.3, hw: 0.92, top: 0.82, bot: 0.0, n: 8 }, { z: 2.38, hw: 0.88, top: 0.76, bot: 0.04, n: 8 },
];

// Detail build of the pickup body: car paint, real glass in the cab (windscreen, door windows, rear window) with a dark
// cab behind it, seats, a dash and a driver (crew.js); door and hood shut lines, door handles, mirrors and headlights.
// the open bed: walls inside the cut, a floor with ribs, rail caps along the top, the tailgate's inside
function truckBed(g, S) {
  const b = new Bag(), nb = new Bag(), liner = M.paint(0x1d1e21, 'matte'), z0 = 0.86, z1 = 2.3, yF = 0.36, xw = 0.8;
  const yTop = topY(secAt(S, 1.5), xw) - 0.003, L = z1 - z0;
  for (const sx of [-1, 1]) { const w = new THREE.BoxGeometry(0.05, yTop - yF, L); w.translate(sx * (xw - 0.025), (yTop + yF) / 2, (z0 + z1) / 2); b.add(w, liner); }
  for (const z of [z0 + 0.025, z1 - 0.025]) { const w = new THREE.BoxGeometry(2 * xw, yTop - yF, 0.05); w.translate(0, (yTop + yF) / 2, z); b.add(w, liner); }
  const floor = new THREE.BoxGeometry(2 * xw, 0.04, L); floor.translate(0, yF, (z0 + z1) / 2); b.add(floor, liner);
  for (let k = -3; k <= 3; k++) { const r = new THREE.BoxGeometry(0.05, 0.025, L - 0.1); r.translate(k * 0.22, yF + 0.03, (z0 + z1) / 2); nb.add(r, liner); }
  b.to(g); nb.to(g, true);
}

// The monster truck's tube frame: a roll cage inside the cab (A-pillar bars along the windscreen, roof rails, main hoop
// behind the seats with a diagonal and a harness bar, door bars), braces back through the bed, down tubes to the chassis.
function truckCage(g) {
  const b = new Bag(), p = tubePaint(0xd3d6db), r = 0.035, P = (pts) => b.add(pipe(pts.map((q) => V(...q)), r, 8, pts.length * 8), p), B = (a, c, k = 1) => b.add(bar(V(...a), V(...c), r * 2 * k, r * 2 * k, true, 8), p);
  const H = TRUCK_HOOP; // (the main hoop stands 7 cm in front of the back wall: the seats' shells and harness clear it)
  for (const sx of [-1, 1]) {
    P(truckAPillar(sx).map((q) => q.toArray())); // A-pillar bar
    B([sx * 0.64, 1.34, 0.1], [sx * 0.64, 1.34, H - 0.04]); // roof rail
    B([sx * 0.72, 0.5, -0.7], [sx * 0.74, 0.6, 0.6], 0.9); B([sx * 0.72, 0.75, -0.7], [sx * 0.74, 0.35, 0.6], 0.9); // door bars (X)
    B([sx * 0.62, 1.32, H], [sx * 0.56, yBed, 1.7]); // rear brace through the bed
    B([sx * 0.56, yBed, 1.7], [sx * 0.56, -0.15, 1.75]); // down to the chassis
  }
  P([[-0.72, 0.02, H], [-0.72, 1.0, H], [-0.62, 1.34, H], [0.62, 1.34, H], [0.72, 1.0, H], [0.72, 0.02, H]]); // main hoop (on the floor)
  B([-0.72, 0.1, H], [0.62, 1.34, H]); B([-0.72, 0.85, H], [0.72, 0.85, H]); // diagonal, harness bar
  B([-0.64, 1.34, -0.16], [0.64, 1.34, -0.16]); B([-0.64, 1.34, -0.16], [0.64, 1.34, H - 0.04], 0.9); // roof front bar, roof diagonal
  b.to(g);
}

const TRUCK_HOOP = 0.69;

const truckAPillar = (sx) => [V(sx * 0.7, 0.02, -0.74), V(sx * 0.7, 0.8, -0.71), V(sx * 0.64, 1.32, -0.18), V(sx * 0.64, 1.34, 0.12)];

const yBed = 0.4;

// the tube chassis under the body: two rails, cross members, front horns up to the bumper
function truckChassis(g) {
  const b = new Bag(), p = tubePaint(0x26272b), r = 0.05;
  for (const sx of [-1, 1]) b.add(pipe([V(sx * 0.5, -0.05, -2.55), V(sx * 0.55, -0.2, -2.0), V(sx * 0.58, -0.2, 0), V(sx * 0.55, -0.2, 2.0), V(sx * 0.5, -0.05, 2.55)], r, 8, 40), p);
  for (const z of [-2.0, -0.8, 0.64, 1.75]) b.add(bar(V(-0.58, -0.2, z), V(0.58, -0.2, z), r * 1.6, r * 1.6, true, 8), p);
  // body mounts: rubber pucks from the rails up to the floor, with a bolt and washer underneath
  const rub = M.rubber();
  for (const sx of [-1, 1]) for (const z of [-1.6, -0.4, 1.0, 2.05]) {
    const pk = new THREE.CylinderGeometry(0.055, 0.055, 0.17, 12); pk.translate(sx * 0.57, -0.075, z); b.add(pk, rub);
    const w = new THREE.CylinderGeometry(0.04, 0.04, 0.03, 8); w.translate(sx * 0.57, -0.255, z); b.add(w, M.steel());
  }
  b.to(g);
}

const lerpSec = (a, b, t) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + (b[k] - a[k]) * t]));

function densify(S, n) { const o = []; for (let i = 0; i < S.length - 1; i++) for (let k = 0; k < n; k++) o.push(lerpSec(S[i], S[i + 1], k / n)); o.push(S.at(-1)); return o; }

export function secAt(S, z) { for (let i = 1; i < S.length; i++) if (S[i].z >= z) return lerpSec(S[i - 1], S[i], (z - S[i - 1].z) / (S[i].z - S[i - 1].z || 1)); return S.at(-1); }

const sideX = (s, y) => { const mid = (s.top + s.bot) / 2, hh = (s.top - s.bot) / 2, c = Math.max(-1, Math.min(1, (y - mid) / hh)), n = s.n || 3, t = Math.sign(c) * Math.abs(c) ** (n / 2); return s.hw * Math.sqrt(Math.max(0, 1 - t * t)) ** (2 / n); };

export const topY = (s, x) => { const mid = (s.top + s.bot) / 2, hh = (s.top - s.bot) / 2, c = Math.max(-1, Math.min(1, x / s.hw)), n = s.n || 3, t = Math.abs(c) ** (n / 2); return mid + hh * Math.sqrt(Math.max(0, 1 - t * t)) ** (2 / n); };

function truckCab(g, S0, c) {
  const S = densify(S0, 3), geo = superLoft(S, 56, true), P = geo.attributes.position;
  // window openings as slab boxes (negative inside): the skin is clipped exactly along them, the glass is the rest
  const win = (x, y, z) => {
    const ax = Math.abs(x), band = Math.max(0.88 - y, y - 1.34);
    return Math.min(Math.max(band, -0.74 - z, z + 0.18, ax - 0.68), Math.max(band, -0.06 - z, z - 0.6, 0.55 - ax), Math.max(0.94 - y, y - 1.3, 0.7 - z, ax - 0.58));
  };
  const bed = (x, y, z) => Math.max(0.86 - z, z - 2.3, Math.abs(x) - 0.8, 0.36 - y); // the open bed (< 0 inside)
  const d = new Float32Array(P.count), nd = new Float32Array(P.count), v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const w = win(v.x, v.y, v.z); d[i] = Math.min(w, bed(v.x, v.y, v.z)); nd[i] = -w; }
  { const sk = new THREE.Mesh(clipGeometry(geo, d) || geo, PM.carPaint(c)); sk.userData.openOk = 'window openings (glazed) and the bed (walled)'; g.add(sk); }
  truckBed(g, S); truckCage(g); truckChassis(g);
  const glass = clipGeometry(geo, nd); if (glass) g.add(new THREE.Mesh(glass, flightDeckGlass())); // tinted: the bubble-canopy glass went milky white in daylight
  // the cab's inside: the skin's inside faces (painted interior, clipped like the skin so the windows see out) and
  // the race cab built into it (truckInterior)
  const ic = clipGeometry(geo, d) || geo, inner = new THREE.Mesh(ic, cabinLining(0x3c3f45, 0.3, 0.7)); inner.castShadow = false; g.add(inner);
  // (the inside of the cab, and the skin's inside, get their surfaces: grain, scuffs, occlusion into its corners)
  CK.cabFinish([inner, ...CK.collect(g, () => truckInterior(g, S, S0))], [[-0.86, 0, -0.77], [0.86, 1.43, 0.74]]);
  const b = new Bag(), nb = new Bag(), black = M.black(), chrome = M.chrome(), seam = M.paint(0x0b0c0e, 'matte');
  // shut lines (thin dark grooves just proud of the paint), door handles, mirrors
  const line = (pts) => nb.add(tube(pts, 0.007, 4, pts.length * 4), seam);
  for (const sx of [-1, 1]) {
    const at = (y, z) => V(sx * (sideX(secAt(S, z), y) + 0.004), y, z), col = (z) => { const o = []; for (let k = 0; k <= 8; k++) o.push(at(0.1 + 0.76 * (k / 8), z)); return o; };
    line(col(-0.12)); line(col(0.7)); { const o = []; for (let k = 0; k <= 10; k++) o.push(at(0.1, -0.12 + 0.82 * (k / 10))); line(o); }
    const h = new THREE.BoxGeometry(0.03, 0.04, 0.16); h.translate(sx * (sideX(secAt(S, 0.52), 0.72) + 0.015), 0.72, 0.52); nb.add(h, chrome);
    const arm = bar(V(sx * 0.86, 0.9, -0.12), V(sx * 1.02, 0.95, -0.14), 0.03, 0.03); b.add(arm, black);
    const mir = new THREE.BoxGeometry(0.05, 0.16, 0.11); mir.translate(sx * 1.05, 0.98, -0.14); b.add(mir, black);
    // hood seams
    const hood = []; for (let k = 0; k <= 10; k++) { const z = -2.25 + 1.42 * (k / 10), sec = secAt(S, z); hood.push(V(sx * 0.7, topY(sec, 0.7) + 0.004, z)); } line(hood);
    // headlights on the grille face, tail lights are on the plain part
    lampRound(b, sx * 0.6, 0.3, -2.4, 0.085, -1, 0xfff4d8); // headlights stand proud of the grille (the grin livery covers its face)
  }
  { const o = []; for (let k = 0; k <= 12; k++) { const x = -0.7 + 1.4 * (k / 12); o.push(V(x, topY(secAt(S, -0.83), x) + 0.004, -0.83)); } line(o); } // cowl line at the back of the hood
  b.to(g); nb.to(g, true);
}

// The monster truck's race cab (after off-road race trucks' and rally cars' cockpits): an aluminium tread-plate floor
// and firewall, a powder-coated dash between the cage's A-pillar bars with a gauge hood (a big tach and four small
// gauges on a brushed plate, a digital dash pod on top, a toggle switch panel with a guarded starter, a GPS screen),
// the column going in through a collar, carbon containment seats on aluminium brackets with harness belts over the
// harness bar, foam pads on the cage where heads go, aluminium door cards, a window net on the driver's side, a
// shifter beside the driver and a fire bottle between the seats. The driver's declaration (seat surfaces, wheel,
// pedals) and obstacles match it.
const TRUCK_SEAT = { dims: [0.46, 0.62, 0.42, 0.22], y: 0.23, z: 0.42 }, TRUCK_COL = [0, 0.53, -0.53]; // (the wheel's centre from the seat point)

function truckInterior(g, S, S0) {
  const b = new Bag(), nb = new Bag(), alu = CK.sheetAlu(), dk = CK.satinBlack(), chrome = M.chrome();
  // floor: tread plate on the skin's flat bottom (between the sills), the firewall closing off the engine bay
  { const f = new THREE.BoxGeometry(1.24, 0.004, 1.44); f.translate(0, 0.003, -0.03); b.add(f, CK.treadPlate()); }
  { const sec = secAt(S, -0.76), sh = new THREE.Shape(), ys = []; for (let y = 0.02; y <= 0.791; y += 0.0385) ys.push(y);
    ys.forEach((y, i) => { const x = sideX(sec, y) - 0.012; if (i) sh.lineTo(x, y); else sh.moveTo(x, y); }); for (const y of [...ys].reverse()) sh.lineTo(-(sideX(sec, y) - 0.012), y);
    const fw = new THREE.ExtrudeGeometry(sh, { depth: 0.008, bevelEnabled: false }); fw.translate(0, 0, -0.768); b.add(fw, CK.sheetAlu(0x6d7279));
    // on the firewall: a riveted seam, the wiring loom in its clamps, a relay / fuse box, the brake master cylinders
    CK.seam(nb, [V(-0.7, 0.26, -0.7585), V(0.7, 0.26, -0.7585)], 0.004);
    for (let k = 0; k <= 12; k++) { const rv = new THREE.SphereGeometry(0.005, 6, 3); rv.translate(-0.66 + k * 0.11, 0.24, -0.759); nb.add(rv, M.chrome()); }
    b.add(pipe([V(-0.62, 0.44, -0.742), V(-0.2, 0.425, -0.742), V(0.2, 0.43, -0.742), V(0.62, 0.45, -0.742)], 0.013, 8, 30), M.rubber());
    for (const x of [-0.5, -0.1, 0.3]) CK.box(nb, null, [x, 0.432, -0.748], [0.02, 0.04, 0.018], M.darkMetal());
    { const m = CK.faceM(V(0.32, 0.3, -0.76), V(0, 0, 1)); CK.box(b, m, [0, 0, 0.022], [0.2, 0.1, 0.044], CK.satinBlack()); CK.screws(nb, m, 0.18, 0.08, 0.045); CK.placard(nb, CK.local(m, 0, 0, 0.044), 0.08, 0.04, 0); }
    for (const x of [-0.46, -0.36]) { const c = new THREE.CylinderGeometry(0.025, 0.025, 0.09, 12); c.rotateX(Math.PI / 2); c.translate(x, 0.3, -0.715); b.add(c, CK.sheetAlu(0x2a5db0)); const cap = new THREE.CylinderGeometry(0.02, 0.02, 0.02, 10); cap.translate(x, 0.335, -0.7); nb.add(cap, CK.blackM()); } }
  // dash: a profile (z, y) swept across between the A-pillar bars, its face raked back towards the driver under a hood lip
  const DASH = { x: 0.655, face: [[-0.45, 0.52], [-0.5, 0.79]] };
  { const sh = new THREE.Shape(); [[-0.75, 0.5], [-0.47, 0.5], [-0.45, 0.52], [-0.5, 0.79], [-0.44, 0.805], [-0.44, 0.83], [-0.56, 0.845], [-0.75, 0.8]].forEach(([z, y], i) => (i ? sh.lineTo(z, y) : sh.moveTo(z, y)));
    const dg = new THREE.ExtrudeGeometry(sh, { depth: 2 * DASH.x - 0.01, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 }); dg.rotateY(-Math.PI / 2); dg.translate(DASH.x - 0.005, 0, 0); b.add(dg, dk); }
  const [[z0, y0], [z1, y1]] = DASH.face, L = Math.hypot(z1 - z0, y1 - y0), U = V(0, (y1 - y0) / L, (z1 - z0) / L), N = V(0, -U.z, U.y); // up the face, out of it
  const fm = (x, s, off = 0) => CK.faceM(V(x, y0, z0).addScaledVector(U, s).addScaledVector(N, off), N, U);
  // the driver's instrument plate: brushed aluminium, a big tach left of the column, four small gauges right of it
  CK.box(b, fm(-0.395, 0.137, 0.003), [0, 0, 0], [0.53, 0.235, 0.005], alu); CK.screws(nb, fm(-0.395, 0.137, 0.003), 0.5, 0.205, 0.003);
  // (live: the tach and the oil pressure follow the engine, the dash pod shows the gear and the speed: liveDisplays.js)
  const lp = CK.livePanel();
  CK.gauge(nb, fm(-0.585, 0.15, 0.006), 0.058, 'tach', null, { live: lp, src: ['rpm', 9000] });
  for (const [x, s2, val] of [[-0.25, 0.19, 'oilP'], [-0.175, 0.19, 0.55], [-0.25, 0.095, 0.3], [-0.175, 0.095, 0.62]]) CK.gauge(nb, fm(x, s2, 0.006), 0.031, 'gauge', null, typeof val === 'string' ? { live: lp, src: val } : { val });
  { // the column's collar, where the column (from the wheel's centre, forward and down at its tilt) meets the face
    const W0 = V(-0.4 + TRUCK_COL[0], 0.27 + TRUCK_COL[1], 0.3 + TRUCK_COL[2]), dir = V(0, -Math.sin(0.28), -Math.cos(0.28)), F0 = V(0, y0, z0), t = F0.clone().sub(W0).dot(N) / dir.dot(N), hit = W0.clone().addScaledVector(dir, t);
    const ring = new THREE.TorusGeometry(0.075, 0.009, 6, 24); ring.applyMatrix4(fm(-0.4, hit.clone().sub(F0).dot(U), 0.007)); nb.add(ring, CK.blackM()); }
  // switch panel in the middle: toggles where the atlas draws them, a starter button, warning lights
  { const m = fm(0.03, 0.13, 0.003), W = 0.3, H = 0.15; CK.box(b, m, [0, 0, 0], [W + 0.012, H + 0.012, 0.006], CK.sheetAlu(0x3a3d42)); CK.face(nb, m, W, H, 'switches', 0.0035); CK.screws(nb, m, W - 0.004, H - 0.004, 0.0045);
    CK.placard(nb, CK.local(fm(0.255, 0.05, 0.003), 0, 0, 0), 0.07, 0.035, 3); CK.placard(nb, CK.local(fm(0.53, 0.235, 0.003), 0, 0, 0), 0.07, 0.035, 0);
    for (let i = 0; i < 8; i++) CK.toggle(nb, m, (40 + i * 62) / 512 * W - W / 2, (0.5 - 69 / 256) * H, chrome);
    const st = new THREE.CylinderGeometry(0.012, 0.012, 0.008, 14); st.rotateX(Math.PI / 2); st.applyMatrix4(CK.local(m, (1 - 72 / 512) * W - W / 2, (0.5 - 176 / 256) * H, 0.007)); nb.add(st, M.paint(0xc8102e)); }
  // GPS on the passenger's side, in a bezel; the fire system's pull handle under the switch panel
  CK.screen(b, nb, fm(0.4, 0.135, 0.003), 0.19, 0.13, 'chart', { live: { panel: lp, draw: 'chartRoad', px: [256, 176], hz: 6, key: 'chartKey' } }); // (the GPS: a live map)
  { const m = fm(0.03, 0.03, 0.003); nb.add(bar(V(0, 0, 0), V(0, 0, 0.04), 0.012, 0.012, true, 8).applyMatrix4(m), chrome); nb.add(bar(V(-0.03, 0, 0.045), V(0.03, 0, 0.045), 0.016, 0.016, true, 8).applyMatrix4(m), M.paint(0xc8102e)); }
  // digital dash pod on the hood, behind the wheel's top, tilted to the driver
  const POD = { c: [-0.4, 0.9, -0.52], s: [0.26, 0.11, 0.07], rx: -0.25 };
  { const m = new THREE.Matrix4().makeRotationX(POD.rx).setPosition(...POD.c); CK.box(b, m, [0, 0, 0], POD.s, CK.carbon()); lp.screen(m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, POD.s[2] / 2)), 0.22, 0.085, { px: [256, 100], z: 0.0015, hz: 12, glow: 0.8, draw: 'raceDash' }); CK.gaugeGlass(nb, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, POD.s[2] / 2 - 0.005)).scale(V(2.4, 0.95, 1)), 0.046); }
  lp.to(g);
  // seats: composite bucket seats (as a BRIDE / Sparco: hip width 53 cm, wider shoulders, head wings) on side-mount
  // plates and floor rails; harness over the harness bar. prof: the shell's [half-width, side-wall rise] up the back,
  // each change eased (an abrupt step between two loft rings twisted the old shell into slivers)
  const ease = (a, b2, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b2 - a))); return u * u * (3 - 2 * u); };
  const prof = (s) => [0.265 + 0.03 * ease(0.3, 0.48, s) - 0.08 * ease(0.8, 0.9, s), 0.075 + 0.045 * ease(0.12, 0.22, s) - 0.07 * ease(0.32, 0.48, s) + 0.11 * ease(0.8, 0.92, s)];
  const belt = CK.webbing(0xe9e9e4), seatObs = [];
  for (const sx of [-1, 1]) {
    const x = sx * 0.4, r = CK.raceSeat(b, [x, TRUCK_SEAT.y, TRUCK_SEAT.z], TRUCK_SEAT.dims, { prof, top: 1.05, headPad: 0.96, slots: 0.74, insert: CK.suede(0x3a3d44) });
    if (sx < 0) seatObs.push(...r.obs);
    for (const s2 of [-1, 1]) { // side-mount plates bolted to the shell's hips, down to floor rails
      const px = x + s2 * (r.panHW + 0.004), z = TRUCK_SEAT.z, sh = new THREE.Shape([[-(z + 0.07), 0.026], [-(z - 0.33), 0.026], [-(z - 0.24), r.panTop + 0.01], [-(z + 0.01), r.panTop + 0.01]].map(([u, v]) => new THREE.Vector2(u, v)));
      const pl = new THREE.ExtrudeGeometry(sh, { depth: 0.006, bevelEnabled: false }); pl.rotateY(Math.PI / 2); pl.translate(px + (s2 > 0 ? 0 : -0.006), 0, 0); b.add(pl, alu);
      for (const bz of [z - 0.2, z - 0.04]) { const bt = new THREE.CylinderGeometry(0.009, 0.009, 0.008, 6); bt.rotateZ(Math.PI / 2); bt.translate(px + s2 * 0.008, r.panTop - 0.025, bz); nb.add(bt, chrome); }
      CK.box(b, null, [px + s2 * 0.003, 0.015, z - 0.12], [0.03, 0.022, 0.5], alu); }
    for (const dx of [-0.075, 0.075]) { const sl = r.P(dx, 0.74, 0.02); CK.strap(b, [sl, V(x + dx, 0.925, 0.655), V(x + dx, 0.892, TRUCK_HOOP), V(x + dx, 0.858, TRUCK_HOOP + 0.042), V(x + dx, 0.79, TRUCK_HOOP + 0.046)], 0.05, 0.004, belt, V(0, 0.7, 0.7)); }
  }
  // foam pads on the cage where heads go: the A-pillar bars' upper runs and the roof rails
  for (const sx of [-1, 1]) {
    const cv = new THREE.CatmullRomCurve3(truckAPillar(sx)), pts = []; for (let k = 0; k <= 10; k++) pts.push(cv.getPointAt(0.5 + 0.38 * (k / 10)));
    b.add(pipe(pts, 0.057, 10, 40), CK.foam()); b.add(pipe([V(sx * 0.64, 1.34, 0.16), V(sx * 0.64, 1.34, TRUCK_HOOP - 0.12)], 0.057, 10, 4), CK.foam());
  }
  // door cards: aluminium panels inside the doors, a rivet row round the edge, a pull strap
  for (const sx of [-1, 1]) {
    CK.box(b, null, [sx * 0.795, 0.49, 0.29], [0.006, 0.7, 0.74], alu);
    for (let k = 0; k <= 14; k++) for (const [y, z] of [[0.155, -0.065 + k * 0.05], [0.825, -0.065 + k * 0.05]]) { const rv = new THREE.SphereGeometry(0.005, 6, 3); rv.translate(sx * 0.7915, y, z); nb.add(rv, chrome); }
    CK.strap(b, [V(sx * 0.789, 0.6, 0.12), V(sx * 0.765, 0.585, 0.2), V(sx * 0.765, 0.585, 0.3), V(sx * 0.789, 0.6, 0.38)], 0.035, 0.005, CK.webbing(0x15161a), V(sx, 0, 0));
  }
  // window net on the driver's side: a rod frame and a webbing grid, inside the door window
  { const X = -0.775, ya = 0.92, yb = 1.3, za = -0.02, zb = 0.56, web = CK.webbing(0x15161a);
    b.add(pipe([V(X, ya, za), V(X, yb, za), V(X, yb, zb), V(X, ya, zb), V(X, ya, za)], 0.007, 6, 40), M.darkMetal());
    for (let k = 1; k < 7; k++) { const z = za + (zb - za) * (k / 7); CK.box(b, null, [X, (ya + yb) / 2, z], [0.004, yb - ya, 0.022], web); }
    for (let k = 1; k < 5; k++) { const y = ya + (yb - ya) * (k / 5); CK.box(b, null, [X + 0.004, y, (za + zb) / 2], [0.004, 0.022, zb - za], web); } }
  // shifter beside the driver's right knee, on a gate box on the floor; fire bottle between the seats
  const SHIFT = { a: [-0.07, 0.095, -0.04], b: [-0.07, 0.5, -0.12] };
  CK.box(b, null, [-0.07, 0.05, -0.05], [0.09, 0.09, 0.2], dk); CK.box(b, null, [-0.07, 0.097, -0.05], [0.07, 0.006, 0.16], alu);
  b.add(bar(V(...SHIFT.a), V(...SHIFT.b), 0.022, 0.016, true, 10), chrome);
  { const k = new THREE.SphereGeometry(0.028, 14, 10); k.translate(SHIFT.b[0], SHIFT.b[1] + 0.012, SHIFT.b[2]); nb.add(k, CK.blackM()); }
  { const bt = new THREE.CapsuleGeometry(0.05, 0.24, 4, 14); bt.rotateX(Math.PI / 2); bt.translate(0, 0.07, 0.5); b.add(bt, M.paint(0xc8102e));
    const vv = new THREE.CylinderGeometry(0.018, 0.018, 0.05, 10); vv.rotateX(Math.PI / 2); vv.translate(0, 0.07, 0.315); nb.add(vv, chrome);
    nb.add(bar(V(0, 0.08, 0.31), V(0, 0.12, 0.27), 0.012, 0.008, false), M.black());
    for (const z of [0.42, 0.58]) { const rg = new THREE.TorusGeometry(0.053, 0.006, 4, 20); rg.translate(0, 0.07, z); nb.add(rg, M.darkMetal()); }
    CK.box(b, null, [0, 0.008, 0.5], [0.08, 0.008, 0.26], alu); CK.placard(nb, CK.faceM(V(0, 0.1205, 0.5), V(0, 1, 0), V(-1, 0, 0)), 0.07, 0.035, 1); } // (the sticker along the bottle: across it, its corners stood off the curve)
  // pedal hinges: the pedals (crew.js, at controls.pedZ / pedY) pivot on rods on the floor plate
  for (const px of [-0.28, -0.54]) { const pz = px > -0.4 ? -0.46 : -0.44; nb.add(bar(V(px - 0.06, 0.015, pz), V(px + 0.06, 0.015, pz), 0.012, 0.012, true, 6), alu); for (const dx of [-0.06, 0.06]) CK.box(nb, null, [px + dx, 0.012, pz], [0.008, 0.018, 0.035], alu); }
  b.to(g); nb.to(g, true);
  // driver on the left: on the seat's surfaces, feet on the pedals (on the floor plate), hands on a quick-release wheel
  const st = { p: [-0.4, 0.27, 0.3], s: 1, fit: { at: [-0.4, TRUCK_SEAT.y, TRUCK_SEAT.z], dims: TRUCK_SEAT.dims, floor: 0.005, feet: 'pedals' }, controls: { col: TRUCK_COL, tilt: 0.28, pedZ: -0.76, pedY: -0.255, qr: 1 } };
  // what the driver must keep clear of: inside the cab's skin (the lofted sections, superellipses of power n), the dash
  // and its pod, the seat's head wings, the shifter and the window net
  st.obstacles = [{ name: 'cab', inside: S0.filter((s) => s.z > -1.3 && s.z < 1.3).map((s) => [s.z, s.hw, (s.top - s.bot) / 2, (s.top + s.bot) / 2, s.n]) },
    { name: 'dash', box: [0, 0.675, -0.6], size: [2 * DASH.x, 0.35, 0.32] }, { name: 'dash pod', box: POD.c, size: POD.s, rot: [POD.rx, 0, 0] },
    ...seatObs, { name: 'shifter', capsule: [SHIFT.a, [SHIFT.b[0], SHIFT.b[1] + 0.02, SHIFT.b[2]]], r: 0.03 }, { name: 'window net', plane: [1, 0, 0], at: [-0.755, 0, 0], parts: ['head', 'arms', 'hands'] }];
  g.userData.seats = [st];
}

// Bubble nose: glass dome forward of the cabin bulkhead, painted chin, two seats, pilots, instrument console. Detail:
// laid out after light helicopters' cockpits (Robinson R44, Bell 206, EC135): the instrument panel in a hooded pod on a
// pedestal between the crew's legs (attitude, altimeter, airspeed, dual tach, VSI and heading; a caution panel above
// them, the switch row below), the avionics stack down the pedestal's face, a magnetic compass on the hood, chin
// windows in front of the pedals (the chin cut open over the glass, framed), door frames on the bubble each side
// with their handles, slot plates in the floor where the pedals come up, a grey carpeted floor.
function heliNose(c, lv) {
  const g = new THREE.Group(), R = 0.86;
  g.userData.tube = tubeOfSections(-R * 1.45, 0, (z) => { const r = R * Math.sqrt(Math.max(0, 1 - (z / (R * 1.45)) ** 2)); return [0, r * 0.95, r * 1.08]; }); // the bubble's section up to the cabin bulkhead (the seam's seam)
  const glass = new THREE.SphereGeometry(R, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.62); // dome around +Y, opening downwards
  glass.rotateX(-Math.PI / 2); glass.scale(0.95, 1.08, 1.45); // now opens towards +Z (the cabin)
  g.add(new THREE.Mesh(glass, PM.canopy(0x1d2a33)));
  const S = [0.95, 1.08, 1.45], RC = R * 1.015, CHIN = [0.3, -0.45, 0.17, 0.1]; // (the chin windows: centre x, y, half-width, half-height, as seen from the front)
  const chin = new THREE.SphereGeometry(RC, lv ? 56 : 32, lv ? 20 : 10, Math.PI, Math.PI, Math.PI * 0.6, Math.PI * 0.4); // lower front quarter
  chin.scale(...S);
  if (lv) { // detail: the chin windows cut out (the glass is under the chin), a wall thickness (seen from inside the bubble)
    const P = chin.attributes.position, d = new Float32Array(P.count);
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i); d[i] = Math.hypot((Math.abs(x) - CHIN[0]) / CHIN[2], (y - CHIN[1]) / CHIN[3]) - 1; }
    g.add(new THREE.Mesh(shell(clipGeometry(chin, d) || chin, 0.02), PM.skin(c)));
  } else g.add(new THREE.Mesh(chin, PM.skin(c)));
  const frame = new THREE.TorusGeometry(R * 0.97, 0.035, 8, 40); frame.scale(0.95, 1.08, 1); const fm = new THREE.Mesh(frame, PM.skin(c)); fm.userData.trim = 'the bubble\'s frame: a ring standing proud round the glass edge'; fm.userData.keepShape = true; g.add(fm);
  const b = new Bag();
  if (lv) { // detail: the crew sit forward in the bubble (the cabin's front bulkhead is at z = 0), the panel ahead of them
    const nb = new Bag(), dk = M.paint(0x2b2d31, 'matte'), paint = PM.skin(c);
    // on the bubble's outside at (x, y) on the front half: the point a little off the skin (k: radius scale)
    const onB = (x, y, k = 1.03, front = true) => { const r2 = 1 - (x / (RC * S[0])) ** 2 - (y / (RC * S[1])) ** 2; return V(x * k, y * k, (front ? -1 : 1) * RC * S[2] * Math.sqrt(Math.max(0, r2)) * k); };
    // chin window frames: a ring round each cut on the chin's outside
    for (const sx of [-1, 1]) { const pts = []; for (let k = 0; k <= 32; k++) { const a = (k / 32) * Math.PI * 2; pts.push(onB(sx * (CHIN[0] + Math.cos(a) * (CHIN[2] + 0.012)), CHIN[1] + Math.sin(a) * (CHIN[3] + 0.012), 1.012)); } b.add(pipe(pts, 0.014, 6, 64), paint); }
    // door frames: the door's front edge down the bubble's side (a section at z = ZD), its top edge and sill back to
    // the cabin, a handle; all outside the glass
    const ZD = -0.36, kD = Math.sqrt(1 - (ZD / (R * S[2])) ** 2);
    for (const sx of [-1, 1]) {
      const fr = []; for (let k = 0; k <= 14; k++) { const ph = 1.25 - (k / 14) * 1.57, y = R * S[1] * kD * Math.sin(ph); if (y < -0.27) break; fr.push(V(sx * R * S[0] * kD * Math.cos(ph), y, ZD).multiplyScalar(1.03)); }
      b.add(pipe(fr, 0.02, 6, 40), paint);
      const top = fr[0], low = fr.at(-1), along = (p0) => { const out = []; for (let k = 0; k <= 8; k++) { const z = p0.z / 1.03 * (1 - k / 8) - 0.02 * (k / 8); const kk = Math.sqrt(Math.max(0, 1 - (z / (R * S[2])) ** 2)), fx = p0.x / 1.03 / (R * S[0] * kD), fy = p0.y / 1.03 / (R * S[1] * kD); out.push(V(fx * R * S[0] * kk, fy * R * S[1] * kk, z).multiplyScalar(1.03)); } return out; };
      b.add(pipe(along(top), 0.018, 6, 24), paint); b.add(pipe(along(low), 0.018, 6, 24), paint);
      { const hx = (z) => { const kk = Math.sqrt(1 - (z / (R * S[2])) ** 2); return sx * (Math.sqrt(Math.max(0, 1 - (0.02 / (R * S[1] * kk)) ** 2)) * R * S[0] * kk + 0.005); }; nb.add(bar(V(hx(-0.17), 0.02, -0.17), V(hx(-0.07), 0.02, -0.07), 0.016, 0.016, true, 6), M.chrome()); } // handle, on the glass
    }
    // a deck inside the chin (the crew's feet and the controls stand on it), its edges on the bubble's inside; carpet
    const FL = -0.55, SZ = 0.12, ax = R * 0.95 - 0.025, ay = R * 1.08 - 0.025, az = R * 1.45 - 0.025, halfW = (y, z) => ax * Math.sqrt(Math.max(0, 1 - (y / ay) ** 2 - (z / az) ** 2));
    { const top = FL, bot = top - 0.03, zf = -az * Math.sqrt(1 - (bot / ay) ** 2) + 0.02, z1 = SZ + 0.05, n = 14, rows = [];
      for (let k = 0; k <= n; k++) { const z = zf + (z1 - zf) * (k / n), wt = halfW(top, z), wb = halfW(bot, z); rows.push([V(-wt, top, z), V(wt, top, z), V(wb, bot, z), V(-wb, bot, z)]); }
      b.add(ringLoft(rows, true, true), CK.suede(0x55595f)); }
    for (const px of [0.196, 0.404]) b.add(hbox(0.075, 0.003, 0.2, px, FL + 0.0015, -0.46), CK.blackM()); // the pedals' floor slots
    for (const [mx2, mz] of [[0.3, -0.31], [-0.3, -0.45]]) b.add(hbox(0.3, 0.004, 0.2, mx2, FL + 0.002, mz), CK.surfaceKind('rubber', CK.foam(0x141516))); // rubber heel mats
    // the instrument panel: a pod tilted back towards the crew on a pedestal down to the deck, a hood over it
    const PAN = { c: [0, -0.1, -0.86], s: [0.56, 0.27, 0.12], rx: -0.35 }, pm = new THREE.Matrix4().makeRotationX(PAN.rx).setPosition(...PAN.c), face = pm.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, PAN.s[2] / 2));
    CK.box(b, pm, [0, 0, 0], PAN.s, CK.satinBlack());
    const HOOD = { c: [0, PAN.s[1] / 2 + 0.01, 0.0], s: [PAN.s[0] + 0.04, 0.02, PAN.s[2] + 0.1] }; CK.box(b, pm, [HOOD.c[0], HOOD.c[1], HOOD.c[2] + 0.04], HOOD.s, CK.satinBlack());
    { const lip = new THREE.CapsuleGeometry(0.014, PAN.s[0] + 0.01, 3, 8); lip.rotateZ(Math.PI / 2); lip.translate(0, HOOD.c[1] - 0.004, PAN.s[2] / 2 + 0.085); lip.applyMatrix4(pm); b.add(lip, CK.satinBlack()); }
    CK.face(nb, CK.local(face, 0, 0.11), 0.26, 0.032, 'annun'); CK.screws(nb, face, PAN.s[0] - 0.025, PAN.s[1] - 0.02, 0.0012); // caution panel, the panel's screws
    CK.placard(nb, CK.local(face, 0.215, -0.112), 0.06, 0.03, 2);
    // (live: the attitude ball, the altimeter's hands, the tach and an oil pressure follow the aircraft: liveDisplays.js)
    // (the other pressures: fuel, hydraulic and the main gearbox's oil, with the engine and the rotor's revs)
    const lp = CK.livePanel(), LIVE = { ai: 'att', alt: 'alt', tach: ['rpm', 9000], compass: 'hdg' };
    for (const [x, y, t, val] of [[-0.19, 0.045, 'gauge', 'oilP'], [-0.065, 0.045, 'ai'], [0.065, 0.045, 'alt'], [0.19, 0.045, 'gauge', 'fuelP'], [-0.19, -0.055, 'tach'], [-0.065, -0.055, 'gauge', 'hydP'], [0.065, -0.055, 'compass'], [0.19, -0.055, 'gauge', 'xmsnP']])
      CK.gauge(nb, CK.local(face, x, y), 0.044, t, null, LIVE[t] || typeof val === 'string' ? { live: lp, src: LIVE[t] || val } : { val });
    CK.face(nb, CK.local(face, 0, -0.112), 0.25, 0.04, 'heliSw');
    for (let i = 0; i < 7; i++) CK.toggle(nb, CK.local(face, 0, -0.112), (22 + i * 35) / 256 * 0.25 - 0.125, 0.004, M.chrome());
    // the pedestal (tapering, its back face leaning forward), the avionics stack on that face
    { const zb0 = -0.72, zb1 = -0.765, zf0 = -0.89, yt = -0.215, hw = 0.085, rs = [];
      for (const [y, zb] of [[FL, zb0], [yt, zb1]]) rs.push([V(-hw, y, zb), V(hw, y, zb), V(hw, y, zf0), V(-hw, y, zf0)]);
      b.add(ringLoft(rs, true, true), CK.satinBlack());
      const U = V(0, yt - FL, zb1 - zb0).normalize(), N = V(0, -U.z, U.y), m = CK.faceM(V(0, FL, zb0).addScaledVector(U, 0.18).addScaledVector(N, 0.002), N, U);
      CK.face(nb, m, 0.15, 0.3, 'avionics'); CK.gaugeGlass(nb, m.clone().scale(V(1, 2, 1)), 0.075); CK.screws(nb, m, 0.15, 0.31, 0.002);
      for (const yy of [0.11, 0.03, -0.05, -0.12]) for (const xx of [-0.055, 0.055]) CK.knob(nb, m, xx, yy, 0.009, CK.blackM()); }
    // magnetic compass on the hood, facing the crew
    { const cm = pm.clone().multiply(new THREE.Matrix4().makeTranslation(0, HOOD.c[1] + 0.04, 0.02)); CK.box(b, cm, [0, 0, 0], [0.06, 0.05, 0.05], CK.blackM()); lp.screen(CK.local(cm, 0, 0, 0.0262), 0.04, 0.03, { px: [80, 60], hz: 10, z: 0, dark: true, draw: 'compassStrip', key: 'compassKey' }); // (the magnetic compass's card, live)
      b.add(bar(V(0, HOOD.c[1] + 0.012, 0.02).applyMatrix4(pm), V(0, HOOD.c[1] + 0.02, 0.02).applyMatrix4(pm), 0.02, 0.02, true, 6), CK.blackM()); }
    lp.to(g); // (the live gauges, the compasses' cards)
    g.userData.seats = heliCrewBay(b, FL, -0.34, SZ);
    { const ms = CK.collect(g, () => { b.to(g); nb.to(g, true); }); for (const m of ms) { m.userData.keepShape = true; if (m.material === paint) m.userData.trim = 'door and chin-window frames: tubes standing proud of the glass, not the skin'; }
      CK.cabFinish(ms, [[-0.8, FL, -1.2], [0.8, 0.9, 0.45]], { kinds: new Map([[CK.suede(0x55595f), 'floor']]) }); } // (grain, scuffs and occlusion) // (furniture, frames and fittings keep their shapes: kern/build/joins.h fairs only the skin into the cabin)
    // what the crew must keep clear of: inside the bubble (the glass's ellipsoid, to where it meets the cabin), the
    // panel with its hood, the pedestal, and (heliCrewBay) the collective's housing
    const hoodM = pm.clone().multiply(new THREE.Matrix4().makeTranslation(HOOD.c[0], HOOD.c[1], HOOD.c[2] + 0.04));
    for (const st of g.userData.seats) st.obstacles = [{ name: 'bubble', below: 'mirror', inside: insideRows(-R * 1.45, -R * 1.45 * Math.cos(Math.PI * 0.62), 48, (z) => { const k = Math.sqrt(Math.max(0, 1 - (z / (R * 1.45)) ** 2)); return [R * 0.95 * k, R * 1.08 * k, 0]; }) },
      boxObstacle('panel', pm, PAN.s), boxObstacle('hood', hoodM, HOOD.s), { name: 'pedestal', box: [0, (FL - 0.215) / 2, -0.81], size: [0.17, -0.215 - FL, 0.17] }, ...st.obstacles];
    // the interior other parts are kept out of (kern/build/cabins.h): the bubble up to its rim at the cabin (z = 0). The glass
    // runs on 46 cm into the cabin (hidden in it), and its sections there are nearly the cabin's own: kept out to there,
    // the cabin's skin was cut away round the doorway, a hole 16 cm deep behind the door frame
    g.userData.interior = [{ below: 'mirror', inside: insideRows(-R * 1.45, 0, 40, (z) => { const k = Math.sqrt(Math.max(0, 1 - (z / (R * 1.45)) ** 2)); return [R * 0.95 * k, R * 1.08 * k, 0]; }) }];
    return g;
  }
  const console_ = new THREE.BoxGeometry(0.9, 0.22, 0.35); console_.rotateX(-0.5); console_.translate(0, -0.12, -0.55); b.add(console_, M.black());
  for (const sx of [-0.3, 0.3]) {
    const seat = new THREE.BoxGeometry(0.42, 0.62, 0.12); seat.rotateX(-0.2); seat.translate(sx, -0.05, 0.15); b.add(seat, PM.seat());
    const cush = new THREE.BoxGeometry(0.42, 0.1, 0.4); cush.translate(sx, -0.33, -0.05); b.add(cush, PM.seat());
  }
  b.to(g);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), M.pilot()); helmet.position.set(0.3, 0.38, 0.0); g.add(helmet);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 8, -0.9, 1.8, 1.0, 0.7), M.visor()); visor.position.copy(helmet.position); visor.rotation.y = Math.PI; g.add(visor);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.45, 10), PM.seat()); torso.position.set(0.3, 0.05, 0.02); g.add(torso);
  return g;
}

MODELS.fus_truck = (c, lv) => truckBody(c, lv);
MODELS.ck_heli = (c, lv) => heliNose(c, lv);
