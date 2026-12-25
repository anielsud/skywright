// The bubble, the fighter's canopy, the airliner's nose and the open cockpit. (index.mjs: how these become models.)
import * as THREE from 'three';
import { LivePanel, sweep } from '../../../src/liveDisplays.js';
import { M } from '../../../src/materials.js';
import { Bag, FDW, FIGHTER_GLASS, FW, MCP_WIN, OPEN_WELL, V, bar, clipGeometry, fdGlassMat, fdLinerMat, fdMat, fdSw, norm, overheadLayout, pipe, ringLoft, seatGeo, tube } from '../../../src/partDetail.js';
import { flightDeckGlass, leatherMat } from '../../../src/partMaterials.js';
import { revolve, riseOf, smoothProfile } from '../../../src/parts.js';
import { PM } from '../../../src/planeMaterials.js';
import { fixNormals, mergeGeometries } from '../../../src/shapes.js';
import { tubeOf } from '../../../src/tubeFast.js';
import { bubbleInterior } from './bubble.mjs';
import { boxObstacle, fighterGlassR, insideRows, mx, revolveZ, smoothPts, tubeOfSections } from './common.mjs';
import { fighterInterior } from './jet.mjs';

export const MODELS = {};

export const _e = new THREE.Euler(), _q = new THREE.Quaternion();

// a frame bow following a glass cross-section: half-width w and height h of the section at z, from just below the base
function bowGeo(w, h, z, rad, y0 = -0.06) {
  const pts = [V(-w, y0, z)];
  for (let i = 0; i <= 16; i++) { const a = Math.PI * (i / 16); pts.push(V(-Math.cos(a) * w, Math.sin(a) * h, z)); }
  pts.push(V(w, y0, z));
  return pipe(pts, rad, 6, 60);
}

// Detail build of the glazed cockpits. Replaces the plain part's boxes: everything inside fits under the glass.
// The glass carries a skirt below its base (hidden): kern/build/joins.h clips it to the body skin and shows it when seated.
function cockpitBuild(id, color, lv = 2) {
  const g = new THREE.Group(), b = new Bag(), nb = new Bag(), paint = PM.skin(color), black = M.black(), seatM = PM.seat();
  if (id === 'ck_bubble') {
    const a = 0.45, bb = 1.0, c = 0.425;
    const dome = new THREE.SphereGeometry(1, 56, 22, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(a, c, bb);
    g.add(new THREE.Mesh(dome, PM.canopy()));
    const skirt = new THREE.Mesh((() => { const s = new THREE.CylinderGeometry(1, 1, 0.5, 56, 1, true); s.scale(a, 1, bb); s.translate(0, -0.25, 0); return s; })(), PM.canopy());
    skirt.visible = false; skirt.userData.glassSkirt = true; g.add(skirt);
    // windscreen bow and the rear hoop of the sliding hood (they follow the glass)
    for (const [z, rad] of [[-0.6, 0.018], [0.42, 0.014]]) { const k = Math.sqrt(1 - (z / bb) ** 2); b.add(bowGeo(a * k + 0.006, c * k + 0.006, z, rad), paint); }
    bubbleInterior(g, b, nb, lv); // the cockpit under it (bubbleCockpit.js): panel, glareshield, consoles, seat, side panels, floor
  } else if (id === 'ck_fighter') {
    const glass = revolveZ(smoothPts(FIGHTER_GLASS, 40), 48, 1.15);
    g.add(new THREE.Mesh(glass, PM.canopy(0x6b5524)));
    // windscreen bow (thick) and the canopy arch, following the glass section
    for (const [z, rad] of [[-0.62, 0.026], [0.78, 0.02]]) { const r = fighterGlassR(z); b.add(bowGeo(r + 0.006, r * 1.15 + 0.006, z, rad, -r * 0.35), paint); }
    // the cockpit under it (jetCockpit.js): ejection seat on rails, consoles, side-stick, panel, glare shield, HUD, mirrors
    fighterInterior(g, b, nb, paint);
  }
  b.to(g); nb.to(g, true);
  return g;
}

// Detail build of the open cockpit: windscreen, coaming rim, a padded seat; the pilot (or driver) comes from crew.js.
// The windscreen is a little curved, raked screen in a metal frame standing on the front of the coaming (its base at the
// group origin): kern/build/joins.h moves it onto the seam when the cockpit is seated in a body, and leaves it untrimmed.
function openCockpitBuild(color) {
  const g = new THREE.Group(), b = new Bag();
  const screen = new THREE.Group(), sb = new Bag(), Rw = 0.34, A = 0.75, H = 0.24, rake = 0.55;
  const wsG = new THREE.CylinderGeometry(Rw, Rw, H, 20, 1, true, Math.PI - A, 2 * A); wsG.translate(0, H / 2, Rw); // front of the arc at z = 0
  const tilt = new THREE.Matrix4().makeRotationX(rake); wsG.applyMatrix4(tilt); // top leaning back
  const glass = new THREE.Mesh(wsG, PM.canopy(0x3c5262)); glass.userData.screenGlass = true; glass.castShadow = false; screen.add(glass);
  const arc = (y) => { const o = []; for (let i = 0; i <= 12; i++) { const a = Math.PI - A + 2 * A * (i / 12); o.push(V(Math.sin(a) * Rw * 1.01, y, Rw + Math.cos(a) * Rw * 1.01).applyMatrix4(tilt)); } return o; };
  sb.add(pipe(arc(H), 0.011, 6, 40), M.chrome()); // top rail
  for (const i of [0, 12]) { const p = arc(0)[i], q = arc(H)[i]; sb.add(bar(p, q, 0.022, 0.022, true, 6), M.chrome()); } // side posts
  const foot = arc(0); sb.add(pipe(foot, 0.014, 6, 40), M.darkMetal()); // base strip on the coaming
  sb.to(screen); screen.position.set(0, 0.03, -0.52); g.add(screen); g.userData.screen = screen;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.06, 10, 32), leatherMat(color)); rim.rotation.x = Math.PI / 2; rim.scale.set(1, 1.4, 1); g.add(rim); g.userData.rim = rim; // padded coaming (kern/build/joins.h swaps it for one along the seam)
  const st = seatGeo(0.4, 0.5, 0.36, 0.3); st.translate(0, -0.36, 0.32); b.add(st, PM.seat());
  const hrest = new THREE.CapsuleGeometry(0.06, 0.12, 4, 10); hrest.rotateZ(Math.PI / 2); hrest.scale(1, 1, 0.6); hrest.translate(0, 0.17, 0.48); b.add(hrest, PM.seat());
  // dash under the coaming's front: the instruments, and where a steering column goes in (on a car body it hangs from
  // the deck, its ends in the footwell's sides; under a plane's coaming it is the instrument panel)
  const pf = mx([0, -0.19, -0.5], [-0.15, 0, 0]), dash = new THREE.BoxGeometry(0.47, 0.2, 0.025); dash.applyMatrix4(pf); b.add(dash, M.black());
  const nb = new Bag(); for (let i = 0; i < 3; i++) { const d = new THREE.CircleGeometry(0.03, 12); d.applyMatrix4(pf.clone().multiply(mx([-0.12 + i * 0.12, 0.02, 0.0135]))); nb.add(d, PM.dial()); }
  { // their needles (liveDisplays.js): the revs, the speed, and a fuel gauge that stays put
    const lp = new LivePanel(null, { basic: true }), at = (one) => sweep(0, one, Math.PI * 0.75, Math.PI * 2.25, -0.02, 1.03), F = (i) => pf.clone().multiply(mx([-0.12 + i * 0.12, 0.02, 0.0135]));
    for (const [i, src, one, col] of [[0, 'rpmK', 1, '#ff6a1a'], [1, 'spd', 50, '#f2f2f2'], [2, 0.7, 1, '#f2f2f2']]) lp.needle(F(i), { src, at: at(one), len: 0.022, w: 0.0024, z: 0.0008, color: col, hub: 2.4, hubCol: '#2a2b2e' });
    lp.to(g); }
  b.to(g); nb.to(g, true);
  g.userData.fit = [{ kind: 'seat', p: [0, -0.393, 0.18], w: 0.22, d: 0.2 }];
  // the pilot or driver (crew.js) on that seat, the seat point where the hips settle; pedals on the well's floor
  { const P = [0, -0.219, 0.241], S = 0.84, at = (x, y, z) => [x - P[0], y - P[1], z - P[2]]; // (controls: part units from the seat point)
    g.userData.seats = [{ p: P, s: S, fit: { at: [0, -0.36, 0.32], dims: [0.4, 0.5, 0.36, 0.3], floor: OPEN_WELL.floor, feet: 'pedals' },
      controls: { pedY: at(0, OPEN_WELL.floor, 0)[1], pedZ: at(0, 0, -0.2)[2] } }]; }
  // what the driver must keep clear of: the padded coaming (the rim torus's inside: 0.4 - 0.06 across, x1.4 long, 6 cm
  // above and below its centre line; closed ahead of it, the deck), the well under it (OPEN_WELL's opening, and the
  // footwell ahead of it) and the dash
  { const { a, b, fw, foot } = OPEN_WELL, ze = -b * Math.sqrt(1 - (fw / a) ** 2), ri = 0.4 - 0.06, rl = (0.4 - 0.06) * 1.4;
    const ell = (z, A, Bz) => (Math.abs(z) < Bz ? A * Math.sqrt(1 - (z / Bz) ** 2) : 0);
    g.userData.seats[0].obstacles = [{ name: 'coaming / well', below: 'walls', top: 0.06, inside: insideRows(ze - foot, b, 48, (z) => [ell(z, ri, rl), 10, -0.06, 2, Math.max(ell(z, a, b), z <= ze ? fw : 0)]) },
      boxObstacle('dash', pf, [0.47, 0.2, 0.025])]; }
  return g;
}

// Detail nose shape, in side view: crown line T, keel line B and half-width W along z (z = 0 joins the tube, r = 1.9).
// A 737's, traced off a side-on photo (scaled by its 1.83 m front door, the tip and the fuselage axis lined up): the
// tip hangs low, the crown runs up the long radome and the avionics bay at ~25 deg to the windscreen, steepens up
// the windscreen (~45 deg) and only then rounds over into the crown, well aft of the windows, so there is a deep brow of
// skin over them; the keel curves up gently. (The plain part, which physics reads, is unchanged.)
const NOSE_T = [[-4.6, -0.62], [-4.52, -0.42], [-4.38, -0.28], [-4.18, -0.13], [-3.98, -0.02], [-3.58, 0.18], [-3.18, 0.35], [-3.0, 0.43], [-2.8, 0.6], [-2.6, 0.82], [-2.38, 0.98], [-2.18, 1.1], [-1.98, 1.2], [-1.58, 1.36], [-1.18, 1.52], [-0.6, 1.74], [0, 1.9]];

const NOSE_B = [[-4.6, -0.62], [-4.55, -0.8], [-4.38, -0.97], [-4.18, -1.07], [-3.98, -1.13], [-3.58, -1.3], [-3.18, -1.4], [-2.78, -1.52], [-2.38, -1.6], [-1.98, -1.66], [-1.2, -1.78], [0, -1.9]];

const NOSE_W = [[-4.6, 0], [-4.52, 0.36], [-4.3, 0.72], [-3.9, 1.06], [-3.3, 1.42], [-2.5, 1.7], [-1.4, 1.87], [0, 1.9]];

function lineFn(pts) { // spline through (z, v), tabulated on a uniform z grid
  const s = new THREE.SplineCurve(pts.map(([z, v]) => new THREE.Vector2(z, v))).getPoints(160), z0 = pts[0][0], z1 = pts.at(-1)[0], N = 1024, t = new Float32Array(N + 1);
  for (let k = 0, i = 1; k <= N; k++) { const z = z0 + (z1 - z0) * (k / N); while (i < s.length - 1 && s[i].x < z) i++; const a = s[i - 1], c = s[i]; t[k] = a.y + (c.y - a.y) * Math.min(1, Math.max(0, (z - a.x) / (c.x - a.x || 1))); }
  return (z) => { const u = Math.min(1, Math.max(0, (z - z0) / (z1 - z0))) * N, k = Math.min(N - 1, Math.floor(u)); return t[k] + (t[k + 1] - t[k]) * (u - k); };
}

const nT = lineFn(NOSE_T), nB = lineFn(NOSE_B), nW = lineFn(NOSE_W);

// a point on the nose skin: z along, th round from the top (+ = right)
const nosePt = (z, th, k = 1) => { const T = nT(z), B = nB(z), mid = (T + B) / 2, c = Math.cos(th), h = c >= 0 ? T - mid : mid - B; return V(Math.sin(th) * nW(z) * k, mid + c * h * k, z); };

// flight-deck window set, measured off a 737's (side-on and head-on photos; heights over the fuselage axis, the deck's
// floor 0.6 under it): a shallow band between a sill line (0.40 at the front panes, rising aft) and a top line 0.82 up,
// just over the pilots' eyes, ending aft at the third side window's back edge (its lower corner cut back), under a
// deep brow of skin. Three panes a side: the wide front one, the sliding window beside the pilot, the small one aft.
// > 0 inside the glazing
const SILL = (z) => 0.4 + 0.045 * (z + 3.0), WTOPY = (z) => 0.82 + 0.02 * (z + 2.6), WAFT = (y) => -1.38 - 0.45 * Math.max(0, 0.67 - y);

const WPOST1 = 0.52, WPOST2 = -1.93; // the front/sliding window post's azimuth, the sliding/aft window post's z

const winVal = (z, th) => { const y = nosePt(z, th).y; return Math.min(y - SILL(z), WTOPY(z) - y, WAFT(y) - z, (1.3 - Math.abs(th)) * 0.8); };

// where a line y = lvl(z) crosses the skin at azimuth th (the skin rises aft there), and the azimuth of height y at z
const zOn = (th, lvl) => { let lo = -4.0, hi = -1.0; for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; if (nosePt(m, th).y - lvl(m) > 0) hi = m; else lo = m; } return hi; };

const thAt = (z, y) => { const T = nT(z), B = nB(z), mid = (T + B) / 2; return Math.acos(Math.min(1, Math.max(-1, (y - mid) / (y >= mid ? T - mid : mid - B)))); };

// the glazing's outline as [z, th], round from the left aft corner of the sill: sill, right aft edge, top, left aft edge
function winOutline(n = 30) {
  const fix = (lvl) => { let y = lvl(-2); for (let i = 0; i < 20; i++) y = lvl(WAFT(y)); return y; }; // (where the aft edge meets the line)
  // a line across the nose: by azimuth over the front (th0 either side), then by z along the side (where the skin runs
  // nearly level with it, so its azimuth is the well-defined one), to the aft edge at yEnd
  const line = (lvl, th0, yEnd, dir) => { const zA = zOn(th0, lvl), zB = WAFT(yEnd), pts = [];
    for (let i = 0; i <= n; i++) { const z = zB + (zA - zB) * (i / n); pts.push([z, -thAt(z, lvl(z))]); }
    for (let i = 1; i < n; i++) { const th = -th0 + 2 * th0 * (i / n); pts.push([zOn(th, lvl), th]); }
    for (let i = 0; i <= n; i++) { const z = zA + (zB - zA) * (i / n); pts.push([z, thAt(z, lvl(z))]); }
    return dir > 0 ? pts : pts.reverse().map(([z, th]) => [z, th]); };
  const ys = fix(SILL), yt = fix(WTOPY), out = [...line(SILL, 0.85, ys, 1)];
  for (let i = 1; i < 8; i++) { const y = ys + (yt - ys) * (i / 8), z = WAFT(y); out.push([z, thAt(z, y)]); }
  out.push(...line(WTOPY, 0.6, yt, -1));
  for (let i = 1; i < 8; i++) { const y = yt + (ys - yt) * (i / 8), z = WAFT(y); out.push([z, -thAt(z, y)]); }
  return out;
}

// the posts between the panes, each as [z, th] from the sill up: the centre one, the front panes' outer posts, and the
// posts between the sliding and aft side windows (upright in side view)
function winPosts() {
  const P = [];
  for (const th of [0, -WPOST1, WPOST1]) { const z0 = zOn(th, SILL), z1 = zOn(th, WTOPY), pts = []; for (let k = 0; k <= 8; k++) pts.push([z0 + (z1 - z0) * (k / 8), th]); P.push(pts); }
  for (const sx of [-1, 1]) { const z = WPOST2, y0 = SILL(z), y1 = WTOPY(z), pts = []; for (let k = 0; k <= 8; k++) { const y = y0 + (y1 - y0) * (k / 8); pts.push([z, sx * thAt(z, y)]); } P.push(pts); }
  return P;
}

const fdR = (x, y, w, h) => [x / FW, 1 - (y + h) / FDW, (x + w) / FW, 1 - y / FDW];

const FDA = { pfd: fdR(0, 0, 320, 256), nd: fdR(320, 0, 320, 256), eng: fdR(640, 0, 320, 256), isfd: fdR(960, 0, 64, 64), gear: fdR(960, 64, 64, 192),
  mcp: fdR(0, 256, 768, 64), efis: fdR(768, 256, 128, 64), clock: fdR(896, 256, 128, 64), cdu: fdR(0, 320, 160, 256), radio: fdR(160, 320, 192, 256), cb: fdR(352, 320, 160, 256),
  lowL: fdR(512, 320, 512, 64), lowR: fdR(512, 384, 512, 64), outb: fdR(512, 448, 256, 128), ovh: fdR(0, 576, 512, 384), door: fdR(512, 576, 256, 384), side: fdR(768, 576, 256, 384),
  plateA: fdR(1024, 0, 256, 256), plateB: fdR(1280, 0, 256, 256), plateC: fdR(1536, 0, 256, 256), face: fdR(1792, 0, 256, 256),
  bezel: fdR(1024, 256, 256, 256), fabric: fdR(1280, 256, 256, 256), carpet: fdR(1536, 256, 256, 256), fleece: fdR(1792, 256, 256, 256),
  leather: fdR(1024, 512, 256, 256), worn: fdR(1280, 512, 256, 256), visor: fdR(1536, 512, 256, 256), post: fdR(1792, 512, 256, 256),
  bulk: fdR(1024, 768, 256, 256), shell: fdR(1280, 768, 256, 256), lining: fdR(1536, 768, 256, 256) };

// a geometry's uv (0..1 over a face) into an atlas rect, or all of it onto a swatch
function fdUV(g, r) {
  norm(g); const a = g.attributes.uv;
  for (let k = 0; k < a.count; k++) if (typeof r === 'string') a.setXY(k, ...fdSw(r)); else a.setXY(k, r[0] + a.getX(k) * (r[2] - r[0]), r[1] + a.getY(k) * (r[3] - r[1]));
  return g;
}

// a quad a-b-c-d (uv 0,0 / 1,0 / 1,1 / 0,1) facing roughly `want`
function fdQuad(A, B, C, D, r, want) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...A.toArray(), ...B.toArray(), ...C.toArray(), ...D.toArray()], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  const n = B.clone().sub(A).cross(D.clone().sub(A)); g.setIndex(n.dot(want) >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]); g.computeVertexNormals();
  return fdUV(g, r);
}

const fdBox = (w, h, d, r, m) => { const g = fdUV(new THREE.BoxGeometry(w, h, d), r); if (m) g.applyMatrix4(m); return g; };

// uv projected along each vertex's main axis over the geometry's bounds (lofts, extrusions, seats: a material plate laid
// over each face), into an atlas rect. Flat faces: unweld it first (flat = true).
function fdTriUV(g, r, flat = false, seat = false) {
  if (flat && g.index) { g = g.toNonIndexed(); g.computeVertexNormals(); }
  norm(g); g.computeBoundingBox(); const bb = g.boundingBox, sz = bb.getSize(V()), P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
  const f = (p, k) => (p - bb.min.getComponent(k)) / Math.max(1e-4, sz.getComponent(k));
  let s0 = Infinity, s1 = -Infinity; if (seat) for (let i = 0; i < P.count; i++) { const t = P.getY(i) - P.getZ(i) * 0.8; s0 = Math.min(s0, t); s1 = Math.max(s1, t); }
  for (let i = 0; i < P.count; i++) { const ax = Math.abs(N.getX(i)), ay = Math.abs(N.getY(i)), az = Math.abs(N.getZ(i)), p = [P.getX(i), P.getY(i), P.getZ(i)];
    const [u, v] = seat ? [f(p[0], 0), (p[1] - p[2] * 0.8 - s0) / Math.max(1e-4, s1 - s0)] : ax >= ay && ax >= az ? [f(p[2], 2), f(p[1], 1)] : ay >= az ? [f(p[0], 0), f(p[2], 2)] : [f(p[0], 0), f(p[1], 1)]; // (a seat: across, and up the back then forward along the pan, without streaks)
    U.setXY(i, r[0] + u * (r[2] - r[0]), r[1] + v * (r[3] - r[1])); }
  return g;
}

// a ringLoft's uv: along the rings (u) and round each ring (v), into an atlas rect (its caps at the rect's middle)
function fdLoftUV(g, n, rings, r) {
  norm(g); const U = g.attributes.uv;
  for (let i = 0; i < U.count; i++) { const [u, v] = i < n * rings ? [Math.floor(i / n) / (rings - 1), (i % n) / Math.max(1, n - 1)] : [0.5, 0.5]; U.setXY(i, r[0] + u * (r[2] - r[0]), r[1] + v * (r[3] - r[1])); }
  return g;
}

// a display's bezel (local to its panel face, z out of the face): the frame's front ring (painted from the bezel plate:
// screws, soft keys, shading into the recess), its sides, and the recess walls down to the screen, which sits `d` back
function fdBezel(W, H, w, h, d, z0) {
  const r = FDA.bezel, at = (x, y) => [r[0] + (x / W + 0.5) * (r[2] - r[0]), r[1] + (y / H + 0.5) * (r[3] - r[1])], out = [];
  const q = (pts, uv, want) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap((p) => p.toArray()), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv.flat(), 2));
    const n = pts[1].clone().sub(pts[0]).cross(pts[3].clone().sub(pts[0])); g.setIndex(n.dot(want) >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]); g.computeVertexNormals(); out.push(norm(g)); };
  const O = [[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2]], I = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], dark = at(0, 0);
  for (let k = 0; k < 4; k++) { const j = (k + 1) % 4, f = (p, z) => V(p[0], p[1], z);
    q([f(O[k], z0), f(O[j], z0), f(I[j], z0), f(I[k], z0)], [at(...O[k]), at(...O[j]), at(...I[j]), at(...I[k])], V(0, 0, 1)); // front ring
    q([f(I[k], z0), f(I[j], z0), f(I[j], z0 - d), f(I[k], z0 - d)], [dark, dark, dark, dark], V(-(I[k][0] + I[j][0]), -(I[k][1] + I[j][1]), 0)); // recess walls (facing in)
    q([f(O[k], z0), f(O[j], z0), f(O[j], z0 - 0.012), f(O[k], z0 - 0.012)], [at(...O[k]), at(...O[j]), at(...O[j]), at(...O[k])], V(O[k][0] + O[j][0], O[k][1] + O[j][1], 0)); } // outer sides
  return mergeGeometries(out);
}

// The deck inside airlinerNoseBuild's skin (part coordinates; the nose looks along -z, the floor's top at FLOOR). Built
// round the crew's seats and controls: the yokes' columns stand in the floor at z -3.16 ahead of each seat, the rudder
// pedals hinge at the floor at z -3.03, the eyes are about 1.05 up. Returns the obstacles for the crew's posture solve.
function airlinerFlightDeck(g, bR, nbR, { SY, SZ, SEAT, FLOOR, zs, DY, DZ }) {
  const A = fdMat(), K = 0.97, kit = { black: M.black(), dark: M.darkMetal(), alu: M.aluminum(), rubber: M.rubber(), chrome: M.chrome() };
  // The furniture is laid out in deck coordinates and set down into the nose by (0, DY, DZ) (b, nb; the obstacles too);
  // what follows the skin (lining, window reveals and posts, visors) is built in place (bR, nbR)
  const SH = new THREE.Matrix4().makeTranslation(0, DY, DZ), shift = (bag) => ({ add: (geo, mat, m) => bag.add(geo, mat, m ? SH.clone().multiply(m) : SH), to: (...a) => bag.to(...a) });
  const b = shift(bR), nb = shift(nbR);
  // the lining's inner half-width at (z, y), and its top at (z, x), in deck coordinates
  const secHW = (z0, y0, k = K) => { const z = z0 + DZ, y = y0 + DY, T = nT(z), B = nB(z), mid = (T + B) / 2, h = (y >= mid ? T - mid : mid - B) * k, c = (y - mid) / h; return Math.abs(c) >= 1 ? 0 : Math.sqrt(1 - c * c) * nW(z) * k; };
  const topY = (z0, x, k = K) => { const z = z0 + DZ, T = nT(z), B = nB(z), mid = (T + B) / 2, s = Math.min(1, Math.abs(x) / (nW(z) * k)); return mid + Math.sqrt(1 - s * s) * (T - mid) * k - DY; };
  // lining: the nose's sections at 0.97, cut open at the windows (it hid them: the pilots saw grey where the glass is) and
  // below the floor
  { const lz = zs.filter((z) => z > -4.05 && z < -1.4 + DZ), LS = 96, lp = [], li = [], val = [];
    for (const z of lz) for (let i = 0; i <= LS; i++) { const t = (i / LS) * Math.PI * 2, th = t > Math.PI ? t - Math.PI * 2 : t, p = nosePt(z, th, K); lp.push(p.x, p.y, p.z); val.push(Math.min(z < -4.0 || z > -1.5 + DZ ? 1 : -winVal(z, th), p.y - (FLOOR + DY) + 0.06)); }
    for (let j = 0; j < lz.length - 1; j++) for (let i = 0; i < LS; i++) { const a = j * (LS + 1) + i, c = a + LS + 1; li.push(a, c, c + 1, a, c + 1, a + 1); }
    const liner = new THREE.BufferGeometry(); liner.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); liner.setIndex(li); liner.computeVertexNormals();
    g.add(new THREE.Mesh(clipGeometry(liner, Float32Array.from(val)) || liner, fdLinerMat())); }
  // window reveals: the lining turned out to the skin all round the glazing, and the posts between the panes cased in trim
  { const out = [], inn = []; for (const [z, th] of winOutline(40)) { out.push(nosePt(z, th, 1.0)); inn.push(nosePt(z, th, K - 0.002)); }
    const n = out.length, pos = [], idx = []; for (const p of [...out, ...inn]) pos.push(p.x, p.y, p.z);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(i, j, n + j, i, n + j, n + i, i, n + j, j, i, n + i, n + j); } // (both faces)
    const rv = new THREE.BufferGeometry(); rv.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rv.setIndex(idx); rv.computeVertexNormals();
    { const uv = []; for (const v of [0, 1]) for (let i = 0; i < n; i++) uv.push(i / n, v); rv.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); } bR.add(fdUV(rv, FDA.post), A);
    for (const [pi, post] of winPosts().entries()) { // (each cased across its run, a little past the sill and the top)
      const at = (t) => { const k = Math.min(post.length - 2, Math.max(0, Math.floor(t * (post.length - 1)))), f = t * (post.length - 1) - k; return [post[k][0] + (post[k + 1][0] - post[k][0]) * f, post[k][1] + (post[k + 1][1] - post[k][1]) * f]; };
      const w = pi ? 0.036 : 0.045, rings = [];
      for (let k = 0; k <= 8; k++) { const t = -0.05 + 1.1 * (k / 8), [z, th] = at(t), po = nosePt(z, th, 0.999), pin = nosePt(z, th, K - 0.01);
        const [za, tha] = at(t - 0.02), [zb, thb] = at(t + 0.02), tg = nosePt(zb, thb).sub(nosePt(za, tha)), nr = po.clone().sub(V(0, (nT(z) + nB(z)) / 2, z)), a = nr.cross(tg).normalize();
        rings.push([po.clone().addScaledVector(a, -w), po.clone().addScaledVector(a, w), pin.clone().addScaledVector(a, w * 0.8), pin.clone().addScaledVector(a, -w * 0.8)]); }
      bR.add(fdLoftUV(ringLoft(rings, true, true), 4, rings.length, FDA.post), A);
    }
    // the sliding windows' latch handles, on their aft frames
    for (const sx of [-1, 1]) { const z = WPOST2 - 0.05, th = sx * thAt(z, 1.22), p0 = nosePt(z, th, K - 0.01), p1 = nosePt(z - 0.05, th, K - 0.05); nbR.add(bar(p0, p1, 0.02, 0.02, true, 6), kit.black); nbR.add(bar(p1, p1.clone().add(V(-sx * 0.0, -0.09, 0.0)), 0.022, 0.022, true, 6), kit.black); }
  }
  // floor: blue-grey carpet, and each seat's tracks
  b.add(fdBox(2.2, 0.05, 2.3, FDA.carpet, mx([0, -0.12, -2.65])), A);
  for (const sx of [-1, 1]) for (const dx of [-0.13, 0.13]) b.add(bar(V(sx * 0.55 + dx, FLOOR + 0.012, -2.86), V(sx * 0.55 + dx, FLOOR + 0.012, -1.86), 0.035, 0.024), kit.alu);
  // back bulkhead with the flight-deck door in its frame, circuit-breaker panels either side
  { const bp = [0, 0, -1.5 + DZ]; for (let i = 0; i <= 48; i++) bp.push(...nosePt(-1.5 + DZ, (i / 48) * Math.PI * 2, K + 0.01).toArray()); // (the nose's section where it stands)
    const bk = new THREE.BufferGeometry(); bk.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bk.setIndex(Array.from({ length: 48 }, (_, i) => [0, i + 1, i + 2]).flat()); // (facing the deck) bk.computeVertexNormals();
    { const P = bk.attributes.position, uv = []; for (let i = 0; i < P.count; i++) uv.push(0.5 + P.getX(i) / 4, 0.5 + P.getY(i) / 4); bk.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); } bR.add(fdUV(bk, FDA.bulk), A);
    b.add(fdBox(0.74, 1.84, 0.03, 'door', mx([0, FLOOR + 0.92, -1.52])), A);
    b.add(fdQuad(V(0.36, FLOOR + 0.01, -1.536), V(-0.36, FLOOR + 0.01, -1.536), V(-0.36, FLOOR + 1.83, -1.536), V(0.36, FLOOR + 1.83, -1.536), FDA.door, V(0, 0, -1)), A);
    for (const [x, w] of [[-0.4, 0.06], [0.4, 0.06]]) b.add(fdBox(w, 1.9, 0.05, FDA.post, mx([x, FLOOR + 0.95, -1.52])), A);
    b.add(fdBox(0.86, 0.06, 0.05, FDA.post, mx([0, FLOOR + 1.9, -1.52])), A);
    nb.add(bar(V(-0.28, FLOOR + 1.0, -1.56), V(-0.14, FLOOR + 1.0, -1.56), 0.022, 0.022, true, 8), kit.alu); nb.add(bar(V(-0.28, FLOOR + 1.0, -1.537), V(-0.28, FLOOR + 1.0, -1.565), 0.02, 0.02, true, 6), kit.alu);
    for (const sx of [-1, 1]) b.add(fdQuad(V(sx * 0.52, 0.5, -1.504), V(sx * 1.02, 0.5, -1.504), V(sx * 1.02, 1.28, -1.504), V(sx * 0.52, 1.28, -1.504), FDA.cb, V(0, 0, -1)), A); }
  // main instrument panel (the pf plane: tilted back 0.3 at its top): side sections full height, the centre one only above
  // the pedestal; four displays (captain's PFD and ND, the engine display and the first officer's PFD) in bezels, the
  // standby instrument and landing-gear lever between them, knob strips below; outboard panels angled towards each pilot
  const pf = mx([0, 0.46, -3.3], [-0.3, 0, 0]), P = (x, y, z) => pf.clone().multiply(mx([x, y, z]));
  for (const sx of [-1, 1]) b.add(fdBox(0.61, 0.42, 0.06, FDA.face, P(sx * 0.495, 0, 0)), A);
  b.add(fdBox(0.38, 0.285, 0.06, FDA.face, P(0, 0.0675, 0)), A);
  const glassM = fdGlassMat(), screenAt = (cx, cy, w, h, r) => { // (the screen sunk 6 mm in its bezel, glass over it)
    const W = w / 0.87, H = h / 0.83, bz = fdBezel(W, H, w, h, 0.006, 0.044); bz.applyMatrix4(P(cx, cy, 0)); b.add(bz, A);
    const s = fdUV(new THREE.PlaneGeometry(w, h), r); s.applyMatrix4(P(cx, cy, 0.038)); b.add(s, A); const gl = new THREE.PlaneGeometry(w, h); gl.applyMatrix4(P(cx, cy, 0.0395)); nb.add(gl, glassM); };
  // the displays are live (liveDisplays.js, kern/screens.h): the PFDs, the ND and the engine display redrawn ~12 times a
  // second while the deck is watched, on one picture (the first officer's PFD shows the captain's); the gear's lights
  const lp = new LivePanel(null), live = (cx, cy, w, h, draw, same = null, hz = 12, key = null) => lp.screen(SH.clone().multiply(P(cx, cy, 0.0382)), w, h, { px: [320, 256], hz, z: 0, dark: true, glow: 0.95, draw, same, key });
  for (const cx of [-0.51, -0.215, 0.215, 0.51]) { const W = 0.26 / 0.87, H = 0.2 / 0.83, bz = fdBezel(W, H, 0.26, 0.2, 0.006, 0.044); bz.applyMatrix4(P(cx, 0.025, 0)); b.add(bz, A);
    const gl = new THREE.PlaneGeometry(0.26, 0.2); gl.applyMatrix4(P(cx, 0.025, 0.0395)); nb.add(gl, glassM); }
  // (each at its own pace, redrawn and uploaded only when what it shows changed: the attitude smooth, the map and the engines slower)
  const pfdL = live(-0.51, 0.025, 0.26, 0.2, 'airlinerPFD', null, 12, 'pfdKey'); live(-0.215, 0.025, 0.26, 0.2, 'airlinerND', null, 6, 'ndKey'); live(0.215, 0.025, 0.26, 0.2, 'airlinerENG', null, 4, 'engKey'); live(0.51, 0.025, 0.26, 0.2, null, pfdL);
  lp.screen(SH.clone().multiply(P(0, 0.04, 0.0309)), 0.06, 0.024, { px: [120, 48], hz: 4, z: 0, dark: true, glow: 0.95, draw: 'airlinerGear', key: 'gearKey' });
  lp.screen(SH.clone().multiply(P(0, 0.09, 0.0382)), 0.07, 0.07, { px: [96, 96], hz: 10, z: 0, dark: true, glow: 0.95, draw: 'airlinerISFD', key: 'attKey' }); // (the standby attitude, over its painted face)
  screenAt(0, 0.09, 0.07, 0.07, FDA.isfd);
  { const s = fdUV(new THREE.PlaneGeometry(0.1, 0.14), FDA.gear); s.applyMatrix4(P(0, -0.0, 0.0305)); b.add(s, A);
    nb.add(bar(V(0, 0, 0).applyMatrix4(P(0.022, -0.035, 0.03)), V(0, 0, 0).applyMatrix4(P(0.022, -0.02, 0.1)), 0.012, 0.012, true, 6), kit.alu); // the gear lever and its wheel-shaped knob
    const kn = new THREE.CylinderGeometry(0.022, 0.022, 0.014, 14); kn.rotateX(Math.PI / 2); kn.applyMatrix4(P(0.022, -0.02, 0.1)); nb.add(kn, kit.chrome); }
  for (const sx of [-1, 1]) { const s = fdUV(new THREE.PlaneGeometry(0.6, 0.1), sx < 0 ? FDA.lowL : FDA.lowR); s.applyMatrix4(P(sx * 0.495, -0.155, 0.0305)); b.add(s, A);
    for (let k = 0; k < 8; k++) if (k % 3 !== 1) { const kn = new THREE.CylinderGeometry(0.009, 0.01, 0.014, 10); kn.rotateX(Math.PI / 2); const u = sx < 0 ? 32 + k * 62 : 480 - k * 62; kn.applyMatrix4(P(sx * 0.495 + (u / 512 - 0.5) * 0.6, -0.155 + (0.5 - 28 / 64) * 0.1, 0.037)); nb.add(kn, kit.black); } }
  const wings = [];
  for (const sx of [-1, 1]) { const wm = pf.clone().multiply(mx([sx * 0.8, 0, 0], [0, -sx * 0.55, 0])).multiply(mx([sx * 0.13, 0, 0])); wings.push(wm);
    b.add(fdBox(0.26, 0.42, 0.06, FDA.face, wm), A); const s = fdUV(new THREE.PlaneGeometry(0.24, 0.12), FDA.outb); s.applyMatrix4(wm.clone().multiply(mx([0, 0.06, 0.0305]))); b.add(s, A); }
  // under the panel, the toe board (where the rudder pedals and the columns go into the floor), dark
  const toe = { a: V(0, FLOOR, -3.52), b: V(0, 0.27, -3.235) };
  b.add(fdQuad(V(-1.0, toe.a.y, toe.a.z), V(1.0, toe.a.y, toe.a.z), V(1.0, toe.b.y, toe.b.z), V(-1.0, toe.b.y, toe.b.z), FDA.plateC, V(0, 0.6, 1)), A);
  // glare shield: a flat anti-glare top out to the windscreen (its outline follows the lining), with the mode control panel
  // and the two EFIS control panels along its aft face, a padded lip
  const GZ = -3.255, GY0 = 0.65, GY1 = 0.75;
  { const hw = (z) => Math.max(0, secHW(z, GY1) - 0.012); let zt = GZ; while (hw(zt - 0.005) > 0.04 && zt > -3.9) zt -= 0.005;
    const sh = new THREE.Shape(), N = 18; sh.moveTo(-hw(GZ), -GZ); for (let i = 0; i <= N; i++) { const z = GZ + (zt - GZ) * (i / N); sh.lineTo(-hw(z), -z); } for (let i = N; i >= 0; i--) { const z = GZ + (zt - GZ) * (i / N); sh.lineTo(hw(z), -z); }
    const gs = new THREE.ExtrudeGeometry(sh, { depth: GY1 - GY0, bevelEnabled: false, curveSegments: 4 }); gs.rotateX(-Math.PI / 2); gs.translate(0, GY0, 0); b.add(fdTriUV(gs, FDA.fabric), A);
    const lip = new THREE.CylinderGeometry(0.018, 0.018, 2 * hw(GZ) - 0.02, 10); lip.rotateZ(Math.PI / 2); lip.translate(0, GY1 - 0.012, GZ + 0.004); b.add(fdUV(lip, FDA.fabric), A);
    b.add(fdBox(0.8, 0.08, 0.025, FDA.plateB, mx([0, 0.69, GZ + 0.0125])), A); { const s = fdUV(new THREE.PlaneGeometry(0.8, 0.08), FDA.mcp); s.translate(0, 0.69, GZ + 0.0255); b.add(s, A); }
    for (const [u0, u1] of MCP_WIN) { const kn = new THREE.CylinderGeometry(0.011, 0.012, 0.018, 12); kn.rotateX(Math.PI / 2); kn.translate(-0.4 + ((u0 + u1) / 2) * 0.8, 0.69 - 0.022, GZ + 0.034); nb.add(kn, kit.black); }
    for (const sx of [-1, 1]) { b.add(fdBox(0.22, 0.08, 0.025, FDA.plateB, mx([sx * 0.585, 0.69, GZ + 0.0125])), A); const s = fdUV(new THREE.PlaneGeometry(0.22, 0.08), FDA.efis); s.translate(sx * 0.585, 0.69, GZ + 0.0255); b.add(s, A);
      for (const dx of [-0.068, 0.068]) { const kn = new THREE.CylinderGeometry(0.013, 0.014, 0.02, 12); kn.rotateX(Math.PI / 2); kn.translate(sx * 0.585 + dx, 0.69 - 0.006, GZ + 0.035); nb.add(kn, kit.black); } }
    // the standby compass at the top of the centre post
    { const z = zOn(0, WTOPY) + 0.06 - DZ, y = topY(z, 0) - 0.05; nb.add(fdBox(0.07, 0.06, 0.07, 'knob', mx([0, y, z])), A); nb.add(bar(V(0, y + 0.03, z), V(0, topY(z, 0) + 0.01, z), 0.02, 0.02), kit.dark); }
  }
  // overhead panel: a box hung under the crown from just behind the windscreen's top back over the seats, sloping up aft
  // with the crown (a 737's starts right at the windscreen's top: it is the deck's ceiling there), its face full of switch
  // panels (the toggles stand out of it), grab handles at its front corners
  const OVH = { ZF: -2.85, ZA: -1.72, D: 0.16 };
  { const { ZF, ZA, D } = OVH, X = 0.36, yt = (z) => topY(z, X) - 0.006, yb = (z) => yt(ZF) - D + (yt(ZA) - yt(ZF)) * (z - ZF) / (ZA - ZF);
    OVH.y0 = yb(ZF); OVH.y1 = topY(ZA, 0);
    const c = { lfb: V(-X, yb(ZF), ZF), rfb: V(X, yb(ZF), ZF), lab: V(-X, yb(ZA), ZA), rab: V(X, yb(ZA), ZA), lft: V(-X, yt(ZF), ZF), rft: V(X, yt(ZF), ZF), lat: V(-X, yt(ZA), ZA), rat: V(X, yt(ZA), ZA) };
    b.add(fdQuad(c.lfb, c.rfb, c.rab, c.lab, FDA.ovh, V(0, -1, 0.2)), A); // (its lettering's top towards the back: upright to a pilot looking up)
    for (const sx of [-1, 1]) { const [f, a2, ft, at] = sx < 0 ? [c.lfb, c.lab, c.lft, c.lat] : [c.rfb, c.rab, c.rft, c.rat]; b.add(fdQuad(a2, f, ft, at, FDA.plateB, V(sx, 0, 0)), A); }
    b.add(fdQuad(c.lfb, c.rfb, c.rft, c.lft, FDA.plateB, V(0, 0, -1)), A); b.add(fdQuad(c.lab, c.rab, c.rat, c.lat, FDA.plateB, V(0, 0, 1)), A); b.add(fdQuad(c.lft, c.rft, c.rat, c.lat, FDA.plateB, V(0, 1, 0)), A); // (its top too, under the crown: the box is closed)
    const L = overheadLayout(), du = c.rfb.clone().sub(c.lfb), dv = c.lab.clone().sub(c.lfb), n = du.clone().cross(dv).normalize(); if (n.y > 0) n.negate();
    for (const [u, v, guard] of L.sw) { const p0 = c.lfb.clone().addScaledVector(du, u).addScaledVector(dv, v), p1 = p0.clone().addScaledVector(n, 0.017).add(V(0, 0, -0.004));
      nb.add(bar(p0, p1, 0.0045, 0.0045, true, 5), kit.chrome); nb.add(fdBox(0.008, 0.008, 0.008, guard ? 'red' : 'cream', mx(p1.toArray())), A); }
    for (const sx of [-1, 1]) { const x = sx * 0.43, z0 = -2.56, z1 = -2.4, y0 = topY(-2.48, x) - 0.01; nb.add(pipe([V(x, y0, z0), V(x, y0 - 0.06, z0 + 0.01), V(x, y0 - 0.07, (z0 + z1) / 2), V(x, y0 - 0.06, z1 - 0.01), V(x, y0, z1)], 0.011, 6, 24), kit.black); }
  }
  // centre pedestal (the 737's): the two CDUs on its sloping front under the displays, the throttle quadrant (thrust levers,
  // start levers, speed brake on the left, flap lever on the right, the stabiliser trim wheels on its sides), radios aft
  const PX = 0.19, prof = [[-2.0, FLOOR], [-2.0, 0.25], [-2.6, 0.285], [-2.64, 0.31], [-2.72, 0.335], [-2.84, 0.345], [-2.96, 0.335], [-3.02, 0.31], [-3.04, 0.27], [-3.28, 0.39], [-3.3, 0.39], [-3.3, FLOOR]];
  { const sh = new THREE.Shape(); prof.forEach(([z, y], i) => (i ? sh.lineTo(-z, y) : sh.moveTo(-z, y)));
    const pg = new THREE.ExtrudeGeometry(sh, { depth: 2 * PX, bevelEnabled: false }); pg.applyMatrix4(new THREE.Matrix4().makeBasis(V(0, 0, -1), V(0, 1, 0), V(1, 0, 0))); pg.translate(-PX, 0, 0); b.add(fdTriUV(pg, FDA.worn), A); // (worn pale along its top edges, where hands go)
    const sl = Math.atan2(0.12, 0.24), cm = (x) => mx([x, 0.33 + Math.cos(sl) * 0.016, -3.16 + Math.sin(sl) * 0.016], [-(Math.PI / 2 - sl), 0, 0]);
    for (const sx of [-1, 1]) { b.add(fdBox(0.145, 0.25, 0.03, FDA.plateC, cm(sx * 0.0925)), A); const s = fdUV(new THREE.PlaneGeometry(0.14, 0.245), FDA.cdu); s.applyMatrix4(cm(sx * 0.0925).multiply(mx([0, 0, 0.0155]))); b.add(s, A); }
    b.add(fdQuad(V(-0.18, 0.253, -2.02), V(0.18, 0.253, -2.02), V(0.18, 0.288, -2.59), V(-0.18, 0.288, -2.59), FDA.radio, V(0, 1, 0)), A);
    for (const x of [-0.05, 0.05]) b.add(fdBox(0.012, 0.004, 0.2, 'knob', mx([x, 0.344, -2.83])), A); // (the thrust levers' slots)
    // thrust levers with their knobs, reverser levers piggybacking, start levers aft of them
    for (const x of [-0.05, 0.05]) { const p0 = V(x, 0.3, -2.86), p1 = V(x, 0.47, -2.79); nb.add(bar(p0, p1, 0.016, 0.012), kit.alu); b.add(fdBox(0.05, 0.032, 0.04, 'knob', mx([x + (x < 0 ? -0.006 : 0.006), 0.478, -2.786], [0.4, 0, 0])), A);
      nb.add(bar(V(x, 0.34, -2.83), V(x, 0.4, -2.86), 0.01, 0.01), kit.black); nb.add(bar(V(x * 0.8, 0.31, -2.68), V(x * 0.8, 0.36, -2.66), 0.008, 0.012), kit.dark); b.add(fdBox(0.016, 0.024, 0.02, 'white', mx([x * 0.8, 0.37, -2.66])), A); }
    nb.add(bar(V(-0.15, 0.31, -2.88), V(-0.15, 0.43, -2.82), 0.012, 0.012), kit.alu); nb.add(bar(V(-0.18, 0.435, -2.82), V(-0.12, 0.435, -2.82), 0.016, 0.016, true, 8), kit.alu); // speed brake
    nb.add(bar(V(0.15, 0.31, -2.86), V(0.15, 0.42, -2.86), 0.012, 0.012), kit.alu); b.add(fdBox(0.06, 0.022, 0.035, 'white', mx([0.15, 0.43, -2.86])), A); // flap lever
    for (const sx of [-1, 1]) { const tw = new THREE.CylinderGeometry(0.12, 0.12, 0.035, 28); tw.rotateZ(Math.PI / 2); tw.translate(sx * 0.205, 0.17, -2.82); b.add(fdUV(tw, 'knob'), A);
      for (const a0 of [0.4, 2.5, 4.6]) b.add(fdBox(0.004, 0.06, 0.012, 'white', mx([sx * 0.2235, 0.17 + Math.cos(a0) * 0.085, -2.82 + Math.sin(a0) * 0.085], [a0, 0, 0])), A); } // (white stripes, so you see them spin)
  }
  // side consoles along the walls: the nose-wheel tillers (a 747 has one each side), oxygen mask boxes, audio panels
  for (const sx of [-1, 1]) {
    const XI = 0.9, YT = 0.42, rings = [], zz = [-3.12, -2.82, -2.5, -2.2, -1.95];
    for (const z of zz) { const xo = Math.max(XI + 0.05, secHW(z, YT) - 0.008); rings.push([V(sx * XI, FLOOR, z), V(sx * XI, YT, z), V(sx * xo, YT, z), V(sx * xo, FLOOR, z)]); }
    b.add(fdTriUV(ringLoft(rings, true, true), FDA.plateA, true), A);
    b.add(fdBox(0.02, 0.2, 0.62, FDA.leather, mx([sx * (XI - 0.01), 0.17, -2.45])), A); // (a chart pocket on its inner face)
    { const xo = secHW(-2.2, YT) - 0.02; b.add(fdQuad(V(sx * XI, YT + 0.002, -1.97), V(sx * xo, YT + 0.002, -1.97), V(sx * xo, YT + 0.002, -3.1), V(sx * XI, YT + 0.002, -3.1), FDA.side, V(0, 1, 0)), A); }
    b.add(fdBox(0.13, 0.07, 0.17, FDA.shell, mx([sx * 1.02, YT + 0.035, -2.38])), A); b.add(fdBox(0.05, 0.012, 0.03, 'yellow', mx([sx * 0.98, YT + 0.075, -2.32])), A);
    { const tz = -2.96, ty = YT + 0.03, tx = Math.min(1.0, (XI + Math.max(XI + 0.05, secHW(tz, YT) - 0.008)) / 2); // (on the console's top: the nose narrows it this far forward)
      const tl = new THREE.TorusGeometry(0.055, 0.009, 6, 20); tl.rotateX(Math.PI / 2 - 0.25); tl.translate(sx * tx, ty + 0.02, tz); b.add(fdUV(tl, 'knob'), A);
      nb.add(bar(V(sx * tx, ty - 0.03, tz), V(sx * tx, ty + 0.02, tz), 0.02, 0.02, true, 8), kit.dark); nb.add(bar(V(sx * tx - 0.05, ty + 0.02, tz), V(sx * tx + 0.05, ty + 0.02, tz), 0.012, 0.012, true, 6), kit.dark); // (the wheel on a spoke across its hub)
      nb.add(bar(V(sx * (tx + 0.055), ty + 0.02, tz), V(sx * (tx + 0.055), ty + 0.05, tz), 0.014, 0.014, true, 6), kit.black); } // (its knob on the rim)
  }
  // the crew seats: upholstered shells under fleece covers, on a frame over a base on floor tracks; headrest, armrests
  for (const sx of [-1, 1]) {
    const sb = shift(new Bag()), X = sx * 0.55, st = seatGeo(...SEAT); st.translate(X, SY, SZ); sb.add(fdTriUV(st, FDA.fleece, false, true), A);
    const tilt = SEAT[3], up = (h, dz = 0) => [X, SY + h * Math.cos(tilt), SZ + h * Math.sin(tilt) + dz];
    const hr = new THREE.CapsuleGeometry(0.07, 0.16, 4, 10); hr.rotateZ(Math.PI / 2); hr.scale(1, 1, 0.55); hr.rotateX(tilt); hr.translate(...up(0.82, 0.075)); sb.add(fdTriUV(hr, FDA.fleece, false, true), A);
    sb.add(fdBox(0.46, 0.74, 0.05, FDA.shell, mx(up(0.38, 0.09), [tilt, 0, 0])), A); // (the seat back's hard shell)
    sb.add(fdBox(0.08, 0.2, 0.05, FDA.shell, mx(up(0.8, 0.12), [tilt, 0, 0])), A); // (the headrest's stem)
    sb.add(fdBox(0.44, 0.07, 0.44, FDA.shell, mx([X, SY - 0.05, SZ - 0.2])), A); // (pan frame)
    for (const side of [-1, 1]) { sb.add(fdBox(0.025, 0.07, 0.42, FDA.leather, mx([X + side * 0.235, SY - 0.02, SZ - 0.2])), A); } // (the cushion's leather sides)
    for (const side of [-1, 1]) { const ax = X + side * 0.29; sb.add(fdBox(0.05, 0.05, 0.3, FDA.leather, mx([ax, SY + 0.2, SZ - 0.13])), A); sb.add(fdBox(0.03, 0.2, 0.04, FDA.shell, mx([ax, SY + 0.09, SZ + 0.04], [0.15, 0, 0])), A);
      sb.add(fdBox(0.055, 0.04, 0.12, FDA.shell, mx([X + side * 0.2475, SY + 0.2, SZ + 0.05])), A); } // (and its pivot on the back's shell)
    { const n0 = g.children.length; sb.to(g); for (const m of g.children.slice(n0)) m.userData.seatRail = sx === 1 ? 0 : 1; } // (the seats' order below)
    const bh = SY - 0.09 - FLOOR; b.add(fdBox(0.36, bh, 0.36, FDA.plateC, mx([X, FLOOR + bh / 2, SZ - 0.22])), A);
    for (const dx of [-0.13, 0.13]) b.add(fdBox(0.05, 0.03, 0.42, 'shell', mx([X + dx, FLOOR + 0.03, SZ - 0.22])), A);
  }
  // sun visors (fabric over a stiff board, in a binding): pulled part-way down over the top of each sliding window, and stowed
  // up against the lining behind the front windows' top edge, on their rails
  const visor = (sx, th0, th1, z0f, z1f, k) => { const pos = [], uv = [], idx = [], NU = 6;
    for (let i = 0; i <= NU; i++) for (const [j, zf] of [[0, z0f], [1, z1f]]) { const th = sx * (th0 + (th1 - th0) * (i / NU)), p = nosePt(zf(th), th, k); pos.push(p.x, p.y, p.z); uv.push(i / NU, j); }
    for (let i = 0; i < NU; i++) { const a = i * 2, c = a + 2; idx.push(a, c, c + 1, a, c + 1, a + 1, a, c + 1, c, a, a + 1, c + 1); } // (both faces)
    const v = new THREE.BufferGeometry(); v.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); v.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); v.setIndex(idx); v.computeVertexNormals(); nbR.add(fdUV(v, FDA.visor), A);
    const r0 = nosePt(z0f(sx * th0), sx * th0, k + 0.005), r1 = nosePt(z0f(sx * th1), sx * th1, k + 0.005); nbR.add(bar(r0, r1, 0.012, 0.012, true, 6), kit.dark);
    for (const th of [th0, th1]) nbR.add(bar(nosePt(z0f(sx * th), sx * th, k + 0.005), nosePt(z0f(sx * th), sx * th, K + 0.004), 0.01, 0.01, true, 6), kit.dark); }; // (the rail's mounts, out to the lining)
  const zTop = (th) => zOn(th, WTOPY);
  for (const sx of [-1, 1]) { visor(sx, WPOST1 + 0.04, 0.72, (th) => zTop(th) + 0.005, (th) => zTop(th) - 0.14, K - 0.03); visor(sx, 0.12, 0.45, (th) => zTop(th) + 0.03, (th) => zTop(th) + 0.2, K - 0.012); }
  lp.to(g); // (the live displays: one draw call)
  // what the crew must keep clear of
  const tb =new THREE.Matrix4().compose(toe.a.clone().add(toe.b).multiplyScalar(0.5).add(V(0, 0, -0.012)), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), toe.b.clone().sub(toe.a).normalize()), V(1, 1, 1));
  return [boxObstacle('panel', pf, [1.6, 0.42, 0.06]), boxObstacle('panel L', wings[0], [0.26, 0.42, 0.06]), boxObstacle('panel R', wings[1], [0.26, 0.42, 0.06]),
    { name: 'glare shield', box: [0, (GY0 + GY1) / 2, GZ - 0.19], size: [1.84, GY1 - GY0 + 0.01, 0.38] },
    { name: 'pedestal', box: [0, (FLOOR + 0.4) / 2, -3.0], size: [0.48, 0.4 - FLOOR, 0.6] }, { name: 'pedestal aft', box: [0, (FLOOR + 0.3) / 2, -2.35], size: [0.4, 0.3 - FLOOR, 0.7] },
    { name: 'thrust levers', box: [0, 0.4, -2.8], size: [0.36, 0.17, 0.24] },
    { name: 'console L', box: [-1.25, (FLOOR + 0.5) / 2, -2.53], size: [0.7, 0.5 - FLOOR, 1.2] }, { name: 'console R', box: [1.25, (FLOOR + 0.5) / 2, -2.53], size: [0.7, 0.5 - FLOOR, 1.2] },
    { name: 'overhead', box: [0, (OVH.y0 + OVH.y1) / 2, (OVH.ZF + OVH.ZA) / 2], size: [0.76, OVH.y1 - OVH.y0, OVH.ZA - OVH.ZF] }, boxObstacle('toe board', tb, [2.0, toe.b.distanceTo(toe.a), 0.024])].map((o) => ({ ...o, box: [o.box[0], o.box[1] + DY, o.box[2] + DZ] }));
}

function airlinerNoseBuild(color, skinMat) {
  const g = new THREE.Group(), b = new Bag(), nb = new Bag(), black = M.black();
  // skin grid: dense rings round the windscreen, coarser elsewhere
  const zs = []; for (let z = -4.6; z < -4.2; z += 0.05) zs.push(z); for (let z = -4.2; z < -1.0; z += 0.05) zs.push(z); for (let z = -1.0; z < -0.001; z += 0.2) zs.push(z); zs.push(0);
  const SEG = 96, row = SEG + 1, circ = 2 * Math.PI * 1.9, pos = [], uv = [], uv1 = [], idx = [];
  for (const z of zs) for (let i = 0; i <= SEG; i++) { const th = (i / SEG) * Math.PI * 2, p = nosePt(z, th > Math.PI ? th - Math.PI * 2 : th); pos.push(p.x, p.y, p.z); uv.push((z + 4.6) / 4.6, i / SEG); uv1.push(z, (i / SEG) * circ); }
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < SEG; i++) { const a = j * row + i, c = (j + 1) * row + i; idx.push(a, c, c + 1, a, c + 1, a + 1); }
  { const ci = pos.length / 3; pos.push(0, 0, 0); uv.push(1, 0.5); uv1.push(0, 0); const j = zs.length - 1; for (let i = 0; i < SEG; i++) idx.push(ci, j * row + i + 1, j * row + i); }
  const sk = new THREE.BufferGeometry(); sk.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sk.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); sk.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2)); sk.setIndex(idx); sk.computeVertexNormals(); fixNormals(sk);
  // the glazing is cut out of the skin exactly along the outline (clipGeometry); the glass is the cut-out piece, set
  // in a little
  const P = sk.attributes.position, N = sk.attributes.normal, val = new Float32Array(P.count), neg = new Float32Array(P.count);
  for (let i = 0; i < P.count; i++) { const z = P.getZ(i), T = nT(z), B = nB(z), mid = (T + B) / 2, dy = P.getY(i) - mid, th = Math.atan2(P.getX(i) / Math.max(1e-4, nW(z)), dy / Math.max(1e-4, dy >= 0 ? T - mid : mid - B)); val[i] = z > -1.0 || z < -4.0 ? -1 : winVal(z, th); neg[i] = -val[i]; }
  const skin = new THREE.Mesh(clipGeometry(sk, neg) || sk, skinMat); skin.userData.openOk = 'flight-deck windows: glazed'; g.add(skin);
  const glass = clipGeometry(sk, val);
  if (glass) { const gp = glass.attributes.position, gn = glass.attributes.normal; for (let i = 0; i < gp.count; i++) gp.setXYZ(i, gp.getX(i) - gn.getX(i) * 0.012, gp.getY(i) - gn.getY(i) * 0.012, gp.getZ(i) - gn.getZ(i) * 0.012); g.add(new THREE.Mesh(glass, flightDeckGlass())); }
  // frames: the outline (traced along the cut) and the posts between the six panes, black like an airline's window mask
  const lift = (p, th, d = 0.006) => { const q = nosePt(p.z, th, 1); const n = q.clone().sub(V(0, (nT(p.z) + nB(p.z)) / 2, p.z)).normalize(); return p.clone().addScaledVector(n, d); };
  const edgeZ = (th) => zOn(th, SILL); // (sill crossing at this azimuth)
  const loop = winOutline(30).map(([z, th]) => lift(nosePt(z, th), th));
  const fb = new Bag(); // (the window frames: their own mesh, so the seam check can tell them from the skin)
  fb.add(tubeOf(new THREE.CatmullRomCurve3(loop, true, 'centripetal'), 220, 0.032, 6, true), black);
  for (const [pi, post] of winPosts().entries()) fb.add(pipe(post.map(([z, th]) => lift(nosePt(z, th), th)), pi ? 0.03 : 0.04, 6, 24), black);
  { const n0 = g.children.length; fb.to(g); for (const m of g.children.slice(n0)) m.userData.trim = 'window frames round the flight-deck glazing'; }
  // wipers parked along the bottom of the two front panes
  for (const sx of [-1, 1]) { const a = sx * 0.06, c = sx * 0.34; nb.add(tube([lift(nosePt(edgeZ(a) - 0.03, a), a, 0.006), lift(nosePt(edgeZ(a) + 0.05, a), a, 0.02), lift(nosePt(edgeZ(c) + 0.08, c), c, 0.02)], 0.012, 4, 8), black); } // (from a pivot on the skin below the glass: they lay on the glass)
  // radome seam, pitot probes, static ports
  { const pts = []; for (let i = 0; i < 48; i++) { const th = (i / 48) * Math.PI * 2; pts.push(lift(nosePt(-4.12, th), th, 0.003)); } b.add(tubeOf(new THREE.CatmullRomCurve3(pts, true), 96, 0.005, 4, true), M.darkMetal()); }
  const alu = M.aluminum();
  for (const sx of [-1, 1]) {
    const pb = lift(nosePt(-3.25, sx * 1.75), sx * 1.75, 0);
    nb.add(bar(pb, pb.clone().add(V(sx * 0.13, -0.03, 0)), 0.03, 0.03, true, 6), alu);
    nb.add(bar(pb.clone().add(V(sx * 0.13, -0.03, 0.02)), pb.clone().add(V(sx * 0.13, -0.03, -0.22)), 0.022, 0.022, true, 6), alu);
    const sp = lift(nosePt(-2.4, sx * 1.5), sx * 1.5, 0.004), d = new THREE.CircleGeometry(0.05, 12); d.applyMatrix4(new THREE.Matrix4().compose(sp, new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), V(sx, 0.07, 0).normalize()), V(1, 1, 1))); nb.add(d, alu);
  }
  // flight deck (airlinerFlightDeck): lining, window reveals, panel, glare shield, overhead, pedestal, consoles, seats
  // (the deck is laid out round floor top -0.095 and seats at z -2.3, and set down DY and aft DZ into the nose: its floor
  // 0.6 under the fuselage axis, like a 737's, the pilots' eyes beside the sliding windows)
  const DY = -0.5, DZ = 0.4, SEAT = [0.5, 0.75, 0.48, 0.2]; // (seatGeo's dims: a cushion 42 cm over the floor, an airliner seat's height)
  const deck = airlinerFlightDeck(g, b, nb, { SY: 0.24, SZ: -2.3, SEAT, FLOOR: -0.095, zs, DY, DZ });
  const FLOOR = -0.095 + DY, SY = 0.24 + DY, SZ = -2.3 + DZ; // (floor top; seatGeo's origin height, z: where they ended up)
  b.to(g); nb.to(g, true);
  // each seat declares its cushion and back (seatGeo's, as placed above), the floor, and the feet on the rudder pedals
  // (drawn by crew.js, hinged on the floor under the panel)
  g.userData.seats = [1, -1].map((sx) => { const p = [sx * 0.55, SY + 0.04, SZ - 0.24];
    return { p, s: 1, fit: { at: [sx * 0.55, SY, SZ], dims: SEAT, floor: FLOOR, feet: 'pedals' }, controls: {
      pedY: FLOOR - p[1], pedZ: -3.03 + DZ - p[2], // rudder pedals under the panel, hinged at the floor
      colBase: [0, FLOOR - p[1], -0.62], colLen: 0.75, // the column pivots in the floor (the generic one stopped 7 cm over it), the yoke clear of the knees
    }, adjust: { pedZ: [-0.06, 0.08], seatZ: [-0.08, 0.08], seatY: [-0.03, 0.05] } }; }); // (an airliner's pedals adjust, and its seats run on rails, fore and aft and up and down; the yoke doesn't)
  // what each pilot must keep clear of: inside the lining (the nose's sections at 0.97), and the deck's furniture
  for (const st of g.userData.seats) st.obstacles = [{ name: 'lining', below: 'mirror', inside: insideRows(-4.0, -1.5 + DZ, 50, (z) => [nW(z) * 0.97, (nT(z) - nB(z)) / 2 * 0.97, (nT(z) + nB(z)) / 2]) }, ...deck];
  g.userData.cabinDeep = true; // (cabinLight: a deep, enclosed deck, lit only through its band of windows)
  // the deck's own lamps, lit at night (cabinLight bakes them; deck coordinates, set down with it): the dome light aft of the
  // overhead (a big diffuser: r), the overhead's flood from the glare shield, the panel floods under the glare shield's lip,
  // the pedestal flood under the overhead's front, and each pilot's map light on the side wall, aimed at the lap and the
  // yoke's chart clip. [position, aim, cone (cos), strength, size]
  const lamp = (p, d, cone, k, r) => ({ p: [p[0], p[1] + DY, p[2] + DZ], d: d && V(...d).normalize().toArray(), cone, k, r });
  g.userData.cabinLamps = [lamp([0, 1.78, -1.62], [0, -1, 0], [-0.2, 0.3], 0.6, 0.6), lamp([0, 0.8, -3.15], [0, 0.8, 0.6], [0.4, 0.8], 0.25, 0.15), lamp([0, 1.2, -2.7], [0, -1, -0.2], [0.6, 0.9], 0.12),
    ...[-1, 1].flatMap((sx) => [lamp([sx * 0.45, 0.62, -3.1], [0, -0.87, -0.49], [0.3, 0.75], 0.2), lamp([sx * 0.98, 1.1, -2.62], [-sx * 0.43, -0.55, -0.13], [0.75, 0.92], 0.08)])];
  g.userData.tube = tubeOfSections(-4.6, 0, (z) => { const T = nT(z), B = nB(z); return [(T + B) / 2, nW(z), (T - B) / 2]; }); // its section, for the seam's seam with the tube behind
  return g;
}

MODELS.ck_bubble = (c, lv) => {
    if (lv) return cockpitBuild('ck_bubble', c, lv); // detail: the whole cockpit inside the glass (bubbleCockpit.js; kern/build/joins.h seats it)
    const g = new THREE.Group();
    const glass = new THREE.Mesh(new THREE.SphereGeometry(0.5, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), PM.canopy()); glass.scale.set(0.9, 0.85, 2.0); g.add(glass);
    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.025, 6, 40), PM.skin(c)); frame.rotation.x = Math.PI / 2; frame.scale.set(0.9, 2.0, 1); g.add(frame);
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.02, 6, 20, Math.PI), PM.skin(c)); arch.scale.set(0.95, 0.9, 1); arch.position.z = -0.25; g.add(arch);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.6, 0.15), PM.seat()); seat.position.set(0, 0.1, 0.45); g.add(seat);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 0.22), M.black()); panel.position.set(0, 0.07, -0.55); g.add(panel);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), M.pilot()); helmet.position.set(0, 0.28, 0.2); g.add(helmet);
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 8, -0.9, 1.8, 1.0, 0.7), M.visor()); visor.position.copy(helmet.position); visor.rotation.y = Math.PI; g.add(visor);
    return g;
  };

MODELS.ck_fighter = (c, lv) => {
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
  };

MODELS.ck_airliner = (c, lv) => {
    if (lv) return airlinerNoseBuild(c, PM.skin(c)); // detail: windscreen cut into the skin, flight deck and crew seats
    const g = new THREE.Group();
    const prof = smoothProfile([[-4.6, 0], [-4.4, 0.7], [-3.4, 1.4], [-1.8, 1.82], [0, 1.9]], 24), yOff = (z) => (z + 0) * -0.04;
    g.add(new THREE.Mesh(revolve(prof, { segs: 40, yOff, cap: true }), PM.skin(c))); g.userData.tube = { prof, rise: riseOf(prof, yOff) };
    const ws = new THREE.Mesh(new THREE.SphereGeometry(1.86, 24, 8, Math.PI * 0.3, Math.PI * 0.4, Math.PI * 0.3, Math.PI * 0.12), PM.windscreen());
    ws.position.set(0, 0.0, -1.7); ws.scale.set(1, 1, 1.25); ws.rotation.y = Math.PI / 2 + Math.PI; g.add(ws);
    const radome = new THREE.Mesh(new THREE.SphereGeometry(0.72, 16, 12), PM.skin(0x30343a)); radome.position.z = -4.25; radome.scale.z = 0.5; g.add(radome);
    return g;
  };

MODELS.ck_open = (c, lv) => {
    if (lv) return openCockpitBuild(c); // detail: seat for a crew.js pilot
    const g = new THREE.Group();
    const ws = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.25, 16, 1, true, -0.9, 1.8), PM.canopy()); ws.position.set(0, 0.12, -0.2); ws.rotation.y = Math.PI; g.add(ws);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.05, 8, 24), PM.skin(c)); rim.rotation.x = Math.PI / 2; rim.scale.set(1, 1.4, 1); g.add(rim); g.userData.rim = rim; // kern/build/joins.h swaps it for a coaming along the seam
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.4, 12), PM.skin(0x5a4632)); body.position.set(0, 0.05, 0.15); g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), M.paint(0x6b4226, 'matte')); head.position.set(0, 0.36, 0.12); g.add(head);
    const goggles = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 6, 16), M.chrome()); goggles.position.set(0, 0.38, 0.03); g.add(goggles);
    const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.5), M.paint(0xffffff, 'matte')); scarf.position.set(0.08, 0.25, 0.4); scarf.rotation.y = 0.2; g.add(scarf);
    return g;
  };
