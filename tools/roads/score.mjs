// The road scorecard (#603 gate 2, from #599): a place's roads as the game draws and drives them, measured against the
// 1 m DEM (tools/bake/dem.mjs), as JSON and a short table.
//   - the stratified sample: #599's 646 stations (seed fixed: the same network gives the same stations), road class x
//     stratum (tools/roads/metrics.mjs), up to 30 a stratum, with each stratum's population;
//   - the dense metrics over the place's test areas (tools/roads/cases/<place>.json "areas"): every 10 m of every
//     street, main road and highway;
//   - the case list (cases.mjs).
// Deterministic: the same bake and truth give the same JSON, so any difference between two runs is real.
//
//   node --import ./tools/test/node/setup.mjs tools/roads/score.mjs nyc [--bake REV|DIR] [--out FILE] [--compare FILE] [--no-fetch]
//     --bake: score another bake than the working tree's (a git revision or a dir with assets/real/<place>/: world.mjs)
//     --out: the JSON (default reports/roads/score-<place>.json; reports/ is gitignored)
//     truth: stations the DEM cache doesn't cover are fetched once (tools/roads/dem_fetch.py windows), unless --no-fetch
//     --compare FILE: another scorecard (e.g. tools/roads/baseline/nyc.json): what got worse or better; with the place's
//       switch on, anything worse exits 1 (the gate: no stratum worse)
//   node --import ./tools/test/node/setup.mjs tools/roads/score.mjs nyc --chunks FILE --out FILE [--bake ...]
//     per-chunk metrics (every 10 m in those chunks, FILE: a JSON list of 'ix,iz') and the cases: what report.mjs compares
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { spawnSync, execFileSync } from 'node:child_process';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { stratified, dense, summarize, perChunk, measure, CLASSES, STRATA } from './metrics.mjs';
import { loadCases, evalCases, casesTable } from './cases.mjs';
import { demGround, demPieces, demDir } from '../bake/dem.mjs';
import { placeRoadsSync } from './place.mjs';
import { roadWorld, REPO } from './world.mjs';

const atGrade = (r) => r.st !== 'tunnel' && r.st !== 'elevated';
const f = (v, d = 2) => (v == null ? '-' : typeof v === 'number' ? v.toFixed(d) : String(v));

export async function score(id, { bake, fetchTruth = true, log = console.log } = {}) {
  const t0 = performance.now(), W = await roadWorld(id, bake), { ctx, meta } = W, tW = performance.now() - t0;
  const C = loadCases(id);
  // ---- the sample, and its truth (fetched once where the cache lacks it)
  let S = stratified(ctx);
  const lacking = () => S.rows.filter((r) => atGrade(r) && (!ctx.dem || ctx.dem(r.x, r.z) == null)).map((r) => [r.x, r.z]);
  let miss = lacking();
  if (miss.length && fetchTruth) {
    const mf = demDir(id) + 'missing.todo'; mkdirSync(dirname(mf), { recursive: true }); writeFileSync(mf, JSON.stringify(miss));
    log(`truth: ${miss.length} sample stations have no DEM yet: fetching (tools/roads/dem_fetch.py ${id} windows ${mf})`);
    const p = spawnSync('python3', [REPO + 'tools/roads/dem_fetch.py', id, 'windows', mf], { stdio: 'inherit' });
    if (p.status === 0) { ctx.dem = demGround(demPieces(id), meta); S = { counts: S.counts, rows: S.rows.map((r) => measure(ctx, r.ri, r.i, r.t)) }; miss = lacking(); }
  }
  const strata = {}; for (const cls of CLASSES) for (const st of STRATA) { const rows = S.rows.filter((r) => r.cls === cls && r.st === st); if (rows.length) strata[cls + '|' + st] = { pop: S.counts[cls + '|' + st] || 0, ...summarize(rows) }; }
  // ---- the test areas, dense
  const areas = {};
  for (const [name, a] of Object.entries(C.areas || {})) { const box = [a.ix[0] * 500, a.iz[0] * 500, (a.ix[1] + 1) * 500, (a.iz[1] + 1) * 500], rows = dense(ctx, { box });
    const g = rows.filter(atGrade);
    areas[name] = { label: a.label, chunks: `${a.ix.join('..')}, ${a.iz.join('..')}`, truthCover: g.length ? +(100 * g.filter((r) => r.dz != null).length / g.length).toFixed(1) : null,
      all: summarize(rows), streetMain: summarize(rows.filter((r) => r.cls !== 'highway')), street: summarize(rows.filter((r) => r.cls === 'street')), main: summarize(rows.filter((r) => r.cls === 'main')), highway: summarize(rows.filter((r) => r.cls === 'highway')), tunnel: summarize(rows.filter((r) => r.st === 'tunnel')), elevated: summarize(rows.filter((r) => r.st === 'elevated')) }; }
  // ---- the cases
  const cases = await evalCases(ctx, C.cases);
  let rev = null; try { rev = execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], { cwd: REPO, encoding: 'utf8' }).trim(); } catch {}
  const out = { place: id, bake: bake || 'working tree', head: rev, measured: placeRoadsSync(id).measured, truth: { pieces: demPieces(id).map((p) => p.split('/').pop()), sampleMissing: miss.length },
    sample: { n: S.rows.length, all: summarize(S.rows), strata, counts: S.counts }, areas, cases };
  return { out, rows: S.rows, C, s: { world: +(tW / 1000).toFixed(1), all: +((performance.now() - t0) / 1000).toFixed(1) } };
}

export function table(o, C) {
  const L = [`scorecard ${o.place} (${o.bake}, HEAD ${o.head}; measured roads ${o.measured ? 'ON' : 'off'}); truth: ${o.truth.pieces.join(', ')}${o.truth.sampleMissing ? `; ${o.truth.sampleMissing} sample stations WITHOUT truth` : ''}`];
  L.push('', `stratified sample (#599): ${o.sample.n} stations`, 'stratum               pop     n  game cs>4%  real cs>4%  bank-on-level  height vs DEM med/p90/>1m   steps>0.5  traffic-deck med/p90/>0.5');
  for (const [k, s] of Object.entries(o.sample.strata)) L.push(`${k.padEnd(20)}${String(s.pop).padStart(7)}${String(s.n).padStart(6)}${(f(s.cs.gt4, 0) + '%').padStart(12)}${(f(s.cst.gt4, 0) + '%').padStart(12)}${(f(s.bankOnLevel.pct, 0) + '%').padStart(15)}   ${`${f(s.dz.med)} / ${f(s.dz.p90)} / ${f(s.dz.gt1, 0)}%`.padEnd(24)}${String(s.step.gt05).padStart(9)}   ${f(s.traffic.med)} / ${f(s.traffic.p90)} / ${f(s.traffic.gt05, 0)}%`);
  const a = o.sample.all; L.push(`${'all'.padEnd(20)}${''.padStart(7)}${String(a.n).padStart(6)}${(f(a.cs.gt4, 1) + '%').padStart(12)}${(f(a.cst.gt4, 1) + '%').padStart(12)}${(f(a.bankOnLevel.pct, 1) + '%').padStart(15)}   ${`${f(a.dz.med)} / ${f(a.dz.p90)} / ${f(a.dz.gt1, 0)}%`.padEnd(24)}${String(a.step.gt05).padStart(9)}   ${f(a.traffic.med)} / ${f(a.traffic.p90)} / ${f(a.traffic.gt05, 1)}%`);
  for (const [n, A] of Object.entries(o.areas)) {
    L.push('', `area ${n} (chunks ${A.chunks}: ${A.label}); ${A.all.n} stations, DEM truth at ${f(A.truthCover, 0)}% of those at grade`);
    L.push(`  street+main height vs DEM med/p90/>1m  ${f(A.streetMain.dz.med)} / ${f(A.streetMain.dz.p90)} / ${f(A.streetMain.dz.gt1, 0)}%   highway ${f(A.highway.dz.med)} / ${f(A.highway.dz.p90)} / ${f(A.highway.dz.gt1, 0)}%`);
    L.push(`  cross-slope >4%: street ${f(A.street.cs.gt4, 1)}%, main ${f(A.main.cs.gt4, 1)}%, highway ${f(A.highway.cs.gt4, 1)}%  (real roadbed: street ${f(A.street.cst.gt4, 1)}%, main ${f(A.main.cst.gt4, 1)}%)   bank on level ground ${f(A.all.bankOnLevel.pct, 1)}%`);
    L.push(`  steps >0.5 m: ${A.all.step.gt05} (max ${f(A.all.step.max)} m)   traffic off its deck >0.5 m: at grade+bridges ${f(A.all.traffic.gt05, 1)}%, tunnels ${f(A.tunnel.traffic.gt05, 1)}% (n ${A.tunnel.traffic.n})   kerb off >0.3 m ${f(A.all.kerb.off03, 1)}%`);
  }
  L.push('', casesTable(o.place, o.cases, C.cases));
  return L.join('\n');
}

// two scorecards (base, now): every stratum and area measure that got worse or better, and cases that flipped
export function compareScores(base, now) {
  const worse = [], better = [], pick = (s) => ({ 'cross-slope >4%': s.cs.gt4, 'bank on level': s.bankOnLevel.pct, 'height median': s.dz.med, 'height p90': s.dz.p90, 'height >1 m': s.dz.gt1, 'steps >0.5 m': s.step.gt05, 'traffic off deck': s.traffic.gt05, 'kerb off': s.kerb.off03 });
  const each = (name, b, n) => { if (!b || !n) return; const pb = pick(b), pn = pick(n); for (const k in pn) { if (pb[k] == null || pn[k] == null) continue; if (pn[k] > pb[k]) worse.push(`${name}: ${k} ${pb[k]} -> ${pn[k]}`); else if (pn[k] < pb[k]) better.push(`${name}: ${k} ${pb[k]} -> ${pn[k]}`); } };
  for (const k of Object.keys(now.sample.strata)) each('sample ' + k, base.sample.strata[k], now.sample.strata[k]);
  for (const a of Object.keys(now.areas)) for (const g of ['street', 'main', 'highway', 'tunnel', 'elevated']) each(`area ${a} ${g}`, base.areas[a]?.[g], now.areas[a][g]);
  const cb = new Map(base.cases.map((r) => [r.id, r])); for (const r of now.cases) { const o = cb.get(r.id); if (o?.pass && !r.pass) worse.push(`case ${r.id}: now fails (${o.value} -> ${r.value})`); if (o && !o.pass && r.pass) better.push(`case ${r.id}: passes (${o.value} -> ${r.value})`); }
  return { worse, better };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = process.argv.slice(2), opt = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; }, id = a[0];
  if (!id || id.startsWith('--')) { console.error(readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n')); process.exit(1); }
  const outF = opt('--out') || `${REPO}reports/roads/score-${id}.json`; mkdirSync(dirname(outF), { recursive: true });
  if (opt('--chunks')) { // (report.mjs's per-chunk side)
    const t0 = performance.now(), { ctx } = await roadWorld(id, opt('--bake')), chunks = new Set(JSON.parse(readFileSync(opt('--chunks'), 'utf8'))), rows = dense(ctx, { chunks });
    writeFileSync(outF, JSON.stringify({ place: id, bake: opt('--bake') || 'working tree', chunks: perChunk(rows), cases: await evalCases(ctx, loadCases(id).cases) }));
    console.log(`${id} (${opt('--bake') || 'working tree'}): ${rows.length} stations in ${chunks.size} chunks, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    process.exit(0);
  }
  const { out, C, s } = await score(id, { bake: opt('--bake'), fetchTruth: !a.includes('--no-fetch') });
  writeFileSync(outF, JSON.stringify(out, null, 1) + '\n');
  console.log(table(out, C)); console.log(`\n(${outF}; World ${s.world} s, all ${s.all} s)`);
  if (opt('--compare')) { const { worse, better } = compareScores(JSON.parse(readFileSync(opt('--compare'), 'utf8')), out);
    console.log(`\nagainst ${opt('--compare')}: ${worse.length} worse, ${better.length} better${worse.length ? '\n  WORSE ' + worse.join('\n  WORSE ') : ''}${better.length ? '\n  better ' + better.join('\n  better ') : ''}`);
    if (worse.length && out.measured) { console.log(`GATE: the scorecard got worse with ${id}'s measured roads on`); process.exit(1); } }
  process.exit(0);
}
