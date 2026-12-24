// The bubble canopy's cockpit (ck_bubble detail, called from partDetail.cockpitBuild): a single-seat sport plane's
// office under the glass, assembled from photos of real ones (Extra 300 / 330LX, Van's RV-6 / RV-8, Pitts S-2, CAP 10):
//   - a black anti-glare glareshield following the canopy's base forward to the windscreen, with a padded roll along
//     its edge and a whiskey compass on top;
//   - under it a full-width instrument panel with an arched top: the six-pack (airspeed, attitude, altimeter / turn
//     coordinator, heading, vertical speed) on the left, a moving-map screen and a com radio in the middle, tach,
//     manifold pressure, a g-meter and the small engine gauges on the right; a key switch and a row of toggles, the
//     push-pull prop / mixture / carb heat knobs and the circuit breakers along the bottom (all drawn in one texture
//     atlas, with real bezels, toggles, knobs and key standing off it);
//   - side consoles along both walls at hip height: the throttle quadrant (the crew's throttle stands in it), the fuel
//     selector and the trim wheel on the left, a padded armrest on the right;
//   - tuck-and-roll leather side panels under an aluminium canopy rail, a ribbed rubber floor mat (these follow the
//     tub the canopy gets on whatever body it is seated on: kern/build/joins.h calls fitTub);
//   - the composite seat with leather cushions, a pleated back, a headrest and the harness (shoulder straps through
//     slots in the back, lap belt anchors), on its rails.
// Proportions: the cockpit is built round the crew's seat point (the pilot is a 0.8 scale figure); the panel's
// gauges are sized like real 3 1/8" and 2 1/4" instruments on that scale.
// Cost: about 7.5k triangles at full detail (lv 2) in 4 materials (the atlas, leather, matte black and the kit
// fittings, which are joined into the one kit material); traffic (lv 1) skips the small fittings.
// Its materials and pictures stay in src/bubbleCockpit.js: the game paints them. (index.mjs: how these become models.)
import * as THREE from 'three';
import { A, ANN, ANN_LIT, BB, C, CELLS, CON, DIAL, GAUGES, GEAR, KEY, KNOBS, PX0, PX1, RADIO, SCREEN, SMALL, T0, TH, TOGGLES, TW, atlas, carpet, cellRect, coaming, dk, grid, interior, leather, pS, pY } from '../../../src/bubbleCockpit.js';
import { LivePanel, Shape, color, sweep, turning } from '../../../src/liveDisplays.js';
import { M } from '../../../src/materials.js';
import { mergeVertices } from '../../../src/mergeVerts.js';
import { Bag, V, bar, pipe, seatGeo, shell } from '../../../src/partDetail.js';
import { PM } from '../../../src/planeMaterials.js';
import { boxObstacle, mx } from './common.mjs';

const black = () => M.black(), matte = () => PM.exhaust(); // (kit fittings: one draw call once merged)

const panelUV = (x, y) => [(x - PX0) / (PX1 - PX0), 1 - (pY(y) / TH)];

const cellUV = (i, w = 1) => { const [x0, y0, x1, y1] = cellRect(i, w); return { u0: x0 / TW, u1: x1 / TW, v0: 1 - y1 / TH, v1: 1 - y0 / TH }; };

// geometry coloured by one atlas cell (all its uvs at the cell's centre), or mapped onto it (its own 0..1 uvs)
const solid = (geo, cell) => { const { u0, u1, v0, v1 } = cellUV(cell), u = (u0 + u1) / 2, v = (v0 + v1) / 2, a = geo.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, u, v); return geo; };

const onCell = (geo, cell, w = 1) => { const { u0, u1, v0, v1 } = cellUV(cell, w), a = geo.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, u0 + a.getX(i) * (u1 - u0), v0 + a.getY(i) * (v1 - v0)); return geo; };

// a rounded box whose faces bulge a little (an upholstered cushion), centred on the origin; few segments
function cushion(w, h, d, r, bulge, seg = [6, 3, 6]) {
  const g = new THREE.BoxGeometry(w, h, d, ...seg), p = g.attributes.position, hw = w / 2, hh = h / 2, hd = d / 2, q = V(), c = V();
  for (let i = 0; i < p.count; i++) {
    q.fromBufferAttribute(p, i); c.set(THREE.MathUtils.clamp(q.x, -hw + r, hw - r), THREE.MathUtils.clamp(q.y, -hh + r, hh - r), THREE.MathUtils.clamp(q.z, -hd + r, hd - r));
    const n = q.clone().sub(c), L = n.length() || 1; n.divideScalar(L); q.copy(c).addScaledVector(n, r);
    const ux = q.x / hw, uy = q.y / hh, uz = q.z / hd; q.addScaledVector(n, bulge * Math.max(0, 1 - ux * ux) * Math.max(0, 1 - uy * uy) * Math.max(0, 1 - uz * uz) * 4);
    p.setXYZ(i, q.x, q.y, q.z);
  }
  g.deleteAttribute('normal'); g.deleteAttribute('uv'); const m = mergeVertices(g, 1e-5); m.computeVertexNormals(); return m;
}

// a flat strap (webbing) along points, lying on a surface whose outward normal is n (one for the whole run)
function strap(pts, n, w = 0.036, t = 0.003) {
  const pos = [], idx = [];
  for (let i = 0; i < pts.length; i++) {
    const d = pts[Math.min(pts.length - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize(), s = d.clone().cross(n).normalize().multiplyScalar(w / 2);
    for (const [a, b] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { const p = pts[i].clone().addScaledVector(s, a).addScaledVector(n, b * t); pos.push(p.x, p.y, p.z); }
  }
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + ((k + 1) % 4), c = b + 4, d = a + 4; idx.push(a, c, b, a, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

// g: the cockpit group (the glass, its skirt and bows are partDetail's), b / nb: its bags (nb: small near-only
// fittings), lv: detail level (2 own aircraft and hangar, 1 traffic)
export function bubbleInterior(g, b, nb, lv = 2) {
  const hi = lv >= 2, AT = atlas(), LT = leather();
  // ---- glareshield: a low black hood following the canopy's base from the windscreen back to the panel (half-width
  // 1.8 cm inside the glass, 13.4 cm high at the middle, its sides going on down to below the sill), shelled, with a
  // padded roll along its edge over the panel
  const GZ0 = -0.975, GZ1 = -0.51, gw = (z) => A * dk(z) - 0.018, gh = (z) => 0.134 * dk(z);
  { const rows = [];
    for (let j = 0; j <= 10; j++) {
      const z = GZ0 + (GZ1 - GZ0) * (j / 10) ** 0.7, w = gw(z), h = gh(z), r = [V(w, -0.06, z)];
      for (let i = 0; i <= 16; i++) { const al = Math.PI * (i / 16); r.push(V(Math.cos(al) * w, Math.sin(al) * h, z)); }
      r.push(V(-w, -0.06, z)); rows.push(r);
    }
    b.add(shell(grid(rows, (p) => V(p.x * 0.2, 1, 0)), 0.006), coaming());
    const lip = [V(gw(GZ1) - 0.002, -0.06, GZ1 + 0.004)];
    for (let i = 0; i <= 20; i++) { const al = Math.PI * (i / 20); lip.push(V(Math.cos(al) * (gw(GZ1) - 0.002), Math.sin(al) * gh(GZ1) + 0.002, GZ1 + 0.004)); }
    lip.push(V(-(gw(GZ1) - 0.002), -0.06, GZ1 + 0.004));
    b.add(pipe(lip, 0.011, 6, hi ? 40 : 24), LT); // (leather padded roll)
  }
  // ---- the instrument panel, tilted back 0.2 rad, its arched top tucked under the glareshield's edge
  const pf = mx([0, -0.065, -0.5], [-0.2, 0, 0]), P = (m) => pf.clone().multiply(m);
  { const zt = -0.534, w = gw(zt), h = gh(zt), topY = (x) => (h * Math.sqrt(Math.max(0, 1 - (x / w) ** 2)) - 0.009 + 0.065) / Math.cos(0.2);
    const sh = new THREE.Shape(); sh.moveTo(-0.285, -0.15); sh.lineTo(0.285, -0.15); sh.lineTo(0.33, -0.02); sh.lineTo(0.355, 0.05);
    for (let i = 0; i <= 24; i++) { const x = 0.355 - 0.71 * (i / 24); sh.lineTo(x, Math.max(0.05, topY(x))); }
    sh.lineTo(-0.33, -0.02); sh.closePath();
    const face = new THREE.ShapeGeometry(sh, 4), uv = face.attributes.uv, pp = face.attributes.position;
    for (let i = 0; i < pp.count; i++) uv.setXY(i, ...panelUV(pp.getX(i), pp.getY(i)));
    face.translate(0, 0, 0.004); face.applyMatrix4(pf); b.add(face, AT);
    const back = new THREE.ExtrudeGeometry(sh, { depth: 0.014, bevelEnabled: false, curveSegments: 4 }); back.translate(0, 0, -0.0105); back.applyMatrix4(pf); b.add(back, interior());
  }
  // bezels standing off the panel round every instrument, the screen's and radio's frames
  if (hi) {
    for (const q of GAUGES) {
      const ring = new THREE.RingGeometry(q.r - 0.0005, q.r + 0.0045, 24, 1); ring.translate(q.x, q.y, 0.0085); nb.add(ring.applyMatrix4(pf), black());
      const wall = new THREE.CylinderGeometry(q.r + 0.0045, q.r + 0.0045, 0.0045, 24, 1, true); wall.rotateX(Math.PI / 2); wall.translate(q.x, q.y, 0.0063); nb.add(wall.applyMatrix4(pf), black());
    }
    for (const [R, dx, dy] of [[SCREEN, 0.008, 0.008], [RADIO, 0.002, 0.002]]) {
      const x0 = R.x0 - dx, x1 = R.x1 + dx, y0 = R.y0 - dy - (R === SCREEN ? 0.016 : 0), y1 = R.y1 + dy, t = 0.006;
      for (const [cx, cy, w, h] of [[(x0 + x1) / 2, y1, x1 - x0 + t, t], [(x0 + x1) / 2, y0, x1 - x0 + t, t], [x0, (y0 + y1) / 2, t, y1 - y0], [x1, (y0 + y1) / 2, t, y1 - y0]]) { const fr = new THREE.BoxGeometry(w, h, 0.008); fr.translate(cx, cy, 0.008); nb.add(fr.applyMatrix4(pf), black()); }
    }
    // toggles: a nut and a bat lever thrown up (ON); the push-pull knobs on their shafts; the radio's twin knobs; the key
    for (const s of TOGGLES) {
      const nut = new THREE.CylinderGeometry(0.0045, 0.0045, 0.006, 6); nut.rotateX(Math.PI / 2); nut.translate(s.x, s.y, 0.007); nb.add(nut.applyMatrix4(pf), M.chrome());
      nb.add(bar(V(s.x, s.y, 0.008), V(s.x, s.y + 0.007, 0.024), 0.0032, 0.0032, true, 5).applyMatrix4(pf), M.chrome());
    }
    for (const k of KNOBS) {
      nb.add(bar(V(k.x, k.y, 0.004), V(k.x, k.y, 0.022), 0.006, 0.006, true, 6).applyMatrix4(pf), M.steel());
      const kn = new THREE.CylinderGeometry(0.011, 0.0105, 0.014, 12); kn.rotateX(Math.PI / 2); kn.translate(k.x, k.y, 0.029); nb.add(solid(kn, CELLS[k.c]).applyMatrix4(pf), AT);
    }
    for (const [r, l] of [[0.0085, 0.01], [0.0055, 0.018]]) { const kn = new THREE.CylinderGeometry(r, r, l, 12); kn.rotateX(Math.PI / 2); kn.translate(RADIO.x1 - 0.016, (RADIO.y0 + RADIO.y1) / 2, 0.004 + l / 2); nb.add(kn.applyMatrix4(pf), black()); }
    { const ks = new THREE.CylinderGeometry(0.0085, 0.0085, 0.008, 12); ks.rotateX(Math.PI / 2); ks.translate(KEY.x, KEY.y, 0.008); nb.add(ks.applyMatrix4(pf), M.chrome());
      const bow = new THREE.BoxGeometry(0.013, 0.02, 0.003); bow.translate(KEY.x, KEY.y + 0.004, 0.02); nb.add(bow.applyMatrix4(pf), M.steel()); }
    // the compass on top of the glareshield: its housing, a mounting foot, the card seen through its window
    { const z = -0.645, y = gh(z) + 0.027, hs = new THREE.CylinderGeometry(0.022, 0.024, 0.04, 14); hs.rotateX(Math.PI / 2); hs.translate(0, y, z); nb.add(hs, black());
      const ft = new THREE.BoxGeometry(0.03, 0.012, 0.03); ft.translate(0, gh(z) + 0.004, z); nb.add(ft, black());
      const win = new THREE.PlaneGeometry(0.03, 0.02); onCell(win, CELLS.compass); win.translate(0, y, z + 0.0205); nb.add(win, AT); }
  }
  // ---- the live instruments (liveDisplays.js): needles, the attitude ball, the heading card, the turn coordinator's
  // aeroplane and ball, the annunciators and the gear lights, over their painted faces (own aircraft and the hangar)
  if (hi) {
    const mid = (c) => [(c.u0 + c.u1) / 2, (c.v0 + c.v1) / 2], lp = new LivePanel(AT, { white: mid(cellUV(CELLS.white)), lamp: mid(cellUV(CELLS.lamp)) });
    const F = (x, y) => P(mx([x, y, 0.004])), Q = Object.fromEntries(GAUGES.map((q) => [q.k, q])); // (a face's frame: on the panel's face)
    const dial = (k, src, o = {}, per = 1) => { const q = Q[k], D = DIAL[k]; return lp.needle(F(q.x, q.y), { src, at: sweep(D.v0 * per, D.v1 * per, D.a0, D.a1), len: q.r * 0.82, w: q.r * 0.075, hub: 2.6, hubCol: '#202124', ...o }); };
    dial('asi', 'kt'); dial('vsi', 'vs', { damp: 4 }, 100); dial('tach', 'rpm', { damp: 8 }, 100); dial('map', 'map', { damp: 8 });
    for (const k of ['gMin', 'gMax']) dial('g', k, { color: '#f29a1f', w: Q.g.r * 0.05, len: Q.g.r * 0.78, hub: 0, z: 0.0007, damp: 20 }); // (the g meter's drag needles stay at the extremes)
    dial('g', 'g', { damp: 10 });
    { const q = Q.alt, f = F(q.x, q.y), R = q.r; // two hands: thousands, hundreds
      lp.needle(f, { src: 'alt', at: turning(0, 10000, T0, T0 + 2 * Math.PI), len: R * 0.5, w: R * 0.12, tail: 0.15, hub: 0, damp: 9 });
      lp.needle(f, { src: 'alt', at: turning(0, 1000, T0, T0 + 2 * Math.PI), len: R * 0.85, w: R * 0.07, z: 0.0016, hub: 2.4, hubCol: '#202124', damp: 9 }); }
    lp.attitude(F(Q.ai.x, Q.ai.y), Q.ai.r, { sky: '#2f7cc8', ground: '#7a4f2a', symbol: '#f29a1f' });
    { const q = Q.tc, f = F(q.x, q.y), R = q.r, wc = color('#f4f4f0'), uv = lp.white, z = 0.0012; // the aeroplane banks with the rate of turn (2 min: the index), the ball with the slip
      const ac = new Shape().bar(-R * 0.66, 0, R * 0.66, 0, R * 0.07, z, wc, uv).bar(0, R * 0.05, 0, R * 0.25, R * 0.04, z, wc, uv).disc(0, 0, R * 0.1, z + 0.0002, wc, uv, 12);
      lp.part(f, ac, { src: 'turn', xf: sweep(0, 3, 0, 0.26, -0.5 / 0.26, 0.5 / 0.26), w: 6 });
      lp.part(f, new Shape().disc(0, -R * 0.82, R * 0.065, 0.0006, color('#050506'), uv, 12), { src: 'slip', xf: sweep(0, 1, 0, -1.2, -0.35, 0.35), pivot: [0, R * 0.2], w: 5 }); }
    { const q = Q.dg, f = F(q.x, q.y), R = q.r, wc = color('#f4f4f0'), uv = lp.white, z = 0.0012; // the card turns under a fixed aeroplane and lubber line
      lp.part(f, new Shape().card(R * 0.975, 0.0004, (x, y) => panelUV(q.x + x, q.y + y)), { src: 'hdg', xf: turning(0, 1, 0, -1), wrap: true, w: 6 });
      const plane = [[0, -0.32], [0.05, -0.05], [0.32, 0.04], [0.32, 0.1], [0.05, 0.08], [0.04, 0.24], [0.13, 0.3], [-0.13, 0.3], [-0.04, 0.24], [-0.05, 0.08], [-0.32, 0.1], [-0.32, 0.04], [-0.05, -0.05]].map(([x, y]) => [x * R, -y * R]);
      const sym = new Shape().outline(plane, z, wc, uv)
        .poly([[0, R * 0.97], [-R * 0.07, R * 0.83], [R * 0.07, R * 0.83]], z, color('#f29a1f'), uv);
      lp.part(f, sym); }
    for (const k of Object.keys(SMALL.src)) { const q = Q[k]; lp.needle(F(q.x, q.y), { src: SMALL.src[k], at: sweep(0, 1, SMALL.a0, SMALL.a1, -0.03, 1.03), len: q.r * 0.78, w: q.r * 0.09, pivot: [0, -q.r * 0.25], hub: 2.8, hubCol: '#202124', damp: 6 }); }
    ANN.forEach(([, x, , src], i) => { const [lx, ly] = ANN_LIT(i); lp.lamp(F(x, 0.128), { src, w: 80 / pS, h: 24 / pS, uv: [lx / TW, 1 - (ly + 24) / TH, (lx + 80) / TW, 1 - ly / TH] }); });
    for (const [dx, dy] of GEAR.at) lp.lamp(F(GEAR.x + dx, GEAR.y + dy), { src: 'gearDown', r: GEAR.r, color: '#3cdc5a' });
    lp.screen(F((SCREEN.x0 + SCREEN.x1) / 2, (SCREEN.y0 + SCREEN.y1) / 2), SCREEN.x1 - SCREEN.x0, SCREEN.y1 - SCREEN.y0, { px: [256, 208], hz: 6, z: 0.0006, dark: true, draw: 'planeMap', key: 'planeMapKey' }); // (the moving map: live)
    lp.to(g);
  }
  // ---- side consoles along the walls at hip height (their outer faces are pressed onto the tub's walls once the
  // canopy is seated: userData.tubFit), the throttle quadrant on the left (the crew's throttle box sits on it)
  const hug = new Bag();
  for (const s of [-1, 1]) {
    const sh = new THREE.Shape(); sh.moveTo(CON.x0, CON.top - 0.006); sh.lineTo(CON.x0 + 0.006, CON.top); sh.lineTo(0.47, CON.top); sh.lineTo(0.47, -0.53); sh.lineTo(CON.x0, -0.45); sh.closePath();
    const con = new THREE.ExtrudeGeometry(sh, { depth: CON.z1 - CON.z0, bevelEnabled: false, curveSegments: 1 }); con.translate(0, 0, CON.z0); if (s < 0) { con.scale(-1, 1, 1); flipWinding(con); }
    hug.add(con, interior());
    b.add(pipe([V(s * (CON.x0 + 0.004), CON.top - 0.003, CON.z0 + 0.01), V(s * (CON.x0 + 0.004), CON.top - 0.003, CON.z1)], 0.0085, 6, 2), LT); // leather welt along its edge
    if (s > 0) { const arm = cushion(0.11, 0.03, 0.4, 0.012, 0.004); arm.translate(0.345, CON.top + 0.016, 0.26); hug.add(arm, LT); } // padded armrest
  }
  { const n0 = g.children.length; hug.to(g); g.userData.hug = g.children.slice(n0); }
  // the firewall closing the footwell under the panel (pressed onto the walls like the consoles), two heater outlets
  { const rows = []; for (let i = 0; i <= 5; i++) { const y = -0.73 + 0.64 * (i / 5), r = []; for (const x of [-0.47, -0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3, 0.47]) r.push(V(x, y, -0.565)); rows.push(r); }
    const fw = new Bag(); fw.add(grid(rows, () => V(0, 0, 1)), carpet()); /* (an insulation blanket) */ const n0 = g.children.length; fw.to(g); for (const m of g.children.slice(n0)) { m.userData.hugMin = 0; g.userData.hug.push(m); }
    if (hi) for (const sx of [-1, 1]) { const v = new THREE.CylinderGeometry(0.022, 0.022, 0.03, 14, 1, true); v.rotateX(Math.PI / 2); v.translate(sx * 0.17, -0.3, -0.55); nb.add(v, black()); const c = new THREE.CircleGeometry(0.02, 14); c.translate(sx * 0.17, -0.3, -0.555); nb.add(c, matte()); }
    if (hi) { // hoses and a cable loom coming through it (to the panel's back and the heater outlets)
      for (const sx of [-1, 1]) nb.add(pipe([V(sx * 0.17, -0.3, -0.55), V(sx * 0.2, -0.42, -0.555), V(sx * 0.12, -0.6, -0.556), V(sx * 0.06, -0.66, -0.552)], 0.011, 6, 16), M.rubber());
      nb.add(pipe([V(-0.05, -0.2, -0.556), V(-0.02, -0.35, -0.558), V(0.03, -0.5, -0.558), V(0.0, -0.66, -0.556)], 0.008, 5, 16), M.black());
      for (const y of [-0.3, -0.45]) { const cl = new THREE.BoxGeometry(0.03, 0.008, 0.008); cl.translate(-0.02 + (y + 0.3) * -0.33, y, -0.554); nb.add(cl, M.aluminum()); } } }
  // the quadrant's slotted plate on the crew's throttle box (crew.js: 0.1 x 0.06 x 0.34 rig units round thrBase, the
  // figure at 0.8 scale), the fuel selector forward of it, the trim wheel and its indicator aft
  const THR = [-0.325, -0.38, 0.1];
  { const pl = new THREE.PlaneGeometry(0.27, 0.075); onCell(pl, CELLS.quad, 3); pl.rotateX(-Math.PI / 2); pl.rotateY(Math.PI / 2); pl.translate(THR[0], -0.3708, THR[2] - 0.016);
    const plm = new THREE.Mesh(pl, AT); plm.userData.floatOk = 'on the crew\'s throttle quadrant (crew.js, part of the pilot\'s mesh)'; g.add(plm); }
  { const z = -0.2, x = -0.34, pc = new THREE.CircleGeometry(0.03, 20); onCell(pc, CELLS.fuel); pc.rotateX(-Math.PI / 2); pc.translate(x, CON.top + 0.0008, z); b.add(pc, AT);
    if (hi) { const hub = new THREE.CylinderGeometry(0.009, 0.01, 0.012, 10); hub.translate(x, CON.top + 0.006, z); nb.add(hub, black());
      const hd = new THREE.BoxGeometry(0.012, 0.012, 0.05); hd.translate(0, 0, -0.012); hd.rotateY(0.5); hd.translate(x, CON.top + 0.016, z); nb.add(solid(hd, CELLS.red), AT); } }
  { const z = 0.31, x = -0.345, wh = new THREE.CylinderGeometry(0.032, 0.032, 0.014, hi ? 24 : 12); wh.rotateZ(Math.PI / 2); wh.translate(x, CON.top - 0.012, z); b.add(wh, black());
    const tp = new THREE.PlaneGeometry(0.035, 0.05); onCell(tp, CELLS.trim); tp.rotateX(-Math.PI / 2); tp.translate(x, CON.top + 0.0008, z + 0.06); b.add(tp, AT);
    if (hi) for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, rib = new THREE.BoxGeometry(0.016, 0.004, 0.004); rib.translate(0, Math.cos(a) * 0.032, Math.sin(a) * 0.032); rib.translate(x, CON.top - 0.012, z); nb.add(rib, black()); } }
  // ---- the seat: the composite shell on floor rails, leather cushions (their tops where the shell's surfaces are, so
  // the crew still sits where crew.js fits them), a pleated back, the headrest, the harness: shoulder straps out of
  // slots in the back and over to the anchors behind it, lap belt anchors on brackets beside the cushion
  const SA = [0, -0.54, 0.42], SD = [0.36, 0.72, 0.34, 0.32], tilt = SD[3];
  { const sb = new Bag(), st = seatGeo(...SD); st.translate(...SA); sb.add(st, interior());
    const sf = (yb, dz) => V(0, SA[1] + yb * Math.cos(tilt), SA[2] + yb * Math.sin(tilt) + dz); // a point on the back's centre line: yb up the rake, dz aft
    const pan = cushion(0.29, 0.034, 0.34, 0.014, 0.006); pan.translate(0, SA[1] + 0.02 + 0.126 * SD[0] - 0.015, SA[2] - 0.155); sb.add(pan, LT);
    const bk = cushion(0.27, 0.56, 0.032, 0.014, 0.005, [5, 8, 2]); bk.rotateX(tilt); const c0 = sf(0.335, 0.0215 + 0.016 / Math.cos(tilt)); bk.translate(c0.x, c0.y, c0.z); sb.add(bk, LT);
    const hr = new THREE.CapsuleGeometry(0.06, 0.12, 4, 10); hr.rotateZ(Math.PI / 2); hr.scale(1, 1, 0.6); hr.translate(0, 0.2, 0.64); sb.add(hr, LT);
    if (hi) {
      const n = V(0, -Math.sin(tilt), -Math.cos(tilt)) /* the back's front normal */, nb2 = n.clone().negate();
      for (const sx of [-1, 1]) {
        const x = sx * 0.062, f = (yb, dz) => sf(yb, dz).setX(x);
        sb.add(strap([f(0.5, 0.019), f(0.6, 0.0185), f(0.655, 0.0185)], n), M.rubber()); // down the cushion's face from the slot
        sb.add(strap([f(0.655, 0.052), f(0.6, 0.052), f(0.45, 0.052), f(0.3, 0.052)], nb2), M.rubber()); // out of the back and down it to the anchor (lying on the shell: its back is 5 cm behind the face here)
        const slot = new THREE.BoxGeometry(0.046, 0.012, 0.004); slot.rotateX(tilt); const sp = f(0.655, 0.0185); slot.translate(sp.x, sp.y, sp.z); sb.add(slot, black());
        const anc = new THREE.BoxGeometry(0.03, 0.03, 0.008); anc.rotateX(tilt); const ap = f(0.3, 0.055); anc.translate(ap.x, ap.y, ap.z); sb.add(anc, M.steel());
        const br = new THREE.BoxGeometry(0.006, 0.05, 0.03); br.translate(sx * 0.152, SA[1] + 0.06, SA[2] - 0.06); sb.add(br, M.steel()); // lap belt anchor bracket
        sb.add(strap([V(sx * 0.149, SA[1] + 0.07, SA[2] - 0.05), V(sx * 0.149, SA[1] + 0.07, SA[2] - 0.15), V(sx * 0.14, SA[1] + 0.068, SA[2] - 0.24)], V(sx, 0, 0), 0.034), M.rubber());
        const adj = new THREE.BoxGeometry(0.006, 0.04, 0.03); adj.translate(sx * 0.152, SA[1] + 0.07, SA[2] - 0.2); sb.add(adj, M.chrome());
      }
    }
    const n0 = g.children.length; sb.to(g); for (const m of g.children.slice(n0)) m.userData.seatRail = 0;
  }
  // ---- the pilot (crew.js) on that seat; the controls where this cockpit has them (part coordinates): the stick on the
  // tub floor between the knees, the throttle on the left console beside the hip, the rudder pedals (with toe brakes)
  // on the floor; the pilot wears the seat's harness
  const Pp = [0, -0.392, 0.367], S = 0.8, at = (x, y, z) => [x - Pp[0], y - Pp[1], z - Pp[2]];
  const seat = { p: Pp, s: S, harness: true, fit: { at: SA, dims: SD, floor: -0.66, feet: 'pedals' },
    controls: { stickBase: at(0, -0.655, -0.12), stickLen: 0.42, thrBase: at(...THR), pedY: at(0, -0.66, 0)[1], pedZ: at(0, 0, -0.28)[2], toeBrakes: 1 },
    adjust: { pedZ: [-0.04, 0.08], seatZ: [-0.12, 0.04], seatY: [-0.04, 0.02] } }; // (the rudder pedals adjust 4 cm forward to 8 cm aft, the seat runs on rails 12 cm forward to 4 cm back and 4 cm down to 2 cm up: set once for whoever flies it)
  g.userData.seats = [seat];
  g.userData.fit = [{ kind: 'seat', p: [0, -0.573, 0.25], w: 0.2, d: 0.28 }, // (the seat's rails: the riser runs under its whole travel; the panel is held by the walls)
    // the consoles: pressed onto the tub's walls where the canopy gets one (tubFit); on a body that gives it no tub (a
    // car's) they stand on boxes down to the floor instead
    { kind: 'console', p: [-0.375, -0.525, 0.08], w: 0.17, d: 0.7, noTub: true }, { kind: 'console', p: [0.375, -0.525, 0.08], w: 0.17, d: 0.7, noTub: true }];
  // what the pilot must keep clear of: inside the dome (and its skirt's walls down into the tub), the panel with what
  // stands off it, the glareshield, both consoles (the armrest on the right), and the floor mat
  const insideDome = []; for (let i = 0; i <= 40; i++) { const z = -BB + 2 * BB * (i / 40), k = dk(z); insideDome.push([+z.toFixed(4), +(A * k).toFixed(4), +(C * k).toFixed(4), 0]); }
  seat.obstacles = [{ name: 'canopy', inside: insideDome }, boxObstacle('panel', P(mx([0, 0.015, 0.014])), [0.72, 0.34, 0.052]),
    { name: 'glare shield', box: [0, 0.03, -0.75], size: [0.78, 0.2, 0.5] },
    { name: 'left console', box: [-0.375, -0.455, 0.08], size: [0.19, 0.14, 0.76] }, { name: 'right console', box: [0.375, -0.44, 0.08], size: [0.19, 0.17, 0.76] },
    { name: 'floor', plane: [0, 1, 0], at: [0, -0.668, 0], parts: ['feet', 'legs'] }];
  g.userData.tubFit = { hi }; // (fitTub, below: kern/build/joins.h)
}

// mirrored geometry keeps its faces outward
function flipWinding(geo) {
  if (geo.index) { const a = geo.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; } }
  else for (const k of Object.keys(geo.attributes)) { const at = geo.attributes[k], n = at.itemSize, arr = at.array; for (let i = 0; i < at.count; i += 3) for (let c = 0; c < n; c++) { const t = arr[(i + 1) * n + c]; arr[(i + 1) * n + c] = arr[(i + 2) * n + c]; arr[(i + 2) * n + c] = t; } }
  geo.computeVertexNormals(); return geo;
}
