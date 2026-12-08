// The change report (#603 working model, 3): two bakes of a place compared chunk by chunk. The bake is deterministic, so
// the chunks whose files differ are exactly the chunks a change touched. For each, its metrics before and after (every
// 10 m of its streets, main roads and highways: tools/roads/metrics.mjs), and the case list on both; then every chunk
// that got WORSE on any metric, with a viewer link. Rule: the target improves, everything else is unchanged or better.
//
//   node --import ./tools/test/node/setup.mjs tools/roads/report.mjs nyc [--base REV|DIR] [--new DIR]
//        [--target ix0..ix1,iz0..iz1 ...] [--allow ix,iz;ix,iz|all] [--json FILE]
//     --base: the bake before (default HEAD: what's committed); --new: the bake after (default the working tree). A REV
//             is any git revision; a DIR holds assets/real/<place>/ (tools/roads/world.mjs)
//     --target: the area the change is meant for (chunk ranges, repeatable): worse there is reported, not a failure
//     --allow: chunks whose getting worse is accepted explicitly ('all': everything)
//   Exit 1 if a chunk outside the targets got worse (or fell back to today's roads) and isn't allowed.
// Runs after a scoped bake (layout.mjs nyc:...) or a full one (all.mjs): the per-chunk metrics are worked out only for
// the changed chunks, on two Worlds (one per bake, in parallel).
//
// Worse (per chunk, counts of its stations, so any change is real): height vs DEM p90 up > 5 cm or more stations > 1 m
// off; more cross-slopes > 4%; more steps > 0.5 m; more traffic > 0.5 m off its deck; a chunk now falling back
// (a check failed: today's roads); a case in it that passed now failing.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { bakeDir, indexOf, REPO } from './world.mjs';
import { viewerLink, loadCases } from './cases.mjs';
import { indexChunks } from '../../src/layout/format.js';

const a = process.argv.slice(2), opt = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; }, opts = (k) => a.flatMap((v, i) => (a[i - 1] === k ? [v] : [])), id = a[0];
if (!id || id.startsWith('--')) { console.error(readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n')); process.exit(1); }
const baseSpec = opt('--base') || 'HEAD', newSpec = opt('--new') || '', B = bakeDir(id, baseSpec), N = bakeDir(id, newSpec);
const targets = opts('--target').map((t) => { const m = /^(-?\d+)\.\.(-?\d+),(-?\d+)\.\.(-?\d+)$/.exec(t); if (!m) throw new Error(`--target ${t}: want ix0..ix1,iz0..iz1`); return m.slice(1).map(Number); });
const allowArg = opt('--allow') || '', allowAll = allowArg === 'all', allow = new Set(allowAll ? [] : allowArg.split(';').filter(Boolean).map((s) => s.split(',').map(Number).join()));
const inTarget = (k) => { const [ix, iz] = k.split(',').map(Number); return targets.some(([a0, a1, b0, b1]) => ix >= a0 && ix <= a1 && iz >= b0 && iz <= b1); };

// ---- which chunks changed: their files (named by their bytes' hash) or their fallback
// (a chunk: its file, 'ground' (no roads: no file), or absent: a fallback keeps today's roads. Absent either way is no
// change: a scoped bake's index lists only its own chunks' fallbacks)
const files = (dir) => { const I = indexOf(id, dir), m = new Map(indexChunks(I).map((c) => [c.ix + ',' + c.iz, c.file || 'ground'])); for (const f of I.fallback || []) m.set(f.ix + ',' + f.iz, null); return m; };
const fb = files(B), fn = files(N), changed = [...new Set([...fb.keys(), ...fn.keys()])].filter((k) => (fb.get(k) ?? null) !== (fn.get(k) ?? null)).sort();
const same = (f) => { const h = (d) => { try { return createHash('sha256').update(readFileSync(`${d}assets/real/${id}/${f}`)).digest('hex'); } catch { return 'missing'; } }; return h(B) === h(N); };
const other = ['net.bin.gz', 'setbacks.bin.gz'].filter((f) => !same(f));
console.log(`change report ${id}: base ${baseSpec} -> new ${newSpec || 'working tree'}: ${changed.length} of ${fn.size} chunks changed${other.length ? `; also changed: ${other.join(', ')}${other.includes('net.bin.gz') ? ' (the network: traffic and decks may differ in chunks whose layout did not)' : ''}` : ''}`);
if (!changed.length) { console.log('no chunk changed'); process.exit(0); }

// ---- per-chunk metrics on both bakes (score.mjs --chunks: a World each, in parallel)
const T = `${tmpdir()}/skywright-roads-report-${process.pid}/`; mkdirSync(T, { recursive: true }); writeFileSync(T + 'chunks.json', JSON.stringify(changed));
const side = (spec, out) => new Promise((res, rej) => { const p = spawn(process.execPath, ['--import', pathToFileURL(REPO + 'tools/test/node/setup.mjs').href, REPO + 'tools/roads/score.mjs', id, '--chunks', T + 'chunks.json', '--out', out, ...(spec ? ['--bake', spec] : [])], { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] }); let log = ''; p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d)); p.on('close', (c) => (c ? rej(new Error(`score.mjs ${spec || 'working tree'} failed:\n${log}`)) : res(JSON.parse(readFileSync(out, 'utf8'))))); });
const t0 = performance.now(), [MB, MN] = await Promise.all([side(B === REPO ? '' : B, T + 'base.json'), side(N === REPO ? '' : N, T + 'new.json')]);
console.log(`(metrics on both bakes in ${((performance.now() - t0) / 1000).toFixed(0)} s)`);

// ---- compare
const C = loadCases(id), caseAt = new Map(C.cases.map((c) => [c.id, c])), caseB = new Map(MB.cases.map((r) => [r.id, r])), rows = [], worse = [];
const fellBack = (k, f) => !f.get(k), whyFb = new Map((indexOf(id, N).fallback || []).map((q) => [q.ix + ',' + q.iz, q.why]));
for (const k of changed) {
  const b = MB.chunks[k] || {}, n = MN.chunks[k] || {}, why = [], better = [];
  const cmp = (name, vb, vn, tol = 0) => { if (vb == null || vn == null) return; if (vn > vb + tol) why.push(`${name} ${vb} -> ${vn}`); else if (vn < vb - tol) better.push(`${name} ${vb} -> ${vn}`); };
  cmp('height p90', b.dzP90, n.dzP90, 0.05); cmp('>1 m off', b.dzGt1, n.dzGt1); cmp('cross-slope >4%', b.csGt4, n.csGt4); cmp('steps', b.steps, n.steps); cmp('traffic off deck', b.trOff, n.trOff);
  if (fellBack(k, fn) && !fellBack(k, fb)) why.push(`now falls back (${whyFb.get(k) || 'not baked'})`); if (fellBack(k, fb) && !fellBack(k, fn)) better.push('baked now (was a fallback)');
  for (const r of MN.cases) if (r.chunk === k) { const o = caseB.get(r.id); if (o?.pass && !r.pass) why.push(`case ${r.id} now fails (${o.value} -> ${r.value})`); if (o && !o.pass && r.pass) better.push(`case ${r.id} passes`); }
  const [ix, iz] = k.split(',').map(Number), row = { chunk: k, target: inTarget(k), allowed: allowAll || allow.has(k), before: b, after: n, worse: why, better, link: (() => { const w = why.join(), p = (/cross/.test(w) && n.at?.cs) || (/steps/.test(w) && n.at?.step) || (/height|>1 m/.test(w) && n.at?.dz) || [(ix + 0.5) * 500, (iz + 0.5) * 500]; return viewerLink(id, p[0], p[1], `chunk ${k}${why.length ? ': ' + why[0] : ''}`); })() }; /* (at the worst station of the measure that got worse) */
  rows.push(row); if (why.length) worse.push(row);
}
// (cases outside the changed chunks can't change with the layout alone; with the network changed they can: listed too)
const caseChanges = MN.cases.filter((r) => { const o = caseB.get(r.id); return o && o.pass !== r.pass; }).map((r) => ({ id: r.id, chunk: r.chunk, before: caseB.get(r.id).value, after: r.value, pass: r.pass }));
const f = (v) => (v == null ? '-' : String(v));
console.log('\nchunk       stations  height p90 (m)  >1 m off   cs>4%    steps   traffic-off   verdict');
for (const r of rows.slice(0, 60)) { const b = r.before, n = r.after; console.log(`${r.chunk.padEnd(12)}${f(n.n).padStart(8)}  ${`${f(b.dzP90)} -> ${f(n.dzP90)}`.padEnd(15)} ${`${f(b.dzGt1)}->${f(n.dzGt1)}`.padEnd(10)}${`${f(b.csGt4)}->${f(n.csGt4)}`.padEnd(9)}${`${f(b.steps)}->${f(n.steps)}`.padEnd(8)}${`${f(b.trOff)}->${f(n.trOff)}`.padEnd(14)}${r.worse.length ? 'WORSE' : r.better.length ? 'better' : 'same'}${r.target ? ' (target)' : ''}`); }
if (rows.length > 60) console.log(`... ${rows.length - 60} more (--json for all)`);
if (caseChanges.length) { console.log('\ncases that changed:'); for (const c of caseChanges) console.log(`  ${c.pass ? 'now passes' : 'NOW FAILS '} ${c.id} (${c.before} -> ${c.after})  ${viewerLink(id, caseAt.get(c.id).x, caseAt.get(c.id).z, c.id)}`); }
const bad = worse.filter((r) => !r.target && !r.allowed);
console.log(`\n${rows.filter((r) => r.better.length && !r.worse.length).length} better, ${worse.length} worse (${worse.filter((r) => r.target).length} in the target, ${worse.filter((r) => r.allowed && !r.target).length} allowed), ${rows.filter((r) => !r.worse.length && !r.better.length).length} the same on every metric`);
if (worse.length) { console.log('\nWORSE:'); for (const r of worse) console.log(`  ${r.chunk}${r.target ? ' (target)' : r.allowed ? ' (allowed)' : ''}: ${r.worse.join('; ')}\n    ${r.link}`); }
if (opt('--json')) writeFileSync(opt('--json'), JSON.stringify({ place: id, base: baseSpec, new: newSpec || 'working tree', changed, other, rows, caseChanges }, null, 1) + '\n');
if (bad.length) console.log(`\nFAIL: ${bad.length} chunks outside the target got worse. Narrow the change, or accept them explicitly: --allow '${bad.map((r) => r.chunk).join(';')}'`);
process.exit(bad.length ? 1 : 0);
