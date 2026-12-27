// A sharper photograph of a part of a place, for the squares there (kern/sheets.h CLOSE_PIC; made by tools/realworld/closephoto.py, stored as the place's own are: photos.js). Fetched once the
// squares are drawn: till it is in, they wear the place's own. A sample so far: from the Grand Canyon's south rim down to the river.
import * as THREE from 'three';
import { TEXFMT } from './gfx/gfx.js';
import { open } from './photos.js';
import { samplerOf } from './gfx/layers/groundKit.js';

export const CLOSE = { canyon: { x0: -4800, z0: -17600, size: 4800, sizes: [4, 2] } }, BLOCK = 8, HAS = new WeakMap(); // (its corner and side, m; sizes in 1024s: one square of it is whole squares of ground)
function begun(W, id, C, gfx) {
  const h = { t: null }, f = globalThis.SKY_PHOTOS === false ? null : (gfx.raw || gfx).pictureFormat?.(BLOCK, BLOCK); HAS.set(W, h); if (!f) return h;
  open([C.sizes.map((k) => `assets/real/${id}/close-${k}k.ktx2`)], { [BLOCK]: TEXFMT[f] }).then(([p]) => {
    p.px = null; if (W.disposed) return; const t = new THREE.Texture(p); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; h.t = t;
  }).catch((e) => console.error('[close photo]', e.message)); return h;
}
// a frame's: v[3 to 7], as kern/show.h has them
export function closeUp(ctx, v, W) {
  const C = CLOSE[W.loc?.id]; if (!C) { v[3] = v[5] = v[6] = v[7] = 0; return; } const h = HAS.get(W) || begun(W, W.loc.id, C, ctx.gfx), id = h.t ? ctx.kit.tex(h.t) || 0 : 0;
  v[3] = id; v[4] = id ? samplerOf(h.t, ctx.kit.aniso) : 0; v[5] = C.x0; v[6] = C.z0; v[7] = 1 / C.size;
}
