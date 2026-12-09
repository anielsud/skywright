// People about town (#625): the baked figures (tools/people/crowd.mjs -> assets/people/crowd.*) and the crowd at New York.
//   bake      the committed files are what the bake makes today (the crew rig, the body or the gait changed: re-bake);
//             the levels within their triangle budgets; every pose finite, standing 1 tall on y = 0, the walk looping
//             (its last frame flows into its first), sitting lower than standing; every kind of clothing present
//   nyc       the crowd is on at Low (Niam's tier) in New York, its people worked out round Times Square, and drawn
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const nodeSuite = { files: ['src/crowd.js', 'src/crew.js', 'src/body.js', 'assets/people/gait.json', 'assets/people/crowd.json', 'assets/people/crowd.bin', 'tools/people/crowd.mjs', 'tools/test/crowd.js'], headless: true };
export function cases() { return [{ id: 'bake', kind: 'bake', cost: 3 }, { id: 'nyc crowd at Low', kind: 'nyc', world: 'nyc', cost: 4 }]; }
const REPO = fileURLToPath(new URL('../../', import.meta.url));

export async function runCase(c) {
  const out = [], add = (name, ok, why = '') => out.push({ name, ok: !!ok, why: String(why) });
  if (c.kind === 'bake') {
    const { bakeCrowd } = await import('../people/crowd.mjs'), b = bakeCrowd();
    const meta = JSON.parse(readFileSync(REPO + 'assets/people/crowd.json', 'utf8')), bin = readFileSync(REPO + 'assets/people/crowd.bin');
    add('the committed people are today\'s bake (else: node --import ./tools/test/node/setup.mjs tools/people/crowd.mjs)', JSON.stringify(meta) === JSON.stringify(b.meta) && Buffer.compare(bin, b.bin) === 0, `${bin.length} bytes committed, ${b.bin.length} baked`);
    const [near, far] = meta.levels, F = meta.frames, n = F.count, h = THREE.DataUtils.fromHalfFloat;
    add('levels within budget', near.tris <= 1400 && near.tris > 900 && far.tris <= 260 && far.tris > 150, `near ${near.tris}, far ${far.tris} triangles`);
    for (const L of meta.levels) {
      const vat = new Uint16Array(bin.buffer, bin.byteOffset + L.vat, n * L.verts * 8), mat = new Uint8Array(bin.buffer, bin.byteOffset + L.mat, L.verts);
      const P = (f, j, k) => h(vat[(f * L.verts + j) * 8 + k]);
      let bad = 0; for (let i = 0; i < vat.length; i++) if ((i & 3) !== 3 && !Number.isFinite(h(vat[i]))) bad++;
      const box = (f) => { let y0 = Infinity, y1 = -Infinity; for (let j = 0; j < L.verts; j++) { y0 = Math.min(y0, P(f, j, 1)); y1 = Math.max(y1, P(f, j, 1)); } return [y0, y1]; };
      const [s0, s1] = box(F.stand), [, sit1] = box(F.sit);
      // the walk loops: the last frame to the first moves no more than an average frame to the next
      const step = (a, b) => { let m = 0; for (let j = 0; j < L.verts; j++) m = Math.max(m, Math.hypot(P(a, j, 0) - P(b, j, 0), P(a, j, 1) - P(b, j, 1), P(a, j, 2) - P(b, j, 2))); return m; };
      const W = F.walk[1]; let avg = 0; for (let f = 0; f < W - 1; f++) avg += step(f, f + 1) / (W - 1);
      const kinds = new Set(mat);
      add(`${L.name}: every pose finite`, !bad, `${bad} not finite`);
      add(`${L.name}: standing 1 tall, feet on the ground`, Math.abs(s0) < 0.01 && Math.abs(s1 - 1) < 0.01, `y ${s0.toFixed(3)} to ${s1.toFixed(3)}`);
      add(`${L.name}: sitting is lower than standing`, sit1 < 0.85, `top of the head ${sit1.toFixed(2)} sitting`);
      add(`${L.name}: the walk loops`, step(W - 1, 0) < avg * 2, `last to first ${step(W - 1, 0).toFixed(3)}, a frame on average ${avg.toFixed(3)} (heights)`);
      add(`${L.name}: skin, shirt, trousers, shoes and hair all there`, [0, 1, 2, 3, 4].every((k) => kinds.has(k)), [...kinds].sort().join(','));
    }
    return out;
  }
  if (c.kind === 'nyc') {
    const { worldAt } = await import('./node/world.mjs'), { world: W } = await worldAt('nyc'), C = W.crowd;
    add('the crowd is on at Low in New York', C?.on && C.level === 0, `on ${C?.on}, level ${C?.level}`);
    if (!C?.on) return out;
    const [x, z] = C.ts, y = W.layout.heightAt(x, z), cam = new THREE.PerspectiveCamera(); cam.position.set(x + 10, (y === y ? y : 0) + 2, z + 10);
    W.layout.heightAt(x, z); // (the layout's chunk there meshed: lazyLayout)
    for (const k of W.layout.active?.keys?.() || []) if (!C.chunks.has(k)) C.chunks.set(k, { c: W.layout.active.get(k), cells: null });
    for (let i = 0; i < 400 && (C.gen || [...C.chunks.values()].some((e) => !e.cells)); i++) C.update(cam);
    C.gather(cam.position);
    add('people round Times Square at Low, walking, drawn', C.stats.people > 50 && C.near.geometry.instanceCount + C.far.geometry.instanceCount > 20, `${C.stats.people} people worked out, ${C.near.geometry.instanceCount} near + ${C.far.geometry.instanceCount} far drawn`);
    let walking = 0; for (const e of C.chunks.values()) for (const q of e.cells?.values() || []) for (let i = 0; i < q.p.length; i += 16) if (q.p[i + 7] > 0) walking++;
    add('at Low they walk (not just stand)', walking > 10, `${walking} walking`);
    return out;
  }
  return out;
}
