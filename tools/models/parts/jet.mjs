// Jet cockpit furniture: the fighter canopy's cockpit (partDetail.cockpitBuild 'ck_fighter', after the F-16 / Hawk /
// L-39) and the tandem canopy's two stations (supersonicParts.tandemCanopy, after the SR-71's pilot and RSO cockpits).
// Assembled from what the real ones have (museum photos on Wikimedia Commons):
//   - an ejection seat: padded back and pan, the head box (parachute) on top with its headrest pad, side plates, the
//     catapult rails behind, the survival-kit pan under the cushion (a fighter's), the yellow/black firing handles (a
//     face-curtain loop on the head box, the seat-pan handle between the knees);
//   - side consoles shaped to the tub, their tops covered in switch panels (knobs, toggles, legends, Dzus fasteners);
//     the side-stick on its raised mount and the forearm's armrest (fighter); the throttle quadrant is crew.js's;
//   - the instrument panel: MFDs in their bezels, the up-front control panel (keypad), standby gauges, caution lights,
//     side wings angled to the pilot with the landing-gear handle, the glare shield with its padded lip, the HUD's body
//     and combiner (fighter); the SR-71's black panel dense with round gauges, the triple display, its periscope; the
//     RSO's own panel with the big round viewsight;
//   - the mirrors on the canopy bow, a bulkhead and avionics deck behind the seat (fighter).
// The pictures (panels, screens, dials, legends) are one canvas atlas on one material, so all of it costs one draw call;
// the knobs and toggles that stand off them are small kit-material pieces in the near bag (hidden beyond a few dozen
// metres, and not built at all for traffic). Every seat, control and obstacle is declared for crew.js.
// Its materials and pictures stay in src/jetCockpit.js: the game paints them. (index.mjs: how these become models.)
import * as THREE from 'three';
import { CELLS, DIALS, S, SH, SWATCHES, combinerMat, layoutOf, panelMat } from '../../../src/jetCockpit.js';
import { LivePanel, Shape, color as liveColor, sweep, turning } from '../../../src/liveDisplays.js';
import { collimatedHud } from '../../../src/liveHud.js';
import { M } from '../../../src/materials.js';
import { mergeVertices } from '../../../src/mergeVerts.js';
import { Bag, FIGHTER_GLASS, V, bar, pipe, ringLoft, seatGeo, shell } from '../../../src/partDetail.js';
import { PM } from '../../../src/planeMaterials.js';
import { TC, tcPt } from '../../../src/supersonicParts.js';
import { tubeOf } from '../../../src/tubeFast.js';
import { boxObstacle, capHoles, fighterGlassR, hoodObstacle, insideRows, mx } from './common.mjs';

export const MODELS = {};

const jetPaint = (c, cls = 0) => { const i = SWATCHES.indexOf(c); if (i < 0) throw new Error('jetPaint: no swatch ' + c.toString(16)); return { swatch: i, cls }; };

// Baked ambient occlusion: while a cockpit builds, AO(x, y, z) says how shut in a point is (0 open .. 1), from where it
// is in the tub (deep down, under the glare shield); it goes on the atlas material's geometry as uv1.x (uv1.y: cls).
let AO = null;

function bake(geo, cls) {
  const P = geo.attributes.position, n = P.count, a = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { a[i * 2] = AO ? AO(P.getX(i), P.getY(i), P.getZ(i)) : 0; a[i * 2 + 1] = cls; }
  geo.setAttribute('uv1', new THREE.Float32BufferAttribute(a, 2));
}

function paintBag(bag) {
  return { add(geo, mat, m) {
    if (mat === panelMat()) { if (m) geo.applyMatrix4(m); bake(geo, 0); return bag.add(geo, mat); }
    if (!mat?.swatch && mat?.swatch !== 0) return bag.add(geo, mat, m);
    if (m) geo.applyMatrix4(m);
    const n = geo.attributes.position.count, u = (768 + 16 * mat.swatch + 8) / S, v = 1 - 248 / SH, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = u; a[i * 2 + 1] = v; }
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(a, 2)); bake(geo, mat.cls || 0); return bag.add(geo, panelMat());
  } };
}

function tcSurface(za, zb, NZ, NA, k = 1) {
  const rings = []; for (let j = 0; j <= NZ; j++) { const z = za + (zb - za) * (j / NZ), ring = []; for (let i = 0; i <= NA; i++) ring.push(tcPt(z, -Math.PI / 2 + Math.PI * (i / NA), k)); rings.push(ring); }
  const pos = [], idx = [], uv1 = [], row = NA + 1;
  rings.forEach((r) => r.forEach((p, i) => { pos.push(p.x, p.y, p.z); uv1.push(p.z, (i / NA) * 1.6); }));
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NA; i++) { const a = j * row + i, b = (j + 1) * row + i, c = (j + 1) * row + i + 1, d = j * row + i + 1; idx.push(a, b, c, a, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function tandemCanopy(c, lv) {
  const g = new THREE.Group(), paint = PM.skin(c), { z0, z1, split } = TC, b = new Bag(), nb = new Bag();
  // pilot's glass and the second crew member's hatch (closed underneath, below the base)
  g.add(new THREE.Mesh(tcSurface(z0, split, lv ? 22 : 10, lv ? 24 : 12), PM.canopy(0x2a3440)));
  // (a shell, not capped at the base: a lid there cut through the second crew member at the chest)
  const hatch = lv ? shell(tcSurface(split, z1, 18, 24), 0.02) : capHoles(tcSurface(split, z1, 8, 12)); g.add(new THREE.Mesh(hatch, paint));
  // frames: windscreen bow, the arch between the two, a sill round the base
  const bow = (z, rad) => { const pts = []; for (let i = 0; i <= 18; i++) pts.push(tcPt(z, -Math.PI / 2 + Math.PI * (i / 18), 1.012)); return pipe(pts, rad, 6, 48); };
  b.add(bow(-1.62, 0.03), paint); b.add(bow(split, 0.04), paint);
  const sill = []; for (let i = 0; i < 40; i++) { const t = i / 40, z = t < 0.5 ? z0 + 0.04 + (z1 - z0 - 0.08) * (t * 2) : z1 - 0.04 - (z1 - z0 - 0.08) * ((t - 0.5) * 2), sgn = t < 0.5 ? 1 : -1; sill.push(tcPt(z, sgn * Math.PI / 2, 1.0).add(V(sgn * 0.02, 0.0, 0))); }
  b.add(tubeOf(new THREE.CatmullRomCurve3(sill, true), 120, 0.035, 6, true), paint);
  // the windscreen centre post (a V windscreen) and a frame line along the top of the pilot's hood
  { const pts = []; for (let i = 0; i <= 8; i++) pts.push(tcPt(-1.62 - 0.6 * (i / 8) ** 1.3, 0, 1.012)); b.add(pipe(pts, 0.022, 6, 24), paint); }
  if (lv) {
    // two small side windows in the hatch (glass panes standing just proud of it, framed)
    for (const sgn of [1, -1]) {
      const ctr = tcPt(0.85, sgn * 0.95, 1.0), n = tcPt(0.85, sgn * 0.95, 1.1).sub(ctr).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), n), m = new THREE.Matrix4().compose(ctr.clone().addScaledVector(n, 0.006), q, V(1, 1, 1));
      const pane = new THREE.CircleGeometry(0.13, 20); pane.scale(1.4, 1, 1); pane.applyMatrix4(m); b.add(pane, PM.windscreen());
      const fr = new THREE.TorusGeometry(0.13, 0.014, 4, 24); fr.scale(1.4, 1, 1); fr.applyMatrix4(m); b.add(fr, paint);
    }
    // the cockpit tub under the glass and the hatch (it sinks into the body it sits on): the seats and panel stand on its floor
    { const rings = [-0.06, -0.72].map((y) => { const r = []; for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2, z = -1.95 * Math.cos(a); r.push(V(Math.sin(a) * TC.w(z) * 0.9, y, z)); } return r; });
      const tub = new THREE.Mesh(ringLoft(rings, true, true), PM.seat()); tub.userData.ownTub = true; g.add(tub); } // (kern/build/fitting.h swaps it for one from the skin's opening when seated on a body)
    // the seats' risers (the tub floor at -0.72 and both seats on risers: the seats sat on a floor 10 cm under the cushion, no room for legs)
    for (const [y, z] of [[-0.48, -0.78], [-0.53, 1.02]]) { const h = y - 0.03 + 0.72, rs = new THREE.BoxGeometry(0.3, h, 0.28); rs.translate(0, -0.72 + h / 2, z); b.add(rs, M.darkMetal()); }
    // the rudder pedals' mounts on the floor (crew.js draws the pedals at the pilot's controls.pedZ / pedY)
    for (const sx of [-1, 1]) { const pm = new THREE.BoxGeometry(0.07, 0.07, 0.1); pm.translate(sx * 0.112, -0.685, -1.2); b.add(pm, M.darkMetal()); }
    // the bulkhead between the two cockpits, under the arch
    { const sh = new THREE.Shape(); sh.moveTo(-TC.w(split) * 0.9, -0.72); for (let i = 0; i <= 16; i++) { const p = tcPt(split, -Math.PI / 2 + Math.PI * (i / 16), 0.985); sh.lineTo(p.x, p.y); } sh.lineTo(TC.w(split) * 0.9, -0.72); sh.closePath();
      const bh = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false }); bh.translate(0, 0, split + 0.03); g.userData.bulkhead = bh; } // (painted with the stations: tandemInterior)
    // both stations (jetCockpit.js): ejection seats, consoles, the panels, glare shield, periscope; the crew's seats
    tandemInterior(g, b, nb, { T: TC, tcPt, split, paint });
  } else {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.6, 0.14), PM.seat()); seat.position.set(0, -0.12, -0.48); g.add(seat);
  }
  b.to(g); nb.to(g, true);
  return g;
}

// a textured quad showing an atlas cell, w x h, facing +z, placed by m
function quad(bag, cell, m, w, h) {
  const [x, y, cw, ch] = CELLS[cell], g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * cw) / S, 1 - (y + (1 - uv.getY(i)) * ch) / SH);
  g.applyMatrix4(m); bag.add(g, panelMat()); return g;
}

// a box with rounded edges (corner radius r <= a quarter of each side), smooth shaded
function roundBox(w, h, d, r) {
  const g = new THREE.BoxGeometry(w, h, d, 4, 4, 4), p = g.attributes.position, hw = w / 2, hh = h / 2, hd = d / 2, q = V(), c = V();
  for (let i = 0; i < p.count; i++) {
    q.fromBufferAttribute(p, i); c.set(THREE.MathUtils.clamp(q.x, -hw + r, hw - r), THREE.MathUtils.clamp(q.y, -hh + r, hh - r), THREE.MathUtils.clamp(q.z, -hd + r, hd - r));
    const n = q.clone().sub(c), L = n.length(); if (L > 1e-9) q.copy(c).addScaledVector(n, r / L); p.setXYZ(i, q.x, q.y, q.z);
  }
  g.deleteAttribute('normal'); g.deleteAttribute('uv'); const m = mergeVertices(g, 1e-5); m.computeVertexNormals(); return m;
}

const shellOf = (g) => shell(g, 0.008), capOf = (g) => capHoles(g);

// a surface through a grid of points pts[j][i] (rows along j), its normals turned towards `towards` (a direction)
function gridSurf(pts, towards) {
  const nj = pts.length, ni = pts[0].length, pos = [], idx = [];
  for (const row of pts) for (const q of row) pos.push(q.x, q.y, q.z);
  for (let j = 0; j < nj - 1; j++) for (let i = 0; i < ni - 1; i++) { const a = j * ni + i, b2 = a + 1, c = a + ni, d = c + 1; idx.push(a, c, b2, b2, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const n = V().fromBufferAttribute(g.attributes.normal, 0); if (n.dot(towards) < 0) { for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
  return g;
}

const flat = (geo) => { const g = geo.index ? geo.toNonIndexed() : geo; g.deleteAttribute('normal'); g.computeVertexNormals(); return g; };

// A switch panel: its picture (on bag) and the knobs and toggles standing off it (on nb), w x h, facing +z under m
function switchPanel(bag, nb, cell, m, w, h) {
  quad(bag, cell, m, w, h);
  for (const it of layoutOf(cell).items) {
    const x = (it.u - 0.5) * w, y = (0.5 - it.v) * h, r = it.r * w;
    if (it.kind === 'knob') { const k = new THREE.CylinderGeometry(r * 0.85, r, 0.011, 9); k.rotateX(Math.PI / 2); k.translate(x, y, 0.0055); k.applyMatrix4(m); nb.add(k, M.black()); }
    else if (it.kind === 'tog') { const l = bar(V(x, y, 0), V(x, y + 0.004, 0.014), 0.0035, 0.0035, true, 5); l.applyMatrix4(m); nb.add(l, M.steel()); }
  }
}

// bezel rims round the big round instruments of a panel picture (cell, w x h quad under m)
function bezels(nb, cell, m, w, h, minR = 0.05) {
  for (const d of DIALS[cell]) {
    if (d.r < minR) continue;
    const r = d.r * (CELLS[cell][2] / CELLS[cell][3]) * h, x = (d.u - 0.5) * w, y = (0.5 - d.v) * h; // (r: a fraction of the cell's width)
    const rim = new THREE.TorusGeometry(r * 1.07, 0.0045, 3, 18); rim.translate(x, y, 0.002); rim.applyMatrix4(m); nb.add(rim, M.darkMetal());
  }
}

// a panel on the atlas (needles and symbols tinted from its white swatch), and its dials made live by index: a needle
// (spec: [a signal, what it is at the end of the 270 degree sweep]), the attitude ball ('adi'), the heading card ('hsi')
const livePanel = () => new LivePanel(panelMat(), { white: [752 / S, 1 - 240 / SH] });

function liveDials(lp, cell, m, w, h, spec) {
  const [cx, cy, cw, ch] = CELLS[cell];
  DIALS[cell].forEach((d, i) => {
    const sp = spec[i]; if (!sp) return;
    const r = d.r * w, f = m.clone().multiply(mx([(d.u - 0.5) * w, (0.5 - d.v) * h, 0]));
    if (sp === 'adi') lp.attitude(f, r, { sky: '#3d7fc4', ground: '#6b4a2b', symbol: '#f6a01a', z: 0.0006 });
    else if (sp === 'hsi') {
      const uvAt = (x, y) => [(cx + (d.u + x / w) * cw) / S, 1 - (cy + (d.v - y / h) * ch) / SH], wc = liveColor('#f2f2f2'), uv = lp.white;
      lp.part(f, new Shape().card(r * 0.97, 0.0005, uvAt), { src: 'hdg', xf: turning(0, 1, 0, -1), wrap: true, w: 6 });
      lp.part(f, new Shape().bar(0, -r * 0.55, 0, r * 0.35, r * 0.08, 0.0012, wc, uv).bar(-r * 0.3, r * 0.05, r * 0.3, r * 0.05, r * 0.07, 0.0012, wc, uv).bar(-r * 0.14, -r * 0.48, r * 0.14, -r * 0.48, r * 0.06, 0.0012, wc, uv)
        .poly([[0, r * 0.95], [-r * 0.08, r * 1.08], [r * 0.08, r * 1.08]], 0.0012, liveColor('#f2c300'), uv));
    } else lp.needle(f, { src: sp[0], at: sweep(0, sp[1], -Math.PI * 1.25, Math.PI * 0.25, -0.02, 1.02), len: r * 0.8, w: r * 0.08, z: 0.0012, hub: 2.4, hubCol: '#2a2b2e', damp: 8 });
  });
}

// seatGeo's padded back and pan at `at` (dims: [width, backH, panL, tilt]) with the rest of a jet's seat: the head box
// with its headrest pad and the face-curtain handle on top, side plates up the back, the catapult rails behind, the
// survival-kit pan under the cushion (kit), the seat-pan firing handle at the front. On bag (structure) and nb (small).
function ejectionSeat(bag0, nb, { at, dims, kit = false, frame, headUp = 0, cushion = jetPaint(0x24262a, 1) }) {
  const bag = paintBag(bag0);
  const [w, backH, panL, tilt] = dims, [ax, ay, az] = at, ct = Math.cos(tilt), st = Math.sin(tilt), seatM = cushion;
  const s = seatGeo(w, backH, panL, tilt); s.translate(ax, ay, az); bag.add(s, seatM);
  const up = (k, dz = 0) => V(ax, ay + k * ct, az + k * st + dz); // a point up the back's rake (k along it), dz behind its front
  // head box (the parachute) on the top of the back, its pad facing forward, the loop handle on top
  const hc = up(backH + 0.1 + headUp / 2, 0.04), hb = roundBox(0.3, 0.24 + headUp, 0.15, 0.03); hb.applyMatrix4(mx(hc.toArray(), [tilt, 0, 0])); bag.add(hb, frame);
  const pad = roundBox(0.2, 0.13, 0.03, 0.012); pad.applyMatrix4(mx(up(backH + 0.07 + headUp, -0.045).toArray(), [tilt, 0, 0])); bag.add(pad, seatM);
  { const top = up(backH + 0.22 + headUp, 0.04), hm = mx(top.toArray(), [tilt, 0, 0]);
    const hs = new THREE.BoxGeometry(0.1, 0.022, 0.05); hs.translate(0, 0.003, 0); hs.applyMatrix4(hm); bag.add(hs, frame); // (the handle's housing)
    const h = new THREE.TorusGeometry(0.04, 0.008, 5, 12, Math.PI); h.translate(0, 0.006, 0); h.applyMatrix4(hm); nb.add(h, M.propTip());
    for (const a of [0.5, 1.57, 2.64]) { const s2 = new THREE.CylinderGeometry(0.0095, 0.0095, 0.012, 6); s2.rotateZ(a); s2.translate(Math.cos(a) * 0.04, Math.sin(a) * 0.04 + 0.006, 0); s2.applyMatrix4(hm); nb.add(s2, M.black()); } }
  // side plates up the back, and the rails behind it
  for (const sx of [-1, 1]) {
    // (on the back's side wing, following its taper: seatGeo narrows the back 12 % to the top. It stood off the back as
    // a straight plate at the bottom's width, 1 cm off at the foot and 2.5 at the top)
    const H = backH * 0.92 + headUp, pl = new THREE.BoxGeometry(0.012, H, 0.12), PP = pl.attributes.position;
    for (let i = 0; i < PP.count; i++) { const k = Math.min(1, (PP.getY(i) + H / 2 + 0.01) / backH); PP.setX(i, PP.getX(i) + sx * (0.475 * w * (1 - 0.12 * k) + 0.006)); }
    pl.computeVertexNormals(); pl.applyMatrix4(mx(up(H / 2 + 0.01, 0.03).toArray(), [tilt, 0, 0])); bag.add(pl, frame);
    bag.add(bar(up(-0.02, 0.074).add(V(sx * 0.1, 0, 0)), up(backH + 0.02 + headUp, 0.074).add(V(sx * 0.1, 0, 0)), 0.03, 0.03), M.darkMetal()); // (against the back's rear face)
  }
  // harness webbing: the lap belts' ends lying over the pan's sides with their buckles, the shoulder straps coming out of
  // the head box down the back's top (olive webbing, stitched)
  const web = jetPaint(0x4f5440, 1);
  for (const sx of [-1, 1]) {
    const a = V(ax + sx * (w * 0.43), ay + 0.075, az - panL * 0.3), b2 = V(ax + sx * (w * 0.5 + 0.004), ay - 0.01, az - panL * 0.3);
    bag.add(bar(a, b2, 0.045, 0.004), web); const bk = new THREE.BoxGeometry(0.008, 0.035, 0.05); bk.translate(b2.x + sx * 0.002, b2.y + 0.02, b2.z); nb.add(bk, M.steel());
    bag.add(bar(up(backH + 0.01, 0.019).add(V(sx * 0.075, 0, 0)), up(backH - 0.07, 0.019).add(V(sx * 0.075, 0, 0)), 0.045, 0.004), web);
  }
  // the emergency-oxygen ring (the "green apple") on its cable at the left of the pan's front
  { const ring = new THREE.TorusGeometry(0.016, 0.0045, 5, 12); ring.rotateY(Math.PI / 2); ring.translate(ax - w / 2 - 0.009, ay - 0.012, az - panL * 0.72); bag.add(ring, jetPaint(0x2f6b34));
    nb.add(bar(V(ax - w / 2 - 0.009, ay + 0.004, az - panL * 0.72), V(ax - w / 2 - 0.004, ay + 0.02, az - panL * 0.55), 0.004, 0.004, true, 4), M.steel()); }
  // the survival kit under the cushion (its pan's bottom is 3.3 cm under the seat point) and the firing handle ahead of it
  if (kit) { const k = roundBox(w * 0.86, 0.045, panL * 1.05, 0.01); k.translate(ax, ay - 0.033 - 0.0225 + 0.002, az - panL * 0.45); bag.add(k, frame); }
  { const h = new THREE.TorusGeometry(0.032, 0.007, 5, 12, Math.PI); h.rotateZ(Math.PI); h.translate(ax, ay + 0.0, az - panL * 0.45 - 0.228); nb.add(h, M.propTip());
    for (const a of [-0.6, -1.57, -2.5]) { const s2 = new THREE.CylinderGeometry(0.0085, 0.0085, 0.01, 6); s2.rotateZ(a); s2.translate(ax + Math.cos(a) * 0.032, ay + Math.sin(a) * 0.032, az - panL * 0.45 - 0.228); nb.add(s2, M.black()); } }
}

// where the seat-pan handle is (for the legs' obstacles)
const panHandle = (at, panL) => ({ name: 'seat handle', box: [at[0], at[1] - 0.02, at[2] - panL * 0.45 - 0.228], size: [0.08, 0.05, 0.02], parts: ['legs', 'feet'] });

// Inside the fighter canopy (partDetail.cockpitBuild): everything sits in the tub under the revolved glass (its section
// 1.15 x as tall as wide, the tub its continuation below the base). paint: the airframe's (frames and bows).
export function fighterInterior(g, b0, nb, paint) {
  const b = paintBag(b0);
  // Round 3: painted as the F-16's is, dark gull grey (FS 36231: the tub, consoles, sidewalls, panel and pedestal), black
  // where the real one is (the glare shield, the MFD bezels, the up-front controls, the switch panels' lighting plates)
  const R = fighterGlassR, con = jetPaint(0x5f6367), dark = jetPaint(0x5f6367), lining = jetPaint(0x55585c), frame = jetPaint(0x3a3e44), black = M.black(), seatM = jetPaint(0x24262a, 1), coam = jetPaint(0x16171a, 0.5), worn = jetPaint(0x85898e);
  // The instrument panel as close as the F-16's: its face about 0.7 m from the pilot's eye (0.72 here; it was 1.04),
  // filling the view between the knees and most of the width between the canopy rails, the HUD over it on the glare
  // shield. PZ: how far aft of round 2's place it all moved (panel, wings, glare shield, HUD, indexers, knee panels).
  const PZ = 0.33;
  // occlusion: deeper in the tub darker (the floor, the consoles' feet), and the panel's top under the glare shield
  AO = (x, y, z) => Math.min(0.85, sm(-0.2, -0.52, y) * 0.55 + (z < -0.47 + PZ ? sm(-0.1, 0.22, y) * sm(-0.47 + PZ, -0.55 + PZ, z) * 0.5 : 0) + sm(0.3, 0.46, Math.abs(x)) * 0.15);
  const wallX = (z, y, k = 1) => { const r = R(z) * k, s = Math.min(1, Math.abs(y) / (1.15 * r)); return r * Math.sqrt(1 - s * s); }; // the tub's wall at height y (k: drawn in)
  // ejection seat on rails (its own meshes, userData.seatRail: crew.js moves them to where the pilot set it), so whoever
  // flies it sits back against it within reach of the stick and throttle; set down in the tub so the helmet clears the glass
  const SEAT = { at: [0, -0.4, 0.52], dims: [0.42, 0.62, 0.4, 0.3] };
  { const sb = new Bag(), snb = new Bag(); ejectionSeat(sb, snb, { ...SEAT, kit: true, frame, cushion: jetPaint(0x55594c, 1) });
    const n0 = g.children.length; sb.to(g); snb.to(g, true); for (const m of g.children.slice(n0)) m.userData.seatRail = 0; }
  // side consoles along the tub walls beside the seat (top 18 cm under the glass base, inboard faces 46 cm apart: the
  // thighs pass between them), their outboard sides following the tub down to where it comes in under them
  const CZ0 = -0.4, CZ1 = 0.44, CT = -0.18, CI = 0.23;
  for (const sx of [-1, 1]) {
    const rings = [];
    for (let j = 0; j <= 8; j++) {
      const z = CZ0 + (CZ1 - CZ0) * (j / 8), r = R(z) * 0.985, yb = -1.15 * r * Math.sqrt(Math.max(0, 1 - (CI / r) ** 2)), ring = [V(sx * CI, CT, z)];
      for (let i = 0; i <= 7; i++) { const y = CT + (yb - CT) * (i / 7); ring.push(V(sx * Math.max(CI, wallX(z, y, 0.985)), y, z)); }
      rings.push(ring);
    }
    b.add(flat(ringLoft(rings, true, true)), con);
    // an edge strip along the top's inboard edge
    b.add(bar(V(sx * (CI + 0.004), CT + 0.002, CZ0 + 0.01), V(sx * (CI + 0.004), CT + 0.002, CZ1 - 0.01), 0.008, 0.008), worn); // (worn bright where hands and sleeves rub)
  }
  // the sidewalls over the consoles lined (painted panels following the tub up to the glass base) with the canopy-sill
  // rail along their top; a floor plate (coarse matt) along the tub's bottom under the pedals
  for (const sx of [-1, 1]) {
    const rows = []; for (let j = 0; j <= 10; j++) { const z = -0.5 + 1.25 * (j / 10), row = []; for (const y of [CT + 0.008, -0.1, -0.015]) row.push(V(sx * wallX(z, y, 0.968), y, z)); rows.push(row); }
    b.add(shell(gridSurf(rows, V(-sx, 0, 0)), 0.006), lining);
    const rail = []; for (let j = 0; j <= 10; j++) { const z = -0.5 + 1.25 * (j / 10); rail.push(V(sx * (wallX(z, -0.02, 0.968) - 0.006), -0.02, z)); } b.add(pipe(rail, 0.007, 6, 40), worn);
  }
  { const rows = []; for (let j = 0; j <= 8; j++) { const z = -0.45 + 0.6 * (j / 8), y = -1.07 * R(z), w2 = wallX(z, y, 0.97) - 0.01; rows.push([V(-w2, y, z), V(0, y, z), V(w2, y, z)]); }
    b.add(shell(gridSurf(rows, V(0, 1, 0)), 0.006), jetPaint(0x16171a, 0.5)); }
  // their tops: switch panels round the throttle quadrant (left; crew.js draws it, 9 x 30 cm on the console at the
  // throttle's base) and round the side-stick's mount and armrest (right)
  const top = (cell, sx, x0, x1, z0, z1) => switchPanel(b, nb, cell, mx([sx * (x0 + x1) / 2, CT + 0.0015, (z0 + z1) / 2], [-Math.PI / 2, 0, 0]), x1 - x0, z1 - z0);
  top('sw0', -1, 0.238, 0.43, -0.39, -0.215); top('sw1', -1, 0.238, 0.43, -0.205, -0.03); top('sw4', -1, 0.325, 0.44, -0.015, 0.28); top('sw2', -1, 0.238, 0.415, 0.3, 0.43);
  top('sw3', 1, 0.238, 0.43, -0.39, -0.215); top('sw5', 1, 0.238, 0.43, -0.205, -0.03); top('sw4', 1, 0.36, 0.44, -0.015, 0.3); top('sw1', 1, 0.238, 0.415, 0.33, 0.43);
  // the side-stick's raised mount (the stick from crew.js stands on it) and the forearm's armrest behind it
  { const mt = roundBox(0.1, 0.065, 0.14, 0.015); mt.translate(0.275, CT + 0.0295, 0.06); b.add(mt, con);
    const pad = roundBox(0.1, 0.045, 0.18, 0.016); pad.translate(0.29, -0.1555, 0.23); b.add(pad, seatM); }
  // instrument panel (on a narrow pedestal from kern/fittings.h): the MFDs either side, the up-front controls under the HUD, the
  // standby instruments between the MFDs, caution lights over them
  const pf = mx([0, 0.11, -0.6 + PZ], [-0.2, 0, 0]), on = (x, y, z) => pf.clone().multiply(mx([x, y, z]));
  { const body = new THREE.BoxGeometry(0.52, 0.24, 0.03); body.applyMatrix4(on(0, 0, -0.009)); b.add(body, dark); } // (its face where the old panel's was, top edge under the glare shield's lid)
  for (const [sx, cell] of [[-1, 'mfdA'], [1, 'mfdB']]) { const mb = roundBox(0.155, 0.155, 0.024, 0.006); mb.applyMatrix4(on(sx * 0.165, -0.035, 0.018)); b.add(mb, black); quad(b, cell, on(sx * 0.165, -0.035, 0.0305), 0.15, 0.15);
    for (const [x, y, w2, h2] of [[0, 0.057, 0.12, 0.006], [0, -0.057, 0.12, 0.006], [0.057, 0, 0.006, 0.12], [-0.057, 0, 0.006, 0.12]]) { const lip = new THREE.BoxGeometry(w2, h2, 0.005); lip.applyMatrix4(on(sx * 0.165 + x, -0.035 + y, 0.0328)); nb.add(lip, black); } } // (a lip round the screen: it sits in the bezel)
  { const u = new THREE.BoxGeometry(0.14, 0.0875, 0.06); u.applyMatrix4(on(0, 0.07, 0.036)); b.add(u, black); quad(b, 'ufc', on(0, 0.07, 0.0663), 0.14, 0.0875); }
  quad(b, 'gauges', on(0, -0.06, 0.0068), 0.15, 0.1125); bezels(nb, 'gauges', on(0, -0.06, 0.0068), 0.15, 0.1125, 0.08);
  // live (liveDisplays.js): the standby attitude, airspeed (hundreds of knots), altitude (ten thousands of feet) and
  // heading; the MFDs (radar on the left, a moving map and the engine on the right), the master caution and AB lights
  const lp = livePanel(); liveDials(lp, 'gauges', on(0, -0.06, 0.0068), 0.15, 0.1125, { 0: 'adi', 1: ['kt', 1000], 2: ['alt', 100000], 5: 'hsi' });
  for (const sx of [-1, 1]) lp.screen(on(sx * 0.165, -0.035, 0.0312), 0.1078, 0.1078, { px: [256, 256], hz: sx < 0 ? 6 : 8, z: 0, dark: true, draw: sx < 0 ? 'fighterRadar' : 'fighterMap', key: sx < 0 ? null : 'fighterMapKey' }); // (the radar's sweep 6 times a second; the map when it changes)
  lp.screen(on(-0.086, 0.083, 0.0072), 0.026, 0.04, { px: [64, 96], hz: 8, z: 0, dark: true, draw: 'cautionLamps' });
  for (const sx of [-1, 1]) { quad(b, 'warn', on(sx * 0.165, 0.08, 0.0068), 0.13, 0.049); lp.screen(on(sx * 0.165, 0.08, 0.0074), 0.13, 0.049, { px: [256, 96], hz: 6, z: 0, dark: true, draw: sx < 0 ? 'cautionLeft' : 'cautionRight', key: 'cautionKey' }); } // (live: each legend lit while what it warns of is so)
  // side wings angled in towards the pilot under the glare shield, the landing-gear handle on the left one
  const wings = [-1, 1].map((sx) => mx([sx * 0.325, -0.03, -0.545 + PZ], [0, -sx * 0.71, 0]));
  wings.forEach((wm, i) => { const sx = i ? 1 : -1, bx = new THREE.BoxGeometry(0.17, 0.14, 0.02); bx.applyMatrix4(wm.clone().multiply(mx([0, 0, -0.01]))); b.add(bx, dark);
    const fm = wm.clone().multiply(mx([0, 0, 0.0008])), cell = sx < 0 ? 'wingFL' : 'wingFR'; quad(b, cell, fm, 0.16, 0.12); bezels(nb, cell, fm, 0.16, 0.12, 0.1);
    if (sx < 0) { lp.screen(wm.clone().multiply(mx([0.05, -0.006, 0.0016])), 0.026, 0.02, { px: [64, 48], hz: 8, z: 0, dark: true, draw: 'gearLamps' }); // (the gear's three greens, under its handle)
      const k0 = V(0.045, 0.035, 0).applyMatrix4(wm), k1 = V(0.045, 0.035, 0.04).applyMatrix4(wm); nb.add(bar(k0, k1, 0.008, 0.008, true, 6), M.steel());
      const kn = new THREE.CylinderGeometry(0.014, 0.014, 0.018, 10); kn.rotateX(Math.PI / 2); kn.applyMatrix4(wm.clone().multiply(mx([0.045, 0.035, 0.045]))); nb.add(kn, M.pilot()); } });
  // glare shield over the panel (a part-cylinder hood, open behind), its padded lip along the rear edge
  const gl = new THREE.CylinderGeometry(0.3, 0.3, 0.18, 18, 1, true, -1.3, 2.6); gl.scale(1, 1, 0.6); gl.rotateY(Math.PI); gl.translate(0, 0.14, -0.6 + PZ); b.add(shellOf(gl), coam);
  const glTop = new THREE.CylinderGeometry(0.3, 0.3, 0.012, 18, 1, false, -1.3, 2.6); glTop.scale(1, 1, 0.6); glTop.rotateY(Math.PI); glTop.translate(0, 0.23, -0.6 + PZ); b.add(capOf(glTop), coam);
  b.add(pipe([V(-0.288, 0.229, -0.646 + PZ), V(-0.14, 0.229, -0.62 + PZ), V(0, 0.229, -0.6 + PZ), V(0.14, 0.229, -0.62 + PZ), V(0.288, 0.229, -0.646 + PZ)], 0.011, 6, 30), coam);
  // the coaming deck (anti-glare black) from the glare shield forward to the windscreen and out to the tub's walls over
  // the panel's wings (its back edge stepping aft over their tops), so the panel sits under a deck as the F-16's does
  { const W = (z) => 0.92 * wallX(z, 0.045), zr = (x) => Math.abs(x) < 0.25 ? -0.31 : Math.min(-0.16, -0.31 + (Math.abs(x) - 0.25) * 1.1), rows = [];
    for (let j = 0; j <= 8; j++) { const u = j / 8, row = []; for (let i = 0; i <= 10; i++) { const sx = -1 + 2 * (i / 10); let x = sx * 0.44, z = 0; for (let k = 0; k < 3; k++) { z = -0.95 + u * (zr(x) + 0.95); x = sx * W(z); } row.push(V(x, 0.045, z)); } rows.push(row); }
    b.add(shell(gridSurf(rows, V(0, 1, 0)), 0.006), coam); }
  // the HUD: its body on the glare shield, the combiner glass in a frame on top, the symbology glowing on it
  const hf = mx([0, 0.345, -0.62 + PZ], [-0.35, 0, 0]), HUDG = [0.19, 0.16]; // (the combiner glass: about 15 x 13 degrees from the pilot's eye, at the eye line: the boresight in view, the foot on the HUD's body)
  { const hb = roundBox(0.13, 0.035, 0.1, 0.008); hb.translate(0, 0.2535, -0.635 + PZ); b.add(hb, black);
    const hud = new THREE.PlaneGeometry(HUDG[0], HUDG[1]); hud.applyMatrix4(hf); nb.add(hud, combinerMat());
    // the symbology (liveHud.js): collimated, drawn at infinity through the combiner
    const sym = new THREE.PlaneGeometry(HUDG[0] - 0.008, HUDG[1] - 0.008); sym.applyMatrix4(hf.clone().multiply(mx([0, 0, 0.002]))); collimatedHud(lp, g, sym, { occluders: [[0, 0.2535, -0.635 + PZ, 0.068, 0.021, 0.056], ...[-1, 1].map((sx) => [sx * 0.12, 0.252, -0.665 + PZ, 0.027, 0.017, 0.015])] }); // (its body, hb below, and the indexers)
    // a second, shorter plate just forward of it (the F-16's combiner is a pair of glass plates), held at the sides by slim
    // brackets rising from the HUD's body a third of the way up; the glass's top edge free, no frame over it
    { const p2 = new THREE.PlaneGeometry(HUDG[0] - 0.01, HUDG[1] * 0.72); p2.translate(0, -HUDG[1] * 0.14, -0.014); p2.applyMatrix4(hf); nb.add(p2, combinerMat()); }
    const c = (x, y, z = 0) => V(x, y, z).applyMatrix4(hf), hx = HUDG[0] / 2 + 0.0025, hy = HUDG[1] / 2;
    for (const sx of [-1, 1]) nb.add(bar(c(sx * hx, -hy - 0.05, -0.007), c(sx * hx, -hy + HUDG[1] * 0.36, -0.007), 0.005, 0.016, true, 6), black); // (down into the body)
    nb.add(bar(c(-hx, -hy - 0.002, -0.007), c(hx, -hy - 0.002, -0.007), 0.004, 0.018, true, 6), black); }
  lp.to(g);
  // Round 2, the F-16's density (photos: F-16C cockpit, F-16 right console and side-stick, F-16 cockpits on Commons):
  // the centre pedestal under the panel down to the floor (its own pictures: fuel quantity and flow, a caution block,
  // oxygen and cabin gauges, buttons), the knee panels (the auxiliary consoles: each console's forward end rising to
  // the panel's wing, its sloped top a switch panel), the indexers either side of the HUD on the glare shield, the
  // canopy handle and the jettison T-handle on the sills, wiring looms clipped along the sidewalls, the canopy's
  // actuator on the deck behind the seat.
  // Round 3: with the panel this close the pedestal is over the feet (on the rudder pedals, 13 cm either side of the
  // middle): it comes down between the knees to just over the toes, and from there a narrow foot (the pedal-adjust
  // crank on it) runs down to the floor between the feet, 2 cm clear of them.
  const PED = { x: 0.072, y0: -0.23, y1: -0.012, z0: -0.33, z1: -0.244 }, STEM = { x: 0.03, y1: -0.23, z0: -0.33, z1: -0.285, floor: -0.5 };
  { const pb = new THREE.BoxGeometry(PED.x * 2, PED.y1 - PED.y0, PED.z1 - PED.z0); pb.translate(0, (PED.y0 + PED.y1) / 2, (PED.z0 + PED.z1) / 2); b.add(pb, dark);
    quad(b, 'pedT', mx([0, (PED.y0 + PED.y1) / 2 + 0.0025, PED.z1 + 0.0007]), 0.13, 0.214);
    const st = new THREE.BoxGeometry(STEM.x * 2, STEM.y1 - STEM.floor, STEM.z1 - STEM.z0); st.translate(0, (STEM.y1 + STEM.floor) / 2, (STEM.z0 + STEM.z1) / 2); b.add(st, dark);
    const lab = new THREE.BoxGeometry(0.044, 0.012, 0.002); lab.translate(0, -0.268, STEM.z1 + 0.001); b.add(lab, jetPaint(0x16171a)); // (its PEDAL ADJ placard)
    const ck = new THREE.CylinderGeometry(0.016, 0.018, 0.02, 12); ck.rotateX(Math.PI / 2); ck.translate(0, -0.3, STEM.z1 + 0.01); nb.add(ck, M.darkMetal());
    const kn = new THREE.CylinderGeometry(0.007, 0.007, 0.02, 8); kn.rotateX(Math.PI / 2); kn.translate(0.008, -0.3, STEM.z1 + 0.028); nb.add(kn, black); }
  const auxTop = (z) => z < -0.54 + PZ ? -0.12 : -0.12 - 0.058 * (z + 0.54 - PZ) / 0.135, AUX0 = -0.56 + PZ, AUX1 = -0.402 + PZ; // (the top slopes down aft to the console's)
  for (const sx of [-1, 1]) {
    const rings = [];
    for (let j = 0; j <= 6; j++) {
      const z = AUX0 + (AUX1 - AUX0) * (j / 6), yt = auxTop(z), r = R(z) * 0.962, yb = -1.15 * r * Math.sqrt(Math.max(0, 1 - (CI / r) ** 2)), ring = [V(sx * CI, yt, z)];
      for (let i = 0; i <= 7; i++) { const y = yt + (yb - yt) * (i / 7); ring.push(V(sx * Math.max(CI, wallX(z, y, 0.962)), y, z)); }
      rings.push(ring);
    }
    b.add(flat(ringLoft(rings, true, true)), con);
    const a = Math.atan2(0.058, 0.135), zc = -0.4725 + PZ, m = mx([sx * 0.3375, auxTop(zc) + 0.0015, zc], [-(Math.PI / 2 - a), 0, 0]);
    switchPanel(b, nb, sx < 0 ? 'aux' : 'aux2', m, 0.185, 0.13);
    b.add(bar(V(sx * (CI + 0.004), auxTop(-0.54 + PZ) + 0.002, -0.55 + PZ), V(sx * (CI + 0.004), auxTop(-0.405 + PZ) + 0.002, -0.405 + PZ), 0.008, 0.008), worn);
  }
  for (const [sx, cell] of [[-1, 'aoa'], [1, 'nws']]) { const ib = roundBox(0.05, 0.03, 0.024, 0.004); ib.translate(sx * 0.12, 0.252, -0.666 + PZ); b.add(ib, black); quad(b, cell, mx([sx * 0.12, 0.252, -0.6535 + PZ]), 0.044, 0.022); }
  { // the canopy handle on the right sill (a bracket on the lining, the lever along it, its grip forward) and the canopy
    // jettison T-handle (yellow and black) on the left sill ahead of the throttle
    const x = wallX(-0.04, -0.08, 0.968) - 0.004, steel = M.steel();
    const br = new THREE.BoxGeometry(0.014, 0.05, 0.03); br.translate(x - 0.007, -0.08, 0.04); nb.add(br, steel);
    nb.add(bar(V(x - 0.016, -0.08, 0.04), V(x - 0.022, -0.075, -0.1), 0.012, 0.008), steel);
    const gr = roundBox(0.022, 0.03, 0.05, 0.008); gr.translate(x - 0.024, -0.074, -0.12); nb.add(gr, black);
    const xl = wallX(-0.3, -0.07, 0.968) - 0.004, yel = jetPaint(0xd8b21c);
    const hs = new THREE.BoxGeometry(0.012, 0.04, 0.05); hs.translate(-(xl - 0.006), -0.07, -0.3); b.add(hs, jetPaint(0x222428));
    nb.add(bar(V(-(xl - 0.012), -0.07, -0.3), V(-(xl - 0.03), -0.07, -0.3), 0.008, 0.008, true, 6), steel);
    const th = new THREE.CylinderGeometry(0.008, 0.008, 0.06, 8); th.rotateX(Math.PI / 2); th.translate(-(xl - 0.036), -0.07, -0.3); b.add(th, yel);
    for (const dz of [-0.02, 0, 0.02]) { const st = new THREE.CylinderGeometry(0.0085, 0.0085, 0.008, 8); st.rotateX(Math.PI / 2); st.translate(-(xl - 0.036), -0.07, -0.3 + dz); nb.add(st, black); } }
  // switch panels on the sidewall linings over the consoles (the F-16's sidewalls carry them forward of the canopy handle
  // and behind it), leaning with the tub's wall: the left ones behind the T-handle, the right ones either side of the
  // canopy handle
  const wallPanel = (cell, sx, zc) => {
    const yt = -0.064, yb = -0.156, T = V(sx * (wallX(zc, yt, 0.968) - 0.009), yt, zc), Bt = V(sx * (wallX(zc, yb, 0.968) - 0.009), yb, zc), up = T.clone().sub(Bt).normalize();
    const zx = V(-sx, 0, 0).addScaledVector(up, sx * up.x).normalize(); // (facing inboard, square to the wall's lean)
    const xa = up.clone().cross(zx).normalize(), m = new THREE.Matrix4().makeBasis(xa, up, zx).setPosition(T.clone().lerp(Bt, 0.5));
    switchPanel(b, nb, cell, m, 0.15, 0.092);
  };
  wallPanel('sw2', -1, -0.165); wallPanel('sw5', -1, -0.01); wallPanel('sw3', 1, -0.31); wallPanel('sw0', 1, 0.205);
  for (const sx of [-1, 1]) { // wiring looms along the sidewalls under the sill rail, clipped every 20 cm
    const pts = []; for (let j = 0; j <= 12; j++) { const z = -0.38 + 1.1 * (j / 12); pts.push(V(sx * (wallX(z, -0.045, 0.968) - 0.009), -0.045, z)); }
    nb.add(pipe(pts, 0.0055, 5, 36), black);
    for (let j = 0; j <= 5; j++) { const z = -0.36 + 0.2 * j, q = V(sx * (wallX(z, -0.045, 0.968) - 0.007), -0.045, z), c = new THREE.BoxGeometry(0.008, 0.016, 0.01); c.translate(q.x, q.y, q.z); nb.add(c, M.steel()); } }
  { // the canopy's actuator on the deck behind the seat (aft of the avionics boxes): its cylinder from a mount on the deck to the hinge
    const dy = (z) => 0.12 + (-0.012 - 0.12) * ((z - 0.93) / (1.95 - 0.93)), a0 = V(0, dy(1.3) + 0.03, 1.3), a1 = V(0, dy(1.62) + 0.06, 1.62), mid = a0.clone().lerp(a1, 0.55);
    const mt = new THREE.BoxGeometry(0.08, 0.04, 0.06); mt.translate(0, dy(1.3) + 0.016, 1.3); b.add(mt, frame);
    b.add(bar(a0, mid, 0.045, 0.045, true, 10), frame); nb.add(bar(mid, a1, 0.022, 0.022, true, 8), M.chrome());
    for (const sx of [-1, 1]) { const hb = new THREE.BoxGeometry(0.02, 0.09, 0.07); hb.translate(sx * 0.035, dy(1.62) + 0.04, 1.62); b.add(hb, frame); } }
  // three mirrors on the windscreen bow (z -0.62: the bow's section half-width w, height h), facing the pilot
  { const r = R(-0.62), w = r + 0.006, h = r * 1.15 + 0.006;
    for (const da of [-0.5, 0, 0.5]) { const a = Math.PI / 2 + da, p = V(-Math.cos(a) * w, Math.sin(a) * h, -0.6), n = V(-Math.cos(a) * w, Math.sin(a) * h, 0).normalize();
      const c = p.addScaledVector(n, -0.05), mm = mx(c.toArray(), [0.3, 0, -da * 0.9]);
      const mb = new THREE.BoxGeometry(0.075, 0.03, 0.008); mb.applyMatrix4(mm); nb.add(mb, black);
      const mf = new THREE.PlaneGeometry(0.068, 0.023); mf.applyMatrix4(mm.clone().multiply(mx([0, 0, 0.0041]))); nb.add(mf, M.chrome());
      nb.add(bar(c.clone().addScaledVector(n, 0.008), c.clone().addScaledVector(n, 0.04), 0.008, 0.008, true, 5), black); } }
  // a bulkhead behind the seat (to the tub's walls, up to 12 cm over the glass base) and the avionics deck sloping back
  // from it under the canopy's tail
  { const zb = 0.93, yt = 0.12, y0 = -0.46, sh = new THREE.Shape(), N = 10;
    sh.moveTo(wallX(zb, y0, 0.98), y0); for (let i = 1; i <= N; i++) { const y = y0 + (yt - y0) * (i / N); sh.lineTo(wallX(zb, y, 0.98), y); }
    for (let i = N; i >= 0; i--) { const y = y0 + (yt - y0) * (i / N); sh.lineTo(-wallX(zb, y, 0.98), y); }
    const bh = new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: false, curveSegments: 1 }); bh.translate(0, 0, zb); b.add(bh, con);
    const pos = [], idx = [], NZ = 10; for (let j = 0; j <= NZ; j++) { const z = zb + (1.95 - zb) * (j / NZ), y = yt + (-0.012 - yt) * (j / NZ), x = wallX(z, y, 0.975); pos.push(-x, y, z, x, y, z); if (j) { const a = (j - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
    const dk = new THREE.BufferGeometry(); dk.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); dk.setIndex(idx); dk.computeVertexNormals(); b.add(dk, con);
    for (const [x, z, w2, h2, d2] of [[0.06, 1.12, 0.14, 0.05, 0.14], [-0.08, 1.2, 0.1, 0.04, 0.1]]) { const y = yt + (-0.012 - yt) * ((z - zb) / (1.95 - zb)); const bx = new THREE.BoxGeometry(w2, h2, d2); bx.translate(x, y + h2 / 2 - 0.004, z); nb.add(bx, M.darkMetal()); } }
  // the pilot (crew.js) on the seat: the side-stick on its mount on the right console (the forearm on the armrest), the
  // throttle on the left console, the feet on the rudder pedals just ahead of the seat (the tub floor is ~-0.52)
  g.userData.seats = [{ p: [0, -0.28, 0.4], s: 0.88, fit: { at: SEAT.at, dims: SEAT.dims, floor: -0.52, feet: 'pedals' },
    controls: { stickBase: [0.27, 0.17, -0.33], stickLen: 0.11, thrBase: [-0.27, 0.1, -0.25], thrLen: 0.11, pedZ: -0.55, pedY: -0.22, grips: 'f16' },
    adjust: { seatZ: [-0.08, 0.02], seatY: [-0.03, 0.03] } }]; // (the seat runs 8 cm forward to 2 cm back, 3 cm up or down)
  g.userData.fit = [{ kind: 'seat', p: [0, -0.475, 0.36], w: 0.24, d: 0.22 }, { kind: 'panel', p: [0, STEM.floor, (STEM.z0 + STEM.z1) / 2], w: STEM.x * 2, d: STEM.z1 - STEM.z0 }]; // (the seat's rails under the survival kit; the pedestal's foot carried on down if the floor is deeper)
  // what the pilot must keep clear of: inside the glass (revolved, 1.15 x as tall as wide; walls below its base), the
  // consoles with their knobs, the side-stick's mount and armrest (the legs and torso only: the forearm rests on it), the
  // panel and everything standing off it, the wings, the glare shield, the HUD, the seat-pan handle (the legs)
  g.userData.seats[0].obstacles = [{ name: 'canopy', inside: insideRows(FIGHTER_GLASS[0][0], FIGHTER_GLASS.at(-1)[0], 72, (z) => [fighterGlassR(z), fighterGlassR(z) * 1.15, 0]) },
    ...[-1, 1].map((sx) => ({ name: 'console', box: [sx * 0.335, -0.3725, 0.02], size: [0.21, 0.415, 0.84] })), { name: 'armrest', box: [0.29, -0.15, 0.15], size: [0.13, 0.06, 0.34], parts: ['legs', 'torso'] },
    boxObstacle('panel', on(0, 0, -0.009), [0.52, 0.24, 0.03]), boxObstacle('UFC', on(0, 0.07, 0.036), [0.14, 0.0875, 0.06]),
    ...[-1, 1].map((sx) => boxObstacle('MFD', on(sx * 0.165, -0.035, 0.018), [0.155, 0.155, 0.024])), ...wings.map((wm) => boxObstacle('panel wing', wm.clone().multiply(mx([0, 0, 0.005])), [0.17, 0.14, 0.05])),
    hoodObstacle('glare shield', 0.3, 0.6, 1.3, 0.14, -0.6 + PZ, 0.18), boxObstacle('HUD', hf, [0.21, 0.18, 0.02]), { name: 'HUD body', box: [0, 0.2535, -0.635 + PZ], size: [0.13, 0.035, 0.1] }, panHandle(SEAT.at, SEAT.dims[2]),
    { name: 'pedestal', box: [0, (PED.y0 + PED.y1) / 2, (PED.z0 + PED.z1) / 2 + 0.004], size: [PED.x * 2, PED.y1 - PED.y0, PED.z1 - PED.z0 + 0.008] },
    { name: 'pedestal foot', box: [0, (STEM.y1 + STEM.floor) / 2, (STEM.z0 + STEM.z1) / 2 + 0.01], size: [STEM.x * 2 + 0.01, STEM.y1 - STEM.floor, STEM.z1 - STEM.z0 + 0.04] },
    ...[-1, 1].map((sx) => ({ name: 'knee panel', box: [sx * 0.335, -0.31, -0.48 + PZ], size: [0.21, 0.4, 0.16] })), ...[-1, 1].map((sx) => ({ name: 'indexer', box: [sx * 0.12, 0.252, -0.665 + PZ], size: [0.05, 0.03, 0.026] })),
    { name: 'canopy handle', box: [0.45, -0.077, -0.04], size: [0.06, 0.06, 0.2] }, ...[[-1, -0.165], [-1, -0.01], [1, -0.31], [1, 0.205]].map(([sx, z]) => ({ name: 'wall panel', box: [sx * 0.455, -0.11, z], size: [0.05, 0.1, 0.15] })), { name: 'jettison handle', box: [-0.44, -0.07, -0.3], size: [0.06, 0.05, 0.07] }];
  AO = null;
}

// Inside the tandem canopy (supersonicParts.tandemCanopy, detail build): the pilot under the glass, the RSO under the
// hatch behind the bulkhead (at z split .. split + 0.06). T: { w, h } the canopy's half-width and height at z,
// tcPt(z, a, k) a point on its section, paint the airframe's.
function tandemInterior(g, b0, nb, { T, tcPt, split, paint }) {
  const b = paintBag(b0);
  const grey = jetPaint(0x596067), panel = jetPaint(0x141518), black = M.black(), frame = jetPaint(0x2a2c30), coam = jetPaint(0x16171a, 0.5);
  // occlusion: deep in the tub, the pilot's panel under its glare shield, the RSO's station shut in under the hatch
  AO = (x, y, z) => Math.min(0.85, sm(-0.4, -0.72, y) * 0.55 + (z < -1.38 && z > -1.7 ? sm(-0.35, 0.1, y) * 0.45 : 0) + (z > split ? 0.12 + sm(0.05, 0.3, y) * 0.15 : 0));
  // ejection seats (the tub floor at -0.72, both seats on risers)
  const SEAT1 = { at: [0, -0.48, -0.62], dims: [0.42, 0.66, 0.4, 0.26] }, SEAT2 = { at: [0, -0.53, 1.18], dims: [0.42, 0.62, 0.4, 0.26] };
  ejectionSeat(b, nb, { ...SEAT1, frame }); ejectionSeat(b, nb, { ...SEAT2, frame, headUp: 0.05 }); // (the RSO sits taller against the back: the head box higher, clear of the shoulders)
  // the pilot's side consoles (grey, as in the museum aircraft), switch panels on their tops round the throttle quadrant
  const P1 = { x: 0.31, y: -0.51, z: -0.88, w: 0.15, h: 0.42, d: 0.78 };
  const cons = (c, sx) => { const k = roundBox(c.w, c.h, c.d, 0.012); k.translate(sx * c.x, c.y, c.z); b.add(k, grey); };
  const top = (c, cell, sx, x0, x1, z0, z1) => switchPanel(b, nb, cell, mx([sx * (x0 + x1) / 2, c.y + c.h / 2 + 0.0015, (z0 + z1) / 2], [-Math.PI / 2, 0, 0]), x1 - x0, z1 - z0);
  for (const sx of [-1, 1]) cons(P1, sx);
  top(P1, 'sw4', -1, 0.318, 0.378, -1.2, -0.92); top(P1, 'sw2', -1, 0.242, 0.378, -0.89, -0.7); top(P1, 'sw0', -1, 0.242, 0.378, -0.69, -0.5);
  top(P1, 'sw3', 1, 0.242, 0.378, -1.26, -1.075); top(P1, 'sw1', 1, 0.242, 0.378, -1.065, -0.885); top(P1, 'sw5', 1, 0.242, 0.378, -0.87, -0.69); top(P1, 'sw0', 1, 0.242, 0.378, -0.68, -0.5);
  // the centre pedestal under the panel, between the legs
  { const ped = new THREE.BoxGeometry(0.12, 0.28, 0.16); ped.translate(0, -0.59, -1.5); b.add(ped, panel); }
  // the panel: black, dense with round gauges (the picture, bezels on the big ones); the glare shield over it with its lip
  { const body = new THREE.BoxGeometry(0.5, 0.554, 0.15); body.translate(0, -0.183, -1.485); b.add(body, panel); // (its top up under the glare shield's lid, which it carries)
    const pm = mx([0, -0.19, -1.4095]); quad(b, 'sr71', pm, 0.48, 0.42); bezels(nb, 'sr71', pm, 0.48, 0.42, 0.055); quad(b, 'warn', mx([0, 0.058, -1.4095]), 0.2, 0.0625);
    // live (liveDisplays.js): the attitude ball, the heading card, airspeed (hundreds of knots) and altitude (ten
    // thousands of feet), the triple display's KEAS / Mach / altitude
    const lp = livePanel(); liveDials(lp, 'sr71', pm, 0.48, 0.42, { 0: 'adi', 1: 'hsi', 2: ['kt', 1000], 3: ['alt', 100000] });
    lp.screen(pm.clone().multiply(mx([-0.1344, 0.1575, 0.0006])), 0.1344, 0.0546, { px: [256, 104], hz: 8, z: 0, dark: true, draw: 'sr71Triple' }); lp.to(g); }
  const gl = new THREE.CylinderGeometry(0.3, 0.3, 0.16, 18, 1, true, -1.3, 2.6); gl.scale(1, 1, 0.55); gl.rotateY(Math.PI); gl.translate(0, 0.02, -1.5); b.add(shellOf(gl), coam);
  const glTop = new THREE.CylinderGeometry(0.3, 0.3, 0.012, 18, 1, false, -1.3, 2.6); glTop.scale(1, 1, 0.55); glTop.rotateY(Math.PI); glTop.translate(0, 0.1, -1.5); b.add(capOf(glTop), coam);
  b.add(pipe([V(-0.288, 0.1, -1.544), V(-0.14, 0.1, -1.52), V(0, 0.1, -1.5), V(0.14, 0.1, -1.52), V(0.288, 0.1, -1.544)], 0.011, 6, 30), coam);
  // side wings of the panel angled in to the pilot (gear handle on the left), under the glare shield, ahead of the consoles
  const wings = [-1, 1].map((sx) => mx([sx * 0.3, -0.24, -1.37], [0, -sx * 0.75, 0])); // (their inner ends against the panel's sides)
  wings.forEach((wm, i) => { const sx = i ? 1 : -1, bx = new THREE.BoxGeometry(0.14, 0.3, 0.02); bx.applyMatrix4(wm.clone().multiply(mx([0, 0, -0.01]))); b.add(bx, panel);
    switchPanel(b, nb, sx < 0 ? 'wingL' : 'sw5', wm.clone().multiply(mx([0, 0.04, 0.0008])), 0.13, sx < 0 ? 0.1 : 0.11);
    if (sx < 0) { const kn = new THREE.CylinderGeometry(0.014, 0.014, 0.018, 10); kn.rotateX(Math.PI / 2); kn.applyMatrix4(wm.clone().multiply(mx([0.02, -0.08, 0.04]))); nb.add(kn, M.pilot()); nb.add(bar(V(0.02, -0.08, 0).applyMatrix4(wm), V(0.02, -0.08, 0.035).applyMatrix4(wm), 0.008, 0.008, true, 6), M.steel()); } });
  // the periscope on the canopy roof (its fairing outside, the eyepiece and mirror hanging inside under the glass)
  const zp = -1.3, yTop = tcPt(zp, 0).y;
  { const f = new THREE.CapsuleGeometry(0.03, 0.12, 4, 8); f.rotateX(Math.PI / 2); f.scale(1, 0.8, 1); f.translate(0, yTop + 0.018, zp); b.add(f, paint);
    const ep = roundBox(0.08, 0.05, 0.07, 0.012); ep.translate(0, yTop - 0.03, zp); b.add(ep, black); // (up against its fairing through the glass)
    const mf = new THREE.PlaneGeometry(0.06, 0.03); mf.translate(0, yTop - 0.032, zp + 0.0355); nb.add(mf, M.chrome()); }
  // the bulkhead between the stations (built by the canopy: its shape follows the arch), painted like the consoles
  if (g.userData.bulkhead) { b.add(g.userData.bulkhead, frame); delete g.userData.bulkhead; }
  // the RSO's station: the panel on the bulkhead's back with the viewsight's big round scope in the middle, grey consoles
  const zf = split + 0.06, RS = { y: -0.25, h: 0.5, d: 0.13 };
  { const body = new THREE.BoxGeometry(0.56, RS.h, RS.d); body.translate(0, RS.y, zf + RS.d / 2); b.add(body, panel);
    const pm = mx([0, -0.215, zf + RS.d + 0.0005]); quad(b, 'rso', pm, 0.54, 0.405); bezels(nb, 'rso', pm, 0.54, 0.405, 0.05);
    const sc = DIALS.rso[0], sy = -0.215 + (0.5 - sc.v) * 0.405, sr = sc.r * 0.54; // the scope's hood
    const hood = new THREE.LatheGeometry([new THREE.Vector2(sr * 1.1, 0), new THREE.Vector2(sr * 1.22, 0), new THREE.Vector2(sr * 1.2, 0.045), new THREE.Vector2(sr * 1.12, 0.045), new THREE.Vector2(sr * 1.1, 0)], 20); hood.rotateX(Math.PI / 2); hood.translate(0, sy, zf + RS.d); b.add(hood, black);
    // an upper panel over it (switches) up to 18 cm over the glass base
    const up2 = new THREE.BoxGeometry(0.5, 0.18, 0.06); up2.translate(0, 0.09, zf + 0.03); b.add(up2, panel); switchPanel(b, nb, 'sw4', mx([0, 0.09, zf + 0.0605]), 0.48, 0.16); }
  const P2 = { x: 0.31, y: -0.56, z: 1.04, w: 0.11, h: 0.32, d: 0.56 }; // (beside the seat only: the feet go out either side of the panel's footwell)
  for (const sx of [-1, 1]) cons(P2, sx);
  top(P2, 'sw1', -1, 0.262, 0.358, 0.78, 1.0); top(P2, 'sw3', -1, 0.262, 0.358, 1.02, 1.31); top(P2, 'sw2', 1, 0.262, 0.358, 0.78, 1.0); top(P2, 'sw5', 1, 0.262, 0.358, 1.02, 1.31);
  // the sidewalls over the consoles lined (painted panels up to just under the glass base, the sill rail on top)
  for (const [c, y0] of [[P1, P1.y + P1.h / 2], [P2, P2.y + P2.h / 2]]) for (const sx of [-1, 1]) {
    const x = c.x + c.w / 2 + 0.006, l = new THREE.BoxGeometry(0.012, -0.08 - y0, c.d); l.translate(sx * x, (y0 - 0.08) / 2, c.z); b.add(l, grey); // (grey like the consoles, as the museum aircraft's are; its panels stay black)
    b.add(bar(V(sx * (x - 0.008), -0.085, c.z - c.d / 2), V(sx * (x - 0.008), -0.085, c.z + c.d / 2), 0.012, 0.012, true, 6), jetPaint(0x5d6168));
  }
  // the pilot's sidewalls (as the fighter's): switch panels on the linings over the consoles, a wiring loom clipped
  // along under the sill rail
  for (const sx of [-1, 1]) {
    const x = P1.x + P1.w / 2;
    for (const [zc, cell] of [[-1.12, sx < 0 ? 'sw3' : 'sw0'], [-0.76, sx < 0 ? 'sw1' : 'sw2']]) switchPanel(b, nb, cell, mx([sx * (x - 0.0005), -0.19, zc], [0, -sx * Math.PI / 2, 0]), 0.15, 0.092);
    nb.add(bar(V(sx * (x - 0.006), -0.122, P1.z - P1.d / 2 + 0.01), V(sx * (x - 0.006), -0.122, P1.z + P1.d / 2 - 0.01), 0.011, 0.011, true, 5), black);
    for (let j = 0; j < 4; j++) { const c = new THREE.BoxGeometry(0.008, 0.018, 0.01); c.translate(sx * (x - 0.004), -0.122, P1.z - P1.d / 2 + 0.08 + j * 0.2); nb.add(c, M.steel()); }
  }
  // the pilot: centre stick from the floor between the knees, throttles on the left console, feet on the rudder pedals
  g.userData.seats = [{ p: [0, -0.35, -0.74], s: 0.86, fit: { at: SEAT1.at, dims: SEAT1.dims, floor: -0.72, feet: 'pedals' },
    controls: { stickBase: [0, -0.3, -0.34], stickLen: 0.61, thrBase: [-0.27, 0.04, -0.3], thrLen: 0.12, pedZ: -0.48, pedY: -0.3 } },
  { p: [0, -0.4, 1.06], s: 0.86, role: 'crew', fit: { at: SEAT2.at, dims: SEAT2.dims, floor: -0.72 } }];
  // what the crew must keep clear of: inside the glass and the hatch (tcPt's sections: |x / w|^2 + |(y + 0.06) / (h +
  // 0.06)|^(8/3) = 1; the tub's walls under them at 0.9 x), the bulkhead between the two; the pilot's consoles (with
  // their knobs), panel, wings, glare shield, the pedestal under it, the periscope; the RSO's panel, scope and consoles
  const glass = { name: 'canopy', ey: 8 / 3, wBelow: 0.9, inside: insideRows(T.z0, T.z1, 92, (z) => [T.w(z), T.h(z) + 0.06, -0.06]) };
  const conObs = (c) => [-1, 1].map((sx) => ({ name: 'console', box: [sx * c.x, c.y + 0.0075, c.z], size: [c.w, c.h + 0.015, c.d] }));
  g.userData.seats[0].obstacles = [glass, { name: 'bulkhead', plane: [0, 0, -1], at: [0, 0, split + 0.03] }, ...conObs(P1),
    { name: 'panel', box: [0, -0.183, -1.485], size: [0.5, 0.554, 0.17] }, ...wings.map((wm) => boxObstacle('panel wing', wm.clone().multiply(mx([0, 0, 0.005])), [0.14, 0.3, 0.05])),
    hoodObstacle('glare shield', 0.3, 0.55, 1.3, 0.02, -1.5, 0.16), { name: 'pedestal', box: [0, -0.59, -1.5], size: [0.12, 0.28, 0.16] },
    { name: 'periscope', box: [0, yTop - 0.03, zp], size: [0.08, 0.05, 0.07] }, panHandle(SEAT1.at, SEAT1.dims[2]),
    ...[-1, 1].map((sx) => ({ name: 'sidewall', box: [sx * (P1.x + P1.w / 2 - 0.01), -0.16, P1.z], size: [0.03, 0.12, P1.d] }))];
  g.userData.seats[1].obstacles = [glass, { name: 'bulkhead', plane: [0, 0, 1], at: [0, 0, split + 0.06] }, ...conObs(P2),
    { name: 'RSO panel', box: [0, RS.y, zf + RS.d / 2 + 0.03], size: [0.56, RS.h, RS.d + 0.06] }, { name: 'RSO upper panel', box: [0, 0.09, zf + 0.04], size: [0.5, 0.18, 0.08] }, panHandle(SEAT2.at, SEAT2.dims[2])];
  AO = null;
}

MODELS.ck_tandem = tandemCanopy;
