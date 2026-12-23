// Node suite: the ground's drawing in C++ (kern/land.h, src/landK.js): which features a piece of ground needs, against the
// JavaScript it was ported from (tools/test/ref/land.js), what a tile is hidden by, and a flight over made-up chunks: ground never
// taken away before what replaces it is ready, and nothing left behind; and the watched uniforms (groundKit.js Watch).
export const nodeSuite = { files: ['kern/land.h', 'kern/stream.h', 'kern/game.cpp', 'src/landK.js', 'src/gfx/layers/groundKit.js', 'tools/test/ref/land.js', 'tools/test/landk.js'], headless: true };
export const cases = () => [{ id: 'needs', cost: 1 }, { id: 'swaps', cost: 1 }, { id: 'watch', cost: 1 }];
export async function runCase(c) {
  const { LandK, FINE_SET, BLOCK_SET, OTHER_SET } = await import('../../src/landK.js'), { mulberry32 } = await import('../../src/noise.js'), R = mulberry32(5), out = [], ok = (name, good, detail = '') => out.push({ name, ok: !!good, detail: String(detail) });
  if (c.id === 'needs') {
    const THREE = await import('three'), { TUBES } = await import('../../src/shaders.js'), { terrainNeed } = await import('./ref/land.js'), K = new LandK(), V = (n) => (R() - 0.5) * n; let bad = 0, n = 0, moved = 0; const seen = new Set();
    const U = () => ({ rockK: { value: new THREE.Vector4(0, 0, 0, R() < 0.3 ? 1 : 0) }, shadowOn: { value: R() < 0.5 ? 0 : 0.7 }, satHiR: { value: new THREE.Vector3(V(4000), V(4000), R() < 0.2 ? 0 : 1 / (2000 + R() * 8000)) }, coverR: { value: new THREE.Vector3(V(4000), V(4000), R() < 0.3 ? 0 : 1 / (R() * 6000)) } });
    let Us = [U(), U(), U()]; const was = [TUBES.tubeN.value, TUBES.tubeBox.value.clone(), TUBES.tubeY.value.clone()], st = K.set(OTHER_SET), slot = K.slot(true), P = []; K.look(TUBES, Us);
    for (let i = 0; i < 400; i++) { const x = V(9000), y = V(300), z = V(9000), b = [x, y, z, x + R() * 900, y + R() * 90, z + R() * 900].map(Math.fround), place = i % 4 === 3 ? -1 : i % 4; P.push({ b, place, i: K.add(st, i + 1, slot, place, b) }); }
    for (let f = 0; f < 60; f++) {
      if (f) { Us = [U(), U(), U()]; TUBES.tubeN.value = R() < 0.3 ? 0 : 3; const x = V(8000), z = V(8000), y = V(300); TUBES.tubeBox.value.set(x, z, x + 3000, z + 3000); TUBES.tubeY.value.set(y, y + 60); const old = P.map((p) => K.need(p.i)), again = new Set(K.look(TUBES, Us)); P.forEach((p, q) => { if ((old[q] !== K.need(p.i)) !== again.has(p.i)) bad++; }); }
      for (const p of P) { const w = p.place < 0 ? 0 : terrainNeed(Us[p.place], p.b); seen.add(w); n++; if (K.need(p.i) !== w) bad++; }
      const p = P[f * 3]; p.b = p.b.map((v) => Math.fround(v + 500)); const w = p.place < 0 ? 0 : terrainNeed(Us[p.place], p.b), h = K.need(p.i); if (K.move(p.i, p.b) !== (w !== h) || K.need(p.i) !== w) moved++;
    }
    TUBES.tubeN.value = was[0]; TUBES.tubeBox.value.copy(was[1]); TUBES.tubeY.value.copy(was[2]); K.free(); ok('the features each piece needs: the same, and told of when they change', !bad && seen.size > 12, `${bad} of ${n} differ, ${seen.size} kinds`); ok('a piece that moved: the same', !moved, moved);
  }
  if (c.id === 'swaps') {
    const { StreamK, COARSE, FINE } = await import('../../src/streamK.js'), N = 8, P = []; for (let ix = 0; ix < N; ix++) for (let iz = 0; iz < N; iz++) P.push({ ix, iz });
    const sk = new StreamK(500, P, { fine: 900, load: 2500, drop: 4000, ahead: 4 }), K = new LandK(sk), E = sk.E, C = P.map((p) => ({ n: sk.num(p.ix, p.iz), shown: 0, b: (p.ix >> 1) * 4 + (p.iz >> 1) })), by = []; for (const q of C) by[q.n] = q;
    const vis = new Map(), g = { visibilityRaw(W) { for (const w of W) vis.set(w & 0x7fffffff, w >>> 31); } }, sets = new Map(), fine = new Map(), block = new Map(), mark = new Set(), late = []; let id = 1, f = 0, holes = 0, soon = 0, stray = 0, drawn = 0, kept = 0;
    /* (a set: its pieces' textures in some frames later) */
    const make = (kind, k, cs) => { const s = { st: K.set(kind, k), ds: [], cs, slots: [] }; for (let i = 0; i < 1 + (R() * 3 | 0); i++) { const slot = K.slot(); s.slots.push(slot); K.add(s.st, id, slot, -1); s.ds.push(id++); late.push([slot, f + (R() * 6 | 0), s]); } s.wait = s.slots.length; sets.set(s.st, s); return s; };
    const free = (s) => { K.gone(s.st); sets.delete(s.st); s.dead = true; for (const d of s.ds) vis.delete(d); for (const [k, v] of fine) if (v === s) fine.delete(k); }, seen = (s) => !!s && !s.dead && s.ds.every((d) => vis.get(d) === 1);
    const merge = (b) => { const o = block.get(b); block.delete(b); if (o) { if (K.ready(o.st)) K.retire(o.st); else free(o); } const cs = C.filter((q) => q.b === b && q.shown === COARSE).map((q) => q.n); if (!cs.length) return; const s = make(BLOCK_SET, 0, cs); K.chunks(s.st, cs); block.set(b, s); }, dirty = new Set();
    const tile = K.set(OTHER_SET), ts = K.slot(true); K.add(tile, 1e6, ts, -1); K.square(tile, 0, 0, 1000, 1000); let tileBad = 0;
    for (; f < 3000; f++) {
      if (f % 3 === 0) { const q = C[R() * C.length | 0], r = R();
        if (!q.shown || r < 0.8) { const lv = q.shown ? (q.shown === FINE ? COARSE : FINE) : R() < 0.5 ? FINE : COARSE; if (!sk.drawn(q.n)) K.hold(q.n); q.shown = lv; E.stShow(sk.p, q.n, lv, 0); if (lv === COARSE) { dirty.add(q.b); if (fine.has(q.n)) K.leave(fine.get(q.n).st); } else { dirty.add(q.b); if (fine.has(q.n)) K.leave(fine.get(q.n).st, false); else fine.set(q.n, make(FINE_SET, q.n)); } }
        else { if (q.shown === COARSE) dirty.add(q.b); q.shown = 0; E.stDrop(sk.p, q.n); mark.delete(q.n); if (fine.has(q.n)) free(fine.get(q.n)); K.drop(q.n); } }
      if (f % 7 === 0) for (const b of dirty) { dirty.delete(b); merge(b); break; }
      for (let i = late.length - 1; i >= 0; i--) if (late[i][1] <= f) { if (!late[i][2].dead) K.ok(late[i][0], true); late.splice(i, 1); }
      if (K.step(true, g)) { const M = K.list(1), G = K.list(2); for (const k of M) { mark.add(k); E.stMark(sk.p, k, 1); const s = by[k].shown === FINE ? fine.get(k) : block.get(by[k].b); if (!seen(s)) soon++; } for (const st of G) { kept++; free(sets.get(st)); } }
      /* (every chunk whose ground before was cut away has something drawn there: its own, its block's, or what it had) */
      for (const k of mark) { drawn++; if (![...sets.values()].some((s) => seen(s) && (s === fine.get(k) || s.cs?.includes(k)))) holes++; }
      const cov = [0, 1].every((i) => [0, 1].every((j) => sk.drawn(sk.num(i, j)))); K.step(true, g); if (vis.has(1e6) && (vis.get(1e6) === 1) === cov) tileBad++;
    }
    for (let i = 0; i < 40; i++) { for (const b of [...dirty]) { dirty.delete(b); merge(b); } for (const [slot, , s] of late.splice(0)) if (!s.dead) K.ok(slot, true); if (K.step(true, g)) { const G = K.list(2); for (const k of K.list(1)) E.stMark(sk.p, k, 1); for (const st of G) free(sets.get(st)); } }
    const live = new Set([tile, ...[...fine.values(), ...block.values()].map((s) => s.st)]); for (const st of sets.keys()) if (!live.has(st)) stray++; for (const [k, s] of fine) if (by[k].shown !== FINE) stray++;
    ok('no hole: ground cut away only where something is drawn', !holes && drawn > 10000, `${holes} of ${drawn}`); ok('a first drawing is told of once all of it shows', !soon, soon); ok('what was replaced goes, once', !stray && kept > 100, `${stray} left, ${kept} went`); ok('a tile is hidden just while its chunks cover it', !tileBad, tileBad);
    K.step(false, g); ok('hidden: everything', [...vis.values()].every((v) => !v)); K.free(); sk.free();
  }
  if (c.id === 'watch') {
    const THREE = await import('three'), { Watch } = await import('../../src/gfx/layers/groundKit.js'), U = { satSun: { value: new THREE.Vector3(1, 2, 3) }, rDash: { value: [1, 2, 3, 4] }, satGain: { value: 1 }, satHi: { value: null }, uTime: { value: 0 } }, m = { userData: { U }, emissive: new THREE.Color(0, 0, 0), roughness: 1 };
    const W = new Watch({ w: null }).of(m).of(m), t = new THREE.Texture(); W.dirty(); ok('nothing changed: nothing to do', !W.dirty()); U.uTime.value = 5; ok('a uniform the ground does not read: nothing to do', !W.dirty());
    const each = [['a vector', () => { U.satSun.value.y = 9; }], ['a list', () => { U.rDash.value[3] = 5; }], ['a number', () => { U.satGain.value = 2; }], ['a texture', () => { U.satHi.value = t; }], ['its picture', () => { t.needsUpdate = true; }], ['another texture', () => { U.satHi.value = new THREE.Texture(); }], ['a colour', () => { m.emissive.g = 0.5; }], ['a finish', () => { m.roughness = 0.4; }]];
    for (const [name, fn] of each) { fn(); const a = W.dirty(), b = W.dirty(); ok(`${name}: seen once`, a && !b, `${a} ${b}`); }
  }
  return out;
}
