// Procedural buildings: one facade/roof/ground texture atlas (CC0 ambientCG photo materials from tex/towns/ with
// painted windows, doors, shutters and signs on top), a geometry builder that writes many buildings into a single
// merged mesh (one draw call per chunk), and a kit of building shapes per location style.
// The one building material does the expensive-looking things in the fragment shader: recessed windows (a ray
// through the window reveal), interior-mapped rooms behind the glass (walls, floor, ceiling, furniture, curtains,
// blinds; lit at night with varied colour temperatures), sky reflections on the glass, normal + roughness maps,
// rain streaks, splash dirt at the base of walls and moss/soot on roofs.
import * as THREE from 'three';
import { FOG, LEAN_U } from './shaders.js';
import { packK, reliefK } from './atlasK.js';
import { cutCells } from './tallAssemble.js'; // (a writer's vertices: any in a cut-out cell)
import { C, NCELL, NFAC, FAC_DATA, facade, facadeSpec, floodlit, linHex, tierCells, TIER, LY0, LYS, onFacade } from './facades.js';
import { setLook } from './matLook.js';
export { C, facade, facadeSpec, floodlit, linHex, tierCells, TIER, LY0, LYS };

// ---------------- atlas layout ----------------
const COLS = 8, ROWS = 8, PAD = 1 / 16; // PAD: gutter per side, fraction of a slot
// photo materials in tex/towns/mat_*.jpg (5 x 4 tiles of 512 px, each 3 m square; see tools/towns/bake_materials.py)
const MAT = { plaster: 0, stucco: 1, chalet: 2, clap: 3, barn: 4, timber: 5, brick: 6, stone: 7, clay: 8, slate: 9, darktile: 10, metal: 11, thatch: 12, cobble: 13, pavers: 14, gravel: 15, asphalt: 16, lawn: 17, concrete: 18, ashlar: 19 };
const MAT_AVG = ['#d8d6d2', '#c8c6bc', '#5a4632', '#e2d9a8', '#3a2a1e', '#4a3626', '#9a5040', '#6e6c60', '#a67058', '#3a3c3e', '#2a2a2e', '#8a8c90', '#b7b0a9', '#7a7058', '#bcb8b0', '#c8c4bc', '#7a7a78', '#5a8a2a', '#c4c4c0', '#bebab7'];
export const MAT_FILES = ['tex/towns/mat_color.jpg', 'tex/towns/mat_normal.jpg', 'tex/towns/mat_rough.jpg'];

// Window openings per cell in bay fractions (u0, v0, u1, v1; v up), the frame's outer edge. The shader traces the
// view ray through this opening (reveal of depth `rec`) to the glass plane and on into a room `room` bays deep.
// kind: 0 home, 1 shop, 2 stained glass (no room, glows), 3 neon sign (glows), 4 office.
const WIN = {};
const winCell = (cell, x, y, w, h, rec = 0.05, room = 1.3, kind = 0, sill = true) => { WIN[cell] = { r: [x / 128, 1 - (y + h) / 128, (x + w) / 128, 1 - y / 128], rec, room, kind, sill }; };
winCell(C.WIN_GREEN, 41, 27, 46, 62); winCell(C.WIN_BLUE, 41, 27, 46, 62); winCell(C.WIN, 41, 27, 46, 62);
winCell(C.WOOD_WIN, 39, 23, 50, 58, 0.06, 1.3, 0, false); winCell(C.TIMBER_WIN, 41, 27, 46, 54, 0.06, 1.3, 0, false); winCell(C.LOG_WIN, 41, 29, 46, 50, 0.1, 1.3, 0, false);
winCell(C.MASONRY_WIN, 47, 35, 34, 42, 0.14, 1.2); winCell(C.MOTEL_DOOR, 67, 37, 46, 42, 0.05, 1.3); winCell(C.STONE_WIN, 45, 37, 38, 46, 0.12);
winCell(C.ADOBE_WIN, 46, 40, 36, 44, 0.13); winCell(C.ADOBE_WIN2, 40, 30, 48, 56, 0.12, 1.2);
winCell(C.APT, 25, 21, 78, 76, 0.05, 1.4); winCell(C.BRICK_WIN, 33, 25, 62, 68, 0.07); winCell(C.CLAP_WIN, 43, 25, 42, 64, 0.04);
winCell(C.WIN_TALL, 44, 14, 40, 96, 0.05, 1.4); winCell(C.LIME_WIN, 43, 15, 42, 88, 0.09, 1.4); winCell(C.BROWN_WIN, 44, 19, 40, 84, 0.1, 1.3);
winCell(C.SHOP3_N, 6, 46, 116, 82, 0.03, 1.8, 1);
winCell(C.SHOPFRONT, 8, 44, 112, 58, 0.04, 1.8, 1); winCell(C.SHOP_DOOR, 49, 46, 30, 72, 0.16, 1.6, 1); winCell(C.RUST, 46, 38, 36, 52, 0.14, 1.2); winCell(C.RUST_DOOR, 49, 30, 30, 24, 0.14, 1.0);
winCell(C.GLASS, 0, 16, 128, 112, 0.0, 1.8, 4); winCell(C.BALCONY, 23, 11, 82, 96, 0.06, 1.5);
winCell(C.DOOR, 46, 34, 36, 24, 0.08, 1.0); winCell(C.CHURCH_WIN, 44, 20, 40, 100, 0.08, 1, 2);
winCell(C.HANGAR_DOOR, 8, 20, 112, 18, 0.02, 2.5, 4);
export const WINDOW_RECTS = WIN;

// the facade programs (facades.js), drawn: a texture over the table's bytes, re-uploaded when one is added
export const FAC_TEX = new THREE.DataTexture(FAC_DATA, 4, NFAC, THREE.RGBAFormat, THREE.UnsignedByteType);
// (lean walls, #480 round 6: the same bytes as one 4 x 32-bit texel a program, so a vertex reads its program in one fetch and
// hands it on as one flat uvec4: four reads and 17 varyings a vertex had made the towns' vertex work most of a tablet's)
export const FAC_UTEX = new THREE.DataTexture(new Uint32Array(FAC_DATA.buffer, FAC_DATA.byteOffset, NFAC * 4), 1, NFAC, THREE.RGBAIntegerFormat, THREE.UnsignedIntType);
FAC_UTEX.internalFormat = 'RGBA32UI'; FAC_UTEX.magFilter = FAC_UTEX.minFilter = THREE.NearestFilter; FAC_UTEX.generateMipmaps = false;
FAC_TEX.needsUpdate = FAC_UTEX.needsUpdate = true; onFacade(() => { FAC_TEX.needsUpdate = FAC_UTEX.needsUpdate = true; });
 // { cell: { r: [u0, v0, u1, v1], ... } } for geometry (sills) and other modules

// ---------------- texture atlas ----------------
let matImgs = null, matReady = null;
function loadMats() {
  if (matReady || typeof Image === 'undefined') return matReady;
  matImgs = MAT_FILES.map((f) => { const im = new Image(); im.decoding = 'async'; im.src = f; return im; });
  matReady = Promise.all(matImgs.map((im) => (im.decode ? im.decode() : new Promise((res, rej) => { im.onload = res; im.onerror = rej; })))).then(() => true, () => false);
  return matReady;
}
// started by main.js while the hangar is being built (long before the first flight), not at import: at import the
// 4.5 MB would share the connection with the game's own code and hold up the start
export const preloadTownTextures = () => { loadMats(); };
const matsLoaded = () => !!matImgs && matImgs.every((im) => im.complete && im.naturalWidth > 0);

// Hangar idle time (main.js): paint the atlas the first flight will use (~220 ms) once the photos are in, so the Fly
// button doesn't wait for it. (Without the photos it would be painted twice.) Kept for the session like every atlas.
export const prewarmAtlas = (cellPx) => loadMats()?.then((ok) => { if (ok) buildingAtlas(cellPx); });

const _atlases = new Map();
// cellPx: 128 low, 256 medium/high, 384 ultra
// Low (#480): each lean wall mesh of root drawn with its material's solid twin (buildingMaterial: no discard) unless its
// geometry has cut-out cells or damage, then the cutting one. The flag: dmg.cut on its dmg attribute (shared with the far
// copies made from it: realCity.js), set by the writers and destruction.js setFlag.
// A walk of the group: every 30 calls, and at once whenever a building's been damaged (DMG.ver).
export function useSolid(root, S) {
  if (S.ver === DMG.ver && ++S.n % 30) return;
  S.ver = DMG.ver; S.n = 0;
  root.traverse((o) => { const m = o.material; if (!m) return;
    const cut = !!o.geometry.attributes.dmg?.cut; if (m.solidTwin && !cut) o.material = m.solidTwin; else if (m.cutTwin && cut) o.material = m.cutTwin; });
}
export function buildingAtlas(cellPx = 256) {
  if (_atlases.has(cellPx)) return _atlases.get(cellPx);
  const A = { cellPx, map: null, data: null, nrm: null };
  loadMats(); // (normally already started by main.js)
  const make = () => {
    const cv = paintAtlas(cellPx, matsLoaded());
    if (!A.map) {
      A.map = new THREE.CanvasTexture(cv.col); A.map.colorSpace = THREE.SRGBColorSpace;
      A.data = new THREE.CanvasTexture(cv.dat); A.nrm = new THREE.CanvasTexture(cv.nrm);
      A.avg = new THREE.DataTexture(cv.avg, NCELL, AVG_ROWS, THREE.RGBAFormat, THREE.UnsignedByteType); // (cellAverages)
      A.avg.magFilter = A.avg.minFilter = THREE.NearestFilter; A.avg.generateMipmaps = false; A.avg.needsUpdate = true;
      for (const t of [A.map, A.data, A.nrm]) { t.anisotropy = 8; t.premultiplyAlpha = false; }
    } else {
      A.map.image = cv.col; A.data.image = cv.dat; A.nrm.image = cv.nrm; A.avg.image.data.set(cv.avg);
      A.map.needsUpdate = A.data.needsUpdate = A.nrm.needsUpdate = A.avg.needsUpdate = true;
    }
    A.photo = matsLoaded();
    if (A.packTex) packAtlas(A);
  };
  make();
  if (!A.photo && matReady) matReady.then((ok) => { if (ok) make(); }); // repaint in place once the photos arrive
  _atlases.set(cellPx, A);
  return A;
}

// Low (#480): the colour atlas with the window and tint masks (tData's r, g) in its alpha, for the lean walls that cut
// nothing out (one texture read a pixel instead of two). a = 0.5 + 0.5 * tint - 0.5 * window: the two never overlap in
// a cell (a window's glass is never tinted), and a filtered mix of a window and a tinted wall reads as a frame (neither)
export function packAtlas(A) {
  const rd = (cv) => cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cv.width, cv.height).data;
  const col = rd(A.map.image), d = rd(A.data.image), W = A.map.image.width, H = A.map.image.height;
  const out = A.packTex?.image.width === W ? A.packTex.image.data : new Uint8Array(W * H * 4), row = W * 4;
  if (!packK(col, d, W, H, out)) for (let y = 0; y < H; y++) { const i0 = y * row, o0 = (H - 1 - y) * row; // (compiled: atlasK.js; rows bottom up: the canvas atlas is uploaded flipped)
    for (let x = 0; x < row; x += 4) { const i = i0 + x, o = o0 + x;
      out[o] = col[i]; out[o + 1] = col[i + 1]; out[o + 2] = col[i + 2]; out[o + 3] = Math.max(0, Math.min(255, Math.round(127.5 + 0.5 * d[i + 1] - 0.5 * d[i]))); } }
  if (!A.packTex) {
    const t = (A.packTex = new THREE.DataTexture(out, W, H, THREE.RGBAFormat, THREE.UnsignedByteType));
    t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.wrapS = A.map.wrapS; t.wrapT = A.map.wrapT; t.anisotropy = LEAN_ANISO;
  }
  A.packTex.needsUpdate = true;
  return A.packTex;
}
const LEAN_ANISO = 2; // (the full atlas: 8. Lean walls seen edge-on from the air blur sooner: each anisotropic tap is another read)

// Each cell's averages (#564: the window grid shimmered at distance at every tier; the shader blends a cell under ~2 px a
// bay to these). Two bands (floor lines far away): row 0 the rows outside the cell's window rect (WIN: the spandrel,
// all of a cell without one), row 2 the rows inside it (the window band; row 0's copy for a cell without one). Each:
// its wall's colour (linear, the opaque texels that aren't window, weighted by how much they're not) and, in alpha, its
// window share and its wall's tint share at 4 bits each (window * 16 + tint, 0..15 each). Row 1: the whole cell's
// wall roughness. Read from the pixels the gutter pass already has (no extra readback).
const SRGB_LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const AVG_ROWS = 3;
function cellAverages(col, dat, W, CELL, pad, cc) {
  const out = new Uint8Array(NCELL * 4 * AVG_ROWS), st = Math.max(1, Math.round(cc / 48)), b8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let cell = 0; cell < NCELL; cell++) {
    const x0 = (cell % COLS) * CELL + pad, y0 = Math.floor(cell / COLS) * CELL + pad, wr = WIN[cell]?.r;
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

function paintAtlas(CELL, photo) {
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
  let roughBlue = null;
  if (photo) {
    const [, , rIm] = matImgs; roughBlue = document.createElement('canvas'); roughBlue.width = rIm.naturalWidth; roughBlue.height = rIm.naturalHeight;
    const rb = roughBlue.getContext('2d', { willReadFrequently: true }); rb.drawImage(rIm, 0, 0); rb.globalCompositeOperation = 'multiply'; rb.fillStyle = '#0000ff'; rb.fillRect(0, 0, roughBlue.width, roughBlue.height);
  }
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
  // photo material base for the current cell (or a flat stand-in until the photos have loaded)
  const base = (mat, tint, { rough = null, flip = false } = {}) => {
    if (photo) {
      const sx = (mat % 5) * 512, sy = Math.floor(mat / 5) * 512;
      if (flip) { for (const c of [g, n]) { c.save(); c.translate(128, 0); c.scale(-1, 1); } }
      g.drawImage(matImgs[0], sx + 2, sy + 2, 508, 508, 0, 0, 128, 128); // inset: smoothing must not pull in the next tile
      n.drawImage(matImgs[1], sx + 2, sy + 2, 508, 508, 0, 0, 128, 128);
      if (flip) { g.restore(); n.restore(); }
      d.fillStyle = dat(0, tint, 0); d.fillRect(0, 0, 128, 128);
      if (rough == null) { d.globalCompositeOperation = 'lighter'; d.drawImage(roughBlue, sx + 2, sy + 2, 508, 508, 0, 0, 128, 128); d.globalCompositeOperation = 'source-over'; }
      else { d.fillStyle = dat(0, tint, rough); d.fillRect(0, 0, 128, 128); }
    } else {
      g.fillStyle = MAT_AVG[mat]; g.fillRect(0, 0, 128, 128); d.fillStyle = dat(0, tint, rough ?? 0.85); d.fillRect(0, 0, 128, 128);
    }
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
  // (#597) the photo's weathered boards are near black once lit at Low: screened with a warm brown, so the timber reads
  // as the Lauterbrunnen, Wengen and Mürren chalets' in sun (old ones ~(105,70,45), newer honey ~(195,140,85); the
  // per-building tints, realBuildings.js WALLS.wood, spread them over that range), the boards' grain kept
  const chaletWood = () => { g.save(); g.globalCompositeOperation = 'screen'; g.fillStyle = '#6e3c14'; g.fillRect(0, 0, 128, 128); g.restore(); };
  at(C.WOOD); base(MAT.chalet, 0.35); chaletWood(); done();
  at(C.WOOD_WIN); base(MAT.chalet, 0.35); chaletWood(); window_(42, 26, 44, 52, { frame: '#efe8da', sill: null }); flowerBox(36, 87, 56); done();
  at(C.WOOD_DOOR); base(MAT.chalet, 0.35); chaletWood(); door(40, 22, 48, 106, '#5a3a20', { frame: '#7a5a3a' }); P(34, 12, 60, 8, '#4a3020', { z: 170 }); done();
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
  at(C.BRICK); base(MAT.brick, 0.25); done();
  at(C.BRICK_WIN); base(MAT.brick, 0.25); window_(36, 28, 56, 62, { frame: '#efece4' }); P(32, 20, 64, 6, '#d0c8bc', { z: 165 }); done();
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
  at(C.SHOP_DOOR); base(MAT.ashlar, 0.5); shopTop(); g.fillStyle = '#f6eed6'; g.font = 'bold 12px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('DELI & GROCERY', 64, 12.5, 112); // (the shop's name over its door) P(4, 42, 120, 86, '#e8e8e6', { tint: 1, z: 136, rough: 0.5 }); for (const x of [8, 88]) { glass(x, 44, 32, 58); bulk(x - 4, 40); }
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
  at(C.RAIL_WOOD); base(MAT.timber, 0.4); P(0, 0, 128, 10, '#4a3020', { z: 160 }); P(0, 118, 128, 10, '#4a3020', { z: 160 });
  for (let k = 0; k < 8; k++) { const cx = 8 + k * 16; for (const c of [g, h]) { c.save(); c.globalCompositeOperation = c === g ? 'destination-out' : 'source-over'; if (c === h) c.fillStyle = hz(90); c.beginPath(); c.ellipse(cx, 52, 3.2, 10, 0, 0, 7); c.moveTo(cx + 4, 80); c.arc(cx, 80, 4, 0, 7); c.moveTo(cx + 2, 98); c.ellipse(cx, 98, 2, 6, 0, 0, 7); c.fill(); c.restore(); } }
  done();
  at(C.RAIL_IRON); g.clearRect(0, 0, 128, 128); d.fillStyle = dat(0, 1, 0.4); d.fillRect(0, 0, 128, 128);
  const ir = { tint: 1, rough: 0.4, z: 160 }; P(0, 0, 128, 7, '#e8e8e6', ir); P(0, 120, 128, 5, '#e8e8e6', ir); for (let k = 2; k < 128; k += 9) P(k, 6, 2.6, 114, '#e8e8e6', ir);
  g.strokeStyle = '#e8e8e6'; g.lineWidth = 1.8; for (let k = 6; k < 128; k += 18) { g.beginPath(); g.arc(k + 4.5, 30, 6, 0, 7); g.stroke(); }
  done();

  // relief -> normals: wherever something was painted with a height, Sobel it into the normal atlas
  for (const c of [g, d, n, h]) c.setTransform(1, 0, 0, 1, 0, 0);
  const [ig, id, ni, ih] = [g, d, n, h].map((c) => c.getImageData(0, 0, W, H)), hp = ih.data, np = ni.data, k = 2.2 / s; // (each canvas read once and written once)
  if (!reliefK(hp, np, W, H, k)) { const hv_ = (i) => (hp[i * 4 + 3] > 0 ? hp[i * 4] : 128);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x; if (!(hp[i * 4 + 3] || hp[(i - 1) * 4 + 3] || hp[(i + 1) * 4 + 3] || hp[(i - W) * 4 + 3] || hp[(i + W) * 4 + 3])) continue;
    const dx = (hv_(i + 1) - hv_(i - 1)) * k / 255 * 40, dy = (hv_(i - W) - hv_(i + W)) * k / 255 * 40, l = Math.hypot(dx, dy, 1);
    np[i * 4] = Math.round((-dx / l * 0.5 + 0.5) * 255); np[i * 4 + 1] = Math.round((-dy / l * 0.5 + 0.5) * 255); np[i * 4 + 2] = Math.round((1 / l * 0.5 + 0.5) * 255);
  } }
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

// Shared uniforms (updateBuildingLights, every frame): uDay daylight 0..1 (the rooms behind the glass by day); uLit
// the share of homes, offices, shops lit at this hour, and whether the floodlights are on (x, y, z, w); uDark how dark
// it is outside (0 day .. 1 night: each flat, office and shop switches its lights on at its own darkness, so they
// come on one by one through the dusk); uProf the place's habits (x a city: tower blocks of offices, the streets'
// glow on the walls; y warm lamps only; z the share of homes lit by a television); uTime for the televisions.
export const BLD_U = { uDay: { value: 1 }, uLit: { value: new THREE.Vector4() }, uDark: { value: 0 }, uProf: { value: new THREE.Vector4() }, uTime: { value: 0 }, uLeanSky: LEAN_U.uLeanSky, uLeanK: LEAN_U.uLeanK }; // (lean: shaders.js LEAN_U, #480)

// ---------------- lights at night ----------------
// How many windows are lit, by hour (the share of flats with someone home and a lamp on, of office floors working or
// being cleaned, of shops open; from night photos of Manhattan and the time-use surveys' daily curves: homes peak
// 20-22 h and go dark from 23 h, offices empty from 18 h but a quarter stay lit all night, delis and lobbies never
// close), and each place's habits: Alpine villages early to bed under warm lamps, Bora Bora's few houses and its
// resort's bungalows warm and sparse.
const OCC = {
  home: [[0, 0.26], [1, 0.16], [3, 0.07], [5, 0.07], [6, 0.2], [7, 0.32], [8.5, 0.16], [12, 0.1], [16, 0.22], [18, 0.5], [20, 0.66], [21.5, 0.66], [22.5, 0.55], [23.5, 0.38], [24, 0.26]],
  office: [[0, 0.13], [5, 0.12], [7, 0.36], [9, 0.85], [17, 0.82], [18, 0.62], [19, 0.42], [20, 0.3], [21, 0.24], [22, 0.2], [24, 0.13]],
  shop: [[0, 0.24], [6, 0.26], [8, 0.7], [10, 0.92], [19, 0.92], [21, 0.74], [22, 0.48], [23, 0.32], [24, 0.24]],
  flood: [[0, 1], [1.8, 1], [2.2, 0], [15.9, 0], [16, 1], [24, 1]], // (the crowns: dusk to 2 a.m.)
};
export const LIGHT_PROFILES = {
  city: { home: 1, office: 1, shop: 1, flood: 1, shift: 0, warm: 0, tv: 0.07, city: 1 },
  alps: { home: 0.9, office: 0.6, shop: 0.8, flood: 0, shift: 1.3, warm: 0.85, tv: 0.03, city: 0 }, // (shift: hours early: to bed at ten)
  islands: { home: 0.62, office: 0.5, shop: 0.7, flood: 0, shift: 0.6, warm: 1, tv: 0.02, city: 0 },
  rural: { home: 0.7, office: 0.5, shop: 0.7, flood: 0, shift: 0.8, warm: 0.7, tv: 0.04, city: 0 },
};
const PLACE_LIGHTS = { nyc: 'city', lauterbrunnen: 'alps', alpine: 'alps', islands: 'islands', canyon: 'rural' };
export const lightProfile = (id) => LIGHT_PROFILES[PLACE_LIGHTS[id] ?? 'rural'];
const knots = (K, h) => { for (let i = 1; i < K.length; i++) if (h <= K[i][0]) { const [h0, a] = K[i - 1], [h1, b] = K[i]; return a + (b - a) * (h1 > h0 ? (h - h0) / (h1 - h0) : 1); } return K[K.length - 1][1]; };
// the shares lit at hour h (0..24) for a place's profile: { home, office, shop, flood }
export function occupancy(h, P = LIGHT_PROFILES.city) {
  const hl = (((h + P.shift) % 24) + 24) % 24, hw = ((h % 24) + 24) % 24; // (a place's habits shift its homes' evening; offices and shops keep the clock)
  return { home: knots(OCC.home, hl) * P.home, office: knots(OCC.office, hw) * P.office, shop: knots(OCC.shop, hw) * P.shop, flood: knots(OCC.flood, hw) * P.flood };
}
// how dark it is for lights (0 day, 1 night) from the sun's elevation (rad) and the weather's gloom: the first lamps
// go on with the sun a few degrees up (about 17:30 on the game's sun path), the last as civil twilight ends
export const lightsDark = (el, gloom = 0) => Math.min(1, Math.max(0, 1 - smooth01((el + 0.12) / 0.28)) + gloom * 0.5);
const smooth01 = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
// every frame, from the place's scenery (realBuildings.js RealScenery.update): the uniforms above for world w
export function updateBuildingLights(w, t = 0) {
  const P = lightProfile(w.loc?.id), o = occupancy(w.time ?? 12, P), dark = w.lightsK ?? (w.night ? 1 : 0);
  BLD_U.uLit.value.set(o.home, o.office, o.shop, o.flood);
  BLD_U.uDark.value = dark; BLD_U.uProf.value.set(P.city, P.warm, P.tv, w.awnD2 ?? 0); BLD_U.uTime.value = t % 1000; // (uProf.w: the painted awnings drawn only past this (squared m); nearer, realCity.js's relief has 3D ones)
  BLD_U.uDay.value = Math.max(0.05, Math.min(1, ((w.sunElev ?? 0.5) + 0.05) * 3)) * (1 - 0.5 * (w.W?.dark ?? 0));
  if (w.hemi) BLD_U.uLeanSky.value.copy(w.hemi.color).multiplyScalar(w.hemi.intensity ?? 1); // (lean windows: the sky they show, BLD_LEAN)
  return dark;
}

// ---------------- destruction (destruction.js) ----------------
// Every building vertex has a `dmg` byte saying what's left of its building: 0 intact, 255 gone (the vertex shader
// drops it), 1..254 a damage slot: a row of DMG.tex with the height above which the building has fallen (jagged
// edge: cutY, jag amplitude, power cut, -) and up to DMG_HOLES holes (x, y, z, r) punched through it. Only the
// damaged buildings' fragments do any of this work (a flat varying). A building's vertices are one contiguous run,
// so knocking it down is a few bytes uploaded (destruction.js).
// Geometries are given the attribute by the writers (Builder here, MeshW in realCity.js): dmgW, runs [start, count,
// value] written before the geometry exists.
export const DMG_SLOTS = 256, DMG_HOLES = 3;
const dmgData = new Float32Array(DMG_SLOTS * (1 + DMG_HOLES) * 4);
for (let s = 0; s < DMG_SLOTS; s++) dmgData[s * (1 + DMG_HOLES) * 4] = 1e9; // (no cut)
const dmgTex = new THREE.DataTexture(dmgData, 1 + DMG_HOLES, DMG_SLOTS, THREE.RGBAFormat, THREE.FloatType);
dmgTex.needsUpdate = true;
export const DMG = { tex: dmgTex, data: dmgData, U: { tDmg: { value: dmgTex } }, ver: 0 }; // (ver: bumped as a building's damaged, useSolid)
// (the building material already has its world position, vWP (from vViewPosition): the shadow material brings its own)
export function dmgAttr(n, runs) { const d = new Uint8Array(n); for (const [s, c, v] of runs || []) d.fill(v, s, s + c); return new THREE.BufferAttribute(d, 1); }
// (lean v2) the facade program's bytes for a wall face, fetched per vertex (after vAtl is final: furnMaterial sets it)
// a lean wall material and its solid twin (not userData: Material.copy JSON-copies that). The twin's lamps follow the
// cutting one's (realCity.js sets emissiveIntensity on that one by the hour: the solid walls stayed dark at night)
function twin(mat, s) {
  mat.solidTwin = s; s.cutTwin = mat;
  Object.defineProperty(s, 'emissiveIntensity', { get: () => mat.emissiveIntensity, set() {}, configurable: true });
}
const rectArr = () => { const a = []; for (let i = 0; i < NCELL; i++) { const w = WIN[i]; a.push(w ? new THREE.Vector4(...w.r) : new THREE.Vector4(2, 2, -1, -1)); } return a; };
const parArr = () => { const a = []; for (let i = 0; i < NCELL; i++) { const w = WIN[i]; a.push(new THREE.Vector4(w ? w.rec : 0, w ? w.room : 0, w ? w.kind : -1, i === C.METAL || i === C.SEAM || i === C.HANGAR_DOOR || i === C.LOUVRE ? 0.6 : i === C.FRAME ? 0.4 : 0)); } return a; };
// the uniform arrays uRect and uCP as the render core's per-code table (#642: gfx/materials/building_low.mat `codes`,
// NCELL x 2 RGBA32F: row 0 uRect, row 1 uCP)
export function codeTable() { const out = new Float32Array(NCELL * 2 * 4); [rectArr(), parArr()].forEach((A, row) => A.forEach((v, i) => v.toArray(out, (row * NCELL + i) * 4))); return out; }

// One material for every building. opts.interiors (default true): reveal + interior mapping; opts.ground: polygon
// offset for lots / paving laid on the terrain; opts.cellPx: atlas resolution; opts.glass: office glass (GLASS cells)
// is reflective coated glass tinted by the vertex colour (city towers, realCity.js).
// opts.lean (Low, #480: the walls were ~half of a tablet's GPU time per pixel in New York): the same facades, cheaper
// pixels. Lambert lighting (no PBR, no reflection environment), no normal map, no weathering noise, windows a lamp or
// a faked sky reflection instead of a room traced behind each pane. One program in place of the full one, not beside it.
// Lean walls also come solid (mat.solidTwin, #480): no discard at all (no cut-outs, no damage holes), so a tiled GPU
// can reject hidden walls before shading them (a discard anywhere in a program turns that off for its every draw: the
// buildings behind buildings were all shaded). useSolid() gives it to the meshes with neither (nearly all of them).
// Lean v2 (#480 round 5: towns were 56% of a tablet's pixel time at Resolution Full): the facade program's four reads
// per pixel are made per vertex instead (flat varyings: a wall face is one program), and walls with nothing cut out
// read one texture, packAtlas's (colour + window/tint masks), at anisotropy 2. setLeanPrev(true) gives back the
// previous lean programs.
const LEAN_MATS = new Set(), LEAN2 = { on: true };
function leanV2(m) {
  const on = LEAN2.on, pack = on && m._pack;
  if (on) m.defines.BLD_FV = ''; else delete m.defines.BLD_FV;
  if (pack) m.defines.BLD_PACK = ''; else delete m.defines.BLD_PACK;
  m.map = pack ? (m._A.packTex || packAtlas(m._A)) : m._A.map;
}
export function setLeanPrev(prev) { LEAN2.on = !prev; let n = 0; for (const r of LEAN_MATS) { const m = r.deref(); if (!m) { LEAN_MATS.delete(r); continue; } leanV2(m); m.needsUpdate = true; n++; } return n; }
export function buildingMaterial({ cellPx = 256, interiors = true, ground = false, glass = false, lean = false, solid = false } = {}) {
  const A = buildingAtlas(cellPx);
  if (lean) interiors = false;
  if (!lean || ground) solid = false;
  const mat = lean ? new THREE.MeshLambertMaterial({ map: A.map, vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0, alphaTest: ground || solid ? 0 : 0.5 })
    : new THREE.MeshStandardMaterial({ map: A.map, normalMap: A.nrm, vertexColors: true, roughness: 1, metalness: 0, emissive: 0xffffff, emissiveIntensity: 0, alphaTest: ground ? 0 : 0.5 });
  if (ground) { mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -6; }
  mat.normalScale?.set(1, 1);
  const U = { tData: { value: A.data }, tAvg: { value: A.avg }, tFac: { value: FAC_TEX }, tFacU: { value: FAC_UTEX }, uRect: { value: rectArr() }, uCP: { value: parArr() } };
  setLook(mat, () => 'bldg6' + (interiors ? 'i' : '') + (ground ? 'g' : '') + (glass ? 'q' : '') + (lean ? 'l' : '') + (solid ? 's' : '') + (lean && LEAN2.on ? '2' : ''), [FOG, U, BLD_U, DMG.U]);
  mat.defines = { ...(mat.defines || {}), ...(interiors ? { BLD_INTERIOR: '' } : {}), ...(glass ? { BLD_GLASS: '' } : {}), ...(lean ? { BLD_LEAN: '' } : {}) };
  if (lean) { mat._A = A; mat._pack = solid || ground; LEAN_MATS.add(new WeakRef(mat)); /* (weak: a World's materials go with it) */ leanV2(mat); }
  else mat._A = A; /* (#642 Medium: New mode's layers find a town building material and its atlas by _A at every tier and draw it lean; Classic reads _A on lean materials only, leanV2) */
  if (lean && !ground && !solid) twin(mat, buildingMaterial({ cellPx, interiors, ground, glass, lean, solid: true }));
  return mat;
}

// Instanced roof furniture (realCity.js FurnK: water tanks, bulkheads, plant rooms, rooftop units, hatches): the
// building material over a unit shape per kind, what the merged meshes keep per vertex given per instance instead.
// Per vertex (the unit shape): fv = [cell (255: the instance's wall cell, 254: its top cell), colour (0: the instance's
// first, 1: its second, 2: steel), uv mode, 1 if it stays aligned to the world's axes whatever the instance's yaw (a
// tank's lathed staves and roof, as MeshW.lathe draws them)], fe = [a, b]: its height a + b * fl metres more (fixed
// parts of a tank: its platform's depth, the legs). Per instance: instanceMatrix (yaw and size: the unit shape scaled),
// fi = [wall cell, top cell, building seed, height above the floor (atl.y, atl.z)], fcA / fcB (linear bytes), fl (a
// tank's legs; a box top's uv metres a repeat), dmg (destruction.js, as the merged meshes'). The uv modes give what
// MeshW writes for the shape at that size: 1 / 2 a wall along x / z (MeshW.wall: whole bays of 3 m, floors of 3 m),
// 3 a top (MeshW.poly: metres / fl), 4 a tank platform's beams (0.4 m deep), 5 its staves (bays round it), 6 its roof
// (metres / 3: the unit uv times the diameter).
export function furnMaterial(opts, steel) {
  const mat = buildingMaterial(opts);
  { const L = mat.look; setLook(mat, () => L.key + 'f', [], {}, L); }
  if (mat.solidTwin) twin(mat, furnMaterial({ ...opts, solid: true }, steel));
  return mat;
}

// ---------------- geometry builder ----------------
const _c = new THREE.Color();
/* #642 vehicles rest: the towns' walls' far level in New mode (kern/village.h Mesh::cut: each cut wall also written whole; d: the
   core's level distance, src/gfx/layers/towns.js). A page global a tool sets before the game loads turns it off
   (__skyTownFar, or every lod-far level: __skyLodFar): the build before, for picture pairs */
export const TOWN_FAR = { on: globalThis.__skyTownFar !== false && globalThis.__skyLodFar !== false, d: 1000 };
export class Builder {
  constructor() { this.cap = 0; this.ni = 0; this.idx = new Uint32Array(1024); this.n = 0; this._grow(256); this.setFrame(0, 0, 0, 0); this.seed = 0; this.lyOff = 0; } // (lyOff: atl.z's datum above the frame's base)
  // typed, growable vertex storage (a big town is ~1M vertices: plain JS arrays would cost hundreds of MB)
  _grow(need) {
    if (need <= this.cap) return;
    const cap = Math.max(need, this.cap * 2), cp = (A, T, k) => { const b = new T(cap * k); if (A) b.set(A.subarray(0, this.n * k)); return b; };
    this.pos = cp(this.pos, Float32Array, 3); this.nor = cp(this.nor, Int8Array, 3); this.uv = cp(this.uv, Float32Array, 2); this.col = cp(this.col, Uint8Array, 3); this.atl = cp(this.atl, Uint8Array, 4); this.cap = cap;
  }
  setFrame(x, y, z, yaw) { this.fx = x; this.fy = y; this.fz = z; this.cs = Math.cos(yaw); this.sn = Math.sin(yaw); return this; }
  get yaw() { return Math.atan2(this.sn, this.cs); }
  _v(p, nx, ny, nz, u, v, cell, cr, cg, cb) {
    const { cs, sn } = this, i = this.vn++;
    this.pos[i * 3] = this.fx + p[0] * cs + p[2] * sn; this.pos[i * 3 + 1] = this.fy + p[1]; this.pos[i * 3 + 2] = this.fz - p[0] * sn + p[2] * cs;
    this.nor[i * 3] = Math.round((nx * cs + nz * sn) * 127); this.nor[i * 3 + 1] = Math.round(ny * 127); this.nor[i * 3 + 2] = Math.round((-nx * sn + nz * cs) * 127);
    this.uv[i * 2] = u; this.uv[i * 2 + 1] = v; this.col[i * 3] = cr; this.col[i * 3 + 1] = cg; this.col[i * 3 + 2] = cb;
    this.atl[i * 4] = cell; this.atl[i * 4 + 1] = this.seed; this.atl[i * 4 + 2] = Math.max(0, Math.min(255, Math.round((p[1] - this.lyOff + LY0) * LYS))); // (height above the frame's base: LY0 below it to 60 m above, 1/4 m steps)
  }
  // a stored shape (tools/models/airport.mjs), put in the frame
  append({ pos, nor, uv, col, atl, idx }) {
    const n = pos.length / 3, o = this.n, { cs, sn } = this, turned = sn !== 0 || cs !== 1; this._grow(o + n);
    if (this.ni + idx.length > this.idx.length) { const b = new Uint32Array(Math.max(this.idx.length * 2, this.ni + idx.length)); b.set(this.idx); this.idx = b; }
    this.nor.set(nor, o * 3); this.uv.set(uv, o * 2); this.col.set(col, o * 3); this.atl.set(atl, o * 4);
    for (let i = 0, k = o * 3; i < pos.length; i += 3, k += 3) {
      this.pos[k] = this.fx + pos[i] * cs + pos[i + 2] * sn; this.pos[k + 1] = this.fy + pos[i + 1]; this.pos[k + 2] = this.fz - pos[i] * sn + pos[i + 2] * cs;
      if (turned) { const x = nor[i], z = nor[i + 2]; this.nor[k] = Math.round(x * cs + z * sn); this.nor[k + 2] = Math.round(-x * sn + z * cs); }
    }
    for (let i = 0; i < idx.length; i++) this.idx[this.ni + i] = idx[i] + o; this.n += n; this.ni += idx.length;
  }
  // quad p0..p3 counter-clockwise seen from the front (p0 bottom-left), uv given per corner
  quad(p0, p1, p2, p3, uvs, cell, col) { this._poly(p2 === p3 ? [p0, p1, p2] : [p0, p1, p2, p3], uvs, cell, col); }
  tri(p0, p1, p2, uvs, cell, col) { this._poly([p0, p1, p2], uvs, cell, col); }
  _poly(P, uvs, cell, col) {
    const p0 = P[0], p1 = P[1], p3 = P[P.length - 1];
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2], bx = p3[0] - p0[0], by = p3[1] - p0[1], bz = p3[2] - p0[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    _c.set(col); const cr = Math.round(Math.min(1, _c.r) * 255), cg = Math.round(Math.min(1, _c.g) * 255), cb = Math.round(Math.min(1, _c.b) * 255);
    const o = this.n; this._grow(o + 4); this.vn = o;
    if (this.ni + 6 > this.idx.length) { const b = new Uint32Array(this.idx.length * 2); b.set(this.idx); this.idx = b; }
    for (let i = 0; i < P.length; i++) this._v(P[i], nx, ny, nz, uvs[i * 2], uvs[i * 2 + 1], cell, cr, cg, cb);
    const I = this.idx, k = this.ni;
    if (P.length === 3) { I[k] = o; I[k + 1] = o + 1; I[k + 2] = o + 2; this.ni += 3; this.n += 3; } else { I[k] = o; I[k + 1] = o + 1; I[k + 2] = o + 2; I[k + 3] = o; I[k + 4] = o + 2; I[k + 5] = o + 3; this.ni += 6; this.n += 4; }
  }
  // a flat polygon of many triangles sharing its vertices (one normal: the plane's; triangles
  // counter-clockwise seen from the front): pts [[x, y, z]], uv [[u, v]], tris [[a, b, c]] indices into pts
  fan(pts, uv, tris, cell, col) {
    if (!tris.length) return;
    let nx = 0, ny = 0, nz = 0; // (the triangles' area-weighted normal: a sliver's alone could be zero, NaN in the shader)
    for (const [i0, i1, i2] of tris) {
      const p0 = pts[i0], p1 = pts[i1], p2 = pts[i2], ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2], bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
      nx += ay * bz - az * by; ny += az * bx - ax * bz; nz += ax * by - ay * bx;
    }
    const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return; nx /= l; ny /= l; nz /= l;
    _c.set(col); const cr = Math.round(Math.min(1, _c.r) * 255), cg = Math.round(Math.min(1, _c.g) * 255), cb = Math.round(Math.min(1, _c.b) * 255);
    const o = this.n; this._grow(o + pts.length); this.vn = o;
    while (this.ni + tris.length * 3 > this.idx.length) { const b = new Uint32Array(this.idx.length * 2); b.set(this.idx); this.idx = b; }
    for (let i = 0; i < pts.length; i++) this._v(pts[i], nx, ny, nz, uv[i][0], uv[i][1], cell, cr, cg, cb);
    for (const [a, b, c] of tris) { this.idx[this.ni++] = o + a; this.idx[this.ni++] = o + b; this.idx[this.ni++] = o + c; }
    this.n += pts.length;
  }
  // both faces of a thin panel (railings, fences, signs)
  panel(p0, p1, p2, p3, cell, col, s = 3, uvs = null) {
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) / s, H = Math.hypot(p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]) / s, u = uvs || [0, 0, L, 0, L, H, 0, H];
    this.quad(p0, p1, p2, p3, u, cell, col); this.quad(p1, p0, p3, p2, [u[2], u[3], u[0], u[1], u[6], u[7], u[4], u[5]], cell, col);
  }
  // vertical wall from (ax,az) to (bx,bz) seen from outside; u = whole bays, v = floors
  // (yf: the floor datum, v = 0 there; u0: the first bay's number, a facade program's door goes in bay 0)
  wall(ax, az, bx, bz, y0, y1, cell, col, bay = 3, fl = 3, u0 = 0, yf = 0) {
    if (facadeSpec(cell)?.gH > 0 && y1 > 56 && y0 < 54) { this.wall(ax, az, bx, bz, y0, 55, cell, col, bay, fl, u0, yf); this.wall(ax, az, bx, bz, 55, y1, cell, col, bay, fl, u0, yf); return; } // (atl.z stops 60 m up: LY0)
    const L = Math.hypot(bx - ax, bz - az), nb = Math.max(1, Math.round(L / bay)), v0 = (y0 - yf) / fl, v1 = (y1 - yf) / fl;
    this.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], [u0, v0, u0 + nb, v0, u0 + nb, v1, u0, v1], cell, col);
  }
  // oriented box: centre (cx,cz), along-axis (ux,uz) half length hu, half depth hn, from y0 to y1. sides: which of the
  // four sides to write (0 faces +n, 1 +u, 2 -n, 3 -u; n = (-uz, ux)), default all
  obox(cx, cz, ux, uz, hu, hn, y0, y1, cell, col, { top = true, s = 3, sides = null } = {}) {
    const nx = -uz, nz = ux, c = (a, b) => [cx + ux * a + nx * b, 0, cz + uz * a + nz * b];
    const P = [c(-hu, hn), c(hu, hn), c(hu, -hn), c(-hu, -hn)];
    for (let k = 0; k < 4; k++) { if (sides && !sides.includes(k)) continue; const p = P[k], q = P[(k + 1) % 4]; this.plainQuad([p[0], y0, p[2]], [q[0], y0, q[2]], [q[0], y1, q[2]], [p[0], y1, p[2]], cell, col, s); }
    if (top) this.plainQuad([P[0][0], y1, P[0][2]], [P[1][0], y1, P[1][2]], [P[2][0], y1, P[2][2]], [P[3][0], y1, P[3][2]], cell, col, s); // (counter-clockwise from above: faces up)
  }
  // plain surface with metre-scaled uv (no windows), any orientation
  plainQuad(p0, p1, p2, p3, cell, col, s = 3) {
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) / s, H = Math.hypot(p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]) / s;
    this.quad(p0, p1, p2, p3, [0, 0, L, 0, L, H, 0, H], cell, col);
  }
  // axis-aligned box (local), sides + top (+bottom)
  box(cx, y0, cz, w, h, d, cell, col, { top = true, bottom = false, topCell = cell, topCol = col, s = 3 } = {}) {
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, y1 = y0 + h;
    this.plainQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], cell, col, s);
    this.plainQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], cell, col, s);
    this.plainQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], cell, col, s);
    this.plainQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], cell, col, s);
    if (top) this.plainQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], topCell, topCol, s);
    if (bottom) this.plainQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], cell, col, s);
  }
  // upright cylinder / cone frustum (local), optional flat cap
  cyl(cx, cz, y0, y1, r0, r1, seg, cell, col, { cap = false, capCol = col, capCell = cell, s = 3 } = {}) {
    const circ = 2 * Math.PI * Math.max(r0, r1), us = Math.max(1, Math.round(circ / s));
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
      const p = (a, r, y) => [cx + Math.sin(a) * r, y, cz + Math.cos(a) * r];
      const u0 = (k / seg) * us, u1 = ((k + 1) / seg) * us, v1 = (y1 - y0) / s;
      this.quad(p(a0, r0, y0), p(a1, r0, y0), p(a1, r1, y1), p(a0, r1, y1), [u0, 0, u1, 0, u1, v1, u0, v1], cell, col);
      if (cap && r1 > 0.01) this.tri(p(a0, r1, y1), p(a1, r1, y1), [cx, y1, cz], [0, 0, 1, 0, 0.5, 0.5], capCell, capCol);
    }
  }
  dome(cx, cz, y0, r, seg, rings, cell, col) {
    for (let j = 0; j < rings; j++) {
      const b0 = (j / rings) * Math.PI / 2, b1 = ((j + 1) / rings) * Math.PI / 2;
      this.cyl(cx, cz, y0 + Math.sin(b0) * r, y0 + Math.sin(b1) * r, Math.cos(b0) * r, Math.cos(b1) * r, seg, cell, col);
    }
  }
  // gable roof over a w x d footprint, ridge along z. Gable ends filled with wallCell. The roof has thickness (fascia
  // and barge boards), a soffit underneath, a ridge cap; gutters + downpipes go to the detail builder.
  gable(w, d, y, rise, over, cell, col, wallCell, wallCol, { under = null, ends = true, overZ = over, overN = over, trim = C.TRIM, trimCol = 0xf0eee8, th = 0.22 } = {}) {
    // (overN: the eave overhang on the -x side, when it differs: a veranda under the roof carried on down)
    const hw = w / 2, ex = hw + over, exN = hw + overN, ez = d / 2 + overZ, ye = y - over * rise / hw, yeN = y - overN * rise / hw, yr = y + rise, sl = Math.hypot(ex, yr - ye) / 3, slN = Math.hypot(exN, yr - yeN) / 3, L = (2 * ez) / 3;
    this.quad([ex, ye, ez], [ex, ye, -ez], [0, yr, -ez], [0, yr, ez], [0, 0, L, 0, L, sl, 0, sl], cell, col);
    this.quad([-exN, yeN, -ez], [-exN, yeN, ez], [0, yr, ez], [0, yr, -ez], [0, 0, L, 0, L, slN, 0, slN], cell, col);
    if (ends) {
      const z = d / 2, v = rise / 3, u = w / 3;
      this.tri([-hw, y, z], [hw, y, z], [0, yr, z], [0, y / 3, u, y / 3, u / 2, y / 3 + v], wallCell, wallCol);
      this.tri([hw, y, -z], [-hw, y, -z], [0, yr, -z], [0, y / 3, u, y / 3, u / 2, y / 3 + v], wallCell, wallCol);
    }
    if (over > 0.05 || overZ > 0.05) {
      const t = th, yb = ye - t, ybN = yeN - t, yrb = yr - t;
      // soffit (underside), slightly below the roof plane = visible thickness
      const sc = under ?? trim, scol = under != null ? 0xffffff : trimCol;
      this.quad([0, yrb, ez], [0, yrb, -ez], [ex, yb, -ez], [ex, yb, ez], [0, 0, L, 0, L, sl, 0, sl], sc, scol);
      this.quad([0, yrb, -ez], [0, yrb, ez], [-exN, ybN, ez], [-exN, ybN, -ez], [0, 0, L, 0, L, slN, 0, slN], sc, scol);
      // fascia along the eaves
      this.plainQuad([ex, yb, ez], [ex, yb, -ez], [ex, ye, -ez], [ex, ye, ez], trim, trimCol);
      this.plainQuad([-exN, ybN, -ez], [-exN, ybN, ez], [-exN, yeN, ez], [-exN, yeN, -ez], trim, trimCol);
      // barge boards along the rakes
      for (const z of [ez, -ez]) {
        const f = z > 0 ? 1 : -1;
        if (f > 0) { this.plainQuad([0, yrb, z], [ex, yb, z], [ex, ye, z], [0, yr, z], trim, trimCol); this.plainQuad([-exN, ybN, z], [0, yrb, z], [0, yr, z], [-exN, yeN, z], trim, trimCol); }
        else { this.plainQuad([ex, yb, z], [0, yrb, z], [0, yr, z], [ex, ye, z], trim, trimCol); this.plainQuad([0, yrb, z], [-exN, ybN, z], [-exN, yeN, z], [0, yr, z], trim, trimCol); }
      }
    }
    // ridge cap
    const rcw = 0.22, rcy = rcw * rise / ex;
    this.quad([rcw, yr - rcy + 0.02, ez], [rcw, yr - rcy + 0.02, -ez], [0, yr + 0.12, -ez], [0, yr + 0.12, ez], [0, 0, L, 0, L, 0.1, 0, 0.1], cell, _c.set(col).multiplyScalar(0.8).getHex());
    this.quad([-rcw, yr - rcy + 0.02, -ez], [-rcw, yr - rcy + 0.02, ez], [0, yr + 0.12, ez], [0, yr + 0.12, -ez], [0, 0, L, 0, L, 0.1, 0, 0.1], cell, _c.set(col).multiplyScalar(0.8).getHex());
  }
  // hip roof (or pyramid when square), with fascia, soffit, hip caps on all four sides
  hip(w, d, y, rise, over, cell, col, { trim = C.TRIM, trimCol = 0xf0eee8, th = 0.2 } = {}) {
    const ex = w / 2 + over, ez = d / 2 + over, ye = y - over * rise / (w / 2), yr = y + rise, rz = Math.max(0, ez - ex), slx = Math.hypot(ex, yr - ye) / 3, slz = Math.hypot(ez - rz, yr - ye) / 3;
    this.quad([ex, ye, ez], [ex, ye, -ez], [0, yr, -rz], [0, yr, rz], [0, 0, 2 * ez / 3, 0, (ez + rz) / 3, slx, (ez - rz) / 3, slx], cell, col);
    this.quad([-ex, ye, -ez], [-ex, ye, ez], [0, yr, rz], [0, yr, -rz], [0, 0, 2 * ez / 3, 0, (ez + rz) / 3, slx, (ez - rz) / 3, slx], cell, col);
    this.tri([-ex, ye, ez], [ex, ye, ez], [0, yr, rz], [0, 0, 2 * ex / 3, 0, ex / 3, slz], cell, col);
    this.tri([ex, ye, -ez], [-ex, ye, -ez], [0, yr, -rz], [0, 0, 2 * ex / 3, 0, ex / 3, slz], cell, col);
    if (over > 0.05) {
      const yb = ye - th;
      const c = [[ex, ez], [ex, -ez], [-ex, -ez], [-ex, ez]];
      for (let k = 0; k < 4; k++) { const p = c[k], q = c[(k + 1) % 4]; this.plainQuad([p[0], yb, p[1]], [q[0], yb, q[1]], [q[0], ye, q[1]], [p[0], ye, p[1]], trim, trimCol); }
      const ix = w / 2, iz = d / 2; // soffit ring: from the fascia in to the wall line
      const ci = [[ix, iz], [ix, -iz], [-ix, -iz], [-ix, iz]];
      for (let k = 0; k < 4; k++) { const p = c[k], q = c[(k + 1) % 4], pi = ci[k], qi = ci[(k + 1) % 4]; this.plainQuad([q[0], yb, q[1]], [p[0], yb, p[1]], [pi[0], y - 0.05, pi[1]], [qi[0], y - 0.05, qi[1]], trim, trimCol); }
    }
  }
  // lean-to (shed) roof: high edge at -z, low edge at +z
  shedRoof(w, d, y, rise, over, cell, col, wallCell, wallCol) {
    const ex = w / 2 + over, ez = d / 2 + over, yl = y - over * rise / d, yh = y + rise + over * rise / d, sl = Math.hypot(2 * ez, yh - yl) / 3;
    this.quad([-ex, yl, ez], [ex, yl, ez], [ex, yh, -ez], [-ex, yh, -ez], [0, 0, 2 * ex / 3, 0, 2 * ex / 3, sl, 0, sl], cell, col);
    this.quad([ex, yl - 0.18, ez], [-ex, yl - 0.18, ez], [-ex, yh - 0.18, -ez], [ex, yh - 0.18, -ez], [0, 0, 1, 0, 1, 1, 0, 1], C.TRIM, 0xe8e6e0);
    this.plainQuad([-ex, yl - 0.18, ez], [ex, yl - 0.18, ez], [ex, yl, ez], [-ex, yl, ez], C.TRIM, 0xe8e6e0);
    const hd = d / 2, hw = w / 2;
    this.tri([hw, y, hd], [hw, y, -hd], [hw, y + rise, -hd], [0, 0, d / 3, 0, d / 3, rise / 3], wallCell, wallCol);
    this.tri([-hw, y, -hd], [-hw, y, hd], [-hw, y + rise, -hd], [0, 0, d / 3, 0, 0, rise / 3], wallCell, wallCol);
    this.plainQuad([hw, y, -hd], [-hw, y, -hd], [-hw, y + rise, -hd], [hw, y + rise, -hd], wallCell, wallCol);
  }
  // flat roof with a parapet (walls must already reach y + ph) and a coping
  flat(w, d, y, ph, cell, col, wallCell, wallCol) {
    const hw = w / 2, hd = d / 2, i = 0.3;
    this.plainQuad([-hw + i, y, hd - i], [hw - i, y, hd - i], [hw - i, y, -hd + i], [-hw + i, y, -hd + i], cell, col);
    if (ph > 0.05) {
      const a = [[-hw + i, hd - i], [hw - i, hd - i], [hw - i, -hd + i], [-hw + i, -hd + i]];
      for (let k = 0; k < 4; k++) { const p = a[k], q = a[(k + 1) % 4]; this.plainQuad([q[0], y, q[1]], [p[0], y, p[1]], [p[0], y + ph, p[1]], [q[0], y + ph, q[1]], wallCell, wallCol); }
      const o = [[-hw - 0.06, hd + 0.06], [hw + 0.06, hd + 0.06], [hw + 0.06, -hd - 0.06], [-hw - 0.06, -hd - 0.06]], cc = 0xe0ddd6, yc = y + ph + 0.08;
      for (let k = 0; k < 4; k++) { const p = o[k], q = o[(k + 1) % 4], pi = a[k], qi = a[(k + 1) % 4]; this.plainQuad([p[0], yc, p[1]], [q[0], yc, q[1]], [qi[0], yc, qi[1]], [pi[0], yc, pi[1]], C.CONCRETE, cc); this.plainQuad([p[0], y + ph, p[1]], [q[0], y + ph, q[1]], [q[0], yc, q[1]], [p[0], yc, p[1]], C.CONCRETE, cc); }
    }
  }
  // walls around a w x d footprint from y0 to y1; front (+z) can have its own cell and a door in the middle bay
  walls(w, d, y0, y1, cell, col, { front = cell, side = cell, back = side, door = null, fl = 3, doorAt = 0.5 } = {}) {
    const hw = w / 2, hd = d / 2;
    if (door != null) {
      const nb = Math.max(1, Math.round(w / 3)), bw = w / nb, k = Math.min(nb - 1, Math.floor(nb * doorAt)), xa = -hw + k * bw, xb = xa + bw, y2 = Math.min(y1, Math.max(y0 + fl, fl));
      if (k > 0) this.wall(-hw, hd, xa, hd, y0, y2, front, col, bw, fl);
      this.wall(xa, hd, xb, hd, y0, y2, door, col, bw, fl);
      if (k < nb - 1) this.wall(xb, hd, hw, hd, y0, y2, front, col, bw, fl);
      if (y1 > y2 + 0.01) this.wall(-hw, hd, hw, hd, y2, y1, front, col, 3, fl);
    } else this.wall(-hw, hd, hw, hd, y0, y1, front, col, 3, fl);
    this.wall(hw, hd, hw, -hd, y0, y1, side, col, 3, fl);
    this.wall(hw, -hd, -hw, -hd, y0, y1, back, col, 3, fl);
    this.wall(-hw, -hd, -hw, hd, y0, y1, side, col, 3, fl);
  }
  // a visible plinth / foundation band around the footprint
  plinth(w, d, h, cell = C.CONCRETE, col = 0xb8b4ac) { this.box(0, -0.6, 0, w + 0.12, h + 0.6, d + 0.12, cell, col, { top: false }); }
  toGeometry() {
    const g = new THREE.BufferGeometry();
    const n = this.n;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.slice(0, n * 3), 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, n * 2), 2));
    g.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, n * 3), 3, true));
    g.setAttribute('atl', new THREE.BufferAttribute(this.atl.slice(0, n * 4), 4, false));
    g.setAttribute('dmg', dmgAttr(n, this.dmgW));
    if (cutCells(g.attributes.atl.array, n) || this.dmgW?.some((r) => r[2])) g.attributes.dmg.cut = true; // (useSolid)
    const I = this.idx.subarray(0, this.ni);
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? I.slice() : Uint16Array.from(I), 1));
    this.pos = this.nor = this.uv = this.col = this.atl = null; this.idx = new Uint32Array(0); this.cap = 0; // free the staging buffers
    g.computeBoundingBox(); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere()); // (the sphere round the box: one pass over the vertices, not two, #371)
    this.geo = g; // (destruction.js finds a building's vertices through the builder that wrote them)
    return g;
  }
  get empty() { return this.n === 0; }
}
