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

const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }; // (cityBuild.js hash)
const pick = (a, h) => a[Math.floor(h * a.length) % a.length];
const L = (a) => a.map(linHex); // (sRGB as the photos show it -> MeshW's linear bytes)

// paints (sRGB, from the photos)
const PAINT = {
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
// it), top, kind, o (its record: the seed) }, up to level lv (1..3)
export function relief(M, b, lv, RS) {
  const { P, st, F2, street, yFloor, eave, wTop, parapet, yfV, flV, o } = b;
  if (!lv || P.length < 3 || P.length > 64) return;
  M.seed = b.seed; M.yg = b.yg; // (its building's: the shader's per-building variation, the heights above its floor)
  const hh = (k) => hash(o, 700 + k), mt = mitres(P), top0 = M.top; M.top = 0;
  const masonry = !st.glass && st.cell !== C.APT && st.cell !== C.WIN_TALL && st.cell !== C.CONCRETE && st.cell !== C.METAL && st.cell !== C.GARAGE;
  const plain = { [C.LIME_WIN]: C.LIME, [C.BROWN_WIN]: C.LIME, [C.BRICK_WIN]: C.BRICK, [C.APT]: C.CONCRETE, [C.WIN_TALL]: C.CONCRETE, [C.GLASS]: C.METAL, [C.BRICK]: C.BRICK, [C.CONCRETE]: C.CONCRETE, [C.METAL]: C.METAL, [C.LIME]: C.LIME }[st.cell] ?? C.CONCRETE;
  // the cornice's style
  const cor = F2?.cornice ? (st.row ? 'row' : st.prewar ? 'stone' : 'tenement') : null;
  // ---- level 1: the roofline
  if (parapet > 0) {
    M.rel(1);
    const t = st.glass ? 0.25 : 0.32; // (the parapet's thickness: a brick and a half, a glass tower's metal-clad wall)
    if (cor) {
      const C0 = CORNICE[cor], big = cor === 'stone' && b.top < 30 ? 0.7 : 1; // (a pre-war walk-up's stone cornice smaller than a tower's)
      const prof = C0.prof.map(([oo, dy]) => [oo * big, wTop + dy * big]);
      const copper = cor === 'stone' && hh(2) < 0.3 && b.top > 25;
      const col = cor === 'row' ? pick(PAINT.row, hh(1)) : cor === 'tenement' ? pick(PAINT.tenement, hh(1)) : copper ? pick(PAINT.copper, hh(1)) : hh(2) < 0.42 ? pick(PAINT.terra, hh(1)) : pick(PAINT.stone, hh(1));
      M.color(col); sweep(M, P, mt, null, [...prof, [-t, wTop]], cor === 'stone' && !copper ? C.LIME : C.TRIM);
      M.color(st.col); sweep(M, P, mt, null, [[-t, wTop], [-t, eave]], plain, 3);
      RS.rCornice++;
      // level 3: its brackets (on the street fronts), under the soffit, against the frieze
      if (lv >= 3 && street && wTop - yFloor < 40) { // (on a walk-up or a mid-rise: seen from the street; a tower's are too high to tell)
        const br = C0.br, fo = prof[2][0], yb = prof[2][1]; M.rel(3); M.color(col);
        for (let k = 0; k < P.length; k++) {
          if (!street[k]) continue;
          const a = P[(k + 1) % P.length], c = P[k], Lw = Math.hypot(c[0] - a[0], c[1] - a[1]), nb = Math.floor(Lw / (br.gap * big)); if (nb < 2) continue; // (a -> c: the wall seen from outside)
          for (let j = 0; j <= nb; j++) { const tt = (Lw * (j + 0.5)) / (nb + 1); wallBox(M, a, c, tt - br.w / 2 * big, tt + br.w / 2 * big, fo, br.o * big, yb - br.h * big, yb, C.TRIM, { top: false }); RS.rBracket++; }
        }
        M.rel(1);
      }
    } else {
      // plain coping: stone over brick or concrete, a metal cap on glass
      const col = st.glass ? pick(PAINT.metal, hh(1)) : pick(PAINT.coping, hh(1)), cap = st.glass ? 0.04 : 0.06, ch = st.glass ? 0.3 : 0.18;
      M.color(col); sweep(M, P, mt, null, [[cap, wTop - ch], [cap, wTop], [-t, wTop]], st.glass ? C.METAL : C.LIME);
      M.color(st.col); sweep(M, P, mt, null, [[-t, wTop], [-t, eave]], plain, 3);
    }
    RS.rParapet++;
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
      for (let k = 0; k < n; k++) {
        if (!street[k]) continue;
        const p = P[(k + 1) % n], r = P[k], Lw = Math.hypot(r[0] - p[0], r[1] - p[1]); if (Lw < 4) continue; // (p -> r: the wall seen from outside, as cityBuild.js ring() writes it)
        const nb = Math.max(1, Math.round(Lw / st.bay)), u0 = F2.endDoor ? 0 : -Math.floor(nb / 2), bw = Lw / nb;
        if (F2.shop) storefront(M, p, r, Lw, nb, u0, bw, yFloor, F2.gH, (sk) => hash(o * 31 + sk, 911), lv, RS);
        else if (st.glass && F2.gH >= 4) { // a glass tower's lobby: a canopy over its door (bay 0)
          const tc = (0.5 - u0) * bw, w = Math.min(7, Lw - 2); if (w < 3) continue;
          M.color(pick(PAINT.canopy, hh(5))); wallBox(M, p, r, Math.max(0.5, tc - w / 2), Math.min(Lw - 0.5, tc + w / 2), 0, 2.6, yFloor + Math.min(F2.gH - 0.6, 4.2), yFloor + Math.min(F2.gH - 0.6, 4.2) + 0.35, C.TRIM);
          RS.rCanopy++;
        }
      }
    }
    // level 3: sill courses on a pre-war masonry building's street fronts, a floor apart (the lowest 30 m: what the street sees)
    if (lv >= 3 && masonry && st.prewar && street && flV > 2.4) {
      M.rel(3); M.color(F2.bandCol ?? st.col);
      const y0 = yFloor + F2.gH + F2.band + 1, edges = street;
      for (let y = Math.ceil((y0 - yfV) / flV) * flV + yfV + 0.05; y < eave - 1.5 && y < yFloor + 30; y += flV) sweep(M, P, mt, edges, [[0, y - 0.1], [0.09, y - 0.1], [0.09, y], [0, y + 0.06]], C.LIME), RS.rSill++;
    }
  }
  M.rel(0); M.top = top0;
}
// what relief() needs of a building, kept with its writer till its relief is made (realCity.js relStream; the city
// worker sends it back with the tile): its outline, heights, style and facades' few numbers
export function reliefDesc(b) {
  const { st, F2 } = b;
  return { ...b, P: b.P.map((p) => [p[0], p[1]]), cut: !!b.cut, raised: !!b.raised, street: b.street ? b.street.map(Boolean) : null,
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
