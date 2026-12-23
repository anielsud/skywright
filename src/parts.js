// Parts library. Conventions: forward = -Z, up = +Y, right = +X. Meters / kg / Newtons.
import * as THREE from 'three';
import { M } from './materials.js';
import { PM, SKIN_TILE, lightGeometry } from './planeMaterials.js';
import { indexAttr } from './shapes.js';
import { modelOf } from './partModels.js';
import { gearLegDetailed, strutLegs, cockpitBuild, openCockpitBuild, airlinerNoseBuild, glassNoseBuild, landLightBuild, navLightBuild } from './partDetail.js';

// ---------- geometry helpers ----------
// Body of revolution around Z. profile: [[z, r], ...] nose (most negative z) first.
// u = along length, v = around (0 = top, 0.25 = right side, 0.75 = left side).
// uv1 is in metres for the panel-skin texture: u = z, v = arc length around the widest section (rounded so the
// texture wraps without a seam).
export function revolve(profile, { segs = 32, sy = 1, sx = 1, yOff = null, cap = false } = {}) {
  const z0 = profile[0][0], z1 = profile[profile.length - 1][0];
  const rMax = Math.max(...profile.map((p) => p[1])) * (sx + sy) / 2, half = SKIN_TILE / 2;
  const circ = Math.max(1, Math.round((2 * Math.PI * rMax) / half)) * half;
  const nj = profile.length, row = segs + 1, ends = cap ? [[0, true], [nj - 1, false]].filter(([j]) => !(profile[j][1] < 0.01)) : [], n = nj * row + ends.length; // (cap: the open ends closed with a flat disc: front faces -z, back faces +z)
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), uv1 = new Float32Array(n * 2), idx = new Uint32Array((nj - 1) * segs * 6 + ends.length * segs * 3), S = new Float64Array(row), C = new Float64Array(row);
  for (let i = 0; i <= segs; i++) { const th = (i / segs) * Math.PI * 2; S[i] = Math.sin(th); C[i] = Math.cos(th); }
  for (let j = 0, k = 0; j < nj; j++) {
    const z = profile[j][0], r = profile[j][1], yo = yOff ? yOff(z) : 0, u = (z - z0) / (z1 - z0);
    for (let i = 0; i <= segs; i++, k++) { pos[k * 3] = S[i] * r * sx; pos[k * 3 + 1] = C[i] * r * sy + yo; pos[k * 3 + 2] = z; uv[k * 2] = u; uv[k * 2 + 1] = i / segs; uv1[k * 2] = z; uv1[k * 2 + 1] = (i / segs) * circ; }
  }
  let q = 0;
  for (let j = 0; j < nj - 1; j++) for (let i = 0; i < segs; i++) { const a = j * row + i, b = a + row; idx[q++] = a; idx[q++] = b; idx[q++] = b + 1; idx[q++] = a; idx[q++] = b + 1; idx[q++] = a + 1; }
  ends.forEach(([j, front], e) => {
    const c = nj * row + e, z = profile[j][0]; pos[c * 3 + 1] = yOff ? yOff(z) : 0; pos[c * 3 + 2] = z; uv[c * 2] = front ? 0 : 1; uv[c * 2 + 1] = 0.5; uv1[c * 2] = z;
    for (let i = 0; i < segs; i++) { const a = j * row + i; idx[q++] = c; idx[q++] = front ? a : a + 1; idx[q++] = front ? a + 1 : a; }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  g.setIndex(indexAttr(idx)); g.computeVertexNormals();
  return g;
}

// smooth profile from a few control points (catmull-rom in (z,r))
export function smoothProfile(pts, n = 28) {
  const curve = new THREE.SplineCurve(pts.map(([z, r]) => new THREE.Vector2(z, r)));
  return curve.getPoints(n).map((p) => [p.x, Math.max(0, p.y)]);
}

// How far a body's middle line rises or droops along it (userData.body, .tube: rise): 257 heights evenly from its first z to its last, for whoever
// follows its skin (planeDetail.js, skinBlend.js); at(b, z): the height there.
export function riseOf(prof, f) { const z = prof.map((q) => q[0]), a = Math.min(...z), b = Math.max(...z); return Float64Array.from({ length: 257 }, (_, i) => f(a + (b - a) * (i / 256))); }
export function riseAt(b, z) { const r = b.rise; if (!r) return 0; const z0 = b.prof[0][0], t = Math.min(256, Math.max(0, ((z - z0) / (b.prof.at(-1)[0] - z0)) * 256)), i = Math.min(255, Math.floor(t)); return r[i] + (r[i + 1] - r[i]) * (t - i); }

export function airfoil(n, thick, camber) {
  // returns closed loop of [x(0..1 chord, LE=0), y] going TE->upper->LE->lower->TE
  const up = [], lo = [];
  for (let i = 0; i <= n; i++) {
    const x = 0.5 * (1 - Math.cos((i / n) * Math.PI));
    const yt = 5 * thick * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
    const yc = camber * 4 * x * (1 - x);
    up.push([x, yc + yt]); lo.push([x, yc - yt]);
  }
  return { up, lo };
}

// Build a lofted surface between sections. Each section: {x, y, zLE, chord}. Chord range [c0, c1] fraction.
export function loft(sections, c0, c1, thick, camber, n = 10, capStart = true, capEnd = true) {
  const { up, lo } = airfoil(40, thick, camber);
  const sample = (arr, x) => { // linear interp of airfoil y at chord fraction x
    for (let i = 1; i < arr.length; i++) if (arr[i][0] >= x) { const a = arr[i - 1], b = arr[i]; const t = (x - a[0]) / (b[0] - a[0] || 1); return a[1] + (b[1] - a[1]) * t; }
    return arr[arr.length - 1][1];
  };
  const xs = [];
  for (let i = 0; i <= n; i++) { const t = i / n; xs.push(c0 + (c1 - c0) * (0.5 - 0.5 * Math.cos(t * Math.PI))); }
  // ring: upper from c1->c0, lower from c0->c1
  const ring = [];
  for (let i = n; i >= 0; i--) ring.push([xs[i], sample(up, xs[i])]);
  for (let i = 1; i < n; i++) ring.push([xs[i], sample(lo, xs[i])]);
  const R = ring.length, pos = [], idx = [], uvs = [], uv1 = []; // uv1: metres (chordwise z, spanwise x) for the panel skin
  sections.forEach((s, k) => { for (const [cx, cy] of ring) { pos.push(s.x, s.y + cy * s.chord, s.zLE + cx * s.chord); uvs.push(cx * s.chord * 0.25, s.x * 0.25 + (cy > 0 ? 0 : 0.5)); uv1.push(s.zLE + cx * s.chord, s.x); } });
  for (let k = 0; k < sections.length - 1; k++) for (let i = 0; i < R; i++) {
    const a = k * R + i, b = k * R + ((i + 1) % R), c = (k + 1) * R + ((i + 1) % R), d = (k + 1) * R + i;
    idx.push(a, d, c, a, c, b);
  }
  const addCap = (k, flip) => {
    const base = pos.length / 3, s = sections[k];
    let mx = 0, my = 0; for (const [cx, cy] of ring) { mx += cx; my += cy; } mx /= R; my /= R;
    pos.push(s.x, s.y + my * s.chord, s.zLE + mx * s.chord); uvs.push(0, 0); uv1.push(s.zLE + mx * s.chord, s.x);
    for (let i = 0; i < R; i++) { const a = k * R + i, b = k * R + ((i + 1) % R); flip ? idx.push(base, b, a) : idx.push(base, a, b); } // root faces -x, tip faces +x
  };
  if (capStart) addCap(0, false);
  if (capEnd) addCap(sections.length - 1, true);
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2));
  g.setIndex(idx);
  g = g.toNonIndexed(); g.computeVertexNormals();
  return g;
}

// ---------- part builders ----------

function wheel(r, w) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.TorusGeometry(r * 0.72, r * 0.3, 12, 24), PM.tyre());
  tire.scale.z = w / (r * 0.6); tire.rotation.y = Math.PI / 2; g.add(tire);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.48, r * 0.48, w * 0.8, 16), M.aluminum());
  hub.rotation.z = Math.PI / 2; g.add(hub);
  return g;
}

function gearLeg({ len, r, w = null, color = 0xdddddd, fairing = false, bogie = false, steer = false, tail = false, lv = 0 }) {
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
  if (lv) return strutLegs(g, { stations: [-len * 0.18, len * 0.18], y: -1.0 + r * 0.78, w: 0.05, c: 0.13, paint: PM.skin(color), kind: 'float' }); // N-struts, routed by gearRoute.js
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
    return strutLegs(g, { stations: [-len * 0.25, len * 0.25], y: -h + 0.03, w: 0.07, c: 0.12, paint: M.paint(color), kind: 'skid' }); // cross tubes, routed by gearRoute.js
  }
  const tipF = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.06, 8, 12, Math.PI / 2), M.paint(color)); tipF.rotation.y = Math.PI / 2; tipF.position.set(0, -h + 0.22, -len / 2); g.add(tipF);
  for (const dz of [-len * 0.25, len * 0.25]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, h, 8), M.steel()); st.position.set(0, -h / 2, dz); g.add(st); }
  return g;
}

// ---------- the library ----------
const C = { white: 0xf2f2ee, red: 0xc8102e, yellow: 0xf2b705, blue: 0x1d4e89, gray: 0x8a9099, darkgray: 0x4a4f57, orange: 0xe8601c, green: 0x2e6b3f, navy: 0x1b2a41 };

export const PARTS = {};
// Every mesh gets a uv1 (panel-skin UVs): revolve()/loft() make real ones; small primitives get a constant one so they
// share the skin material (fewer materials, and merged parked planes keep one mesh per colour).
export function ensureUv1(obj) {
  obj.traverse((m) => { const g = m.geometry; if (m.isMesh && g.attributes.uv1 === undefined) g.setAttribute('uv1', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); });
  return obj;
}
// build(color, { detail }): detail 0 (default) is the plain part every physics query uses (partInfo); 1-2 add the
// visual-only detail of partDetail.js. Builders read it as lv.
// A part without a build of its own is a model (partModels.js; what made it: tools/models/parts/).
export function def(p) { const b = p.build; p.build = b ? (c, o) => ensureUv1(b(c, o?.detail || 0)) : (c, o) => modelOf(p.id, c, o?.detail || 0); PARTS[p.id] = p; }

// --- Fuselages ---
def({ id: 'fus_light', cat: 'fuselage', name: 'Light Cabin', desc: 'Four-seat high-wing cabin. The classic trainer body.', mass: 380, hp: 900, color: C.white });
def({ id: 'fus_sport', cat: 'fuselage', name: 'Sport Body', desc: 'Slim aerobatic fuselage. Light and nimble.', mass: 180, hp: 700, color: C.red });
def({ id: 'fus_fighter', cat: 'fuselage', name: 'Fighter Body', desc: 'Area-ruled jet fuselage with intake cheeks.', mass: 2200, hp: 2400, color: C.gray });
def({ id: 'fus_airliner', cat: 'fuselage', name: 'Airliner Tube', desc: 'A long pressurised cabin with 120 windows. Bring big wings.', mass: 14000, hp: 9000, color: C.white });
def({ id: 'fus_cargo', cat: 'fuselage', name: 'Cargo Hauler', desc: 'Fat, strong freighter body.', mass: 9000, hp: 9000, color: C.green, ramp: { z0: 4.4, z1: 8.4, door: -4.6 } });
def({ id: 'fus_pod', cat: 'fuselage', name: 'Mini Pod', desc: 'Short stubby pod. Great for twin-boom or outrigger builds.', mass: 120, hp: 500, color: C.yellow });
def({ id: 'fus_boom', cat: 'fuselage', name: 'Tail Boom', desc: 'Thin carbon tube. Push the tail further back.', mass: 45, hp: 300, color: C.darkgray });
def({ id: 'fus_glider', cat: 'fuselage', name: 'Glider Body', desc: 'Long slender sailplane fuselage.', mass: 120, hp: 450, color: C.white });

// --- Cockpits / noses ---
def({ id: 'ck_bubble', cat: 'cockpit', name: 'Bubble Canopy', desc: 'All-round view glass bubble. Sits on top of a body.', mass: 60, hp: 250, color: C.darkgray, eye: [0, 0.25, 0.1],
  build: (c, lv) => {
    if (lv) return cockpitBuild('ck_bubble', c, lv); // detail: the whole cockpit inside the glass (bubbleCockpit.js; skinBlend seats it)
    const g = new THREE.Group();
    const glass = new THREE.Mesh(new THREE.SphereGeometry(0.5, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), PM.canopy()); glass.scale.set(0.9, 0.85, 2.0); g.add(glass);
    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.025, 6, 40), PM.skin(c)); frame.rotation.x = Math.PI / 2; frame.scale.set(0.9, 2.0, 1); g.add(frame);
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.02, 6, 20, Math.PI), PM.skin(c)); arch.scale.set(0.95, 0.9, 1); arch.position.z = -0.25; g.add(arch);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.6, 0.15), PM.seat()); seat.position.set(0, 0.1, 0.45); g.add(seat);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 0.22), M.black()); panel.position.set(0, 0.07, -0.55); g.add(panel);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), M.pilot()); helmet.position.set(0, 0.28, 0.2); g.add(helmet);
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 8, -0.9, 1.8, 1.0, 0.7), M.visor()); visor.position.copy(helmet.position); visor.rotation.y = Math.PI; g.add(visor);
    return g;
  } });
def({ id: 'ck_fighter', cat: 'cockpit', name: 'Fighter Canopy', desc: 'Gold-tinted teardrop canopy with an ejection seat.', mass: 150, hp: 300, color: C.gray, eye: [0, 0.35, 0.2],
  build: (c, lv) => {
    if (lv) return cockpitBuild('ck_fighter', c);
    const g = new THREE.Group();
    const glass = new THREE.Mesh(revolve(smoothProfile([[-1.6, 0.02], [-0.8, 0.42], [0.3, 0.5], [1.4, 0.3], [2.0, 0.04]], 24), { segs: 24, sy: 1.15 }), PM.canopy(0x6b5524));
    g.add(glass);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 3.6), PM.skin(c)); sill.position.y = -0.03; g.add(sill);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 0.14), PM.seat()); seat.position.set(0, 0.28, 0.46); seat.rotation.x = -0.25; g.add(seat);
    const coaming = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.4), M.black()); coaming.position.set(0, 0.14, -0.55); g.add(coaming);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), M.pilot()); helmet.position.set(0, 0.3, 0.2); g.add(helmet);
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 8, -0.9, 1.8, 1.0, 0.7), M.visor()); visor.position.copy(helmet.position); visor.rotation.y = Math.PI; g.add(visor);
    return g;
  } });
def({ id: 'ck_airliner', cat: 'cockpit', name: 'Airliner Nose', desc: 'Flight deck with wrap-around windscreen. Bolts to the front of a tube.', mass: 1600, hp: 2500, color: C.white, eye: [0, 0.4, -2.4],
  build: (c, lv) => {
    if (lv) return airlinerNoseBuild(c, PM.skin(c)); // detail: windscreen cut into the skin, flight deck and crew seats
    const g = new THREE.Group();
    const prof = smoothProfile([[-4.6, 0], [-4.4, 0.7], [-3.4, 1.4], [-1.8, 1.82], [0, 1.9]], 24), yOff = (z) => (z + 0) * -0.04;
    g.add(new THREE.Mesh(revolve(prof, { segs: 40, yOff, cap: true }), PM.skin(c))); g.userData.tube = { prof, rise: riseOf(prof, yOff) };
    const ws = new THREE.Mesh(new THREE.SphereGeometry(1.86, 24, 8, Math.PI * 0.3, Math.PI * 0.4, Math.PI * 0.3, Math.PI * 0.12), PM.windscreen());
    ws.position.set(0, 0.0, -1.7); ws.scale.set(1, 1, 1.25); ws.rotation.y = Math.PI / 2 + Math.PI; g.add(ws);
    const radome = new THREE.Mesh(new THREE.SphereGeometry(0.72, 16, 12), PM.skin(0x30343a)); radome.position.z = -4.25; radome.scale.z = 0.5; g.add(radome);
    return g;
  } });
def({ id: 'ck_glassnose', cat: 'cockpit', name: 'Greenhouse Nose', desc: 'Framed glass nose, like an old bomber.', mass: 220, hp: 400, color: C.navy, eye: [0, 0.1, -0.6],
  build: (c, lv) => {
    if (lv) return glassNoseBuild(c); // detail: framed panes of real glass, a gun in the nose ring, the bomb aimer's station inside
    const g = new THREE.Group();
    const glass = new THREE.Mesh(new THREE.SphereGeometry(0.7, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), PM.canopy()); glass.rotation.x = -Math.PI / 2; glass.scale.z = 1.4; g.add(glass);
    for (let i = 0; i < 6; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.018, 6, 24, Math.PI), PM.skin(c)); r.rotation.z = (i / 6) * Math.PI; r.rotation.y = Math.PI / 2; r.scale.set(1.4, 1, 1); const h = new THREE.Group(); h.rotation.x = 0; h.add(r); g.add(h); }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.04, 8, 32), PM.skin(c)); g.add(ring);
    return g;
  } });
def({ id: 'ck_open', cat: 'cockpit', name: 'Open Cockpit', desc: 'Windscreen, leather seat and a pilot with goggles. Wind in your hair.', mass: 40, hp: 150, color: 0x6b4226, eye: [0, 0.35, 0.25],
  build: (c, lv) => {
    if (lv) return openCockpitBuild(c); // detail: seat for a crew.js pilot
    const g = new THREE.Group();
    const ws = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.25, 16, 1, true, -0.9, 1.8), PM.canopy()); ws.position.set(0, 0.12, -0.2); ws.rotation.y = Math.PI; g.add(ws);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.05, 8, 24), PM.skin(c)); rim.rotation.x = Math.PI / 2; rim.scale.set(1, 1.4, 1); g.add(rim); g.userData.rim = rim; // skinBlend swaps it for a coaming along the seam
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.4, 12), PM.skin(0x5a4632)); body.position.set(0, 0.05, 0.15); g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), M.paint(0x6b4226, 'matte')); head.position.set(0, 0.36, 0.12); g.add(head);
    const goggles = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 6, 16), M.chrome()); goggles.position.set(0, 0.38, 0.03); g.add(goggles);
    const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.5), M.paint(0xffffff, 'matte')); scarf.position.set(0.08, 0.25, 0.4); scarf.rotation.y = 0.2; g.add(scarf);
    return g;
  } });

// --- Wings ---
const wingDef = (id, name, desc, mass, hp, color, o) => def({ id, cat: 'wing', name, desc, mass, hp, color, attach: 'wing', wing: o });
wingDef('w_trainer', 'Trainer Wing', 'Straight, thick, gentle stall. Forgiving.', 110, 1100, C.white, { span: 5.4, root: 1.6, tip: 1.4, sweep: 0.05, dihedral: 2, thick: 0.15, camber: 0.04, strips: ['flap', 'flap', 'aileron'], flaps: true });
wingDef('w_taper', 'Tapered Wing', 'Efficient tapered wing for fast props.', 150, 1200, C.white, { span: 5.8, root: 2.2, tip: 1.1, sweep: 0.3, dihedral: 4, thick: 0.13, camber: 0.03, strips: ['flap', 'aileron', 'aileron'], flaps: true, roundel: true });
wingDef('w_ellipse', 'Elliptical Wing', 'Graceful elliptical planform, as seen on famous fighters.', 220, 1500, C.green, { span: 5.6, root: 2.4, tip: 0.5, sweep: 0.15, dihedral: 5, thick: 0.13, camber: 0.025, planform: 'ellipse', strips: ['flap', 'aileron', 'aileron'], flaps: true, roundel: true });
wingDef('w_swept', 'Swept Jet Wing', 'Swept back for speed. Stalls harder.', 500, 2600, C.gray, { span: 5.2, root: 4.2, tip: 1.3, sweep: 3.2, dihedral: -2, thick: 0.07, camber: 0.01, strips: ['flap', 'aileron', 'aileron'], flaps: true, roundel: true, ar: 3.5 });
wingDef('w_delta', 'Delta Wing', 'Huge triangle. High AoA, lots of drag when you pull.', 800, 3200, C.gray, { span: 4.6, root: 9, tip: 0.8, sweep: 7.6, dihedral: 0, thick: 0.05, camber: 0, strips: ['ctrl', 'ctrl', 'ctrl'], hinge: 0.85, ar: 2.0, roundel: true });
wingDef('w_glider', 'Glider Wing', 'Long, skinny, glides forever.', 95, 700, C.white, { span: 9.0, root: 1.0, tip: 0.45, sweep: 0.15, dihedral: 3, thick: 0.14, camber: 0.04, strips: ['flap', 'flap', 'aileron'], flaps: true });
wingDef('w_airliner', 'Airliner Wing', 'Giant swept wing with plenty of fuel and lift.', 7000, 30000, C.white, { span: 16, root: 7, tip: 1.8, sweep: 7.5, dihedral: 5, thick: 0.11, camber: 0.025, strips: ['flap', 'flap', 'aileron'], flaps: true, slats: true });
wingDef('w_stub', 'Stub Wing', 'Short, strong. Good for hanging engines on.', 60, 900, C.yellow, { span: 2.4, root: 1.3, tip: 1.1, sweep: 0.1, dihedral: 0, thick: 0.14, camber: 0.02, strips: ['fixed', 'aileron'], flaps: false });

// --- Tail surfaces ---
const tailDef = (id, name, desc, mass, hp, color, o, isFin = false) => def({ id, cat: 'tail', name, desc, mass, hp, color, attach: isFin ? 'fin' : 'wing', wing: o });
tailDef('t_hstab', 'Tailplane', 'Horizontal stabilizer with elevator. Use a pair at the back.', 25, 500, C.white, { span: 1.8, root: 1.1, tip: 0.7, sweep: 0.3, dihedral: 0, thick: 0.1, camber: 0, strips: ['ctrl', 'ctrl'], hinge: 0.62 });
tailDef('t_vfin', 'Vertical Fin', 'Fin and rudder. Keeps the nose pointing forwards.', 25, 500, C.white, { span: 1.6, root: 1.5, tip: 0.8, sweep: 0.9, thick: 0.1, strips: ['ctrl', 'ctrl'], hinge: 0.62 }, true);
tailDef('t_jet_hstab', 'Swept Tailplane', 'Swept all-moving tail for jets.', 140, 1200, C.gray, { span: 2.8, root: 2.4, tip: 0.9, sweep: 1.9, dihedral: -4, thick: 0.06, camber: 0, strips: ['ctrl', 'ctrl'], hinge: 0.3 });
tailDef('t_jet_vfin', 'Swept Fin', 'Tall swept fin for jets.', 150, 1200, C.gray, { span: 2.9, root: 3.2, tip: 1.1, sweep: 2.6, thick: 0.06, strips: ['ctrl', 'ctrl'], hinge: 0.7 }, true);
tailDef('t_big_hstab', 'Airliner Tailplane', 'Big swept tailplane for heavies.', 900, 9000, C.white, { span: 6.5, root: 4.2, tip: 1.6, sweep: 3.4, dihedral: 6, thick: 0.09, camber: 0, strips: ['ctrl', 'ctrl'], hinge: 0.68 });
tailDef('t_big_vfin', 'Airliner Fin', 'Tall fin for heavies.', 900, 9000, C.blue, { span: 7.0, root: 5.8, tip: 2.2, sweep: 4.6, thick: 0.09, strips: ['ctrl', 'ctrl'], hinge: 0.7 }, true);
tailDef('t_canard', 'Canard', 'Small fore-plane. Mount near the nose for that futuristic look.', 30, 500, C.white, { span: 1.4, root: 0.9, tip: 0.5, sweep: 0.5, dihedral: 0, thick: 0.08, camber: 0, strips: ['ctrl'], hinge: 0.5 });

// --- Engines ---
def({ id: 'e_piston', cat: 'engine', name: 'Piston 180 hp', desc: 'Four-cylinder flat engine with two-blade prop. Putt-putt.', mass: 150, hp: 600, color: C.white,
  engine: { type: 'prop', thrust: 3400, vmax: 85, sound: 'piston', idleRpm: 700, maxRpm: 2700, cyl: 4 } });
def({ id: 'e_radial', cat: 'engine', name: 'Radial 1,400 hp', desc: 'Nine big cylinders, three blades, a glorious rumble.', mass: 750, hp: 1500, color: C.green,
  engine: { type: 'prop', thrust: 14000, vmax: 165, sound: 'radial', idleRpm: 600, maxRpm: 2600, cyl: 9 } });
def({ id: 'e_turboprop', cat: 'engine', name: 'Turboprop', desc: 'Turbine-driven four-blade prop. Smooth and strong.', mass: 520, hp: 1400, color: C.white,
  engine: { type: 'prop', thrust: 21000, vmax: 190, sound: 'turboprop', idleRpm: 1000, maxRpm: 2000, cyl: 0, spool: 1.5 } });
def({ id: 'e_electric', cat: 'engine', name: 'Electric Fan', desc: 'Silent-ish ducted electric fan. Instant power, high whine.', mass: 60, hp: 400, color: 0x2a9d8f,
  engine: { type: 'prop', thrust: 2500, vmax: 110, sound: 'electric', idleRpm: 0, maxRpm: 9000, cyl: 0 } });
def({ id: 'e_jet_small', cat: 'engine', name: 'Small Turbojet', desc: 'Light jet engine. Needs speed to shine.', mass: 300, hp: 900, color: C.gray,
  engine: { type: 'jet', thrust: 13000, spool: 2.5, sound: 'jet' } });
def({ id: 'e_jet_ab', cat: 'engine', name: 'Afterburning Turbojet', desc: 'Fighter engine. Push throttle past 95% for the afterburner.', mass: 1600, hp: 2000, color: C.darkgray,
  engine: { type: 'jet', thrust: 55000, ab: 85000, spool: 3.5, sound: 'jet' } });
def({ id: 'e_turbofan', cat: 'engine', name: 'Big Turbofan', desc: 'High-bypass airliner engine. Huge thrust, slow spool.', mass: 2600, hp: 4000, color: C.white,
  engine: { type: 'jet', thrust: 70000, spool: 5, sound: 'fan' } });
def({ id: 'e_rocket', cat: 'engine', name: 'Rocket Booster', desc: 'Pure chaos: fires when throttle > 50%, burns 20 s unless you change it. No refills!', mass: 450, hp: 700, color: C.orange,
  engine: { type: 'rocket', thrust: 90000, burn: 20, sound: 'rocket' } });

// --- Helicopter rotors ---
// Main rotors lift straight up along the mast. Throttle is the collective: in Arcade, middle = hover.
// A single main rotor twists the body the other way; a tail rotor cancels that and gives rudder control.
def({ id: 'r_main', cat: 'rotor', name: 'Main Rotor', desc: 'Two-blade helicopter rotor. Mount on top, over the middle. Needs a tail rotor!', mass: 220, hp: 900, color: C.darkgray,
  engine: { type: 'rotor', thrust: 12000, sound: 'turboprop', idleRpm: 1000, maxRpm: 2000, spool: 2.5 } });
def({ id: 'r_main4', cat: 'rotor', name: 'Four-Blade Rotor', desc: 'Bigger, smoother four-blade rotor for heavier helicopters.', mass: 600, hp: 2000, color: C.darkgray,
  engine: { type: 'rotor', thrust: 52000, sound: 'turboprop', idleRpm: 1000, maxRpm: 2000, spool: 3 } });
def({ id: 'r_tail', cat: 'rotor', name: 'Tail Rotor', desc: 'Small side rotor for the end of the tail. Stops the spin and lets the rudder turn you.', mass: 30, hp: 300, color: C.darkgray,
  engine: { type: 'tailrotor', thrust: 0, idleRpm: 1000, maxRpm: 2000 } });

// --- Landing gear (origin = strut top; wheel ray down) ---
const gearDef = (id, name, desc, mass, hp, opts, gearInfo) => def({ id, cat: 'gear', name, desc, mass, hp, color: 0xdddddd, attach: 'gear', gear: gearInfo,
  build: (c, lv) => gearLeg({ ...opts, color: c, lv }) });
gearDef('g_nose', 'Nose Wheel', 'Steerable nose wheel. Rudder steers on the ground.', 25, 260, { len: 0.95, r: 0.22, steer: true, fairing: false }, { len: 0.95, r: 0.22, steer: true, brake: false, limit: 4.5, k: 2.2 });
gearDef('g_main', 'Main Gear Leg', 'Spring-steel leg with a faired wheel. Use one each side.', 35, 380, { len: 1.05, r: 0.28, fairing: true }, { len: 1.05, r: 0.28, steer: false, brake: true, limit: 5.0, k: 3 });
gearDef('g_tail', 'Tail Wheel', 'Little steerable tail wheel for taildraggers.', 10, 160, { len: 0.38, r: 0.12, steer: true, tail: true }, { len: 0.38, r: 0.12, steer: true, brake: false, limit: 4.0, k: 1.2 });
gearDef('g_bush', 'Bush Tires', 'Giant soft tires. Land anywhere.', 60, 500, { len: 1.2, r: 0.45, w: 0.4 }, { len: 1.2, r: 0.45, steer: false, brake: true, limit: 7.5, k: 3 });
gearDef('g_retract', 'Retractable Gear', 'Folds away with G. Less drag, more speed.', 120, 900, { len: 1.5, r: 0.36 }, { len: 1.5, r: 0.36, steer: false, brake: true, retract: true, limit: 4.5, k: 6 });
gearDef('g_retract_nose', 'Retractable Nose Gear', 'Steerable nose gear that folds away.', 80, 700, { len: 1.6, r: 0.3, steer: true }, { len: 1.6, r: 0.3, steer: true, brake: false, retract: true, limit: 4.5, k: 4 });
gearDef('g_bogie', 'Heavy Bogie', 'Four-wheel airliner bogie. Handles huge weights.', 900, 9000, { len: 2.8, r: 0.6, bogie: true }, { len: 2.8, r: 0.6, steer: false, brake: true, retract: true, limit: 4.0, k: 40, wheels: 4 });
def({ id: 'g_float', cat: 'gear', name: 'Float', desc: 'Pontoon float. Land on water! (Skids on ground.)', mass: 90, hp: 700, color: C.white, attach: 'gear',
  gear: { float: true, len: 1.0, r: 0.35, flen: 5.2, limit: 6, k: 3 }, build: (c, lv) => float_({ len: 5.2, r: 0.4, color: c, lv }) });
def({ id: 'g_skid', cat: 'gear', name: 'Helicopter Skid', desc: 'Landing skid for helicopters. Use one each side.', mass: 30, hp: 600, color: 0x4a4f57, attach: 'gear',
  gear: { float: true, skid: true, flen: 3.0, clen: 0.95, cr: 0.11, limit: 6, k: 3 }, build: (c, lv) => skid({ len: 3.0, h: 1.0, color: c, lv }) });

// --- Car parts: a Car Engine drives every wheel marked drive. Throttle = go, stick left/right = steer, pull back = reverse.
def({ id: 'c_motor', cat: 'car', name: 'Car Engine', desc: 'V8 with a blower. Drives the car wheels. Throttle to go, pull the stick back to reverse.', mass: 220, hp: 900, color: C.red,
  engine: { type: 'drive', thrust: 5000, vmax: 50, sound: 'v8', idleRpm: 800, maxRpm: 2700, cyl: 8 } });
const carWheel = (id, name, desc, mass, r, len, w, steer) => def({ id, cat: 'car', name, desc, mass, hp: 700, color: 0x2a2a2a, attach: 'gear',
  gear: { len, r, steer, brake: true, drive: true, limit: 8, k: 3 }, build: (c, lv) => gearLeg({ len, r, w, steer, color: c, lv }) });
carWheel('c_wheel', 'Car Wheel', 'Driven wheel with a fat tyre. Put them at the back.', 30, 0.36, 0.35, 0.3, false);
carWheel('c_wheel_steer', 'Steering Wheel', 'Driven wheel that steers. Put them at the front.', 32, 0.36, 0.35, 0.3, true);
carWheel('c_monster', 'Monster Wheel', 'Huge bouncy monster-truck wheel. Drives and steers.', 120, 0.8, 0.6, 0.6, true);

// --- Extras ---
def({ id: 'x_nosecone', cat: 'extra', name: 'Nose Cone', desc: 'Pointy aerodynamic nose cap.', mass: 30, hp: 300, color: C.darkgray });
def({ id: 'x_tailcone', cat: 'extra', name: 'Tail Cone', desc: 'Tapered tail end.', mass: 40, hp: 300, color: C.white });
def({ id: 'x_tank', cat: 'extra', name: 'Drop Tank', desc: 'Streamlined pod. Adds weight down low.', mass: 160, hp: 300, color: C.gray });
def({ id: 'x_ballast', cat: 'extra', name: 'Ballast Weight', desc: '250 kg lead block. Fix (or ruin) your balance.', mass: 250, hp: 2000, color: 0x555555 });
def({ id: 'x_smoke', cat: 'extra', name: 'Smoke Generator', desc: 'Airshow smoke! Toggle with the smoke button (or Space).', mass: 20, hp: 200, color: C.red, smoke: true });
def({ id: 'x_navlight', cat: 'extra', name: 'Strobe Light', desc: 'Blinking position light. Red on the left, green on the right, white strobe in the middle.', mass: 2, hp: 80, color: 0xeeeeee, light: 'nav',
  build: (c, lv) => { if (lv) return navLightBuild(c); // detail: a teardrop housing with a coloured lens (planeDetail colours and aims it)
    const g = new THREE.Group(); const base = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.06, 10), PM.skin(c)); g.add(base);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), M.light(0xffffff).clone()); bulb.position.y = 0.05; g.add(bulb); g.userData.bulb = bulb; return g; } });
def({ id: 'x_landlight', cat: 'extra', name: 'Landing Light', desc: 'Bright spotlight for night landings.', mass: 4, hp: 80, color: 0xcccccc, light: 'landing',
  build: (c, lv) => { if (lv) return landLightBuild(c); // detail: bezel, reflector bowl, glowing lamp, cover glass
    const g = new THREE.Group(); const h = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.15, 14), PM.skin(c)); h.rotation.x = Math.PI / 2; g.add(h);
    const lens = new THREE.Mesh(lightGeometry(new THREE.CircleGeometry(0.11, 14), 2), PM.light()); lens.userData.planeLight = true; lens.position.z = -0.08; lens.rotation.y = Math.PI; g.add(lens); return g; } });
def({ id: 'x_rcs', cat: 'extra', name: 'RCS Thrusters', desc: 'Little gas jets for steering in space, where wings and rudders do nothing. Rockets have some built in.', mass: 40, hp: 300, color: C.white, rcs: true });
def({ id: 'x_strut', cat: 'extra', name: 'Strut', desc: 'Structural strut. Connect wings for biplanes.', mass: 12, hp: 400, color: 0x888888 });
def({ id: 'x_pylon', cat: 'extra', name: 'Pylon', desc: 'Vertical mounting pylon. Hang engines lower or higher.', mass: 40, hp: 600, color: C.gray });

export const CATEGORIES = [
  { id: 'fuselage', name: 'Bodies', icon: '▬' },
  { id: 'cockpit', name: 'Cockpits', icon: '◓' },
  { id: 'wing', name: 'Wings', icon: '◢' },
  { id: 'tail', name: 'Tails', icon: '▲' },
  { id: 'engine', name: 'Engines', icon: '✇' },
  { id: 'gear', name: 'Gear', icon: '◉' },
  { id: 'rotor', name: 'Rotors', icon: '✢' },
  { id: 'car', name: 'Car', icon: '🚗' },
  { id: 'bike', name: 'Bike', icon: '🏍️' },
  { id: 'boat', name: 'Boat', icon: '🚤' },
  { id: 'extra', name: 'Extras', icon: '✦' },
];

export const PAINTS = [0xf2f2ee, 0xc8102e, 0xf2b705, 0x1d4e89, 0x8a9099, 0x4a4f57, 0xe8601c, 0x2e6b3f, 0x1b2a41, 0x7b2d8b, 0x111111, 0x6fb7e9, 0xd9c7a3, 0xff6fa8];

// --- per-part derived info (bbox, hull sample points) ---
const infoCache = new Map();
export function partInfo(id) {
  if (infoCache.has(id)) return infoCache.get(id);
  const p = PARTS[id];
  const obj = p.build(p.color);
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  // hull points: support points of all vertices along 26 directions
  const dirs = [];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) dirs.push(new THREE.Vector3(x, y, z).normalize());
  const best = dirs.map(() => ({ d: -Infinity, v: new THREE.Vector3() })), nd = dirs.length, D = new Float64Array(nd * 3), top = new Float64Array(nd).fill(-Infinity), seen = []; dirs.forEach((d, k) => d.toArray(D, k * 3));
  obj.traverse((m) => {
    if (!m.isMesh || m.userData.isDisc || m.userData.cosmetic || m.material?.blending === THREE.AdditiveBlending) return;
    const pos = m.geometry.attributes.position, n = pos.count, e = m.matrixWorld.elements, W = new Float64Array(n * 3), plain = !pos.isInterleavedBufferAttribute && !pos.normalized && pos.itemSize === 3, A = pos.array;
    for (let i = 0; i < n; i++) {
      const x = plain ? A[i * 3] : pos.getX(i), y = plain ? A[i * 3 + 1] : pos.getY(i), z = plain ? A[i * 3 + 2] : pos.getZ(i), w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
      const X = (W[i * 3] = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w), Y = (W[i * 3 + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w), Z = (W[i * 3 + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w);
      for (let k = 0; k < nd; k++) { const d = X * D[k * 3] + Y * D[k * 3 + 1] + Z * D[k * 3 + 2]; if (d > top[k]) { top[k] = d; best[k].v.set(X, Y, Z); } }
    }
    if (!m.material?.transparent) seen.push([m.geometry, W]); // (in part space already: the volume below)
  });
  const hull = [];
  for (const b of best) if (!hull.some((h) => h.distanceTo(b.v) < 0.05)) hull.push(b.v.clone());
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  // volume centroid (signed tetrahedra) for a better mass centre; fall back to bbox centre
  let vol = 0; const cen = new THREE.Vector3();
  for (const [g, W] of seen) {
    const idx = g.index, n = idx ? idx.count : W.length / 3;
    for (let i = 0; i < n; i += 3) {
      const i0 = (idx ? idx.getX(i) : i) * 3, i1 = (idx ? idx.getX(i + 1) : i + 1) * 3, i2 = (idx ? idx.getX(i + 2) : i + 2) * 3;
      const ax = W[i0], ay = W[i0 + 1], az = W[i0 + 2], bx = W[i1], by = W[i1 + 1], bz = W[i1 + 2], cx = W[i2], cy = W[i2 + 1], cz = W[i2 + 2];
      const v = (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
      vol += v; cen.x += v * (ax + bx + cx) / 4; cen.y += v * (ay + by + cy) / 4; cen.z += v * (az + bz + cz) / 4;
    }
  }
  let centroid = center.clone();
  if (Math.abs(vol) > 1e-4) { const cc = cen.divideScalar(vol); if (box.clone().expandByScalar(0.01).containsPoint(cc)) centroid = cc; }
  const info = { box, size, center, centroid, hull, surfaces: obj.userData.surfaces || [] };
  infoCache.set(id, info);
  return info;
}
