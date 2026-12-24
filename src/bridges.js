// A city's landmark bridges as models (assets/real/<id>/bridges.bin.gz, bridges-low.bin.gz at Low; made by tools/bake/bridges.mjs),
// in the vertex layouts the render core draws: what is asked for is a view of the opened file, sent as it lies.
//
// The file: 'SKBR', uint32 header length, the header (JSON, padded to 4 bytes), then the arrays, each at 4 bytes. Header:
//   meshes: { name, c: [x, z] its middle (its corners are steps of 1 / pq m from there), n: quads up to the end of each level (LEVELS), at: { stream: byte offset }
//     (STREAMS: a level's quads together, four corners a quad), box: in steps, p0, p1, halfW: the line its distance is from, m }
//   cables: { n: vertices, i: indices ([Medium's and High's, Ultra's]), pos, nor (float x 3), col (colour, radius: float x 4), ix: byte offsets, box }, m
//   lines (Low): { n, at, box }: the suspenders, two ends each. lights (not Low): { n, pos, col }: the night lights
//   pq; boxes: what is solid (Landmarks.obox)
import { Pieces, gunzip } from './gunzip.js';

// a bridge's levels: always drawn; near (High up); closer still, High's part of it, then the rest of Ultra's; closest (Ultra)
export const LEVELS = { all: 0, near: 1, high: 2, close: 3, closest: 4 };
// each corner's: bytes, as the building program reads it
export const STREAMS = [['pos', 8], ['tan', 8], ['uv', 4], ['col', 4], ['atl', 4]];
// a tier's: how many of the levels it has, which it draws from how near on (m from the bridge's nearest point)
const TIER = { low: { levels: 1, reach: [] }, medium: { levels: 1, reach: [] }, high: { levels: 3, reach: [[4000, LEVELS.near], [1500, LEVELS.high]] }, ultra: { levels: 5, reach: [[6000, LEVELS.near], [2500, LEVELS.close], [1000, LEVELS.closest]] } };

export const bridgesFile = (quality) => (quality === 'low' ? 'bridges-low.bin.gz' : 'bridges.bin.gz');
let QUADS = null; // (0 1 2 0 2 3 and so on: every mesh's corners in the one order)
const quads = (n, T) => { const k = T === Uint32Array ? 1 : 0; QUADS ||= [null, null]; if (!QUADS[k] || QUADS[k].length < n * 6) { const I = new T(n * 6); for (let q = 0, i = 0, v = 0; q < n; q++, v += 4) { I[i++] = v; I[i++] = v + 1; I[i++] = v + 2; I[i++] = v; I[i++] = v + 2; I[i++] = v + 3; } QUADS[k] = I; } return QUADS[k].subarray(0, n * 6); };

export async function openBridges(z, quality) {
  const P = Pieces.of(z), B = P ? P.out : await gunzip(z); P?.need(0, 8); if (String.fromCharCode(...B.subarray(0, 4)) !== 'SKBR') throw new Error('not a file of bridges');
  const base = 8 + new DataView(B.buffer, B.byteOffset).getUint32(4, true); P?.need(0, base);
  return new Bridges(JSON.parse(new TextDecoder().decode(B.subarray(8, base))), (T, at, n) => { const o = base + at; P?.need(o, o + n * T.BYTES_PER_ELEMENT); return new T(B.buffer, B.byteOffset + o, n); }, TIER[quality] || TIER.medium, quality === 'ultra');
}
class Bridges {
  constructor(H, view, tier, ultra) {
    this.H = H; this.view = view; this.tier = tier; this.ultra = ultra;
    this.items = H.meshes.map((m) => ({ m, name: m.name, levels: Math.min(tier.levels, m.n.length), k: -1, count: m.n[0] * 6 })); // (count: the indices its level now draws)
  }
  get boxes() { return this.H.boxes.map((b) => b.slice()); }
  // each bridge's level by its distance
  update(cam) {
    const { reach } = this.tier; if (!reach.length) return;
    for (const it of this.items) {
      if (it.levels < 2) continue; const { p0: a, p1: b, halfW, n } = it.m, dx = b[0] - a[0], dz = b[2] - a[2], t = Math.max(0, Math.min(1, ((cam.x - a[0]) * dx + (cam.z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(a[0] + dx * t - cam.x, a[1] + (b[1] - a[1]) * t - cam.y, a[2] + dz * t - cam.z) - halfW; let k = 0; for (const [far, l] of reach) if (d < far) k = l;
      if (k !== it.k) { it.k = k; it.count = n[k] * 6; }
    }
  }
  // what a mesh is made of: { vertices, indices, buffers (STREAMS), transform, box: [min, max] in the world }
  mesh(it) {
    const { m } = it, n = m.n[it.levels - 1] * 4, [x, z] = m.c, s = 1 / this.H.pq, ix = quads(n / 4, n > 65535 ? Uint32Array : Uint16Array);
    return { vertices: n, indices: ix, buffers: [this.view(Int16Array, m.at.pos, n * 4), this.view(Int16Array, m.at.tan, n * 4), this.view(Uint16Array, m.at.uv, n * 2), this.view(Uint8Array, m.at.col, n * 4), this.view(Uint8Array, m.at.atl, n * 4)],
      local: m.box, transform: Float32Array.of(s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, x, 0, z, 1), box: m.box.map((v, i) => v * s + (i % 3 === 0 ? x : i % 3 === 2 ? z : 0)) };
  }
  cables() { const u = this.ultra ? 1 : 0; return this.H.cables.map((c) => ({ vertices: c.n[u], indices: this.view(c.n[1] > 65535 ? Uint32Array : Uint16Array, c.ix, c.i[u]), pos: this.view(Float32Array, c.pos, c.n[u] * 3), nor: this.view(Float32Array, c.nor, c.n[u] * 3), col: this.view(Float32Array, c.col, c.n[u] * 4), box: c.box })); }
  lines() { const l = this.H.lines; return l ? { pos: this.view(Float32Array, l.at, l.n * 3), box: l.box } : null; }
  lights() { const l = this.ultra && this.H.lights; return l ? { pos: this.view(Float32Array, l.pos, l.n * 3), col: this.view(Float32Array, l.col, l.n * 3) } : null; }
}
