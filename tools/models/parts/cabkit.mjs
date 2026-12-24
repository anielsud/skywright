// What cabs are fitted out with: dials, screens, switches, seats. (index.mjs: how these become models.)
import * as THREE from 'three';
import { S, TILE, atlasMat, blackM, box, carbon, cushion, finished, foam, kind, screenGlass, screwM, seamM, seatM, shellLoft, stitchM, suede, swatchUV } from '../../../src/cabKit.js';
import { LivePanel, Shape, shapeGeometry, sweep, turning } from '../../../src/liveDisplays.js';
import { V, bar, pipe } from '../../../src/partDetail.js';

export * from '../../../src/cabKit.js'; // (its materials: CK. is both)

// remap a geometry's 0..1 uvs into a tile
export function toTile(geo, tile) {
  const [x, y, w, h] = TILE[tile], uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * w) / S, 1 - (y + (1 - uv.getY(i)) * h) / S);
  return geo;
}

// a matrix at p whose local +Z is n (out of the panel) and local +Y as near `up` as it can be
export function faceM(p, n, up = V(0, 1, 0)) {
  const z = n.clone().normalize(), x = up.clone().cross(z); if (x.lengthSq() < 1e-6) x.set(1, 0, 0); x.normalize(); const y = z.clone().cross(x);
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(p);
}

export const at = (m, x, y, z = 0) => m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));

export const local = at;

// a face from the atlas (w x h) at m, standing `off` proud of the panel
export function face(bag, m, w, h, tile, off = 0.001) { const g = toTile(new THREE.PlaneGeometry(w, h), tile); g.applyMatrix4(at(m, 0, 0, off)); bag.add(g, atlasMat()); return g; }

// a round instrument: a dial from the atlas inside a bezel ring, with a domed glass rim
// Its needle is geometry over the face: fixed at val (0..1 of the sweep; the altimeter: feet) or, given a live panel
// (livePanel() below), moving with src (a liveDisplays signal's name, or [its name, what stands for 1]); an attitude indicator's ball
// and a live altimeter's hands likewise.
export function gauge(bag, m, r, tile = 'gauge', bezel = null, { live = null, src = null, val = null } = {}) {
  const d = toTile(new THREE.CircleGeometry(r, 24), tile); d.applyMatrix4(at(m, 0, 0, 0.002)); bag.add(d, atlasMat());
  const ring = new THREE.TorusGeometry(r * 1.04, r * 0.12, 6, 24); ring.applyMatrix4(at(m, 0, 0, 0.004)); bag.add(ring, bezel || blackM());
  const can = new THREE.CylinderGeometry(r * 1.1, r * 1.1, 0.012, 20, 1, true); can.rotateX(Math.PI / 2); can.applyMatrix4(at(m, 0, 0, -0.004)); bag.add(can, bezel || blackM());
  const back = new THREE.CircleGeometry(r * 1.1, 20); back.rotateY(Math.PI); back.applyMatrix4(at(m, 0, 0, -0.01)); bag.add(back, bezel || blackM()); // (the can's back, closed: it is behind the panel's face, or out in the open behind a free-standing pod)
  gaugeGlass(bag, m, r * 1.02);
  dialNeedles(bag, at(m, 0, 0, 0.002), r, tile, live && src != null ? { live, src } : null, val);
}

// the dials' sweeps (canvas angles, as atlasCanvas paints them): 270 degrees from 7:30 round to 4:30; the altimeter's
// hands all the way round from 12 (hundreds: one turn per 1000 ft, thousands: per 10 000)
export const SW = { a0: Math.PI * 0.75, span: Math.PI * 1.5 }, NEEDLE = { gauge: ['white', 0.42], tach: ['orange', 0.12] };

export const TOP = -Math.PI / 2, turn = (f) => TOP + 2 * Math.PI * f;

export function dialNeedles(bag, m, r, tile, L, val) {
  const R = r * 0.92, z = 0.0011; // (the face's painted radius; just over the face, under the bezel and the glass)
  const fixed = (shape) => bag.add(shapeGeometry(shape).applyMatrix4(m), atlasMat());
  const blade = (len, w, col, ang, tail = 0.18) => { const sh = new Shape().needle({ len, w, tail, z, col: WHITE_C, uv: swatchUV(col), hub: 0 }); return rotShape(sh, ang); };
  const hub = (rr, zz = z + 0.0003) => new Shape().disc(0, 0, rr, zz, WHITE_C, swatchUV('hub'), 12);
  if (NEEDLE[tile]) {
    const [col, v0] = NEEDLE[tile], len = R * 0.82, w = r * 0.06, at = (f) => SW.a0 + SW.span * Math.max(-0.02, Math.min(1.03, f));
    if (L) { const [src, one] = [L.src].flat(); L.live.needle(m, { src, at: sweep(0, one || 1, SW.a0, SW.a0 + SW.span, -0.02, 1.03), len, w, z, color: col === 'orange' ? '#ff6a1a' : '#f4f4f0', hubCol: '#222326', hub: 2.6 }); }
    else { fixed(blade(len, w, col, at(val ?? v0))); fixed(hub(w * 1.3)); }
  } else if (tile === 'alt') {
    const ft = val ?? 550;
    if (L) {
      L.live.needle(m, { src: L.src, at: turning(0, 10000, TOP, TOP + 2 * Math.PI), len: R * 0.5, w: r * 0.1, z, tail: 0.15, damp: 9, hub: 0 });
      L.live.needle(m, { src: L.src, at: turning(0, 1000, TOP, TOP + 2 * Math.PI), len: R * 0.84, w: r * 0.055, z: z + 0.0004, damp: 9, hubCol: '#222326', hub: 2.4 });
    } else { fixed(blade(R * 0.5, r * 0.1, 'white', turn(ft / 10000), 0.15)); fixed(blade(R * 0.84, r * 0.055, 'white', turn(ft / 1000))); fixed(hub(r * 0.07, z + 0.0006)); }
  } else if (tile === 'compass' && L) { L.live.screen(m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.0012)), R * 2, R * 2, { px: [96, 96], hz: 10, z: 0, dark: true, round: true, draw: 'compassRound', key: 'compassKey' });
  } else if (tile === 'ai' && L) L.live.attitude(m, R * 0.96, { sky: '#2f7fd0', ground: '#7a4a22', symbol: '#f2b705' }); // (over the painted ball)
}

export const WHITE_C = new THREE.Color(1, 1, 1);

export function rotShape(sh, a) { const c = Math.cos(-a), s = Math.sin(-a), p = sh.p; for (let i = 0; i < p.length; i += 3) { const x = p[i], y = p[i + 1]; p[i] = c * x - s * y; p[i + 1] = s * x + c * y; } return sh; }

// a cab's live panel (liveDisplays.js) on this atlas: one more draw call for all its moving needles and lamps
export const livePanel = () => new LivePanel(atlasMat(), { white: swatchUV('white'), lamp: swatchUV('white') });

// a toggle switch: a hex nut on the panel and a short bat lever tilted up
export function toggle(bag, m, x, y, metal) {
  const nut = new THREE.CylinderGeometry(0.006, 0.006, 0.004, 6); nut.rotateX(Math.PI / 2); nut.applyMatrix4(at(m, x, y, 0.002)); bag.add(nut, metal);
  const lever = bar(V(0, 0, 0), V(0, 0.008, 0.02), 0.0045, 0.0045, true, 6); lever.applyMatrix4(at(m, x, y, 0.003)); bag.add(lever, metal);
}

// a round knob (radio, dimmer)
export function knob(bag, m, x, y, r, mat) {
  const k = new THREE.CylinderGeometry(r, r * 1.08, r * 0.9, 14); k.rotateX(Math.PI / 2); k.applyMatrix4(at(m, x, y, r * 0.45)); bag.add(k, mat);
}

// a rounded slot through a shell (a dark capsule in the seat's frame m, centred at [x, s, d]): along 'x' an oval
// across the back (half-lengths long x short) through the shell's depth (d, half depthH); along 's' an oval up a side
// wall through its thickness (x, half depthH)
export function slot(bag, m, [x, s, d], long, short, depthH, along = 'x') {
  const g = new THREE.CapsuleGeometry(1, 2 * (long / short - 1), 2, 8);
  if (along === 'x') { g.rotateZ(Math.PI / 2); g.scale(short, short, depthH); } else g.scale(depthH, short, short);
  g.translate(x, s, d); g.applyMatrix4(m); bag.add(g, blackM());
}

// A racing bucket seat (Sparco / OMP / BRIDE style, as photographed) on the same surfaces a seatGeo(w, backH, panL,
// tilt) placed at `at` declares (crew.js seatSurfaces: the cushion's top at at.y + 0.02 + 0.126 w, the back's front
// face through (at.y, at.z + 0.02) raked back by tilt), so the crew sit on it exactly as before. One moulded composite
// shell (shellLoft) runs from the pan's front edge, round a filleted crease and up the back to the head: thigh
// bolsters on the pan, tall rib bolsters at the hips, shoulder wings outside the arms, head wings either side of the
// helmet, the top's corners rounded; padded (suede) inside, bare composite outside, a solid back seen from behind. In
// it: a pleated lumbar insert and a cushion on the declared surfaces, a head pad, the harness's shoulder slots
// through the back, lap-belt slots through the hip bolsters, contrast stitching. prof(s) gives the shell's
// [half-width, side-wall rise] at s metres up the back's line; panF the pan's thigh-bolster rise [front, back];
// top: how far up it goes; insert: the cushions' cover (a contrast panel). Returns the head wings as obstacles (part space) and the pan's half-width (for mounts).
export function raceSeat(bag, at, [w, , panL, tilt], { prof, top, shell = carbon(), pad = suede(), insert = pad, slots = 0.72, headPad = null, panF = [0.05, 0.07], c = 0.03, t = 0.042, rc = 0.12, bulge = 0.006 } = {}) {
  const [ax, ay, az] = at, sn = Math.sin(tilt), cs = Math.cos(tilt), pt = ay + 0.02 + 0.126 * w, m = seatM(at, tilt);
  const P = (x, s, d) => V(ax + x, ay + s * cs - d * sn, az + 0.02 + s * sn + d * cs); // x across, s up the back's line, d behind its face
  // the spine in (y, z): the pan's top from its front edge to the crease, a fillet of radius rc, the back's face up to the top
  const sC = (pt - ay) / cs, Cz = az + 0.02 + sC * sn, th = Math.PI / 2 - tilt, L = rc * Math.tan(th / 2), zF = az + 0.03 - panL, sB = sC + L;
  const hwP = (p) => prof(0)[0] - 0.015 * (p / panL), fP = (p) => panF[1] + (panF[0] - panF[1]) * Math.min(1, p / panL); // (p: distance forward of the crease)
  const fr = [];
  for (let k = 0; k <= 3; k++) { const z = zF + (Cz - L - zF) * (k / 3), p = Cz - z; fr.push({ o: V(ax, pt, z), N: V(0, 1, 0), hw: hwP(p), f: fP(p) }); }
  const [h0, f0] = [hwP(L), fP(L)], [h1, f1] = prof(sB);
  for (let k = 1; k <= 5; k++) { const ph = th * (k / 5), u = k / 5; fr.push({ o: V(ax, pt + rc - rc * Math.cos(ph), Cz - L + rc * Math.sin(ph)), N: V(0, Math.cos(ph), -Math.sin(ph)), hw: h0 + (h1 - h0) * u, f: f0 + (f1 - f0) * u }); }
  const ss = []; for (let s = sB + 0.05; s < top - 0.07; s += s > 0.76 && s < 0.95 ? 0.03 : 0.06) ss.push(s);
  const back = (s, hw, f) => fr.push({ o: P(0, s, 0), N: V(0, sn, -cs), hw, f });
  for (const s of ss) back(s, ...prof(s));
  for (const a of [0, 0.5, 0.9, 1.25, Math.PI / 2]) { const s = top - 0.07 + 0.07 * Math.sin(a), [hw, f] = prof(s); back(s, hw - 0.07 + 0.07 * Math.cos(a), f); } // the top's corners rounded
  shellLoft(bag, fr, { c, t, bulge }, shell, pad);
  // the cushion on the pan (its top the declared pan), the lumbar insert (its face the declared back), the head pad
  { const wc = 2 * (hwP(panL) - t) - 0.01, z0 = zF + 0.01, z1 = Cz - L - 0.004, cu = cushion(wc, c, z1 - z0, 0.012, 0, 0, [4, 1, 4]); cu.translate(ax, pt - c / 2, (z0 + z1) / 2); bag.add(cu, insert);
    for (const x of [-(wc / 2 - 0.05), wc / 2 - 0.05]) bag.add(pipe([V(ax + x, pt + 0.0012, z0 + 0.02), V(ax + x, pt + 0.0012, z1 - 0.02)], 0.0016, 4, 2), stitchM());
    bag.add(pipe([V(ax - wc / 2 + 0.05, pt + 0.0012, (z0 + z1) / 2), V(ax + wc / 2 - 0.05, pt + 0.0012, (z0 + z1) / 2)], 0.0016, 4, 2), stitchM()); }
  const s0 = sB + 0.004, s1 = slots - 0.05, wi = 2 * (Math.min(prof(s0)[0], prof(s1)[0]) - t) - 0.01;
  { const g = cushion(wi, s1 - s0, c, 0.012, 0, 4, [4, 16, 1]); g.translate(0, (s0 + s1) / 2, c / 2); g.applyMatrix4(m); bag.add(g, insert);
    for (const x of [-(wi / 2 - 0.06), wi / 2 - 0.06]) bag.add(pipe([P(x, s0 + 0.02, -0.0012), P(x, s1 - 0.02, -0.0012)], 0.0016, 4, 2), stitchM()); }
  if (headPad) { const g = cushion(0.2, 0.15, c, 0.012, 0, 0, [4, 4, 2]); g.translate(0, headPad, c / 2 - 0.004); g.applyMatrix4(m); bag.add(g, insert); }
  // the harness: shoulder slots through the back, lap-belt slots through the hip bolsters
  { const d0 = c - 0.002, d1 = c + t + bulge + 0.003; for (const sx of [-1, 1]) slot(bag, m, [sx * 0.075, slots, (d0 + d1) / 2], 0.034, 0.011, (d1 - d0) / 2); }
  { const s = sB + 0.07, [hw] = prof(s); for (const sx of [-1, 1]) slot(bag, m, [sx * (hw - t / 2), s, -0.045], 0.024, 0.01, t / 2 + 0.003, 's'); }
  // obstacles: the head wings (where the shell's sides reach forward round the head)
  const obs = []; let sw = null;
  for (let s = sB; s <= top; s += 0.02) if (prof(s)[1] > 0.1 && s > 0.6) sw ??= s;
  if (sw != null) { const [hw, f] = prof(top - 0.01), sm = (sw + top) / 2; for (const sx of [-1, 1]) { const cc = P(sx * (hw - t / 2), sm, -f / 2); obs.push({ name: 'head wing', box: cc.toArray(), size: [t + 0.01, top - sw, f], rot: [tilt, 0, 0], parts: ['head'] }); } }
  return { panTop: pt, P, obs, panHW: prof(0)[0], bottom: pt - c - t - bulge };
}

// a foam pad round a tube from a to b (tube radius r): a thicker sleeve, its ends rounded
export function pad(bag, a, b, r, mat = foam()) {
  const d = b.clone().sub(a), L = d.length(), g = new THREE.CapsuleGeometry(r + 0.022, Math.max(0.01, L - 2 * (r + 0.022)), 3, 10);
  g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(1, 1, 1))); bag.add(g, mat);
}

export const surfaceKind = kind;

// a cab's interior meshes onto their surface variants. box: the cab's inner bounds [[x0, y0, z0], [x1, y1, z1]] (part
// space, as the meshes are); fallback: the kind for materials that carry none (painted moulding, gelcoat). Not a live
// panel's: its screens have a material of their own in every cab built
export function cabFinish(meshes, box, { ao = 1, fallback = 'powder', kinds = null } = {}) {
  for (const m of meshes) {
    const base = m.material; if (!m.isMesh || m.userData.live || !base || Array.isArray(base) || !base.isMeshStandardMaterial || base.transparent || base === atlasMat()) continue;
    const kd = kinds?.get(base) || base.userData.cabKind || (base.metalness > 0.8 && base.roughness < 0.2 ? null : fallback); if (kd && !base.look) m.material = finished(base, kd, box, ao); /* (one with a look has a surface of its own) */
  }
}

// the meshes added to `parent` while fn runs (to finish a cab's interior and leave its outside alone)
export function collect(parent, fn) { const n0 = parent.children.length; fn(); return parent.children.slice(n0); }

// a display inset in its bezel: a housing (depth d) whose front is a frame standing proud of the recessed face, the
// face from the atlas, a glass with a sheen over it, two screws
// (live: { panel, draw, key, px, hz }: the face is a canvas display of a LivePanel instead, redrawn while it is watched)
export function screen(bag, nb, m, w, h, tile, { d = 0.03, border = 0.014, housing = blackM(), live = null, fittings = true } = {}) { // (fittings: the glass and screws)
  const W = w + 2 * border, H = h + 2 * border;
  box(bag, m, [0, 0, (d - 0.008) / 2], [W, H, d - 0.008], housing);
  for (const [cx, cy, sw, sh] of [[0, (H - border) / 2, W, border], [0, -(H - border) / 2, W, border], [(W - border) / 2, 0, border, h], [-(W - border) / 2, 0, border, h]]) box(bag, m, [cx, cy, d - 0.004], [sw, sh, 0.008], housing);
  if (live) live.panel.screen(at(m, 0, 0, d - 0.0075), w, h, { px: live.px || [256, Math.round(256 * h / w)], hz: live.hz || 10, draw: live.draw, key: live.key || null, z: 0 });
  else face(nb, m, w, h, tile, d - 0.0075);
  if (!fittings) return;
  const gl = new THREE.PlaneGeometry(w, h); gl.applyMatrix4(at(m, 0, 0, d - 0.005)); nb.add(gl, screenGlass());
  screws(nb, m, W - border, H - border, d + 0.0005, 2);
}

// screw heads at a plate's corners: w x h apart, at z off; n: 4 corners or 2 (diagonal)
export function screws(bag, m, w, h, off = 0.003, n = 4) {
  for (const [sx, sy] of [[-1, -1], [1, 1], [-1, 1], [1, -1]].slice(0, n)) { const g = new THREE.CylinderGeometry(0.0042, 0.0045, 0.0022, 8); g.rotateX(Math.PI / 2); g.applyMatrix4(at(m, sx * w / 2, sy * h / 2, off)); bag.add(g, screwM()); }
}

// a gauge glass: a faint sheen over a dial
export function gaugeGlass(bag, m, r) { const g = new THREE.CircleGeometry(r, 20); g.applyMatrix4(at(m, 0, 0, 0.0075)); bag.add(g, screenGlass()); }

// a placard / sticker from the atlas's placard strip (k: 0 caution, 1 fire extinguisher, 2 data plate, 3 kill switch)
export function placard(bag, m, w, h, k) { const g = new THREE.PlaneGeometry(w, h), [x, y] = TILE.placard, uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + (k % 2) * 128 + uv.getX(i) * 128) / S, 1 - (y + Math.floor(k / 2) * 64 + (1 - uv.getY(i)) * 64) / S);
  g.applyMatrix4(at(m, 0, 0, 0.0012)); bag.add(g, atlasMat()); }

// seam lines: thin dark grooves along points (panel joints, door gaps)
export function seam(bag, pts, w = 0.003) { for (let i = 0; i < pts.length - 1; i++) bag.add(bar(pts[i], pts[i + 1], w, w), seamM()); }
