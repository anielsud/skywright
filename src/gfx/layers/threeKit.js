// What the draw side takes from a three geometry (its indices, its box: src/shedK.js, src/thingsK.js, tunnel.js), and the building material's tables and what of them changes by the frame.
import * as THREE from 'three';
import { FAC_UTEX, codeTable, DMG, DMG_SLOTS, DMG_HOLES } from '../../buildings.js';
import { NCELL, NFAC, FACADES } from '../../facades.js';

export function indexOf(g) {
  const n = g.attributes.position.count;
  if (g.index) { const a = g.index.array; return n > 65535 || a instanceof Uint32Array ? Uint32Array.from(a) : Uint16Array.from(a); }
  return n > 65535 ? Uint32Array.from({ length: n }, (_, i) => i) : Uint16Array.from({ length: n }, (_, i) => i);
}
export function boxOf(g) { g.boundingBox || g.computeBoundingBox(); const b = g.boundingBox, c = b.getCenter(new THREE.Vector3()), h = b.getSize(new THREE.Vector3()).multiplyScalar(0.5); return { center: [c.x, c.y, c.z], half: [h.x + 1e-3, h.y + 1e-3, h.z + 1e-3] }; }

// the facade programs' words (FAC_UTEX, RGBA32UI 1 x NFAC) as building_low's float table: texel 0 the low halves, 1 the high
function facHalves() { const U = FAC_UTEX.image.data, out = new Float32Array(NFAC * 2 * 4); for (let r = 0; r < NFAC; r++) for (let c = 0; c < 4; c++) { const w = U[r * 4 + c]; out[r * 8 + c] = w & 0xffff; out[r * 8 + 4 + c] = w >>> 16; } return out; }
// the tables building_low reads besides the atlas (per layer: the facade words, per-code constants, damage slots)
export function bldTables(ctx) {
  if (ctx.bt) return ctx.bt;
  const g = ctx.gfx, tex = (w, h, format, data) => { const id = ctx.texture({ width: w, height: h, format }); g.textureData(id, data, { width: w, height: h }); return id; };
  return (ctx.bt = { fac: tex(2, NFAC, 'rgba32f', facHalves()), facVer: FAC_UTEX.version, codes: tex(NCELL, 2, 'rgba32f', codeTable()), dmg: tex(1 + DMG_HOLES, DMG_SLOTS, 'rgba32f', DMG.data), dmgVer: DMG.tex.version, one: tex(1, 1, 'rgba32f', new Float32Array(4)) });
}
// a frame: the tables again when their numbers have changed (new facade programs, damage)
export function bldFrame(ctx) {
  const T = ctx.bt; if (!T) return;
  FACADES.pull(); if (FAC_UTEX.version !== T.facVer) { ctx.gfx.textureData(T.fac, facHalves(), { width: 2, height: NFAC }); T.facVer = FAC_UTEX.version; }
  if (DMG.tex.version !== T.dmgVer) { ctx.gfx.textureData(T.dmg, DMG.data, { width: 1 + DMG_HOLES, height: DMG_SLOTS }); T.dmgVer = DMG.tex.version; }
}
