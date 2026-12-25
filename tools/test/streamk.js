// Node suite: what of a place streams in, in C++ (kern/stream.h, src/streamK.js), against the JavaScript it was ported from
// (tools/test/ref/layoutSched.js): made-up places flown over with files and meshes coming back late and out of order. Every
// frame the same chunks fetched, dropped, meshed next, drawn and at what level, faded, covered and late.
export const nodeSuite = { files: ['kern/stream.h', 'kern/game.cpp', 'src/streamK.js', 'tools/test/ref/layoutSched.js', 'tools/test/streamk.js'], headless: true };
export const cases = () => [{ id: 'a car', v: 30, cost: 1 }, { id: 'a plane', v: 90, cost: 1 }, { id: 'a jet', v: 300, cost: 1 }, { id: 'the fastest', v: 980, cost: 1 }, { id: 'jumps and stops', v: 150, jump: true, cost: 1 }];
export async function runCase(c) {
  (await import('../../src/worldK.js')).noWorld().E.squareForget(); /* (another suite's squares, in the same worker: they make the window finer) */ const { StreamK, COARSE, FINE, LEVEL } = await import('../../src/streamK.js'), { Sched } = await import('./ref/layoutSched.js'), { mulberry32 } = await import('../../src/noise.js');
  const R = mulberry32(c.v * 7 + 1), S = 500, P = []; for (let ix = -14; ix < 30; ix++) for (let iz = -20; iz < 16; iz++) if (R() < 0.93) P.push({ ix, iz }); // (holes: places with no chunk)
  const A = new Sched(S, P), B = new StreamK(S, P, { fine: 900, load: 2500, drop: 4000, ahead: 4 }), { E, p } = B, num = (k) => B.num(...k.split(',').map(Number)), lv = { fine: FINE, coarse: COARSE }, name = (q) => B.key(q >> 2) + ':' + LEVEL[q & 3];
  const bad = {}, n = {}, same = (what, a, b, k = 1) => { n[what] = (n[what] || 0) + k; if (a !== b) (bad[what] ||= []).push(`frame ${f}: ${String(a).slice(0, 90)}, now ${String(b).slice(0, 90)}`); };
  let f = 0, t = 1000, x = 200, z = -300, a = 0.6; const files = [], jobs = []; let busy = 0;
  for (; f < 3000; f++) {
    const dt = 1 / 60 + (R() < 0.03 ? R() * 0.2 : 0); t += dt * 1000; a += (R() - 0.5) * 0.05; const v = c.jump && (f % 900) > 600 ? 0 : c.v; x += Math.cos(a) * v * dt; z += Math.sin(a) * v * dt;
    if (Math.abs(x - 4000) > 10000 || Math.abs(z + 1000) > 8000) a = Math.atan2(-1000 - z, 4000 - x); if (c.jump && f % 700 === 350) { x = 4000 + (R() - 0.5) * 12000; z = -1000 + (R() - 0.5) * 12000; }
    A.look(x, z, t); B.look(x, z, t); A.fadeOn(t); for (const k of B.fade(t)) { const o = A.chunks.get(B.key(k)); if (o) same('fades', o.gfStep, E.stStep(p, k)); }
    const [drop, load] = A.scan(), q = B.scan(true), d2 = q.filter((k) => k < 0).map((k) => B.key(~k)), l2 = q.filter((k) => k >= 0).map((k) => B.key(k)); same('dropped', drop.sort().join(' '), d2.slice().sort().join(' '), drop.length); same('fetched', load.join(' '), l2.join(' '), load.length);
    for (const k of drop) { A.drop(k); E.stDrop(p, num(k)); } for (const k of load) { const o = A.hold(k); E.stHeld(p, num(k), 0); files.push({ o, at: f + 1 + Math.floor(R() * 40) }); }
    for (let i = files.length - 1; i >= 0; i--) { const { o, at, pts } = files[i]; if (at > f) continue; files.splice(i, 1); if (A.chunks.get(o.k) !== o) continue; if (pts) { o.wait = false; E.stWait(p, num(o.k), 0); continue; }
      o.in = true; E.stHeld(p, num(o.k), 1); if (R() < 0.5) { o.wait = true; E.stWait(p, num(o.k), 1); files.push({ o, at: f + 1 + Math.floor(R() * 60), pts: true }); }
      for (const l of Math.hypot(o.cx - x, o.cz - z) >= 900 ? ['fine', 'coarse'] : ['fine']) { A.ask(o, l); E.stAsk(p, num(o.k), lv[l], t); } }
    if (f % 200 === 0) { const N = P.filter(() => R() < 0.01); A.need = new Set(N.map((e) => e.ix + ',' + e.iz)); E.stNeed(p, -1, 0); for (const e of N) E.stNeed(p, B.num(e.ix, e.iz), 1); }
    while (busy < 4) { const s = R() < 0.2, u = A.next(s), w = B.next(s); same('made next', u, w && B.key(w.k) + ':' + LEVEL[w.lv]); if (!u) break; busy++; const [k, l] = u.split(':'); jobs.push({ o: A.chunks.get(k), l, at: f + 1 + Math.floor(R() * 8) }); }
    for (let i = jobs.length - 1; i >= 0; i--) { const { o, l, at } = jobs[i]; if (at > f) continue; jobs.splice(i, 1); busy--; if (A.chunks.get(o.k) !== o) continue; A.have(o, l); E.stHave(p, num(o.k), lv[l]); }
    const u = A.due(), w = B.due(true, t).map(name); same('drawn', u.join(' '), w.join(' '), u.length); const most = 1 + Math.floor(R() * 4); if (u.length > most) { A.dirty = true; E.stLater(p); }
    for (const e of u.slice(0, most)) { const [k, l] = e.split(':'); A.show(A.chunks.get(k), l); E.stShow(p, num(k), lv[l], 1); E.stMark(p, num(k), 1); }
    if (f % 15 === 0) { const o = A.late(t), b = B.late(t); same('waiting and late', o.waiting + ' ' + o.late, b.waiting + ' ' + b.late); const W = new Uint32Array(16), at = B.window(W); same('covered window', A.window(), [at.i, at.j, ...W].join());
      for (let i = 0; i < 6; i++) { const x0 = x + (R() - 0.5) * 6000, z0 = z + (R() - 0.5) * 6000, s = R() * 1500; same('covered', A.covered(x0, z0, x0 + s, z0 + s), B.covered(x0, z0, x0 + s, z0 + s)); } }
  }
  B.free(); return ['fetched', 'dropped', 'made next', 'drawn', 'fades', 'covered window', 'covered', 'waiting and late'].map((k) => ({ name: `${c.id}: ${k}: the same every frame`, ok: !bad[k] && (n[k] > 0 || (k === 'dropped' && c.v < 90)), why: bad[k] ? `${bad[k].length} differ; ${bad[k][0]}` : `${n[k] || 0} compared` }));
}
