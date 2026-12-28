// Node suite: what a city's own layers are made of, as C++ makes it for the website and the app alike (kern/cityShown.h), beside the same files read by JavaScript: New York's bridges at every
// level of quality (src/bridges.js), the Statue of Liberty's forms (three's own loader), where the road signs' letters are in their picture (src/signText.js, which paints it), the railways' squares.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from '../../vendor/addons/GLTFLoader.js';
import { MeshoptDecoder } from '../../vendor/addons/meshopt_decoder.module.js';
import { bridgesFile, openBridges } from '../../src/bridges.js';
import { letters } from '../../src/signText.js';
import { scanAt } from '../../src/realLandmarks.js';
import { WorldK } from '../../src/worldK.js';
import { Runner, block, RAIL, ASKS, DONE } from '../../src/jobsK.js';
export const nodeSuite = { files: ['kern/cityShown.h', 'kern/glb.h', 'kern/placeOpen.h', 'kern/placeFiles.h', 'kern/landmarks.h', 'kern/tracks.h', 'src/bridges.js', 'src/signText.js', 'src/tracksK.js', 'src/realLandmarks.js', 'assets/landmarks/liberty.glb', 'assets/real/nyc/bridges*.bin.gz'] };
export const cases = () => [...['low', 'medium', 'high', 'ultra'].map((q) => ({ id: `nyc ${q}`, place: 'nyc', q, cost: 6 })), { id: 'lauterbrunnen low', place: 'lauterbrunnen', q: 'low', cost: 4 }];
const file = (f) => { const b = readFileSync(new URL('../../assets/' + f, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
export async function runCase({ id, place, q }) {
  const { nodeWorld } = await import('./node/world.mjs'), { world: W } = await nodeWorld(place, q, { squares: place === 'nyc' }), { E } = WorldK.of(W), out = [], ok = (name, good, why = '') => out.push({ name: `${id}: ${name}`, ok: !!good, why: String(why) });
  const names = []; for (let i = 0, a; (a = E.stageName(0, i) >>> 0); i++) { const b = new Uint8Array(E.memory.buffer); let e = a; while (b[e]) e++; names.push(new TextDecoder().decode(b.slice(a, e))); }
  const of = (n) => { const p = E.cvOf(names.indexOf(n)) >>> 0; return p ? [...new Float64Array(E.memory.buffer, p + 8, 15)] : null; }, f8 = (p, n) => [...new Float64Array(E.memory.buffer, p, n)];
  const off = (p, A, e = 0) => { if (!p) return 'not there'; const a = new A.constructor(E.memory.buffer, p, A.length); let w = 0; for (let i = 0; i < A.length; i++) w = Math.max(w, Math.abs(a[i] - A[i])); return w <= e ? '' : `${w} off`; }; // (how far a list there is from one here)
  const given = (p, g, e = [0, 0, 0]) => { const [n, ni, wide, pos, nor, , col, ix] = f8(p, 10); return [n !== g.pos.length / 3 && 'corners', off(pos, g.pos, e[0]), g.nor && off(nor, g.nor, e[1]), g.col && off(col, g.col, e[2]), g.ix && (ni !== g.ix.length || wide !== +(g.ix.BYTES_PER_ELEMENT === 4) ? 'indices' : off(ix, g.ix))].filter(Boolean).join(); };
  try {
    if (place === 'nyc') {
      const B = await openBridges(file(`real/nyc/${bridgesFile(q)}`), q), [n, at, nr, reach, nc, cs, ls] = of('world.towns.bridges'), bad = [];
      if (n !== B.items.length || f8(reach, nr * 2).join() !== B.reach.flat().join()) bad.push('which there are, or from where their levels are drawn');
      B.items.forEach((it, k) => {
        const M = B.mesh(it), [nv, bufs, own, stands, round, span] = f8(at + k * 48, 6), P = [...new Uint32Array(E.memory.buffer, bufs, 5)], s = [...new Int32Array(E.memory.buffer, span, 8)];
        const w = [nv !== M.vertices && 'corners', ...M.buffers.map((A, i) => off(P[i], A)), off(own, Float32Array.from(M.local)), off(stands, M.transform), off(round, Float32Array.from(M.box.map((v, i) => v + (i < 3 ? -1 : 1)))), s.join() !== [0, M.levels, 0, ...M.counts].join() && 'levels', M.levels > 1 && off(span + 32, Float64Array.of(...M.line[0], ...M.line[1], M.halfW))].filter(Boolean); if (w.length) bad.push(`${it.name}: ${w}`);
      });
      const C = B.cables(), l = B.lines(), L = B.lights(), lit = of('world.towns.bridgeLights'); if (nc !== C.length || !!ls !== !!l || !!lit !== !!L) bad.push('its cables, lines or lights'); else { C.forEach((c, k) => { const w = given(cs + k * 80, { ...c, ix: c.indices }); if (w) bad.push(`cable ${k}: ${w}`); }); if (l) { const w = given(ls, l); if (w) bad.push(`lines: ${w}`); } if (L) { const w = lit[0] !== L.pos.length / 3 || off(lit[1], L.pos) || off(lit[2], L.col); if (w) bad.push(`lights: ${w}`); } }
      ok('the bridges, as the file has them', !bad.length && n > 5, bad.join('; ') || `${n} bridges, ${nc} cables, ${l ? 'lines' : 'no lines'}, ${lit?.[0] ?? 0} lights`);
      // she stands as she did when three's loader read her, each form from its distance to the next one's
      const scene = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(file('landmarks/liberty.glb'), '')).scene, { x, z, fx, fz, y0 } = scanAt(W, W.loc.city.statue), place_ = new THREE.Matrix4().makeRotationY(Math.atan2(-fx, -fz)).setPosition(x, y0, z), [forms, G, T, D, flame] = of('world.towns.landmarks'), wrong = [];
      const all = (a, w) => Float32Array.from({ length: a.count * w }, (_, i) => a.getComponent(Math.floor(i / w), i % w)); if (forms !== 3 || flame !== 1 || f8(D, 3).join() !== '0,450,1600') wrong.push(`${forms} forms, ${flame} flame, from ${f8(D, 3)}`);
      ['lod0', 'lod1', 'lod2', 'flame'].forEach((name, k) => { const m = scene.getObjectByName(name), g = m.geometry, A = g.attributes; m.updateMatrix(); const w = given(G + k * 80, { pos: all(A.position, 3), nor: all(A.normal, 3), col: all(A.color, 3), ix: g.index.array }, [1e-6, 0.02, 1e-6]) || off(T + k * 64, Float32Array.from(place_.clone().multiply(m.matrix).elements), 2e-3); if (w) wrong.push(`${name}: ${w}`); });
      ok('the statue, as three reads her', !wrong.length, wrong.join('; '));
      const signs = of('world.parts'), R = letters(), [rects, rest] = [R.length - 75, 75]; ok('the letters are where they were painted', signs && E.cvSigns() && !off(signs[0], R.subarray(0, rects), 1e-7) && !off(signs[0] + rects * 4, R.subarray(rects, rects + rest), 1e-4), signs ? off(signs[0], R, 1e-4) : 'no signs');
      ok('the city and its signs', of('world.towns.city')?.[0] > 0 && (q === 'low' || of('world.towns.signs')?.[0] > 0) && of('world.squares'), '');
    } else ok('no city, no statue, but the cable cars\' lines', !of('world.towns.city') && !of('world.towns.bridges') && of('world.parts')?.[0] === 0 && /* (its squares' lamps and signs, none with words on) */ of('world.towns.landmarks')?.[0] === 0 && of('world.towns.landmarks')[5] > 10, of('world.towns.landmarks'));
    // the railways: a square's job as the page makes it of the map's lines, how many meshes come of all (on flat ground: how many corners there are doesn't hang on the heights)
    const cells = new Map(), CELL = 2000, run = new Runner(); for (const e of W.real.osm.rails) { const f = e[2]; if (e[4] || f.length < 4) continue; for (let k = 0; k + 3 < f.length; k += 2) for (let i = Math.floor((Math.min(f[k], f[k + 2]) - 1) / CELL); i <= Math.floor((Math.max(f[k], f[k + 2]) + 1) / CELL); i++) for (let j = Math.floor((Math.min(f[k + 1], f[k + 3]) - 1) / CELL); j <= Math.floor((Math.max(f[k + 1], f[k + 3]) + 1) / CELL); j++) { const K = `${i},${j}`; if (!cells.has(K)) cells.set(K, new Set()); cells.get(K).add(e); } }
    let n = 0, tris = 0;
    for (const [K, S] of cells) { const L = [...S], I = Int32Array.from(L.flatMap((e) => [e[2].length >> 1, e[1] ? 1 : 0])), P = Float64Array.from(L.flatMap((e) => e[2].slice(0, e[2].length & ~1))); const J = block([Float64Array.of(...K.split(',').map(Number), CELL), I, P]); let at = [], r = run.run(RAIL, J); while (r.end === ASKS) { at.push(...new Float64Array(r.bufs[0])); r = run.run(RAIL, J, [Float64Array.from(at), new Float64Array(at.length / 3)]); }
      if (r.end !== DONE) throw Error(r.why); const H = new Int32Array(r.bufs[0].slice(0, 256)); for (const m of [8, 16, 24]) { const ni = H[(m + 5) * 2 + 1]; if (ni) { n++; tris += ni / 3; } } /* (kern/railJob.h: ballast, coarse, steel) */ }
    const T = W.towns.rails; ok('the railways, every square of them', T && !T.laying && T.count === n && n > 20 && E.rwCorners(T.p) === tris * 3, `${T?.count} meshes of ${n}, ${E.rwCorners(T?.p)} corners of ${tris * 3}, ${cells.size} squares`);
  } finally { W.dispose(); }
  return out;
}
