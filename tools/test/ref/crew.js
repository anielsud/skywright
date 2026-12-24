// The crew's rig as it was in JavaScript (src/crew.js), before kern/crew.h: the reference for tools/test/crewk.js
import * as THREE from 'three';
import { body, person, handModel, bodyDims, armRest, spinePose, headSize, limbRadii, segmentOf, frame } from '../../../src/body.js';
// The torso's surface in its rig bones' local frames (as poseBody places it): { hips: [Vector3], spine: [Vector3] }.
// The rig uses it to sit the body in a seat: the buttocks on the cushion, the back against the seat back.
const torsoCache = new Map();
function torsoPoints(DIM, SP = null, S = body(), scale = 1.07) {
  if (!S) return null; const key = S.id + '|' + scale + '|' + DIM.spine + '|' + (SP ? SP.key : ''); if (torsoCache.has(key)) return torsoCache.get(key); if (torsoCache.size > 60) torsoCache.clear();
  const { bones: SB, byName: N } = S, J = (n) => SB[N[n]].h.clone().multiplyScalar(scale), FRONT = V(0, 0, -1);
  const hipC = J('upperleg01.L').add(J('upperleg01.R')).multiplyScalar(0.5), neckB = J('neck01'), up = neckB.clone().sub(hipC);
  const Lh = frame(hipC, up, FRONT).invert();
  const Ls = new THREE.Matrix4().makeScale(1, DIM.spine / (up.length() - 0.03), 1).multiply(frame(hipC.clone().add(V(0, 0.03, 0)), up, FRONT).invert());
  const segOf = SB.map((b) => segmentOf(b.name)), out = { hips: [], spine: [] };
  for (let i = 0; i < S.n; i++) {
    let wh = 0, ws = 0; for (let k = 0; k < 4; k++) { const w = S.bw[i * 4 + k], g = segOf[S.bi[i * 4 + k]]; if (g === 'hips') wh += w; else if (g === 'spine') ws += w; }
    if (wh + ws < 200) continue; // (mostly torso)
    const v = V(S.pos[i * 3], S.pos[i * 3 + 1], S.pos[i * 3 + 2]).multiplyScalar(scale);
    if (wh >= ws) out.hips.push(v.applyMatrix4(Lh)); else { const bm = SP && SP.boneM[S.bi[i * 4]]; if (bm) v.applyMatrix4(bm); out.spine.push(v.applyMatrix4(Ls)); }
  }
  torsoCache.set(key, out); return out;
}

const GAIT = await fetch(new URL('../../../assets/people/gait.json', import.meta.url)).then((r) => (r.ok ? r.json() : null)).then((g) => {
  if (!g) return null;
  const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]), clips = {};
  for (const [k, c] of Object.entries(g.clips)) clips[k] = { stride: c.stride, speed: c.speed, frames: c.frames.map((f) => Object.fromEntries(Object.entries(f).map(([n, v]) => [n, V3(v)]))) };
  // standing still: the walk's average stance for the body, straight legs, the arms hanging (and the feet flat: the
  // walk's foot direction at its flattest)
  const W = clips.walk.frames, mean = (k) => W.reduce((a, f) => a.add(f[k]), new THREE.Vector3()).normalize();
  const flat = (k) => W.reduce((a, f) => (Math.abs(f[k].y) < Math.abs(a.y) ? f[k] : a), W[0][k]).clone().setX(0).normalize();
  const rest = { hips: new THREE.Vector3(0, W.reduce((a, f) => a + f.hips.y, 0) / W.length, 0), hipAx: new THREE.Vector3(1, 0, 0), shAx: new THREE.Vector3(1, 0, 0), spine: mean('spine').setX(0).normalize(), head: mean('head').setX(0).normalize(),
    thighR: new THREE.Vector3(0.02, -1, 0).normalize(), shinR: new THREE.Vector3(0.02, -1, 0.02).normalize(), footR: flat('footR'), uArmR: mean('uArmR'), fArmR: mean('fArmR'),
    thighL: new THREE.Vector3(-0.02, -1, 0).normalize(), shinL: new THREE.Vector3(-0.02, -1, 0.02).normalize(), footL: flat('footL'), uArmL: mean('uArmL'), fArmL: mean('fArmL') };
  rest.uArmR.set(Math.max(0.06, rest.uArmR.x), rest.uArmR.y, rest.uArmR.z * 0.3).normalize(); rest.uArmL.set(Math.min(-0.06, rest.uArmL.x), rest.uArmL.y, rest.uArmL.z * 0.3).normalize();
  return { n: g.n, clips, rest };
}).catch(() => null);
// how much of the stride a speed (m/s) shows: go (0 standing .. 1 walking), run (0 walk .. 1 run)
export const gaitMix = (sp) => ({ go: clamp(sp / 0.9, 0, 1), run: clamp((sp - 2.2) / 1.6, 0, 1) });
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const PEOPLE = [
  { anc: [0.1, 0.2, 0.7], male: 0.95, age: 0.12, muscle: 0.25, weight: 0.15, height: 0.25 },
  { anc: [0.15, 0.55, 0.3], male: 0.04, age: 0.05, muscle: 0.0, weight: -0.25, height: -0.45 },
  { anc: [0.85, 0.05, 0.1], male: 0.92, age: 0.28, muscle: 0.4, weight: 0.45, height: 0.45 },
  { anc: [0.0, 0.1, 0.9], male: 0.06, age: 0.18, muscle: 0.1, weight: 0.1, height: -0.1 },
];
function helmetRadii(HR) { return [HR[0] + 0.022, HR[1] + 0.028, HR[2] + 0.024]; }
const B = { hips: 0, spine: 1, head: 2, uArmR: 3, fArmR: 4, uArmL: 5, fArmL: 6, thighR: 7, shinR: 8, thighL: 9, shinL: 10, ctlA: 11, ctlB: 12, pedR: 13, pedL: 14, ctlC: 15, handR: 16, handL: 17 };
const NB = 18;
const DIM = { lean: 0.2, spine: 0.5, shoulderW: 0.19, shoulderUp: 0.44, upper: 0.29, fore: 0.27, hand: 0.05, hipW: 0.1, thigh: 0.45, shin: 0.43, ankle: 0.07 };

// Where the controls are, per control kind (rig space, scale 1). Each returns the rest transforms of its bones and
// how to pose them from the inputs.
const CTL = {
  stick: { // centre stick between the knees, throttle on the left console
    stickBase: V(0, -0.1, -0.44), stickLen: 0.36, thrBase: V(-0.3, 0.06, -0.12), thrLen: 0.17,
  },
  cyclic: { // helicopter: cyclic between the knees, collective lever beside the seat (raised with the throttle)
    stickBase: V(0, -0.12, -0.42), stickLen: 0.42, collBase: V(-0.27, 0.02, 0.1), collLen: 0.42,
  },
  yoke: { colBase: V(0, -0.3, -0.62), colLen: 0.62, yokeR: 0.15 },
  wheel: { col: V(0, 0.28, -0.52), tilt: 0.42, wheelR: 0.19, spokes: [Math.PI / 2, Math.PI * 1.18, Math.PI * 1.82] }, // (spoke angles from 3 o'clock, anticlockwise)
  bars: {}, // a motorbike: hands on the fork's grips (given every frame), feet on the pegs, the body leans and tucks
  none: {},
};

const REACH_SH = 0.07; // (how far a shoulder comes forward to reach a grip: protraction, metres)
const _footInShin = (() => { const Y = new THREE.Vector3(0, 0.3, -0.95).normalize(), Z = new THREE.Vector3(0, -0.95, -0.3).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(Y, Z), Y, Z)); })(); // (a foot's frame in its shin's: toes forward and a little down, the top of the foot up)
const _swQ = new THREE.Quaternion(), _swR = new THREE.Quaternion(), _swE = new THREE.Euler(), _swP = new THREE.Vector3(), _hY = new THREE.Vector3();
function ikTwo(S, T, a, b, pole, outE, outP = null) {
  const d = T.clone().sub(S), L = clamp(d.length(), Math.abs(a - b) + 1e-3, a + b - 1e-3); d.normalize();
  const x = (a * a - b * b + L * L) / (2 * L), y = Math.sqrt(Math.max(0, a * a - x * x));
  const p = pole.clone().addScaledVector(d, -pole.dot(d)); if (p.lengthSq() < 1e-8) p.set(0, -1, 0); p.normalize();
  if (outP) outP.copy(p);
  return outE.copy(S).addScaledVector(d, x).addScaledVector(p, y);
}

// ---------- cockpit obstacles ----------
// A seat may declare what's round it (seat.obstacles, in part coordinates like the seat itself), and the posture solve
// keeps the body clear of it (postureCost: head, torso, legs and feet; comfortArm: the arms, per candidate):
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
function prepObstacle(d) {
  if (d.k) return d;
  const o = { name: d.name || '', parts: d.parts || null, margin: d.margin };
  if (d.plane) { o.k = 'plane'; o.n = V(...d.plane).normalize(); o.d = o.n.dot(V(...d.at)); }
  else if (d.box) { o.k = 'box'; o.c = V(...d.box); o.h = V(...d.size).multiplyScalar(0.5); const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(d.rot || [0, 0, 0]))); o.ax = [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)].map((a) => a.applyQuaternion(q)); }
  else if (d.capsule) { o.k = 'cap'; o.a = V(...d.capsule[0]); o.b = V(...d.capsule[1]); o.r = d.r || 0; }
  else if (d.well) { o.k = 'well'; o.rings = d.well; o.y0 = Math.min(...d.well.at(-1).map((p) => p[1])); o.y1 = Math.max(...d.well[0].map((p) => p[1])); o.xz = new Float64Array(d.well[0].length * 2);
    const R0 = d.well[0], n = R0.length; o.cx = R0.reduce((a, p) => a + p[0], 0) / n; o.cz = R0.reduce((a, p) => a + p[2], 0) / n; o.ang = R0.map((p) => Math.atan2(p[0] - o.cx, p[2] - o.cz)); o.bx = Float64Array.from(o.ang, Math.sin); o.bz = Float64Array.from(o.ang, Math.cos); }
  else if (d.inside) { o.k = 'tube'; o.rows = d.inside; o.ex = d.ex ?? 2; o.ey = d.ey ?? 2; o.below = d.below || 'walls'; o.wBelow = d.wBelow ?? 1; o.top = d.top ?? Infinity; }
  return o;
}
// a tube's cross-section at z: [w, h, yc, n, wb] (null outside its rows; one shared array, read it at once)
const _sec = [0, 0, 0, null, null];
function tubeSection(o, z) {
  const R = o.rows, n = R.length; if (z < R[0][0] || z > R[n - 1][0]) return null;
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (R[m][0] < z) lo = m; else hi = m; } // (rows in z order)
  const a = R[lo], b = R[hi], t = (z - a[0]) / (b[0] - a[0] || 1), f = (k) => (a[k] ?? 0) + ((b[k] ?? 0) - (a[k] ?? 0)) * t;
  _sec[0] = f(1); _sec[1] = f(2); _sec[2] = f(3); _sec[3] = a[4] != null ? f(4) : null; _sec[4] = a[5] != null ? f(5) : null; return _sec;
}
// how far a point (x, y) is inside a section (negative: outside), to first order (exact for a circle, and near the edge)
function sectionClear(o, sec, x, y) {
  if (y > o.top) return Infinity;
  let [w, h, yc, n, wb] = sec, yy = y - yc; const ex = n ?? o.ex, ey = n ?? o.ey;
  if (yy < 0) { if (o.below === 'walls') { yy = 0; w = wb ?? w * o.wBelow; } else yy = -yy; }
  if (w < 1e-4 || h < 1e-4) return -Math.hypot(x, yy); // (closed here)
  const ax = Math.abs(x) / w, ay = yy / h, lim = Math.min(w, h);
  if (ex === 2 && ey === 2) { const G = Math.hypot(ax, ay); return G < 1e-6 ? lim : Math.min(lim, (1 - G) / Math.max(Math.hypot(ax / w, ay / h) / G, 1e-6)); } // (an ellipse)
  const F = ax ** ex + ay ** ey, m = (ex + ey) / 2;
  if (F < 1e-12) return lim;
  const k = F ** (1 / m - 1) / m, gx = (k * ex * ax ** (ex - 1)) / w, gy = (k * ey * ay ** (ey - 1)) / h;
  return Math.min(lim, (1 - F ** (1 / m)) / Math.max(Math.hypot(gx, gy), 1e-6));
}
// A sphere (centre c, radius r, part space) against an obstacle: the gap between them (negative: how deep it is in).
// A sphere inside a tube: its slices at z - r .. z + r, each a disc inside that z's section.
const _ov = V();
const SLICES = [0, -0.5, 0.5, -1, 1], SLICES3 = [0, -1, 1];
function obstacleClear(o, c, r, coarse = false) {
  if (o.k === 'plane') return o.n.dot(c) - o.d - r;
  if (o.k === 'box') {
    _ov.copy(c).sub(o.c); let out = 0, inn = -Infinity;
    for (let i = 0; i < 3; i++) { const q = Math.abs(_ov.dot(o.ax[i])) - o.h.getComponent(i); if (q > 0) out += q * q; inn = Math.max(inn, q); }
    return (out > 0 ? Math.sqrt(out) : inn) - r;
  }
  if (o.k === 'cap') {
    const abx = o.b.x - o.a.x, aby = o.b.y - o.a.y, abz = o.b.z - o.a.z, L2 = abx * abx + aby * aby + abz * abz || 1;
    const t = clamp(((c.x - o.a.x) * abx + (c.y - o.a.y) * aby + (c.z - o.a.z) * abz) / L2, 0, 1);
    return Math.hypot(c.x - o.a.x - abx * t, c.y - o.a.y - aby * t, c.z - o.a.z - abz * t) - o.r - r;
  }
  if (o.k === 'well') return wellClear(o, c, r);
  let best = Infinity;
  for (const f of coarse ? SLICES3 : SLICES) { const sec = tubeSection(o, c.z + f * r); if (sec) best = Math.min(best, sectionClear(o, sec, c.x, c.y) - r * Math.sqrt(1 - f * f)); }
  return best;
}
// A sphere in a well: its centre's height's section (each wall line's point there), the distance to the polygon's edges
// (negative outside it) less the radius
const _wellKs = new Int32Array(9);
function wellClear(o, c, r) {
  if (c.y > o.y1 || c.y < o.y0) return Infinity;
  const R = o.rings, n = R[0].length, xz = o.xz, col = (k) => { // wall line k's point at the centre's height
    let x = R[0][k][0], z = R[0][k][2];
    if (c.y < R[0][k][1]) for (let j = 1; j < R.length; j++) { const a = R[j - 1][k], b = R[j][k]; if (c.y >= b[1] || j === R.length - 1) { const t = clamp((a[1] - c.y) / (a[1] - b[1] || 1), 0, 1); x = a[0] + (b[0] - a[0]) * t; z = a[2] + (b[2] - a[2]) * t; break; } }
    xz[k * 2] = x; xz[k * 2 + 1] = z;
  };
  // only the wall near the point's bearing from the well's middle (the section is near enough star-shaped round it): the
  // nearest edge is among them, and whether the point is inside is which side of the edge it crosses
  // (the nearest bearing: the wall line whose direction from the middle has the largest dot product with the point's)
  const qx = c.x - o.cx, qz = c.z - o.cz; let k0 = 0, best = -Infinity;
  for (let k = 0; k < n; k++) { const d = o.bx[k] * qx + o.bz[k] * qz; if (d > best) { best = d; k0 = k; } }
  const W = Math.min(4, n >> 1), ks = _wellKs; let nk = 0; for (let i = -W; i <= W; i++) { const k = (k0 + i + n) % n; ks[nk++] = k; col(k); }
  let d2 = Infinity, inside = true;
  for (let i = 1; i < nk; i++) {
    const ja = ks[i - 1], jb = ks[i], ax = xz[ja * 2], az = xz[ja * 2 + 1], ex = xz[jb * 2] - ax, ez = xz[jb * 2 + 1] - az;
    const t = clamp(((c.x - ax) * ex + (c.z - az) * ez) / (ex * ex + ez * ez || 1), 0, 1), dx = c.x - ax - ex * t, dz = c.z - az - ez * t, dd = dx * dx + dz * dz;
    if (dd < d2) { d2 = dd; inside = (ex * (c.z - az) - ez * (c.x - ax)) * (ex * (o.cz - az) - ez * (o.cx - ax)) >= 0; } // (on the middle's side of it)
  }
  return (inside ? 1 : -1) * Math.sqrt(d2) - r;
}
// The seat's obstacles, prepared once per rig: part space, with the rig -> part transform (seat point, figure scale,
// the seat's turn) and the controls' levers added. null when the seat declares none.
function seatObstaclesOf(rig) {
  if (rig._obs !== undefined) return rig._obs;
  const d = rig.opts.seat?.obstacles; if (!d?.list?.length) return (rig._obs = null);
  const X = { p: V(...d.p), s: d.s, q: d.q ? new THREE.Quaternion().fromArray(d.q) : new THREE.Quaternion(), list: d.list.map(prepObstacle) };
  X.toPart = (c, out = V()) => out.copy(c).multiplyScalar(X.s).applyQuaternion(X.q).add(X.p);
  const C = rig.C, lever = (name, a, b, r) => X.list.push({ k: 'cap', name, parts: ['legs'], a: X.toPart(a), b: X.toPart(b), r: r * X.s });
  if (C.stickBase && (rig.ctl === 'stick' || rig.ctl === 'cyclic')) lever('stick', C.stickBase, C.stickBase.clone().add(V(0, C.stickLen, 0)), 0.022);
  if (C.thrBase && rig.ctl === 'stick') lever('throttle', C.thrBase, V(0, C.thrLen, 0).applyEuler(new THREE.Euler(-0.55 + 0.4 * 1.1, 0, 0)).add(C.thrBase), 0.02);
  if (C.colBase && rig.ctl === 'yoke') lever('column', C.colBase, V(0, C.colLen, 0).applyEuler(new THREE.Euler(0.42, 0, 0)).add(C.colBase), 0.035);
  // an obstacle the body (as first posed: the relaxed start, or a cached solve) is already deep in is one this person
  // can't get clear of by sitting differently (a resized cockpit buried in its body): it is left out, rather than the
  // posture contorting against it
  const P = V(); for (const sp of bodySpheres(rig, rig.floorY != null ? POSE_OBST : POSE_OBST_PEDALS)) { X.toPart(sp.c, P); for (const o of X.list) if (!o.parts || o.parts.includes(sp.g)) if (obstacleClear(o, P, sp.r * X.s) / X.s < -DEEP_IN) o.skip = true; }
  X.list = X.list.filter((o) => !o.skip);
  return (rig._obs = X.list.length ? X : null);
}
// The posed body as spheres (rig space), by part: the head (measured, or the helmet's shell), the torso (its measured
// cross-sections), each arm, hand, thigh, shin and foot as a capsule round its bone (measured thickness plus clothing).
function bodySpheres(rig, groups) {
  const p = rig.p, q = rig.q, D = rig.D, o = rig.o, out = [], want = (g) => !groups || groups.includes(g);
  const M = (rig._bodyM ||= { head: rig.body ? headSize(rig.body) : null, limb: rig.body ? limbRadii(rig.body) : null });
  const pad = o.vest ? 0.02 : o.tee || o.shirt ? 0.004 : 0.01, LR = M.limb || LIMB0;
  const seg = (g, name, a, b, r) => { const n = Math.max(2, Math.ceil(a.distanceTo(b) / r) + 1); for (let i = 0; i < n; i++) out.push({ g, name, c: a.clone().lerp(b, i / (n - 1)), r }); };
  const limb = (g, name, i, a, b, L) => { const d = V(L.off[0], 0, L.off[1]).applyQuaternion(q[i]); seg(g, name, a.clone().add(d), b.clone().add(d), L.r + pad); }; // (round the flesh's middle, off the bone)
  if (want('head')) {
    const helm = o.head === 'helmet' || o.head === 'fullface' || o.head === 'bubble', big = o.head === 'bubble' ? 1.18 : 1;
    const hc = M.head ? M.head.centre : V(0, 0.135, -0.01), r = helm ? (M.head && o.head !== 'bubble' ? (helmetRadii([M.head.radii.x, M.head.radii.y, M.head.radii.z])[1] + helmetRadii([M.head.radii.x, M.head.radii.y, M.head.radii.z])[2]) / 2 : 0.14 * big) : M.head ? (M.head.radii.y + M.head.radii.z) / 2 + 0.01 : 0.115;
    out.push({ g: 'head', name: 'head', c: hc.clone().applyQuaternion(q[B.head]).add(p[B.head]), r });
  }
  if (want('torso') && rig.torsoEll) rig.torsoEll.forEach((e, i) => { if (i % 2) return;
    const r = e.rz; for (const sx of [-1, 0, 1]) out.push({ g: 'torso', name: 'torso', c: V(e.cx + sx * Math.max(0, e.rx - r), e.y, e.cz).applyQuaternion(q[B.spine]).add(p[B.spine]), r }); });
  for (const [k, uA, fA, hA, th, sh] of [['R', B.uArmR, B.fArmR, B.handR, B.thighR, B.shinR], ['L', B.uArmL, B.fArmL, B.handL, B.thighL, B.shinL]]) {
    if (want('arms')) { limb('arms', 'uArm' + k, uA, p[uA], p[fA], LR.uArm); limb('arms', 'fArm' + k, fA, p[fA], p[hA], LR.fArm); }
    if (want('hands')) seg('hands', 'hand' + k, p[hA], V(0, 0.09, 0).applyQuaternion(q[hA]).add(p[hA]), 0.032);
    const ankle = V(0, D.shin, 0).applyQuaternion(q[sh]).add(p[sh]);
    if (want('legs')) { limb('legs', 'thigh' + k, th, p[th], p[sh], LR.thigh); limb('legs', 'shin' + k, sh, p[sh], ankle, LR.shin); }
    if (want('feet')) { // the measured foot (heel to toe, along the sole) in its shoe: flat on a floor (poseBody levels it), else square to the shin as it stands (the shin bone's frame: +Y down it, -Z forward)
      const F = LR.foot || { toe: -0.19, heel: 0.05, sole: 0.07, r: 0.045 }, shoe = o.bigBoots ? 0.04 : 0.025, r = F.r + shoe, h = r - F.sole - shoe; // (a shoe's sole and toe box: a couple of centimetres round the foot)
      const at = (z) => (rig.floorY == null ? V(0, D.shin - h, z).applyQuaternion(q[sh]).add(p[sh]) : ankle.clone().add(V(0, h, z)));
      seg('feet', 'foot' + k, at(F.heel + shoe - r), at(F.toe - shoe + r), r); }
  }
  return out;
}
// The obstacles' cost for the posed body's parts in `groups`: each sphere closer than the margin to an obstacle, by the
// square of how much closer (in centimetres, x4: the wheel rim's `hit` term's scale).
const LIMB0 = { uArm: { r: 0.045, off: [0, 0] }, fArm: { r: 0.038, off: [0, 0] }, thigh: { r: 0.075, off: [0, 0] }, shin: { r: 0.05, off: [0, 0] } }; // (the procedural figure's)
const DEEP_IN = 0.06; // (rig metres: deeper than this in an obstacle at the start, it's out of reach; see seatObstaclesOf)
const HEAD_MARGIN = 0.02; // (the head: 2 cm, a helmet's or a head's own size is only near enough a sphere)
// (the arms: comfortArm, per candidate; the feet only when they stand on a floor: on pedals they're where the pedals are)
const POSE_OBST = ['head', 'torso', 'legs', 'feet'], POSE_OBST_PEDALS = ['head', 'torso', 'legs'];
function obstacleCost(rig, groups = rig.floorY != null ? POSE_OBST : POSE_OBST_PEDALS) {
  const X = seatObstaclesOf(rig); if (!X) return 0;
  let c = 0; const P = V();
  for (const sp of bodySpheres(rig, groups)) { X.toPart(sp.c, P);
    for (const o of X.list) { if (o.parts && !o.parts.includes(sp.g)) continue; const m = o.margin ?? (sp.g === 'head' ? HEAD_MARGIN : 0.01), cl = obstacleClear(o, P, sp.r * X.s) / X.s; if (cl < m) c += ((m - cl) / 0.01) ** 2 * 4; } }
  return c;
}
// For comfortArm: the obstacles an arm from shoulder S could reach (null if none), then each candidate's cost (the elbow,
// the middle of the upper arm and of the forearm, as spheres of the measured arm's thickness). Refining round the last
// answer (every frame, and through the posture solve) the elbow moves a few centimetres at most: only the obstacles
// within 15 cm of where the arm was are tested.
function armObstacles(rig, S, k) {
  const X = seatObstaclesOf(rig); if (!X) return null;
  const LR = (rig._bodyM ||= { head: rig.body ? headSize(rig.body) : null, limb: rig.body ? limbRadii(rig.body) : null }).limb || LIMB0, pad = rig.o.vest ? 0.02 : rig.o.tee || rig.o.shirt ? 0.004 : 0.01;
  // (round the bones: the arms' flesh is near enough centred on them, and the candidate's bone frames aren't built yet)
  const rU = LR.uArm.r + Math.hypot(...LR.uArm.off) + pad, rF = LR.fArm.r + Math.hypot(...LR.fArm.off) + pad;
  const P = X.toPart(S), reach = (rig.D.upper + rig.D.fore + 0.1) * X.s, el = rig.armSol?.[k] && rig.p[k === 'R' ? B.fArmR : B.fArmL];
  const E = el && X.toPart(el), F = el && X.toPart(el.clone().lerp(rig.p[k === 'R' ? B.handR : B.handL], 0.5));
  const list = X.list.filter((o) => (!o.parts || o.parts.includes('arms')) && (el ? Math.min(obstacleClear(o, E, rU * X.s), obstacleClear(o, F, rF * X.s)) < 0.15 * X.s : o.k === 'tube' || o.k === 'well' || obstacleClear(o, P, 0) < reach));
  // (the middle of the upper arm only where an obstacle is near the shoulder: the elbow and the forearm usually decide)
  return list.length ? { X, list, rU: rU * X.s, rF: rF * X.s, P: V(), A: V(), to: 3, from: list.some((o) => obstacleClear(o, P, 0) < (rig.D.upper * 0.5 + rU + 0.05) * X.s) ? 0 : 1 } : null;
}
function armObstacleCost(OB, S, E, W) {
  if (!OB) return 0;
  const { X, list, P, A } = OB; let c = 0;
  for (let i = OB.from; i < OB.to; i++) {
    X.toPart(i === 0 ? A.copy(S).lerp(E, 0.5) : i === 1 ? A.copy(E) : A.copy(E).lerp(W, 0.5), P); const r = i === 2 ? OB.rF : OB.rU;
    for (const o of list) { const m = o.margin ?? 0.01, cl = obstacleClear(o, P, r, true) / X.s; if (cl < m) c += ((m - cl) / 0.01) ** 2 * 4; }
  }
  return c;
}
// Clearances of the posed body (every part, the hands too) from the seat's obstacles: per body part, the smallest gap
// (rig metres; negative: in it) and the obstacle it's to. For checking a cockpit's fit (tools, debug views).
export function crewClearance(rig) {
  const X = seatObstaclesOf(rig); if (!X) return null;
  const out = {}, P = V();
  for (const sp of bodySpheres(rig, null)) { X.toPart(sp.c, P);
    for (const o of X.list) { if (o.parts && !o.parts.includes(sp.g)) continue; const cl = obstacleClear(o, P, sp.r * X.s) / X.s; if (!out[sp.name] || cl < out[sp.name].clear) out[sp.name] = { clear: +cl.toFixed(4), to: o.name || o.k }; } }
  return out;
}
// The prepared obstacles and the body spheres (for drawing them: part space, and rig space)
export function crewObstacles(rig) { const X = seatObstaclesOf(rig); return X && { ...X, spheres: bodySpheres(rig, null) }; }

// ---------- riders ('bars' seats): the vehicle's geometry round the rider (rig space; see rideGeometry) ----------
// Bodywork is given as superLoft sections { z, hw, top, bot, n, cx? } (z ascending, linear between sections), the way
// the vehicle lofts it. loftAt: the section at z (null outside the loft).
function loftAt(secs, z) {
  if (!secs?.length || z < secs[0].z || z > secs.at(-1).z) return null;
  let i = 0; while (i < secs.length - 2 && z > secs[i + 1].z) i++;
  const a = secs[i], b = secs[i + 1] || a, t = b.z > a.z ? (z - a.z) / (b.z - a.z) : 0, L = (k, d = 0) => (a[k] ?? d) + ((b[k] ?? d) - (a[k] ?? d)) * t;
  return { hw: L('hw'), top: L('top'), bot: L('bot'), n: L('n', 3), cx: L('cx') };
}
// how deep a ball (centre P, radius r) is inside a loft (0: outside)
function loftDepth(secs, P, r) {
  const s = loftAt(secs, P.z); if (!s) return 0;
  const hw = s.hw + r, hh = (s.top - s.bot) / 2 + r, mid = (s.top + s.bot) / 2;
  const qd = Math.abs(P.x - s.cx) / hw, qy = Math.abs(P.y - mid) / hh; if (qd >= 1 || qy >= 1) return 0;
  const m = (qd ** s.n + qy ** s.n) ** (1 / s.n); return m < 1 ? (1 - m) * Math.min(hw, hh) : 0;
}
// the gap between a ball (a knee) and a loft's side (negative: pressed in), and the loft's half-width there; beside the
// loft's side (within its height) the gap is horizontal, above or below it the distance to its top or bottom edge
function loftGap(secs, P, r) {
  const s = loftAt(secs, P.z); if (!s) return null;
  const hh = (s.top - s.bot) / 2, mid = (s.top + s.bot) / 2, dy = Math.abs(P.y - mid), dx = Math.abs(P.x - s.cx);
  if (dy < hh) { const w = s.hw * Math.max(0, 1 - (dy / hh) ** s.n) ** (1 / s.n); return { gap: dx - r - w, w }; }
  return { gap: Math.hypot(Math.max(0, dx - s.hw * 0.7), dy - hh) - r, w: 0 };
}
// the cushion's top at z, a little off its centre line (where the seat bones bear)
function saddleTop(secs, z, x0 = 0.06) {
  const s = loftAt(secs, clamp(z, secs[0].z, secs.at(-1).z)), hh = (s.top - s.bot) / 2, mid = (s.top + s.bot) / 2;
  return mid + hh * Math.max(0, 1 - Math.min(1, x0 / s.hw) ** s.n) ** (1 / s.n);
}
const rideHitsCost = (h) => Object.values(h).reduce((c, d) => c + (d / 0.01) ** 2 * 4, 0); // (a centimetre into the bodywork costs as much as a joint well off its comfort)
const RIDES = new Map(); // (solved rider postures: person, vehicle geometry -> v)

// A gloved hand grips as a hand whose palm and fingers are thicker by the glove (t, metres): the bar sits that much
// further off the palm (the rig places the hand by G), and the fingers wrap a bar that much thicker (body.js curls them
// round rig.grips), so the glove's surface, not the skin under it, is what meets the bar.
function gloved(HM, t) { if (!HM || !t) return HM; const o = {}; for (const s of ['R', 'L']) o[s] = { ...HM[s], G: (r) => HM[s].G(r + t) }; return o; }
function glovedGrips(rig) { const t = rig.o.gloveT, g = rig.grips; if (!t || !g) return g; const o = {}; for (const s of ['R', 'L']) o[s] = g[s] && { ...g[s], r: g[s].r + t }; return o; }

// Solved postures: person, seat and controls -> v (the seat's and controls' geometry is in the key). Solving one takes a
// second or two on a tablet, so they're kept: the deploy solves every stock vehicle's crew (tools/bake/boot.py ->
// assets/boot/postures.json), and each device keeps what it solved itself in localStorage. Both are only used while
// the solver is the same (SOLVER, a hash of its code and the people's meshes, stamped by the deploy).
const POSTURES = new Map(), keepPostures = () => {};
const LAST = new Map(), REFIT_K = 0.01; let REFIT = false; export const refitStats = { kept: 0, worse: 0, solved: 0 };
export const setRefit = (on) => { REFIT = !!on; };
const ADJ_KEYS = ['pedZ', 'pedY', 'seatZ', 'seatY']; // (what a vehicle may declare adjustable: Rig.adjustVars)
export class Rig {
  constructor(kind, ctl, outfit, seed, opts = {}) {
    this.kind = kind; this.ctl = ctl; this.o = outfit; this.seed = seed;
    this.pegs = opts.pegs || [V(-0.24, -0.62, 0.0), V(0.24, -0.62, 0.0)]; this.groundY = opts.groundY ?? -1.1;
    // a vehicle may declare its own control placement (opts.helm: seatControls(), e.g. a wheel's centre and tilt, a
    // stick's base); otherwise the generic set for these controls
    const C = opts.helm ? { ...(CTL[ctl] || CTL.none), ...Object.fromEntries(Object.entries(opts.helm).map(([k, v]) => [k, v?.isVector3 ? v.clone() : v])) } : CTL[ctl] || CTL.none; this.body = (outfit.head !== 'bubble' || outfit.bulk) && body() ? person(PEOPLE[seed % PEOPLE.length]) : null;
    const HM = this.body ? gloved(handModel(this.body), outfit.gloveT) : null; this.armRest = this.body ? armRest(this.body) : null;
    // proportions: the body mesh's own (measured from its joints, so its limbs aren't stretched), else the procedural set
    const D = this.D = HM ? { ...DIM, ...bodyDims(this.body) } : DIM;
    this.C = C;
    // the hand's grip geometry: the body mesh's measured hand, or the procedural fist (bar 6.2 cm past the wrist, 1.6 cm
    // under the bone line, thumb on the inboard side)
    this.hand = HM ? { G: (k, r) => HM[k].G(r), thumb: { R: HM.R.thumb, L: HM.L.thumb } } : { G: () => V(0, 0.062, -0.016), thumb: { R: -1, L: 1 } };
    this.opts = opts; this.col = C.col ? C.col.clone() : null;
    this.state = { pitch: 0, roll: 0, yaw: 0, thr: 0.4, steer: 0, look: 0, lean: 0, tuck: 0, foot: 0, bikeLean: 0, shift: 0 };
    this.q = Array.from({ length: NB }, () => new THREE.Quaternion());
    this.p = Array.from({ length: NB }, () => V());
    // posture: solved once for this person in this seat at these controls (cached), then only the arms follow the
    // controls each frame
    if (opts.stand) this.configureStand(); // (on foot: walker.js)
    else if (ctl === 'bars' && opts.ride) this.configureRide(this.solveRide()); // (a rider: solved on the vehicle's declared geometry)
    else this.configure(HM && opts.seat ? this.solvePosture() : this.defaultPosture());
    this.pose(this.state);
  }
  // ---- on foot (opts.stand: walker.js) ----
  // Standing upright: the hips at the rig's origin over straight legs, the spine its own shape bent a little forward,
  // the sole of the feet at floorY (rig space; the walker stands it on the ground). No controls, no seat.
  configureStand() {
    const D = this.D;
    this.standing = true; this.v = { lean: 0, flex: 0.08, prot: 0, slide: 0, shin: 0, splay: 0 };
    this.spine = this.body ? spinePose(D, 0.08, 0, this.body) : null;
    this.base = V(); this.spineQ = new THREE.Quaternion(); this.spinePos = V(0, 0.03, 0);
    this.legReach = (D.thigh + D.shin) * 0.995; // (a standing leg keeps the knee just off locked)
    this.floorY = -this.legReach - (D.ankleH ?? 0.07);
    this.grips = { R: { r: 0.06 }, L: { r: 0.06 } }; // (the fingers curl a little, round an imaginary 12 cm bar: relaxed hands, not flat ones)
  }
  // A step of the gait, s: { phase (0..1 round one stride: right foot planted at 0, left at 0.5), stride (m the body
  // moves in a whole stride), speed (m/s), look (head turn, rad), lean (into a turn, rad), air (0..1: off the ground,
  // legs tucked) }. Each foot is planted for the stance part of the stride and slides back under the hips as the body
  // moves over it, then swings forward, lifted. The hips ride as high as the planted feet let them (so they dip at
  // double support, as people's do), lower when running; the arms swing against the legs, bent more when running.
  standFrame(s) { return GAIT ? this.standFrameMocap(s) : this.standFrameProc(s); }
  // the whole stride's length for a speed, in the rig's units (the walker advances the phase by distance / stride)
  strideAt(sp) {
    const { go, run } = gaitMix(sp), L = this.D.thigh + this.D.shin;
    if (!GAIT) return (0.9 + 0.42 * sp) * Math.min(1, sp / 0.5);
    return L * (GAIT.clips.walk.stride + (GAIT.clips.run.stride - GAIT.clips.walk.stride) * run) * go;
  }
  // The gait from motion capture: the walk's and the run's frames at this phase blended by speed, eased into standing
  // still as it slows, leaning into turns, tucked in the air; then the body rebuilt from those directions with this
  // body's own segment lengths (so any figure plays it), the hips at the captured height and the lower foot put on the
  // floor (to within a few cm: the capture's proportions aren't this body's).
  standFrameMocap(s) {
    const D = this.D, p = this.p, q = this.q, G = GAIT, n = G.n, L = D.thigh + D.shin, M4 = new THREE.Matrix4();
    const sp = Math.max(0, s.speed || 0), { go, run } = gaitMix(sp), air = clamp(s.air || 0, 0, 1), lean = clamp(s.lean || 0, -0.4, 0.4), sit = clamp(s.sit || 0, 0, 1);
    const f = ((((s.phase || 0) % 1) + 1) % 1) * n, i0 = Math.floor(f) % n, i1 = (i0 + 1) % n, u = f - Math.floor(f);
    const Wf = G.clips.walk.frames, Rf = G.clips.run.frames, roll = new THREE.Quaternion().setFromAxisAngle(V(0, 0, -1), lean * 0.6);
    const TUCK = { thighR: V(0.05, -0.55, -0.83), shinR: V(0.03, -0.95, 0.3), thighL: V(-0.05, -0.75, -0.6), shinL: V(-0.03, -0.9, 0.45), footR: V(0, -0.5, -0.86), footL: V(0, -0.5, -0.86), uArmR: V(0.5, -0.5, -0.4), uArmL: V(-0.5, -0.5, -0.4), fArmR: V(0.3, 0.2, -0.9), fArmL: V(-0.3, 0.2, -0.9) };
    // sitting (on a bench: s.sit): thighs forward, shins down, feet flat, sat back a little, hands on the thighs
    const SIT = { thighR: V(0.06, -0.05, -1), thighL: V(-0.06, -0.05, -1), shinR: V(0.02, -1, 0.05), shinL: V(-0.02, -1, 0.05), footR: V(0, -0.3, -0.95), footL: V(0, -0.3, -0.95), spine: V(0, 1, 0.12), head: V(0, 1, -0.05), uArmR: V(0.12, -0.95, -0.35), uArmL: V(-0.12, -0.95, -0.35), fArmR: V(0.05, -0.25, -1), fArmL: V(-0.05, -0.25, -1), hipAx: V(1, 0, 0), shAx: V(1, 0, 0) };
    const at = (k) => {
      const w = Wf[i0][k].clone().lerp(Wf[i1][k], u), r = Rf[i0][k].clone().lerp(Rf[i1][k], u);
      if (k === 'hips') { const h = w.lerp(r, run); return h.lerp(G.rest.hips, 1 - go); }
      const v = w.normalize().lerp(r.normalize(), run).normalize().lerp(G.rest[k], 1 - go).normalize();
      if (air && TUCK[k]) v.lerp(TUCK[k].clone().normalize(), air).normalize();
      if (sit && SIT[k]) v.lerp(SIT[k].clone().normalize(), sit).normalize();
      return v.applyQuaternion(roll);
    };
    const dir = {}; for (const k of ['hipAx', 'shAx', 'spine', 'head', 'thighR', 'shinR', 'footR', 'uArmR', 'fArmR', 'thighL', 'shinL', 'footL', 'uArmL', 'fArmL']) dir[k] = at(k);
    const hp = at('hips'), hipAt = V(hp.x * L, 0, hp.z * L);
    // the body's frames: X across (the hips' or shoulders' axis), Y along, Z = X x Y (backwards: the rig faces -Z)
    const basis = (y, x, out) => { const Y = y.clone().normalize(), X = x.clone().addScaledVector(Y, -x.dot(Y)).normalize(); return out.setFromRotationMatrix(M4.makeBasis(X, Y, V().crossVectors(X, Y))); };
    // legs first (where the feet are sets the height)
    const hR = hipAt.clone().addScaledVector(dir.hipAx, D.hipW), hL = hipAt.clone().addScaledVector(dir.hipAx, -D.hipW);
    const kR = hR.clone().addScaledVector(dir.thighR, D.thigh), kL = hL.clone().addScaledVector(dir.thighL, D.thigh);
    const aR = kR.clone().addScaledVector(dir.shinR, D.shin), aL = kL.clone().addScaledVector(dir.shinL, D.shin);
    // the height: the captured hip height, then the lower foot onto the floor if it's within a few cm of it (in the air
    // between running strides both feet are well off it, and stay so)
    const ah = D.ankleH ?? 0.07, fl = 0.16 * L / 0.9, sole = (a, fd) => Math.min(a.y - ah, a.y + fd.y * fl - 0.02);
    let y = this.floorY + hp.y * L * 0.98;
    const low = Math.min(sole(aR, dir.footR), sole(aL, dir.footL)) + y, gap = low - this.floorY;
    if (!air && (sit > 0.5 || gap < 0 || gap < 0.05 * (1 - run * 0.6))) y -= gap; // (sitting: the feet on the floor set the seat's height) // (planted: exactly on it; a running stride's flight keeps its lift)
    const up = V(0, y, 0); for (const v of [hipAt, hR, hL, kR, kL, aR, aL]) v.add(up);
    p[B.hips].copy(hipAt); basis(V(0, 1, 0).lerp(dir.spine, 0.3), dir.hipAx, q[B.hips]);
    // the spine and head: along their captured directions, turned with the shoulders
    this.spineQ = basis(dir.spine, dir.shAx, new THREE.Quaternion()); this.spinePos = V(0, 0.03, 0).add(hipAt);
    this.joints((x, yy, z) => V(x, yy, z).applyQuaternion(this.spineQ).add(this.spinePos));
    this.hipR = hR; this.hipL = hL;
    p[B.spine].copy(this.spinePos); q[B.spine].copy(this.spineQ);
    p[B.head].copy(this.neck); basis(dir.head, dir.shAx, q[B.head]);
    if (s.look) q[B.head].premultiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), s.look));
    const E = V(), P = V(), N = V();
    const frame = (d, out) => { const yv = d.normalize(), z = V().crossVectors(N, yv).normalize(); return out.setFromRotationMatrix(M4.makeBasis(V().crossVectors(yv, z), yv, z)); };
    const limb = (S, T, a, b, pole, iu, iff, side) => {
      ikTwo(S, T, a, b, pole, E, P);
      N.crossVectors(P, T.clone().sub(S).normalize()).multiplyScalar(side).normalize();
      p[iu].copy(S); frame(E.clone().sub(S), q[iu]);
      p[iff].copy(E); frame(T.clone().sub(E), q[iff]);
    };
    // a limb's bend: towards its middle joint (a straight one: forward for knees, back for elbows)
    const pole = (S, J, T, dflt) => { const m = S.clone().lerp(T, 0.5), d = J.clone().sub(m); return d.lengthSq() > 1e-6 ? d.add(dflt.clone().multiplyScalar(0.002)) : dflt.clone(); };
    limb(hR, aR, D.thigh, D.shin, pole(hR, kR, aR, V(0, 0, -1)), B.thighR, B.shinR, 1);
    limb(hL, aL, D.thigh, D.shin, pole(hL, kL, aL, V(0, 0, -1)), B.thighL, B.shinL, 1);
    // the feet on their own bones (body.js rig.feet): ankle to the ball of the foot, the top of the foot up
    for (const [k, ia, sh] of [['R', B.pedR, B.shinR], ['L', B.pedL, B.shinL]]) {
      p[ia].copy(V(0, D.shin, 0).applyQuaternion(q[sh]).add(p[sh]));
      const Y = dir['foot' + k].clone().normalize(), Z = V(0, 1, 0).addScaledVector(Y, -Y.y).normalize();
      q[ia].setFromRotationMatrix(M4.makeBasis(V().crossVectors(Y, Z), Y, Z));
    }
    // arms: shoulder, elbow, wrist along the captured directions; hands relaxed, palms in
    for (const k of ['R', 'L']) {
      const sx = k === 'R' ? 1 : -1, sh = k === 'R' ? this.shR : this.shL, iu = B['uArm' + k], iff = B['fArm' + k], ih = B['hand' + k];
      const el = sh.clone().addScaledVector(dir['uArm' + k], D.upper), wr = el.clone().addScaledVector(dir['fArm' + k], D.fore);
      limb(sh, wr, D.upper, D.fore, pole(sh, el, wr, V(sx * 0.2, 0, 1)), iu, iff, -1);
      const Y = V(0, 1, 0).applyQuaternion(q[iff]), Z = V(sx, 0, 0); Z.addScaledVector(Y, -Z.dot(Y)).normalize(); const X = V().crossVectors(Y, Z);
      p[ih].copy(Y).multiplyScalar(D.fore).add(p[iff]); q[ih].setFromRotationMatrix(M4.makeBasis(X, Y, Z));
      const Xf = V(1, 0, 0).applyQuaternion(q[iff]), tw = Math.atan2(V().crossVectors(Xf, X).dot(Y), Xf.dot(X)); q[iff].premultiply(new THREE.Quaternion().setFromAxisAngle(Y, tw / 2));
    }
    return true;
  }
  // The hand-made gait (before the motion capture; what stands in without gait.json)
  standFrameProc(s) {
    const D = this.D, p = this.p, q = this.q, TAU = Math.PI * 2;
    const sp = Math.max(0, s.speed || 0), go = clamp(sp / 0.8, 0, 1), run = clamp((sp - 2.4) / 1.4, 0, 1), air = clamp(s.air || 0, 0, 1);
    const duty = 0.62 - 0.24 * run, stride = s.stride || 0, phase = s.phase || 0, aY = this.floorY + (D.ankleH ?? 0.07);
    const lift = (0.07 + 0.13 * run) * go, sm = (u) => u * u * (3 - 2 * u);
    const feet = {}, stance = {};
    for (const [k, off] of [['R', 0], ['L', 0.5]]) {
      const t = (((phase + off) % 1) + 1) % 1, A = (stride * duty) / 2, x = (k === 'R' ? 1 : -1) * D.hipW * (0.95 - 0.25 * go);
      if (t < duty) { const u = t / duty; feet[k] = V(x, aY, -A + 2 * A * u); stance[k] = true; }
      else { const u = (t - duty) / (1 - duty); feet[k] = V(x, aY + lift * Math.sin(Math.PI * u), A - 2 * A * sm(u)); }
      if (air) feet[k].lerp(V(x, aY + 0.25, (k === 'R' ? -0.15 : 0.1)), air);
    }
    // the hips: as high as every planted foot allows, then down a little more with speed (bent knees take the load)
    let hy = 0; for (const k of ['R', 'L']) if (stance[k] && !air) { const f = feet[k], dx = f.x - (k === 'R' ? D.hipW : -D.hipW), r2 = this.legReach ** 2 - dx * dx - f.z * f.z; if (r2 > 0) hy = Math.min(hy, aY + Math.sqrt(r2)); }
    // (no lower than a few cm, though: real feet roll heel to toe, which the rigid foot here can't, so at the ends of a
    // stance the ankle rises off the ground instead, like a heel coming up)
    hy = Math.max(hy, -(0.045 + 0.09 * run) * go) - 0.012 * go - 0.06 * run;
    const hipAt = V(0, hy, 0), lean = clamp(s.lean || 0, -0.4, 0.4);
    this.spineQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-(0.03 + 0.05 * go + 0.14 * run), 0.06 * go * Math.sin(TAU * phase) * (1 - run * 0.5), -lean * 0.5, 'XYZ'));
    this.spinePos = V(0, 0.03, 0).add(hipAt);
    this.joints((x, y, z) => V(x, y, z).applyQuaternion(this.spineQ).add(this.spinePos));
    this.hipR = V(D.hipW, 0, 0).add(hipAt); this.hipL = V(-D.hipW, 0, 0).add(hipAt);
    p[B.hips].copy(hipAt); q[B.hips].setFromEuler(new THREE.Euler(0, 0, -lean * 0.3));
    p[B.spine].copy(this.spinePos); q[B.spine].copy(this.spineQ);
    p[B.head].copy(this.neck); q[B.head].setFromEuler(new THREE.Euler(-0.04 + 0.6 * (0.05 * go + 0.14 * run), s.look || 0, lean * 0.3, 'YXZ')); // (eyes about level, over the lean)
    // two-bone limbs, framed from the plane they bend in (as pose's limb)
    const E = V(), P = V(), N = V(), M4 = new THREE.Matrix4();
    const frame = (dir, out) => { const y = dir.normalize(), z = V().crossVectors(N, y).normalize(); return out.setFromRotationMatrix(M4.makeBasis(V().crossVectors(y, z), y, z)); };
    const limb = (S, T, a, b, pole, iu, iff, side) => {
      ikTwo(S, T, a, b, pole, E, P);
      N.crossVectors(P, T.clone().sub(S).normalize()).multiplyScalar(side).normalize();
      p[iu].copy(S); frame(E.clone().sub(S), q[iu]);
      p[iff].copy(E); frame(T.clone().sub(E), q[iff]);
    };
    limb(this.hipR, feet.R, D.thigh, D.shin, V(0.05, 0, -1), B.thighR, B.shinR, 1);
    limb(this.hipL, feet.L, D.thigh, D.shin, V(-0.05, 0, -1), B.thighL, B.shinL, 1);
    // arms: hanging a little out from the sides, swinging against the legs (the right arm forward as the left foot is),
    // the elbows bending more as the pace picks up; hands relaxed, palms in
    const amp = 0.3 * go * (1 - run) + 0.6 * run, bend = 0.22 + 0.2 * go + 1.1 * run, out = 0.1 + (this.o.bulk || 0) * 2;
    for (const [k, off] of [['R', 0], ['L', 0.5]]) {
      const sx = k === 'R' ? 1 : -1, sh = k === 'R' ? this.shR : this.shL, iu = k === 'R' ? B.uArmR : B.uArmL, iff = k === 'R' ? B.fArmR : B.fArmL, ih = k === 'R' ? B.handR : B.handL;
      const a = -amp * Math.cos(TAU * (phase + off)) * (1 - air) + air * 0.5, ud = V(sx * out, -Math.cos(a), -Math.sin(a)).normalize();
      const fd = V(sx * out * 0.5, -Math.cos(a + bend), -Math.sin(a + bend)).normalize();
      const wrist = sh.clone().addScaledVector(ud, D.upper).addScaledVector(fd, D.fore);
      limb(sh, wrist, D.upper, D.fore, ud.clone().addScaledVector(fd, -0.5), iu, iff, -1); // (the elbow where it was put: out along the upper arm, away from the forearm)
      const Y = V(0, 1, 0).applyQuaternion(q[iff]), Z = V(sx, 0, 0); Z.addScaledVector(Y, -Z.dot(Y)).normalize(); const X = V().crossVectors(Y, Z); // (the hand frame's +Z is the back of the hand: out to the side)
      p[ih].copy(Y).multiplyScalar(D.fore).add(p[iff]); q[ih].setFromRotationMatrix(M4.makeBasis(X, Y, Z));
      const Xf = V(1, 0, 0).applyQuaternion(q[iff]); // (the forearm takes half the twist to the hand, as pose's arm)
      const tw = Math.atan2(V().crossVectors(Xf, X).dot(Y), Xf.dot(X)); q[iff].premultiply(new THREE.Quaternion().setFromAxisAngle(Y, tw / 2));
    }
    for (const [ia, sh] of [[B.pedR, B.shinR], [B.pedL, B.shinL]]) { p[ia].copy(V(0, D.shin, 0).applyQuaternion(q[sh]).add(p[sh])); q[ia].copy(q[sh]).multiply(_footInShin); } // (the feet: rigid with the shins here)
    return true;
  }
  defaultPosture() {
    const reach = this.ctl === 'wheel' || this.ctl === 'stick' || this.ctl === 'cyclic' || this.ctl === 'yoke';
    return { lean: 0.3, flex: this.ctl === 'bars' ? 0.15 : 0.5, prot: this.ctl === 'bars' ? 0.15 : reach ? 0.22 : 0.08, slide: 0, shin: 0.21, splay: 0, colZ: 0, colY: 0 };
  }
  // Set the rig up for a posture v: { lean (the pelvis rolled back), flex (the back's forward bend over four
  // vertebrae), prot (the shoulders forward), slide (the body forward on the cushion, off the seat back), shin (the
  // shins' forward lean, feet on the floor), splay (knees and feet apart), colZ / colY (a wheel's helm adjusted towards
  // the driver / up) }. The seat fit, shoulders, hips and the torso obstacle all follow from it.
  configure(v) {
    const D = this.D, o = this.o, ctl = this.ctl, HM = !!this.body, st = this.railSeat(v), C = this.C;
    this.v = v;
    this.spine = HM ? spinePose(D, v.flex, v.prot, this.body) : null;
    const spineQ = this.spineQ = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), HM && ctl !== 'bars' ? v.lean : D.lean);
    this.base = V();
    // the torso as an obstacle for the arms: its cross-section at each height up the spine (an ellipse round the
    // middle of the measured, posed torso), padded by what's worn over it
    const T2 = HM ? torsoPoints(D, this.spine, this.body) : null;
    if (T2) { const wear = o.bulk ? o.bulk + 0.006 : o.vest ? 0.04 : o.tee || o.shirt ? 0.006 : 0.012, ell = [];
      for (let y = 0.05; y <= D.spine + 0.02; y += 0.025) { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (const p of T2.spine) if (Math.abs(p.y - y) < 0.02) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
        if (Number.isFinite(x0)) ell.push({ y, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, rx: (x1 - x0) / 2 + wear, rz: (z1 - z0) / 2 + wear }); }
      this.torsoEll = ell; }
    // sitting in the seat: the body's lowest point (plus clothing) on the cushion, sunk a little, and its back (plus
    // what's worn on it) against the seat back, then slid forward by v.slide
    if (T2 && st) {
      const sM = new THREE.Matrix4().compose(V(0, 0.03, 0), spineQ, V(1, 1, 1)), pts = [...T2.hips, ...T2.spine.map((p) => p.clone().applyMatrix4(sM))];
      const seatT = o.bulk ? o.bulk * 0.6 : o.shorts ? 0.008 : 0.012, backT = o.bulk ? o.bulk * 0.8 : o.vest ? 0.034 : o.tee || o.shirt ? 0.006 : 0.012;
      let minY = Infinity; for (const p of pts) minY = Math.min(minY, p.y - seatT);
      const dy = st.panTop - 0.012 - minY, tk = Math.tan(st.tilt); let dz = Infinity;
      for (const p of pts) { const y = p.y + dy; if (y < st.panTop + 0.06 || y > st.backTop) continue; dz = Math.min(dz, st.backZ + tk * (y - st.panTop) + 0.008 - (p.z + backT)); }
      this.base.set(0, dy, (Number.isFinite(dz) ? dz : 0) - v.slide);
      this.seatY = st.panTop; this.floorY = st.floor != null && st.feet !== 'pedals' ? st.floor : null;
    }
    this.spinePos = V(0, 0.03, 0).add(this.base);
    const sp = (x, y, z) => V(x, y, z).applyQuaternion(spineQ).add(this.spinePos);
    this.joints(sp);
    this.hipR = V(D.hipW, 0, 0).add(this.base); this.hipL = V(-D.hipW, 0, 0).add(this.base);
    this.shinLean = v.shin; this.splay = v.splay;
    if (this.col) this.col.set(C.col.x, C.col.y + (v.colY || 0), C.col.z + (v.colZ || 0));
  }
  // How good a posture is, once posed: the arms' comfort (the comfort solve's own cost), the hips' and knees' angles
  // against a relaxed seated person's (hip about 95 degrees between thigh and back, knee about 105), the back near its
  // relaxed bend, the loss of the seat back's support when slid forward, a helm moved from where the vehicle put it,
  // and obstacles: a wheel's rim must clear the thighs and the chest.
  postureCost() {
    this.pose(this.state);
    const D = this.D, p = this.p, q = this.q, v = this.v; let c = 0;
    const parts = this.costParts = {}; for (const k of ['R', 'L']) c += this.armAngles?.[k]?.cost ?? 0; parts.arms = c;
    const up = V(0, 1, 0).applyQuaternion(q[B.spine]);
    for (const [th, sh] of [[B.thighR, B.shinR], [B.thighL, B.shinL]]) {
      const td = V(0, 1, 0).applyQuaternion(q[th]), sd = V(0, 1, 0).applyQuaternion(q[sh]);
      const hip = Math.acos(clamp(up.dot(td), -1, 1)), knee = Math.PI - Math.acos(clamp(td.dot(sd), -1, 1));
      c += ((hip - 1.66) / 0.45) ** 2 + ((knee - 1.85) / 0.5) ** 2;
    }
    parts.legs = c - parts.arms;
    const st = this.opts.seat, leanTo = st ? clamp(st.tilt + 0.05, 0.15, 0.5) : 0.25; // (lying back into a raked seat is relaxed)
    const c0 = c; c += ((v.lean - leanTo) / 0.15) ** 2 + ((v.flex - 0.2) / 0.3) ** 2 + (v.prot / 0.3) ** 2 + (v.slide / 0.06) ** 2 + (v.splay / 0.1) ** 2; parts.posture = c - c0; // (knees wide apart is no way to sit)
    if (this.C.adjust) { parts.adjust = this.adjustCost(v); c += parts.adjust; }
    if (this.ctl === 'wheel') {
      c += ((v.colZ || 0) / 0.08) ** 2 + ((v.colY || 0) / 0.08) ** 2; // (a tilt helm adjusts: some cost)
      const rimR = 0.017, spInv = q[B.spine].clone().invert(), ELL = this.torsoEll, P = V();
      let hit = 0;
      for (let k = 0; k < 48; k++) { const a = (k / 48) * Math.PI * 2; P.set(Math.cos(a) * this.C.wheelR, Math.sin(a) * this.C.wheelR, 0).applyQuaternion(q[B.ctlA]).add(p[B.ctlA]);
        for (const [th, sh] of [[B.thighR, B.shinR], [B.thighL, B.shinL]]) { // the thigh as a capsule, hip to knee
          const a0 = p[th], ab = p[sh].clone().sub(a0), t = clamp(P.clone().sub(a0).dot(ab) / ab.lengthSq(), 0, 1), dd = P.distanceTo(a0.clone().addScaledVector(ab, t));
          hit = Math.max(hit, (D.thighTop ?? 0.075) + rimR + 0.02 - dd); }
        if (ELL) { const L = P.clone().sub(p[B.spine]).applyQuaternion(spInv), fy = (L.y - ELL[0].y) / 0.025, i0 = Math.floor(fy);
          if (i0 >= 0 && i0 < ELL.length - 1) { const e = ELL[i0], e1 = ELL[i0 + 1], w = fy - i0, rx = e.rx + (e1.rx - e.rx) * w + rimR + 0.03, rz = e.rz + (e1.rz - e.rz) * w + rimR + 0.03;
            const qd = Math.hypot((L.x - (e.cx + (e1.cx - e.cx) * w)) / rx, (L.z - (e.cz + (e1.cz - e.cz) * w)) / rz); if (qd < 1) hit = Math.max(hit, (1 - qd) * Math.min(rx, rz)); } } }
      parts.helm = ((v.colZ || 0) / 0.08) ** 2 + ((v.colY || 0) / 0.08) ** 2; parts.hit = hit > 0 ? (hit / 0.01) ** 2 * 4 : 0; c += parts.hit;
    }
    parts.obst = obstacleCost(this); c += parts.obst; // (the seat's declared obstacles: canopy, panel, walls; see obstacleCost)
    return c;
  }
  // The posture for this person in this seat at these controls: coordinate descent over v from a relaxed start,
  // each variable stepped both ways while it helps, the steps halving each pass. Cached per person, seat and controls.
  solvePosture() {
    const key = [this.kind, this.ctl, this.seed % PEOPLE.length, JSON.stringify(this.opts.seat), JSON.stringify(this.opts.helm || null)].join('|');
    if (POSTURES.has(key)) { const r = POSTURES.get(key); this.gripA = r.gripA && { ...r.gripA }; this.postureScore = r.score; return { ...r.v }; }
    // A seat changed by an edit in the hangar (a part moved: the cockpit's tub, from the skin blend, shifts): the posture
    // last solved for this person, controls and seat layout, if it scores no worse in this seat (the solve's own cost,
    // clearances included: REFIT_K), is kept: no solve (~0.2-0.4 s). Compared with the posture last solved, not the
    // last kept, so a run of edits can't drift.
    const fam = [this.kind, this.ctl, this.seed % PEOPLE.length, JSON.stringify(this.opts.helm || null)].join('|'), nums = [];
    const sig = JSON.stringify(this.opts.seat ?? null, (k, x) => (typeof x === 'number' ? (nums.push(x), 0) : x)), last = LAST.get(fam);
    if (REFIT && last && last.sig === sig) {
      this.solving = true; this.gripA = last.r.gripA && { ...last.r.gripA }; delete this.armSol;
      this.configure({ ...last.r.v }); const c = this.postureCost(); this.solving = false;
      if (c <= last.r.score + Math.abs(last.r.score) * REFIT_K + 1e-4) {
        refitStats.kept++; this.postureScore = c;
        POSTURES.set(key, { v: { ...last.r.v }, gripA: this.gripA && { ...this.gripA }, score: c });
        return { ...last.r.v };
      }
      refitStats.worse++; delete this.armSol;
    }
    const VARS = [['lean', 0.05, 0.5, 0.08], ['flex', 0, 0.9, 0.12], ['prot', 0, 0.35, 0.06], ['slide', 0, 0.14, 0.03], ['shin', 0.05, 1.1, 0.12], ['splay', 0, 0.35, 0.08]];
    if (this.ctl === 'wheel') VARS.push(['colZ', -0.05, 0.05, 0.025], ['colY', -0.05, 0.05, 0.025]); // (a tilt helm's few centimetres; where the helm is, is the vehicle's)
    VARS.push(...this.adjustVars()); // (pedals, a seat on rails: whatever the vehicle declared adjustable, within its travel)
    this.solving = true;
    const cost = (vv) => { this.configure(vv); return this.postureCost(); };
    const descend = (v, best) => {
      for (let pass = 0; pass < 4; pass++) for (const [k, lo, hi, step0] of VARS) {
        const step = step0 / 2 ** pass;
        for (const dir of [1, -1]) for (let n = 0; n < 4; n++) {
          const t = { ...v, [k]: clamp(v[k] + dir * step, lo, hi) }; if (t[k] === v[k]) break;
          const c = cost(t); if (c < best - 1e-4) { best = c; v = t; } else break;
        }
      }
      return { v, c: best };
    };
    // several starts (for a wheel, a coarse grid of helm positions; the descent alone gets stuck, e.g. knees spread
    // round a low wheel when raising it would be better), the best two descended, the better kept
    const v0 = { ...this.defaultPosture(), ...this.adjustStart() }, starts = [];
    if (this.ctl === 'wheel') for (const colZ of [-0.05, 0, 0.05]) for (const colY of [-0.05, 0, 0.05]) { const t = { ...v0, colZ, colY }; delete this.armSol; starts.push({ v: t, c: cost(t), gripA: this.gripA && { ...this.gripA } }); } // (the rim grip is searched fully once, then refined locally)
    else for (const t of this.adjustStarts(v0)) { delete this.armSol; starts.push({ v: t, c: cost(t) }); } // (with adjustable pedals or seat, a coarse grid of their settings)
    starts.sort((a, b) => a.c - b.c);
    let win = null;
    for (const st0 of starts.slice(0, 2)) { this.gripA = st0.gripA && { ...st0.gripA }; delete this.armSol; cost(st0.v); const r = descend(st0.v, cost(st0.v)); r.gripA = this.gripA && { ...this.gripA }; if (!win || r.c < win.c) win = r; }
    let v = win.v, best = win.c; this.gripA = win.gripA; delete this.armSol;
    this.solving = false; this.postureScore = best;
    POSTURES.set(key, { v: { ...v }, gripA: this.gripA && { ...this.gripA }, score: best }); keepPostures();
    LAST.set(fam, { sig, nums, r: POSTURES.get(key) }); refitStats.solved++;
    return v;
  }
  // ---- adjustable controls and seat ----
  // A vehicle may declare what adjusts and how far (C.adjust, rig space, offsets from where it put things: pedZ / pedY
  // the rudder pedals aft / up, seatZ / seatY the seat on its rails aft / up; [lo, hi] each). The posture solve
  // chooses them once, as extra variables, like a wheel's tilt helm; the pedals are drawn where they were set (they're
  // the rig's), the seat's own mesh is moved by addCrew (railSeatMesh).
  adjustVars() {
    const A = this.C.adjust; if (!A) return [];
    return ADJ_KEYS.filter((k) => A[k]).map((k) => [k, A[k][0], A[k][1], Math.max(0.01, (A[k][1] - A[k][0]) / 4)]);
  }
  // the solve starts from where the vehicle put things (or the nearest end of the travel)
  adjustStart() { const out = {}; for (const [k, lo, hi] of this.adjustVars()) out[k] = clamp(0, lo, hi); return out; }
  // starts for the solve over the adjustments' coarse grid (each at either end of its travel and where it was put):
  // the descent alone stops short, e.g. a short pilot sliding off the seat back rather than bringing the seat forward
  adjustStarts(v0) {
    let out = [v0];
    for (const [k, lo, hi] of this.adjustVars()) out = out.flatMap((v) => [...new Set([lo, clamp(0, lo, hi), hi])].map((x) => ({ ...v, [k]: x })));
    return out;
  }
  // an adjustment is cheap (a lever and a slide): a little cost, for a definite answer near where things were put
  adjustCost(v) { let c = 0; for (const [k] of this.adjustVars()) c += 0.5 * ((v[k] || 0) / 0.15) ** 2; return c; }
  // the seat's surfaces moved along its rails by v.seatZ / v.seatY (the floor stays)
  railSeat(v) {
    const st = this.opts.seat; if (!st || !(v.seatZ || v.seatY)) return st;
    const dz = v.seatZ || 0, dy = v.seatY || 0;
    return { ...st, panTop: st.panTop + dy, backTop: st.backTop + dy, backZ: st.backZ + dz };
  }
  // ---- riders ('bars' with opts.ride: rideGeometry) ----
  // A rider's posture v: { hz (the pelvis's place along the saddle, rig z), fwd (the torso's forward lean from the
  // hips), flex (the back's bend), prot (the shoulders forward), kOut (the knees' swing out round the hip-peg line),
  // hy (standing: the pelvis's height above the saddle; an 'attack' stance only) }.
  // The pelvis sits on the saddle's top at hz (the body's lowest point on the cushion, sunk a little); hands on the
  // grips and feet on the pegs are the vehicle's, so the rest follows.
  configureRide(v) {
    this.configure({ ...v, lean: 0, slide: 0, shin: 0.21, splay: 0 }); this.v = v;
    const R = this.opts.ride, D = this.D, T2 = this.body ? torsoPoints(D, this.spine, this.body) : null;
    if (this.rideGrips === undefined) this.rideGrips = R.grips?.length === 2 ? R.grips.map((g) => V(...g)) : null;
    let minY = -0.08; if (T2) { minY = Infinity; for (const p of T2.hips) minY = Math.min(minY, p.y - 0.012); } // (plus leathers)
    const top = saddleTop(R.saddle, v.hz);
    this.base.set(R.saddle[0].cx || 0, top - 0.012 - minY + (v.hy || 0), v.hz); this.rideSeatY = top - 0.012; // (hy: standing up off the saddle, an attack stance)
  }
  // per frame: the solved posture, bent further forward when tucked at speed (as far as the bodywork lets the chest
  // go), leaning further into a turn than the bike
  rideFrame(s) {
    const D = this.D, v = this.v, lean = s.lean || 0, tuck = s.tuck || 0, fwd = v.fwd + tuck * ((this.fwdTuck ?? v.fwd) - v.fwd);
    this.hipAt = this.base.clone().add(V(lean * 0.12, -Math.abs(lean) * 0.03, tuck * 0.04));
    this.spineQ = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -lean).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -fwd));
    this.spinePos = V(0, 0.03, 0).add(this.hipAt);
    const sp = (x, y, z) => V(x, y, z).applyQuaternion(this.spineQ).add(this.spinePos);
    this.joints(sp);
    this.hipR = V(D.hipW, 0, 0).add(this.hipAt); this.hipL = V(-D.hipW, 0, 0).add(this.hipAt);
  }
  // the knee's pole (the direction it bends towards): forward and up, swung out by kOut; each frame, a knee that the
  // hips' lean would push into the bodywork swings out until it clears
  rideKnee(k, foot) {
    const sx = k === 'R' ? 1 : -1, hip = k === 'R' ? this.hipR : this.hipL, R = this.opts.ride, D = this.D, E = V();
    const pole = (a) => V(sx * Math.sin(a), 0.55 * Math.cos(a), -Math.cos(a));
    let a = this.v.kOut; if (this.solving) return pole(a);
    // (the knee, then the whole thigh and shin as rideHits measures them: a leg bent further, landing a jump, can push the
    // thigh into a tank or shroud with the knee itself still clear)
    const P = V(), deep = (pt, r) => { let d = 0; for (const L of R.around) d = Math.max(d, loftDepth(L, pt, r)); return d; };
    const legDeep = () => { let d = 0; for (const [t, r] of [[0.45, 0.07], [0.7, 0.062], [0.9, 0.055]]) d = Math.max(d, deep(P.copy(hip).lerp(E, t), r));
      for (const [t, r] of [[0.15, 0.05], [0.4, 0.045], [0.7, 0.04]]) d = Math.max(d, deep(P.copy(E).lerp(foot, t), r)); return d; };
    let d0 = null;
    for (let n = 0; n < 12; n++) {
      ikTwo(hip, foot, D.thigh, D.shin, pole(a), E);
      const g = Math.min(...R.around.map((L) => loftGap(L, E, 0.055)?.gap ?? 1)), d = legDeep(); d0 ??= Math.max((this.legRest ||= {})[k] ??= d, 0.004); // (no deeper than the solved posture's own, at rest: the first pose)
      if (g > -0.01 && d <= d0) break; a += 0.06;
    }
    return pole(a);
  }
  // obstacles: how deep the legs, torso, arms and head go into the bodywork (each part's deepest, summed)
  rideHits() {
    const p = this.p, q = this.q, R = this.opts.ride, P = V(), deep = (pt, r) => Math.max(0, ...R.around.map((L) => loftDepth(L, pt, r)));
    const seg = (a, b, list) => { let h = 0; for (const [t, r] of list) h = Math.max(h, deep(P.copy(a).lerp(b, t), r)); return h; };
    const hit = { legs: 0, torso: 0, arms: 0, head: 0 };
    for (const [th, sh] of [[B.thighR, B.shinR], [B.thighL, B.shinL]]) {
      const ank = V(0, this.D.shin, 0).applyQuaternion(q[sh]).add(p[sh]);
      hit.legs += seg(p[th], p[sh], [[0.45, 0.07], [0.7, 0.062], [0.9, 0.055]]) + seg(p[sh], ank, [[0.15, 0.05], [0.4, 0.045], [0.7, 0.04]]);
    }
    for (const [u, f, h] of [[B.uArmR, B.fArmR, B.handR], [B.uArmL, B.fArmL, B.handL]]) hit.arms += seg(p[u], p[f], [[0.3, 0.05], [0.7, 0.047], [1, 0.045]]) + seg(p[f], p[h], [[0.3, 0.04], [0.6, 0.036]]);
    if (this.torsoEll) for (const e of this.torsoEll) for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2;
      P.set(e.cx + e.rx * Math.cos(a), e.y, e.cz + e.rz * Math.sin(a)).applyQuaternion(q[B.spine]).add(p[B.spine]); hit.torso = Math.max(hit.torso, deep(P, -0.015)); } // (the chest may rest on the tank: a centimetre and a half of leathers and belly gives)
    hit.head = deep(V(0, 0.12, -0.02).applyQuaternion(q[B.head]).add(p[B.head]), 0.13);
    return hit;
  }
  // How good a rider's posture is, once posed: the arms' comfort on the grips (comfortArm's cost), the hips and knees
  // (flexion near a seated person's, knees not spread wide), the knees against the bodywork (pressed to it for a 'grip'
  // seat, else close to it), the back near its relaxed lean and bend, the neck not craned too far back to see the road,
  // and nothing through the bodywork.
  rideCost() {
    this.pose(this.state);
    const p = this.p, q = this.q, v = this.v, R = this.opts.ride, parts = this.costParts = {}; let c = 0;
    for (const k of ['R', 'L']) c += this.armAngles?.[k]?.cost ?? 0; parts.arms = c;
    const up = V(0, 1, 0).applyQuaternion(q[B.spine]), fit = this.riderFit = { knees: R.knees || 'near' };
    let legs = 0, knees = 0;
    for (const [k, th, sh] of [['R', B.thighR, B.shinR], ['L', B.thighL, B.shinL]]) {
      const td = V(0, 1, 0).applyQuaternion(q[th]), sd = V(0, 1, 0).applyQuaternion(q[sh]);
      const hip = Math.acos(clamp(up.dot(td), -1, 1)), knee = Math.PI - Math.acos(clamp(td.dot(sd), -1, 1)), abd = Math.atan2(Math.abs(td.x), Math.hypot(td.y, td.z));
      legs += ((hip - (R.legs?.hip ?? 1.66)) / 0.6) ** 2 + ((knee - (R.legs?.knee ?? 1.85)) / 0.6) ** 2 + (Math.max(0, abd - 0.12) / 0.25) ** 2; // (the riding position's own hip and knee angles, else a seated person's)
      if (hip < 0.7 || knee < 0.75) legs += 1e3; // (past the joints' range)
      let g = null; for (const L of R.around) { const r = loftGap(L, p[sh], 0.055); if (r && (!g || r.gap < g.gap)) g = r; }
      const gap = g ? g.gap : 0.3;
      knees += R.knees === 'grip' ? ((gap + 0.005) / 0.015) ** 2 : (Math.max(0, gap - 0.03) / 0.05) ** 2;
      fit[k] = { kneeAt: p[sh].toArray().map((x) => +x.toFixed(3)), gap: +gap.toFixed(3), halfWidth: g ? +g.w.toFixed(3) : null, hip: +(hip * 57.3).toFixed(0), knee: +(knee * 57.3).toFixed(0), abd: +(abd * 57.3).toFixed(0) };
    }
    parts.legs = legs; parts.knees = knees; c += legs + knees;
    // elbows bent, not locked straight (the arms steer; they don't prop the rider up), nor folded tight
    let elb = 0; for (const [u, f, h] of [[B.uArmR, B.fArmR, B.handR], [B.uArmL, B.fArmL, B.handL]]) { const a = p[f].clone().sub(p[u]).normalize(), b2 = p[h].clone().sub(p[f]).normalize(), bend = Math.acos(clamp(a.dot(b2), -1, 1)); elb += (Math.max(0, 0.6 - bend) / 0.2) ** 2 + (Math.max(0, bend - 1.6) / 0.3) ** 2; fit['elbow' + (u === B.uArmR ? 'R' : 'L')] = +(bend * 57.3).toFixed(0); }
    parts.elbows = elb; c += elb;
    const neck = v.fwd + v.flex * 0.5; // (the head is held level: the neck extends as the back goes down)
    parts.posture = ((v.fwd - (R.lean ?? 0.35)) / 0.2) ** 2 + ((v.flex - 0.3) / 0.3) ** 2 + (v.prot / 0.3) ** 2 + ((v.hz - (R.hz0 ?? 0)) / 0.06) ** 2 + (Math.max(0, neck - 0.9) / 0.3) ** 2; c += parts.posture;
    const hit = rideHitsCost(this.lastHits = this.rideHits()); parts.hit = hit; this.riderFit.hits = this.lastHits; c += hit;
    return c;
  }
  // The rider's posture on this vehicle: coordinate descent over v from several starts (upright to tucked, knees in
  // and out), the best two descended, the better kept; then how far a tuck may bend the back before the chest meets the
  // bodywork. Cached per person and vehicle geometry.
  solveRide() {
    const R = this.opts.ride, key = [this.kind, this.seed % PEOPLE.length, JSON.stringify(R), JSON.stringify(this.pegs)].join('|');
    if (RIDES.has(key)) { const r = RIDES.get(key); this.fwdTuck = r.fwdTuck; this.postureScore = r.score; this.riderFit = r.fit; return { ...r.v }; }
    const z0 = R.saddle[0].z, z1 = R.saddle.at(-1).z, hz0 = R.hz0 ?? 0;
    const VARS = [['hz', Math.max(z0 + 0.08, hz0 - 0.2), Math.min(z1 - 0.12, hz0 + 0.2), 0.04], ['fwd', 0, 1.35, 0.12], ['flex', 0, 0.9, 0.12], ['prot', 0, 0.35, 0.06], ['kOut', -0.3, 1.4, 0.15]];
    if (R.stance === 'attack') VARS.push(['hy', 0.04, 0.3, 0.04]); // (standing on the pegs: how far up off the saddle)
    this.solving = true;
    const cost = (vv) => { this.configureRide(vv); return this.rideCost(); };
    const descend = (v, best) => {
      for (let pass = 0; pass < 4; pass++) for (const [k, lo, hi, step0] of VARS) {
        const step = step0 / 2 ** pass;
        for (const dir of [1, -1]) for (let n = 0; n < 5; n++) {
          const t = { ...v, [k]: clamp(v[k] + dir * step, lo, hi) }; if (t[k] === v[k]) break;
          const c = cost(t); if (c < best - 1e-4) { best = c; v = t; } else break;
        }
      }
      return { v, c: best };
    };
    const starts = [];
    for (const fwd of [0.3, 0.7, 1.05, R.lean]) for (const kOut of [0.15, 0.6]) { const t = { hz: clamp(hz0, VARS[0][1], VARS[0][2]), fwd, flex: 0.3, prot: 0.1, kOut, ...(R.stance === 'attack' ? { hy: 0.14 } : {}) }; delete this.armSol; starts.push({ v: t, c: cost(t) }); }
    starts.sort((a, b) => a.c - b.c);
    let win = null;
    for (const s0 of starts.slice(0, 2)) { delete this.armSol; const r = descend(s0.v, cost(s0.v)); if (!win || r.c < win.c) win = r; }
    const v = win.v; delete this.armSol;
    // the tuck: as far as the outfit's (a road racer's further), short of the chest or head meeting the bodywork
    let fwdTuck = v.fwd; const gain = this.o.hump ? 0.42 : 0.22;
    for (let f = v.fwd + 0.03; f <= v.fwd + gain + 1e-6; f += 0.03) { this.configureRide({ ...v, fwd: f }); this.pose(this.state); const h = this.rideHits(); if (h.torso + h.head > 0.004) break; fwdTuck = f; }
    delete this.armSol; this.configureRide(v); this.postureScore = this.rideCost(); delete this.armSol;
    this.solving = false; this.fwdTuck = fwdTuck; this.riderFit.fwdTuck = +fwdTuck.toFixed(3);
    RIDES.set(key, { v: { ...v }, fwdTuck, score: this.postureScore, fit: this.riderFit }); keepPostures();
    return { ...v };
  }
  // neck and shoulders on the spine (sp: spine-local -> rig space): the posed spine's, else the procedural proportions
  joints(sp) {
    const D = this.D, S = this.spine;
    if (S) { this.neck = sp(S.neck.x, S.neck.y, S.neck.z); this.shR = sp(S.sh.R.x, S.sh.R.y, S.sh.R.z); this.shL = sp(S.sh.L.x, S.sh.L.y, S.sh.L.z); return; }
    this.neck = sp(0, D.spine, 0.0); this.shR = sp(D.shoulderW, D.shoulderUp, D.shoulderZ ?? 0.02); this.shL = sp(-D.shoulderW, D.shoulderUp, D.shoulderZ ?? 0.02);
  }
  // control bone transforms + hand/foot targets
  controls(s) {
    const C = this.C, p = this.p, q = this.q, hands = {}, feet = {}, axes = {}, radii = {}; // a grip: its bar's centre (hands), direction towards the thumb (axes) and radius
    const e = new THREE.Euler();
    if (this.ctl === 'stick' || this.ctl === 'cyclic') {
      // stick: pitch back (+) tilts the grip towards the pilot (+z), roll right (+) tilts it right
      p[B.ctlA].copy(C.stickBase); q[B.ctlA].setFromEuler(e.set(s.pitch * 0.32, 0, -s.roll * 0.3));
      const grip = V(0, C.stickLen, 0).applyQuaternion(q[B.ctlA]).add(C.stickBase);
      hands.R = V(0, C.stickLen - 0.03, 0).applyQuaternion(q[B.ctlA]).add(C.stickBase); axes.R = V(0, 1, 0).applyQuaternion(q[B.ctlA]); radii.R = 0.024; void grip;
      if (this.ctl === 'stick') {
        p[B.ctlB].copy(C.thrBase); q[B.ctlB].setFromEuler(e.set(-0.55 + s.thr * 1.1, 0, 0)); // forward = more throttle
        hands.L = V(0, C.thrLen, 0).applyQuaternion(q[B.ctlB]).add(C.thrBase); axes.L = V(0, 1, 0).applyQuaternion(q[B.ctlB]); radii.L = 0.028;
      } else {
        // collective: lever from a pivot behind, pointing forward; raised with the throttle
        p[B.ctlB].copy(C.collBase); q[B.ctlB].setFromEuler(e.set(-Math.PI / 2 + 0.18 + s.thr * 0.35, 0, 0));
        hands.L = V(0, C.collLen - 0.04, 0).applyQuaternion(q[B.ctlB]).add(C.collBase); axes.L = V(0, 1, 0).applyQuaternion(q[B.ctlB]); radii.L = 0.024;
      }
    } else if (this.ctl === 'yoke') {
      // column hinged at the floor: pull = back; the yoke turns about the column's top axis
      p[B.ctlA].copy(C.colBase); q[B.ctlA].setFromEuler(e.set(0.42 + s.pitch * 0.14, 0, 0));
      const top = V(0, C.colLen, 0).applyQuaternion(q[B.ctlA]).add(C.colBase);
      // the yoke stands nearly upright facing the pilot and turns about the axis towards the pilot (local Z)
      p[B.ctlB].copy(top); q[B.ctlB].setFromEuler(e.set(0.12, 0, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -s.roll * 0.7));
      for (const [k, sx] of [['R', 1], ['L', -1]]) { hands[k] = V(sx * C.yokeR * 1.025, 0.03, 0.0).applyQuaternion(q[B.ctlB]).add(top); axes[k] = V(sx * 0.075, 1, 0).applyQuaternion(q[B.ctlB]); radii[k] = 0.022; } // (the horns)
    } else if (this.ctl === 'wheel') {
      const tq = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -C.tilt); // the wheel's face looks up and back at the driver; its column runs forward and down into the dash
      p[B.ctlA].copy(this.col); q[B.ctlA].copy(tq).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), s.steer));
      // a hand at angle a round the rim from 12 o'clock (the right hand at -a): its centre and the rim's tangent, the
      // thumb towards 12 o'clock. Where on the rim each hand holds is chosen once, for comfort (pose), then kept, so
      // the hands turn with the wheel
      this.rimAt = (k, a0) => { const a = k === 'R' ? -a0 : a0; return { c: V(Math.sin(-a) * C.wheelR, Math.cos(a) * C.wheelR, 0).applyQuaternion(q[B.ctlA]).add(this.col), axis: V(Math.cos(a), Math.sin(a), 0).multiplyScalar(Math.sign(a)).applyQuaternion(q[B.ctlA]) }; };
      for (const k of ['R', 'L']) { const g = this.rimAt(k, this.gripA?.[k] ?? 1.15); hands[k] = g.c; axes[k] = g.axis; radii[k] = 0.017; }
    } else if (this.ctl === 'bars') { // on the grips (rig space, from the fork), else resting on the tank
      hands.L = s.hands?.[0] || this.rideGrips?.[0] || V(-0.2, 0.05, -0.42); hands.R = s.hands?.[1] || this.rideGrips?.[1] || V(0.2, 0.05, -0.42); axes.L = V(1, 0, 0); axes.R = V(-1, 0, 0); radii.L = radii.R = 0.016; // (thumbs inboard)
      // a grip the vehicle no longer has (the fork broke off): that hand lets go for good (see arm: grab)
      this.lost = s.hands ? { L: !s.hands[0], R: !s.hands[1] } : null;
      feet.L = this.pegs[0].clone().lerp(V(this.pegs[0].x - 0.1, this.groundY + 0.06, this.pegs[0].z - 0.12), s.foot || 0); // a foot down when stopped
      feet.R = this.pegs[1].clone();
      return { hands, feet, axes, radii };
    } else {
      this.restHands = true; // resting on the thighs: placed on them once the legs are posed (pose)
    }
    // pedals: rudder pedals swing fore and aft; a car has a throttle pedal under the right foot
    const pz = (C.pedZ ?? -0.86) + (this.v?.pedZ || 0), py = (C.pedY ?? -0.34) + (this.v?.pedY || 0); // (pedals: the vehicle may say where, and how far they adjust)
    if (this.ctl === 'wheel') {
      p[B.pedR].set(0.12, py, pz); q[B.pedR].setFromEuler(e.set(-0.5 - s.thr * 0.35, 0, 0));
      p[B.pedL].set(-0.14, py, pz + 0.02); q[B.pedL].setFromEuler(e.set(-0.5, 0, 0));
    } else {
      p[B.pedR].set(0.13, py, pz - s.yaw * 0.06); q[B.pedR].setFromEuler(e.set(-0.35, 0, 0));
      p[B.pedL].set(-0.13, py, pz + s.yaw * 0.06); q[B.pedL].setFromEuler(e.set(-0.35, 0, 0));
    }
    feet.R = V(0, 0.1, 0.05).applyQuaternion(q[B.pedR]).add(p[B.pedR]);
    feet.L = V(0, 0.1, 0.05).applyQuaternion(q[B.pedL]).add(p[B.pedL]);
    return { hands, feet, axes, radii };
  }
  pose(s) {
    if (this.standing) return this.standFrame(s);
    const D = this.D, p = this.p, q = this.q, { hands, feet, axes, radii } = this.controls(s), bars = this.ctl === 'bars';
    if (bars && this.opts.ride) this.rideFrame(s);
    else if (bars) { // a rider: bent forward over the tank (more when tucked at speed), leaning further into a turn than the bike
      const fwd = (this.o.hump ? 0.6 : 0.42) + (s.tuck || 0) * (this.o.hump ? 0.42 : 0.22), lean = s.lean || 0;
      this.hipAt = V(lean * 0.12, -Math.abs(lean) * 0.03, (s.tuck || 0) * 0.04);
      this.spineQ = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -lean).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -fwd));
      this.spinePos = V(0, 0.03, 0).add(this.hipAt);
      const sp = (x, y, z) => V(x, y, z).applyQuaternion(this.spineQ).add(this.spinePos);
      this.joints(sp);
      this.hipR = V(D.hipW, 0, 0).add(this.hipAt); this.hipL = V(-D.hipW, 0, 0).add(this.hipAt);
    }
    // riders soak up landings with their legs: the hips sink towards the pegs as the g builds (the spring in update)
    // and come back up, the knees and hips bending. Standing in the attack stance there's a lot of travel; sat on the
    // saddle, only the cushion's (and no folding forward: a road rider's chest is already down on the tank). Unweighted
    // (a bump, in the air) they rise a little.
    if (bars && s.sw && !this.solving) {
      const stand = !!this.v?.hy, dy = clamp(-s.sw.y * (stand ? 0.04 : 0.008), stand ? -Math.min(0.13, Math.max(0, this.v.hy - 0.02)) : -0.02, stand ? 0.025 : 0.01); // (a standing rider sinks no lower than just above the saddle)
      if (dy) { this.hipAt.y += dy; this.spinePos.y += dy; this.hipR.y += dy; this.hipL.y += dy; }
    }
    // the rider's weight (s.shift, the same shift bike.js gives the physics; + back, - forward). Braking hard: hips back
    // towards the tail and a little lower, the arms straightening to hold the body off the bars. On the gas: hips
    // forward and the chest down over the bars (below, with the swing), the arms bending.
    const shift = bars && !this.solving ? s.shift || 0 : 0, stand = !!this.v?.hy;
    if (Math.abs(shift) > 0.005) {
      const dz = shift * (shift > 0 ? (stand ? 0.12 : 0.05) : (stand ? 0.06 : 0.02)), dy = -Math.abs(shift) * (stand ? 0.04 : 0.01);
      for (const v of [this.hipAt, this.spinePos, this.hipR, this.hipL]) { v.z += dz; v.y += dy; }
    }
    if (bars) p[B.hips].copy(this.hipAt); else p[B.hips].copy(this.base);
    q[B.hips].identity();
    // g-forces: the torso swings about the hips the way the vehicle's acceleration throws it (s.sw: the body's lag, in
    // g, from update's spring; +x right, +z back, +y heavier). Belted into a seat it moves a little (and the canopy
    // is close); a rider on the pegs much more. The shoulders, neck and arms follow the swung spine.
    const sw = s.sw, spQ = _swQ.copy(this.spineQ), spP = _swP.copy(this.spinePos);
    if (sw && !this.solving && (sw.x || sw.y || sw.z || shift)) {
      const lim = bars ? 0.3 : 0.1, gain = bars ? 0.16 : 0.07, lunge = Math.max(0, -shift); // (leaning on the gas: the rider is ready for the push back)
      const pitch = clamp(sw.z * gain * (sw.z > 0 ? 1 - 0.7 * lunge : 1) - Math.max(0, sw.y) * gain * (!bars ? 0.25 : this.v?.hy ? 0.6 : 0) - lunge * (stand ? 0.2 : 0.06), -lim, lim), roll = clamp(-sw.x * gain, -lim, lim);
      _swR.setFromEuler(_swE.set(pitch, 0, roll)); spQ.premultiply(_swR); spP.sub(p[B.hips]).applyQuaternion(_swR).add(p[B.hips]);
    }
    // (the swing alone, about the hips: stations.js moves a seated crew's cockpit view with it, not with where the head looks)
    if (!this.solving) { (this.gSwing ||= { q: new THREE.Quaternion(), at: V() }).at.copy(p[B.hips]); if (sw && (sw.x || sw.y || sw.z)) this.gSwing.q.copy(_swR); else this.gSwing.q.identity(); }
    if (sw || !bars) this.joints((x, y, z) => V(x, y, z).applyQuaternion(spQ).add(spP)); // (seated: from the configured spine each frame, so a swing never sticks)
    p[B.spine].copy(spP); q[B.spine].copy(spQ);
    p[B.head].copy(this.neck);
    // the head keeps the eyes near level (its own reflex), nodding a little under heavy g and lagging the torso's swing
    const hp = sw && !this.solving ? clamp(-Math.max(0, sw.y) * 0.05 + sw.z * 0.04, -0.25, 0.2) : 0, hr = sw && !this.solving ? clamp(-sw.x * 0.05, -0.2, 0.2) : 0;
    if (bars) q[B.head].setFromEuler(new THREE.Euler(-0.1 + hp, s.look * 0.5, (s.bikeLean || 0) * 0.55 + (s.lean || 0) * 0.5 + hr, 'YXZ')); // eyes level, looking up the road
    else q[B.head].setFromEuler(new THREE.Euler(-0.08 + s.pitch * 0.05 + hp, s.look, s.look * 0.15 + hr, 'YXZ'));
    const E = V(), P = V();
    // Both bones of a limb take their twist from the plane the limb bends in (the bend direction P is perpendicular to
    // shoulder->hand, so it is never along either bone). A fixed 'forward' hint flipped the twist by up to 110 degrees
    // in one frame whenever a forearm or shin pointed along it, as a rider's forearms do towards the grips.
    // side -1 (arms): local -Z away from the elbow, the inside of the arm; +1 (legs): local -Z towards the knee, so the toes point forward.
    // The frame is built from the bend plane's normal N (both bones lie in that plane, so it is always well defined).
    const N = V(), M4 = new THREE.Matrix4();
    const frame = (dir, out) => { const y = dir.normalize(), z = V().crossVectors(N, y).normalize(); return out.setFromRotationMatrix(M4.makeBasis(V().crossVectors(y, z), y, z)); };
    const limb = (S, T, a, b, pole, iu, iff, side) => {
      ikTwo(S, T, a, b, pole, E, P);
      N.crossVectors(P, T.clone().sub(S).normalize()).multiplyScalar(side).normalize();
      p[iu].copy(S); frame(E.clone().sub(S), q[iu]);
      p[iff].copy(E); frame(T.clone().sub(E), q[iff]);
    };
    // riders: elbows bent back and a little out and down (not winged out sideways), knees forward against the tank
    // (a sport rider's knees go out over the fairing's sides, gripping the tank, not through the fairing)
    const eR = bars ? V(0.45, -0.45, 0.75) : V(0.55, -0.8, 0.25), kR = bars ? (this.o.hump ? V(0.5, 0.5, -0.9) : V(0.35, 0.6, -1)) : V(0.1, 1, -0.4);
    // the elbow settles where the forearm crosses its bar square, on whichever side is nearer the usual elbow direction
    const gripPole = (S, T, a, b, hint, t) => {
      const d = T.clone().sub(S), L = clamp(d.length(), Math.abs(a - b) + 1e-3, a + b - 1e-3); d.normalize();
      const x = (a * a - b * b + L * L) / (2 * L), y = Math.sqrt(Math.max(1e-6, a * a - x * x)), tn = t.clone().normalize();
      const u = tn.clone().addScaledVector(d, -tn.dot(d)), tp = u.length(); if (tp < 1e-3) return hint; u.divideScalar(tp);
      const v = V().crossVectors(d, u), c = clamp((L - x) * tn.dot(d) / (y * tp), -1, 1), sn = Math.sqrt(1 - c * c);
      const p1 = u.clone().multiplyScalar(c).addScaledVector(v, sn), p2 = u.clone().multiplyScalar(c).addScaledVector(v, -sn);
      const h = hint.clone().addScaledVector(d, -hint.dot(d)).normalize();
      return p1.dot(h) >= p2.dot(h) ? p1 : p2;
    };
    // Each hand is placed on its grip first and the arm follows. The hand's frame: X along the bar (the thumb's side
    // from the hand's measurements), Y (wrist to knuckles) square to the bar and in line with the forearm (a straight
    // wrist), Z = X x Y; the wrist is where the bar's centre sits in that frame (this.hand.G(r)) away from the bar.
    // The forearm's direction depends on where the wrist is, so hand and arm are solved together (a few rounds).
    // A hand at rest on a surface (restN: its normal) instead lies flat on it: the back of the hand along the normal,
    // the fingers along the forearm's direction in the surface's plane, the palm's centre on the contact point.
    // Holding a bar leaves two things free: how far the hand rolls round the bar (th) and how the elbow swings round
    // the shoulder-wrist line (ph). Each candidate is built exactly as the rig will build it (the upper arm and forearm
    // frames from the bend plane, as limb() does) and scored by the twists the body really goes through, measured
    // against its own rest pose (armRest): the humerus turning about its axis in the shoulder, and the forearm turning
    // between elbow and hand (comfortable to about +-60 and +-70 degrees; beyond about 90 and 100 they're ruled out).
    // Also the upper arm's direction (hanging a little forward and out is best) and the wrist's bend (flexion and
    // extension to about 60, sideways to about 20, ruled out past 80 and 35). The first solve searches everything; then
    // each frame refines round the previous answer, so steering moves the arm smoothly.
    const NB8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    const comfortArm = (k, S, c, X, G, hint) => {
      const L1 = D.upper, L2 = D.fore, sx = k === 'R' ? 1 : -1, relaxed = V(sx * 0.18, -1, -0.32).normalize();
      const Y0 = c.clone().sub(S); Y0.addScaledVector(X, -Y0.dot(X)).normalize(); const Z0 = V().crossVectors(X, Y0);
      const Yt = V(), Zt = V(), Wt = V(), d = V(), E = V(), u = V(), f = V(), pole = V(), u0 = V(), v0 = V(), th2 = V(), Nn = V(), M4 = new THREE.Matrix4();
      const uz = V(), ux = V(), fz = V(), fx = V(), cr = V(), qU = new THREE.Quaternion(), rel = new THREE.Quaternion(), ARinv = this.armRest?.[k] ? this.armRest[k].uInSpine.clone().invert() : null; // (scratch: score() runs ~100 times a frame)
      const AR = this.armRest?.[k], spInv = q[B.spine].clone().invert(), wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      const ELL = this.torsoEll, spP = p[B.spine], ap = V();
      // [from (0 shoulder / 1 elbow), to (1 elbow / 2 wrist), how far, the arm's radius there]
      const SAMPLES = [[0, 1, 0.45, 0.05], [0, 1, 0.7, 0.048], [0, 1, 1.0, 0.045], [1, 2, 0.25, 0.042], [1, 2, 0.5, 0.038], [1, 2, 0.75, 0.033]];
      const OB = armObstacles(this, S, k); // (the seat's obstacles within the arm's reach: walls, canopy, panel)
      /* (lim: the cost to beat. Every part of the cost adds to it, so a placement already past lim is given up there, before
         the dearer parts: the obstacles and the torso) */
      let row = NaN, set = false, L0 = 0, L = 0, miss = 0, x = 0, y = 0;
      const score = (th, ph, out, lim = Infinity) => { const top = lim * (1 + 1e-9);
        this.armEvals = (this.armEvals || 0) + 1; // (work counter: arm placements tried, for tools/test/riders.js)
        if (th !== row) { row = th; set = false; /* (what only th decides, kept for a row of ph) */
          Yt.copy(Y0).multiplyScalar(Math.cos(th)).addScaledVector(Z0, Math.sin(th)); Zt.crossVectors(X, Yt);
          Wt.copy(c).addScaledVector(X, -G.x).addScaledVector(Yt, -G.y).addScaledVector(Zt, -G.z);
          d.copy(Wt).sub(S); L0 = d.length(); L = clamp(L0, Math.abs(L1 - L2) + 0.01, L1 + L2 - 0.002); miss = Math.abs(L0 - L); }
        if (miss * 1e4 > top) return Infinity; // (out of reach: the arm reaches as far as it can, at a large cost)
        if (!set) { set = true; d.divideScalar(L0); x = (L1 * L1 - L2 * L2 + L * L) / (2 * L); y = Math.sqrt(Math.max(0, L1 * L1 - x * x));
          u0.set(0, -1, 0).addScaledVector(d, d.y); if (u0.lengthSq() < 1e-6) u0.set(0, 0, -1).addScaledVector(d, -d.z); u0.normalize(); v0.crossVectors(d, u0); }
        pole.copy(u0).multiplyScalar(Math.cos(ph)).addScaledVector(v0, Math.sin(ph));
        E.copy(S).addScaledVector(d, x).addScaledVector(pole, y); u.copy(E).sub(S).divideScalar(L1); f.copy(Wt).sub(E).normalize();
        const sh = Math.acos(clamp(u.dot(relaxed), -1, 1));
        const flex = Math.atan2(f.dot(Zt), f.dot(Yt)), dev = Math.asin(clamp(f.dot(X), -1, 1)), part = (sh / 0.8) ** 2 + (flex / 1.05) ** 2 + (dev / 0.35) ** 2 + miss * 1e4 + (Math.abs(flex) > 1.4 || Math.abs(dev) > 0.6 ? 1e3 : 0); if (part > top) return Infinity;
        // the bones' frames as limb() makes them: N the bend plane's normal (side -1 for arms), z = N x y, x = y x z
        Nn.crossVectors(pole, d).multiplyScalar(-1).normalize();
        uz.crossVectors(Nn, u).normalize(); ux.crossVectors(u, uz); fz.crossVectors(Nn, f).normalize(); fx.crossVectors(f, fz);
        // forearm twist: the hand's X about the forearm's axis, against the rest pose's
        th2.copy(X).addScaledVector(f, -X.dot(f)).normalize(); const tau = wrapA(Math.atan2(cr.crossVectors(fx, th2).dot(f), fx.dot(th2)) - (AR ? AR.twist0 : 0));
        // humeral rotation: the upper arm's frame in the spine's, against the rest pose's; its twist about the arm
        let hum = 0; if (AR) { qU.setFromRotationMatrix(M4.makeBasis(ux, u, uz)); rel.copy(ARinv).multiply(qU.premultiply(spInv)); hum = wrapA(2 * Math.atan2(rel.y, rel.w)); }
        if (part + (tau / 1.2) ** 2 + (hum / 1.0) ** 2 > top) return Infinity;
        // the arm stays outside the torso: points along the upper arm and forearm (each padded by the arm's radius)
        // against the torso's cross-sections; the cost grows with how deep any goes in
        let inside = 0;
        if (ELL) for (const [a0, a1, t, rad] of SAMPLES) {
          ap.copy(a0 === 0 ? S : E).lerp(a1 === 1 ? E : Wt, t).sub(spP).applyQuaternion(spInv);
          const fy = (ap.y - ELL[0].y) / 0.025, i0 = Math.floor(fy); if (i0 < 0 || i0 >= ELL.length - 1) continue;
          const e = ELL[i0], e1 = ELL[i0 + 1], w2 = fy - i0, cx = e.cx + (e1.cx - e.cx) * w2, cz = e.cz + (e1.cz - e.cz) * w2, rx = e.rx + (e1.rx - e.rx) * w2 + rad + (this.o.bulk || 0), rz = e.rz + (e1.rz - e.rz) * w2 + rad + (this.o.bulk || 0); // (a suit's sleeve is as thick as its body)
          const q2 = Math.hypot((ap.x - cx) / rx, (ap.z - cz) / rz); if (q2 < 1) inside = Math.max(inside, (1 - q2) * Math.min(rx, rz)); }
        let cost = (sh / 0.8) ** 2 + (flex / 1.05) ** 2 + (dev / 0.35) ** 2 + (tau / 1.2) ** 2 + (hum / 1.0) ** 2 + miss * 1e4 + (inside / 0.01) ** 2 * 4;
        if (cost > top) return Infinity;
        cost += armObstacleCost(OB, S, E, Wt);
        if (Math.abs(tau) > 1.75 || Math.abs(hum) > 1.6 || Math.abs(flex) > 1.4 || Math.abs(dev) > 0.6) cost += 1e3; // (past the joints' range)
        if (out) { out.W = Wt.clone(); out.Y = Yt.clone(); out.pole = pole.clone(); out.angles = { sh, hum, tau, flex, dev, cost, inside }; }

        return cost;
      };
      const prev = (this.armSol ||= {})[k];
      let best = { c: Infinity, th: 0, ph: 0 };
      const grid = (th0, ph0, span, n) => { for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const th = th0 + span * (i / (n - 1) - 0.5) * 2, ph = ph0 + span * (j / (n - 1) - 0.5) * 2, cc = score(th, ph, null, best.c); if (cc < best.c) best = { c: cc, th, ph }; } };
      // downhill from best in steps of s, at most n steps (each: the 8 round it, the best taken if better)
      const climb = (s, n) => { for (let it = 0; it < n; it++) { let nb = null; for (const [a, b] of NB8) { const th = best.th + a * s, ph = best.ph + b * s, cc = score(th, ph, null, nb ? nb.c : best.c); if (cc < (nb ? nb.c : best.c)) nb = { c: cc, th, ph }; } if (!nb) return; best = nb; } };
      const prevC = prev ? score(prev.th, prev.ph) : Infinity;
      // (a grip only reachable past a joint's range, e.g. the stick at full throw: the wide search found nothing better
      // last frame, so refine round that answer and search wide again only every 20 frames)
      const local = prev && !this.solving && (prevC < 500 || (prev.hard > 0 && prevC < prev.c + 200));
      if (local && this.coarse) best = { c: prevC, th: prev.th, ph: prev.ph }; // (far away: the last answer will do; see planeDetail crewPose)
      else if (local) { // frame to frame: the answer moves a little, so walk downhill from it: at the coarse grid's step
        // (0.03), then the fine one's (0.0075), each step to the best of the 8 round it, until none is better (~17 tries
        // a frame when it barely moves; the two 5 x 5 grids it replaced were 51 every frame)
        best = { c: prevC, th: prev.th, ph: prev.ph }; climb(0.03, 6);
        if (Math.abs(best.th - prev.th) > 0.05 || Math.abs(best.ph - prev.ph) > 0.05) grid(best.th, best.ph, 0.25, 9); // (moving fast: a wider look)
        climb(0.0075, 6);
      } else if (prev && prevC < 500) { best = { c: prevC, th: prev.th, ph: prev.ph }; grid(prev.th, prev.ph, 0.25, 9); } // (an answer from out of reach or past a joint's range is no place to refine from: search afresh)
      else { if (prev) grid(prev.th, prev.ph, 0.8, 13); if (!(best.c < 500)) { const f0 = OB?.from; if (OB) { OB.from = 1; OB.to = 2; } if (this.solving || !prev) grid(0, 0, Math.PI, 49); else { grid(0, 0, Math.PI, 25); grid(best.th, best.ph, 0.3, 7); } if (OB) { OB.from = f0; OB.to = 3; best.c = score(best.th, best.ph); } } } // (first a wider look round the last answer: an arm kept off a wall can sit near a joint's limit; the full search tests only the elbow against obstacles)
      if (!local) for (const span of [0.12, 0.04, 0.012]) grid(best.th, best.ph, span, 7);
      this.armSol[k] = { th: best.th, ph: best.ph, c: best.c, hard: best.c < 500 ? 0 : local ? (prev.hard || 0) - 1 : 20 };
      const out = {}; score(best.th, best.ph, out); (this.armAngles ||= {})[k] = { ...Object.fromEntries(Object.entries(out.angles).map(([kk, v]) => [kk, +(kk === 'cost' || kk === 'inside' ? v : v * 180 / Math.PI).toFixed(3)])), at: this.gripA?.[k] != null ? +(this.gripA[k] * 180 / Math.PI).toFixed(0) : null }; void hint; return out;
    };
    // The hand bone always goes where the forearm actually ends (the arm's two bones can't stretch, so a grip out of
    // reach leaves the hand short of it, never the skin between forearm and hand stretched after it).
    const handAt = (ih, iff) => p[ih].copy(_hY.set(0, D.fore, 0).applyQuaternion(q[iff])).add(p[iff]);
    // Holding on (per hand, outside the posture solves): a grip a little beyond the arm's reach is reached by bringing
    // the shoulder forward (up to REACH_SH); one further away than that (a control at an odd angle, a vehicle bent in
    // a crash) or gone (lost: the fork broke off) is let go. The hand then goes to a braced spot ahead of the chest
    // and takes hold again once the grip is back within reach for a moment. t: how far onto the grip the hand is.
    const grab = (k, S, c, G) => {
      const g = (this.grab ||= {})[k] ||= { t: 1, near: 0 }, dt = s.dt ?? 1 / 60;
      const over = c.distanceTo(S) - (D.upper + D.fore) * 0.99 - G.length() * 0.9;
      const lost = !!this.lost?.[k], hold = !lost && (g.t > 0.99 ? over < REACH_SH + 0.03 : over < REACH_SH - 0.03);
      g.near = hold ? g.near + dt : 0;
      g.t = hold ? (g.t >= 1 || g.near > 0.25 ? Math.min(1, g.t + dt / 0.3) : g.t) : Math.max(0, g.t - dt / 0.12);
      return { t: g.t, over };
    };
    const arm = (k, S, iu, iff, ih, hint) => {
      if (this.opts.eye) return; // (only where the head is: eyePoint)
      let c = hands[k]; const rest = this.restN?.[k], r = radii[k] ?? 0.03, G = this.hand.G(k, rest ? 0 : r), M = new THREE.Matrix4();
      const X = (axes[k] || V(k === 'R' ? -1 : 1, 0, 0)).clone().normalize().multiplyScalar(this.hand.thumb[k]);
      let free = false;
      if (!rest && !this.solving) {
        const gr = grab(k, S, c, G), sx = k === 'R' ? 1 : -1;
        if (gr.t < 1) { // letting go / taking hold: towards a braced spot ahead of the chest (cheap two-bone arm, below)
          const brace = V(sx * 0.07, -0.3, -0.3).applyQuaternion(q[B.spine]).add(S), e = gr.t * gr.t * (3 - 2 * gr.t);
          c = brace.lerp(c, e); free = true;
        } else if (gr.over > 0) S = S.clone().addScaledVector(c.clone().sub(S).normalize(), Math.min(gr.over, REACH_SH)); // (the shoulder comes forward to reach)
      }
      const Y = c.clone().sub(S); Y.addScaledVector(X, -Y.dot(X)).normalize();
      const Z = V(), W = V();
      if (!rest && !free) { // a hand on a bar: the most comfortable arm that holds it (see comfortArm)
        if (this.rimAt && this.gripA?.[k] == null) { // first solve on a wheel: also choose where round the rim to hold (1 to 4 o'clock)
          let bestA = null;
          // not where a spoke meets the rim: a hand (about 9 cm across) plus the spoke takes about 0.32 rad of a 19 cm rim
          const clear = (a0) => { const at3 = k === 'R' ? Math.PI / 2 - a0 : Math.PI / 2 + a0; return this.C.spokes.every((sp) => Math.abs(Math.atan2(Math.sin(at3 - sp), Math.cos(at3 - sp))) > 0.32); };
          for (let a0 = 0.55; a0 <= 2.1; a0 += 0.075) { if (!clear(a0)) continue; const g = this.rimAt(k, a0), Xa = g.axis.clone().normalize().multiplyScalar(this.hand.thumb[k]);
            delete this.armSol?.[k]; const o2 = comfortArm(k, S, g.c, Xa, G, hint), cc = o2.angles.cost; if (!bestA || cc < bestA.c) bestA = { c: cc, a0, sol: { ...this.armSol[k] } }; }
          (this.gripA ||= {})[k] = bestA.a0; this.armSol[k] = bestA.sol;
          const g = this.rimAt(k, bestA.a0); c.copy(g.c); hands[k] = g.c; axes[k] = g.axis; X.copy(g.axis).normalize().multiplyScalar(this.hand.thumb[k]);
          this.grips[k] = { r, c: g.c, axis: g.axis };
        }
        if (this.rimAt && this.solving && this.gripA?.[k] != null) { // while the posture is being solved, the grip may move round the rim too
          const clear = (a0) => { const at3 = k === 'R' ? Math.PI / 2 - a0 : Math.PI / 2 + a0; return this.C.spokes.every((sp) => Math.abs(Math.atan2(Math.sin(at3 - sp), Math.cos(at3 - sp))) > 0.32); };
          let bestA = null; const a00 = this.gripA[k], keep = this.armSol?.[k] && { ...this.armSol[k] };
          for (const a0 of [a00 - 0.1, a00, a00 + 0.1]) { if (a0 < 0.55 || a0 > 2.1 || !clear(a0)) continue; if (keep) this.armSol[k] = { ...keep };
            const g = this.rimAt(k, a0), Xa = g.axis.clone().normalize().multiplyScalar(this.hand.thumb[k]), cc = comfortArm(k, S, g.c, Xa, G, hint).angles.cost; if (!bestA || cc < bestA.c) bestA = { c: cc, a0, sol: { ...this.armSol[k] } }; }
          if (bestA) { this.gripA[k] = bestA.a0; this.armSol[k] = bestA.sol; const g = this.rimAt(k, bestA.a0); c.copy(g.c); hands[k] = g.c; axes[k] = g.axis; X.copy(g.axis).normalize().multiplyScalar(this.hand.thumb[k]); this.grips[k] = { r, c: g.c, axis: g.axis }; }
        }
        const sol = comfortArm(k, S, c, X, G, hint);
        Y.copy(sol.Y); Z.crossVectors(X, Y); W.copy(sol.W);
        limb(S, W, D.upper, D.fore, sol.pole, iu, iff, -1);
        handAt(ih, iff); q[ih].setFromRotationMatrix(M.makeBasis(X, Y, Z));
        const Yf = V(0, 1, 0).applyQuaternion(q[iff]), Xf = V(1, 0, 0).applyQuaternion(q[iff]), Xh = X.clone().addScaledVector(Yf, -X.dot(Yf));
        if (Xh.lengthSq() > 1e-6) { const tw = Math.atan2(V().crossVectors(Xf, Xh).dot(Yf), Xf.dot(Xh.normalize())); q[iff].premultiply(new THREE.Quaternion().setFromAxisAngle(Yf, tw / 2)); }
        return;
      }
      const frameUp = () => { if (rest) { Z.copy(rest); Y.addScaledVector(Z, -Y.dot(Z)).normalize(); X.crossVectors(Y, Z).normalize(); } else Z.crossVectors(X, Y); W.copy(c).addScaledVector(X, -G.x).addScaledVector(Y, -G.y).addScaledVector(Z, -G.z); };
      for (let it = 0; it < 4; it++) {
        frameUp();
        limb(S, W, D.upper, D.fore, rest ? hint : gripPole(S, W, D.upper, D.fore, hint, X), iu, iff, -1);
        const f = W.clone().sub(p[iff]).normalize(); if (!rest) f.addScaledVector(X, -f.dot(X)); if (f.lengthSq() > 1e-6) Y.copy(f.normalize());
      }
      frameUp();
      limb(S, W, D.upper, D.fore, rest ? hint : gripPole(S, W, D.upper, D.fore, hint, X), iu, iff, -1);
      handAt(ih, iff); q[ih].setFromRotationMatrix(M.makeBasis(X, Y, Z));
      // the forearm takes half the twist between elbow and hand (the radius rolls over the ulna along its length)
      const Yf = V(0, 1, 0).applyQuaternion(q[iff]), Xf = V(1, 0, 0).applyQuaternion(q[iff]), Xh = X.clone().addScaledVector(Yf, -X.dot(Yf));
      if (Xh.lengthSq() > 1e-6) { const tw = Math.atan2(V().crossVectors(Xf, Xh).dot(Yf), Xf.dot(Xh.normalize())); q[iff].premultiply(new THREE.Quaternion().setFromAxisAngle(Yf, tw / 2)); }
    };
    // feet on the floor (a seat that declares one, with nothing to press): each ankle at its height above the floor,
    // the shin leaning 12 degrees forward of vertical and the thigh reaching it from the hip; the feet a little wider
    // than the hips
    if (this.floorY != null && !bars) for (const [k, hip] of [['R', this.hipR], ['L', this.hipL]]) {
      const ph = this.shinLean, ay = this.floorY + (D.ankleH ?? 0.07), ky = ay + D.shin * Math.cos(ph), dy = hip.y - ky;
      const dz = Math.sqrt(Math.max(0, D.thigh * D.thigh - dy * dy)) * 0.995, kz = hip.z - dz;
      feet[k] = V(hip.x * (1.25 + (this.splay || 0) * 1.5), ay, kz - D.shin * Math.sin(ph));
    }
    const kS = kR.clone(); kS.x += this.splay || 0; // (knees apart)
    limb(this.hipR, feet.R, D.thigh, D.shin, bars && this.opts.ride ? this.rideKnee('R', feet.R) : kS, B.thighR, B.shinR, 1);
    limb(this.hipL, feet.L, D.thigh, D.shin, bars && this.opts.ride ? this.rideKnee('L', feet.L) : V(-kS.x, kS.y, kS.z), B.thighL, B.shinL, 1);
    // hands at rest lie on the thighs' top surface two thirds of the way to the knee, a hand on a gently curved surface
    // (a grip on a broad bar across the thigh, thumbs inboard)
    if (this.restHands) for (const [k, it] of [['R', B.thighR], ['L', B.thighL]]) {
      radii[k] = 0.2; axes[k] = V(k === 'R' ? -1 : 1, 0, 0);
      // a hand at rest lies on a surface: the palm on the thigh's top, two thirds of the way to the knee at most, at
      // the point where the wrist is a relaxed reach from the shoulder (85% of the arm), so the elbow stays bent
      const sh = k === 'R' ? this.shR : this.shL, G0 = this.hand.G(k, 0), n = V(0, 0, -1).applyQuaternion(q[it]), along = V(0, 1, 0).applyQuaternion(q[it]);
      const surf = (t) => V(0, t * D.thigh, -((D.thighTop ?? 0.075) + (this.o.bulk || 0) * 1.5)).applyQuaternion(q[it]).add(p[it]), wrist = (t) => surf(t).addScaledVector(along, -G0.y).addScaledVector(n, -G0.z);
      const want = 0.85 * (D.upper + D.fore); let lo = 0.05, hi = 0.7;
      for (let m2 = 0; m2 < 24; m2++) { const m = (lo + hi) / 2; if (wrist(m).distanceTo(sh) < want) lo = m; else hi = m; }
      hands[k] = surf((lo + hi) / 2); (this.restN ||= {})[k] = n; // (radius 0.2: only how the fingers relax over the curve)
    }
    this.grips = { R: { r: radii.R ?? 0.03, c: hands.R, axis: axes.R }, L: { r: radii.L ?? 0.03, c: hands.L, axis: axes.L } };
    arm('R', this.shR, B.uArmR, B.fArmR, B.handR, eR);
    arm('L', this.shL, B.uArmL, B.fArmL, B.handL, V(-eR.x, eR.y, eR.z));
  }
}


const sameHands = (a, b) => a === b || (!!a && !!b && a.length === b.length && a.every((v, i) => v === b[i] || (!!v && !!b[i] && v.distanceToSquared(b[i]) < 1e-8)));
const sameSig = (a, b) => a === b || (!!a && !!b && a.every((v, i) => Math.abs(v - b[i]) < 1e-4));
// a frame of whoever sits in it (crew.js buildCrew's update)
export function updater(rig) {
  let last = null; const smooth = { pitch: 0, roll: 0, yaw: 0, thr: 0.4, steer: 0, look: 0, lean: 0, tuck: 0, foot: 0, bikeLean: 0, shift: 0 };
  return (c, dt) => {
      const k = Math.min(1, (dt || 0.016) * 12), s = smooth;
      const tgt = { pitch: clamp(c.pitch || 0, -1, 1), roll: clamp(c.roll || 0, -1, 1), yaw: clamp(c.yaw || 0, -1, 1), thr: clamp(c.throttle ?? 0.4, 0, 1), steer: clamp(c.steer || 0, -1.7, 1.7) };
      tgt.look = clamp(-(tgt.roll * 0.35 + tgt.yaw * 0.25) + tgt.steer * 0.25, -0.6, 0.6);
      if (rig.ctl === 'bars') { tgt.lean = clamp(c.lean || 0, -0.6, 0.6); tgt.tuck = clamp(c.tuck || 0, 0, 1); tgt.foot = clamp(c.foot || 0, 0, 1); tgt.bikeLean = clamp(c.bikeLean || 0, -1, 1); tgt.shift = clamp(c.shift || 0, -1, 1); s.hands = c.hands || null; }
      let moving = false;
      for (const a in tgt) { const kk = a === 'look' ? k * 0.35 : k; const v = s[a] + (tgt[a] - s[a]) * kk; if (Math.abs(v - tgt[a]) > 1e-3) moving = true; s[a] = v; }
      // g-forces (c.gf: the specific force in the rig's frame, in g; (0, 1, 0) sitting still): the body lags the
      // vehicle's acceleration on a damped spring (about 2 Hz, a little bounce after a jolt), capped so a crash's spike
      // throws it hard but not without limit
      if (c.gf) {
        const sw = s.sw ||= { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }, h = Math.min(dt || 0.016, 0.05), W2 = 160, Z2 = 2 * 0.45 * Math.sqrt(W2);
        const ux = clamp(-c.gf.x, -2.5, 2.5), uy = clamp(c.gf.y - 1, -2, 4), uz = clamp(-c.gf.z, -2.5, 2.5);
        for (const [a, va, u] of [['x', 'vx', ux], ['y', 'vy', uy], ['z', 'vz', uz]]) { sw[va] += (W2 * (u - sw[a]) - Z2 * sw[va]) * h; sw[a] += sw[va] * h; if (Math.abs(sw[va]) > 0.01) moving = true; }
      }
      s.dt = dt || 0.016;
      // nothing has changed since the last pose (controls settled, the same grips, the body still): keep it (the
      // arm solves are the expensive part of a frame's crew work)
      const hs = s.hands, sig = s.sw ? [s.sw.x, s.sw.y, s.sw.z] : null, grabbing = ['R', 'L'].some((k) => rig.grab?.[k] && rig.grab[k].t < 1 && !rig.lost?.[k]); // (a hand waiting to take hold again)
      const same = !moving && !grabbing && last && sameHands(last.hands, hs) && sameSig(last.sig, sig);
      last = { hands: hs && hs.map((v) => v && v.clone()), sig };
      if (same) return false;
      rig.pose(s);
      return moving;
  };
}
