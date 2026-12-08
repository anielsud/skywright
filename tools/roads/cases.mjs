// The road case list (#603 working model, 1): every road problem found (a viewer pin, a bug report, a finding) becomes
// a permanent case: a spot and a property that must hold there, kept in tools/roads/cases/<place>.json and checked
// against a bake. Cases are never deleted, so a fixed problem stays checked. Gates only when the place's switch is on
// (assets/real/<place>/roads.json "measured"); off, the checker reports and exits 0.
//
//   node --import ./tools/test/node/setup.mjs tools/roads/cases.mjs nyc [--bake REV|DIR] [--json FILE] [--only ID,...]
//   node tools/roads/cases.mjs pins nyc [--pins FILE] [--append]     viewer pins -> draft cases (printed; --append adds
//                                                                    those not in the file yet, by id)
//
// A case: { id, x, z, property, threshold, r (m, default 15), roads (classes, default street/main/highway), note, source }
// Properties (value measured over the stations every 2 m on those roads within r of x, z; tools/roads/metrics.mjs):
//   cross_slope_max     the drawn carriageway's biggest cross-slope (rise/run)        <= threshold
//   height_vs_dem_max   the biggest |drawn surface - 1 m DEM| at the centre, at grade  <= threshold (m)
//   no_step             the biggest jump between 1 m samples along the centre          <= threshold (m)
//   traffic_on_deck     the biggest |traffic car - its deck| (tube floor in a tunnel)  <= threshold (m)
//   portal_near         distance from x, z (a MAPPED portal) to the nearest end of a game tube <= threshold (m)
//   structure           the nearest station's structure is threshold: tunnel | bridge | grade
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { measure, CLASSES, chunkOf } from './metrics.mjs';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
export const PROPS = ['cross_slope_max', 'height_vs_dem_max', 'no_step', 'traffic_on_deck', 'portal_near', 'structure'];
export const casesFile = (id) => `${REPO}tools/roads/cases/${id}.json`;
export const loadCases = (id) => (existsSync(casesFile(id)) ? JSON.parse(readFileSync(casesFile(id), 'utf8')) : { place: id, areas: {}, cases: [] });
export const viewerLink = (id, x, z, label = '') => `http://localhost:8358/?viewer&loc=${id}&p=${Math.round(x)},${Math.round(z)},0,180,40,${encodeURIComponent(label)}`;

// the stations within r of x, z: every `step` m along each wanted road's segments that pass within r
export function near(ctx, x, z, r, classes = CLASSES, step = 2) {
  const rows = [];
  ctx.R.forEach((rd, ri) => { if (rd.kind === 'rail' || rd.minor || !classes.includes(rd.kind) || rd.pts.length < 2) return; const P = rd.pts;
    for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1]; if (Math.min(a.x, b.x) > x + r || Math.max(a.x, b.x) < x - r || Math.min(a.z, b.z) > z + r || Math.max(a.z, b.z) < z - r) continue;
      const l = Math.hypot(b.x - a.x, b.z - a.z); if (l < 0.5) continue;
      for (let s = 0; s <= l; s += step) { const t = Math.min(1, s / l) * 0.9999, px = a.x + (b.x - a.x) * t, pz = a.z + (b.z - a.z) * t, d = Math.hypot(px - x, pz - z); if (d > r) continue; const m = measure(ctx, ri, i, t); m.d = d; rows.push(m); } } });
  return rows;
}
// the ends of the game's tubes (non-rail roads), for portal_near
const tubeEnds = (ctx) => (ctx._ends ||= ctx.R.flatMap((rd) => { if (!rd.tube || rd.kind === 'rail') return []; const e = []; for (let i = 1; i < rd.pts.length; i++) if (!!rd.tube[i] !== !!rd.tube[i - 1]) e.push(rd.pts[i]); return e; }));

// one case -> { id, property, threshold, value, pass, n, at, chunk, why }
export function evalCase(ctx, c) {
  const r = c.r ?? 15, out = { id: c.id, property: c.property, threshold: c.threshold, chunk: chunkOf(c.x, c.z).join() };
  if (c.property === 'portal_near') { let best = Infinity, at = null; for (const p of tubeEnds(ctx)) { const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < best) { best = d; at = [Math.round(p.x), Math.round(p.z)]; } }
    return { ...out, value: Number.isFinite(best) ? +best.toFixed(1) : null, pass: best <= c.threshold, at, n: 1 }; }
  const rows = near(ctx, c.x, c.z, r, c.roads || CLASSES);
  if (c.property === 'structure') { const s = rows.sort((p, q) => p.d - q.d)[0], v = !s ? null : s.st === 'tunnel' ? 'tunnel' : s.st === 'elevated' ? 'bridge' : 'grade';
    return { ...out, value: v, pass: v === c.threshold, n: rows.length, at: s ? [Math.round(s.x), Math.round(s.z)] : null, why: s ? null : 'no road within r' }; }
  const key = { cross_slope_max: 'cs', height_vs_dem_max: 'dz', no_step: 'step', traffic_on_deck: 'traffic' }[c.property];
  if (!key) return { ...out, value: null, pass: false, why: `unknown property (${PROPS.join(', ')})` };
  let worst = null; for (const m of rows) if (m[key] != null && (!worst || Math.abs(m[key]) > Math.abs(worst[key]))) worst = m;
  if (!worst) return { ...out, value: null, pass: false, n: rows.length, why: rows.length ? `nothing measured (${key === 'dz' ? 'no DEM truth here, or not at grade' : 'not at grade'})` : 'no road within r' };
  const v = Math.abs(worst[key]); return { ...out, value: +v.toFixed(3), pass: v <= c.threshold, n: rows.length, at: [Math.round(worst.x), Math.round(worst.z)] };
}
export const evalCases = (ctx, cases) => cases.map((c) => evalCase(ctx, c));

export function casesTable(id, res, cases) {
  const by = new Map(cases.map((c) => [c.id, c])), L = [];
  L.push(`cases (${id}): ${res.filter((r) => r.pass).length} pass, ${res.filter((r) => !r.pass).length} fail of ${res.length}`);
  for (const r of res) { const c = by.get(r.id); L.push(`  ${r.pass ? 'pass' : 'FAIL'}  ${r.id.padEnd(30)} ${r.property.padEnd(18)} ${String(r.value ?? '-').padStart(7)} vs ${String(r.threshold).padEnd(6)} ${r.why || ''}${r.pass ? '' : '  ' + viewerLink(id, c.x, c.z, r.id)}`); }
  return L.join('\n');
}

// viewer pins (.viewer/pins.jsonl, tools/viewer/README.md) -> draft cases: the property guessed from the note's words,
// for a person to check (threshold, property) before committing
export function pinsToCases(id, lines) {
  const guess = (n) => (/bank|tilt|cross|camber|slope/i.test(n) ? ['cross_slope_max', 0.03] : /portal|mouth|tunnel/i.test(n) ? ['portal_near', 15] : /step|ledge|cliff|jump/i.test(n) ? ['no_step', 0.05] : /car|traffic|lane/i.test(n) ? ['traffic_on_deck', 0.3] : /bridge|viaduct|deck/i.test(n) ? ['structure', 'bridge'] : ['height_vs_dem_max', 0.3]);
  return lines.filter((p) => p.loc === id).map((p) => { const [property, threshold] = guess(p.note || ''); return { id: 'pin-' + String(p.time).replace(/\D/g, '').slice(0, 14), x: Math.round(p.x), z: Math.round(p.z), property, threshold, note: p.note || '', source: `viewer pin ${p.time}${p.view?.link ? ' ' + p.view.link : ''}`, draft: true }; });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = process.argv.slice(2), opt = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
  if (a[0] === 'pins') {
    const id = a[1] || 'nyc', f = opt('--pins') || `${REPO}.viewer/pins.jsonl`, lines = existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
    const drafts = pinsToCases(id, lines);
    if (a.includes('--append')) { const C = loadCases(id), have = new Set(C.cases.map((c) => c.id)), add = drafts.filter((d) => !have.has(d.id)); C.cases.push(...add); writeFileSync(casesFile(id), JSON.stringify(C, null, 1) + '\n'); console.log(`${add.length} draft cases added to ${casesFile(id)} (check each property and threshold; drop "draft")`); }
    else console.log(JSON.stringify(drafts, null, 1));
    process.exit(0);
  }
  const id = a[0]; if (!id) { console.error(readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n')); process.exit(1); }
  const { roadWorld } = await import('./world.mjs'), { placeRoadsSync } = await import('./place.mjs');
  const C = loadCases(id), only = opt('--only')?.split(','), cases = only ? C.cases.filter((c) => only.includes(c.id)) : C.cases;
  const { ctx } = await roadWorld(id, opt('--bake')), res = evalCases(ctx, cases), on = placeRoadsSync(id).measured;
  console.log(casesTable(id, res, cases));
  if (opt('--json')) writeFileSync(opt('--json'), JSON.stringify(res, null, 1) + '\n');
  const fails = res.filter((r) => !r.pass).length;
  console.log(on ? (fails ? `GATE: ${fails} cases fail with ${id}'s measured roads on` : 'GATE: all cases pass') : `(${id}'s measured-roads switch is off: reported only, not a gate)`);
  process.exit(on && fails ? 1 : 0);
}
