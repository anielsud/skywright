#!/usr/bin/env node
// Node test runner: runs the Node-tier suites (tools/test/<name>.js modules that export a nodeSuite) on a pool of
// worker threads, one case at a time, and reports them together. Usage (from anywhere):
//   node tools/test/node/run.mjs [suite ...] [--jobs N] [--shard K/N] [--only TEXT] [--json out.json] [--list]
//   (--shard K/N: part K of N, cases sharing a World or key kept together (shardPlan); --list --shard 1/N: the plan only;
//   --write-times: write this run's case times into the committed tools/test/node/times.json)
// With no suite named it runs every registered suite (SUITES below). Exits non-zero on any failed check. A case that
// fails is re-run once, alone, in a fresh worker: passing then, it is listed as FLAKY at the end and does not fail the run.
//
// A suite module exports:
//   export const nodeSuite = { files: ['src/net.js', ...], headless: true }   // the sources it covers (run.py --changed
//     uses this); headless: physics only, Aircraft skips its visual detail (aircraft.js HEADLESS; SKY_VISUALS=1 to compare)
//   export function cases(ctx) { return [{ id: 'Dirt Bike', ... }, ...] }   // plain, serialisable case descriptors (world: the
//     node/world.mjs World it builds, if any: cases needing the same World go to the same worker where they can)
//   export async function runCase(c, ctx) { return [{ name, ok, why, ...extra }, ...] }   // one case's checks
// ctx = { presets: makePresets() } (each worker makes its own). Cases run in any order, on any worker: a case must not
// depend on another having run first. Keep cases a few seconds each so the pool balances. A case may carry a key
// (c.key, e.g. a vehicle's name): cases with the same key, from any suite, go to the same worker where possible, so
// what that worker built and cached for the first is warm for the rest. A case may say what it costs (c.cost, seconds
// of work, roughly): the costly ones go out first, so they are not left running at the end.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { totalmem, availableParallelism } from 'node:os';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Session } from 'node:inspector';

const here = fileURLToPath(new URL('.', import.meta.url)), REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const SUITES = ['stuck', 'water', 'autoquality', 'scenes', 'mended', 'sights', 'cityshown', 'kern', 'pagefiles', 'bench', 'squares', 'trains', 'subway', 'groundshade', 'squarejoin', 'tubewalls', 'riverbeds', 'shoreline', 'nearphoto', 'bare', 'round', 'packs', 'fits', 'ways', 'parts', 'newroads', 'laneways', 'roadside', 'yardk', 'builtk', 'runk', 'made', 'gunzipkern', 'placek', 'loadk', 'standk', 'paintkern', 'airpaint', 'groundrunk', 'citykern', 'field', 'worldk', 'places', 'closeupk', 'outland', 'mapsk', 'farportk', 'worksend', 'screenk', 'flightk', 'traffick', 'settingk', 'moversk', 'rigfile', 'thingsk', 'shedk', 'fxdraw', 'onecall', 'stagek', 'livingk', 'displaysk', 'structk', 'weatherk', 'camerask', 'sitesk', 'playk', 'soundk', 'airdraw', 'landk', 'horizonk', 'citydraw', 'citystream', 'peoplek', 'solidsk', 'hitsk', 'signsk', 'bridges', 'wreckk', 'woodsk', 'grovek', 'vehiclek', 'simplifyk', 'threefast', 'atlask', 'wallpics', 'storedpics', 'photos', 'folkk', 'packetk', 'buildk', 'wholek', 'roundk', 'smallk', 'border', 'readoutsk', 'peersk', 'controlsk', 'padmenu', 'logk', 'showk', 'vesselk', 'alikek', 'mergeverts', 'drawn', 'partmodels', 'shapes', 'bikeride', 'drivecheck', 'rocketcheck', 'riders', 'gvision', 'boatride', 'stunts', 'waterpark', 'walls', 'meshcheck', 'cockpitcheck', 'gearcheck', 'tunnelcheck', 'designk', 'actsk', 'startchoice', 'presets', 'roadcheck', 'airportcheck', 'padground', 'bldcheck', 'setbacks', 'bakekeys', 'ground', 'farcity', 'canopy', 'streettrees', 'telemetry', 'walker', 'crowd', 'traffichits', 'warmmanifest', 'airfields', 'appupdate', 'feats', 'ladderk', 'landmarks', 'laps', 'loadbar', 'paintk', 'queue', 'raceway']; // (tools/test/<name>.js; every one that exports nodeSuite: a run stops when one is missing, unlisted below)
/* the suites there are that SUITES leaves out: CI would never run them (#1056: ten, for weeks, one of them failing) */
export const unlisted = (dir = REPO + 'tools/test/', known = SUITES) => readdirSync(dir).filter((f) => f.endsWith('.js') && !known.includes(f.slice(0, -3)) && /^export const nodeSuite\b/m.test(readFileSync(dir + f, 'utf8'))).map((f) => f.slice(0, -3)).sort();
// what building a place's World costs (ms: node/world.mjs worldAt on a quiet Mac, 2026-11; New York's also ~1.2 GB): pick
const BUILD_MS = { nyc: 13000, lauterbrunnen: 4000, islands: 2500, canyon: 2000 }; for (const k of Object.keys(BUILD_MS)) BUILD_MS[k + ' composed'] = BUILD_MS[k], BUILD_MS[k + ' sites'] = 1; // (world.mjs worldAt: composed; sitesk.js: each its own)
// how many workers may hold a World of New York at once: 5 to 6.5 GB each (its squares, the kernel's memory; 2026-12), and the others up to 3 GB: one on CI's 16 GB. More, and the machine died.
const STUCK = (+process.env.TEST_STUCK_S || 300) * 1000; // (how long a case may take at least: limitOf gives a long one more)
const HOLD_NYC = Math.max(1, Math.floor((+process.env.TEST_MEM_GB || totalmem() / 2 ** 30) / 11)), ofNYC = (a) => /^nyc/.test(a), holds = (world) => (ofNYC(world) ? HOLD_NYC : Infinity), some = (mine) => [...mine].some(ofNYC);
const modUrl = (name) => pathToFileURL(`${REPO}tools/test/${name}.js`).href;

async function context() { (await import(pathToFileURL(REPO + 'src/worksK.js').href)).works.shaken = true; /* (code that holds on to a view of the vehicle works' memory fails) */ const { makePresets } = await import(pathToFileURL(REPO + 'src/design.js').href); await (await import(pathToFileURL(REPO + 'src/pictures.js').href)).picturesReady(); /* (as the game waits for them: a cabin's light reads its panels) */ return { presets: makePresets() }; }

// Compiled modules nothing holds any more go when Node next clears up, but it doesn't count their memories, and so puts it off: a worker came to hold 1 GB of dead ones, and the whole run
// 14 GB and more. Between cases, then, once the live and the dead of them have grown by this much since it last did, a worker clears up itself
const DEAD = 200 << 20;
function sweeper() {
  setFlagsFromString('--expose-gc'); const gc = runInNewContext('gc'), M = WebAssembly.Memory, I = WebAssembly.Instance, all = new Set(), seen = new WeakSet(); let last = 0;
  const whose = new WeakMap(), note = (m) => { if (m && !seen.has(m)) { seen.add(m); all.add(new WeakRef(m)); if (process.env.TEST_MEM === '2') { Error.stackTraceLimit = 30; whose.set(m, new Error().stack.split('\n').slice(3).map((l) => l.trim().replace(/^at /, '').replace(/file:\/\/\S*\/(\S+?:\d+):\d+/, '$1').replace(/[()]/g, '')).filter((l) => !/node:|run.mjs|^process/.test(l)).slice(0, 9).join(' < ')); } } }, held = () => { let n = 0; for (const r of all) { const m = r.deref(); if (m) n += m.buffer.byteLength; else all.delete(r); } return n; };
  WebAssembly.Memory = new Proxy(M, { construct(T, a) { const m = new T(...a); note(m); return m; } }); WebAssembly.Instance = new Proxy(I, { construct(T, a) { const i = new T(...a); note(i.exports.memory); return i; } });
  globalThis.tallest = () => { let n = 0; for (const r of all) n = Math.max(n, r.deref()?.buffer.byteLength || 0); return n / 2 ** 30; };
  globalThis.carried = () => { const m = process.memoryUsage(); return (held() + m.heapUsed + m.arrayBuffers) / 2 ** 30; };
  globalThis.heldNow = () => { const m = process.memoryUsage(), G = (x) => (x / 2 ** 30).toFixed(1); return `modules ${G(held())} GB in ${all.size}, heap ${G(m.heapUsed)}, arrays ${G(m.arrayBuffers)}; all workers ${G(m.rss)}` + (process.env.TEST_MEM === '2' ? [...all].map((r) => r.deref()).filter((m) => m?.buffer.byteLength > 50e6).sort((a, b) => b.buffer.byteLength - a.buffer.byteLength).map((m) => `\n    ${Math.round(m.buffer.byteLength / 1e6)} MB ${whose.get(m)}`).join('') : ''); }; return async (now) => { if (!now && held() < last + DEAD) return; const turn = () => new Promise((r) => setTimeout(r, 1)); await turn(); /* (a WeakRef just read holds until its turn is over) */ gc(); await turn(); gc(); await turn(); last = held(); }; // (twice: what lies in a module gives its room back after the first, and only then does nothing hold the module)
}

if (!isMainThread) { // a worker: set up once, then run whatever case it is sent
  const sweep = sweeper(); let place = null, grown = false; // (the World it has; whether one was just let go)
  await import(pathToFileURL(here + 'setup.mjs').href);
  const ctx = await context(), stock = JSON.stringify(ctx.presets), mods = {}, { SoilK } = await import(pathToFileURL(REPO + 'src/soilK.js').href), fill = SoilK.prototype.fill;
  parentPort.on('message', async ({ suite, i, c }) => {
    if (c.world != null && c.world !== place) { (await import(pathToFileURL(here + 'world.mjs').href)).only(c.world); if (place != null) grown = true; place = c.world; } await sweep(grown); grown = false; if (c.world != null) (await import(pathToFileURL(here + 'world.mjs').href)).afresh(); const t = performance.now();
    try {
      if (!mods[suite]) { mods[suite] = await import(modUrl(suite)); }
      const { HEADLESS } = await import(pathToFileURL(REPO + 'src/aircraft.js').href); HEADLESS.on = !!mods[suite].nodeSuite?.headless && !process.env.SKY_VISUALS;
      const checks = await mods[suite].runCase(c, ctx);
      if (JSON.stringify(ctx.presets) !== stock) { const was = JSON.parse(stock), k = was.findIndex((d, n) => JSON.stringify(d) !== JSON.stringify(ctx.presets[n])); checks.push({ name: `${c.id ?? i}: leaves the stock vehicles the others share as they were`, ok: false, why: `${was[k]?.name}: ${was[k]?.parts.length} parts, now ${ctx.presets[k]?.parts?.length}` }); ctx.presets = was; } /* (a stripped Dirt Bike failed other suites now and then: 2026-12) */
      if (SoilK.prototype.fill !== fill) { SoilK.prototype.fill = fill; checks.push({ name: `${c.id ?? i}: leaves the game's own way of telling the ground as it was`, ok: false, why: 'node/soilfill.mjs standIn: not undone' }); }
      if (c.world != null) { const why = (await import(pathToFileURL(here + 'world.mjs').href)).harmed(); if (why) checks.push({ name: `${c.id ?? i}: leaves the World the others share as it was`, ok: false, why }); }
      if (process.env.TEST_MEM) process.stderr.write(`held after ${suite} ${c.id ?? i}: ${globalThis.heldNow()}\n`); // (TEST_MEM=1: what each worker holds, case by case)
      parentPort.postMessage({ suite, i, ms: performance.now() - t, checks: JSON.parse(JSON.stringify(checks)), carried: globalThis.carried(), tallest: globalThis.tallest() });
    } catch (e) { parentPort.postMessage({ suite, i, ms: performance.now() - t, checks: [{ name: `${c.id ?? i}: threw`, ok: false, why: String(e?.stack || e).split('\n').slice(0, 4).join(' | ') }] }); }
  });
  parentPort.postMessage({ ready: true });
} else {
  const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
  const jobs = +opt('--jobs', Math.max(1, Math.min(availableParallelism() - 2, process.env.CI ? 99 : Math.round(totalmem() / 2 ** 33)))) /* (a worker comes to about 3 GB: one for each 8 GB there is) */, only = opt('--only', null), jsonOut = opt('--json', null);
  const [shardK, shardN] = (opt('--shard', '1/1')).split('/').map(Number); // (part K of N, for parallel CI jobs: shardPlan below)
  const list = args.includes('--list'), files = args.includes('--files'), writeTimes = args.includes('--write-times'), names = args.filter((a) => !a.startsWith('--'));
  const suites = names.length ? names : SUITES, lost = unlisted(); if (lost.length) { console.error(`not in SUITES (tools/test/node/run.mjs), so CI would never run: ${lost.join(', ')}`); process.exit(2); }
  await import(pathToFileURL(here + 'setup.mjs').href);
  const ctx = await context(), work = [], allKeys = new Set();
  if (files) { const out = {}; for (const s of suites) out[s] = (await import(modUrl(s))).nodeSuite?.files ?? []; console.log(JSON.stringify(out)); process.exit(0); }
  for (const s of suites) {
    const m = await import(modUrl(s));
    if (!m.nodeSuite || !m.cases || !m.runCase) { console.error(`${s}: not a Node suite (needs nodeSuite, cases, runCase)`); process.exit(2); }
    m.cases(ctx).forEach((c, i) => { allKeys.add(`${s}|${c.id ?? i}`); if (!only || JSON.stringify(c).toLowerCase().includes(only.toLowerCase())) work.push({ suite: s, i, c }); });
  }
  // Case times (ms, by suite|case id): tools/test/node/times.json is committed (so CI's shards know them; refresh it with
  // --write-times after a full run), .times.json is this machine's last run (not committed) and wins where it has one.
  // Unknown: the case's own c.cost (s), else the median known case.
  const timesFile = here + '.times.json', committedFile = here + 'times.json', key = keyOf;
  const readJSON = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return {}; } };
  const committed = readJSON(committedFile), local = readJSON(timesFile), times = { ...committed, ...local };
  const knownMs = work.map((w) => times[key(w)]).filter((v) => v != null).sort((a, b) => a - b), typical = knownMs.length ? knownMs[knownMs.length >> 1] : 2000;
  const est = (w) => times[key(w)] ?? (w.c.cost != null ? w.c.cost * 1000 : typical);
  const limitOf = (w) => Math.max(STUCK, 8 * (committed[key(w)] ?? 0)); // (eight times what it is written down for: 163 s here alone took over 5 minutes on a busy Mac)
  // (the parts are planned on the committed times only: every part must see the same plan, and this machine's own times change as each part ends)
  const listed = Object.values(committed).sort((a, b) => a - b), mid = listed.length ? listed[listed.length >> 1] : 2000, planned = (w) => committed[key(w)] ?? (w.c.cost != null ? w.c.cost * 1000 : mid);
  const plan = shardPlan(work, shardN, planned), queue = plan[shardK - 1].flatMap((g) => g.cases).sort((a, b) => est(b) - est(a));
  if (list) {
    if (shardN === 1 && !args.includes('--shard')) { for (const w of work) console.log(`${w.suite}  ${w.c.id ?? w.i}`); process.exit(0); }
    // (dry run: each shard's estimated work, its estimated wall time on --jobs workers, and its groups)
    plan.forEach((gs, k) => {
      const cs = gs.flatMap((g) => g.cases), sum = cs.reduce((s, w) => s + est(w), 0);
      console.log(`shard ${k + 1}/${shardN}: ${cs.length} cases, ${(sum / 1000).toFixed(1)} s of work, ~${(simulate(cs, jobs, est) / 1000).toFixed(1)} s on ${jobs} workers${shardK - 1 === k && args.includes('--shard') ? '  (this shard)' : ''}`);
      for (const g of gs) if (g.name) console.log(`  ${(g.ms / 1000).toFixed(1).padStart(6)} s  ${g.name} (${g.cases.length} cases)`);
      const free = gs.filter((g) => !g.name); console.log(`  ${(free.reduce((s, g) => s + g.ms, 0) / 1000).toFixed(1).padStart(6)} s  ${free.length} cases with no affinity`);
    });
    process.exit(0);
  }
  let knownFails = {}; try { knownFails = JSON.parse(readFileSync(REPO + 'tools/test/known.json', 'utf8')); } catch {}
  // Within a shard: longest first, handed out one at a time. A case may name what it shares with others, c.world (a
  // place's World, node/world.mjs keeps one per worker) or c.key (e.g. a vehicle's built crew): a worker is handed a case
  // for something it already has if there is one, else one for something no worker has started, else one needing none.
  const FULL = 7.5, TALL = 1.2; // (GB. TALL: of one module's memory: JavaScript reads addresses as signed numbers in some 400 places, and from 2 GB on those are negative: NaN eyes, stands of no size, now and then and nowhere near the cause. The game stays far below; a worker that has made many Worlds does not)
  const started = new Map(), hold = new Set(); // (affinity -> how many workers have it; the workers holding a New York, of any kind)
  let most = 4; const watch = setInterval(() => { const g = process.memoryUsage().rss / 2 ** 30; if (g > most + 1) { most = g; console.log(`memory  ${g.toFixed(1)} GB`); } }, 1000); watch.unref();
  const t0 = performance.now(), results = [], n = Math.min(jobs, queue.length);
  console.log(`${queue.length} cases${shardN > 1 ? ` (part ${shardK}/${shardN} of ${work.length})` : ''} from ${suites.join(', ')} on ${n} workers`);
  await Promise.all(Array.from({ length: n }, () => new Promise((resolve) => {
    let w, mine, first = null, place = null, late = 0, load = 0, tall = 0, used = false;
    // (done with a place: a new worker for the rest. The World and all that was read for it stayed to the end else, 3 GB a worker and more, through cases that need none)
    // (nor on with one it has too much of by now: a module's memory never shrinks, and a New York built five times over in one worker came to 10 GB; the place is built again in a new one)
    // (a case with alone set gets a worker nothing has run in, and leaves it to nobody: it needs the module or what is kept of a place as new)
    const next = () => { const job = first || pick(queue, mine, started, est, n, hold.size), full = load > FULL || tall > TALL; if (job && !first && (tall > TALL || (place != null && (full || job.c.world !== place)) || (job.c.alone && used))) { if (full) for (const a of mine) started.set(a, started.get(a) - 1); load = tall = 0; first = job; const was = w; was.removeAllListeners(); ended(was).then(() => { hold.delete(resolve); start(); }); return; } first = null; if (job) { used = true; place = job.c.world ?? (job.c.alone ? 'alone' : null); if (ofNYC(aff(job))) hold.add(resolve); const a = aff(job); if (a != null && !mine.has(a)) { mine.add(a); started.set(a, (started.get(a) || 0) + 1); } w.postMessage(job); clearTimeout(late); late = setTimeout(stuck, limitOf(job), job, w.performance.eventLoopUtilization()); } else { w.terminate(); hold.delete(resolve); resolve(); } };
    // (one that never ends: named, failed, and the rest goes to a new worker. Without this a run ends at its time limit with nothing said)
    const stuck = (job, from) => { const u = w.performance.eventLoopUtilization(from).utilization, was = w; results.push({ suite: job.suite, i: job.i, ms: limitOf(job), checks: [{ name: `${job.c.id ?? job.i}: never ended`, ok: false, why: `${Math.round(limitOf(job) / 6000) / 10} minutes, ${u > 0.5 ? 'at work all the while' : 'waiting for something'}` }] }); console.log(`FAIL  ${job.suite}: ${job.c.id ?? job.i}: never ended, ${u > 0.5 ? 'at work' : 'waiting'} (${u.toFixed(2)})`); was.removeAllListeners(); (u > 0.5 ? whereIs(was) : Promise.resolve()).then((at) => { if (at) console.log(`      it is at ${at}`); return ended(was); }).then(() => { hold.delete(resolve); place = null; start(); }); };
    const start = () => { w = new Worker(fileURLToPath(import.meta.url)); mine = new Set(); const ran = []; /* (its cases so far) */ w.on('message', (m) => {
      if (m.ready) return next();
      clearTimeout(late); m.after = ran.slice(); ran.push(`${m.suite} ${work.find((x) => x.suite === m.suite && x.i === m.i)?.c.id ?? m.i}`); results.push(m); load = m.carried || 0; tall = m.tallest || 0; if (process.env.TEST_MEM) console.log(`tallest ${tall.toFixed(2)} GB after ${m.suite}`);
      for (const c of m.checks) if (!c.ok || c.skip) console.log(`${c.ok ? 'skip' : knownFails[m.suite]?.[c.name] ? 'known' : 'FAIL'}  ${m.suite}: ${c.name}${c.why ? '  ' + c.why : ''}`);
      next();
    });
    w.on('error', (e) => { clearTimeout(late); console.log(`FAIL  a worker crashed: ${e?.stack || e}`); results.push({ suite: '?', i: -1, ms: 0, checks: [{ name: 'worker crashed', ok: false, why: String(e) }] }); hold.delete(resolve); resolve(); }); };
    start();
  })));
  // Retry net: a case with a failed check (not a known failure) runs once more, alone, in a fresh worker. Passing on
  // the retry it is reported FLAKY (with the first run's failure) and does not fail the run; failing again, it fails.
  const failing = (r) => r.checks.some((c) => !c.ok && !c.skip && !knownFails[r.suite]?.[c.name]), flaky = [];
  const retryable = results.filter((r) => r.i >= 0 && failing(r));
  if (retryable.length) console.log(`retry  ${retryable.length} failed case(s), once each in a fresh worker`);
  for (const r of retryable) {
    const job = work.find((x) => x.suite === r.suite && x.i === r.i); if (!job) continue;
    const again = await runFresh(job, limitOf(job));
    if (!failing(again)) {
      const first = r.checks.filter((c) => !c.ok && !knownFails[r.suite]?.[c.name]);
      flaky.push({ suite: r.suite, id: job.c.id ?? job.i, first, after: r.after }); results[results.indexOf(r)] = { ...again, ms: r.ms };
    } else for (const c of again.checks) if (!c.ok && !knownFails[again.suite]?.[c.name]) console.log(`FAIL  ${again.suite}: ${c.name} (again on retry)${c.why ? '  ' + c.why : ''}`);
  }
  const measured = {}; for (const r of results) { const w = work.find((x) => x.suite === r.suite && x.i === r.i); if (w) measured[key(w)] = Math.round(r.ms); }
  try { writeFileSync(timesFile, JSON.stringify({ ...local, ...measured })); } catch {}
  if (writeTimes) { // (this run's times over the committed ones; a listed suite's cases that no longer exist are dropped)
    const out = {}; for (const [k, v] of Object.entries(committed)) if (allKeys.has(k) || !suites.includes(k.split('|')[0])) out[k] = v;
    Object.assign(out, measured);
    writeFileSync(committedFile, timesJSON(out)); console.log(`wrote ${Object.keys(out).length} case times to tools/test/node/times.json`);
  }
  // known failures (tools/test/known.json: suite -> check name -> issue) report as known, not as failures
  let known = {}; try { known = JSON.parse(readFileSync(REPO + 'tools/test/known.json', 'utf8')); } catch {}
  const isKnown = (c) => known[c.suite]?.[c.name];
  const checks = results.flatMap((r) => r.checks.map((c) => ({ suite: r.suite, ...c }))), bad = checks.filter((c) => !c.ok && !isKnown(c));
  const knownBad = checks.filter((c) => !c.ok && isKnown(c)), fixed = checks.filter((c) => c.ok && !c.skip && isKnown(c));
  if (knownBad.length) console.log(`known  ${knownBad.length} known failure(s), not counted: ${[...new Set(knownBad.map((c) => `${c.suite} ${isKnown(c)}`))].join(', ')}`);
  for (const c of fixed) console.log(`fixed  ${c.suite}: ${c.name} passes now: remove it from tools/test/known.json`);
  const per = {}; for (const r of results) { const p = (per[r.suite] ??= { cases: 0, ms: 0, checks: 0, failed: 0 }); p.cases++; p.ms += r.ms; p.checks += r.checks.length; p.failed += r.checks.filter((c) => !c.ok && !known[r.suite]?.[c.name]).length; }
  for (const [s, p] of Object.entries(per)) console.log(`${p.failed ? 'FAIL' : 'PASS'}  ${s}: ${p.checks - p.failed}/${p.checks} checks, ${p.cases} cases, ${(p.ms / 1000).toFixed(1)} s of work`);
  if (flaky.length) {
    console.log(`FLAKY  ${flaky.length} case(s) failed once and passed on retry (not counted; worth a look):`);
    for (const f of flaky) for (const c of f.first) console.log(`FLAKY  ${f.suite} ${f.id}: ${c.name}${c.why ? '  ' + c.why : ''}`);
    for (const f of flaky) console.log(`       ${f.suite} ${f.id} ran after, in its worker: ${f.after?.join(', ') || 'nothing'}`); // (one that fails after the same case each time isn't chance: run the two together, --only, --jobs 1)
  }
  console.log(`${bad.length ? 'FAIL' : 'PASS'}  ${checks.length - bad.length}/${checks.length} checks in ${((performance.now() - t0) / 1000).toFixed(1)} s on ${n} workers`);
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ per, checks, flaky }, null, 1));
  process.exit(bad.length ? 1 : 0);
}

// one case run alone in a new worker (the retry net): resolves with its result message
function runFresh(job, most = STUCK) {
  return new Promise((resolve) => {
    const w = new Worker(fileURLToPath(import.meta.url)), done = (m) => { clearTimeout(late); w.terminate(); resolve(m); };
    w.on('message', (m) => { if (m.ready) w.postMessage(job); else done(m); });
    w.on('error', (e) => done({ suite: job.suite, i: job.i, ms: 0, checks: [{ name: 'worker crashed', ok: false, why: String(e) }] }));
    const late = setTimeout(() => done({ suite: job.suite, i: job.i, ms: most, checks: [{ name: `${job.c.id ?? job.i}: never ended`, ok: false, why: `${Math.round(most / 6000) / 10} minutes` }] }), most);
  });
}
// where a worker that is at work is: stopped by the inspector, its innermost calls (null: it didn't say within 10 s)
// (one session for the whole run: with a second one beside it, ending the next stuck worker stood the whole run still for good, #894)
function whereIs(w) { return (whereIs.last = (whereIs.last || Promise.resolve()).then(() => askWhere(w))); } // (one at a time)
function askWhere(w) {
  const id = String(w.threadId), files = new Map(); let sid = null, yes = () => {}; const S = (whereIs.S ||= new Session()), say = (method, k) => S.post('NodeWorker.sendMessageToWorker', { sessionId: sid, message: JSON.stringify({ id: k, method }) });
  const attached = ({ params: { sessionId, workerInfo } }) => { if (String(workerInfo.workerId) !== id) return; sid = sessionId; say('Debugger.enable', 1); say('Debugger.pause', 2); };
  const told = ({ params }) => { if (params.sessionId !== sid) return; const m = JSON.parse(params.message); if (m.method === 'Debugger.scriptParsed') files.set(m.params.scriptId, m.params.url); if (m.method !== 'Debugger.paused') return; yes(m.params.callFrames.slice(0, 14).map((f) => `${f.functionName || '?'} ${(files.get(f.location.scriptId) || f.url).replace(/.*\//, '')}:${f.location.lineNumber + 1}:${f.location.columnNumber}`).join(' < ')); };
  return new Promise((r) => {
    yes = r; S.on('NodeWorker.attachedToWorker', attached); S.on('NodeWorker.receivedMessageFromWorker', told); setTimeout(r, 10000, null).unref();
    if (!S.on_) { S.on_ = true; S.connect(); } S.post('NodeWorker.enable', { waitForDebuggerOnStart: false }, (e) => { if (e) r(null); });
  }).then((at) => { if (sid) say('Debugger.disable', 3); S.off('NodeWorker.attachedToWorker', attached); S.off('NodeWorker.receivedMessageFromWorker', told); S.post('NodeWorker.disable'); return at; }); // (going on again, so that it can be ended)
}
// a worker told to end; one that doesn't in 20 s is said, and left behind (the process ends with exit())
function ended(w) { return Promise.race([w.terminate(), new Promise((r) => { setTimeout(r, 20000, 'late').unref(); })]).then((r) => { if (r === 'late') console.log('a worker told to end has not, after 20 s: left behind'); }); }
// what a case shares with others (World first: node/world.mjs caches one per worker)
function aff(j) { return j.c.world ?? j.c.key; }
// the case a worker takes next: one for something it already has, else for something no worker has started, else one
// needing nothing, else the longest left (another worker's: built again here rather than idle). A place's World
// (c.world) is costly to build, though (BUILD_MS; New York's ~1.2 GB too: four workers each building it on a 4-vCPU
// runner made New York's cases ~6x slower there than here), so for those: a worker joins the o workers that have one
// early, before the cases needing nothing, if that place would otherwise be the last to finish (its rem ms of cases
// left / o over everything left / jobs, counting the builds); and at the end only if that gets its cases done sooner
// (all finish in (rem + b) / (o + 1) instead of rem / o: while o b < rem); else this worker is done. (b is taken 1.5x:
// a build costs more than its own time, in memory and the other workers' slowdown.) est: the cases' estimated ms.
function pick(all, mine, started, est, jobs = 1, held = 0) {
  const shut = held >= HOLD_NYC && !some(mine), queue = shut ? all.filter((j) => !ofNYC(aff(j))) : all; // (as many workers hold a New York as may)
  let k = queue.findIndex((j) => aff(j) != null && mine.has(aff(j)));
  if (k < 0) k = queue.findIndex((j) => aff(j) != null && !started.has(aff(j)));
  const join = (j, early) => {
    const b = BUILD_MS[j.c.world] * 1.5, o = started.get(j.c.world) || 1; if (!b || !est) return !early; if (o >= holds(j.c.world)) return false;
    let rem = 0, sum = 0; for (const q of queue) { const e = est(q); sum += e; if (q.c.world === j.c.world) rem += e; }
    return early ? rem / o > (sum + b * (o + 1)) / jobs : o * b < rem;
  };
  if (k < 0) k = queue.findIndex((j) => j.c.world != null && join(j, true));
  if (k < 0) k = queue.findIndex((j) => aff(j) == null);
  if (k < 0) k = queue.findIndex((j) => join(j, false));
  return k < 0 ? undefined : all.splice(all.indexOf(queue[k]), 1)[0];
}
// The work split into n shards (separate CI jobs: nothing is shared between them). Cases that share a World or a key
// (transitively: a case with both joins the two) form a group, kept in one shard so each shard builds a place's World
// once. A group bigger than a shard's fair share (total / n) is cut into parts that fit, else that shard would be all
// one group. Then longest first, each group to the shard with the least estimated work. Deterministic for given times.
export function shardPlan(work, n, est) {
  const parent = new Map(), find = (x) => { while (parent.get(x) !== x) x = parent.get(x); return x; };
  const tokens = (w) => [w.c.world != null && 'world ' + w.c.world, w.c.key != null && 'key ' + w.c.key].filter(Boolean);
  for (const w of work) { const ts = tokens(w); for (const t of ts) if (!parent.has(t)) parent.set(t, t); for (const t of ts.slice(1)) parent.set(find(t), find(ts[0])); }
  const byRoot = new Map(), groups = [];
  for (const w of work) {
    const ts = tokens(w);
    if (!ts.length) { groups.push({ name: null, cases: [w], ms: est(w) }); continue; }
    const r = find(ts[0]); if (!byRoot.has(r)) byRoot.set(r, { names: new Set(), cases: [], ms: 0 });
    const g = byRoot.get(r); for (const t of ts) g.names.add(t); g.cases.push(w); g.ms += est(w);
  }
  const total = work.reduce((s, w) => s + est(w), 0), fair = total / n;
  for (const g of byRoot.values()) {
    const name = [...g.names].sort().join(' + ');
    const parts = Math.min(n, Math.ceil(g.ms / fair - 1e-9)); // (a group over a fair share: cut into the fewest parts that fit)
    if (parts <= 1) { groups.push({ name, cases: g.cases, ms: g.ms }); continue; }
    const ps = Array.from({ length: parts }, (_, i) => ({ name: `${name} [part ${i + 1}/${parts}]`, cases: [], ms: 0 }));
    for (const w of [...g.cases].sort((a, b) => est(b) - est(a) || keyOf(a).localeCompare(keyOf(b)))) { const p = ps.reduce((m, p) => (p.ms < m.ms ? p : m)); p.cases.push(w); p.ms += est(w); }
    groups.push(...ps);
  }
  groups.sort((a, b) => b.ms - a.ms || keyOf(a.cases[0]).localeCompare(keyOf(b.cases[0])));
  const shards = Array.from({ length: n }, () => ({ groups: [], ms: 0 }));
  for (const g of groups) { const s = shards.reduce((m, s) => (s.ms < m.ms ? s : m)); s.groups.push(g); s.ms += g.ms; }
  return shards.map((s) => s.groups);
}
function keyOf(w) { return `${w.suite}|${w.c.id ?? w.i}`; }
// a shard's estimated wall time on `jobs` workers, handing out cases the way the run does (pick)
function simulate(cases, jobs, est) {
  const queue = [...cases].sort((a, b) => est(b) - est(a)), started = new Map(), ws = Array.from({ length: Math.min(jobs, queue.length) }, () => ({ t: 0, mine: new Set() }));
  while (queue.length) {
    const w = ws.filter((w) => !w.done).reduce((m, w) => (w.t < m.t ? w : m)), j = pick(queue, w.mine, started, est, ws.length, ws.filter((v) => !v.done && some(v.mine)).length); if (!j) { w.done = true; continue; }
    const a = aff(j); if (a != null && !w.mine.has(a)) { w.mine.add(a); started.set(a, (started.get(a) || 0) + 1); w.t += BUILD_MS[j.c.world] ?? 0; } // (and its World built)
    w.t += est(j);
  }
  return Math.max(0, ...ws.map((w) => w.t));
}
// the committed times file: one case per line, sorted (small diffs)
function timesJSON(t) { return '{\n' + Object.keys(t).sort().map((k) => `  ${JSON.stringify(k)}: ${t[k]}`).join(',\n') + '\n}\n'; }
