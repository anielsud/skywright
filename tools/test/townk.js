// Node suite: the near city's choices in C++ (kern/town.h, src/townK.js) against the JavaScript they were ported from
// (tools/test/ref/town.js), over a made-up city flown through at random: what each group, cell and roof furniture draws, the low
// tiles wanted, each cell's relief by its squares with a builder that answers late; and that what is sent to the render core, only
// what changed, leaves it showing what a full send would.
export const nodeSuite = { files: ['kern/town.h', 'kern/game.cpp', 'src/townK.js', 'src/cityDraw.js', 'tools/test/ref/town.js', 'tools/test/townk.js'], headless: true };
export const cases = () => ['levels', 'tiles', 'relief', 'sends'].map((id) => ({ id, cost: 1 }));
const CFG = { levelD: [5000, 3000, 1800], furnD: 1300, groupR: 1400, furnFar: 400, lowR: 900, tileR: 700, relD: [700, 450, 180], casts: true };
export async function runCase(c) {
  const { TownK, KINDS } = await import('../../src/townK.js'), Ref = await import('./ref/town.js'), { mulberry32 } = await import('../../src/noise.js'), R = mulberry32(11), out = [], ok = (name, good, detail = '') => out.push({ name, ok: !!good, detail: String(detail) });
  const box = (x, z, s) => { const y = R() * 20; return [x - s * R(), y, z - s * R(), x + s * R(), y + 10 + R() * 200, z + s * R()]; }, T = new TownK(CFG), U = CFG;
  /* (a camera: long runs, turns, a jump now and then) */
  const cam = { x: 0, y: 300, z: 0 }; let hd = 0; const fly = (v) => { if (R() < 0.02) { cam.x = R() * 12000 - 2000; cam.z = R() * 12000 - 2000; } hd += (R() - 0.5) * 0.4; cam.x += Math.cos(hd) * v; cam.z += Math.sin(hd) * v; cam.y = Math.max(5, cam.y + (R() - 0.5) * v); if (Math.abs(cam.x - 4000) > 9000 || Math.abs(cam.z - 4000) > 9000) { cam.x = cam.z = 4000; } };
  if (c.id === 'levels') {
    const W = { ...U, groups: [], furn: [] }, group = (x, z) => {
      const lv = [30, 60, 90].map((n) => 3 * (n + (R() * 30 | 0))), g = { x, z, lv, cells: [], furn: [], from: 0 }; g.row = T.row('group', 0, 999, box(x, z, 1000)); g.i = T.group(x, z, lv, g.row); W.groups.push(g);
      for (let k = 0, n = 1 + (R() * 16 | 0); k < n; k++) { const q = { box: box(x + (k % 4 - 1.5) * 500, z + ((k >> 2) - 1.5) * 500, 260), hasFar: R() < 0.95 }; q.a = T.row('cell', k * 10, 10, q.box); q.b = q.hasFar ? T.row('far', k * 10, 10, q.box) : -1; T.cell(g.i, q.a, q.b); g.cells.push(q); }
      for (const tank of [false, true]) { const f = { tank, box: box(x, z, 900) }; f.row = T.row('furn', 0, 60, f.box); T.furn(f.row, g.i, ...(tank ? [60, 30] : [0, 0])); g.furn.push(f); } };
    for (let i = 0; i < 25; i++) group((i % 5) * 2000, (i / 5 | 0) * 2000);
    for (let i = 0; i < 40; i++) { const f = { tank: i % 2 === 0, box: box(R() * 8000, R() * 8000, 500) }; f.row = T.row('furn', 0, 60, f.box); T.furn(f.row, -1, ...(f.tank ? [60, 30] : [0, 0])); T.vis(f.row, true); W.furn.push(f); }
    let bad = 0, ex = '', looks = 0, sets = 0, idle = 0, twice = 0; const at = { x: 1e9, y: 0, z: 0 };
    for (let f = 0; f < 3000; f++) {
      fly(R() < 0.3 ? 3 : 60); if (f % 400 === 399) group(R() * 8000, R() * 8000); if (f % 170 === 3) { const g = W.groups[R() * W.groups.length | 0]; g.lv = g.lv.map((n) => n - 3); T.levels(g.i, g.lv); at.x = 1e9; } if (f % 400 === 399) at.x = 1e9;
      const farD = f % 900 > 850 ? Infinity : 1000, set = f % 1100 < 1000; if (farD !== W.farD || set !== W.set) at.x = 1e9; W.farD = farD; W.set = set;
      const did = T.step(cam, farD, set) & 1, due = (cam.x - at.x) ** 2 + (cam.y - at.y) ** 2 + (cam.z - at.z) ** 2 > 400; if (!!did !== due) { bad++; ex ||= `frame ${f}: looked ${did}, due ${due}`; } if (!did) { idle++; continue; } looks++; Object.assign(at, cam); Ref.levels(W, cam, farD, set);
      const S = [...T.list('sets')], F = [...T.list('froms')]; for (let o = 0; o < S.length; o += 2 + S[o + 1]) { const g = W.groups[S[o]], was = String(g.made); g.made = S.slice(o + 2, o + 2 + S[o + 1]); if (was === String(g.made)) twice++; sets++; if (g.fa === undefined) g.fa = T.row('fa', 0, 99, g.cells[0].box); T.set(g.i, g.fa); } for (let o = 0; o < F.length; o += 2) W.groups[F[o]].is = F[o + 1];
      const no = (w, a, b) => { if (a !== b) { bad++; ex ||= `frame ${f}, ${w}: ${a}, was ${b}`; } };
      for (const g of W.groups) {
        no('group', T.get(g.row, 0) ? T.get(g.row, 2) : 0, g.n); no('class', g.is, g.from); if (g.fa !== undefined) no('set shown', !!T.get(g.fa, 0), g.one); if (g.one) no('set', String(g.made), String(g.set));
        for (const q of g.cells) { no('cell', !!T.get(q.a, 0), q.near); if (q.b >= 0) no('far cell', !!T.get(q.b, 0), q.far); } for (const x of g.furn) { no('furniture', !!T.get(x.row, 0), x.on); if (x.on) no('its shape', !!T.get(x.row, 3), x.lod); }
      }
      for (const x of W.furn) no('a tile\'s furniture', !!T.get(x.row, 3), x.lod);
    }
    ok('what every group, cell and roof furniture draws: the same all along', !bad && looks > 1500 && idle > 300, `${bad} differ of ${looks} looks${ex && ': ' + ex}`); ok('a far set asked for only when its cells are others', !twice && sets > 50, `${twice} of ${sets}`);
  }
  if (c.id === 'tiles') {
    const L = []; for (let i = 0; i < 144; i++) { const t = { x: (i % 12) * 1000 - 1500, z: (i / 12 | 0) * 1000 - 1500, in: false }; t.k = T.tile(t.x, t.z); L.push(t); }
    let bad = 0, n = 0, outs = 0; const at = { x: 1e9, z: 0 }; let Q = [];
    for (let f = 0; f < 4000; f++) { fly(40); const did = T.step(cam, 1000, true) & 2, due = Math.hypot(cam.x - at.x, cam.z - at.z) > 100; if (!!did !== due) bad++; if (did) { n++; Object.assign(at, cam); const [w, o] = Ref.plan(U, L, cam); if (String([...T.list('wants')]) !== String(w) || String([...T.list('outs')]) !== String(o)) bad++; for (const k of o) { L[k].in = false; T.has(k, false); outs++; } Q = w; } if (Q.length && R() < 0.3) { const k = Q.shift(); L[k].in = true; T.has(k, true); } }
    ok('the low tiles wanted, in order, and those let go: the same', !bad && n > 800 && outs > 50, `${bad} of ${n}, ${outs} let go`);
  }
  if (c.id === 'relief') {
    const { reliefList } = await import('../../src/cityKern.js'), cells = [], dead = new Set(), live = new Set(); let o = 1;
    const make = (x, z) => { const D = [], n = 1 + (R() * 30 | 0); for (let k = 0; k < n; k++) { const m = 3 + (R() * 5 | 0), t = R() * 2 | 0, d = new Array(32 + 3 * m + 7 * t).fill(0); d[0] = o++; d[2] = m; d[3] = t; d[5] = R() < 0.8 ? 1 : 0; d[6] = R() * 20; d[8] = d[6] + 20; d[13] = R() < 0.1 ? 1 : 0; const X = x + R() * 480 - 240, Z = z + R() * 480 - 240; for (let q = 0; q < m; q++) { d[32 + q * 2] = X + R() * 15; d[33 + q * 2] = Z + R() * 15; } D.push(...d); }
      const F = Float64Array.from(D), q = { b: reliefList(F), box: [x - 260, 0, z - 260, x + 260, 60, z + 260], lv: false, x, z }; Ref.squares(q); for (const u of q.subs) u.lv = 0; q.i = T.relief(x, z, q.box, F); live.add(q); cells[q.i] = q; };
    for (let i = 0; i < 100; i++) make((i % 10) * 500, (i / 10 | 0) * 500);
    cam.x = cam.z = 2000; let bad = 0, ex = '', made = 0, stale = 0, late = 0; const fly2 = () => { hd += (R() - 0.5) * 0.5; cam.x += Math.cos(hd) * 25; cam.z += Math.sin(hd) * 25; cam.y = 30 + 200 * (1 + Math.sin(cam.x / 900)); if (R() < 0.01 || Math.abs(cam.x - 2500) > 4000 || Math.abs(cam.z - 2500) > 4000) { cam.x = R() * 5000; cam.z = R() * 5000; } }, no = (w, d) => { bad++; ex ||= `${w} ${d}`; };
    let job = null; const drops = () => { for (const i of T.list('drops')) { const q = cells[i]; if (!q?.lv) no('dropped, not made', i); q.lv = false; for (const u of q.subs) u.lv = 0; } }, frame = (ask = true) => {
      if (T.step(cam, 1000, true) & 1) { drops(); for (const q of live) if (q.lv && !Ref.relief(U, q, cam)) no('kept past its reach', q.i); }
      if (job && !--job.wait) { for (const j of job.L) { const q = cells[j.i], good = T.back(j.i, j.job, true); if (!good) { stale++; continue; } made++; if (!live.has(q) || q !== j.q) { no('put in, though gone', j.i); continue; } q.lv = true; q.b.forEach((b, k) => { if (q.sq[k]) q.sq[k].lv = j.by.get(b.o) ?? q.sq[k].lv; }); for (const u of q.subs) if (!u.lv) u.lv = 1; } job = null; }
      if (!job && ask) { const L = T.take(120, [...dead]); if (L.length) { for (const j of L) { const B = reliefList(j.rd); j.q = cells[j.i]; const w = j.q.b.filter((b) => !dead.has(b.o)); if (B.length !== j.n || B.length !== j.lvs.length || w.length !== B.length || w.some((b, k) => b.flat.some((v, a) => v !== B[k].flat[a]))) no('its buildings', j.i); j.by = new Map(B.map((b, k) => [b.o, j.lvs[k]])); if (j.fe !== j.lvs.some((l) => l > 1)) no('street level', j.i); } job = { L, wait: 1 + (R() * 8 | 0) }; } } };
    for (let f = 0; f < 3000; f++) {
      fly2(); if (f % 97 === 50) { const L = [...live], q = L[R() * L.length | 0]; T.forget(q.i); live.delete(q); cells[q.i] = null; make(q.x, q.z); } if (f % 211 === 7) dead.add(1 + (R() * o | 0)); if (f % 500 === 499 && job) { for (const j of job.L) T.back(j.i, j.job, false); job = null; late++; } frame();
      if (f % 60 === 59) { /* (stopped here: all made that should be, as it should be) */ let q = 0; for (; q < 400 && (job || T.left); q++) frame(); if (q === 400) no('never done', f); cam.y += 21; T.step(cam, 1000, true); drops(); cam.y -= 21; for (; q < 800 && (job || T.left); q++) frame();
        for (const x of live) { if (Ref.boxD(x.box, cam) < U.relD[0] - 25 && !x.lv) no('missing near', x.i); if (!x.lv) continue; x.b.forEach((b, k) => { const u = x.sq[k]; if (!u || dead.has(b.o)) return; const e = Ref.boxD(u.box, cam); for (const l of [2, 3]) { if (e < U.relD[l - 1] - 25 && u.lv < l) no(`level ${l} missing`, x.i); if (e > U.relD[l - 1] * 1.25 + 25 && u.lv >= l) no(`level ${l} kept`, x.i); } }); } }
    }
    ok('relief made where it should be, at its levels, and let go past its reach', !bad && made > 300, `${bad} wrong, ${made} made${ex && ': ' + ex}`); ok('an answer to what is no longer asked isn\'t taken', stale > 3 && late > 1, `${stale} stale`);
  }
  if (c.id === 'sends') {
    /* (a render core of numbers: id -> shown, part, casts, hides) */
    const rows = [], G = new Map(); let id = 1, bad = 0, ex = '', sent = 0, quiet = 0; const add = () => { const kind = KINDS[R() * KINDS.length | 0], cap = 30 * (1 + (R() * 9 | 0)), rel = kind === 'low' && R() < 0.5, base = R() * 100 | 0, d = { kind, base, cap, rel, vis: false, a: 0, n: cap, cast: false, occ: false }; d.i = T.row(kind, base, cap, [0, 0, 0, 1, 1, 1], rel); if (kind === 'furn') T.furn(d.i, -1, 500, 12); rows.push(d); }, on = Object.fromEntries(KINDS.map((k) => [k, true])); let relief = true;
    const put = (d) => { const two = d.kind === 'cell' || d.kind === 'low'; d.id = id++; d.tw = two ? id++ : 0; const np = two ? d.cap / 3 : 0; d.at = d.base + np; d.cnt = d.cap - np; G.set(d.id, { on: false, a: d.at, n: d.cnt }); if (two) G.set(d.tw, { on: false }); T.in(d.i, d.id, d.tw, d.at, d.cnt, np, 1); if (d.occ) T.occ(d.i, true); };
    for (let k = 0; k < 80; k++) add();
    for (let f = 0; f < 3000; f++) {
      if (rows.length < 80 || R() < 0.1) add(); const pick = () => rows[R() * rows.length | 0], still = f % 7 === 6;
      if (!still) for (let k = 0; k < 6; k++) { const d = pick(), q = R() * 7 | 0; if (q === 0 && !d.id) put(d); else if (q === 1) { d.vis = !d.vis; T.vis(d.i, d.vis); } else if (q === 2 && ['group', 'farcity'].includes(d.kind)) { d.a = R() < 0.5 ? 0 : 6; d.n = R() < 0.2 ? 0 : R() * d.cap * 1.3 | 0; T.range(d.i, d.a, d.n); } else if (q === 3 && !d.occ) { d.occ = true; if (d.id) T.occ(d.i, true); } else if (q === 4 && R() < 0.4) { rows.splice(rows.indexOf(d), 1); T.out(d.i); G.delete(d.id); G.delete(d.tw); } else if (q === 5 && R() < 0.1) { const k2 = KINDS[R() * 7 | 0]; on[k2] = !on[k2]; } else if (q === 6 && R() < 0.05) relief = !relief; }
      T.flush(on, relief); const show = T.list('show'), Q = T.list('ranges'), C = T.list('casts'), O = T.list('occs'), n = show.length + Q.length + C.length + O.length; sent += n; if (still && n) { bad++; ex ||= `frame ${f}: ${n} sent, nothing changed`; } if (still) quiet++;
      const of = (w) => G.get(w & 0x7fffffff) || (bad++, ex ||= `frame ${f}: sent to one that's gone`, {}); for (const w of show) { const g = of(w); if (g.on === w < 0) { bad++; ex ||= `frame ${f}: shown again`; } g.on = w < 0; } for (let i = 0; i < Q.length; i += 3) Object.assign(of(Q[i]), { a: Q[i + 1], n: Q[i + 2] }); for (const w of O) of(w).occ = w < 0;
      for (const d of rows) { if (!d.id) continue; const g = G.get(d.id), a = d.kind === 'furn' ? d.base : d.at + Math.min(d.a, d.cnt), m = d.kind === 'furn' ? d.cap : Math.min(d.n, d.cnt - Math.min(d.a, d.cnt)), v = on[d.kind] && d.vis && m > 0 && (relief || !d.rel); if (g.on !== v || (d.tw && G.get(d.tw).on !== v) || (v && (g.a !== a || g.n !== m)) || (d.occ && !!g.occ !== d.vis)) { bad++; ex ||= `frame ${f}: ${d.kind} ${JSON.stringify(g)}, should be ${v} ${a} ${m} ${d.vis}`; } }
      if (f % 50 === 0) { const t = T.tally(); for (const k of KINDS) if (t.pre[k] !== rows.filter((d) => d.kind === k && G.get(d.id)?.on).length) { bad++; ex ||= `frame ${f}: ${k} counted ${t.pre[k]}`; } }
    }
    { /* (the module's memory growing, as any call may make it, ends every view of it: a list must be its own copy) */
      for (let k = 0; k < 6; k++) put(rows[k]); T.flush(on, relief); const L = ['show', 'ranges', 'casts', 'occs'].map((k) => T.list(k)).filter((l) => l.length), was = L.map(String); T.E.memory.grow(1);
      ok('a list outlasts the memory growing', L.length > 0 && L.every((l, k) => String(l) === was[k]), `${L.length} lists`); }
    ok('what is sent, only what changed, leaves the render core as it should be; a still frame sends nothing', !bad && quiet > 300 && sent > 3000, `${bad} wrong, ${(sent / 3000).toFixed(1)} a frame${ex && ': ' + ex}`);
  }
  T.free(); return out;
}
