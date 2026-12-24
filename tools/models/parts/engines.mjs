// Engines: propellers, fans, jets, the rocket booster, the car's V8 and the water jet. (index.mjs: how these become models.)
import * as THREE from 'three';
import { revolve, smoothProfile } from '../../../src/parts.js';
import { M } from '../../../src/materials.js';
import { PM } from '../../../src/planeMaterials.js';
import { mergeGeometries } from '../../../src/shapes.js';
import { tubeOf } from '../../../src/tubeFast.js';
import { EXHAUST_ROUTES, V, Bag, bar, clipGeometry, exhaustPipes, norm, pipe, ringLoft, shell, tube } from '../../../src/partDetail.js';
import { capHoles, mx, revolveZ, smoothPts } from './common.mjs';
import { WJ } from '../../../src/boatParts.js';

export const MODELS = {};

// Blade along +X spinning about Z (thrust towards -Z): chord peaks around 40 % radius and rounds off at the tip,
// pitch angle falls from ~50° at the root to ~12° at the tip (constant geometric pitch), flat-bottomed section.
// Returns the blade, its painted tip band and the round shank that plugs into the hub.
function bladeGeometry(R, { chord = 1, pitch = 1.25, r0 = 0.15, band = 0.08, N = 14 } = {}) {
  const S = 14, rings = [];
  for (let k = 0; k <= N; k++) {
    const t = k / N, r = R * (r0 + (1 - r0) * t);
    let c = R * chord * (0.07 + 0.065 * Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.15)));
    if (t > 0.78) c *= Math.sqrt(Math.max(0.05, 1 - ((t - 0.78) / 0.222) ** 2));
    const beta = Math.atan2(pitch * R, 2 * Math.PI * r), tk = (0.15 - 0.1 * t) * c;
    const d = V(0, -Math.cos(beta), Math.sin(beta)), n = V(0, -Math.sin(beta), -Math.cos(beta)), ring = [];
    for (let i = 0; i < S; i++) {
      const a = (i / S) * Math.PI * 2, x = -Math.cos(a) * c * 0.5 + c * 0.15, y = Math.sin(a) * tk * 0.5 * (Math.sin(a) > 0 ? 1 : 0.3);
      ring.push(V(r, 0, 0).addScaledVector(d, x).addScaledVector(n, y));
    }
    rings.push(ring);
  }
  const cut = Math.round(N * (1 - band));
  const blade = ringLoft(rings.slice(0, cut + 1), true, false), tip = ringLoft(rings.slice(cut), false, true);
  const shank = new THREE.CylinderGeometry(R * 0.028, R * 0.034, R * r0 * 1.05, 10); shank.rotateZ(Math.PI / 2); shank.translate(R * r0 * 0.5, 0, 0);
  // one mesh per blade: the colour comes from a two-texel map (u = 0.25 blade, 0.75 painted tip), see PM.blade()
  const paint = (g, u) => { norm(g); const a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, u, 0.5); return g; };
  return mergeGeometries([paint(blade, 0.25), paint(tip, 0.75), paint(shank, 0.25)]);
}

function propeller(radius, blades, color = null, lv = 0) {
  const prop = new THREE.Group();
  if (lv) { // twisted, tapered blades with painted tips
    const blade = bladeGeometry(radius, { chord: blades > 4 ? 0.8 : 1 });
    for (let b = 0; b < blades; b++) {
      const piv = new THREE.Object3D(); piv.rotation.z = (b / blades) * Math.PI * 2;
      piv.add(new THREE.Mesh(blade, PM.blade()));
      prop.add(piv);
    }
    const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 40), M.propDisc()); disc.userData.isDisc = true;
    const holder = new THREE.Group(); holder.add(prop); holder.add(disc);
    holder.userData.spinner = prop; holder.userData.disc = disc;
    return holder;
  }
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, -0.04); bladeShape.quadraticCurveTo(radius * 0.4, -0.1, radius * 0.95, -0.05);
  bladeShape.quadraticCurveTo(radius * 1.02, 0, radius * 0.95, 0.04); bladeShape.quadraticCurveTo(radius * 0.4, 0.07, 0, 0.04);
  const bgeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.025, bevelEnabled: false });
  bgeo.translate(0, 0, -0.012);
  for (let b = 0; b < blades; b++) {
    const bl = new THREE.Mesh(bgeo, M.prop());
    const piv = new THREE.Object3D(); piv.rotation.z = (b / blades) * Math.PI * 2;
    bl.rotation.x = 0.35; // pitch twist
    piv.add(bl);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.08, 0.1, 0.03), M.propTip());
    tip.position.x = radius * 0.93; piv.add(tip);
    prop.add(piv);
  }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 40), M.propDisc());
  disc.userData.isDisc = true;
  const holder = new THREE.Group(); holder.add(prop); holder.add(disc);
  holder.userData.spinner = prop; holder.userData.disc = disc;
  return holder;
}

function makePropEngine({ len, radius, propR, blades, color, radial = false, spinnerColor, lv = 0 }) {
  const g = new THREE.Group();
  const prof = radial
    ? [[0, 0], [0.0, radius * 0.75], [0.05, radius], [len * 0.5, radius * 0.98], [len, radius * 0.7], [len + 0.01, 0]]
    : [[0, 0], [0.0, radius * 0.55], [0.12, radius * 0.9], [len * 0.45, radius], [len, radius * 0.92], [len + 0.01, 0]];
  const cowl = new THREE.Mesh(revolve(prof, { segs: 32 }), PM.skin(color));
  g.add(cowl);
  if (radial) { // visible cylinders through front
    const front = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.74, 24), M.darkMetal());
    front.position.z = 0.02; front.rotation.y = Math.PI; g.add(front);
    for (let i = 0; i < 9; i++) {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, radius * 0.6, 8), M.steel());
      const a = (i / 9) * Math.PI * 2; cyl.position.set(Math.cos(a) * radius * 0.42, Math.sin(a) * radius * 0.42, 0.06);
      cyl.rotation.z = a - Math.PI / 2; g.add(cyl);
    }
  } else {
    // exhaust stubs + air intakes
    for (const sx of [-1, 1]) {
      const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.18, 8), M.darkMetal());
      ex.position.set(sx * radius * 0.7, -radius * 0.65, len * 0.75); ex.rotation.x = Math.PI / 2.4; g.add(ex);
    }
  }
  const spinner = new THREE.Mesh(revolve([[-radius * 0.9, 0], [-radius * 0.75, radius * 0.18], [-radius * 0.4, radius * 0.33], [0, radius * 0.36], [0.01, 0]], { segs: 24 }), spinnerColor ? PM.skin(spinnerColor) : M.chrome());
  g.add(spinner);
  const p = propeller(propR, blades, null, lv);
  p.position.z = -radius * 0.25; g.add(p);
  g.userData.prop = p; g.userData.spinnerMesh = spinner;
  if (lv) propEngineDetail(g, { len, radius, radial, color, propR });
  return g;
}

// Piston / radial / turboprop cowling detail. g: the engine group; profile radius r, length len (cowl from z=0 to len).
function propEngineDetail(g, { len, radius: r, radial, color, propR }) {
  const paint = PM.skin(color), dark = M.darkMetal(), steel = M.steel(), soot = PM.exhaust(), intake = M.intake();
  const b = new Bag(), nb = new Bag();
  const turbo = !radial && len > 2;
  if (radial) {
    // An open NACA cowl ring instead of the plain part's closed blob (whose cylinders sat behind its front disc, out of
    // sight): a rounded lip curling into the cowl, so the cylinder bank shows through the opening. Behind the bank a
    // dark baffle and the cowl's back closes it off.
    for (const m of g.children.slice()) if ((m.geometry?.type === 'CylinderGeometry' && m.material === M.steel()) || m.geometry?.type === 'CircleGeometry') g.remove(m);
    const cowl = g.children.find((m) => m.isMesh && m.material === paint);
    if (cowl) {
      const ri = r * 0.7, lip = smoothPts([[0.5, ri * 0.97], [0.16, ri], [0.03, ri * 1.02], [-0.03, (ri + r) / 2], [0.03, r * 0.95], [0.16, r * 0.995], [len * 0.5, r * 0.98], [len, r * 0.7]], 40);
      cowl.geometry = revolve(lip, { segs: 48 }); cowl.geometry = capHoles(cowl.geometry); // the back end (under the gills) and the inside end behind the engine
    }
    const baffle = new THREE.CircleGeometry(r * 0.69, 32); baffle.rotateY(Math.PI); baffle.translate(0, 0, 0.42); b.add(baffle, PM.exhaust());
    // the engine: crankcase drum, reduction-gear case in front (behind the spinner), nine finned cylinders with their
    // heads, rocker boxes and pushrods, the ignition harness ring and the intake pipes behind
    const crank = new THREE.CylinderGeometry(r * 0.24, r * 0.24, 0.3, 18); crank.rotateX(Math.PI / 2); crank.translate(0, 0, 0.16); b.add(crank, PM.metal('titanium'));
    const red = new THREE.CylinderGeometry(r * 0.3, r * 0.22, 0.14, 24); red.rotateX(Math.PI / 2); red.translate(0, 0, 0.0); b.add(red, PM.metal('brushed'));
    const nC = 9, cz = 0.17;
    for (let i = 0; i < nC; i++) {
      const a = (i / nC) * Math.PI * 2 + Math.PI / 2, rot = [0, 0, a - Math.PI / 2], c = Math.cos(a), s = Math.sin(a), at = (k) => [c * r * k, s * r * k, cz];
      const cyl = new THREE.CylinderGeometry(r * 0.085, r * 0.095, r * 0.3, 12); cyl.applyMatrix4(mx(at(0.36), rot)); b.add(cyl, dark);
      for (let f = 0; f < 7; f++) { const fin = new THREE.CylinderGeometry(r * 0.12, r * 0.12, r * 0.012, 14); fin.applyMatrix4(mx(at(0.29 + f * 0.03), rot)); b.add(fin, dark); }
      const head = new THREE.CylinderGeometry(r * 0.12, r * 0.14, r * 0.14, 12); head.applyMatrix4(mx(at(0.55), rot)); b.add(head, PM.metal('brushed'));
      for (let f = 0; f < 4; f++) { const hf = new THREE.BoxGeometry(r * 0.3, r * 0.012, r * 0.2); hf.applyMatrix4(mx(at(0.5 + f * 0.035), rot)); nb.add(hf, PM.metal('brushed')); }
      for (const dz of [-1, 1]) { const rb = new THREE.BoxGeometry(r * 0.07, r * 0.07, r * 0.1); rb.applyMatrix4(mx([c * r * 0.6, s * r * 0.6, cz + dz * r * 0.08], rot)); b.add(rb, steel); }
      for (const dz of [-1, 1]) nb.add(bar(V(c * r * 0.58, s * r * 0.58, cz - r * 0.1 + dz * 0.012), V(c * r * 0.25, s * r * 0.25, cz - r * 0.14 + dz * 0.012), r * 0.025, r * 0.025, true, 5), steel);
      nb.add(pipe([V(c * r * 0.3, s * r * 0.3, cz + r * 0.12), V(c * r * 0.32, s * r * 0.32, cz + r * 0.3), V(c * r * 0.2, s * r * 0.2, cz + r * 0.42)], r * 0.035, 6, 10), steel); // intake pipe
    }
    const harness = new THREE.TorusGeometry(r * 0.31, r * 0.02, 6, 36); harness.translate(0, 0, cz - r * 0.15); b.add(harness, PM.metal('anodised'));
    for (let i = 0; i < nC; i++) { const a = (i / nC) * Math.PI * 2 + Math.PI / 2; nb.add(tube([V(Math.cos(a) * r * 0.31, Math.sin(a) * r * 0.31, cz - r * 0.15), V(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45, cz - r * 0.12), V(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, cz - r * 0.06)], r * 0.01, 4, 8), M.black()); }
    // cowl flaps (gills) round the cowl's trailing edge, slightly open
    const nG = 18, rr = r * 0.69;
    for (let i = 0; i < nG; i++) {
      const a = (i / nG) * Math.PI * 2, gill = new THREE.BoxGeometry((2 * Math.PI * rr / nG) * 0.94, 0.01, 0.13);
      gill.applyMatrix4(new THREE.Matrix4().makeRotationX(-0.1)); gill.translate(0, -0.006, 0.06);
      gill.applyMatrix4(mx([Math.sin(a) * rr, Math.cos(a) * rr, len - 0.04], [0, 0, -a]));
      b.add(gill, paint);
    }
    // exhaust collector stubs low on each side, with sooty ends
    for (const sx of [-1, 1]) {
      const ex = pipe([V(sx * r * 0.55, -r * 0.45, len - 0.25), V(sx * r * 0.68, -r * 0.55, len + 0.05), V(sx * r * 0.74, -r * 0.6, len + 0.3)], 0.06, 8);
      b.add(ex, dark);
      const mouth = new THREE.CircleGeometry(0.055, 10); mouth.applyMatrix4(mx([sx * r * 0.74, -r * 0.6, len + 0.301])); b.add(mouth, soot);
    }
  } else {
    // remove the plain exhaust stubs: replaced by proper stacks below
    for (const m of g.children.slice()) if (m.geometry?.type === 'CylinderGeometry' && m.material === M.darkMetal()) g.remove(m);
    if (turbo) {
      // turboprop: big curved exhaust stacks either side, chin intake scoop under the spinner
      for (const sx of [-1, 1]) {
        const p0 = V(sx * r * 0.55, r * 0.05, len * 0.36), p1 = V(sx * r * 1.0, r * 0.08, len * 0.44), p2 = V(sx * r * 1.12, r * 0.06, len * 0.56);
        b.add(pipe([p0, p1, p2], r * 0.2, 12, 14), dark);
        const lip = new THREE.TorusGeometry(r * 0.2, r * 0.025, 6, 16); lip.applyMatrix4(mx(p2.toArray(), [0, sx * 0.5, 0])); b.add(lip, steel);
        const m = new THREE.CircleGeometry(r * 0.19, 14); m.applyMatrix4(mx(p2.clone().add(V(sx * 0.005, 0, 0.01)).toArray(), [0, sx * 0.5, 0])); b.add(m, soot);
      }
      const scoop = new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2); scoop.applyMatrix4(mx([0, -r * 0.72, len * 0.22], [Math.PI, 0, 0], [r * 0.42, r * 0.3, len * 0.22])); b.add(shell(scoop, r * 0.02), paint);
      const mouth = new THREE.CircleGeometry(1, 16, Math.PI, Math.PI); mouth.applyMatrix4(mx([0, -r * 0.74, 0.012], [0, Math.PI, 0], [r * 0.34, r * 0.22, 1])); b.add(mouth, intake);
    } else {
      // flat-four: two real cooling inlets cut into the cowl face beside the spinner, each a duct back to the finned
      // cylinder heads behind a baffle; an oil-cooler scoop under the chin; two short stacks each side under the cowl
      pistonCowl(g, b, nb, { len, r, paint });
      for (const sx of [-1, 1]) {
        for (const dz of [0, 0.11]) {
          const p0 = V(sx * r * 0.42, -r * 0.78, len * 0.68 + dz), p1 = V(sx * r * 0.46, -r * 1.02, len * 0.76 + dz);
          b.add(bar(p0, p1, 0.05, 0.05, true, 8), dark);
          const m = new THREE.CircleGeometry(0.02, 8); m.applyMatrix4(new THREE.Matrix4().compose(p1.clone().addScaledVector(p1.clone().sub(p0).normalize(), 0.002), new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), p1.clone().sub(p0).normalize()), V(1, 1, 1))); b.add(m, soot);
        }
        // oil cooler / cowl flap lip at the bottom rear
      }
      const flap = new THREE.BoxGeometry(r * 0.7, 0.012, 0.16); flap.applyMatrix4(mx([0, -r * 0.88, len - 0.04], [0.35, 0, 0])); b.add(flap, paint);
    }
    // louvres: little raked slots high on each side of the cowl (near only)
    for (const sx of [-1, 1]) for (let i = 0; i < 5; i++) {
      const z = len * (turbo ? 0.62 : 0.5) + i * 0.04, a = sx * 1.0, rr = r * (1 - 0.08 * Math.max(0, z - len * 0.45) / (len * 0.55)) - 0.003; // on the cowl, which tapers aft of 45 % (they stood off it)
      const l = new THREE.BoxGeometry(r * 0.16, 0.01, 0.014); l.applyMatrix4(mx([Math.sin(a) * rr, Math.cos(a) * rr, z], [0, 0, -a]));
      nb.add(l, dark);
    }
  }
  // spinner backplate
  const bp = new THREE.CylinderGeometry(r * 0.37, r * 0.37, 0.02, 24); bp.rotateX(Math.PI / 2); bp.translate(0, 0, -0.005); b.add(bp, PM.metal('brushed'));
  b.to(g); nb.to(g, true);
}

// The flat-four cowl: the plain part's front is a closed disc (a checkered blob). Rebuilt finer, with two elliptical
// inlets cut exactly into the face (clipGeometry), each lined with a duct to a finned cylinder-head face, a rounded lip
// round each opening, and an oil-cooler scoop under the chin with its radiator grille.
function pistonCowl(g, b, nb, { len, r, paint }) {
  const cowl = g.children.find((m) => m.isMesh && m.material === paint); if (!cowl) return;
  const prof = [[0, 0], [0, 0.18 * r], [0, 0.32 * r], [0, 0.44 * r], [0.004, 0.55 * r], [0.014, 0.63 * r], [0.03, 0.71 * r], [0.055, 0.79 * r], [0.09, 0.85 * r], [0.13, 0.9 * r], [0.22, 0.95 * r], [len * 0.45, r], [len, 0.92 * r], [len + 0.01, 0]]; // (behind the lip: the plain cowl's lines, so the louvres sit on it)
  const zAt = (rho) => { for (let i = 1; i < 11; i++) if (prof[i][1] >= rho) { const a = prof[i - 1], c = prof[i]; return a[0] + (c[0] - a[0]) * ((rho - a[1]) / (c[1] - a[1] || 1)); } return 0.22; };
  const IN = [[0.6 * r, 0.1 * r], [-0.6 * r, 0.1 * r]], ax = 0.19 * r, ay = 0.145 * r;
  const geo = revolve(prof, { segs: 72 }), P = geo.attributes.position, val = new Float32Array(P.count);
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); val[i] = z > 0.2 ? 1 : Math.min(...IN.map(([cx, cy]) => (Math.hypot((x - cx) / ax, (y - cy) / ay) - 1) * ay)); }
  cowl.geometry = clipGeometry(geo, val) || geo; cowl.geometry.computeVertexNormals(); cowl.userData.openOk = 'cooling inlets: each lined by its duct';
  const ductM = PM.duct(0x2a2c30), depth = Math.min(0.32, len * 0.3);
  for (const [cx, cy] of IN) {
    const ring = (k, shrink, dz) => { const o = []; for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2, x = cx + Math.cos(a) * ax * shrink, y = cy + Math.sin(a) * ay * shrink; o.push(V(x, y, k === 0 ? zAt(Math.hypot(x, y)) - 0.004 : dz)); } return o; };
    const rings = [ring(0, 1.0), ring(1, 0.98, depth * 0.45), ring(2, 0.9, depth)], duct = ringLoft(rings);
    b.add(duct, ductM);
    b.add(tubeOf(new THREE.CatmullRomCurve3(ring(0, 1.04).map((p) => p.add(V(0, 0, -0.006))), true), 56, Math.max(0.008, r * 0.022), 6, true), PM.metal('polished')); // rolled lip, bare metal
    const face = new THREE.CircleGeometry(1, 24); face.applyMatrix4(mx([cx, cy, depth - 0.005], [0, Math.PI, 0], [ax * 0.9, ay * 0.9, 1])); b.add(face, M.darkMetal());
    for (let k = -2; k <= 2; k++) nb.add(bar(V(cx - ax * 0.8 * Math.sqrt(1 - (k / 2.6) ** 2), cy + k * ay * 0.32, depth - 0.02), V(cx + ax * 0.8 * Math.sqrt(1 - (k / 2.6) ** 2), cy + k * ay * 0.32, depth - 0.02), r * 0.02, r * 0.012), PM.metal('brushed')); // cylinder-head fins
  }
  // oil-cooler scoop: a rounded box under the chin, open at the front, fairing back into the cowl
  const rings = [];
  for (const [z, w, h, dy] of [[0.16, 0.2, 0.09, 0], [0.22, 0.21, 0.095, 0], [0.4, 0.19, 0.08, 0.01], [0.62, 0.12, 0.03, 0.03]]) {
    const ring = [], yc = -0.905 * r - h * r + dy * r;
    for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); ring.push(V(Math.sign(c) * Math.abs(c) ** 0.5 * w * r, yc + Math.sign(s) * Math.abs(s) ** 0.5 * h * r, z * len / 1.1)); }
    rings.push(ring);
  }
  b.add(shell(ringLoft(rings, false, true), r * 0.015), paint);
  const gr = new THREE.PlaneGeometry(0.38 * r, 0.16 * r); gr.rotateY(Math.PI); gr.translate(0, -1.02 * r, 0.21 * len / 1.1); b.add(gr, M.darkMetal());
  for (let k = -4; k <= 4; k++) nb.add(bar(V(k * 0.04 * r, -1.1 * r, 0.205 * len / 1.1), V(k * 0.04 * r, -0.94 * r, 0.205 * len / 1.1), r * 0.008, r * 0.006), M.steel());
}

function jetEngine({ len, radius, color, fan = false, ab = false, lv = 0 }) {
  const g = new THREE.Group();
  const prof = fan
    ? [[0, radius * 0.92], [0.05, radius], [len * 0.35, radius * 1.02], [len * 0.8, radius * 0.85], [len, radius * 0.62]]
    : [[0, radius * 0.85], [0.1, radius], [len * 0.6, radius], [len, radius * 0.78]];
  const outer = revolve(smoothProfile(prof, 20), { segs: 32 });
  g.add(new THREE.Mesh(outer, PM.skin(color)));
  // inner duct (dark)
  const inner = revolve(prof.map(([z, r]) => [z, r * 0.88]), { segs: 24 });
  const im = new THREE.Mesh(inner, M.intake()); im.scale.set(-1, 1, 1); g.add(im);
  // fan face / compressor
  const fanG = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.3, radius * 0.6, 20), M.steel());
  hub.rotation.x = -Math.PI / 2; hub.position.z = len * 0.05; fanG.add(hub);
  const nb = fan ? 22 : 16;
  for (let i = 0; i < nb; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.015, radius * 0.82, radius * 0.12), M.steel());
    b.position.y = radius * 0.45; b.rotation.y = 0.5;
    const piv = new THREE.Object3D(); piv.rotation.z = (i / nb) * Math.PI * 2; piv.position.z = len * 0.12; piv.add(b); fanG.add(piv);
  }
  g.add(fanG);
  // nozzle
  const noz = new THREE.Mesh(revolve([[len - 0.02, radius * 0.78], [len + radius * 0.5, radius * 0.6], [len + radius * 0.52, radius * 0.56]], { segs: 24 }), M.darkMetal());
  g.add(noz);
  const core = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.55, 24), M.black()); core.position.z = len + 0.05; g.add(core);
  // flame cones
  const flame = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.55, radius * 4, 20, 1, true), M.flame().clone());
  flame.rotation.x = -Math.PI / 2; flame.position.z = len + radius * 2.4; g.add(flame);
  const flameCore = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.35, radius * 2.2, 16, 1, true), M.flameCore().clone());
  flameCore.rotation.x = -Math.PI / 2; flameCore.position.z = len + radius * 1.5; g.add(flameCore);
  g.userData.fan = fanG; g.userData.flame = flame; g.userData.flameCore = flameCore; g.userData.ab = ab;
  if (lv) jetEngineDetail(g, { len, radius, fan, ab });
  return g;
}

// Jet intake lip, twisted compressor/fan blades, exhaust plug or afterburner petals and turbine face.
function jetEngineDetail(g, { len, radius: r, fan, ab }) {
  const lipMat = PM.metal('polished'), dark = M.darkMetal(), steel = M.steel(), hot = PM.metal('hot');
  const b = new Bag();
  // inside surfaces: the cowl gets a wall thickness (a rim where it ends), the duct inside it an acoustic-liner grey
  // instead of a black void, the nozzle a thick wall
  const [outerM, ductM, , nozM, coreM] = g.children; // skin, duct, fan group, nozzle, core disc
  if (outerM?.isMesh) outerM.geometry = shell(outerM.geometry, r * 0.04);
  if (ductM?.isMesh) ductM.material = PM.duct(fan ? 0x8e9399 : 0x4e5258);
  if (fan) { g.remove(nozM); g.remove(coreM); } else if (nozM?.isMesh && !ab) nozM.geometry = shell(nozM.geometry, r * 0.05);
  const lipR = fan ? r * 0.94 : r * 0.88;
  const lip = new THREE.TorusGeometry(fan ? r * 0.93 : lipR, r * (fan ? 0.075 : 0.06), 10, 48); lip.translate(0, 0, fan ? 0.03 : 0.02); b.add(lip, lipMat);
  // compressor / fan face: replace the box blades with twisted blades, keep the group (aircraft.js spins userData.fan)
  const fanG = g.userData.fan;
  if (fanG) {
    for (const c of fanG.children.slice()) if (!c.isMesh) fanG.remove(c);
    const nb = fan ? 24 : 18, blades = [], rh = r * 0.28, rt = r * 0.86;
    for (let i = 0; i < nb; i++) {
      const rings = [];
      for (let k = 0; k <= 4; k++) {
        const t = k / 4, rr = rh + (rt - rh) * t, tw = (fan ? 1.05 : 0.85) - 0.45 * t, c = r * (fan ? 0.22 : 0.16) * (1 + 0.25 * t);
        const d = V(Math.cos(tw), 0, Math.sin(tw)), ring = [];
        for (const [x, y] of [[-0.5, 0], [0, 0.012], [0.5, 0], [0, -0.012]]) ring.push(V(0, rr, 0).addScaledVector(d, x * c).add(V(0, 0, y * 0).addScaledVector(V(-Math.sin(tw), 0, Math.cos(tw)), y * r)));
        rings.push(ring);
      }
      const bg = ringLoft(rings, true, true); bg.rotateZ((i / nb) * Math.PI * 2); bg.translate(0, 0, len * 0.12); blades.push(norm(bg));
    }
    const bm = new THREE.Mesh(mergeGeometries(blades), fan ? PM.metal('titanium') : steel); fanG.add(bm);
    if (fan) { // white swirl on the spinner (so you can see it turning)
      const sw = []; for (let k = 0; k <= 12; k++) { const t = k / 12, a = t * Math.PI * 1.6, rr = r * 0.3 * (1 - t) * 1.03; sw.push(V(Math.sin(a) * rr, Math.cos(a) * rr, len * 0.05 + r * 0.3 - t * r * 0.6)); } // on the hub cone
      const swirl = new THREE.Mesh(pipe(sw, r * 0.02, 5, 24), M.paint(0xffffff, 'matte'));
      swirl.userData.near = true; fanG.add(swirl);
    }
  }
  // what holds it all together: a drum from the fan hub back through the engine (the blade roots sit in it; the fan face
  // and the parts behind it hung free in the duct), radial struts from it to the duct wall. Duct wall radius as built
  // by parts.js jetEngine (the inner duct is the outer profile x 0.88).
  const prof = fan ? [[0, r * 0.92], [0.05, r], [len * 0.35, r * 1.02], [len * 0.8, r * 0.85], [len, r * 0.62]] : [[0, r * 0.85], [0.1, r], [len * 0.6, r], [len, r * 0.78]];
  const ductR = (z) => { for (let i = 1; i < prof.length; i++) if (prof[i][0] >= z) { const [z0, r0] = prof[i - 1], [z1, r1] = prof[i]; return 0.88 * (r0 + (r1 - r0) * ((z - z0) / (z1 - z0 || 1))); } return 0.88 * prof.at(-1)[1]; };
  const zHub = len * 0.05 + r * 0.3, zEnd = fan ? len * 0.48 : len + 0.06, rd = r * 0.29;
  { const d = new THREE.CylinderGeometry(rd, rd, zEnd - zHub + 0.02, 20, 1); d.rotateX(Math.PI / 2); d.translate(0, 0, (zHub - 0.02 + zEnd) / 2); b.add(d, steel); }
  if (fan) { const c = new THREE.CylinderGeometry(r * 0.505, rd, len * 0.04, 24); c.rotateX(Math.PI / 2); c.translate(0, 0, len * 0.435); b.add(c, steel); } // the core's front closes onto the drum
  const spokes = (n, z, rOut, depth, mat, a0 = 0) => { for (let i = 0; i < n; i++) { const a = a0 + (i / n) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a); b.add(bar(V(c * rd * 0.9, sn * rd * 0.9, z), V(c * rOut, sn * rOut, z), 0.03 * r / 0.55, depth), mat); } };
  if (!fan) spokes(4, len * 0.12 + r * 0.32, ductR(len * 0.12 + r * 0.32) + 0.012, r * 0.12, dark, Math.PI / 4); // compressor-case struts behind the blades
  const glow = (rr, z) => { // the turbine face / flame holder glows with the flame (shares the flame core's material)
    const fc = g.userData.flameCore; if (!fc) return;
    const d = new THREE.Mesh(new THREE.CircleGeometry(rr, 24), fc.material); d.position.z = z; d.userData.cosmetic = true; d.castShadow = false; g.add(d);
  };
  if (fan) {
    // high-bypass exhaust: the bypass duct ends at the cowl; inside it the core cowl (bare metal) with its own nozzle, the
    // turbine face deep inside and the exhaust plug (the plain part's black disc read as a hole straight through)
    const core = revolveZ(smoothPts([[len * 0.45, r * 0.5], [len * 0.75, r * 0.53], [len, r * 0.5], [len + r * 0.42, r * 0.42]], 14), 32, 1);
    b.add(shell(core, r * 0.03), PM.metal('brushed'));
    const coreIn = revolveZ([[len + r * 0.1, r * 0.4], [len + r * 0.41, r * 0.4]], 32, 1); b.add(coreIn, PM.duct(0x3a3c40));
    const face = new THREE.CircleGeometry(r * 0.41, 28); face.translate(0, 0, len + r * 0.1); b.add(face, PM.exhaust());
    const plug = new THREE.LatheGeometry([[0.0, 0], [0.0, r * 0.3], [0.3 * r, r * 0.29], [0.75 * r, r * 0.18], [1.15 * r, 0.02], [1.16 * r, 0]].map(([z, rr]) => new THREE.Vector2(rr, z)), 24);
    plug.rotateX(Math.PI / 2); plug.translate(0, 0, len + r * 0.1); b.add(plug, dark);
    // bypass exit: a ring of outlet guide vanes deep in the duct, and the duct lining in a darker grey round the core
    { const z = len * 0.5, r0 = r * 0.49, r1 = ductR(z) + 0.012; // (from the core cowl out to the duct wall: they floated between the two)
      for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2, v = new THREE.BoxGeometry(0.012, r1 - r0, r * 0.18); v.rotateY(0.25); v.translate(0, (r0 + r1) / 2, z); v.rotateZ(a); b.add(v, steel); } }
    glow(r * 0.4, len + r * 0.12);
  } else if (ab) {
    // afterburner: ring of overlapping petals (heat-tinted, seen from inside too), a sleeve, flame-holder rings and a
    // dark turbine face inside that glows when it lights
    for (const m of g.children.slice()) if (m.material === M.darkMetal() && m.geometry?.attributes?.position?.count < 400) g.remove(m); // old plain nozzle
    const nP = 16, petalM = PM.duct(0x5a4a3e, 'hot');
    for (let i = 0; i < nP; i++) {
      const a0 = (i / nP) * Math.PI * 2, da = (Math.PI * 2 / nP) * 0.62;
      const petal = new THREE.CylinderGeometry(r * 0.79, r * 0.6, r * 0.62, 3, 1, true, a0 - da, da * 2);
      petal.rotateX(-Math.PI / 2); petal.translate(0, 0, len + r * 0.3); b.add(petal, petalM);
    }
    const inner = new THREE.CylinderGeometry(r * 0.76, r * 0.58, r * 0.6, 24, 1, true); inner.rotateX(-Math.PI / 2); inner.translate(0, 0, len + r * 0.3); b.add(inner, PM.duct(0x2b2d31));
    for (const [rr, z] of [[0.45, -0.05], [0.25, -0.12]]) { const t = new THREE.TorusGeometry(r * rr, 0.02, 6, 24); t.translate(0, 0, len + z); b.add(t, steel); }
    spokes(6, len - 0.085, ductR(len - 0.085) + 0.012, 0.1, steel); // radial flame-holder gutters carry the rings
    glow(r * 0.55, len + 0.06);
  } else {
    glow(r * 0.5, len + 0.06);
    for (const [rr, z] of [[0.4, 0.02]]) { const t = new THREE.TorusGeometry(r * rr, 0.015, 6, 20); t.translate(0, 0, len + z); b.add(t, steel); }
    spokes(4, len + 0.02, r * 0.77, 0.04, steel, Math.PI / 4); // turbine exit struts out to the nozzle wall carry the ring
    const cone = new THREE.ConeGeometry(r * 0.25, r * 0.5, 16); cone.rotateX(Math.PI / 2); cone.translate(0, 0, len + 0.02); b.add(cone, dark);
  }
  b.to(g);
}

function rocket({ len, radius, color, lv = 0 }) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(revolve(smoothProfile([[0, 0], [radius * 1.5, radius * 0.8], [radius * 3, radius], [len, radius]], 20).concat([[len + 0.001, radius * 0.4]]), { segs: 24, cap: true }), PM.skin(color)));
  const noz = new THREE.Mesh(revolve([[len, radius * 0.5], [len + radius * 0.9, radius * 0.8]], { segs: 20 }), M.darkMetal());
  g.add(noz);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.03, radius * 1.2, radius * 2), PM.skin(0x333333));
    const piv = new THREE.Object3D(); piv.rotation.z = (i / 4) * Math.PI * 2 + Math.PI / 4; f.position.set(0, radius * 1.2, len - radius); piv.add(f); g.add(piv);
  }
  const flame = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.8, radius * 8, 20, 1, true), M.flame().clone());
  flame.rotation.x = -Math.PI / 2; flame.position.z = len + radius * 4.6; g.add(flame);
  const flameCore = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.5, radius * 4, 16, 1, true), M.flameCore().clone());
  flameCore.rotation.x = -Math.PI / 2; flameCore.position.z = len + radius * 2.5; g.add(flameCore);
  g.userData.flame = flame; g.userData.flameCore = flameCore;
  if (lv) rocketDetail(g, { len, radius });
  return g;
}

function rocketDetail(g, { len, radius: r }) {
  const b = new Bag();
  for (const z of [0.15, 0.5, 0.85]) { const t = new THREE.TorusGeometry(r * 1.004, 0.012, 4, 28); t.translate(0, 0, len * z + r); b.add(t, M.darkMetal()); }
  // nozzle: the plain part's single-sided cone vanished when you looked into it (its inside faces were culled). A bell
  // with a wall: throat, bell contour out to the exit lip, heat-tinted inside, cooling-tube bands outside, a sooty throat
  // and a glow deep in the throat that lights with the flame.
  for (const m of g.children.slice()) if (m.isMesh && m.material === M.darkMetal() && m.geometry.type === 'BufferGeometry' && m.geometry.attributes.position.count < 60) g.remove(m);
  const bp = smoothPts([[len - 0.02 * r, r * 0.36], [len + 0.08 * r, r * 0.27], [len + 0.22 * r, r * 0.34], [len + 0.55 * r, r * 0.6], [len + 0.92 * r, r * 0.8]], 18), bell = revolveZ(bp, 36, 1);
  b.add(shell(bell, r * 0.035), PM.metal('hot'));
  const bellR = (z) => { for (let i = 1; i < bp.length; i++) if (bp[i][0] >= z) { const [z0, r0] = bp[i - 1], [z1, r1] = bp[i]; return r0 + (r1 - r0) * ((z - z0) / (z1 - z0 || 1)); } return bp.at(-1)[1]; };
  for (const t of [0.35, 0.62, 0.86]) { const z = len + (0.08 + 0.84 * t) * r, band = new THREE.TorusGeometry(bellR(z) + r * 0.009, r * 0.018, 4, 36); band.translate(0, 0, z); b.add(band, M.darkMetal()); } // on the bell (they stood off it)
  const throat = new THREE.CircleGeometry(r * 0.3, 20); throat.translate(0, 0, len + 0.06 * r); b.add(throat, PM.exhaust());
  b.to(g);
  const fc = g.userData.flameCore;
  if (fc) { const d = new THREE.Mesh(new THREE.CircleGeometry(r * 0.3, 20), fc.material); d.position.z = len + 0.09 * r; d.userData.cosmetic = true; d.castShadow = false; g.add(d); }
}

// Electric fan detail: the fan sits on a can motor (finned can, cooling slots, end bell, three phase leads) held in the
// duct by four stator vanes, with a short shaft and a proper spinner ahead of the blades (the plain part's flat black
// blades and chrome ball read as a black disc).
function electricMotorDetail(g, { r = 0.4, zFan = -0.05, ductR = 0.385 } = {}) {
  const b = new Bag(), nb = new Bag(), can = PM.metal('anodised'), alu = PM.metal('brushed');
  const rc = r * 0.34, z0 = zFan + 0.08, z1 = zFan + 0.36;
  b.add(revolve(smoothPts([[zFan - 0.29, 0], [zFan - 0.26, rc * 0.42], [zFan - 0.18, rc * 0.78], [zFan - 0.08, rc * 0.95], [zFan - 0.02, rc]], 14).concat([[zFan - 0.019, 0]]), { segs: 24 }), PM.metal('polished'));
  const shaft = new THREE.CylinderGeometry(rc * 0.22, rc * 0.22, 0.14, 12); shaft.rotateX(Math.PI / 2); shaft.translate(0, 0, zFan + 0.03); b.add(shaft, M.steel());
  const body = new THREE.CylinderGeometry(rc, rc, z1 - z0, 28); body.rotateX(Math.PI / 2); body.translate(0, 0, (z0 + z1) / 2); b.add(body, can);
  for (let k = 0; k < 7; k++) { const f = new THREE.CylinderGeometry(rc * 1.16, rc * 1.16, 0.012, 28); f.rotateX(Math.PI / 2); f.translate(0, 0, z0 + 0.05 + k * 0.032); b.add(f, can); }
  for (let k = 0; k < 10; k++) { // cooling slots in the front face
    const a = (k / 10) * Math.PI * 2, s = new THREE.PlaneGeometry(rc * 0.36, rc * 0.12); s.rotateZ(a); s.rotateY(Math.PI); s.translate(Math.cos(a) * rc * 0.62, Math.sin(a) * rc * 0.62, z0 - 0.002); nb.add(s, M.black());
  }
  b.add(revolve([[z1 - 0.002, 0], [z1, rc], [z1 + 0.03, rc * 0.82], [z1 + 0.05, rc * 0.4], [z1 + 0.052, 0.01], [z1 + 0.053, 0]], { segs: 24 }), alu); // end bell
  for (let k = 0; k < 4; k++) { // stator vanes: the motor mount, from the can out to the duct wall
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
    b.add(bar(V(c * rc * 0.95, s * rc * 0.95, z1 - 0.1), V(c * ductR, s * ductR, z1 - 0.06), 0.016, 0.09), alu);
  }
  [0xc0392b, 0x111111, 0xd4a017].forEach((col, k) => { const a = -Math.PI / 2 + (k - 1) * 0.18; nb.add(tube([V(Math.cos(a) * rc * 0.9, Math.sin(a) * rc * 0.9, z1 + 0.01), V(Math.cos(a) * rc * 1.6, Math.sin(a) * rc * 1.6, z1 + 0.03), V(Math.cos(a) * ductR * 0.98, Math.sin(a) * ductR * 0.98, z1 + 0.06)], 0.008, 5, 10), M.paint(col, 'gloss')); });
  b.to(g); nb.to(g, true);
}

// Car engine: a chunky block with a blower and side pipes (it drives the wheels, not a propeller).
function carMotor({ color }) {
  const g = new THREE.Group();
  const block = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.9), M.paint(color)); block.position.y = 0.22; g.add(block);
  const blower = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.22, 0.5), M.chrome()); blower.position.y = 0.56; g.add(blower);
  const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.3), M.darkMetal()); scoop.position.set(0, 0.73, -0.05); g.add(scoop);
  for (const sx of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.1, 10), M.chrome()); pipe.rotation.x = Math.PI / 2; pipe.position.set(sx * 0.42, 0.12, 0.2); g.add(pipe);
  }
  return g;
}

// Detail build of the car engine: a supercharged V8 (the plain part is three boxes). Front towards -Z. Block and heads in
// the part colour, chrome rocker covers, polished blower with its drive belt and pulleys, an injector hat with an open
// mouth, four-into-one headers on each bank sweeping down into the side pipes, timing cover, alternator, oil pan.
function carEngineDetail(color) {
  const g = new THREE.Group(), b = new Bag(), nb = new Bag(), paint = M.paint(color), chrome = M.chrome(), alu = PM.metal('polished'), dark = M.darkMetal(), hot = PM.metal('hot'), black = M.black();
  // bottom end: block, oil pan, bell housing
  const block = new THREE.BoxGeometry(0.36, 0.26, 0.66); block.translate(0, 0.17, 0); b.add(block, paint);
  const pan = new THREE.BoxGeometry(0.28, 0.1, 0.56); pan.translate(0, 0.0, 0.02); b.add(pan, dark);
  const bell = new THREE.CylinderGeometry(0.17, 0.2, 0.12, 20); bell.rotateX(Math.PI / 2); bell.translate(0, 0.16, 0.38); b.add(bell, alu);
  // the V: two banks at 45 degrees, heads in the part colour, chrome rocker covers with breathers
  for (const sx of [-1, 1]) {
    const head = new THREE.BoxGeometry(0.17, 0.16, 0.64); head.applyMatrix4(mx([0, 0.06, 0])); head.applyMatrix4(mx([sx * 0.15, 0.3, 0], [0, 0, -sx * Math.PI / 4])); b.add(head, paint);
    const cov = new THREE.CapsuleGeometry(0.06, 0.5, 4, 10); cov.rotateX(Math.PI / 2); cov.scale(1.25, 0.8, 1); cov.applyMatrix4(mx([0, 0.16, 0])); cov.applyMatrix4(mx([sx * 0.15, 0.3, 0], [0, 0, -sx * Math.PI / 4])); b.add(cov, chrome);
    const br = new THREE.CylinderGeometry(0.025, 0.025, 0.06, 10); br.applyMatrix4(mx([0, 0.22, 0.15])); br.applyMatrix4(mx([sx * 0.15, 0.3, 0], [0, 0, -sx * Math.PI / 4])); nb.add(br, chrome);
    // headers: four primaries out of the outer face of the head, down and back into a collector, then the side pipe
    const outF = V(sx * 0.29, 0.31, 0);
    for (let k = 0; k < 4; k++) {
      const z = -0.24 + k * 0.16, p0 = V(outF.x, outF.y, z), p1 = V(sx * 0.36, 0.26, z), p2 = V(sx * 0.4, 0.12, z * 0.6 + 0.08), p3 = V(sx * 0.42, 0.08, 0.3);
      b.add(pipe([p0, p1, p2, p3], 0.024, 8, 24), hot);
    }
    const coll = new THREE.SphereGeometry(0.055, 12, 8); coll.translate(sx * 0.42, 0.08, 0.3); b.add(coll, hot); // collector
  }
  // The exhaust from each collector: side pipes by default. The assembly pass (kern/fittings.h routeExhaust) checks them
  // against the vehicle they are fitted to and re-routes them (zoomies, dumps under the floor, stacks) if they would
  // run into the body or through glass.
  g.userData.exhaust = { from: [V(0.42, 0.08, 0.3), V(-0.42, 0.08, 0.3)], r: 0.05 };
  // engine mounts: four legs off the block, carried down to whatever the engine sits on (kern/fittings.h feet)
  g.userData.feet = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => ({ p: [sx * 0.19, 0.08, sz * 0.22], d: [sx * 0.25, -1, 0], r: 0.03, kind: 'sq', mat: M.darkMetal(), on: 'any', reach: 1.0 })));
  g.add(exhaustPipes(EXHAUST_ROUTES[0], g.userData.exhaust));
  // intake manifold, the blower (ribbed case), injector hat with an open mouth and throttle butterflies
  const man = new THREE.BoxGeometry(0.22, 0.1, 0.56); man.translate(0, 0.43, 0); b.add(man, alu);
  const blower = new THREE.CapsuleGeometry(0.11, 0.42, 4, 14); blower.rotateX(Math.PI / 2); blower.scale(1.25, 0.85, 1); blower.translate(0, 0.56, 0.0); b.add(blower, alu);
  for (let k = 0; k < 7; k++) { const rib = new THREE.BoxGeometry(0.3, 0.012, 0.012); rib.translate(0, 0.65, -0.21 + k * 0.07); nb.add(rib, alu); }
  const hat = new THREE.BoxGeometry(0.26, 0.14, 0.3); hat.translate(0, 0.73, -0.02); b.add(hat, dark);
  const lip = new THREE.BoxGeometry(0.28, 0.02, 0.05); lip.translate(0, 0.81, -0.16); b.add(lip, chrome);
  const mouth = new THREE.PlaneGeometry(0.22, 0.1); mouth.rotateY(Math.PI); mouth.translate(0, 0.74, -0.171); b.add(mouth, black);
  for (const sx of [-0.06, 0.06]) { const fly = new THREE.CircleGeometry(0.035, 12); fly.rotateY(Math.PI); fly.rotateX(0.5); fly.translate(sx, 0.74, -0.15); nb.add(fly, alu); }
  // front: blower drive pulley and belt down to the crank pulley, timing cover, alternator
  const pul = (r, y, z, w = 0.05) => { const c = new THREE.CylinderGeometry(r, r, w, 18); c.rotateX(Math.PI / 2); c.translate(0, y, z); return c; };
  b.add(pul(0.075, 0.56, -0.3), alu); b.add(pul(0.1, 0.14, -0.37), alu); b.add(pul(0.035, 0.14, -0.4, 0.06), chrome);
  for (const sx of [-1, 1]) b.add(bar(V(sx * 0.08, 0.56, -0.31), V(sx * 0.1, 0.14, -0.37), 0.012, 0.05), black); // the belt
  const tc = new THREE.BoxGeometry(0.26, 0.24, 0.04); tc.translate(0, 0.2, -0.345); b.add(tc, paint);
  const alt = pul(0.06, 0.3, -0.3, 0.1); alt.translate(-0.17, 0, 0); b.add(alt, alu);
  // plug wires: a row of coloured leads from each head down the side of the block
  for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) nb.add(tube([V(sx * 0.22, 0.42, -0.24 + k * 0.16), V(sx * 0.27, 0.43, -0.2 + k * 0.16), V(sx * 0.3, 0.38, -0.2 + k * 0.16)], 0.008, 4, 6), M.paint(0xd21f1f, 'gloss'));
  b.to(g); nb.to(g, true);
  return g;
}

function waterJet(c, lv) {
  const g = new THREE.Group(), b = new Bag(), black = M.black(), steel = M.steel();
  { const grate = new THREE.BoxGeometry(0.3, 0.05, 0.6); grate.translate(0, 0.0, -0.72); b.add(grate, black); // (half in the hull bottom)
    const pump = new THREE.CylinderGeometry(0.14, 0.12, 0.5, 14); pump.rotateX(Math.PI / 2); pump.translate(0, 0.1, -0.12); b.add(pump, steel);
    const plate = new THREE.BoxGeometry(0.4, 0.03, 0.35); plate.translate(0, -0.03, 0.14); b.add(plate, steel);
    const duct = new THREE.BoxGeometry(0.22, 0.14, 0.5); duct.translate(0, 0.03, -0.4); b.add(duct, black); }
  const nz = new THREE.Group(); nz.position.z = WJ.pivotZ;
  { const n = new Bag(), cone = new THREE.CylinderGeometry(0.075, 0.115, 0.3, 14); cone.rotateX(Math.PI / 2); cone.translate(0, WJ.nozzle[1], 0.12); n.add(cone, steel);
    const ring = new THREE.TorusGeometry(0.082, 0.014, 6, 16); ring.translate(0, WJ.nozzle[1], 0.27); n.add(ring, black); n.to(nz); }
  g.add(nz); b.to(g);
  const imp = new THREE.Group(); imp.position.set(0, 0.1, 0.12); g.add(imp); // (the impeller, hidden in the pump: spun so the sound follows)
  g.userData.strut = nz;
  return g;
}

MODELS.e_piston = (c, lv) => makePropEngine({ len: 1.1, radius: 0.5, propR: 0.95, blades: 2, color: c, lv });
MODELS.e_radial = (c, lv) => makePropEngine({ len: 1.6, radius: 0.75, propR: 1.6, blades: 3, color: c, radial: true, spinnerColor: c, lv });
MODELS.e_turboprop = (c, lv) => makePropEngine({ len: 2.6, radius: 0.55, propR: 1.7, blades: 4, color: c, lv });
MODELS.e_electric = (c, lv) => {
    const g = new THREE.Group();
    const duct = new THREE.Mesh(revolve([[-0.3, 0.42], [-0.25, 0.47], [0.3, 0.46], [0.5, 0.38]], { segs: 28 }), PM.skin(c)); g.add(duct);
    const di = new THREE.Mesh(revolve([[-0.3, 0.41], [0.5, 0.37]], { segs: 28 }), M.intake()); di.scale.x = -1; g.add(di);
    if (lv) { duct.geometry = shell(duct.geometry, 0.012); di.material = PM.duct(0x4e5258); } // detail: a duct wall with a rim, a lit liner inside
    const p = propeller(0.4, 6, null, lv); p.position.z = -0.05; g.add(p); g.userData.prop = p;
    if (lv) { electricMotorDetail(g, { r: 0.4, zFan: -0.05 }); return g; } // detail: twisted blades on a finned can motor in stator vanes, a spinner
    const hub = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), M.chrome()); hub.scale.z = 1.8; g.add(hub);
    return g;
  };

MODELS.e_jet_small = (c, lv) => jetEngine({ len: 2.2, radius: 0.38, color: c, lv });
MODELS.e_jet_ab = (c, lv) => jetEngine({ len: 4.2, radius: 0.55, color: c, ab: true, lv });
MODELS.e_turbofan = (c, lv) => jetEngine({ len: 4.0, radius: 1.15, color: c, fan: true, lv });
MODELS.e_rocket = (c, lv) => rocket({ len: 3.2, radius: 0.32, color: c, lv });
MODELS.c_motor = (c, lv) => (lv ? carEngineDetail(c) : carMotor({ color: c })); // detail: a real supercharged V8
MODELS.m_jet = (c, lv) => waterJet(c, lv);
