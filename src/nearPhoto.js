// A place's photograph near the player, sharper than the whole one (photos.js) can be: tiles of it (assets/real/<id>/photo/<i>_<j>.avif, tools/realworld/phototiles.py), each TILE m a side, in one picture that
// goes round and round over the ground: N x N of them, tile (i, j) at (i mod N, j mod N), so that nothing in it moves as the player does: a tile that is left behind makes room for the one N further on.
//   which     those round the camera, the nearest first, one or two at a time (nearPhotoWorker.js opens them, off the page's thread)
//   shown     the box of the ground whose tiles are all in (closeR: kern/sheets.h, gfx/materials/squares_low.mat, which goes over into the whole photograph towards its edges). Its sides move, they don't jump,
//             and a tile is only written over once the box has left it
//   how sharp a tile is, is the tile's own: on plain ground it is stored coarser, and drawn up here
import { SAMPLER } from './gfx/gfx.js';
import { siteBytes } from './packs.js';

export const PLACES = new Set(); // (those there are tiles of: none yet, the Canyon's come with its squares)
export const PX = 1024, LEVELS = 9, AT_ONCE = 2, MOVE = 1500; // (a tile's texels across, whatever it is stored at; 1024 down to 4; how many are opened at a time; m a second the box's sides move)
const ETC2 = 64, mod = (a, n) => ((a % n) + n) % n; // (gfx/core/skygfx.h SG_CAP_ETC2)
// how many tiles across, by tier
export const across = (tier, big, etc2) => (etc2 && big >= 8 * PX && (tier === 'high' || tier === 'ultra') ? 8 : 4);

export class Window {
  // index: { tile, i0, j0, ni, nj, is }: runs of what there is ([j, first i, last i ...]); load(i, j) -> its levels' bytes; put(si, sj, bytes): written there
  constructor(index, N, load, put) {
    Object.assign(this, { T: index.tile, N, load, put }); this.is = new Set(); for (let k = 0; k < index.is.length; k += 3) for (let i = index.is[k + 1]; i <= index.is[k + 2]; i++) this.is.add(i + ',' + index.is[k]);
    this.slot = new Array(N * N).fill(null); /* (what lies there: 'i,j') */ this.box = [0, 0, 0, 0]; this.busy = new Map(); this.done = []; this.lost = new Set(); this.oi = this.oj = null; this.t = 0;
  }
  at(i, j) { return mod(j, this.N) * this.N + mod(i, this.N); }
  has(i, j) { return i >= this.oi && j >= this.oj && i < this.oi + this.N && j < this.oj + this.N && this.slot[this.at(i, j)] === i + ',' + j; }
  lies(i, j) { return this.slot[this.at(i, j)] === i + ',' + j; }
  // the box of tiles that are all in, round the camera's own: from what is shown already, as far as that is still wanted, so that it only grows where it can go
  whole(ci, cj) {
    if (!this.has(ci, cj)) return null; const { T, N, oi, oj, box: B } = this; let [a, b, c, d] = [ci, cj, ci, cj]; const s = [Math.max(oi, Math.floor(B[0] / T)), Math.max(oj, Math.floor(B[1] / T)), Math.min(oi + N, Math.ceil(B[2] / T)) - 1, Math.min(oj + N, Math.ceil(B[3] / T)) - 1];
    if (B[2] > B[0] && s[0] <= ci && s[2] >= ci && s[1] <= cj && s[3] >= cj) [a, b, c, d] = s; const row = (j) => { for (let i = a; i <= c; i++) if (!this.has(i, j)) return false; return true; }, col = (i) => { for (let j = b; j <= d; j++) if (!this.has(i, j)) return false; return true; };
    for (let more = true; more;) { more = false; if (row(b - 1)) { b--; more = true; } if (row(d + 1)) { d++; more = true; } if (col(a - 1)) { a--; more = true; } if (col(c + 1)) { c++; more = true; } } return [a, b, c + 1, d + 1].map((v) => v * this.T);
  }
  frame(x, z, now) {
    const { T, N } = this, fi = x / T - N / 2, fj = z / T - N / 2, dt = Math.min(0.1, Math.max(0, (now - this.t) / 1000)); this.t = now; if (this.oi === null || Math.abs(fi - this.oi) > 0.7) this.oi = Math.round(fi); if (this.oj === null || Math.abs(fj - this.oj) > 0.7) this.oj = Math.round(fj);
    const ci = Math.floor(x / T), cj = Math.floor(z / T), to = this.whole(ci, cj), B = this.box, was = B[2] > B[0];
    if (!to) B.fill(0); else { if (!was) B.splice(0, 4, x, z, x, z); for (let k = 0; k < 4; k++) this.side(k, to[k], MOVE * dt); if (B[2] <= B[0] || B[3] <= B[1]) B.splice(0, 4, x, z, x + 0.01, z + 0.01); }
    for (let k = 0; k < this.done.length;) { const { i, j, b } = this.done[k], s = this.at(i, j); if (!this.wants(i, j)) { this.done.splice(k, 1); continue; } if (this.covers(this.slot[s])) { k++; continue; } this.put(mod(i, N), mod(j, N), b); this.slot[s] = i + ',' + j; this.done.splice(k, 1); }
    while (this.busy.size + this.done.length < AT_ONCE) { const q = this.next(x, z); if (!q) break; this.go(...q); }
    return B;
  }
  // a side of what is shown, moved: inwards as it likes, outwards only over tiles that are in from end to end (another side may not have left the ground behind yet)
  side(k, to, most) {
    const { T, box: B } = this, v = B[k] + Math.max(-most, Math.min(most, to - B[k])), out = k < 2 ? v < B[k] : v > B[k], o = k % 2 ? 0 : 1; if (!out) { B[k] = v; return; }
    const was = k < 2 ? Math.floor(B[k] / T) : Math.ceil(B[k] / T) - 1, is = k < 2 ? Math.floor(v / T) : Math.ceil(v / T) - 1; if (is !== was) for (let q = Math.floor(B[o] / T); q * T < B[o + 2]; q++) if (!(o ? this.lies(is, q) : this.lies(q, is))) { B[k] = (k < 2 ? was : was + 1) * T; return; } B[k] = v;
  }
  wants(i, j) { return i >= this.oi && j >= this.oj && i < this.oi + this.N && j < this.oj + this.N; }
  covers(key) { if (!key) return false; const [i, j] = key.split(',').map(Number), { T, box: B } = this; return B[2] > B[0] && B[0] < (i + 1) * T && B[2] > i * T && B[1] < (j + 1) * T && B[3] > j * T; }
  next(x, z) {
    let best = null, most = Infinity; for (let j = this.oj; j < this.oj + this.N; j++) for (let i = this.oi; i < this.oi + this.N; i++) { const k = i + ',' + j; if (!this.is.has(k) || this.slot[this.at(i, j)] === k || this.busy.has(k) || this.lost.has(k) || this.done.some((d) => d.i === i && d.j === j)) continue; const d = Math.hypot((i + 0.5) * this.T - x, (j + 0.5) * this.T - z); if (d < most) { most = d; best = [i, j]; } } return best;
  }
  go(i, j) { const k = i + ',' + j; this.busy.set(k, 1); this.load(i, j).then((b) => this.done.push({ i, j, b }), (e) => { this.lost.add(k); if (!this.said) { this.said = true; console.error('[near photo]', k, e?.message || e); } }).finally(() => this.busy.delete(k)); }
  // is all that there is round here in (tools, tests)
  get full() { return !this.busy.size && !this.done.length && this.oi !== null && !this.next(0, 0); }
}

const OF = new WeakMap(); // (a World -> its Near)
class Near {
  constructor(W, gfx, aniso) {
    const etc2 = !!((gfx.caps?.flags || 0) & ETC2), N = across(W.qName, gfx.caps?.maxTextureSize || 4096, etc2), dir = `assets/real/${W.loc.id}/`; Object.assign(this, { gfx, N, etc2, id: 0, gone: false, waits: new Map(), n: 0, w: null, win: null });
    this.how = SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', wrapS: 'repeat', wrapT: 'repeat', anisotropy: Math.min(8, aniso) });
    siteBytes(dir + 'photo.json').then((b) => { if (this.gone) return; const ix = JSON.parse(new TextDecoder().decode(b)); this.k = 1 / (N * ix.tile); this.win = new Window(ix, N, (i, j) => siteBytes(`${dir}photo/${i}_${j}.avif?v=${ix.id}`).then((f) => this.open(f)), (si, sj, b_) => this.put(si, sj, b_)); }).catch((e) => console.error('[near photo]', e?.message || e));
  }
  open(file) {
    if (this.gone) return Promise.reject(new Error('over')); if (!this.w) { this.w = new Worker(new URL('./nearPhotoWorker.js', import.meta.url), { type: 'module' }); this.w.onmessage = ({ data: d }) => { const f = this.waits.get(d.k); this.waits.delete(d.k); if (f) d.why ? f[1](new Error(d.why)) : f[0](d.b); }; this.w.onerror = (e) => { e.preventDefault?.(); for (const f of this.waits.values()) f[1](new Error(e.message || 'no worker')); this.waits.clear(); }; }
    return new Promise((yes, no) => { const k = ++this.n, u = file instanceof ArrayBuffer ? file : new Uint8Array(file).slice().buffer; this.waits.set(k, [yes, no]); this.w.postMessage({ k, file: u, px: PX, plain: this.etc2 ? 0 : 1 }, [u]); });
  }
  put(si, sj, b) {
    if (this.gone || this.gfx.dead) return; this.id ||= this.gfx.createTexture({ width: this.N * PX, height: this.N * PX, format: this.etc2 ? 'etc2' : 'srgba8', levels: LEVELS });
    for (let level = 0, at = 0, w = PX; level < LEVELS; level++, w >>= 1) { const n = this.etc2 ? (w * w) / 2 : w * w * 4; this.gfx.textureData(this.id, b.subarray(at, at + n), { level, x: si * w, y: sj * w, width: w, height: w }); at += n; }
  }
  end() { if (this.gone) return; this.gone = true; this.w?.terminate(); this.w = null; const { id, gfx } = this; if (id) Promise.resolve().then(() => { try { gfx.destroyTexture(id); } catch { /* (the core already gone) */ } }); }
}
// a frame's: v[3 to 9], as kern/show.h has them
export function nearPhoto(ctx, v, W, camera) {
  v[3] = 0; if (!PLACES.has(W.loc?.id) || !camera) return; const { gfx } = ctx.kit; let h = OF.get(W); if (!h || h.gfx !== gfx || h.gone) { h?.end(); OF.set(W, (h = new Near(W, gfx, ctx.kit.aniso))); } if (!h.win) return;
  const e = camera.matrixWorld.elements, B = h.win.frame(e[12], e[14], performance.now()); if (!h.id) return; v[3] = h.id; v[4] = h.how; v[5] = B[0]; v[6] = B[1]; v[7] = B[2]; v[8] = B[3]; v[9] = h.k;
}
export const nearPhotoOver = (W) => { OF.get(W)?.end(); OF.delete(W); };
export const nearPhotoOf = (W) => OF.get(W); // (tools)
