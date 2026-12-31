// A place's photograph near the player, sharper than the whole one (photos.js) can be: tiles of it (assets/real/<id>/photo/<i>_<j>.avif, tools/realworld/phototiles.py), each TILE m a side, in one picture that
// goes round and round over the ground: N x N of them, tile (i, j) at (i mod N, j mod N), so that nothing in it moves as the player does: a tile that is left behind makes room for the one N further on.
//   which, and what is shown of them, is C++'s (kern/nearPhoto.h, the app's too); here: the files, the worker that opens them (nearPhotoWorker.js), the picture
//   how sharp a tile is, is the tile's own: on plain ground it is stored coarser, and drawn up here
import { SAMPLER } from './gfx/gfx.js';
import { siteBytes } from './packs.js';
import { noWorld } from './worldK.js';

export const PLACES = new Set(['canyon', 'lauterbrunnen']); // (those there are tiles of)
export const PX = 1024, LEVELS = 9; // (a tile's texels across, whatever it is stored at; 1024 down to 4)
const ETC2 = 64; // (gfx/core/skygfx.h SG_CAP_ETC2)
// how many tiles across, by tier
export const across = (tier, big, etc2) => noWorld().E.npAcross(['low', 'medium', 'high', 'ultra'].indexOf(tier), big, etc2 ? 1 : 0);

// the window itself (kern/nearPhoto.h), in the session's module. index: photo.json's; load(i, j) -> its levels' bytes; put(si, sj, bytes): written there
export class Window {
  constructor(index, N, load, put) {
    const E = noWorld().E, t = new TextEncoder().encode(JSON.stringify(index)), at = E.halloc(t.length) >>> 0; new Uint8Array(E.memory.buffer, at, t.length).set(t); this.p = E.npNew(at, t.length, N) >>> 0; E.hfree(at); if (!this.p) throw new Error('photo.json: not one');
    Object.assign(this, { E, N, load, put, box: [0, 0, 0, 0], k: 0, opened: new Map(), lost: new Set() });
  }
  frame(x, z, now) {
    const { E, p } = this, F = new Float64Array(E.memory.buffer, E.npFrame(p, x, z, now) >>> 0, 5); this.box = [...F.subarray(0, 4)]; this.k = F[4]; const ints = (q, n) => new Int32Array(E.memory.buffer, q, n).slice();
    for (let q; (q = E.npPut(p) >>> 0);) { const [si, sj, i, j] = ints(q, 4), k = i + ',' + j, b = this.opened.get(k); this.opened.delete(k); if (si >= 0) this.put(si, sj, b); } for (let q; (q = E.npNext(p) >>> 0);) this.go(...ints(q, 2)); return this.box;
  }
  go(i, j) { const k = i + ',' + j; this.load(i, j).then((b) => { if (!this.p) return; this.opened.set(k, b); this.E.npCame(this.p, i, j, 1); }, (e) => { if (!this.p) return; this.lost.add(k); this.E.npCame(this.p, i, j, 0); if (!this.said) { this.said = true; console.error('[near photo]', k, e?.message || e); } }); }
  // is all that there is round here in (tools, tests)
  get full() { return !!this.p && this.E.npFull(this.p) !== 0; }
  end() { if (this.p) this.E.npEnd(this.p); this.p = 0; this.opened.clear(); }
}

const OF = new WeakMap(); // (a World -> its Near)
class Near {
  constructor(W, gfx, aniso) {
    const etc2 = !!((gfx.caps?.flags || 0) & ETC2), N = across(W.qName, gfx.caps?.maxTextureSize || 4096, etc2), dir = `assets/real/${W.loc.id}/`; Object.assign(this, { gfx, N, etc2, id: 0, gone: false, waits: new Map(), n: 0, w: null, win: null });
    this.how = SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', wrapS: 'repeat', wrapT: 'repeat', anisotropy: Math.min(8, aniso) });
    siteBytes(dir + 'photo.json').then((b) => { if (this.gone) return; const ix = JSON.parse(new TextDecoder().decode(b)); this.win = new Window(ix, N, (i, j) => siteBytes(`${dir}photo/${i}_${j}.avif?v=${ix.id}`).then((f) => this.open(f)), (si, sj, b_) => this.put(si, sj, b_)); }).catch((e) => console.error('[near photo]', e?.message || e));
  }
  open(file) {
    if (this.gone) return Promise.reject(new Error('over')); if (!this.w) { this.w = new Worker(new URL('./nearPhotoWorker.js', import.meta.url), { type: 'module' }); this.w.onmessage = ({ data: d }) => { const f = this.waits.get(d.k); this.waits.delete(d.k); if (f) d.why ? f[1](new Error(d.why)) : f[0](d.b); }; this.w.onerror = (e) => { e.preventDefault?.(); for (const f of this.waits.values()) f[1](new Error(e.message || 'no worker')); this.waits.clear(); }; }
    return new Promise((yes, no) => { const k = ++this.n, u = file instanceof ArrayBuffer ? file : new Uint8Array(file).slice().buffer; this.waits.set(k, [yes, no]); this.w.postMessage({ k, file: u, px: PX, plain: this.etc2 ? 0 : 1 }, [u]); });
  }
  put(si, sj, b) {
    if (this.gone || this.gfx.dead) return; this.id ||= this.gfx.createTexture({ width: this.N * PX, height: this.N * PX, format: this.etc2 ? 'etc2' : 'srgba8', levels: LEVELS });
    for (let level = 0, at = 0, w = PX; level < LEVELS; level++, w >>= 1) { const n = this.etc2 ? (w * w) / 2 : w * w * 4; this.gfx.textureData(this.id, b.subarray(at, at + n), { level, x: si * w, y: sj * w, width: w, height: w }); at += n; }
  }
  end() { if (this.gone) return; this.gone = true; this.w?.terminate(); this.w = null; this.win?.end(); this.win = null; const { id, gfx } = this; if (id) Promise.resolve().then(() => { try { gfx.destroyTexture(id); } catch { /* (the core already gone) */ } }); }
}
// a frame's: v[3 to 9], as kern/show.h has them
export function nearPhoto(ctx, v, W, camera) {
  v[3] = 0; if (!PLACES.has(W.loc?.id) || !camera) return; const { gfx } = ctx.kit; let h = OF.get(W); if (!h || h.gfx !== gfx || h.gone) { h?.end(); OF.set(W, (h = new Near(W, gfx, ctx.kit.aniso))); } if (!h.win) return;
  const e = camera.matrixWorld.elements, B = h.win.frame(e[12], e[14], performance.now()); if (!h.id) return; v[3] = h.id; v[4] = h.how; v[5] = B[0]; v[6] = B[1]; v[7] = B[2]; v[8] = B[3]; v[9] = h.win.k;
}
export const nearPhotoOver = (W) => { OF.get(W)?.end(); OF.delete(W); };
export const nearPhotoOf = (W) => OF.get(W); // (tools)
