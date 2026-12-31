// Paints the building walls' atlas: a cell a kind of wall, roof or paving, photographs (mat_*.jpg here: 5 x 4 tiles of 512 px, each 3 m square, tools/towns/bake_materials.py)
// with windows, doors, shutters and signs drawn over them. In a browser (walls.py), never in the game, which loads what's stored: assets/walls/ (src/buildings.js buildingAtlas).
import { C, NCELL } from '/src/facades.js';
import { COLS, ROWS, PAD, WINDOW_RECTS as WIN, AVG_ROWS } from '/src/buildings.js';

const MAT = { plaster: 0, stucco: 1, chalet: 2, clap: 3, barn: 4, timber: 5, brick: 6, stone: 7, clay: 8, slate: 9, darktile: 10, metal: 11, thatch: 12, cobble: 13, pavers: 14, gravel: 15, asphalt: 16, lawn: 17, concrete: 18, ashlar: 19 };
export const PHOTOS = ['color', 'normal', 'rough'].map((k) => `/tools/bake/walls/mat_${k}.jpg`);

// Each cell's averages (#564: the window grid shimmered at distance at every tier; the shader blends a cell under ~2 px a
// bay to these). Two bands (floor lines far away): row 0 the rows outside the cell's window rect (WIN: the spandrel,
// all of a cell without one), row 2 the rows inside it (the window band; row 0's copy for a cell without one). Each:
// its wall's colour (linear, the opaque texels that aren't window, weighted by how much they're not) and, in alpha, its
// window share and its wall's tint share at 4 bits each (window * 16 + tint, 0..15 each). Row 1: the whole cell's
// wall roughness. Read from the pixels the gutter pass already has (no extra readback).
const SRGB_LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
function cellAverages(col, dat, W, CELL, pad, cc) {
  const out = new Uint8Array(NCELL * 4 * AVG_ROWS), few = Math.max(1, Math.round(cc / 48)), b8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let cell = 0; cell < NCELL; cell++) {
    const x0 = (cell % COLS) * CELL + pad, y0 = Math.floor(cell / COLS) * CELL + pad, wr = WIN[cell]?.r, st = [C.WOOD, C.WOOD_WIN, C.WOOD_DOOR, C.RAIL_WOOD].includes(cell) ? 1 : few; // (every dot of boards: their seams lie as evenly as the dots that are read, and at Ultra on the same ones)
    const A = [0, 1].map(() => ({ r: 0, g: 0, b: 0, k: 0, win: 0, tint: 0, n: 0 })); let rough = 0, kr = 0;
    for (let y = y0; y < y0 + cc; y += st) {
      const v = 1 - (y - y0 + 0.5) / cc, a = A[wr && v >= wr[1] && v < wr[3] ? 1 : 0]; // (v up, as the shader's fu.y)
      for (let x = x0; x < x0 + cc; x += st) {
        const i = (y * W + x) * 4, w = dat[i] / 255, kk = (col[i + 3] / 255) * (1 - w);
        a.r += SRGB_LIN[col[i]] * kk; a.g += SRGB_LIN[col[i + 1]] * kk; a.b += SRGB_LIN[col[i + 2]] * kk; a.k += kk;
        a.tint += dat[i + 1] / 255 * kk; rough += dat[i + 2] / 255 * kk; kr += kk; a.win += w; a.n++;
      }
    }
    if (!A[1].n) A[1] = A[0]; if (!A[0].n) A[0] = A[1];
    for (const [row, a] of [[0, A[0]], [2, A[1]]]) {
      const o = (row * NCELL + cell) * 4, kd = a.k || 1;
      out[o] = b8(a.r / kd); out[o + 1] = b8(a.g / kd); out[o + 2] = b8(a.b / kd);
      out[o + 3] = Math.round((a.win / a.n) * 15) * 16 + Math.round((a.k ? a.tint / kd : 0) * 15);
    }
    out[NCELL * 4 + cell * 4] = b8(kr ? rough / kr : 0.85);
  }
  return out;
}

export function paintAtlas(CELL, matImgs) {
  // each slot = a content square plus a wrapped gutter (PAD of the slot on every side), so mip-mapping never
  // bleeds a neighbouring cell's colours into this one
  const W = CELL * COLS, H = CELL * ROWS, pad = Math.round(CELL * PAD), cc = CELL - 2 * pad, s = cc / 128;
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const cv = mk(), dv = mk(), nv = mk(), hv = mk();
  /* (every one of them read back: painted in memory, not on the GPU, whose readback was half of the atlas's time) */
  const g = cv.getContext('2d', { willReadFrequently: true }), d = dv.getContext('2d', { willReadFrequently: true }), n = nv.getContext('2d', { willReadFrequently: true }), h = hv.getContext('2d', { willReadFrequently: true });
  d.fillStyle = 'rgb(0,0,217)'; d.fillRect(0, 0, W, H);
  n.fillStyle = 'rgb(128,128,255)'; n.fillRect(0, 0, W, H);
  // roughness sheet tinted into the blue channel once
  const [, , rIm] = matImgs, roughBlue = document.createElement('canvas'); roughBlue.width = rIm.naturalWidth; roughBlue.height = rIm.naturalHeight;
  const rb = roughBlue.getContext('2d', { willReadFrequently: true }); rb.drawImage(rIm, 0, 0); rb.globalCompositeOperation = 'multiply'; rb.fillStyle = '#0000ff'; rb.fillRect(0, 0, roughBlue.width, roughBlue.height);
  let rnd = 12345; const R = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
  let cellNo = 0;
  const at = (cell) => {
    cellNo = cell; const ox = (cell % COLS) * CELL + pad, oy = Math.floor(cell / COLS) * CELL + pad;
    for (const c of [g, d, h]) { c.setTransform(s, 0, 0, s, ox, oy); }
    n.setTransform(s, 0, 0, s, ox, oy);
    for (const c of [g, d, h, n]) { c.save(); c.beginPath(); c.rect(0, 0, 128, 128); c.clip(); }
  };
  const done = () => { for (const c of [g, d, h, n]) c.restore(); };
  const dat = (win, tint, rough) => `rgb(${Math.round(win * 255)},${Math.round(tint * 255)},${Math.round(rough * 255)})`;
  const hz = (z) => `rgb(${z},${z},${z})`;
  // photo material base for the current cell
  const base = (mat, tint, { rough = null, flip = false } = {}) => {
    const sx = (mat % 5) * 512, sy = Math.floor(mat / 5) * 512;
    if (flip) { for (const c of [g, n]) { c.save(); c.translate(128, 0); c.scale(-1, 1); } }
    g.drawImage(matImgs[0], sx + 2, sy + 2, 508, 508, 0, 0, 128, 128); // inset: smoothing must not pull in the next tile
    n.drawImage(matImgs[1], sx + 2, sy + 2, 508, 508, 0, 0, 128, 128);
    if (flip) { g.restore(); n.restore(); }
    d.fillStyle = dat(0, tint, 0); d.fillRect(0, 0, 128, 128);
    if (rough == null) { d.globalCompositeOperation = 'lighter'; d.drawImage(roughBlue, sx + 2, sy + 2, 508, 508, 0, 0, 128, 128); d.globalCompositeOperation = 'source-over'; }
    else { d.fillStyle = dat(0, tint, rough); d.fillRect(0, 0, 128, 128); }
  };
  // a painted rect: colour, data (window / tint / roughness) and optionally a relief height (128 = wall plane)
  const P = (x, y, w, hh, col, { tint = 0, win = 0, rough = 0.7, z = null } = {}) => {
    g.fillStyle = col; g.fillRect(x, y, w, hh);
    d.fillStyle = dat(win, tint, rough); d.fillRect(x, y, w, hh);
    if (z != null) { h.fillStyle = hz(z); h.fillRect(x, y, w, hh); }
  };
  const Z = (x, y, w, hh, z) => { h.fillStyle = hz(z); h.fillRect(x, y, w, hh); };
  const grad = (x, y, w, hh, c0, c1, o = {}) => { const gr = g.createLinearGradient(0, y, 0, y + hh); gr.addColorStop(0, c0); gr.addColorStop(1, c1); P(x, y, w, hh, gr, o); };
  const glass = (x, y, w, hh) => grad(x, y, w, hh, '#3d4c58', '#1a232b', { win: 1, rough: 0.05, z: 104 });
  // window: frame (at the glass plane, the reveal is traced by the shader), mullions, a sill below
  const window_ = (x, y, w, hh, { frame = '#f2f0ea', cross = true, sill = '#bdb8ae', transom = 0.36 } = {}) => {
    P(x - 3, y - 3, w + 6, hh + 6, frame, { z: 112, rough: 0.5 }); glass(x, y, w, hh);
    if (cross) { P(x + w / 2 - 1.5, y, 3, hh, frame, { z: 114, rough: 0.5 }); P(x, y + hh * transom, w, 3, frame, { z: 114, rough: 0.5 }); }
    if (sill) { P(x - 6, y + hh + 3, w + 12, 5, sill, { z: 168, rough: 0.6 }); Z(x - 6, y + hh + 7, w + 12, 1, 140); }
    // rain streaks from the sill corners
    g.save(); g.globalAlpha = 0.07; g.fillStyle = '#2a2018'; for (const sx of [x - 4, x + w + 2]) for (let k = 0; k < 3; k++) g.fillRect(sx + R() * 3, y + hh + 8, 1.2 + R(), 14 + R() * 26); g.restore();
  };
  const louvres = (x, y, w, hh, col, z = 150) => { P(x, y, w, hh, col, { z, rough: 0.6 }); for (let k = y + 3; k < y + hh - 2; k += 4) { g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(x + 1.5, k, w - 3, 1.4); Z(x + 1.5, k, w - 3, 1.4, z - 14); } P(x, y, w, 2, col, { z: z + 4 }); P(x, y + hh - 2, w, 2, col, { z: z + 4 }); };
  const shutters = (x, y, w, hh, col) => { const sw = w * 0.46; for (const sx of [x - 4 - sw, x + w + 4]) louvres(sx, y - 3, sw, hh + 6, col); };
  const flowerBox = (x, y, w) => {
    P(x, y, w, 9, '#5a3a1e', { z: 190, rough: 0.8 });
    for (let k = 0; k < w / 3.2; k++) { const c = ['#d0283c', '#e8405a', '#c81e30', '#f05a78', '#e8e0e0'][Math.floor(R() * 5)]; g.fillStyle = c; h.fillStyle = hz(200); for (const cc of [g, h]) { cc.beginPath(); cc.arc(x + 2 + k * 3.2 + R() * 2, y - 1 - R() * 6, 2.4 + R() * 1.4, 0, 7); cc.fill(); } }
    for (let k = 0; k < w / 2.5; k++) { g.fillStyle = ['#3e6a2a', '#2e5a22', '#4e7a32'][k % 3]; g.beginPath(); g.ellipse(x + 1 + k * 2.5, y - 1, 2, 3.2, R(), 0, 7); g.fill(); }
    // trailing geraniums
    for (let k = 0; k < w / 6; k++) { const xx = x + 2 + k * 6 + R() * 3; for (let j = 0; j < 4; j++) { g.fillStyle = j % 2 ? '#3e6a2a' : '#d0283c'; g.beginPath(); g.arc(xx + R() * 2, y + 9 + j * 3, 1.8, 0, 7); g.fill(); } }
  };
  const door = (x, y, w, hh, col, { frame = '#d8d4cc', glassTop = true, panels = true } = {}) => {
    P(x - 4, y - 4, w + 8, hh + 4, frame, { z: 150 }); P(x, y, w, hh, col, { z: 110, rough: 0.55 });
    if (panels) for (const [py, ph] of [[y + 8, hh * 0.3], [y + hh * 0.48, hh * 0.42]]) { P(x + 5, py, w / 2 - 7, ph, col, { z: 100 }); P(x + w / 2 + 2, py, w / 2 - 7, ph, col, { z: 100 }); g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x + 5, py, w / 2 - 7, 1.5); g.fillRect(x + w / 2 + 2, py, w / 2 - 7, 1.5); }
    if (glassTop) glass(x + 6, y + 6, w - 12, hh * 0.22);
    P(x + w - 9, y + hh * 0.55, 3, 3, '#c8b070', { z: 140, rough: 0.3 });
    P(x - 8, y + hh, w + 16, 128 - y - hh, '#a8a49c', { z: 150, rough: 0.8 }); // step
  };

  // ---- walls ----
  at(C.PLAIN); base(MAT.plaster, 1); done();
  for (const [cell, sh] of [[C.WIN_GREEN, '#3f6a3c'], [C.WIN_BLUE, '#2f6fa8'], [C.WIN, null]]) { at(cell); base(MAT.plaster, 1); window_(44, 30, 40, 56); if (sh) shutters(44, 30, 40, 56, sh); done(); }
  at(C.WIN_TALL); base(MAT.plaster, 1); window_(47, 17, 34, 90, { transom: 0.22 }); shutters(47, 17, 34, 90, '#4f7f9a'); P(40, 104, 48, 3, '#2a2a2a', { z: 190, rough: 0.4 }); for (let k = 42; k < 88; k += 5) P(k, 90, 1.5, 15, '#2a2a2a', { z: 190, rough: 0.4 }); done();
  at(C.DOOR); base(MAT.plaster, 1); door(42, 26, 44, 102, '#6b4529'); P(36, 16, 56, 6, '#b8b4ac', { z: 170 }); done();
  // chalet timber: horizontal boards, window with flower box; a pair of small windows with red/white shutters
  // (#891) the photograph's boards evened out to a pale grey of their own grain, all of its colour the building's: Lauterbrunnen's timber is anything from
  // nearly black through brown and honey to silver grey (kern/village.h WOODS)
  const chaletWood = () => {
    base(MAT.chalet, 1); const x0 = (cellNo % COLS) * CELL + pad, y0 = Math.floor(cellNo / COLS) * CELL + pad, im = g.getImageData(x0, y0, cc, cc), q = im.data; let m = 0, dev = 0; const l = new Float32Array(cc * cc);
    for (let i = 0; i < l.length; i++) { l[i] = q[i * 4] * 0.3 + q[i * 4 + 1] * 0.59 + q[i * 4 + 2] * 0.11; m += l[i]; } m /= l.length; for (const v of l) dev += (v - m) ** 2; dev = Math.sqrt(dev / l.length) || 1;
    for (let i = 0; i < l.length; i++) { const v = Math.max(40, Math.min(250, 172 + (l[i] - m) / dev * 19)) * (Math.floor(Math.floor(i / cc) * 128 / cc) % 8 ? 1 : 0.62); q[i * 4] = v; q[i * 4 + 1] = v * 0.985; q[i * 4 + 2] = v * 0.965; } g.putImageData(im, x0, y0);
  };
  at(C.WOOD); chaletWood(); done();
  at(C.WOOD_WIN); chaletWood(); window_(42, 26, 44, 52, { frame: '#efe8da', sill: null }); flowerBox(36, 87, 56); done();
  at(C.WOOD_DOOR); chaletWood(); door(40, 22, 48, 106, '#5a3a20', { frame: '#7a5a3a' }); P(34, 12, 60, 8, '#4a3020', { z: 170 }); done();
  // natural wood from the pale painted-board photo: its hue and saturation replaced by a wood colour (the luminance kept),
  // so the building's tint can make it any timber from pale to brown
  const woodWash = (mat, col, a) => { base(mat, 1); g.save(); g.globalCompositeOperation = 'color'; g.globalAlpha = a; g.fillStyle = col; g.fillRect(0, 0, 128, 128); g.restore(); };
  // light timber (Bora Bora's bungalows and island houses): pale boards, a plain window in a dark wood frame, no flower box
  at(C.TIMBER_WIN); woodWash(MAT.clap, '#b08a5a', 1); g.save(); g.globalAlpha = 0.1; for (let k = 0; k < 40; k++) { g.fillStyle = R() < 0.5 ? '#5a3a1a' : '#fff4dc'; g.fillRect(0, R() * 128, 128, 0.8 + R()); } g.restore();
  P(37, 23, 54, 62, '#7a5a3a', { z: 150, rough: 0.7 }); window_(41, 27, 46, 54, { frame: '#6a4a2e', sill: null }); done();
  // round logs (Grand Canyon cabins and lodges): rounded courses with dark chinking between, tinted per building
  const logs = () => { woodWash(MAT.plaster, '#a07a50', 0.9); g.save(); g.globalAlpha = 0.12; for (let k = 0; k < 90; k++) { g.fillStyle = R() < 0.5 ? '#3a2410' : '#fff0d8'; g.fillRect(R() * 128 - 20, R() * 128, 10 + R() * 40, 0.8); } g.restore(); for (let y = 0; y < 128; y += 16) { for (const [dy, hh, a, z] of [[0, 3, 0.2, 140], [3, 4, 0, 158], [7, 5, -0.08, 150], [12, 2.5, -0.2, 132], [14.5, 1.5, -0.45, 104]]) { g.save(); g.globalAlpha = Math.abs(a); g.fillStyle = a > 0 ? '#fff0d8' : '#1a1008'; g.fillRect(0, y + dy, 128, hh); g.restore(); Z(0, y + dy, 128, hh, z); } } };
  at(C.LOG); logs(); done();
  at(C.LOG_WIN); logs(); P(35, 23, 58, 62, '#4a3220', { z: 165, rough: 0.8 }); window_(41, 29, 46, 50, { frame: '#e6dcc4', sill: null }); done();
  // a chalet's ground floor: whitewashed masonry (barely tinted: the timber colour above is the building's), a small deep window in a stone surround
  at(C.MASONRY_WIN); base(MAT.plaster, 0.12); P(42, 30, 44, 52, '#d6d0c2', { tint: 0.12, z: 146, rough: 0.8 }); window_(47, 35, 34, 42, { frame: '#f4f0e6', sill: '#c8c2b4' }); done();
  // motel room off an outdoor walkway: stucco, a panelled door and a picture window
  at(C.MOTEL_DOOR); base(MAT.stucco, 1); door(14, 30, 36, 98, '#6a4a30', { frame: '#e8e0d0', glassTop: false }); P(60, 32, 60, 56, '#e8e0d0', { z: 150 }); window_(67, 37, 46, 42, { frame: '#ece6da', cross: false, sill: null }); P(54, 40, 3, 6, '#f0d890', { z: 170, rough: 0.3 }); done();
  at(C.STONE); base(MAT.stone, 0.25); done();
  at(C.STONE_WIN); base(MAT.stone, 0.25); P(44, 34, 40, 4, '#9a968c', { z: 160 }); window_(48, 40, 32, 40, { frame: '#e8e2d6' }); done();
  // cut stone (pre-war limestone, brownstone; all tinted per building): a string course at the floor line, tall
  // one-over-one sash windows; flat lintels with a keystone on limestone, a hood on corbels on brownstone
  const sash = (x, y, w, hh, frame, sill) => { window_(x, y, w, hh, { frame, cross: false, sill }); P(x, y + hh * 0.5 - 1.5, w, 3, frame, { z: 114, rough: 0.5 }); };
  const st = { tint: 1, rough: 0.75 };
  at(C.LIME); base(MAT.ashlar, 1); P(0, 123, 128, 5, '#f4f2ee', { ...st, z: 150 }); done();
  at(C.LIME_WIN); base(MAT.ashlar, 1); P(0, 123, 128, 5, '#f4f2ee', { ...st, z: 150 }); sash(46, 18, 36, 82, '#ece8e0', '#f2f0ea');
  P(39, 6, 50, 8, '#f6f4f0', { ...st, z: 162 }); P(59, 3, 10, 12, '#fbfaf8', { ...st, z: 172 }); Z(39, 13, 50, 1, 140); done();
  at(C.BROWN_WIN); base(MAT.ashlar, 1); P(0, 123, 128, 5, '#e8e4de', { ...st, z: 150 }); sash(47, 22, 34, 78, '#2e2a26', '#ece8e2');
  P(36, 6, 56, 6, '#f8f6f2', { ...st, z: 180 }); P(38, 12, 52, 5, '#ece8e2', { ...st, z: 168 }); for (const x of [38, 84]) P(x, 17, 6, 7, '#e4e0da', { ...st, z: 160 }); done();
  // adobe / pueblo revival: deep-set windows with timber lintels, turquoise doors
  const adobe = () => { base(MAT.stucco, 1); g.save(); g.globalAlpha = 0.18; g.fillStyle = '#a07850'; g.fillRect(0, 0, 128, 128); g.restore(); };
  at(C.ADOBE); adobe(); done();
  at(C.ADOBE_WIN); adobe(); window_(50, 44, 28, 36, { frame: '#5a4636', sill: '#c8b8a0', cross: false }); P(40, 32, 48, 7, '#6a4428', { z: 175, rough: 0.9 }); done();
  at(C.ADOBE_WIN2); adobe(); window_(44, 34, 40, 48, { frame: '#2f7f86' }); P(36, 24, 56, 7, '#6a4428', { z: 175, rough: 0.9 }); done();
  at(C.ADOBE_DOOR); adobe(); door(44, 36, 40, 92, '#2f7f86', { frame: '#5a4636', glassTop: false }); P(36, 26, 56, 8, '#6a4428', { z: 175 }); done();
  // apartment / hotel / office
  at(C.APT); base(MAT.plaster, 1); P(0, 122, 128, 6, '#c9c6c0', { tint: 0.5, z: 150 }); window_(28, 24, 72, 70, { frame: '#e2e0da', cross: false }); P(62, 24, 4, 70, '#e2e0da', { z: 114 }); done();
  at(C.BALCONY); base(MAT.plaster, 1); window_(26, 14, 76, 90, { frame: '#ececea', cross: false, sill: null }); P(62, 14, 4, 90, '#ececea', { z: 114 }); P(0, 110, 128, 18, '#d8d6d0', { tint: 0.4, z: 150 }); done();
  at(C.GLASS); P(0, 0, 128, 128, '#5a6068', { rough: 0.3, z: 140 }); grad(0, 16, 128, 112, '#3e5466', '#1c2a36', { win: 1, rough: 0.04, z: 120 }); P(0, 0, 128, 16, '#8a9096', { tint: 0.3, z: 140 }); for (let k = 0; k < 128; k += 32) P(k, 0, 3, 128, '#9aa0a6', { z: 136, rough: 0.3 }); P(0, 70, 128, 3, '#9aa0a6', { z: 136, rough: 0.3 }); done();
  // brick: the photograph over its own mean colour, so a building's tint is its brick's colour (red, brown, buff, white), and what's left is how one brick differs from the next and the mortar
  const BRICK_MEAN = [0.268, 0.164, 0.118], BRICK_SHADE = 0.45, inv = (v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
  const brick = () => {
    base(MAT.brick, 1); const ox = (cellNo % COLS) * CELL + pad, oy = Math.floor(cellNo / COLS) * CELL + pad, im = g.getImageData(ox, oy, cc, cc), a = im.data;
    for (let i = 0; i < a.length; i += 4) {
      const v = [0, 1, 2].map((c) => SRGB_LIN[a[i + c]] / BRICK_MEAN[c]), m = (v[0] + v[1] + v[2]) / 3;
      for (let c = 0; c < 3; c++) a[i + c] = inv(Math.min(1, BRICK_SHADE * (m + (v[c] - m) * 0.4)));
    }
    g.putImageData(im, ox, oy);
  };
  at(C.BRICK); brick(); done();
  at(C.BRICK_WIN); brick(); window_(36, 28, 56, 62, { frame: '#b9b2a6', sill: null }); P(30, 93, 68, 5, '#d8d0c4', { tint: 0.5, z: 168, rough: 0.6 }); Z(30, 97, 68, 1, 140); P(32, 20, 64, 6, '#d0c8bc', { tint: 0.5, z: 165 }); done(); // (its trim partly in the brick's colour: white, it washed the wall out from afar)
  // ---- New York after its first towers, and its lofts (kern/cityBuild.h: which building has which)
  // an air conditioner through the wall under a window, its louvred grille
  const ac = (x, y) => { P(x, y, 19, 10, '#8a8a86', { z: 142, rough: 0.6 }); for (let k = 2; k < 10; k += 2.4) { g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(x + 1, y + k, 17, 1); } };
  // wide steel or aluminium windows, low and long: a fixed pane between two that open
  const wide = (x, y, w, hh, frame) => { P(x - 2, y - 2, w + 4, hh + 4, frame, { z: 116, rough: 0.45 }); glass(x, y, w, hh); for (const k of [0.27, 0.73]) P(x + w * k - 1.25, y, 2.5, hh, frame, { z: 118, rough: 0.45 }); };
  // the glazed white brick flats of the 1950s and 60s: a smooth bright skin, its joints grey, a thin sill
  at(C.WHITE_WIN); P(0, 0, 128, 128, '#f1f1ee', { tint: 1, rough: 0.28 });
  for (let y = 0, r = 0; y < 128; y += 128 / 40, r++) { g.fillStyle = 'rgba(90,92,96,0.26)'; g.fillRect(0, y, 128, 0.6); for (let x = (r & 1) * 128 / 30; x < 128; x += 128 / 15) { const v = R(); g.fillStyle = v < 0.5 ? `rgba(70,76,84,${0.02 + v * 0.1})` : `rgba(255,255,255,${(v - 0.5) * 0.5})`; g.fillRect(x, y, 128 / 15, 3.2); g.fillStyle = 'rgba(90,92,96,0.26)'; g.fillRect(x, y, 0.6, 3.2); } }
  wide(22, 28, 84, 54, '#c9ccce'); P(18, 84, 92, 3, '#dcdcd8', { tint: 0.6, z: 158, rough: 0.5 }); ac(26, 93); done();
  // plain brick flats of the same years: the same wide windows in a flat wall, no stone but the sill
  at(C.POST_WIN); brick(); wide(20, 30, 88, 52, '#a9a8a2'); P(16, 84, 96, 3, '#b8b0a4', { tint: 0.6, z: 158, rough: 0.6 }); ac(54, 92); done();
  // cast iron: a tall window under a flat arch between two half columns, their capitals and feet, a moulded cornice at every floor
  at(C.IRON_WIN); const irn = { tint: 1, rough: 0.5 }; P(0, 0, 128, 128, '#dcdad4', { ...irn, z: 128 });
  P(23, 17, 82, 97, '#c4c2bc', { ...irn, z: 112 }); P(27, 21, 74, 90, '#d4d2cc', { ...irn, z: 104 }); glass(30, 24, 68, 86); P(62.5, 24, 3, 86, '#d4d2cc', { ...irn, z: 110 }); P(30, 66, 68, 3, '#d4d2cc', { ...irn, z: 110 });
  for (const x of [-9, 110]) { for (const [dx, w, z, c] of [[0, 27, 150, '#d6d4ce'], [3, 21, 176, '#e6e4de'], [8, 11, 196, '#f2f0ea']]) P(x + dx, 18, w, 98, c, { ...irn, z }); P(x - 2, 14, 31, 7, '#f0eee8', { ...irn, z: 204 }); P(x - 1, 21, 29, 2, '#a8a6a0', { ...irn, z: 150 }); P(x - 2, 110, 31, 8, '#e8e6e0', { ...irn, z: 200 }); }
  P(0, 0, 128, 5, '#f4f2ec', { ...irn, z: 214 }); P(0, 5, 128, 4, '#dedcd6', { ...irn, z: 180 }); P(0, 9, 128, 3, '#8f8d88', { ...irn, z: 136 }); P(0, 118, 128, 10, '#d8d6d0', { ...irn, z: 146 }); P(0, 118, 128, 1.5, '#a09e98', { ...irn, z: 130 }); done();
  // a loft building's bay: three tall sashes between broad brick piers, a brick spandrel under a stone sill
  at(C.LOFT_WIN); brick(); P(13, 19, 102, 3, '#c8beb0', { tint: 0.5, z: 160 }); P(15, 22, 98, 76, '#5e625e', { z: 110, rough: 0.6 });
  for (const x of [17, 49.5, 82]) { glass(x, 24, 29, 72); P(x, 58, 29, 2.5, '#6a6e6a', { z: 114, rough: 0.6 }); } P(11, 98, 106, 5, '#c8beb0', { tint: 0.5, z: 166, rough: 0.7 }); Z(11, 102, 106, 1, 140); for (const x of [0, 122]) { g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(x, 0, 6, 128); } done();
  // windows from end to end between plain bands (1950s and 60s offices): thin posts, the bands in the building's colour
  at(C.RIBBON); P(0, 0, 128, 128, '#e4e2dc', { tint: 1, rough: 0.6 }); for (let k = 0; k < 50; k++) { g.fillStyle = `rgba(0,0,0,${R() * 0.03})`; g.fillRect(R() * 128, R() * 128, 20, 1); }
  for (const x of [0, 64]) { P(x, 0, 1, 34, '#8e8c88', { tint: 1, z: 118 }); P(x, 92, 1, 36, '#8e8c88', { tint: 1, z: 118 }); } P(0, 31, 128, 3, '#f0eee8', { tint: 1, z: 150 }); P(0, 92, 128, 4, '#f4f2ec', { tint: 1, z: 164 }); P(0, 95, 128, 1.2, '#8a8884', { tint: 1, z: 130 });
  grad(0, 34, 128, 58, '#3e5466', '#1c2a36', { win: 1, rough: 0.05, z: 108 }); for (let x = 0; x < 128; x += 32) P(x, 34, 2.4, 58, '#8c9094', { z: 122, rough: 0.35 }); done();
  // the smooth glass towers since 2000: panes edge to edge, a hair of a joint, the floor's edge a faint band behind the glass
  at(C.SLEEK); grad(0, 0, 128, 128, '#466074', '#223442', { win: 1, rough: 0.03, z: 128 }); P(0, 0, 128, 13, '#8296a4', { tint: 0.5, z: 128, rough: 0.12 }); P(0, 13, 128, 1.2, '#b4c0c8', { tint: 0.4, z: 134, rough: 0.2 }); for (const x of [0, 64]) P(x, 0, 1.6, 128, '#a4b0ba', { tint: 0.4, z: 134, rough: 0.2 }); done();
  // dark glass behind bronze ribs that run the whole height, a bronze panel at each floor (the Seagram Building's wall, 1958, and its many followers)
  at(C.BRONZE); P(0, 0, 128, 26, '#4a3a2c', { tint: 0.55, z: 118, rough: 0.4 }); P(0, 0, 128, 1.5, '#241c16', { z: 108 }); P(0, 24.5, 128, 1.5, '#6a5442', { tint: 0.4, z: 134, rough: 0.35 }); grad(0, 26, 128, 102, '#33291f', '#15110e', { win: 1, rough: 0.05, z: 112 });
  for (let x = 0; x < 128; x += 128 / 3) { P(x, 0, 5, 128, '#5a4634', { tint: 0.45, z: 186, rough: 0.35 }); P(x + 1.5, 0, 2, 128, '#7c624a', { tint: 0.45, z: 210, rough: 0.3 }); } done();
  // flats of glass from floor to ceiling between bare floor slabs, a glass-fronted balcony's rail across the lower part
  at(C.SLAB); P(0, 0, 128, 128, '#b4b8ba', { tint: 0.6, z: 112, rough: 0.4 }); glass(4, 12, 120, 104); for (const x of [0, 40, 82, 125]) P(x, 12, 3, 104, '#a2a8ac', { z: 118, rough: 0.35 }); P(0, 0, 128, 12, '#ecebe6', { tint: 1, z: 190, rough: 0.7 }); P(0, 11, 128, 1.2, '#7e7d79', { tint: 1, z: 140 });
  P(4, 86, 120, 2, '#c8ccd0', { z: 196, rough: 0.3 }); for (let x = 4; x < 124; x += 30) P(x, 86, 1.4, 34, '#c8ccd0', { z: 190, rough: 0.3 }); g.fillStyle = 'rgba(150,176,186,0.35)'; g.fillRect(4, 88, 120, 30); P(0, 116, 128, 12, '#d6d5d0', { tint: 1, z: 176, rough: 0.7 }); done();
  // clapboard (islands, ranch houses): painted boards, white trim, louvred shutters
  at(C.CLAP); base(MAT.clap, 1); done();
  at(C.CLAP_WIN); base(MAT.clap, 1); P(40, 22, 48, 70, '#f6f6f2', { z: 150 }); window_(46, 28, 36, 58, { frame: '#ffffff', sill: '#f0f0ea' }); shutters(46, 28, 36, 58, '#2f7f86'); done();
  at(C.CLAP_DOOR); base(MAT.clap, 1); door(42, 24, 44, 104, '#2f6f9f', { frame: '#ffffff' }); done();
  { at(C.SHOP3_N); base(MAT.plaster, 1); P(0, 0, 128, 40, '#2a2a2c', { z: 150, rough: 0.4 }); P(4, 44, 120, 84, '#55585c', { z: 150, rough: 0.4 }); glass(9, 49, 110, 79); for (let k = 9; k < 119; k += 27) P(k, 49, 2, 79, '#55585c', { z: 140 }); done(); }
  // ---- ground floors (facade programs: the floor's cell is stretched over its own height, gH) ----
  // a New York storefront (traced from tenement shops in the Village and on Eighth Avenue): a sign fascia, a transom of
  // small panes, the display window over a panelled bulkhead on a granite step, cast-iron piers either side. The frame,
  // fascia and bulkhead take the shop's colour (tint); the piers are the building's stone.
  const shopTop = () => {
    P(0, 0, 128, 24, '#f0eeea', { tint: 1, z: 166, rough: 0.5 }); P(0, 0, 128, 3, '#fafaf8', { tint: 1, z: 174 }); P(0, 21, 128, 3, '#c4c2be', { tint: 1, z: 158 });
    P(4, 24, 120, 20, '#e8e8e6', { tint: 1, z: 140, rough: 0.5 }); for (let x = 8; x < 120; x += 16) glass(x, 27, 13, 13); // transom
  };
  const pier = (x, w) => { P(x, 0, w, 128, '#d6d0c2', { z: 178, rough: 0.85 }); g.fillStyle = 'rgba(0,0,0,0.14)'; g.fillRect(x + w - 1, 24, 1, 104); };
  const bulk = (x, w) => { P(x, 102, w, 18, '#e2e2e0', { tint: 1, z: 150, rough: 0.6 }); P(x + 3, 105, w - 6, 12, '#c8c8c6', { tint: 1, z: 140, rough: 0.6 }); P(x, 120, w, 8, '#4c4a48', { z: 150, rough: 0.7 }); };
  at(C.SHOPFRONT); base(MAT.ashlar, 0.5); shopTop(); P(4, 42, 120, 60, '#e8e8e6', { tint: 1, z: 136, rough: 0.5 }); glass(8, 44, 112, 58); P(62, 44, 4, 58, '#e8e8e6', { tint: 1, z: 138, rough: 0.5 });
  bulk(4, 120); pier(0, 4); pier(124, 4); done();
  // its door: recessed between two narrow display windows, a glazed door with a kick plate
  at(C.SHOP_DOOR); base(MAT.ashlar, 0.5); shopTop(); g.fillStyle = '#f6eed6'; g.font = 'bold 12px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('DELI & GROCERY', 64, 12.5, 112); /* (the shop's name over its door) */ P(4, 42, 120, 86, '#e8e8e6', { tint: 1, z: 136, rough: 0.5 }); for (const x of [8, 88]) { glass(x, 44, 32, 58); bulk(x - 4, 40); }
  P(44, 42, 40, 86, '#24221f', { z: 96, rough: 0.8 }); P(46, 44, 36, 84, '#e0e0de', { tint: 1, z: 104, rough: 0.45 }); glass(49, 46, 30, 72); P(49, 118, 30, 8, '#a8a8a4', { z: 106, rough: 0.3 });
  P(76, 80, 2, 10, '#d8d4c8', { z: 112, rough: 0.3 }); pier(0, 4); pier(124, 4); done();
  // a rusticated stone base (Striver's Row, the pre-war apartment houses, a brownstone's raised basement): deep
  // horizontal channels, a flat lintel with a keystone over a barred window, a granite water table
  const rust = () => {
    base(MAT.ashlar, 1);
    for (let y = 0, k = 0; y < 114; y += 19, k++) { P(0, y + 16, 128, 3, '#8a8680', { tint: 1, z: 112 }); Z(0, y + 15, 128, 1, 124); for (let x = (k & 1) * 21; x < 128; x += 42) { g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x, y, 1, 16); } }
    P(0, 114, 128, 14, '#9a9690', { tint: 0.5, z: 150, rough: 0.8 }); P(0, 114, 128, 2, '#c8c4bc', { tint: 0.5, z: 158 });
  };
  at(C.RUST); rust(); window_(46, 38, 36, 52, { frame: '#3a3632', cross: false, sill: '#e8e4dc' }); for (let x = 50; x < 82; x += 6) P(x, 38, 1.6, 52, '#1c1a18', { z: 122, rough: 0.5 });
  P(40, 27, 48, 9, '#f4f2ee', { tint: 1, z: 172 }); P(59, 24, 10, 13, '#fbfaf8', { tint: 1, z: 180 }); done();
  // the entrance: a panelled door with a glazed top between pilasters, under an entablature
  at(C.RUST_DOOR); rust(); P(34, 12, 60, 9, '#f6f4f0', { tint: 1, z: 190 }); P(36, 21, 56, 3, '#d8d4cc', { tint: 1, z: 170 }); for (const x of [36, 86]) P(x, 24, 6, 90, '#efece6', { tint: 1, z: 168 });
  door(46, 24, 36, 92, '#3a2a1e', { frame: '#2a2018' }); done();
  // a chalet's door in its whitewashed ground floor: dark vertical planks, a stone surround, a lamp
  at(C.MASONRY_DOOR); base(MAT.plaster, 0.12); P(38, 20, 52, 108, '#d2ccbe', { tint: 0.12, z: 150, rough: 0.8 }); P(44, 26, 40, 102, '#5a3c22', { z: 110, rough: 0.8 });
  for (let x = 51; x < 84; x += 7) { g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x, 26, 1, 102); } for (const y of [40, 104]) P(46, y, 30, 3, '#2a2a2a', { z: 116, rough: 0.5 });
  P(78, 76, 3, 4, '#c8b070', { z: 140, rough: 0.3 }); P(94, 30, 6, 9, '#f0d890', { z: 170, rough: 0.3 }); done();
  // ---- industrial ----
  at(C.BOARDS); base(MAT.barn, 0.55); done();
  at(C.METAL); base(MAT.metal, 0.9); done();
  at(C.HANGAR_DOOR); base(MAT.metal, 0.6); P(0, 0, 3, 128, '#55595e', { z: 100 }); P(0, 60, 128, 3, '#8a8e94', { tint: 0.6, z: 150 }); glass(8, 20, 112, 18); done();
  at(C.GARAGE); base(MAT.plaster, 1); P(8, 26, 112, 102, '#d0ccc4', { z: 150 }); P(12, 30, 104, 98, '#9a9890', { z: 112 }); for (let y = 34; y < 128; y += 12) { P(14, y, 100, 10, '#e2e0da', { tint: 0.3, z: 118, rough: 0.4 }); Z(14, y + 9, 100, 1, 104); } done();
  at(C.CONCRETE); base(MAT.concrete, 0.4); done();
  at(C.TRIM); P(0, 0, 128, 128, '#f2f0ea', { tint: 1, rough: 0.55 }); for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(0,0,0,${0.02 + R() * 0.03})`; g.fillRect(0, R() * 128, 128, 1); } done();
  // ---- roofs ----
  at(C.TILES); base(MAT.clay, 0.55); done();
  at(C.SLATE); base(MAT.slate, 1); done();
  at(C.DARKTILE); base(MAT.darktile, 1); done();
  at(C.THATCH); base(MAT.thatch, 1); done(); // (the photo is baked pale grey: the straw tint decides)
  at(C.ROOF_TAR); base(MAT.asphalt, 1); done(); at(C.ROOF_GRAVEL); base(MAT.gravel, 1); done();
  at(C.SEAM); P(0, 0, 128, 128, '#d4d4d4', { tint: 1, rough: 0.35 }); for (let k = 0; k < 128; k += 21) { P(k, 0, 3, 128, '#f4f4f4', { tint: 1, rough: 0.3, z: 170 }); P(k + 3, 0, 2, 128, '#9a9a9a', { tint: 1, z: 150 }); } done();
  // weathered larch shingles (traced from laid-shingle roofs in the Alps: silver-grey to grey-brown, each shingle its
  // own shade, dark gaps between, a shadow under each course); half tinted: the roof's colour leans them brown or grey
  const shingles = (dy = 10.67) => {
    P(0, 0, 128, 128, '#4a443c', { tint: 0.5, rough: 0.95 });
    for (let y = 0; y < 128; y += dy) for (let x = R() * 8 - 8; x < 128; x += 5 + R() * 4) {
      const v = R(), w = 4 + R() * 4, c = Math.round(96 + v * 70);
      P(x, y, w, dy, `rgb(${c},${Math.round(c * 0.96)},${Math.round(c * 0.9)})`, { tint: 0.5, rough: 0.95, z: 128 + Math.round((y % (dy * 2)) / dy) * 6 });
      g.fillStyle = 'rgba(20,16,12,0.55)'; g.fillRect(x + w - 0.8, y, 0.8, dy); // (the gap)
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x, y + dy - 1.6, w, 1.6); Z(x, y + dy - 1.6, w, 1.6, 116); // (the course's shadow)
      if (R() < 0.15) { g.fillStyle = 'rgba(90,96,60,0.25)'; g.fillRect(x, y + dy * 0.5, w, dy * 0.5); } // (lichen)
    }
  };
  at(C.SHINGLE); shingles(); done();
  // the same, weighted with stones (Legschindeldach): a pole across the roof every metre, fieldstones resting on it
  at(C.ROOF_STONES); shingles();
  for (let k = 0; k < 3; k++) {
    const yp = 34 + k * 42.67;
    P(0, yp, 128, 3.2, '#5a4c3e', { tint: 0.3, rough: 0.9, z: 168 }); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, yp + 3.2, 128, 2);
    for (let x = R() * 12; x < 128; x += 13 + R() * 13) {
      const r = 4.5 + R() * 3.5, cy = yp - r * 0.45, v = Math.round(120 + R() * 60);
      g.fillStyle = 'rgba(0,0,0,0.4)'; g.beginPath(); g.ellipse(x + 1.5, cy + r * 0.55, r * 1.05, r * 0.6, 0, 0, 7); g.fill(); // (its shadow down the roof)
      for (const c of [g, h]) { c.fillStyle = c === g ? `rgb(${v},${v - 4},${v - 10})` : hz(215); c.beginPath(); c.ellipse(x, cy, r, r * 0.72, R() - 0.5, 0, 7); c.fill(); }
      d.fillStyle = dat(0, 0, 0.9); d.beginPath(); d.ellipse(x, cy, r, r * 0.72, 0, 0, 7); d.fill(); // (stone: not tinted)
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.beginPath(); g.ellipse(x - r * 0.3, cy - r * 0.25, r * 0.45, r * 0.3, 0, 0, 7); g.fill();
    }
  }
  done();
  // a flat roof's light membrane (white / grey sheet roofing on the city's flat roofs, traced from aerial photos of
  // Manhattan: sheets with lapped seams a metre or so apart, darker patches, a drain with its stain)
  at(C.ROOF_MEMBRANE); base(MAT.concrete, 1); g.save(); g.globalAlpha = 0.55; g.fillStyle = '#dcdcd8'; g.fillRect(0, 0, 128, 128); g.restore();
  for (let y = 18; y < 128; y += 40 + R() * 6) { P(0, y, 128, 2.2, '#f4f4f2', { tint: 1, rough: 0.6, z: 140 }); g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, y + 2.2, 128, 1.2); }
  for (let k = 0; k < 3; k++) { const x = R() * 100, y = R() * 100, w = 10 + R() * 24, hh = 8 + R() * 16; g.fillStyle = `rgba(${R() < 0.5 ? '90,88,84' : '255,255,250'},0.16)`; g.fillRect(x, y, w, hh); }
  { const gr = g.createRadialGradient(96, 84, 1, 96, 84, 18); gr.addColorStop(0, 'rgba(40,38,34,0.5)'); gr.addColorStop(1, 'rgba(40,38,34,0)'); g.fillStyle = gr; g.fillRect(70, 60, 50, 50); P(93, 81, 6, 6, '#3a3a3a', { rough: 0.5, z: 110 }); }
  done();
  // a water tank's staves (traced from SoHo's and Midtown's: weathered cedar gone silver-grey, every stave its own shade
  // with a dark joint, the steel hoops closer together low down where the pressure is, rust bleeding from them, a dark
  // chime at the foot, water stains darkening the lower staves). v 0..1 is the whole tank, foot to rim
  at(C.WTANK); P(0, 0, 128, 128, '#d4d0c8', { tint: 1, rough: 0.9 });
  for (let x = 0; x < 128; x += 128 / 30) { const v = R(); g.fillStyle = v < 0.5 ? `rgba(40,34,28,${0.05 + R() * 0.14})` : `rgba(255,250,240,${0.04 + R() * 0.1})`; g.fillRect(x, 0, 128 / 30, 128); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x, 0, 0.7, 128); Z(x, 0, 0.7, 128, 112); }
  { const gr = g.createLinearGradient(0, 128, 0, 40); gr.addColorStop(0, 'rgba(30,26,22,0.35)'); gr.addColorStop(1, 'rgba(30,26,22,0)'); g.fillStyle = gr; g.fillRect(0, 40, 128, 88); }
  for (let k = 0, y = 119; k < 13 && y > 4; k++, y -= 4.4 + k * 0.72) {
    P(0, y, 128, 1.5, '#3a3430', { tint: 0, rough: 0.5, z: 152 });
    g.save(); g.globalAlpha = 0.12; g.fillStyle = '#6a3a1c'; for (let j = 0; j < 6; j++) g.fillRect(R() * 128, y + 1.5, 1 + R(), 3 + R() * 8); g.restore();
  }
  P(0, 123, 128, 5, '#2e2a26', { tint: 0, rough: 0.8, z: 150 }); P(0, 0, 128, 3, '#2e2a26', { tint: 0, rough: 0.8, z: 140 });
  done();
  // the tank's steel stand, one side of it (cut out: alpha): two legs, girts top, middle and foot, cross bracing in each
  // panel (dark painted steel: the vertex colour)
  at(C.FRAME); g.clearRect(0, 0, 128, 128); d.fillStyle = dat(0, 1, 0.55); d.fillRect(0, 0, 128, 128);
  { const st = { tint: 1, rough: 0.55, z: 165 }, cl = '#d8d8d6'; P(0, 0, 10, 128, cl, st); P(118, 0, 10, 128, cl, st); for (const y of [0, 60, 121]) P(0, y, 128, 7, cl, st);
    for (const c of [g, h]) { c.strokeStyle = c === g ? cl : hz(160); c.lineWidth = 4; c.beginPath(); for (const [y0, y1] of [[7, 60], [67, 121]]) { c.moveTo(10, y0); c.lineTo(118, y1); c.moveTo(118, y0); c.lineTo(10, y1); } c.stroke(); } }
  done();
  // louvres: plant rooms, rooftop units, a tower's mechanical screen (horizontal blades, each throwing a shadow, mullions)
  at(C.LOUVRE); P(0, 0, 128, 128, '#5a5c5e', { tint: 1, rough: 0.5, z: 110 });
  for (let y = 3; y < 125; y += 6) { P(1, y, 126, 3.2, '#e4e4e2', { tint: 1, rough: 0.45, z: 152 }); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(1, y + 3.2, 126, 1.4); }
  for (const x of [0, 42, 85, 125]) P(x, 0, 3, 128, '#d6d6d4', { tint: 1, rough: 0.45, z: 168 }); P(0, 0, 128, 3, '#d6d6d4', { tint: 1, z: 168 }); P(0, 125, 128, 3, '#d6d6d4', { tint: 1, z: 168 });
  done();
  // ---- ground ----
  at(C.GRAVEL); base(MAT.gravel, 0.7); done();
  at(C.COBBLE); base(MAT.cobble, 0.3); done();
  at(C.PAVERS); base(MAT.pavers, 0.5); done();
  at(C.ASPHALT); base(MAT.asphalt, 0.3); done();
  // ---- special ----
  at(C.CHURCH_WIN); base(MAT.plaster, 1);
  g.fillStyle = '#e8e4dc'; h.fillStyle = hz(150); for (const c of [g, h]) { c.beginPath(); c.moveTo(40, 124); c.lineTo(40, 40); c.arc(64, 40, 24, Math.PI, 0); c.lineTo(88, 124); c.fill(); }
  // plain leaded glass (village churches): pale panes, a lead grid, no colours
  for (let k = 0; k < 13; k++) { const y = 22 + k * 8; P(48, Math.max(y, 26), 32, 8, k % 2 ? '#8c9a98' : '#7e8c8c', { win: 1, rough: 0.1, z: 110 }); }
  g.fillStyle = 'rgba(40,44,44,0.7)'; for (let y = 30; y < 120; y += 8) g.fillRect(48, y, 32, 1); for (const x of [55, 72]) g.fillRect(x, 26, 1, 94);
  g.fillStyle = '#e8e4dc'; g.fillRect(63, 22, 2, 98); done();
  // balcony railings with cut-outs (alpha): carved chalet boards, wrought iron
  at(C.RAIL_WOOD); chaletWood(); P(0, 0, 128, 10, '#a49c92', { tint: 1, z: 160 }); P(0, 118, 128, 10, '#a49c92', { tint: 1, z: 160 });
  for (let k = 0; k < 8; k++) { const cx = 8 + k * 16; for (const c of [g, h]) { c.save(); c.globalCompositeOperation = c === g ? 'destination-out' : 'source-over'; if (c === h) c.fillStyle = hz(90); c.beginPath(); c.ellipse(cx, 52, 3.2, 10, 0, 0, 7); c.moveTo(cx + 4, 80); c.arc(cx, 80, 4, 0, 7); c.moveTo(cx + 2, 98); c.ellipse(cx, 98, 2, 6, 0, 0, 7); c.fill(); c.restore(); } }
  done();
  at(C.RAIL_IRON); g.clearRect(0, 0, 128, 128); d.fillStyle = dat(0, 1, 0.4); d.fillRect(0, 0, 128, 128);
  const ir = { tint: 1, rough: 0.4, z: 160 }; P(0, 0, 128, 7, '#e8e8e6', ir); P(0, 120, 128, 5, '#e8e8e6', ir); for (let k = 2; k < 128; k += 9) P(k, 6, 2.6, 114, '#e8e8e6', ir);
  g.strokeStyle = '#e8e8e6'; g.lineWidth = 1.8; for (let k = 6; k < 128; k += 18) { g.beginPath(); g.arc(k + 4.5, 30, 6, 0, 7); g.stroke(); }
  done();

  // relief -> normals: wherever something was painted with a height, Sobel it into the normal atlas
  for (const c of [g, d, n, h]) c.setTransform(1, 0, 0, 1, 0, 0);
  const [ig, id, ni, ih] = [g, d, n, h].map((c) => c.getImageData(0, 0, W, H)), hp = ih.data, np = ni.data, k = 2.2 / s; // (each canvas read once and written once)
  const hv_ = (i) => (hp[i * 4 + 3] > 0 ? hp[i * 4] : 128);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x; if (!(hp[i * 4 + 3] || hp[(i - 1) * 4 + 3] || hp[(i + 1) * 4 + 3] || hp[(i - W) * 4 + 3] || hp[(i + W) * 4 + 3])) continue;
    const dx = (hv_(i + 1) - hv_(i - 1)) * k / 255 * 40, dy = (hv_(i - W) - hv_(i + W)) * k / 255 * 40, l = Math.hypot(dx, dy, 1);
    np[i * 4] = Math.round((-dx / l * 0.5 + 0.5) * 255); np[i * 4 + 1] = Math.round((-dy / l * 0.5 + 0.5) * 255); np[i * 4 + 2] = Math.round((1 / l * 0.5 + 0.5) * 255);
  }
  // fill the gutters by wrapping each cell's content around
  // (on the pixels: four drawImage calls a cell of a canvas onto itself were ~0.6 s of a start, #371)
  const pxs = [];
  for (const [c, im] of [[g, ig], [d, id], [n, ni]]) {
    const px = im.data; pxs.push(px);
    const cp = (sx, sy, w, hh, dx, dy) => { for (let r = 0; r < hh; r++) px.copyWithin(((dy + r) * W + dx) * 4, ((sy + r) * W + sx) * 4, ((sy + r) * W + sx + w) * 4); };
    for (let cell = 0; cell < NCELL; cell++) {
      const x0 = (cell % COLS) * CELL + pad, y0 = Math.floor(cell / COLS) * CELL + pad;
      cp(x0 + cc - pad, y0, pad, cc, x0 - pad, y0); cp(x0, y0, pad, cc, x0 + cc, y0);
      cp(x0 - pad, y0 + cc - pad, cc + 2 * pad, pad, x0 - pad, y0 - pad); cp(x0 - pad, y0, cc + 2 * pad, pad, x0 - pad, y0 + cc);
    }
    c.putImageData(im, 0, 0);
  }
  // the railing / iron cells carry alpha in the colour atlas; everything else is opaque
  return { col: cv, dat: dv, nrm: nv, avg: cellAverages(pxs[0], pxs[1], W, CELL, pad, cc) };
}
