/* The railways of a place's old baked layout as placed parts (kern/parts.h), for tools/bake/layout_cut.mjs: one piece of track, two rails on eight sleepers, as src/layout/draw.js railBuffers draws them, laid end
   to end along each line on the bed it had there. What is written is a set as tools/bake/parts.cpp reads them: <folder>/parts.bin.gz, the pieces, and <folder>/<a>_<c>.bin.gz, a square's places. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { railPieces, GAUGE, SLEEPER_L, RAIL_TOP, SLEEPER_TOP, SLEEPER_STEP } from '../../src/layout/rails.js';
import { physIndex, physAt } from '../../src/layout/mesh.js';

const SIDE = 400, TIES = 8, LONG = TIES * SLEEPER_STEP, HEAD = .035, TIE = .11, UNIT = 160, BEND = .08; /* (m; UNIT: a place's steps in one) */
export const DECK_BED = .04; /* (m: a bridge's bed over its deck's own top, which is a cm under the old one: whole cm would flicker through each other) */
const NAME = (cls) => `rails_${cls}`;
/* a file as those sets are: how long its header is, the header, the rest */
const packed = (h, ...rest) => { const j = Buffer.from(JSON.stringify(h)), n = Buffer.alloc(4); n.writeUInt32LE(j.length); return gzipSync(Buffer.concat([n, j, ...rest.map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))]), { level: 9 }); };

/* a piece, near and far (far: without its sleepers): faces of four corners, seen from the side their normal points to */
function shape(cls) {
  const F = [], quad = (kind, n, ...p) => { const [a, b, c] = p, u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]), x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; F.push({ kind, n, p: x[0] * n[0] + x[1] * n[1] + x[2] * n[2] > 0 ? p : p.reverse() }); };
  const z = LONG / 2; for (const s of [-1, 1]) { const m = s * GAUGE[cls] / 2, a = m - HEAD, b = m + HEAD, t = RAIL_TOP, f = SLEEPER_TOP; quad(1, [0, 1, 0], [a, t, -z], [b, t, -z], [b, t, z], [a, t, z]); quad(1, [-1, 0, 0], [a, f, -z], [a, t, -z], [a, t, z], [a, f, z]); quad(1, [1, 0, 0], [b, f, -z], [b, t, -z], [b, t, z], [b, f, z]); }
  const far = F.slice(), l = SLEEPER_L[cls] / 2; for (let k = 0; k < TIES; k++) { const c = (k + .5) * SLEEPER_STEP - z; quad(0, [0, 1, 0], [-l, SLEEPER_TOP, c - TIE], [l, SLEEPER_TOP, c - TIE], [l, SLEEPER_TOP, c + TIE], [-l, SLEEPER_TOP, c + TIE]); }
  return [F, far];
}
function library(classes) {
  const V = [], N = [], I = [], parts = {}; for (const cls of classes) parts[NAME(cls)] = shape(cls).map((F) => { const v0 = V.length / 4, i0 = I.length; F.forEach((f, q) => { for (const p of f.p) { V.push(...p.map((v) => Math.round(v * 1000)), f.kind); N.push(...f.n.map((v) => v * 127), 0); } I.push(...[0, 1, 2, 0, 2, 3].map((k) => q * 4 + k)); }); return [v0, F.length * 4, i0, I.length - i0]; });
  return packed({ kinds: ['sleeper', 'steelrail'], vertices: V.length / 4, indexes: I.length, parts, with: {} }, Int16Array.from(V), Int8Array.from(N), Uint16Array.from(I));
}

export class Rails {
  constructor() { this.P = []; }
  /* a chunk's lines, on its own ground (c: src/layout/runtime.js chunkAt) */
  take(c) { if (!c.L.net.runs.some((r) => r.kind === 'rail')) return; const phys = physIndex(c.L, c.m.fine); for (const p of railPieces(c.L, (x, z) => physAt(c.L, c.m.fine, phys, x, z))) { if (p.off === 'deck') for (let k = 2; k < p.P.length; k += 5) p.P[k] += DECK_BED; this.P.push(p); } }
  /* the chunks' stretches joined where one goes on from another the same way; a line ends where a bridge does, and at a step (a bridge's end that the ground does not meet): where it climbs otherwise than on either side of there, however steep it is (a rack railway, a funicular) */
  lines() {
    const at = new Map(), K = (x, z) => Math.round(x * 20) + ',' + Math.round(z * 20), used = new Set(), first = (p) => [p.P[0], p.P[1], p.P[3], p.P[4]], last = (p) => p.P.slice(-5).filter((_, k) => k !== 2), out = [];
    for (const p of this.P) { const [x, z] = first(p); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const k = K(x + i / 20, z + j / 20); (at.get(k) || at.set(k, []).get(k)).push(p); } }
    const next = (p) => { const [x, z, ux, uz] = last(p); let b = null, bd = .8; for (const q of at.get(K(x, z)) || []) { if (q === p || q.cls !== p.cls || q.off !== p.off) continue; const [, , vx, vz] = first(q), d = ux * vx + uz * vz; if (d > bd) { bd = d; b = q; } } return b; }, led = new Set(this.P.map(next).filter(Boolean));
    for (const pass of [0, 1]) for (const p of this.P) { if (used.has(p) || (!pass && led.has(p))) continue; const L = []; for (let q = p; q && !used.has(q); q = next(q)) { used.add(q); for (let k = L.length ? 5 : 0; k < q.P.length; k += 5) L.push([q.P[k], q.P[k + 2], q.P[k + 1]]); } const D = L.map((p, k) => (k ? Math.hypot(p[0] - L[k - 1][0], p[2] - L[k - 1][2]) : 0)), up = (k) => (k > 0 && k < L.length ? (L[k][1] - L[k - 1][1]) / (D[k] || 1e-9) : 0), step = (k) => Math.min(...[0, up(k - 1), up(k + 1)].map((g) => Math.abs(L[k][1] - L[k - 1][1] - g * D[k]))) > .1 + .15 * D[k]; let from = 0; for (let k = 1; k <= L.length; k++) if (k === L.length || step(k)) { if (k - from > 1) out.push({ cls: p.cls, L: L.slice(from, k) }); from = k; } }
    return out;
  }
  /* on(a, c): is a square one that has ground stored here (a city's own squares keep the parts they have) */
  write(dir, on_ = () => true) {
    const S = new Map(), classes = new Set(); let far = 0, high = 0, metres = 0, n = 0;
    for (const { cls, L } of this.lines()) {
      const s = [0]; for (let k = 1; k < L.length; k++) s.push(s[k - 1] + Math.hypot(L[k][0] - L[k - 1][0], L[k][2] - L[k - 1][2])); const len = s.at(-1); if (len < LONG / 2) continue; const m = Math.round(len / LONG); let i = 0; metres += len; classes.add(cls);
      const on = (d) => { while (i + 2 < s.length && s[i + 1] < d) i++; while (i && s[i] > d) i--; const t = (d - s[i]) / (s[i + 1] - s[i] || 1); return [0, 1, 2].map((q) => L[i][q] + (L[i + 1][q] - L[i][q]) * t); };
      /* (from s0 to s1; one that is over BEND off the line's own rise, at a kink, is two, laid shorter) */
      const lay = (s0, s1, more) => { const A = on(s0), B = on(s1), dx = B[0] - A[0], dz = B[2] - A[2], l = Math.hypot(dx, dz), x = (A[0] + B[0]) / 2, y = (A[1] + B[1]) / 2, z = (A[2] + B[2]) / 2, a = Math.floor(x / SIDE), c = Math.floor(z / SIDE), q = `${a}_${c}`; if (!on_(a, c)) return; let side = 0, up = 0;
        for (const t of [.25, .5, .75]) { const M = on(s0 + (s1 - s0) * t); side = Math.max(side, Math.abs((M[0] - A[0]) * dz - (M[2] - A[2]) * dx) / l); up = Math.max(up, Math.abs(M[1] - A[1] - (B[1] - A[1]) * t)); }
        if (up > BEND && more) { lay(s0, (s0 + s1) / 2, more - 1); lay((s0 + s1) / 2, s1, more - 1); return; } far = Math.max(far, side); high = Math.max(high, up);
        let r = S.get(q); if (!r) S.set(q, r = new Map()); (r.get(cls) || r.set(cls, []).get(cls)).push([x - a * SIDE, y, z - c * SIDE, Math.atan2(dx, dz), l / LONG, (B[1] - A[1]) / LONG]); n++; };
      for (let k = 0; k < m; k++) lay(len * k / m, len * (k + 1) / m, 3);
    }
    if (!n) return ''; mkdirSync(dir, { recursive: true }); writeFileSync(`${dir}/parts.bin.gz`, library([...classes].sort()));
    for (const [q, r] of S) { const Y = [...r.values()].flat().map((p) => p[1]), base = Math.floor(Math.min(...Y)); if ((Math.max(...Y) - base) * UNIT > 65535) throw new Error(`track over ${Math.floor(65535 / UNIT)} m high on square ${q}: a placed part's height cannot say that`); const sets = [...r].map(([cls, L]) => [NAME(cls), L.length]), W = Uint16Array.from([...r.values()].flat().flatMap(([x, y, z, t, l, up]) => [x * UNIT, (y - base) * UNIT, z * UNIT, Math.round(t / Math.PI / 2 * 65536) & 65535, 1000, 1000, l * 1000, up * 4000 + 32768].map(Math.round))); writeFileSync(`${dir}/${q}.bin.gz`, packed({ base, sets }, W)); }
    return `${(metres / 1000).toFixed(1)} km of track in ${n} pieces on ${S.size} squares, at most ${(far * 100).toFixed(1)} cm beside the line it had and ${(high * 100).toFixed(1)} over or under it`;
  }
}
