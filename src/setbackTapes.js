// The baked setbacks (layout/setbacks.js encodeSetbacks' bytes) opened: decodeSetbacks' answers, each tall building's made only when it is
// asked for (New York has 37,758; a flight builds the near ones). One pass finds where every BLOCK of records starts in each column;
// a block is decoded, whole, the first time one of its records is wanted. (That file's text is the overlay's key, so this is beside it.)
import { setbacksHeader } from './layout/setbacks.js';

const COLS = ['mask', 'g', 'sb', 'base', 'walls', 'box', 'bp', 'kept'], BIT = { seen: 1, g: 2, sb: 4, base: 8, dense: 16, roofAsked: 32, roof: 64, walls: 128, box: 256, bp: 512 }, BLOCK = 64; // (its COLS and BIT)
class Tapes {
  constructor(u8, H) {
    let at = H.at; const C = (this.C = COLS.map((c, i) => { const o = at; at += H.cols[i]; return o; })), n = H.n, S = (this.S = new Uint32Array(Math.ceil(n / BLOCK) * 6)), v = (this.v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength)); this.n = n; this.made = new Map();
    let [m0, g, sb, base, walls, box, bp] = C;
    for (let i = 0; i < n; i++) {
      if (i % BLOCK === 0) { const q = (i / BLOCK) * 6; S[q] = g; S[q + 1] = sb; S[q + 2] = base; S[q + 3] = walls; S[q + 4] = box; S[q + 5] = bp; }
      const m = v.getUint16(m0 + i * 2, true); if (m & BIT.g) g += 4; if (m & BIT.base) base += 4; if (m & BIT.box) box += 16;
      if (m & BIT.sb) { const t = u8[sb]; sb += t === 1 ? 1 : t === 2 ? 2 + u8[sb + 1] * 40 : 3 + v.getUint16(sb + 1, true) * 8; }
      if (m & BIT.walls) { const c = u8[walls++]; for (let q = 0; q < c; q++) walls += 2 + ((v.getUint16(walls, true) + 7) >> 3); }
      if (m & BIT.bp) { const c = u8[bp++]; for (let q = 0; q < c; q++) bp += 1 + u8[bp] * 48; }
    }
  }
  get(ord) { if (!(ord >= 0 && ord < this.n)) return undefined; const b = Math.floor(ord / BLOCK); let L = this.made.get(b); if (!L) this.made.set(b, (L = this.block(b))); return L[ord % BLOCK]; }
  block(b) {
    const { v, S } = this, out = [], q = b * 6; let [g, sb, base, walls, box, bp] = S.subarray(q, q + 6); const cm = (o) => v.getInt32(o, true) / 100, f = (o) => v.getFloat64(o, true);
    for (let i = b * BLOCK, e = Math.min(this.n, i + BLOCK); i < e; i++) {
      const m = v.getUint16(this.C[0] + i * 2, true); if (!m) { out.push(null); continue; }
      const T = { g: [], sb: [], base: [], dense: [!!(m & BIT.dense)], roof: m & BIT.roofAsked ? [!!(m & BIT.roof)] : [], walls: [], box: [], bp: [] };
      if (m & BIT.g) { T.g.push([v.getInt16(g, true), v.getInt16(g + 2, true)]); g += 4; }
      if (!(m & BIT.sb)) T.sb.push({ cut: false, drop: false });
      else { const t = v.getUint8(sb++); if (t === 1) T.sb.push({ P: null, cut: true, drop: true });
        else if (t === 2) { const pass = []; for (let n = v.getUint8(sb++); n > 0; n--, sb += 40) pass.push([f(sb), f(sb + 8), f(sb + 16), f(sb + 24), f(sb + 32)]); T.sb.push({ cut: false, drop: false, through: true, pass }); }
        else { const P = []; let x = 0, z = 0, n = v.getUint16(sb, true); sb += 2; for (; n > 0; n--, sb += 8) { x += v.getInt32(sb, true); z += v.getInt32(sb + 4, true); P.push([x / 100, z / 100]); } T.sb.push({ P, cut: true, drop: false }); } }
      if (m & BIT.base) { T.base.push(cm(base)); base += 4; }
      if (m & BIT.walls) for (let c = v.getUint8(walls++); c > 0; c--) { const n = v.getUint16(walls, true), a = new Array(n); walls += 2; for (let k = 0; k < n; k += 8) { const x = v.getUint8(walls++); for (let j = 0; j < 8 && k + j < n; j++) a[k + j] = !!(x & (1 << j)); } T.walls.push(a); }
      if (m & BIT.box) { T.box.push([cm(box), cm(box + 4), cm(box + 8), cm(box + 12)]); box += 16; }
      if (m & BIT.bp) { const L = []; for (let c = v.getUint8(bp++); c > 0; c--) { const A = []; for (let n = v.getUint8(bp++); n > 0; n--, bp += 48) A.push({ x: f(bp), z: f(bp + 8), ux: f(bp + 16), uz: f(bp + 24), hl: f(bp + 32), hw: f(bp + 40) }); L.push(A); } T.bp.push(L); }
      out.push(T);
    }
    return out;
  }
}
// a tall building's tape (ord: its place in city.bin's order) from an overlay: null where it never got there
export const tapeOf = (ov, ord) => (ov.tapes instanceof Tapes ? ov.tapes.get(ord) : ov.tapes[ord]);
// ...ready to be read from its start (cityBuild.js tap)
export const tapeAt = (ov, ord) => { const T = tapeOf(ov, ord); return T && { ...T, at: {} }; };
// decodeSetbacks' { ...header, tapes (read with tapeOf), kept }
export function openSetbacks(u8) {
  const H = setbacksHeader(u8), tapes = new Tapes(u8, H), { v } = tapes, S = H.S, kept = []; let o = tapes.C[7], x = 0, z = 0;
  for (let i = 0; i < H.nk; i++, o += 19) { const a = x + v.getInt32(o, true), b = z + v.getInt32(o + 4, true); x = a + v.getInt32(o + 8, true); z = b + v.getInt32(o + 12, true); const ax = a / 100, az = b / 100, bx = x / 100, bz = z / 100, r = v.getUint16(o + 16, true) / 100; kept.push([ax, az, bx, bz, r, v.getUint8(o + 18), Math.min(ax, bx) - r - S, Math.max(ax, bx) + r + S, Math.min(az, bz) - r - S, Math.max(az, bz) + r + S]); }
  return { ...H, tapes, kept };
}
