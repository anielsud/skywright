// Building relief (#564, quality ladder step 1): the facade's mouldings as real geometry over the painted walls, Medium
// up. At Low every building is the painted box (cityBuild.js: one quad a wall, its cornice, parapet and storefronts
// drawn by the facade program); a tier up adds, from the same footprint and heights, in the same writer (MeshW: the
// building's vertex run, the same building material and program, no new draw: its indices in a relief level's list,
// drawn by distance, realCity.js RELIEF_D):
//  - level 1, the roofline (Medium up): the parapet's thickness (its inner face, seen from above) and its coping, or a
//    projecting cornice in its style;
//  - level 2, the street (High up): storefronts (piers between the shops, sign boards over them, awnings over half of
//    them), a belt course over a masonry building's base, a glass tower's lobby canopy;
//  - level 3, the close-up (Ultra): brackets under the cornice on the street fronts, sill courses on the pre-war
//    masonry fronts, bulkheads under the shop windows.
// Traced from street photos (Wikimedia Commons: 517 East 11th Street's pressed-metal tenement cornice, The Astor on the
// Upper West Side (copper cornice, limestone belt courses, a sign band over the storefronts), Viand on Madison Avenue
// and CBGB on the Bowery (sign boards, awnings, piers, granite bulkheads); proportions in metres from the storeys and
// the brick courses in them). Styles by building type, picked per building from its record (deterministic):
//  - brownstones and row houses: an Italianate bracketed cornice, painted dark (sometimes cream);
//  - tenements and walk-ups: a pressed-metal cornice (frieze, sloped soffit, fascia), many paint colours;
//  - pre-war towers and apartment houses: a deep stone or copper cornice with a dentil step, belt courses;
//  - post-war apartments, warehouses: plain coping; glass towers: a metal coping and a lobby canopy.
// Sign boards are plain coloured panels with a lighter lettering strip: each is counted (roofStats.rSign). Where the
// writer has a sink for them (M.signs: realCity.js relStep, signs.js) the board's wall, span, height and seed go there
// instead of the strip, and the signs system puts a lettered face on it (the hook is signBoard()).
// No World, no three.js: data in, the writer's arrays out (the city worker runs it too).
import { C, linHex } from './facades.js';
import { binBounds } from './occlusion.js';

const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }; // (cityBuild.js hash)
const pick = (a, h) => a[Math.floor(h * a.length) % a.length];
const L = (a) => a.map(linHex); // (sRGB as the photos show it -> MeshW's linear bytes)

// paints (sRGB, from the photos)
export const PAINT = {
  row: L([0x2e2620, 0x3a2c24, 0x24282a, 0x4a3a2e, 0x2c3430, 0xcdc2aa]), // Italianate cornices: brown-black, umber, charcoal, cream
  tenement: L([0x3a2a20, 0x262626, 0xd8cfb8, 0x2f4a3a, 0x8a8a86, 0x7a3a28, 0xe8e4da, 0x4a5a6a]), // pressed metal: brown, black, cream, green, grey, rust, white, slate blue
  stone: L([0xd8ccb4, 0xcbb894, 0xe0d8c8, 0xc0b49c]), // limestone, buff
  copper: L([0x6c9c88, 0x5e8f7c, 0x78a896]), // weathered copper (The Astor's)
  terra: L([0xb07a58, 0xc08a68]), // terra cotta
  coping: L([0xd0c4ac, 0xb8b0a0, 0xc8c4bc, 0x9a948a]), // stone / concrete copings
  metal: L([0x4a4e54, 0x8a9098, 0x2e3236, 0xb8bcc0]), // a glass tower's metal coping
  sign: L([0x8a1c18, 0x1f4a32, 0x1c2c5a, 0x202020, 0x6a1a2a, 0xd8b048, 0x2a5a6a, 0xe8e4dc, 0xb8501c, 0x3a3a3c]), // sign boards: red, green, navy, black, burgundy, gold, teal, white, orange, charcoal
  letters: L([0xf2eee4, 0xe8c860, 0xf8f8f8, 0x202020]),
  awning: L([0x6a1e1c, 0x1e4a2e, 0x1a2a4e, 0x1c1c1e, 0x5a1a24, 0x7a5a2a, 0x2a4a5a, 0xb03a2a]), // canvas: maroon (Viand's), green, navy, black, wine, tan, teal, red
  pier: L([0x5a3a34, 0x3a3634, 0x4a4844, 0x2a2a2c, 0x6a5a4c]), // red granite, painted cast iron (charcoal, black), grey granite
  canopy: L([0x2a2c30, 0x4a4c50, 0x8a8c90]),
  stoop: [0x5e3426, 0x6c3e2c, 0x523024, 0x74462f], // brownstone, as the walls' (cityBuild.js PAL.brown: linear, they read as chocolate sandstone on the pale ashlar cell; a photo's colour taken as linear came out near black)
  door: L([0x6a4430, 0x54382a, 0x2e4a3a, 0x7a4630, 0x3a3a3c]), // (lighter than the photos: the cell darkens them) parlour doors: oak, walnut, dark green, mahogany, black
  escape: L([0x1a1a1a, 0x202020, 0x1c1c1e, 0x2a3a2c, 0x4a2a20]), // fire escapes: black (most), dark green, rust
};

// a ring's corner offsets: P[i] + m[i] * o stands o m out from both its walls (mitred; a sharp corner held to 3x)
function mitres(P) {
  const n = P.length, N = [], m = [];
  for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; N.push([dz / l, -dx / l]); } // (outward: the ring counter-clockwise, area2 > 0)
  for (let i = 0; i < n; i++) {
    const p = N[(i + n - 1) % n], q = N[i], d = 1 + p[0] * q[0] + p[1] * q[1];
    let mx = d > 0.2 ? (p[0] + q[0]) / d : q[0], mz = d > 0.2 ? (p[1] + q[1]) / d : q[1]; const ml = Math.hypot(mx, mz); if (ml > 3) { mx *= 3 / ml; mz *= 3 / ml; }
    m.push([mx, mz]);
  }
  return { N, m };
}
// a profile swept round the ring's walls (edges: only those, or all): prof [[o, y], ...] in the wall's plane (o metres
// out from it, y up), traversed with the solid on its left (so out along an underside, up a front, back over a top),
// a quad a segment a wall, flat shaded (crisp mouldings)
function sweep(M, P, mt, edges, prof, cell, s = 1) {
  const n = P.length, { m } = mt;
  for (let i = 0; i < n; i++) {
    if (edges && !edges[i]) continue;
    const a = P[i], b = P[(i + 1) % n], ma = m[i], mb = m[(i + 1) % n];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.3) continue;
    for (let j = 0; j < prof.length - 1; j++) {
      const [o0, y0] = prof[j], [o1, y1] = prof[j + 1]; if (Math.abs(o1 - o0) + Math.abs(y1 - y0) < 0.01) continue;
      const A0 = [a[0] + ma[0] * o0, y0, a[1] + ma[1] * o0], B0 = [b[0] + mb[0] * o0, y0, b[1] + mb[1] * o0], A1 = [a[0] + ma[0] * o1, y1, a[1] + ma[1] * o1], B1 = [b[0] + mb[0] * o1, y1, b[1] + mb[1] * o1];
      M.poly([B0, A0, A1, B1], cell, s);
    }
  }
}
// a box standing out from a wall (p -> r its wall seen from outside, t0..t1 along it, o0..o1 out, y0..y1), the faces
// that can be seen (front, ends, top and bottom as asked)
function wallBox(M, p, r, t0, t1, o0, o1, y0, y1, cell, { top = true, bottom = true, s = 1 } = {}) {
  const L0 = Math.hypot(r[0] - p[0], r[1] - p[1]), ux = (r[0] - p[0]) / L0, uz = (r[1] - p[1]) / L0, nx = -uz, nz = ux;
  const at = (t, o, y) => [p[0] + ux * t + nx * o, y, p[1] + uz * t + nz * o];
  M.poly([at(t0, o1, y0), at(t1, o1, y0), at(t1, o1, y1), at(t0, o1, y1)], cell, s); // front
  M.poly([at(t0, o0, y0), at(t0, o1, y0), at(t0, o1, y1), at(t0, o0, y1)], cell, s); // the ends
  M.poly([at(t1, o1, y0), at(t1, o0, y0), at(t1, o0, y1), at(t1, o1, y1)], cell, s);
  if (top) M.poly([at(t0, o1, y1), at(t1, o1, y1), at(t1, o0, y1), at(t0, o0, y1)], cell, s);
  if (bottom) M.poly([at(t0, o0, y0), at(t1, o0, y0), at(t1, o1, y0), at(t0, o1, y0)], cell, s);
}

// the cornice styles: the profile under its top (o out, dy down from the top), the brackets' spacing / size (level 3)
const CORNICE = {
  // Italianate (Brooklyn and Harlem brownstones): a deep soffit on big scroll brackets over a plain frieze
  row: { prof: [[0, -0.95], [0.1, -0.95], [0.1, -0.45], [0.7, -0.36], [0.7, 0]], br: { gap: 2.2, w: 0.16, o: 0.62, h: 0.5 } },
  // pressed-metal tenement cornice (517 East 11th Street): a bottom band, the frieze, a sloped soffit, the crown fascia
  tenement: { prof: [[0, -1.2], [0.12, -1.2], [0.12, -0.42], [0.6, -0.34], [0.6, 0]], br: { gap: 1.8, w: 0.14, o: 0.55, h: 0.56 } },
  // pre-war masonry (The Astor's copper, the UWS limestone): bed mould and frieze, a deep soffit, the corona
  stone: { prof: [[0, -1.6], [0.15, -1.5], [0.15, -0.82], [1.1, -0.64], [1.1, 0]], br: { gap: 2.0, w: 0.2, o: 1.0, h: 0.4 } },
};

// One building's relief (cityBuild.js building(), its walls and roof written): b { P: the outer ring (counter-clockwise),
// st (its style), F2 (its facade programs: null, none), street (each outer wall facing a street), yFloor, eave, wTop
// (the parapet's top), parapet (its height), yfV, flV (the floors' datum and height), raised, cut (a passage through
// it), top, kind, part (a building:part, no parapet: its crown), o (its record: the seed) }, levels lo..lv (1..3)
// (realCity.js: level 1 a 500 m cell's mesh, levels 2 and 3 a 125 m sub-cell's). M.fe: the fire escapes' sink (FurnK
// box instances, realCity.js: one InstancedMesh a sub-cell), or none
export function relief(M, b, lv, RS, lo = 1) {
  const { P, st, F2, street, yFloor, eave, wTop, parapet, yfV, flV, o } = b;
  if (!lv || lv < lo || P.length < 3 || P.length > 64) return;
  M.seed = b.seed; M.yg = b.yg; // (its building's: the shader's per-building variation, the heights above its floor)
  const hh = (k) => hash(o, 700 + k), mt = mitres(P), top0 = M.top; M.top = 0;
  const masonry = !st.glass && st.cell !== C.APT && st.cell !== C.WIN_TALL && st.cell !== C.CONCRETE && st.cell !== C.METAL && st.cell !== C.GARAGE;
  const plain = { [C.LIME_WIN]: C.LIME, [C.BROWN_WIN]: C.LIME, [C.BRICK_WIN]: C.BRICK, [C.APT]: C.CONCRETE, [C.WIN_TALL]: C.CONCRETE, [C.GLASS]: C.METAL, [C.BRICK]: C.BRICK, [C.CONCRETE]: C.CONCRETE, [C.METAL]: C.METAL, [C.LIME]: C.LIME }[st.cell] ?? C.CONCRETE;
  // the cornice's style, profile and paint (level 1 sweeps it, level 3 hangs its brackets under it)
  const cor = parapet > 0 && F2?.cornice ? (st.row ? 'row' : st.prewar ? 'stone' : 'tenement') : null;
  const C0 = cor && CORNICE[cor], big = cor === 'stone' && b.top < 30 ? 0.7 : 1; // (a pre-war walk-up's stone cornice smaller than a tower's)
  const prof = cor && C0.prof.map(([oo, dy]) => [oo * big, wTop + dy * big]);
  const copper = cor === 'stone' && hh(2) < 0.3 && b.top > 25;
  const corCol = !cor ? 0 : cor === 'row' ? pick(PAINT.row, hh(1)) : cor === 'tenement' ? pick(PAINT.tenement, hh(1)) : copper ? pick(PAINT.copper, hh(1)) : hh(2) < 0.42 ? pick(PAINT.terra, hh(1)) : pick(PAINT.stone, hh(1));
  // ---- level 1: the roofline
  if (lo <= 1 && parapet > 0) {
    M.rel(1);
    const t = st.glass ? 0.25 : 0.32; // (the parapet's thickness: a brick and a half, a glass tower's metal-clad wall)
    if (cor) {
      M.color(corCol); sweep(M, P, mt, null, [...prof, [-t, wTop]], cor === 'stone' && !copper ? C.LIME : C.TRIM);
      M.color(st.col); sweep(M, P, mt, null, [[-t, wTop], [-t, eave]], plain, 3);
      RS.rCornice++;
    } else {
      // plain coping: stone over brick or concrete, a metal cap on glass
      const col = st.glass ? pick(PAINT.metal, hh(1)) : pick(PAINT.coping, hh(1)), cap = st.glass ? 0.04 : 0.06, ch = st.glass ? 0.3 : 0.18;
      M.color(col); sweep(M, P, mt, null, [[cap, wTop - ch], [cap, wTop], [-t, wTop]], st.glass ? C.METAL : C.LIME);
      M.color(st.col); sweep(M, P, mt, null, [[-t, wTop], [-t, eave]], plain, 3);
    }
    RS.rParapet++;
  } else if (lo <= 1 && b.part) {
    // a building:part's crown (Midtown's towers and their setback tiers, mapped as parts: no parapet): a pre-war tier's
    // stone cornice under its top (the Chrysler's, the Empire State's setbacks: a corona and frieze a metre or two deep),
    // a post-war or glass tier's band of coping round its edge
    M.rel(1);
    if (st.prewar && !st.glass) {
      const k = Math.min(1.4, Math.max(0.8, (eave - yFloor) / 120)), pr = CORNICE.stone.prof.map(([oo, dy]) => [oo * k, eave + dy * k]);
      M.color(hh(2) < 0.3 ? pick(PAINT.terra, hh(1)) : pick(PAINT.stone, hh(1))); sweep(M, P, mt, null, [...pr, [0, eave]], C.LIME);
    } else {
      const g = st.glass, d = g ? 0.12 : 0.2, h = g ? 1.1 : 0.7;
      M.color(g ? pick(PAINT.metal, hh(1)) : pick(PAINT.coping, hh(1))); sweep(M, P, mt, null, [[0, eave - h], [d, eave - h], [d, eave + 0.05], [0, eave + 0.05]], g ? C.METAL : C.LIME);
    }
    RS.rCrown++;
  }
  // ---- level 2: the street
  if (lv >= 2 && F2 && !b.raised && !b.cut) {
    M.rel(2);
    // a belt course over a masonry building's base (its band), and under a pre-war tower's top floors
    if (masonry && F2.gH > 0 && F2.band > 0) {
      const y = yFloor + F2.gH + F2.band, d = st.prewar ? 0.2 : 0.14;
      M.color(F2.bandCol ?? st.col); sweep(M, P, mt, null, [[0, y - 0.3], [d, y - 0.3], [d, y - 0.06], [0, y]], C.LIME);
      if (st.prewar && b.top > 30 && flV > 2) { const y2 = eave - 2 * flV + 0.05; if (y2 > y + 6) sweep(M, P, mt, null, [[0, y2 - 0.35], [d, y2 - 0.35], [d, y2 - 0.08], [0, y2]], C.LIME); }
      RS.rLedge++;
    }
    if (street) {
      const n = P.length;
      // a walk-up's fire escapes (tenements, walk-ups: brick, 4 to 7 storeys, no elevator; about two in three of them)
      // (New York's lots: a walk-up's 25 ft, a brownstone's 20 ft; a row or a block of walk-ups mapped as one outline
      // gets one each lot along its street fronts)
      // (close: the tier's nearest level, High's street, Ultra's close-up: stoops, fire escapes, tank stands)
      const close = lv >= (M.detLv || 3), escape = close && M.fe && masonry && !st.row && cor !== 'row' && eave - yFloor > 9 && eave - yFloor < 28 && flV > 2.4;
      for (let k = 0; k < n; k++) {
        if (!street[k]) continue;
        const p = P[(k + 1) % n], r = P[k], Lw = Math.hypot(r[0] - p[0], r[1] - p[1]); if (Lw < 4) continue; // (p -> r: the wall seen from outside, as cityBuild.js ring() writes it)
        const nb = Math.max(1, Math.round(Lw / st.bay)), u0 = F2.endDoor ? 0 : -Math.floor(nb / 2), bw = Lw / nb;
        if (F2.shop) storefront(M, p, r, Lw, nb, u0, bw, yFloor, F2.gH, (sk) => hash(o * 31 + sk, 911), lv, RS);
        else if (st.glass && F2.gH >= 4) { // a glass tower's lobby: a canopy over its door (bay 0)
          const tc = (0.5 - u0) * bw, w = Math.min(7, Lw - 2); if (w < 3) continue;
          M.color(pick(PAINT.canopy, hh(5))); wallBox(M, p, r, Math.max(0.5, tc - w / 2), Math.min(Lw - 0.5, tc + w / 2), 0, 2.6, yFloor + Math.min(F2.gH - 0.6, 4.2), yFloor + Math.min(F2.gH - 0.6, 4.2) + 0.35, C.TRIM);
          RS.rCanopy++;
        } else if (close && (st.row || cor === 'row') && !F2.shop && b.top < 22 && Lw >= 4.5) { // brownstones' stoops up to their parlour floors, one a lot (its door to one side)
          const nl = Math.max(1, Math.round(Lw / 6.1)), lw = Lw / nl;
          if (lv >= 3) M.rel(3); // (Ultra's in the close-up: no shadows)
          for (let j = 0; j < nl && j < 24; j++) { const h = hash(o * 17 + k, j); stoop(M, p, r, Lw, j * lw + (h < 0.5 ? 1.45 : lw - 1.45), yFloor, st.col, h, lv, RS); }
          M.rel(2);
        }
        if (escape && Lw >= 6.5) { // a fire escape on about half the lots
          const nl = Math.max(1, Math.round(Lw / 7.6)), lw = Lw / nl;
          for (let j = 0; j < nl && j < 16; j++) if (hash(o * 13 + k, j + 50) < 0.55) fireEscape(M, p, r, j * lw, (j + 1) * lw, yFloor, F2, yfV, flV, eave, hash(o * 13 + k, j + 90), lv, b, RS);
        }
      }
    }
    if (M.fe && b.tanks && lv >= (M.detLv || 3)) for (let i = 0; i < b.tanks.length; i += 7) waterTower(M, b.tanks, i, lv, b, RS);
    // level 3: sill courses on a pre-war masonry building's street fronts, a floor apart (the lowest 30 m: what the street sees)
    if (lv >= 3 && masonry && st.prewar && street && flV > 2.4) {
      M.rel(3); M.color(F2.bandCol ?? st.col);
      const y0 = yFloor + F2.gH + F2.band + 1, edges = street;
      for (let y = Math.ceil((y0 - yfV) / flV) * flV + yfV + 0.05; y < eave - 1.5 && y < yFloor + 30; y += flV) sweep(M, P, mt, edges, [[0, y - 0.1], [0.09, y - 0.1], [0.09, y], [0, y + 0.06]], C.LIME), RS.rSill++;
    }
  }
  // ---- level 3: the cornice's brackets (on the street fronts), under the soffit, against the frieze
  if (lv >= 3 && cor && street && wTop - yFloor < 40) { // (on a walk-up or a mid-rise: seen from the street; a tower's are too high to tell)
    const br = C0.br, fo = prof[2][0], yb = prof[2][1]; M.rel(3); M.color(corCol);
    for (let k = 0; k < P.length; k++) {
      if (!street[k]) continue;
      const a = P[(k + 1) % P.length], c = P[k], Lw = Math.hypot(c[0] - a[0], c[1] - a[1]), nb = Math.floor(Lw / (br.gap * big)); if (nb < 2) continue; // (a -> c: the wall seen from outside)
      for (let j = 0; j <= nb; j++) { const tt = (Lw * (j + 0.5)) / (nb + 1); wallBox(M, a, c, tt - br.w / 2 * big, tt + br.w / 2 * big, fo, br.o * big, yb - br.h * big, yb, C.TRIM, { top: false }); RS.rBracket++; }
    }
  }
  M.rel(0); M.top = top0;
}
// A brownstone's stoop (traced from Brooklyn and Harlem row houses: Commons "Snow on a stoop" and the NARA Park Slope
// rows): a straight flight of brownstone steps from the pavement to the parlour floor (~1.7 m up, 9 risers of 0.19 m,
// treads 0.3 m), 1.9 m wide, out from the wall at the door, between two solid sloping cheek walls (0.3 m thick, 0.9 m
// over the nosings), a landing at the top before a panelled double door with a hood over it (level 3: the hood's
// brackets). The painted door at the foot stays: the garden-level door under the stoop.
function stoop(M, p, r, Lw, tc, yF, col, h, lv, RS) {
  const W = 1.9, rise = 1.7, n = 7, tr = 0.32, land = 1.2, D = land + (n - 1) * tr, cw = 0.3, rail = 0.9;
  if (tc - W / 2 - cw < 0.2 || tc + W / 2 + cw > Lw - 0.2) return;
  const L0 = Math.hypot(r[0] - p[0], r[1] - p[1]), ux = (r[0] - p[0]) / L0, uz = (r[1] - p[1]) / L0, nx = -uz, nz = ux;
  const at = (t, o, y) => [p[0] + ux * t + nx * o, y, p[1] + uz * t + nz * o];
  const t0 = tc - W / 2, t1 = tc + W / 2, sc = PAINT.stoop[Math.floor(h * PAINT.stoop.length) % PAINT.stoop.length] ?? col;
  M.color(sc);
  // the steps: risers facing out, treads on top (the lowest riser at D out from the wall)
  for (let i = 0; i < n; i++) {
    const o = i === 0 ? land : land + i * tr, o1 = land + (i + 1) * tr, y = yF + rise * (1 - i / n), yb = yF + rise * (1 - (i + 1) / n);
    if (i < n - 1) M.poly([at(t0, o1, yb), at(t1, o1, yb), at(t1, o1, y - rise / n), at(t0, o1, y - rise / n)], C.LIME); // (the riser below this tread)
    M.poly([at(t0, i === 0 ? 0 : o, y), at(t0, o1, y), at(t1, o1, y), at(t1, i === 0 ? 0 : o, y)], C.LIME); // (the tread, the landing the first)
  }
  const yb = yF + rise / n; M.poly([at(t0, D, yF), at(t1, D, yF), at(t1, D, yb), at(t0, D, yb)], C.LIME); // (the lowest riser)
  // the cheek walls: a sloping block each side (outer face, inner face over the steps, the sloped top, the front)
  for (const [a, b] of [[t0 - cw, t0], [t1, t1 + cw]]) {
    const yt = (o) => yF + (o <= land ? rise : rise * (1 - (o - land) / (D - land + tr))) + rail; // (its top over the nosings)
    const oe = D + 0.15, side = (t, f) => { const q = [at(t, 0, yF), at(t, oe, yF), at(t, oe, yF + 0.95), at(t, land, yt(land)), at(t, 0, yt(0))]; M.poly(f ? q : q.reverse(), C.LIME); };
    side(a, true); side(b, false); // (its faces: at a facing back along the wall, at b facing on)
    M.poly([at(a, 0, yt(0)), at(a, land, yt(land)), at(b, land, yt(land)), at(b, 0, yt(0))], C.LIME); // (its top: the landing's stretch)
    M.poly([at(a, land, yt(land)), at(a, oe, yF + 0.95), at(b, oe, yF + 0.95), at(b, land, yt(land))], C.LIME); // (and the slope)
    M.poly([at(a, oe, yF), at(b, oe, yF), at(b, oe, yF + 0.95), at(a, oe, yF + 0.95)], C.LIME); // (its newel's front)
  }
  // the parlour door, raised to the landing: panelled double door (dark wood or painted), a hood on two brackets
  const yd = yF + rise, dw = 1.5, dh = 2.7, d0 = tc - dw / 2;
  M.color(PAINT.door[Math.floor(h * 7.3 * PAINT.door.length) % PAINT.door.length]); M.poly([at(d0, 0.04, yd), at(d0 + dw, 0.04, yd), at(d0 + dw, 0.04, yd + dh), at(d0, 0.04, yd + dh)], C.TRIM); // (the door, over the painted wall)
  M.color(sc); wallBox(M, p, r, d0 - 0.3, d0 + dw + 0.3, 0, 0.35, yd + dh + 0.15, yd + dh + 0.45, C.LIME); // (the hood)
  if (lv >= 3) for (const t of [d0 - 0.22, d0 + dw + 0.1]) wallBox(M, p, r, t, t + 0.12, 0, 0.3, yd + dh - 0.35, yd + dh + 0.15, C.LIME, { top: false });
  RS.rStoop++;
}
// A water tank's steel stand in 3D (traced from Commons "Water Towers" over Midtown: four I-beam legs under the
// platform, girts at mid height, a cross brace in each side; Ultra the cat ladder up the staves and the finial on the
// cone), over the tank's own instance; Ultra its hoops in 3D (cityBuild.js tank: its painted stand, staves, hoops, cone): box instances
function waterTower(M, T, i, lv, b, RS) {
  let K = M.fe; // (the stand: the street level's instances; Ultra's hoops, ladder, finial: the close-up's, M.fe3, no shadow)
  const x = T[i], y = T[i + 1], z = T[i + 2], ux = T[i + 3], uz = T[i + 4], D = T[i + 5], legs = T[i + 6], col = 0x1c1c1c, seed = b.seed;
  const vx = -uz, vz = ux, c = 0.4 * D, hT = legs + 0.4;
  const put = (a, n, yy, ax, az, sx, sy, sz, rise = 0) => { const j = K.n; K.add(x + ux * a + vx * n - K.ox, yy, z + uz * a + vz * n - K.oz, ax, az, sx, sy, sz, 0, C.TRIM, C.TRIM, seed, 0, col, col, Math.hypot(sx, sz) / 2 + 0.1, sy + Math.abs(rise)); if (rise) { K.mx[j * 16 + 1] = rise; K.ex[j * 6 + 1] -= Math.abs(rise) / 2; K.ex[j * 6 + 4] += Math.abs(rise) / 2; } RS.rEscBox++; };
  for (const [a, n] of [[-c, -c], [c, -c], [c, c], [-c, c]]) put(a, n, y, ux, uz, 0.22, hT, 0.22); // the legs
  if (legs > 1.2) for (const [a, n, ax, az] of [[0, -c, ux, uz], [0, c, ux, uz], [-c, 0, vx, vz], [c, 0, vx, vz]]) {
    put(a, n, y + legs * 0.5, ax, az, 2 * c, 0.14, 0.12); // girts at mid height
    put(a, n, y + legs * 0.5 - 0.05, ax, az, 2 * c, 0.08, 0.06, legs * 0.9); // a cross brace (a sheared box)
  }
  if (lv >= 3) {
    K = M.fe3 || K; const yr = y + hT + 0.95 * D, ap = yr + 0.335 * D;
    put(0, 0, ap - 0.15, ux, uz, 0.18, 0.6, 0.18); // the finial
    for (const s of [-0.22, 0.22]) put(0.5 * D + 0.2, s, y, ux, uz, 0.05, yr - y, 0.05); // the cat ladder
    const R = 0.5 * D + 0.035, N = 10, sl = 2 * R * Math.sin(Math.PI / N) * 1.03; // the steel hoops round the staves (three: closer low down)
    for (const f of [0.14, 0.38, 0.66]) for (let k = 0; k < N; k++) { const t = (k + 0.5) * (2 * Math.PI / N), cs = Math.cos(t), sn = Math.sin(t); put(cs * R, sn * R, y + hT + f * 0.95 * D, -sn * ux + cs * vx, -sn * uz + cs * vz, sl, 0.1, 0.05); }
  }
  RS.rTower++;
}
// A walk-up's fire escape on a street front (traced from Commons "Brick Tenement Buildings with Wrought-Iron Fire Escapes
// in Manhattan"): a balcony two bays wide, 1.1 m out, at every floor from the second to the top, joined by steep straight
// flights that zig-zag from one end to the other, painted black (some dark green or rust); Ultra: the top rail and a
// mid rail round each balcony, its end posts, and the drop ladder hung under the lowest one. Instances of the roof
// furniture's box (FurnK 'box', buildings.js furnMaterial: its program, nothing new), a flight a sheared box.
function fireEscape(M, p, r, a, z, yF, F2, yfV, flV, eave, h, lv, b, RS) { // (a..z: its lot along the wall)
  const K0 = M.fe, close = lv >= (M.detLv || 3), K1 = lv >= 3 ? M.fe3 || K0 : K0; let K = K0; // (its floors and flights: the street level's instances; its railings and ladder only close, Ultra's the close-up's: no shadow)
  const L0 = Math.hypot(r[0] - p[0], r[1] - p[1]), ux = (r[0] - p[0]) / L0, uz = (r[1] - p[1]) / L0, nx = -uz, nz = ux;
  const W = Math.min(4.2, z - a - 1.4), t0 = (a + z) / 2 - W / 2 + (h - 0.5) * (z - a - W - 1.2), t1 = t0 + W, D = 1.1; if (W < 2.4) return; // (two windows wide, off the lot's middle)
  const col = PAINT.escape[Math.floor(h * 17.7 * PAINT.escape.length) % PAINT.escape.length], seed = b.seed, ly = 0;
  const put = (t, o, y, sx, sy, sz, rise = 0) => { // a box: centred at t along the wall, o out, its foot at y; sx along, sz out
    const x = p[0] + ux * t + nx * o - K.ox, z = p[1] + uz * t + nz * o - K.oz, i = K.n; // (about the instances' mesh's origin)
    K.add(x, y, z, ux, uz, sx, sy, sz, 0, C.TRIM, C.TRIM, seed, ly, col, col, Math.hypot(sx, sz) / 2 + 0.1, sy + Math.abs(rise));
    if (rise) { K.mx[i * 16 + 1] = rise; K.ex[i * 6 + 1] -= Math.abs(rise) / 2; K.ex[i * 6 + 4] += Math.abs(rise) / 2; } // (sheared: a flight's slope)
    RS.rEscBox++;
  };
  const y1 = yF + F2.gH + (F2.band || 0), fl0 = Math.ceil((y1 + 0.5 - yfV) / flV);
  const ys = []; for (let f = fl0; yfV + f * flV < eave - 1.5; f++) ys.push(yfV + f * flV - 0.05);
  if (ys.length < 2) return;
  const ultra = lv >= 3, fw = 0.75, rail = (f) => { K = K1; f(); K = K0; }; // (a flight's width: the balcony's outer part)
  ys.forEach((y, i) => {
    put((t0 + t1) / 2, D / 2, y - 0.08, W, 0.08, D); // the balcony's floor (grating)
    if (close) rail(() => { put((t0 + t1) / 2, D - 0.02, y + 0.95, W, 0.04, 0.04); for (const t of [t0 + 0.02, t1 - 0.02]) put(t, D / 2, y + 0.95, 0.04, 0.04, D); }); // its top rail along the front and the ends
    if (ultra) rail(() => { put((t0 + t1) / 2, D - 0.02, y + 0.45, W, 0.03, 0.03); for (const t of [t0 + 0.02, t1 - 0.02]) put(t, D - 0.02, y, 0.04, 0.97, 0.04); }); // (its mid rail, its corner posts)
    if (i + 1 < ys.length) { // the flight up to the next balcony, from one end to the other (alternating)
      const run = W - 0.9, dir = i % 2 ? -1 : 1, rise = ys[i + 1] - y;
      put((t0 + t1) / 2, D - fw / 2 - 0.05, y + rise / 2 - 0.1, run, 0.12, fw, dir * rise);
      if (ultra) rail(() => put((t0 + t1) / 2, D - 0.04, y + rise / 2 + 0.85, run, 0.04, 0.04, dir * rise)); // (its handrail)
    }
  });
  if (ultra) rail(() => { const y = ys[0], lh = Math.min(3.2, y - yF - 0.6), t = t1 - 0.5; for (const s of [-0.22, 0.22]) put(t + s, D - 0.35, y - lh, 0.05, lh, 0.05); for (let k = 1; k < 5; k++) put(t, D - 0.35, y - lh + (lh * k) / 5, 0.44, 0.03, 0.03); }); // the drop ladder
  RS.rEscape++;
}
// what relief() needs of a building, kept with its writer till its relief is made (realCity.js relStream; the city
// worker sends it back with the tile): its outline, heights, style and facades' few numbers
export function reliefDesc(b) {
  const { st, F2 } = b;
  return { ...b, P: b.P.map((p) => [p[0], p[1]]), cut: !!b.cut, raised: !!b.raised, part: !!b.part, street: b.street ? b.street.map(Boolean) : null,
    st: { cell: st.cell, col: st.col, bay: st.bay, glass: !!st.glass, row: !!st.row, prewar: !!st.prewar },
    F2: F2 ? { cornice: !!F2.cornice, shop: !!F2.shop, gH: F2.gH, band: F2.band, bandCol: F2.bandCol, endDoor: !!F2.endDoor } : null };
}

// A wall's storefronts (p -> r: the wall seen from outside, Lw long, nb bays of bw from bay u0: the facade program's
// shops, three bays each round a door, shop k bays 3k-1 .. 3k+1, buildings.js): a pier at each shop's edges (granite or
// painted cast iron), its sign board over the display window (a coloured panel, a lighter lettering strip), an awning
// over about half of them; level 3 a bulkhead under the windows
function storefront(M, p, r, Lw, nb, u0, bw, yF, gH, sh, lv, RS) {
  const yS0 = yF + gH * 0.8, yS1 = yF + gH - 0.04, yA = yF + gH * 0.76; // (sign board over the transom; awning from under it)
  const cuts = [0]; for (let k = Math.ceil((u0 + 1) / 3); 3 * k - 1 < u0 + nb; k++) { const t = (3 * k - 1 - u0) * bw; if (t > 0.5 && t < Lw - 0.5) cuts.push(t); } cuts.push(Lw);
  const pw = 0.2; // (a pier's half width)
  for (let i = 0; i < cuts.length; i++) {
    const t = cuts[i], s = sh(i), c = Math.min(Math.max(t, pw), Lw - pw);
    M.color(pick(PAINT.pier, sh(97))); wallBox(M, p, r, c - pw, c + pw, 0, 0.22, yF - 0.3, yS1 + 0.04, C.TRIM, { bottom: false });
    if (i === cuts.length - 1) break;
    const a = Math.min(cuts[i] + pw, Lw), z = Math.max(cuts[i + 1] - pw, 0), w = z - a; if (w < 1.2) continue;
    signBoard(M, p, r, a, z, yS0, yS1, s, RS);
    if (s < 0.5) awning(M, p, r, a + 0.05, z - 0.05, yA, sh(i + 41), RS);
    if (lv >= 3) { // bulkheads under the display windows, either side of the door (the shop's middle bay)
      M.rel(3); M.color(pick(PAINT.pier, sh(i + 7))); const dc = (3 * Math.round((u0 + (a + z) / 2 / bw) / 3) - u0 + 0.5) * bw, dw = 0.7;
      for (const [b0, b1] of [[a, dc - dw], [dc + dw, z]]) if (b1 - b0 > 0.6) { wallBox(M, p, r, b0, b1, 0, 0.12, yF - 0.2, yF + 0.6, C.TRIM, { bottom: false }); RS.rBulk++; }
      M.rel(2);
    }
  }
}
// a shop's sign board (a..b along the wall, y0..y1): a panel standing out from the fascia, a lettering strip on it. The
// signs system's hook: its wall (p -> r), span, height and colour are here
function signBoard(M, p, r, a, b, y0, y1, s, RS) {
  const col = pick(PAINT.sign, s), lc = pick(PAINT.letters, (s * 7.31) % 1);
  M.color(col); wallBox(M, p, r, a, b, 0, 0.3, y0, y1, C.TRIM);
  if (M.signs) { M.signs.push([p, r, a, b, y0, y1, s]); RS.rSign++; return; } // (the signs system's: a lettered face on the board, signs.js Signs.shop)
  const w = b - a, lw = w * (0.45 + 0.3 * ((s * 13.7) % 1)), lm = a + (w - lw) / 2, lh = (y1 - y0) * 0.42, ym = (y0 + y1) / 2;
  M.color(lc); wallBox(M, p, r, lm, lm + lw, 0.3, 0.32, ym - lh / 2, ym + lh / 2, C.TRIM, { top: false, bottom: false });
  RS.rSign++;
}
// an awning (a..b along the wall, from y down and out): its sloped canvas (both faces), the valance at its front, its
// sides (Viand's: 1.5 m out, the valance a quarter of its drop)
function awning(M, p, r, a, b, y, s, RS) {
  const L0 = Math.hypot(r[0] - p[0], r[1] - p[1]), ux = (r[0] - p[0]) / L0, uz = (r[1] - p[1]) / L0, nx = -uz, nz = ux;
  const at = (t, o, yy) => [p[0] + ux * t + nx * o, yy, p[1] + uz * t + nz * o], D = 1.3 + s * 0.4, drop = 0.75, v = 0.28;
  M.color(pick(PAINT.awning, s));
  const A0 = at(a, 0, y), B0 = at(b, 0, y), A1 = at(a, D, y - drop), B1 = at(b, D, y - drop);
  M.poly([A1, B1, B0, A0], C.TRIM); M.poly([A0, B0, B1, A1], C.TRIM); // (the canvas, over and under)
  const A2 = at(a, D, y - drop - v), B2 = at(b, D, y - drop - v);
  M.poly([A2, B2, B1, A1], C.TRIM); M.poly([B2, A2, A1, B1], C.TRIM); // (the valance, out and back)
  M.poly([A0, A2, A1], C.TRIM); M.poly([B0, B1, B2], C.TRIM); // (its sides)
  RS.rAwning++;
}

// A cell's relief job (the city worker's 'rel', cityWork.js; on the page without one): j { x, z (its writer's centre),
// rd (its buildings' descriptors), lvs (each one's levels: 1, or its sub-cell's 2 or 3 near the camera), fe (fire
// escapes, water tower stands wanted), signs (the shops' boards wanted) }; MeshW, FurnK: cityBuild.js's writers (passed
// in: cityBuild.js imports this file). Out: the mesh's arrays as drawn (positions, normals, uv, colours, atl; indices by
// level: re), its bounds (sph, occL: occlusion.js), each building's run [index in rd, first vertex, count], the
// shops' boards, the fire escapes' instances; tr, the buffers to transfer
export function reliefJob(j, RS, MeshW, FurnK) {
  const mk = () => Object.assign(new FurnK('box'), { ox: j.x, oz: j.z }), M = new MeshW(j.x, j.z, 1024), K = j.fe ? mk() : null, K3 = j.fe ? mk() : null;
  if (j.signs) M.signs = []; M.fe = K; M.fe3 = K3; M.detLv = j.max || 3; // (max: the tier's nearest level)
  const at = [];
  for (let i = 0; i < j.rd.length; i++) { const v0 = M.n; relief(M, j.rd[i], j.lvs[i], RS, 1); if (M.n > v0) at.push(i, v0, M.n - v0); }
  const n = M.n, tr = [];
  const rn = M.rn || [0, 0, 0], ni = rn[0] + rn[1] + rn[2], I = n > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), re = [0, 0, 0, 0];
  let o = 0; for (let k = 0; k < 3; k++) { if (rn[k]) { I.set(M.rx[k].subarray(0, rn[k]), o); o += rn[k]; } re[k + 1] = o; }
  const pos = M.pos.slice(0, n * 3);
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity; // (realCity.js sphereOf's numbers)
  for (let i = 0; i < n * 3; i += 3) { const x = pos[i], y = pos[i + 1], z = pos[i + 2]; if (x < x0) x0 = x; if (y < y0) y0 = y; if (z < z0) z0 = z; if (x > x1) x1 = x; if (y > y1) y1 = y; if (z > z1) z1 = z; }
  const cx = n ? (x0 + x1) * 0.5 : 0, cy = n ? (y0 + y1) * 0.5 : 0, cz = n ? (z0 + z1) * 0.5 : 0; let m = 0;
  for (let i = 0; i < n * 3; i += 3) { const dx = cx - pos[i], dy = cy - pos[i + 1], dz = cz - pos[i + 2]; m = Math.max(m, dx * dx + dy * dy + dz * dz); }
  const ob = { userData: {} }; if (ni) binBounds(ob, pos, I, ni, 4);
  const out = { n, pos, nor: M.nor.slice(0, n * 3), uv: M.uv.slice(0, n * 2), col: M.col.slice(0, n * 3), atl: M.atl.slice(0, n * 4), idx: I, re, sph: [cx, cy, cz, Math.sqrt(m)], occL: ob.userData.occL || null, at, signs: M.signs || null, fe: null };
  tr.push(out.pos.buffer, out.nor.buffer, out.uv.buffer, out.col.buffer, out.atl.buffer, I.buffer);
  if (K && K.n + K3.n) { // (the close-up's instances after the street's: n2, what the shadow maps draw)
    const n2 = K.n, k = n2 + K3.n;
    const two = (f, s) => { const o = new K[f].constructor(k * s); o.set(K[f].subarray(0, n2 * s)); o.set(K3[f].subarray(0, K3.n * s), n2 * s); return o; };
    out.fe = { n: k, n2, mx: two('mx', 16), fi: two('fi', 4), ca: two('ca', 3), cb: two('cb', 3), fl: two('fl', 1), ex: two('ex', 6) };
    tr.push(out.fe.mx.buffer, out.fe.fi.buffer, out.fe.ca.buffer, out.fe.cb.buffer, out.fe.fl.buffer, out.fe.ex.buffer);
  }
  return [out, tr];
}
