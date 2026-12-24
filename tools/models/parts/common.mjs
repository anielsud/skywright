// Shapes and helpers more than one kind of part uses. (index.mjs: how these become models.)
import * as THREE from 'three';
import { V, _fgc, ringLoft } from '../../../src/partDetail.js';
import { cap } from '../../../src/shapes.js';
import { _e, _q } from './cockpits.mjs';

// secs: [{ z, hw, top, bot, n }] nose first; n = squareness (2 = ellipse, 4+ = boxy). Linear between sections (add
// sections for soft transitions). uv: u along the length, v around; uv1 in metres for the panel skin.
export function superLoft(secs, segs = 40, capsOut = false) {
  const pos = [], uv = [], uv1 = [], idx = [], row = segs + 1, z0 = secs[0].z, z1 = secs.at(-1).z;
  const se = (t, n) => Math.sign(t) * Math.abs(t) ** (2 / n);
  for (const s of secs) {
    let arc = 0, prev = null;
    for (let i = 0; i <= segs; i++) {
      const th = (i / segs) * Math.PI * 2, mid = (s.top + s.bot) / 2, hh = (s.top - s.bot) / 2;
      const x = s.hw * se(Math.sin(th), s.n || 3), y = mid + hh * se(Math.cos(th), s.n || 3);
      if (prev) arc += Math.hypot(x - prev[0], y - prev[1]); prev = [x, y];
      pos.push(x, y, s.z); uv.push((s.z - z0) / (z1 - z0), i / segs); uv1.push(s.z, arc);
    }
  }
  for (let j = 0; j < secs.length - 1; j++) for (let i = 0; i < segs; i++) {
    const a = j * row + i, b = (j + 1) * row + i, c = (j + 1) * row + i + 1, d = j * row + i + 1;
    idx.push(a, b, c, a, c, d);
  }
  const nSide = idx.length;
  for (const [j, front] of [[0, true], [secs.length - 1, false]]) { // caps
    const s = secs[j], ci = pos.length / 3; pos.push(0, (s.top + s.bot) / 2, s.z); uv.push(front ? 0 : 1, 0.5); uv1.push(s.z, 0);
    for (let i = 0; i < segs; i++) { const a = j * row + i, b = j * row + i + 1; front ? idx.push(ci, b, a) : idx.push(ci, a, b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2));
  g.setIndex(idx); g.computeVertexNormals();
  // winding: make sure the first quad faces away from the axis
  const p = g.attributes.position, n = g.attributes.normal, k = Math.floor(segs / 4) + row; // a vertex on the right side
  if (n.getX(k) * p.getX(k) < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
  // The caps above face into the body (culled: you looked through the nose and tail into the hollow tub). The plain part
  // keeps them (its volume centroid is a physics input); detail builds pass capsOut and get them facing out.
  if (capsOut) {
    const P = g.attributes.position, v = (i) => new THREE.Vector3().fromBufferAttribute(P, i), half = (idx.length - nSide) / 2;
    for (let i = nSide; i < idx.length; i += 3) {
      const nz = v(idx[i + 1]).sub(v(idx[i])).cross(v(idx[i + 2]).sub(v(idx[i]))).z, front = i < nSide + half;
      if (front ? nz > 0 : nz < 0) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    }
    g.setIndex(idx); g.computeVertexNormals();
  }
  return g;
}

export const mx = (p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) => new THREE.Matrix4().compose(V(...p), _q.setFromEuler(_e.set(...r)), V(...s));

// soften a list of sections: insert midpoints blended with neighbours (cheap Chaikin pass on every parameter)
export function chaikin(secs, passes = 2) {
  let s = secs;
  for (let k = 0; k < passes; k++) {
    const o = [s[0]];
    for (let i = 0; i < s.length - 1; i++) {
      const a = s[i], b = s[i + 1], mix = (t) => Object.fromEntries(Object.keys(a).map((key) => [key, a[key] + (b[key] - a[key]) * t]));
      o.push(mix(0.25), mix(0.75));
    }
    o.push(s.at(-1)); s = o;
  }
  return s;
}

// Close every hole of a surface with a fan from the hole's centre (end caps of blades, tubes, lofts). Winding follows
// the surface, so the caps face out. Keeps the attribute set (cap vertices copy the rim's uv/uv1).
export function capHoles(geo) { return cap(geo); }

// A nose's section along it, for the seam's seam with the tube behind: [the middle's height, half its width, half its height] at 1,025 places from z0 to z1.
export function tubeOfSections(z0, z1, sec) { const secs = new Float64Array(3 * 1025); for (let i = 0; i <= 1024; i++) secs.set(sec(z0 + (z1 - z0) * (i / 1024)), i * 3); return { z0, z1, secs }; }

export const fighterGlassR = (z) => { if (z <= _fgc[0].x || z >= _fgc.at(-1).x) return 0; for (let i = 1; i < _fgc.length; i++) if (_fgc[i].x >= z) { const a = _fgc[i - 1], b = _fgc[i]; return Math.max(0, a.y + (b.y - a.y) * ((z - a.x) / (b.x - a.x || 1))); } return 0; };

// A seat may declare what's round it (seat.obstacles, in part coordinates like the seat itself), and the posture solve
// keeps the body clear of it (kern/folk/rig.h):
//   { plane: [nx, ny, nz], at: [x, y, z] }   the body stays on the side the normal points to (a floor, a wall)
//   { box: [cx, cy, cz], size: [sx, sy, sz], rot?: [rx, ry, rz] }   a solid box (a panel, a console; rot: Euler XYZ)
//   { capsule: [[ax, ay, az], [bx, by, bz]], r }   a solid rod (a column, a frame tube)
//   { inside: [[z, w, h, yc, n?, wb?], ...], ex?, ey?, below?, wBelow?, top? }   a space the body stays inside (a
//      canopy, a cab, a bubble), centred on x = 0: its cross-section at z (rows in z order, interpolated; no constraint
//      outside their range) is |x / w|^ex + |(y - yc) / h|^ey <= 1 (an ellipse by default; a row's n sets both
//      exponents; w = 0 closes it there). Below yc it goes on down as vertical walls (below: 'walls', the default, wb
//      apart or wBelow x as wide) or mirrors ('mirror': an ellipsoid); above `top` it is open (a well's walls stop at
//      the coaming).
//   { well: [ring, ring, ...] }   a well the body stays inside (a cockpit tub): rings of [x, y, z] points round its wall,
//      the top ring first, each with as many points (point k of each ring on one line down the wall). Inside it, at a
//      height, its section is the polygon through each line's point there (a line's top point above it: the wall goes
//      on straight up, as the canopy's skirt does); above every ring's top and below its bottom it is open.
// Each may also name the body parts it concerns (parts: any of head, torso, arms, hands, legs, feet; all by default), a
// margin (the clearance wanted, rig metres; 2 cm for the head, 1 cm otherwise) and a name (for clearance reports).
// A seat that declares obstacles also gets its own controls' levers as obstacles for the legs (stick, throttle, yoke
// column), from where the controls put them.
//
// They are made here from the geometry that is
// built: a box placed by matrix m (a panel), the glare shield's hood (a part-cylinder of radius r squashed to k in depth,
// an arc of +-arc about straight ahead, centred at (y, z), height hgt: the box round it), a canopy's sections sampled
// from sec(z) -> [w, h, yc] over z0..z1.
export function boxObstacle(name, m, size) { const p = V(), q = new THREE.Quaternion(), s = V(); m.decompose(p, q, s); return { name, box: p.toArray(), size, rot: new THREE.Euler().setFromQuaternion(q).toArray().slice(0, 3) }; }

export function hoodObstacle(name, r, k, arc, y, z, hgt) { const d = r * k * (1 - Math.cos(arc)); return { name, box: [0, y, z - r * k + d / 2], size: [2 * r * Math.sin(arc), hgt, d] }; }

export function insideRows(z0, z1, n, sec) { return Array.from({ length: n + 1 }, (_, i) => { const z = z0 + (z1 - z0) * (i / n); return [+z.toFixed(4), ...sec(z).map((v) => +v.toFixed(4))]; }); }

// small local copies of parts.js revolve helpers (parts.js imports this file)
export function smoothPts(pts, n) { return new THREE.SplineCurve(pts.map(([z, r]) => new THREE.Vector2(z, r))).getPoints(n).map((p) => [p.x, Math.max(0, p.y)]); }

export function revolveZ(prof, segs, sy) {
  const rings = prof.map(([z, r]) => { const ring = []; for (let i = 0; i < segs; i++) { const t = (i / segs) * Math.PI * 2; ring.push(V(Math.sin(t) * r, Math.cos(t) * r * sy, z)); } return ring; });
  return ringLoft(rings);
}
