// Node suite: the far city in C++ (kern/horizon.h, src/farCity.js) against the JavaScript it was ported from (tools/test/ref/farcity.js),
// over New York's own file on two tiers: a flight across the city, over it and away, with the near city's low tiles and tall groups
// coming and going as they do; at each place, once each has made all it wants, what is drawn: every mesh's vertices, colours and
// indices, and its range. And, a mesh a few frames on its way to the render core: nothing taken away before what replaces it is in.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const NYC = fileURLToPath(new URL('../../assets/real/nyc/farcity.bin.gz', import.meta.url));
export const nodeSuite = { files: ['kern/horizon.h', 'kern/game.cpp', 'src/farCity.js', 'src/cityDraw.js', 'tools/test/ref/farcity.js', 'tools/test/horizonk.js', 'assets/real/nyc/farcity.bin.gz'], headless: true };
export const cases = () => [{ id: 'low', cost: 4 }, { id: 'ultra', cost: 4 }, { id: 'late', cost: 2 }];
export async function runCase(c) {
  const { decodeFarCity, FarCity } = await import('../../src/farCity.js'), Ref = await import('./ref/farcity.js'), { CoreCity, CoreGeo } = await import('../../src/cityDraw.js'), { mulberry32 } = await import('../../src/noise.js');
  const D = await decodeFarCity(readFileSync(NYC)), H = D.hdr, R = mulberry32(9), out = [], ok = (name, good, detail = '') => out.push({ name, ok: !!good, detail: String(detail) });
  const tiles = new Map(H.tiles.map((t) => [t[0] + ',' + t[1], { low: null }])), city = (core) => ({ tiles, tallFrom: new Map(), core }), Core = class extends CoreCity { geoRef(n, a, idx, m, box, keep, lay) { const g = new CoreGeo(n, a, idx, m, box, keep, lay); this.geos.add(g); return g; } };
  const kc = city(new Core()), K = new FarCity(kc, D, c.id === 'ultra' ? 'ultra' : 'low'), S = H.tile, X0 = H.x0, Z0 = H.z0, W = H.nx * S, L = H.nz * S; let ver = 0;
  /* (the near city about the camera: low tiles built within 1.6 km; a tall group drawing all within 1.8 km, fewer farther out; not in at first) */
  const near = (x, z, cs, wide = 1600) => { let ch = false; for (const t of H.tiles) { const T = tiles.get(t[0] + ',' + t[1]), d = Math.hypot(X0 + (t[0] + 0.5) * S - x, Z0 + (t[1] + 0.5) * S - z), w = T.low ? d < wide + 600 : d < wide && R() < 0.8; if (w !== !!T.low) { T.low = w || null; ch = true; }
      const k = (t[0] >> 1) + ',' + (t[1] >> 1), dg = Math.hypot(X0 + ((t[0] >> 1) * 2 + 1) * S - x, Z0 + ((t[1] >> 1) * 2 + 1) * S - z), f = dg < 1800 ? 1 : dg > 9000 ? 4 : dg > 5000 ? 3 : 2; for (const q of cs) if ((q.tallFrom.has(k) || R() < 0.7) && q.tallFrom.get(k) !== f) { for (const p of cs) p.tallFrom.set(k, f); ch = true; } } if (ch) ver++; };
  const inn = (C) => { for (const g of C.core.geos) g.ready = true; };
  if (c.id !== 'late') {
    const rc = city(new Core()), F = new Ref.FarCity(rc, { ...D, w: D.W }, c.id), hash = (g, k) => { if (g.hash) return g.hash; let h = 2166136261; const add = (v) => { h = Math.imul(h ^ (v & 0xffff), 16777619); }; const P = g.attributes.position.array, A = g.attributes.color.array, B = g.attributes.roof.array; for (let v = 0; v < g.n; v++) for (let q = 0; q < 3; q++) { add(P[v * k + q]); add(A[v * k + q]); add(B[v * k + q]); } for (const i of g.index.array) add(i); return (g.hash = `${h >>> 0} ${g.n} ${g.index.array.length} ${g.index.array.BYTES_PER_ELEMENT} ${g.box}`); };
    const shown = (C, k) => [...C.core.draws].filter((d) => d.visible).map((d) => `${d.geo.m[12]} ${d.geo.m[14]} ${d.drawRange.start} ${d.drawRange.count} ${hash(d.geo, k)}`).sort();
    let bad = 0, n = 0, ex = '', most = 0, idx = 0; const path = []; for (let i = 0; i <= 40; i++) { const u = i / 40; path.push([X0 + W * (0.1 + 0.8 * u), Z0 + L * (0.5 + 0.35 * Math.sin(u * 7))]); } path.push([X0 - 9000, Z0 + L / 2], [X0 + W / 2, Z0 + L / 2], [X0 + W / 2 + 900, Z0 + L / 2 + 300], [X0 + W + 20000, Z0]);
    for (const [x, z] of path) {
      near(x, z, [kc, rc], c.id === 'ultra' ? 2600 : 1600); const cam = { x, y: 300, z };
      for (let q = 0; q < 4000; q++) { F.update(cam, Infinity, ver); inn(rc); if (!F.job && F.at) break; } for (let q = 0; q < 6; q++) { K.update(cam, Infinity, ver); inn(kc); }
      const a = shown(rc, 3), b = shown(kc, 4); n++; most = Math.max(most, a.length); if (a.length !== b.length || a.some((v, i) => v !== b[i])) { bad++; ex ||= `at ${n}: ${a.length} meshes, ${b.length}; ${a.find((v) => !b.includes(v))} | ${b.find((v) => !a.includes(v))}`; }
    }
    for (const d of kc.core.draws) { const g = d.geo, I = g.index.array, P = g.attributes.position.array; let e = 0; for (const r of g.runs) { if (r.offset !== e) idx++; e += r.count; for (let q = r.offset; q < e; q++) for (let a = 0; a < 3; a++) if (P[I[q] * 4 + a] < r.box[a] || P[I[q] * 4 + a] > r.box[a + 3]) idx++; } if (e !== I.length || P[3] !== 1) idx++; }
    ok('what is drawn, and every mesh of it: the same all along the flight', !bad && most > 40, `${bad} of ${n} places differ, up to ${most} meshes${ex && ': ' + ex}`); ok('its cull pieces: each holds its triangles, all of them', !idx, idx);
    ok('meshes let go far behind', kc.core.draws.size === rc.core.draws.size, `${kc.core.draws.size} held, ${rc.core.draws.size} before`);
  } else {
    /* (each mesh in the render core 3-9 frames after it's made: every building low enough to be the far city's is drawn once it ever was) */
    const due = new Map(); let holes = 0, twice = 0, seen = 0; const was = new Set(), key = (d) => d.geo.m[12] + ' ' + d.geo.m[14], tileOf = new Map(H.tiles.map((t) => [`${X0 + (t[0] + 0.5) * S} ${Z0 + (t[1] + 0.5) * S}`, t])), G = 2 * S;
    for (let f = 0; f < 1500; f++) {
      const x = X0 + W * (0.15 + 0.7 * (f / 1500)), z = Z0 + L * 0.5; if (f % 20 === 0) near(x, z, [kc]); K.update({ x, y: 300, z }, 1, ver);
      for (const d of kc.core.draws) { if (!due.has(d)) due.set(d, f + 3 + (R() * 6 | 0)); if (due.get(d) <= f) d.geo.ready = true; }
      const cov = new Map(), put = (i, j) => { const k = i + ',' + j; cov.set(k, (cov.get(k) || 0) + 1); };
      for (const d of kc.core.draws) { if (!d.visible || !d.geo.ready) continue; const t = tileOf.get(key(d)), relief = d.geo.attributes.roof.array === d.geo.attributes.color.array; if (t && !relief) { if (d.drawRange.start === 0) put(t[0], t[1]); continue; } if (!relief) continue;
        const cx = (d.geo.m[12] - X0) / G, cz = (d.geo.m[14] - Z0) / G, one = Math.abs(cx - Math.floor(cx) - 0.5) < 1e-6; if (one) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) put(Math.floor(cx) * 2 + a, Math.floor(cz) * 2 + b); else for (const t of H.tiles) if (Math.floor(t[0] / 8) * 4 + 2 === Math.round(cx) && Math.floor(t[1] / 8) * 4 + 2 === Math.round(cz) && (cov.get(t[0] + ',' + t[1]) || 0) === 0) put(t[0], t[1]); }
      for (const t of H.tiles) { const k = t[0] + ',' + t[1], n = cov.get(k) || 0; if (!t[3] || tiles.get(k).low) { was.delete(k); continue; } if (n) { was.add(k); seen++; } else if (was.has(k)) holes++; if (n > 1) twice++; }
    }
    /* (the near city still standing where the camera was, the camera far off: each mesh made once, not dropped and made again) */
    for (const T of tiles.values()) T.low = true; ver++; const cam = { x: X0 - 40000, y: 9000, z: Z0 }, n0 = K.stats.made; for (let q = 0; q < 60; q++) { K.update(cam, 1, ver); inn(kc); if (K.stats.made - n0 > 5000) break; } const n1 = K.stats.made; for (let q = 0; q < 30; q++) { K.update({ ...cam, x: cam.x + q * 30 }, 1, ver); inn(kc); }
    for (const T of tiles.values()) T.low = null; ver++; for (let q = 0; q < 900; q++) { K.update(cam, 1, ver); inn(kc); } const n2 = K.stats.made; for (let q = 0; q < 30; q++) { K.update({ ...cam, x: cam.x + q * 30 }, 1, ver); inn(kc); }
    ok('far off, whether or not the near city still stands: nothing made over and over', n1 - n0 < 1500 && n2 === K.stats.made, `${n1 - n0}, then ${K.stats.made - n2}`);
    ok('a tile\'s low buildings, once drawn, never go while a mesh is on its way', !holes && seen > 1e4, `${holes} of ${seen}`); ok('and none is drawn twice', !twice, twice);
  }
  return out;
}
