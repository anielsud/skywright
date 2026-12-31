// The airport's buildings and what stands on its apron (terminal, tower, radar, hangars, fire station, fuel farm, car park, light masts, ground
// equipment), the same at every place: one shape for near, one for far, at the runway's height (World.buildAirport puts them there and adds what follows
// the ground: airportGround.js, airportKit.js). And the launch complex's masts, tanks and buildings, each a shape of its own that stands on
// the ground where it is (src/launchpad.js). Kept in assets/models/places.bin.gz (bake.mjs).
//
// Everything is on the towns' building atlas (glass, concrete, metal, windows lit at night), so it costs no draw calls. Signs (gate numbers, departures /
// arrivals) are handed to airportKit.js, which draws every airport sign in one mesh.
//
// Airport coordinates (see airportKit.js): the apron is x 100..330, the terminal stands on its east edge, its airside
// face towards -x. Builder frames: setFrame(x, y, z, yaw) maps local +z to world (sin yaw, cos yaw).
import { Builder, C } from '../../src/buildings.js';
import { farToo, TERMINAL, TOWER, RADAR, HANGARS, FIRE, STANDS, APRON_MASTS } from '../../src/airportPlan.js';
import { N } from './parks/plan.mjs';

// a Builder's arrays as they are kept
export const shapeOf = (B) => ({ pos: B.pos.slice(0, B.n * 3), nor: B.nor.slice(0, B.n * 3), uv: B.uv.slice(0, B.n * 2), col: B.col.slice(0, B.n * 3), atl: B.atl.slice(0, B.n * 4), idx: B.idx.slice(0, B.ni) });

// the terminal, proportioned from a photo of a real regional terminal's airside face (Tuticorin's new terminal,
// Wikimedia Commons; signage after Kristiansand Kjevik): a recessed glazed ground floor behind white columns, a white
// floor band, a continuous tinted curtain wall with mullions and transoms, a thin white roof slab cantilevered past the
// glass with the name on its fascia, and solid white gate cores standing out every 38 m, each with a parked jet bridge.
const F = -Math.PI / 2; // frame yaw for buildings facing the apron (local +z = world -x)

// A: the airport's Builder, y: runway height. Returns { signs: [...] for buildAirfieldKit, radar: Mesh (needs the
// building material: World sets it), beacon: Vector3 (the tower's rotating beacon), boards: { nameBoard: { x, y, z } } }.
function buildTerminalArea(A, y) {
  const T = TERMINAL, hw = T.len / 2, hd = T.depth / 2, signs = [];
  const yB = T.gf, yC = T.gf + T.band, yS = yC + T.cw, yR = yS + T.slab; // band, curtain wall, slab bottom / roof
  const ALU = 0x30363a, WHITE = 0xf2f1ec, GLASS = 0x3f7c84, GF_GLASS = 0x3a565c, rec = 3; // mullions, cladding, tinted glass, ground floor recess

  // ---- terminal ----
  A.setFrame(T.x, y, T.z, F); A.seed = 40;
  // curtain wall with mullions and transoms, on one face: z (local) = zf, facing sgn (+1 airside, -1 landside)
  const curtain = (zf, sgn, y0, y1, x0 = -hw, x1 = hw, step = 1.5, rows = [y0 + 2.5, y0 + 5.0], tint = GLASS) => {
    const [ax, bx] = sgn > 0 ? [x0, x1] : [x1, x0];
    A.wall(ax, zf, bx, zf, y0, y1, C.GLASS, tint, step, (y1 - y0) / 3);
    const n = Math.round((x1 - x0) / step);
    for (let k = 0; k <= n; k++) A.box(x0 + ((x1 - x0) * k) / n, y0, zf + sgn * 0.07, 0.09, y1 - y0, 0.14, C.PLAIN, ALU);
    for (const ty of [y0, ...rows, y1 - 0.1]) A.box((x0 + x1) / 2, ty, zf + sgn * 0.08, x1 - x0, 0.1, 0.16, C.PLAIN, ALU);
  };
  // airside: recessed glazed ground floor, the soffit over it, white columns on the facade line
  curtain(hd - rec, 1, 0, yB, -hw, hw, 1.8, [2.6], GF_GLASS);
  A.quad([-hw, yB, hd], [hw, yB, hd], [hw, yB, hd - rec], [-hw, yB, hd - rec], [0, 0, 40, 0, 40, 1, 0, 1], C.PLAIN, 0xe4e2dc); // soffit (faces down)
  for (let x = -hw + 5.5; x <= hw - 5.5; x += 11) if (!T.cores.some((c) => Math.abs(x - c) < 7)) A.cyl(x, hd - 0.6, -0.3, yB, 0.34, 0.34, 10, C.PLAIN, WHITE);
  A.box(0, yB, hd - 0.35, T.len, T.band, 0.7, C.PLAIN, WHITE, { bottom: true }); // floor band
  curtain(hd, 1, yC, yS);
  // landside: glazed both floors, the band between
  curtain(-hd, -1, 0, yB, -hw, hw, 1.8, [2.6], GF_GLASS); A.box(0, yB, -hd + 0.35, T.len, T.band, 0.7, C.PLAIN, WHITE, { bottom: true }); curtain(-hd, -1, yC, yS);
  // end walls: white cladding panels with joints, a glazed strip at the airside corner
  for (const s of [-1, 1]) {
    const x = s * hw, [za, zb] = s > 0 ? [hd, -hd] : [-hd, hd];
    A.wall(x, za, x, zb, -0.3, yS, C.PLAIN, WHITE, 3, 3);
    for (let z = -hd + 3; z < hd; z += 3) A.box(x + s * 0.03, -0.3, z, 0.06, yS + 0.3, 0.05, C.PLAIN, 0xc8c8c4);
    for (const yy of [yB, yC]) A.box(x + s * 0.03, yy, 0, 0.06, 0.05, T.depth, C.PLAIN, 0xc8c8c4);
    A.cyl(x + s * 0.25, hd - 1.2, -0.3, yS, 0.1, 0.1, 6, C.PLAIN, 0xb8bcc0); A.cyl(x + s * 0.25, -hd + 1.2, -0.3, yS, 0.1, 0.1, 6, C.PLAIN, 0xb8bcc0); // downpipes
  }
  // roof slab: cantilevered past the glass (most at the ends), white fascia, gravel roof behind a parapet
  const sw = T.len + 2 * T.cant, sd = T.depth + 2 * T.over;
  A.box(0, yS, 0, sw, T.slab, sd, C.PLAIN, WHITE, { top: false, bottom: true });
  A.flat(sw, sd, yR, 0.6, C.GRAVEL, 0xffffff, C.PLAIN, WHITE);
  A.box(0, yS - 0.02, hd + T.over / 2, sw - 0.4, 0.04, T.over - 0.4, C.PLAIN, 0xd8d6d0, { top: false, bottom: true }); // soffit panel line
  // rooftop: air handling units with louvres, ducts, skylight strips, a maintenance railing along the airside
  for (const [x, z] of [[-34, -6], [-10, -8], [22, -6], [44, -9]]) {
    A.box(x, yR, z, 7, 2.2, 3.2, C.METAL, 0xb8bcc0, { topCell: C.SEAM, topCol: 0x9aa0a6 });
    for (let k = 0; k < 3; k++) A.cyl(x - 2.2 + k * 2.2, z, yR + 2.2, yR + 2.6, 0.6, 0.6, 10, C.PLAIN, 0x8a8e92, { cap: true }); // fans
    A.box(x, yR + 0.6, z + 1.6 + 2.5, 0.8, 0.8, 5, C.METAL, 0xa8acb0); // duct
  }
  for (const x of [-48, -24, 0, 24, 48]) A.box(x, yR, 6, 14, 0.7, 2.4, C.GLASS, 0xa8d0d8, { topCell: C.GLASS, topCol: 0xa8d0d8 }); // skylights
  for (let x = -sw / 2 + 1; x <= sw / 2 - 1; x += 3) A.box(x, yR + 0.6, sd / 2 - 1, 0.05, 1.1, 0.05, C.PLAIN, 0xd8b020); // railing posts
  A.box(0, yR + 1.65, sd / 2 - 1, sw - 2, 0.06, 0.06, C.PLAIN, 0xd8b020);

  // gate cores: solid white towers standing out from the curtain wall, a rounded airside end, a door, a slot window,
  // the gate number; each with a jet bridge parked against it (rotunda, tunnel with glazing, cab, drive leg)
  const yc = yS - 3.2;
  T.cores.forEach((cx, i) => {
    A.box(cx - 1.2, -0.3, hd + 2.6, 8, yc + 0.3, 5.2, C.PLAIN, WHITE);
    A.cyl(cx + 2.8, hd + 2.6, -0.3, yc, 2.6, 2.6, 12, C.PLAIN, WHITE, { cap: true });
    A.box(cx - 3.2, -0.3, hd + 5.25, 1.6, 2.6, 0.08, C.PLAIN, 0x4a5056); // door
    A.box(cx - 1.2, 3.2, hd + 5.24, 0.7, yc - 5, 0.06, C.GLASS, GLASS); // slot window
    signs.push({ x: T.x - (hd + 5.32), z: T.z + cx - 1.2, yaw: -Math.PI / 2, base: yc - 2.4, h: 1.1, frame: false, front: [['info', 'Gate'], ['loc', String(i + 1)]] });
    // jet bridge: rotunda on a column, a tunnel out towards the apron, a cab at its end, a drive leg on two wheels
    const by = 4.2, z0 = hd + 5.2, z1 = z0 + 13;
    A.cyl(cx + 6, z0 + 1.6, -0.3, by + 3.2, 1.9, 1.9, 12, C.PLAIN, 0xd8d8d4, { cap: true });
    A.box(cx + 6, by, (z0 + 1.6 + z1) / 2, 2.8, 3.0, z1 - z0 - 1.6, C.PLAIN, 0xd8d8d4, { bottom: true });
    for (const sx of [-1, 1]) A.box(cx + 6 + sx * 1.42, by + 1.1, (z0 + 1.6 + z1) / 2, 0.04, 1.0, z1 - z0 - 3, C.GLASS, GLASS);
    A.box(cx + 6, by - 0.2, z1 + 1.6, 3.6, 3.4, 3.2, C.PLAIN, 0xc8c8c4, { bottom: true });
    A.box(cx + 6, by + 0.4, z1 + 3.3, 3.0, 2.6, 0.3, C.PLAIN, 0x2a2c30); // rubber canopy
    A.box(cx + 6, -0.3, z1 - 1.5, 0.5, by + 0.3, 0.5, C.PLAIN, 0x8a8e92); A.box(cx + 6, 0.2, z1 - 1.5, 3.2, 0.5, 1.0, C.PLAIN, 0x5a5e62); // drive leg
    for (const sx of [-1.3, 1.3]) A.cyl(cx + 6 + sx, z1 - 1.5, 0, 0.9, 0.45, 0.45, 8, C.PLAIN, 0x1c1c1e);
  });
  // ground floor doors to the apron between the cores, Kjevik-style gate letters over them
  [-57, -19, 19, 57].forEach((dx, i) => {
    A.box(dx, -0.3, hd - rec + 0.12, 3.2, 2.9, 0.1, C.PLAIN, 0x3a4046);
    signs.push({ x: T.x - (hd - rec + 0.2), z: T.z + dx, yaw: -Math.PI / 2, base: 3.05, h: 0.6, frame: false, front: [['loc', String.fromCharCode(65 + i)]] });
  });
  // landside: the kerb canopy over the drop-off lane, revolving doors, the kerb, departures / arrivals over the doors
  A.box(0, 4.3, -hd - 5, 84, 0.45, 9.6, C.PLAIN, WHITE, { bottom: true });
  A.box(0, 4.75, -hd - 9.75, 84, 0.5, 0.1, C.PLAIN, 0x9aa0a6);
  for (let x = -40; x <= 40.1; x += 10) A.cyl(x, -hd - 9.2, -0.3, 4.4, 0.18, 0.18, 8, C.PLAIN, 0xb8bcc0);
  A.box(0, -0.3, -hd - 4.2, 84, 0.45, 1.2, C.CONCRETE, 0xc8c4bc); // kerb
  for (const x of [-22, 22]) { A.cyl(x, -hd - 1.6, -0.3, 2.9, 1.6, 1.6, 12, C.GLASS, GLASS); A.cyl(x, -hd - 1.6, 2.9, 3.3, 1.75, 1.75, 12, C.PLAIN, 0x8a8e92, { cap: true }); } // revolving doors
  signs.push({ x: T.x + hd + 0.12, z: T.z - 22, yaw: Math.PI / 2, base: yB + 0.08, h: 1.0, frame: false, front: [['info', 'Departures']] });
  signs.push({ x: T.x + hd + 0.12, z: T.z + 22, yaw: Math.PI / 2, base: yB + 0.08, h: 1.0, frame: false, front: [['info', 'Arrivals']] });

  // ---- control tower: office block at its foot, tapered shaft, outward-leaning glass cab, catwalk, antenna mast ----
  const W = TOWER;
  A.setFrame(W.x - 1, y, W.z, F); A.seed = 3;
  A.walls(16, 10, -0.5, 7.4, C.APT, 0xe4e0d8, { front: C.GLASS, door: C.DOOR, fl: 3.7 }); A.flat(16, 10, 7, 0.5, C.GRAVEL, 0xffffff, C.PLAIN, 0xe4e0d8);
  A.setFrame(0, y, 0, 0); A.seed = 5;
  const s0 = W.shaft, s1 = s0 + W.service, c1 = s1 + 0.25, c2 = c1 + W.cab, TW = 0xf0eee8;
  // the shaft, a full-height glazed stair slot facing the apron
  A.cyl(W.x, W.z, -0.5, s0, 2.9, 2.8, 16, C.CONCRETE, TW);
  A.box(W.x - 2.78, 2.5, W.z, 0.14, s0 - 3, 1.4, C.GLASS, 0x5a7a86);
  // two service floors, wider than the shaft, a window band round each, a cornice
  A.cyl(W.x, W.z, s0 - 0.8, s0, 2.4, 5.0, 8, C.CONCRETE, TW); // (the corbel out to them)
  A.cyl(W.x, W.z, s0, s1, 5.0, 5.0, 8, C.APT, TW); // (octagonal, nearly as wide as the cab)
  A.cyl(W.x, W.z, s1, s1 + 0.25, 5.3, 5.3, 8, C.CONCRETE, 0xd8d6d0, { cap: true });
  // catwalk round the cab, its railing
  A.cyl(W.x, W.z, c1 - 0.05, c1 + 0.08, 5.9, 5.9, 16, C.CONCRETE, 0xb8b4ac, { cap: true });
  A.cyl(W.x, W.z, c1 + 0.08, c1 + 1.1, 5.9, 5.9, 24, C.RAIL_IRON, 0xd8d8d8);
  // the cab: dark tinted glass leaning out, twelve mullions following the lean
  const N = 12, r0 = 4.2, r1 = 5.3;
  A.cyl(W.x, W.z, c1, c2, r0, r1, N, C.PLAIN, 0x1c252c); // (dark tinted: cabs are kept dark, day and night, so the controllers can see out)
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2, sx = Math.sin(a), cz = Math.cos(a), tx = Math.cos(a) * 0.07, tz = -Math.sin(a) * 0.07, P = (r, yy, d) => [W.x + sx * (r + 0.03) + tx * d, yy, W.z + cz * (r + 0.03) + tz * d];
    A.quad(P(r0, c1, -1), P(r0, c1, 1), P(r1, c2, 1), P(r1, c2, -1), [0, 0, 1, 0, 1, 1, 0, 1], C.PLAIN, 0xe8e8e4);
  }
  A.cyl(W.x, W.z, c1, c1 + 0.9, r0 + 0.02, r0 + 0.26, N, C.PLAIN, 0x30353a); // sill band
  // roof: a dark overhanging lid, plant on top
  A.cyl(W.x, W.z, c2, c2 + 1.1, 6.0, 6.0, N, C.PLAIN, 0xf0eee8, { cap: true, capCell: C.GRAVEL, capCol: 0x8a8c90 }); // thick white lid
  A.cyl(W.x, W.z, c2 - 0.02, c2, r1, 6.0, N, C.PLAIN, 0xd8d8d4); // its underside
  A.cyl(W.x, W.z, c2 + 1.1, c2 + 2.0, 2.0, 2.0, 8, C.METAL, 0xb0b4b8, { cap: true });
  // lattice antenna mast with cross-arms, whips
  const m0 = c2 + 2.0, mh = 8;
  A.box(W.x, m0, W.z, 0.55, mh, 0.55, C.RAIL_IRON, 0xdedede);
  for (const [hgt, len] of [[mh - 1.2, 3.2], [mh - 3.4, 2.2]]) { A.box(W.x, m0 + hgt, W.z, len, 0.12, 0.12, C.PLAIN, 0xdedede); A.box(W.x, m0 + hgt, W.z, 0.12, 0.12, len, C.PLAIN, 0xdedede); }
  for (const [dx, dz, h] of [[1.5, 0, 2.2], [-1.5, 0, 2.2], [0, 1.5, 1.6], [0, -1.5, 1.6]]) A.box(W.x + dx, m0 + mh - 1.2, W.z + dz, 0.05, h, 0.05, C.PLAIN, 0xdedede);
  const c2b = m0 + mh - 7.6; // (the beacon sits on the mast's top)
  const beacon = [W.x, y + c2b + 8.2, W.z];

  // ---- surveillance radar: a lattice tower by the cargo shed, the antenna turning on top ----
  const R = RADAR;
  A.box(R.x, -0.3, R.z, 2.6, R.h + 0.3, 2.6, C.RAIL_IRON, 0xd8d8d8);
  A.box(R.x, R.h, R.z, 3.6, 0.35, 3.6, C.METAL, 0x9a9ea4);
  A.box(R.x + 4, -0.3, R.z, 3.4, 2.9, 2.6, C.METAL, 0xe4e0d6, { topCell: C.SEAM, topCol: 0x9a9ea4 }); // equipment hut
  const B = new Builder(); B.seed = 7;
  B.cyl(0, 0, 0, 1.1, 0.55, 0.45, 8, C.METAL, 0x8a8e92, { cap: true });
  const S = 10, w = 7.6;
  for (let k = 0; k < S; k++) { // the reflector: a curved band, leaning back
    const xa = -w / 2 + (w * k) / S, xb = -w / 2 + (w * (k + 1)) / S, za = 0.5 * (xa / (w / 2)) ** 2, zb = 0.5 * (xb / (w / 2)) ** 2, lean = 0.5;
    const P = (x, z, v) => [x, 1.2 + v * 2.4, z + v * lean];
    B.quad(P(xa, za, 0), P(xb, zb, 0), P(xb, zb, 1), P(xa, za, 1), [0, 0, 1, 0, 1, 1, 0, 1], C.PLAIN, 0xe8e8e8);
    B.quad(P(xb, zb + 0.06, 0), P(xa, za + 0.06, 0), P(xa, za + 0.06, 1), P(xb, zb + 0.06, 1), [0, 0, 1, 0, 1, 1, 0, 1], C.PLAIN, 0xd0d2d4);
  }
  B.box(0, 1.1, -1.0, 0.16, 0.16, 2.2, C.METAL, 0x8a8e92); B.box(0, 1.0, -2.1, 0.5, 0.5, 0.5, C.PLAIN, 0x5a5e62); // feed horn arm
  const radar = { at: [R.x, y + R.h + 0.35, R.z], shape: shapeOf(B) };

  return { signs, radar, beacon, nameBoard: { x: T.x - hd - T.over - 0.06, y: y + yS + T.slab / 2 + 0.3, z: T.z + 26, w: 36, h: 1.5, flush: true } };
}

// ---- hangars, cargo shed, fire station ----
// Proportioned from photos (Wikimedia Commons): the maintenance hangars after Lufthansa Technik Stuttgart and the
// Tegel hangar doors (a shallow arched roof over a deep header, six-leaf sliding doors with a panel grid and a row of
// small windows, door pockets either side, an office annex behind); the T-hangar row after Caernarfon's GA hangars;
// the fire station after Edinburgh Airport's (a long low block of red-framed bays, a training tower).
function buildHangars(A, y) {
  const DOOR = 0xc8cdd0, FRAME = 0x3a4046, DARK = 0x16181a, W = 44, D = 60, H = 12, RISE = 6, F2 = -Math.PI / 2;
  for (const hg of HANGARS) {
    A.setFrame(hg.x, y, hg.z, F2); A.seed = 7;
    const hw = W / 2, hd = D / 2;
    // side and back walls: profiled metal cladding, a clerestory window band high up
    A.wall(hw, hd, hw, -hd, -0.5, H, C.METAL, hg.col, 3, 3); A.wall(-hw, -hd, -hw, hd, -0.5, H, C.METAL, hg.col, 3, 3); A.wall(hw, -hd, -hw, -hd, -0.5, H, C.METAL, hg.col, 3, 3);
    for (const s of [-1, 1]) A.box(s * (hw + 0.05), H - 2.6, 0, 0.1, 1.4, D - 8, C.GLASS, 0x6a9aa0);
    // the arched roof, a skylight strip on each side of the crown, a thick fascia over the doors
    const SEG = 14, P = (k) => { const a = Math.PI * (k / SEG); return [-Math.cos(a) * (hw + 0.6), H + Math.sin(a) * RISE]; };
    for (let k = 0; k < SEG; k++) {
      const [x0, y0] = P(k), [x1, y1] = P(k + 1), sky = k === 4 || k === SEG - 5;
      A.quad([x0, y0, -hd - 0.5], [x0, y0, hd + 0.5], [x1, y1, hd + 0.5], [x1, y1, -hd - 0.5], [0, 0, 20, 0, 20, 1, 0, 1], sky ? C.GLASS : C.SEAM, sky ? 0xa8d0d8 : 0xd4d8dc);
      for (const zz of [hd, -hd]) { const f = zz > 0; A.tri([0, H, zz], f ? [x1 * hw / (hw + 0.6), y1, zz] : [x0 * hw / (hw + 0.6), y0, zz], f ? [x0 * hw / (hw + 0.6), y0, zz] : [x1 * hw / (hw + 0.6), y1, zz], [0, 0, 1, 0, 0.5, 0.5], C.PLAIN, hg.col); }
      // the roof's underside and an arched fascia along the door end (seen from the apron, looking up)
      A.quad([x1, y1 - 0.3, hd + 0.5], [x1, y1 - 0.3, hd - 4], [x0, y0 - 0.3, hd - 4], [x0, y0 - 0.3, hd + 0.5], [0, 0, 1, 0, 1, 1, 0, 1], C.PLAIN, 0xc8ccd0);
      A.quad([x1, y1 - 0.7, hd + 0.52], [x0, y0 - 0.7, hd + 0.52], [x0, y0 + 0.05, hd + 0.52], [x1, y1 + 0.05, hd + 0.52], [0, 0, 1, 0, 1, 1, 0, 1], C.PLAIN, 0xe8eaec);
    }
    A.box(0, H - 3.0, hd + 0.4, W + 1.2, 3.0, 0.8, C.PLAIN, 0x4a5a6a); // header beam over the door opening
    // door pockets: towers either side that the leaves slide into
    for (const s of [-1, 1]) { A.box(s * (hw - 1.6), -0.5, hd + 1.2, 3.2, H + 0.5, 2.4, C.METAL, 0x9ab0a0, { topCell: C.PLAIN, topCol: 0x8a9090 }); }
    // six door leaves, two slid open into the right pocket: panel grid, a row of small windows
    const leaves = 6, lw = (W - 6.4) / leaves, open = 2;
    for (let k = 0; k < leaves; k++) {
      const x0 = -hw + 3.2 + k * lw, slid = k >= leaves - open, cx = slid ? hw - 3.2 - lw / 2 - (leaves - 1 - k) * 0.3 : x0 + lw / 2, zf = hd + (slid ? 1.0 : 0.25) + (k % 2) * 0.35;
      A.box(cx, -0.3, zf - 0.2, lw - 0.08, H - 2.7, 0.4, C.PLAIN, DOOR);
      for (let v = 1; v < 4; v++) A.box(cx - lw / 2 + (lw * v) / 4, -0.3, zf + 0.02, 0.08, H - 2.7, 0.06, C.PLAIN, FRAME);
      for (const yy of [2.2, 4.4, 6.6]) A.box(cx, yy, zf + 0.02, lw - 0.1, 0.07, 0.06, C.PLAIN, FRAME);
      for (let v = 0; v < 4; v++) A.box(cx - lw / 2 + (lw * (v + 0.5)) / 4, 5.0, zf + 0.03, 0.5, 1.1, 0.04, C.GLASS, 0x5a7a80);
    }
    // through the open bays: the dark hangar floor, lights in the roof
    A.quad([hw - 3.2 - open * lw, 0.02, hd], [hw - 3.2, 0.02, hd], [hw - 3.2, 0.02, hd - 20], [hw - 3.2 - open * lw, 0.02, hd - 20], [0, 0, 1, 0, 1, 1, 0, 1], C.CONCRETE, 0x8a8a88);
    A.quad([hw - 3.2 - open * lw, -0.3, hd - 2], [hw - 3.2, -0.3, hd - 2], [hw - 3.2, H - 3, hd - 2], [hw - 3.2 - open * lw, H - 3, hd - 2], [0, 0, 1, 0, 1, 1, 0, 1], C.PLAIN, DARK); // (the back of the hall, in shadow)
    // office annex along the back: two storeys, windows, a flat roof with plant
    A.setFrame(hg.x + hd + 5, y, hg.z, F2 + Math.PI); A.seed = 12;
    A.walls(W - 6, 10, -0.5, 7.4, C.APT, 0xe8e6e0, { front: C.APT, door: C.DOOR, fl: 3.7 }); A.flat(W - 6, 10, 7.4, 0.6, C.GRAVEL, 0xffffff, C.PLAIN, 0xe8e6e0);
    A.box(8, 7.4, 0, 3, 1.4, 2.4, C.METAL, 0xb0b4b8);
  }

  // T-hangar row for light aircraft: shallow gable, individual doors, roof lights
  A.setFrame(310, y, -176, F2); A.seed = 21;
  A.walls(48, 18, -0.5, 4.6, C.METAL, 0xdcd4c4, { front: C.GARAGE, side: C.METAL });
  A.gable(48, 18, 4.6, 1.4, 0.5, C.SEAM, 0x7a3a30, C.METAL, 0xdcd4c4);
  for (let x = -21; x <= 21; x += 6) A.box(x, 5.35, 2, 1.2, 0.08, 3, C.GLASS, 0xa8d0d8, { topCell: C.GLASS, topCol: 0xa8d0d8 });
  for (let x = -24; x <= 24.1; x += 6) A.box(x, -0.5, 9.1, 0.3, 5.1, 0.2, C.PLAIN, 0x6a6e72); // posts between the doors

  // cargo / maintenance shed: loading docks with bumpers and a canopy on the apron side
  A.setFrame(380, y, -80, F2); A.seed = 23;
  A.walls(50, 30, -0.5, 9, C.METAL, 0xc4cac0, { front: C.METAL }); A.gable(50, 30, 9, 2.6, 0.5, C.SEAM, 0x9aa0a6, C.METAL, 0xc4cac0);
  for (let k = 0; k < 5; k++) {
    const x = -18 + k * 9;
    A.box(x, -0.5, 15.05, 3.4, 4.0, 0.1, C.GARAGE, 0xffffff); // roller door
    A.box(x, -0.5, 15.6, 3.6, 1.7, 1.2, C.CONCRETE, 0x8a8a86); // dock
    for (const s of [-1, 1]) A.box(x + s * 1.5, 0.6, 16.25, 0.25, 0.5, 0.15, C.PLAIN, 0x1c1c1e); // bumpers
  }
  A.box(0, 4.6, 17.5, 46, 0.3, 5, C.METAL, 0xb8bcc0, { bottom: true }); // canopy

  // fire station: five appliance bays with red frames and glazed roller doors, offices, a flat roof, training tower
  A.setFrame(FIRE.x, y, FIRE.z, Math.PI); A.seed = 90;
  const bays = 5, bw = 6.4, fw = bays * bw + 2;
  A.walls(fw, 16, -0.5, 6.2, C.CONCRETE, 0xe8e4dc, { front: C.CONCRETE });
  A.flat(fw, 16, 6.2, 0.7, C.GRAVEL, 0xffffff, C.PLAIN, 0xe8e4dc);
  A.plainQuad([-fw / 2 - 14, 0.14, 30], [fw / 2 + 2, 0.14, 30], [fw / 2 + 2, 0.14, 8], [-fw / 2 - 14, 0.14, 8], C.CONCRETE, 0x9a9a96); // forecourt
  A.box(0, 4.9, 8.05, fw, 0.9, 0.12, C.PLAIN, 0xc8282e); // red band over the bays
  for (let k = 0; k < bays; k++) {
    const x = -fw / 2 + 1 + bw / 2 + k * bw;
    A.box(x, -0.3, 8.06, bw - 1.0, 4.9, 0.1, C.GARAGE, 0xf4f0ec);
    for (const s of [-1, 1]) A.box(x + s * (bw / 2 - 0.25), -0.3, 8.15, 0.5, 5.2, 0.3, C.PLAIN, 0xc8282e); // red frames
  }
  A.setFrame(FIRE.x - fw / 2 - 7, y, FIRE.z, Math.PI);
  A.walls(12, 16, -0.5, 7.4, C.APT, 0xe8e4dc, { front: C.APT, door: C.DOOR, fl: 3.7 }); A.flat(12, 16, 7.4, 0.7, C.GRAVEL, 0xffffff, C.PLAIN, 0xe8e4dc);
  A.setFrame(FIRE.x + fw / 2 + 4, y, FIRE.z - 2, Math.PI);
  A.box(0, -0.5, 0, 4.2, 15, 4.2, C.CONCRETE, 0xd8d4cc, { topCell: C.SEAM, topCol: 0x777777 }); // training tower
  for (const h of [3.5, 7, 10.5]) A.box(0, h, 2.15, 1.4, 1.6, 0.08, C.PLAIN, 0x2a2c30); // its window openings
  A.box(2.3, -0.5, 0, 0.1, 15.3, 1.2, C.RAIL_IRON, 0xc8282e); // escape ladder
  A.setFrame(0, y, 0, 0);
}

// ---- ground equipment ----
// Frames: every piece is built facing local +z (its front), placed with A.setFrame(x, y, z, yaw) (local +z -> world
// (sin yaw, cos yaw)). Stands (World.addParked / apronTexture): parked planes nose towards -x, in a 32 x 28 m box
// (x - 14 .. x + 18, z +- 14); the equipment stays on or just outside the box edges, so it clears any plane.
const YEL = 0xf2b705, WHITE = 0xf2f2ee, DARK = 0x2a2c30, TYRE = 0x1c1c1e, GREY = 0x8a8e92, GLASS = 0x5a6e80;

// a wheel: an octagonal prism across local x at (x, r, z)
function wheel(A, x, z, r, w) {
  const n = 8, P = (k, s) => { const a = (k / n) * Math.PI * 2; return [x + s * w / 2, r + Math.cos(a) * r, z + Math.sin(a) * r]; };
  for (let k = 0; k < n; k++) {
    A.quad(P(k, -1), P(k + 1, -1), P(k + 1, 1), P(k, 1), [0, 0, 1, 0, 1, 1, 0, 1], C.PLAIN, TYRE);
    for (const s of [-1, 1]) { const c = [x + s * w / 2, r, z]; if (s > 0) A.tri(c, P(k, 1), P(k + 1, 1), [0, 0, 1, 0, 0.5, 0.5], C.PLAIN, GREY); else A.tri(c, P(k + 1, -1), P(k, -1), [0, 0, 1, 0, 0.5, 0.5], C.PLAIN, GREY); }
  }
}
const wheels4 = (A, hx, zf, zr, r, w = 0.3) => { for (const s of [-1, 1]) for (const z of [zf, zr]) wheel(A, s * hx, z, r, w); };

// pushback tug: long low body, a cab offset to one side, push bar at the front
export function tug(A) {
  wheels4(A, 1.15, 1.6, -1.6, 0.45, 0.45);
  A.box(0, 0.45, 0, 2.6, 0.9, 5.2, C.PLAIN, YEL); A.box(0, 1.35, 0, 2.5, 0.12, 5.0, C.PLAIN, DARK);
  A.box(0.55, 1.35, -1.2, 1.3, 1.25, 1.6, C.PLAIN, YEL); A.box(0.55, 1.75, -0.38, 1.2, 0.75, 0.04, C.PLAIN, GLASS); // cab + windscreen
  A.box(0, 0.5, 2.75, 2.2, 0.35, 0.3, C.PLAIN, DARK); A.box(0, 0.62, 3.6, 0.18, 0.12, 1.5, C.PLAIN, GREY); // bumper, tow bar
  A.box(0.55, 2.6, -1.2, 0.18, 0.12, 0.18, C.PLAIN, 0xff8a20); // beacon
}
// belt loader: chassis with the conveyor up at an angle, a small driver's seat beside it
export function beltLoader(A) {
  wheels4(A, 0.85, 1.5, -1.5, 0.32, 0.25);
  A.box(0, 0.32, 0, 1.8, 0.5, 4.4, C.PLAIN, WHITE); A.box(-0.55, 0.82, -1.3, 0.6, 0.9, 0.7, C.PLAIN, WHITE);
  const L = 7.4, a = 0.32, ca = Math.cos(a), sa = Math.sin(a), z0 = -2.6, y0 = 0.9; // conveyor: from low at the back to the hold door at the front
  const P = (x, t, h) => [x, y0 + t * sa + h, z0 + t * ca];
  for (const [x0, x1, h, col] of [[-0.55, 0.55, 0.12, DARK], [-0.65, -0.55, 0.35, YEL], [0.55, 0.65, 0.35, YEL]]) {
    A.quad(P(x0, 0, h), P(x1, 0, h), P(x1, L, h), P(x0, L, h), [0, 0, 1, 0, 1, 1, 0, 1], C.PLAIN, col);
    A.quad(P(x1, 0, 0), P(x0, 0, 0), P(x0, L, 0), P(x1, L, 0), [0, 0, 1, 0, 1, 1, 0, 1], C.PLAIN, GREY);
  }
  A.box(0, 0.8, 0.6, 0.25, 1.2, 0.25, C.PLAIN, GREY); // strut
}
// airstairs truck: a small truck with a stair flight on its back, rails both sides, a landing at the top
function stairs(A) {
  wheels4(A, 0.95, 1.9, -1.9, 0.4, 0.3);
  A.box(0, 0.4, 0, 2.1, 0.5, 5.6, C.PLAIN, WHITE); A.box(0, 0.9, 2.1, 2.0, 1.3, 1.3, C.PLAIN, WHITE); A.box(0, 1.6, 2.77, 1.8, 0.6, 0.04, C.PLAIN, GLASS); // chassis, cab
  const n = 12, rise = 2.9, run = 4.2, z0 = -2.6, y0 = 0.9;
  for (let k = 0; k < n; k++) A.box(0, y0 + (k * rise) / n, z0 + (k * run) / n, 1.2, 0.1, run / n + 0.05, C.PLAIN, GREY); // treads
  A.box(0, y0 + rise, z0 + run + 0.6, 1.4, 0.12, 1.4, C.PLAIN, GREY); // landing
  for (const s of [-1, 1]) { // stringers and handrails
    const P = (t, h) => [s * 0.7, y0 + t * rise + h, z0 + t * run];
    A.quad(P(0, -0.25), P(1, -0.25), P(1, 0.1), P(0, 0.1), [0, 0, 1, 0, 1, 1, 0, 1], C.PLAIN, WHITE); A.quad(P(1, -0.25), P(0, -0.25), P(0, 0.1), P(1, 0.1), [0, 0, 1, 0, 1, 1, 0, 1], C.PLAIN, WHITE);
    A.quad(P(0, 0.9), P(1, 0.9), P(1, 1.0), P(0, 1.0), [0, 0, 1, 0, 1, 1, 0, 1], C.PLAIN, YEL); A.quad(P(1, 0.9), P(0, 0.9), P(0, 1.0), P(1, 1.0), [0, 0, 1, 0, 1, 1, 0, 1], C.PLAIN, YEL);
    for (const t of [0, 0.5, 1]) A.box(s * 0.7, y0 + t * rise, z0 + t * run, 0.06, 1.0, 0.06, C.PLAIN, YEL);
  }
}
// ground power unit: a box on a two-wheel trailer with a cable reel
function gpu(A) {
  wheel(A, -0.7, -0.3, 0.3, 0.2); wheel(A, 0.7, -0.3, 0.3, 0.2);
  A.box(0, 0.4, 0, 1.3, 1.1, 2.0, C.PLAIN, YEL); A.box(0, 1.5, 0.2, 1.1, 0.06, 1.4, C.PLAIN, DARK);
  A.box(0, 0.55, 1.35, 0.12, 0.12, 0.9, C.PLAIN, GREY); A.cyl(0, -0.6, 1.5, 1.7, 0.35, 0.35, 8, C.PLAIN, DARK, { cap: true });
}
// baggage tractor: small open tractor with a canopy
export function tractor(A) {
  wheel(A, -0.6, 0.8, 0.32, 0.25); wheel(A, 0.6, 0.8, 0.32, 0.25); wheel(A, -0.6, -0.7, 0.36, 0.3); wheel(A, 0.6, -0.7, 0.36, 0.3);
  A.box(0, 0.35, 0.1, 1.3, 0.6, 2.6, C.PLAIN, WHITE); A.box(0, 0.95, 0.8, 1.2, 0.35, 0.9, C.PLAIN, WHITE);
  for (const [x, z] of [[-0.55, -0.9], [0.55, -0.9], [-0.55, 0.3], [0.55, 0.3]]) A.box(x, 0.95, z, 0.06, 1.1, 0.06, C.PLAIN, DARK);
  A.box(0, 2.05, -0.3, 1.3, 0.06, 1.4, C.PLAIN, YEL); A.box(0, 0.95, -0.5, 0.8, 0.5, 0.5, C.PLAIN, DARK); // canopy, seat
}
function cone(A) { A.cyl(0, 0, 0, 0.05, 0.22, 0.22, 4, C.PLAIN, 0xd84a1a, { cap: true }); A.cyl(0, 0, 0.05, 0.72, 0.15, 0.03, 6, C.PLAIN, 0xf05a20); A.cyl(0, 0, 0.36, 0.46, 0.105, 0.09, 6, C.PLAIN, 0xf4f4f0); }


// Equipment round each stand. stands: [[x, z, yaw], ...] (World.addParked's spots), y: apron height. Returns the
// footprints it used ([{ x, z, hx, hz }], for tests), so nothing lands on the apron vehicles' loop (x 120 / 250, z +-150).
function apronLife(A, y, stands) {
  const out = [], put = (fn, x, z, yaw, r = 3) => { A.setFrame(x, y, z, yaw); A.seed = 13; fn(A); out.push({ x, z, hx: r, hz: r }); };
  const E = Math.PI / 2, W = -Math.PI / 2;
  stands.forEach(([sx, sz], i) => {
    put(tug, sx - 19, sz, E, 3); // on the lead-in line, facing the nose, ready to push back
    put(cone, sx - 14, sz - 14, 0, 0.3); put(cone, sx - 14, sz + 14, 0, 0.3); put(cone, sx + 18, sz - 14, 0, 0.3); put(cone, sx + 18, sz + 14, 0, 0.3);
    if (i % 3 === 0) put(stairs, sx + 4, sz - 17, E, 3.2); // (alongside the box: its stairs reach towards the plane's door)
    if (i % 3 === 1 && sx + 24 < 245) put(beltLoader, sx + 21, sz + 4, W, 4); // behind the tail, its belt up towards the plane
    if (i % 2 === 0) put(gpu, sx - 8, sz + 17, 0, 1.4);
    if (i % 3 === 2) put(tractor, sx + 6, sz + 17, E, 1.6);
  });
  return out;
}

// => { near, far (shapes), signs, radar: { at, shape }, beacon, nameBoard, lamps: { p, c } (the light masts'), apronLife } at runway height 0
export function airport() {
  const y = 0, A = new Builder(), AF = farToo(A);
  buildHangars(A, y);
  const TA = buildTerminalArea(A, y);
  // fuel farm
  A.setFrame(0, y, 0, 0);
  for (let k = 0; k < 3; k++) { A.cyl(360 + k * 13, -200, -0.3, 9, 5, 5, 16, C.SEAM, 0xf2f2ee, { cap: true, capCol: 0xd8d8d4 }); A.cyl(360 + k * 13, -200, 6.5, 7.4, 5.05, 5.05, 16, C.PLAIN, 0xc8282e); }
  A.box(373, -0.5, -186, 30, 1.0, 1.0, C.CONCRETE, 0xbbbbbb);
  // landside car park
  A.plainQuad([346, 0.04, 112], [376, 0.04, 112], [376, 0.04, 52], [346, 0.04, 52], C.CONCRETE, 0x5a5a5c); // (east of the kerb canopy)
  // apron flood-light masts (lamps join the night lights)
  const fp = [], fc = [];
  for (const [x, z] of APRON_MASTS) {
    A.setFrame(0, y, 0, 0); A.cyl(x, z, -0.3, 20, 0.4, 0.25, 6, C.METAL, 0x9a9ea4); A.box(x, 19.9, z, 1.6, 0.6, 3, C.METAL, 0x6a6e74, { bottom: true });
    for (const dz of [-1, 0, 1]) { fp.push(x + (x < 200 ? 0.9 : -0.9), y + 19.9, z + dz); fc.push(1, 0.9, 0.7); }
  }
  const life = apronLife(A, y, STANDS);
  return { near: shapeOf(A), far: shapeOf(AF), ...TA, lamps: { p: fp, c: fc }, apronLife: life };
}

// ---- the launch complex ----
// => [{ at: [x, z] on the pad's frame, shape, lamps: [[x, y, z, colour]], solids: [[x, z, r, y0, y1]] }], heights above the ground there
export function launchPieces() {
  const out = []; let now;
  const at = (lx, lz) => { const A = new Builder(); out.push((now = { at: [lx, lz], A, lamps: [], solids: [] })); return A; }, solid = (lx, lz, r, y0, y1) => now.solids.push([lx, lz, r, y0, y1]), lamp = (lx, ly, lz, c) => now.lamps.push([lx, ly, lz, c]);
  // lightning masts at the slab corners (tall, thin, red light on top)
  for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const lx = i * (N.HALF + 4), lz = j * (N.HALF + 4), A = at(lx, lz), h = 34;
    A.cyl(0, 0, -0.5, 0.4, 0.9, 0.9, 8, C.CONCRETE, 0xb8b4ac, { cap: true });
    A.cyl(0, 0, 0.4, h, 0.35, 0.12, 6, C.PLAIN, 0xc8ccd0); A.cyl(0, 0, h, h + 3, 0.05, 0.05, 4, C.PLAIN, 0x9a9ea4);
    lamp(lx, h + 0.2, lz, [1, 0.12, 0.08]); solid(lx, lz, 0.6, -1, h + 3);
  }
  // flood-light masts on the ramp side, lamps aimed at the stand
  for (const i of [-1, 1]) {
    const lx = i * 25, lz = -26, A = at(lx, lz), h = 18;
    A.cyl(0, 0, -0.3, h, 0.35, 0.22, 6, C.PLAIN, 0xa8acb2); A.box(0, h - 0.2, 0, 3.2, 1.4, 0.6, C.METAL, 0x5a5e64, { bottom: true });
    for (const d of [-1, 0, 1]) lamp(lx + d, h + 0.4, lz + 0.5, [1, 0.92, 0.75]);
    solid(lx, lz, 1.2, -1, h + 1.3);
  }
  // blockhouse: a low concrete bunker with a domed roof, a door and slit windows
  {
    const lx = -36, lz = -40, A = at(lx, lz);
    A.box(0, -0.5, 0, 14, 4.3, 10, C.CONCRETE, 0xc8c4bc);
    A.dome(0, 0, 3.8, 4.8, 16, 4, C.CONCRETE, 0xc0bcb4);
    A.plainQuad([-1, 0, 5.02], [1, 0, 5.02], [1, 2.3, 5.02], [-1, 2.3, 5.02], C.CONCRETE, 0x3a3c40);
    for (const x of [-5, -3, 3, 5]) A.plainQuad([x - 0.7, 2.6, 5.02], [x + 0.7, 2.6, 5.02], [x + 0.7, 3.0, 5.02], [x - 0.7, 3.0, 5.02], C.GLASS, 0xffffff);
    A.cyl(4, -2, 6, 10, 0.08, 0.08, 4, C.METAL, 0x9a9ea4); // antenna
    lamp(lx, 4.6, lz + 5.4, [1, 0.85, 0.6]);
    solid(lx, lz, 7.5, -1, 10);
  }
  // propellant: two spheres on legs (oxidiser white, fuel white with a blue band)
  for (const [lz, r, band] of [[-30, 5, 0xffffff], [-44, 4.2, 0x2a5aa8]]) {
    const lx = 38, A = at(lx, lz), yc = r + 3.5;
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; A.cyl(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8, -0.3, yc, 0.22, 0.22, 6, C.PLAIN, 0xb8bcc2); }
    sphere(A, 0, 0, yc, r, 16, 8, C.SEAM, 0xf4f4f0);
    A.cyl(0, 0, yc - 0.5, yc + 0.5, r * 1.005, r * 1.005, 16, C.PLAIN, band);
    A.cyl(0, 0, yc + r - 0.2, yc + r + 0.8, 0.5, 0.5, 6, C.METAL, 0x9a9ea4, { cap: true });
    solid(lx, lz, r + 0.6, -1, yc + r + 1);
  }
  // high-pressure gas bottles
  for (let k = 0; k < 4; k++) { const lx = -40 + k * 3, lz = 26, A = at(lx, lz); A.cyl(0, 0, -0.3, 7, 1.1, 1.1, 10, C.SEAM, 0x7a8a6a); A.dome(0, 0, 7, 1.1, 10, 2, C.SEAM, 0x7a8a6a); solid(lx, lz, 1.4, -1, 8.2); }
  // water tower (it floods the pad with water at launch to soak up the noise)
  {
    const lx = -40, lz = 4, A = at(lx, lz), y0 = 20;
    for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + Math.PI / 4; A.cyl(Math.cos(a) * 4, Math.sin(a) * 4, -0.3, y0, 0.3, 0.3, 6, C.PLAIN, 0xb0b4ba); }
    A.cyl(0, 0, -0.3, y0, 0.6, 0.6, 8, C.PLAIN, 0xb0b4ba);
    A.cyl(0, 0, y0, y0 + 7, 5, 5, 20, C.SEAM, 0xe8e8e2); A.cyl(0, 0, y0 + 7, y0 + 9, 5, 0.4, 20, C.SEAM, 0xd8d8d2);
    A.cyl(0, 0, y0 + 3, y0 + 4, 5.03, 5.03, 20, C.PLAIN, 0xc8282e);
    lamp(lx, y0 + 9.3, lz, [1, 0.12, 0.08]);
    solid(lx, lz, 5.3, -1, y0 + 9);
  }
  return out.map(({ A, ...d }) => ({ ...d, shape: shapeOf(A) }));
}
// a sphere from stacked frustums (Builder has upright cylinders and domes only)
function sphere(A, cx, cz, yc, r, seg, rings, cell, col) {
  for (let j = 0; j < rings; j++) {
    const b0 = -Math.PI / 2 + (j / rings) * Math.PI, b1 = -Math.PI / 2 + ((j + 1) / rings) * Math.PI;
    A.cyl(cx, cz, yc + Math.sin(b0) * r, yc + Math.sin(b1) * r, Math.cos(b0) * r, Math.cos(b1) * r, seg, cell, col);
  }
}
