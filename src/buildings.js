// Procedural buildings: one facade/roof/ground texture atlas (CC0 ambientCG photo materials with
// painted windows, doors, shutters and signs on top), a geometry builder that writes many buildings into a single
// merged mesh (one draw call per chunk), and a kit of building shapes per location style.
// The one building material does the expensive-looking things in the fragment shader: recessed windows (a ray
// through the window reveal), interior-mapped rooms behind the glass (walls, floor, ceiling, furniture, curtains,
// blinds; lit at night with varied colour temperatures), sky reflections on the glass, normal + roughness maps,
// rain streaks, splash dirt at the base of walls and moss/soot on roofs.
import * as THREE from 'three';
import { FOG, LEAN_U } from './shaders.js';
import { packK } from './atlasK.js';
import { cutCells } from './tallAssemble.js'; // (a writer's vertices: any in a cut-out cell)
import { C, NCELL, NFAC, FAC_DATA, facade, facadeSpec, floodlit, linHex, tierCells, TIER, LY0, LYS, onFacade } from './facades.js';
import { setLook } from './matLook.js';
export { C, facade, facadeSpec, floodlit, linHex, tierCells, TIER, LY0, LYS };

// ---------------- atlas layout ----------------
export const COLS = 8, ROWS = 8, PAD = 1 / 16; // PAD: gutter per side, fraction of a slot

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

// The facade atlas's pictures, painted by tools/bake/walls.py (tools/bake/walls/paint.js) and stored without loss: colour (its alpha: cut-outs), masks (window, tint,
// roughness) and relief (above Low only, which has no use for it), at each quality's cell size, and the cells' averages: AVG_ROWS rows a size, one after the other.
export const WALLS = [[128, 'low'], [192, 'medium'], [256, 'high'], [384, 'ultra']], AVG_ROWS = 3;
export const wallPx = (q) => (WALLS.find((w) => w[1] === q) || WALLS[2])[0]; // (a quality's cell size)
const PLAIN = { map: [196, 190, 180, 255], data: [0, 0, 217, 255], nrm: [128, 128, 255, 255] }, FILES = { map: 'colour', data: 'masks', nrm: 'relief' };
const _atlases = new Map();
// a picture's bytes, the bottom row first
async function pixels(url, W) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'flipY' });
  if (b.width !== W) throw new Error(`${url}: ${b.width} across, not ${W}`); const c = new OffscreenCanvas(b.width, b.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); b.close(); return new Uint8Array(g.getImageData(0, 0, c.width, c.height).data.buffer);
}
// the atlas at a cell size: its textures (map, data, nrm, avg). Plain till its pictures are in (ready: a start waits for that), then filled in where it is
export function buildingAtlas(cellPx = 256) {
  let A = _atlases.get(cellPx); if (A) return A; const W = cellPx * COLS, H = cellPx * ROWS, at = WALLS.findIndex((w) => w[0] === cellPx), name = WALLS[at][1];
  const tex = (k) => { const d = new Uint8Array(W * H * 4); new Uint32Array(d.buffer).fill(new Uint32Array(Uint8Array.from(PLAIN[k]).buffer)[0]); const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.UnsignedByteType); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
  A = { cellPx, map: tex('map'), data: tex('data'), nrm: name === 'low' ? null : tex('nrm'), avg: new THREE.DataTexture(new Uint8Array(NCELL * 4 * AVG_ROWS).fill(190), NCELL, AVG_ROWS, THREE.RGBAFormat, THREE.UnsignedByteType), ready: null };
  A.map.colorSpace = THREE.SRGBColorSpace; A.avg.magFilter = A.avg.minFilter = THREE.NearestFilter; A.avg.generateMipmaps = false; A.avg.needsUpdate = true; _atlases.set(cellPx, A);
  if (typeof createImageBitmap === 'undefined') return A; /* (Node) */
  const keys = ['map', 'data', 'nrm'].filter((k) => A[k]), avg = async () => { const r = await fetch('assets/walls/averages.bin'); if (!r.ok) throw new Error(`averages.bin: ${r.status}`); const n = NCELL * 4 * AVG_ROWS; return new Uint8Array(await r.arrayBuffer(), at * n, n); };
  A.ready = Promise.all([avg(), ...keys.map((k) => pixels(`assets/walls/${name}-${FILES[k]}.webp`, W))]).then(([a, ...P]) => {
    A.avg.image.data.set(a); keys.forEach((k, i) => { A[k].image.data = P[i]; }); for (const t of [A.avg, ...keys.map((k) => A[k])]) t.needsUpdate = true; if (A.packTex) packAtlas(A); return true;
  }).catch((e) => { console.warn('walls:', e.message); _atlases.delete(cellPx); return false; }); /* (plain walls; asked for again with the next place) */
  return A;
}
// the pictures of one size on their way, before a World wants them -> when they're in (never rejects)
export const prewarmAtlas = (cellPx) => buildingAtlas(cellPx).ready;


// Low (#480): the colour atlas with the window and tint masks (tData's r, g) in its alpha, for the lean walls that cut
// nothing out (one texture read a pixel instead of two). a = 0.5 + 0.5 * tint - 0.5 * window: the two never overlap in
// a cell (a window's glass is never tinted), and a filtered mix of a window and a tinted wall reads as a frame (neither)
export function packAtlas(A) {
  const { data: col, width: W, height: H } = A.map.image, d = A.data.image.data;
  const out = A.packTex ? A.packTex.image.data : new Uint8Array(W * H * 4);
  if (!packK(col, d, W, H, out)) for (let i = 0; i < out.length; i += 4) { out[i] = col[i]; out[i + 1] = col[i + 1]; out[i + 2] = col[i + 2]; out[i + 3] = Math.max(0, Math.min(255, Math.round(127.5 + 0.5 * d[i + 1] - 0.5 * d[i]))); } // (compiled: atlasK.js)
  if (!A.packTex) {
    const t = (A.packTex = new THREE.DataTexture(out, W, H, THREE.RGBAFormat, THREE.UnsignedByteType));
    t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.wrapS = A.map.wrapS; t.wrapT = A.map.wrapT; t.anisotropy = LEAN_ANISO;
  }
  A.packTex.needsUpdate = true;
  return A.packTex;
}
const LEAN_ANISO = 2; // (the full atlas: 8. Lean walls seen edge-on from the air blur sooner: each anisotropic tap is another read)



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
// read one texture, packAtlas's (colour + window/tint masks), at anisotropy 2.
function leanV2(m) {
  m.defines.BLD_FV = ''; if (m._pack) m.defines.BLD_PACK = '';
  m.map = m._pack ? (m._A.packTex || packAtlas(m._A)) : m._A.map;
}
export function buildingMaterial({ cellPx = 256, interiors = true, ground = false, glass = false, lean = false, solid = false } = {}) {
  const A = buildingAtlas(cellPx);
  if (lean) interiors = false;
  if (!lean || ground) solid = false;
  const mat = lean ? new THREE.MeshLambertMaterial({ map: A.map, vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0, alphaTest: ground || solid ? 0 : 0.5 })
    : new THREE.MeshStandardMaterial({ map: A.map, normalMap: A.nrm, vertexColors: true, roughness: 1, metalness: 0, emissive: 0xffffff, emissiveIntensity: 0, alphaTest: ground ? 0 : 0.5 });
  if (ground) { mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -6; }
  mat.normalScale?.set(1, 1);
  const U = { tData: { value: A.data }, tAvg: { value: A.avg }, tFac: { value: FAC_TEX }, tFacU: { value: FAC_UTEX }, uRect: { value: rectArr() }, uCP: { value: parArr() } };
  setLook(mat, () => 'bldg6' + (interiors ? 'i' : '') + (ground ? 'g' : '') + (glass ? 'q' : '') + (lean ? 'l' : '') + (solid ? 's' : '') + (lean ? '2' : ''), [FOG, U, BLD_U, DMG.U]);
  mat.defines = { ...(mat.defines || {}), ...(interiors ? { BLD_INTERIOR: '' } : {}), ...(glass ? { BLD_GLASS: '' } : {}), ...(lean ? { BLD_LEAN: '' } : {}) };
  if (lean) { mat._A = A; mat._pack = solid || ground; leanV2(mat); }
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
