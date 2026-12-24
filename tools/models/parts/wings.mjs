// Wings and tails. (index.mjs: how these become models.)
import * as THREE from 'three';
import { PARTS, airfoil, loft, revolve, smoothProfile } from '../../../src/parts.js';
import { M } from '../../../src/materials.js';
import { PM, lightGeometry } from '../../../src/planeMaterials.js';
import { V, Bag, bar, ringLoft } from '../../../src/partDetail.js';
import { cosmetic } from './kit.mjs';

export const MODELS = {};

/* Wing builder. Canonical: span along +X from origin, root mid-chord at origin, normal +Y.
   opts: span, root, tip, sweep (tip LE aft offset), dihedral deg, thick, camber,
   planform: 'taper'|'ellipse', strips: roles per third ['flap','aileron','aileron'] or 'ctrl', hinge (chord frac) */
function makeWing(o, color) {
  const g = new THREE.Group();
  const K = o.planform === 'ellipse' ? 10 : 4;
  const dih = THREE.MathUtils.degToRad(o.dihedral || 0);
  const chordAt = (s) => o.planform === 'ellipse' ? Math.max(o.tip, o.root * Math.sqrt(Math.max(0, 1 - s * s))) : o.root + (o.tip - o.root) * s;
  const leAt = (s) => o.planform === 'ellipse' ? -o.root / 2 + (o.root - chordAt(s)) * 0.25 + o.sweep * s : -o.root / 2 + o.sweep * s;
  const sec = (s) => ({ x: s * o.span * Math.cos(dih), y: s * o.span * Math.sin(dih), zLE: leAt(s), chord: chordAt(s) });
  const hinge = o.hinge ?? 0.72;
  const paint = PM.skin(color);
  const mainSecs = []; for (let k = 0; k <= K; k++) mainSecs.push(sec(k / K));
  const main = new THREE.Mesh(loft(mainSecs, 0, hinge, o.thick ?? 0.12, o.camber ?? 0.02), paint);
  g.add(main);
  const strips = o.strips || ['ctrl', 'ctrl', 'ctrl'];
  const NS = strips.length;
  const controls = [], surfaces = [];
  // detail builds: a visible hinge gap and small spanwise gaps between neighbouring surfaces (physics strips are unchanged)
  const lv = o.lv || 0, gapC = lv ? Math.min(0.015, 0.03 / o.root) : 0, gapS = lv ? Math.min(0.012, 0.025 / o.span) : 0;
  const area = (() => { let a = 0; for (let k = 0; k < 40; k++) a += chordAt((k + 0.5) / 40) * o.span / 40; return a; })();
  for (let si = 0; si < NS; si++) {
    const s0 = si / NS, s1 = (si + 1) / NS;
    const secs = []; const sub = Math.max(1, Math.round(K / NS));
    const a0 = s0 + (si > 0 && strips[si - 1] !== strips[si] ? gapS / 2 : 0), a1 = s1 - (si < NS - 1 && strips[si + 1] !== strips[si] ? gapS / 2 : 0); // a gap where the role changes
    for (let k = 0; k <= sub; k++) secs.push(sec(a0 + (a1 - a0) * (k / sub)));
    const role = strips[si];
    // hinge line in canonical coords
    const h0 = new THREE.Vector3(secs[0].x, secs[0].y, secs[0].zLE + hinge * secs[0].chord);
    const h1 = new THREE.Vector3(secs[secs.length - 1].x, secs[secs.length - 1].y, secs.at(-1).zLE + hinge * secs.at(-1).chord);
    const dir = h1.clone().sub(h0).normalize();
    const pivot = new THREE.Object3D(); pivot.position.copy(h0);
    pivot.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
    pivot.updateMatrix();
    const inv = pivot.matrix.clone().invert();
    const geo = loft(secs, lv ? hinge + gapC : hinge - 0.005, 1, o.thick ?? 0.12, o.camber ?? 0.02, 6);
    geo.applyMatrix4(inv);
    const hinged = new THREE.Object3D();
    const cm = new THREE.Mesh(geo, paint);
    hinged.add(cm); pivot.add(hinged); g.add(pivot);
    controls.push({ obj: hinged, strip: si, role, pivot, inv, secs });
    // physics strip: area, centre at quarter chord
    let sa = 0; for (let k = 0; k < 20; k++) sa += chordAt(s0 + (s1 - s0) * (k + 0.5) / 20) * o.span * (s1 - s0) / 20;
    const sm = (s0 + s1) / 2, cs = sec(sm);
    surfaces.push({
      pos: [cs.x, cs.y, cs.zLE + 0.25 * cs.chord], n: [-Math.sin(dih), Math.cos(dih), 0], f: [0, 0, -1], s: [Math.cos(dih), Math.sin(dih), 0],
      area: sa, role, chord: cs.chord,
    });
  }
  const ar = Math.max(2, (2 * o.span * o.span) / area);
  for (const s of surfaces) s.ar = o.ar || ar;
  g.userData.controls = controls;
  if (o.deco) wingDeco(g, o, sec, hinge);
  if (lv) wingDetail(g, o, sec, hinge, gapC, paint, controls);
  return { group: g, surfaces, area };
}

// Detail build of a wing: dark hinge coves, static wicks on the trailing edges and, on big wings (o.slats), leading-edge
// slats, upper-surface spoilers and flap-track fairings. Slats/spoilers are listed in userData for kern/build/motion.h to animate.
function wingDetail(g, o, sec, hinge, gapC, paint, controls) {
  const th = o.thick ?? 0.12, cam = o.camber ?? 0.02, { up } = airfoil(40, th, cam);
  const upAt = (x) => { for (let i = 1; i < up.length; i++) if (up[i][0] >= x) { const a = up[i - 1], b = up[i]; return a[1] + (b[1] - a[1]) * ((x - a[0]) / (b[0] - a[0] || 1)); } return up.at(-1)[1]; };
  const camAt = (x) => cam * 4 * x * (1 - x);
  const spanOf = (x) => x / (o.span * Math.cos(THREE.MathUtils.degToRad(o.dihedral || 0)) || 1);
  const at = (s, x, dy = 0) => { const c = sec(s); return V(c.x, c.y + (camAt(x) + dy) * c.chord, c.zLE + x * c.chord); };
  const cove = new Bag();
  for (const c of controls) {
    const sA = spanOf(c.secs[0].x), sB = spanOf(c.secs.at(-1).x);
    // cove: a dark ribbon on the camber line across the hinge gap
    const pos = [];
    for (const s of [sA, sB]) for (const x of [hinge - 0.004, hinge + gapC + 0.004]) pos.push(...at(s, x).toArray());
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cg.setIndex([0, 2, 1, 1, 2, 3]); cg.computeVertexNormals();
    cove.add(cg, M.intake());
    // static wicks: little rods off the trailing edge of ailerons, elevators and rudders
    if (c.role !== 'flap' && c.role !== 'fixed' && o.span > 1) for (const t of [0.35, 0.8]) {
      const te = at(sA + (sB - sA) * t, 0.995), w = new THREE.Mesh(bar(te, te.clone().add(V(0, 0, 0.11)), 0.008, 0.008, true, 4).applyMatrix4(c.inv), M.black());
      w.userData.near = true; c.obj.add(w);
    }
  }
  cove.to(g);
  if (!o.slats) return;
  const slats = [], spoilers = [];
  // slats: a skin cap over the leading edge (outboard of the inboard Krueger region), moving forward/down with the flaps
  for (const [sA, sB] of [[0.12, 0.54], [0.555, 0.97]]) {
    const secs = []; for (let k = 0; k <= 3; k++) { const c = sec(sA + (sB - sA) * k / 3), e = c.chord * 0.004; secs.push({ x: c.x, y: c.y, zLE: c.zLE - e, chord: c.chord * 1.008 }); }
    const piv = new THREE.Object3D(); piv.add(new THREE.Mesh(loft(secs, 0, 0.13, th * 1.03, cam, 8), paint)); g.add(piv);
    slats.push({ obj: piv, chord: sec((sA + sB) / 2).chord });
  }
  for (const c of controls) {
    if (c.role !== 'flap') continue;
    const sa = spanOf(c.secs[0].x), sb = spanOf(c.secs.at(-1).x);
    // spoilers: thin panels on the upper surface ahead of the flaps, hinged at their front edge
    for (let k = 0; k < 2; k++) {
      const pa = sa + (sb - sa) * (k / 2) + 0.004, pb = sa + (sb - sa) * ((k + 1) / 2) - 0.004, x0 = 0.6, x1 = hinge - 0.006, rings = [];
      for (const s of [pa, pb]) {
        const cs = sec(s), ring = [];
        for (let i = 0; i <= 4; i++) { const x = x0 + (x1 - x0) * (i / 4); ring.push(V(cs.x, cs.y + (upAt(x) + 0.003) * cs.chord, cs.zLE + x * cs.chord)); }
        for (let i = 4; i >= 0; i--) { const x = x0 + (x1 - x0) * (i / 4); ring.push(V(cs.x, cs.y + (upAt(x) - 0.006) * cs.chord, cs.zLE + x * cs.chord)); }
        rings.push(ring);
      }
      const pv = new THREE.Object3D(); pv.position.copy(rings[0][0]); pv.quaternion.setFromUnitVectors(V(1, 0, 0), rings[1][0].clone().sub(rings[0][0]).normalize()); pv.updateMatrix();
      const geo = ringLoft(rings, true, true); geo.applyMatrix4(pv.matrix.clone().invert());
      const hinged = new THREE.Object3D(); hinged.add(new THREE.Mesh(geo, paint)); pv.add(hinged); g.add(pv);
      spoilers.push({ obj: hinged });
    }
    // flap-track fairings: canoes under the wing that tilt down with the flap
    for (const t of [0.3, 0.75]) {
      const cs = sec(sa * (1 - t) + sb * t), L = cs.chord * 0.62, rr = cs.chord * 0.055;
      const prof = smoothProfile([[0, 0.01], [L * 0.15, rr * 0.8], [L * 0.45, rr], [L * 0.85, rr * 0.55], [L, 0.01]], 14);
      const cg = revolve(prof, { segs: 12, sx: 0.55 }); cg.translate(cs.x, cs.y + (camAt(0.7) - th * 0.45) * cs.chord - rr * 0.45, cs.zLE + cs.chord * 0.52);
      cg.applyMatrix4(c.inv); c.obj.add(new THREE.Mesh(cg, paint));
    }
  }
  g.userData.slats = slats; g.userData.spoilers = spoilers;
}

// Wingtip position light (main wings) or anti-collision beacon (fins), and a roundel on top of main wings.
function wingDeco(g, o, sec, hinge) {
  const t = sec(1), lg = new THREE.SphereGeometry(o.deco === 'fin' ? 0.045 : 0.055, 10, 8);
  lg.scale(1, 0.8, 2.2); lg.translate(t.x + 0.025, t.y, t.zLE + t.chord * 0.22); // baked in so its x sign tells the shader which side it is on
  const lm = cosmetic(new THREE.Mesh(lightGeometry(lg, o.deco === 'fin' ? 1 : 0), PM.light())); lm.userData.planeLight = true; g.add(lm);
  if (o.deco !== 'wing' || !o.roundel) return;
  // roundel: a small grid draped over the upper surface, a circle in real (planform) metres
  const { up } = airfoil(40, o.thick ?? 0.12, o.camber ?? 0.02);
  const upAt = (x) => { for (let i = 1; i < up.length; i++) if (up[i][0] >= x) { const a = up[i - 1], b = up[i]; return a[1] + (b[1] - a[1]) * ((x - a[0]) / (b[0] - a[0] || 1)); } return up.at(-1)[1]; };
  const dih = THREE.MathUtils.degToRad(o.dihedral || 0), sc = 0.76, c0 = sec(sc);
  const rate = Math.abs(sec(sc + 0.05).zLE - sec(sc - 0.05).zLE) / (0.1 * o.span); // LE sweep per metre of span
  const D = Math.min((hinge - 0.08) * sec(Math.min(1, sc + 0.1)).chord / (1 + rate), o.span * 0.36), xc = c0.x, zc = c0.zLE + c0.chord * hinge * 0.5;
  const N = 8, pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const x = xc + (i / N - 0.5) * D, z = zc + (j / N - 0.5) * D, s = sec(x / (o.span * Math.cos(dih)));
    const cx = THREE.MathUtils.clamp((z - s.zLE) / s.chord, 0.01, hinge - 0.01);
    pos.push(x, s.y + upAt(cx) * s.chord + 0.006, s.zLE + cx * s.chord); uv.push(j / N, i / N);
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j, b = a + N + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  rg.setIndex(idx); rg.computeVertexNormals();
  g.add(cosmetic(new THREE.Mesh(rg, PM.roundel())));
}

function fin(o, color, lv = 0) {
  // build as wing then rotate span(+X) to +Y
  const w = makeWing({ ...o, dihedral: 0, camber: 0, deco: 'fin', lv }, color);
  const holder = new THREE.Group(); w.group.rotation.z = Math.PI / 2; holder.add(w.group);
  holder.userData.controls = w.group.userData.controls;
  const rot = (v) => [-v[1], v[0], v[2]];
  for (const s of w.surfaces) { s.pos = rot(s.pos); s.n = rot(s.n); s.s = rot(s.s); s.f = rot(s.f); }
  return { group: holder, surfaces: w.surfaces, area: w.area };
}

for (const [id, p] of Object.entries(PARTS)) if (p.wing && id !== 't_allmove') MODELS[id] = (c, lv) => {
  const o = p.wing, w = p.attach === 'fin' ? fin(o, c, lv) : makeWing(p.cat === 'wing' ? { ...o, deco: 'wing', lv } : { ...o, lv }, c); w.group.userData.surfaces = w.surfaces; return w.group;
};
