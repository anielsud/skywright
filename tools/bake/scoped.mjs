// Scoped layout bakes on a warm World (#603 bake speed): layout.mjs's scoped bake (held to the committed full bake, its
// chunks byte for byte a full bake's), without building the place's World every time.
//
//   node tools/bake/scoped.mjs nyc:-18,-9:-18,-8:... [nyc:... ...]     (as layout.mjs place:ix,iz:...; areas split the same)
//   node tools/bake/scoped.mjs stop                                     (stops this checkout's servers)
//
// The first call starts a server for the place in the background (one per checkout and place; its log in
// $TMPDIR/skywright-scoped/<checkout>/<place>/server.log) that builds the World once (New York ~9 s, ~3 GB); every call
// hands it the bake and prints the bake's log. The bake's code (tools/bake, tools/roads, src/layout) is loaded fresh for
// each bake, so an edit to the rules shows at once. An edit to anything else the World loaded (the network code, NET_CODE;
// the world's modules; the place's data) stops the server, and the call starts a new one: one World build. A server idle
// for 30 min stops by itself. Runs as `node tools/bake/scoped.mjs` (it starts the server with the setup imports).
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, renameSync, unlinkSync, openSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = fileURLToPath(new URL('../../', import.meta.url)), ROOT = `${tmpdir()}/skywright-scoped/${REPO.split('/').filter(Boolean).pop()}/`, IDLE = 30 * 60e3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const args = process.argv.slice(2);

if (args[0] === '--serve') await serve(args[1]);
else if (args[0] === 'stop') { if (existsSync(ROOT)) for (const p of readdirSync(ROOT)) { const f = `${ROOT}${p}/pid`; if (existsSync(f)) { const pid = +readFileSync(f, 'utf8'); if (alive(pid)) process.kill(pid); console.log(`stopped ${p} (${pid})`); } rmSync(ROOT + p, { recursive: true, force: true }); } }
else if (!args.length) { console.error(readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n')); process.exit(1); }
else { // the client: each place's areas to its server
  let code = 0; const byPlace = new Map(); for (const a of args) { const id = a.split(':')[0]; (byPlace.get(id) || byPlace.set(id, []).get(id)).push(a); }
  for (const [id, list] of byPlace) for (let tries = 0; ; tries++) { const r = await ask(id, list); if (r === 'restart' && tries < 2) continue; if (r !== 0) code = 1; break; }
  process.exit(code);
}

// a place's server (started if none is running), handed the bake; prints its log -> 0, 1 (failed) or 'restart'
async function ask(id, list) {
  const dir = `${ROOT}${id}/`; mkdirSync(dir, { recursive: true });
  const pid = existsSync(dir + 'pid') ? +readFileSync(dir + 'pid', 'utf8') : 0;
  if (!pid || !alive(pid) || !existsSync(dir + 'READY')) {
    for (const f of ['READY', 'pid']) if (existsSync(dir + f)) unlinkSync(dir + f);
    const log = openSync(dir + 'server.log', 'w'), ch = spawn(process.execPath, ['--import', pathToFileURL(REPO + 'tools/test/node/setup.mjs').href, fileURLToPath(import.meta.url), '--serve', id], { cwd: REPO, detached: true, stdio: ['ignore', log, log] });
    ch.unref(); writeFileSync(dir + 'pid', String(ch.pid)); console.log(`(starting ${id}'s server: building its World; log ${dir}server.log)`);
    while (!existsSync(dir + 'READY')) { if (!alive(ch.pid)) { console.error(`${id}'s server stopped:\n` + readFileSync(dir + 'server.log', 'utf8').slice(-3000)); return 1; } await sleep(200); }
  }
  const name = `${Date.now()}-${process.pid}`; writeFileSync(dir + name + '.tmp', JSON.stringify(list)); renameSync(dir + name + '.tmp', dir + name + '.req');
  const out = dir + name + '.out', p2 = +readFileSync(dir + 'pid', 'utf8');
  while (!existsSync(out)) { if (!alive(p2)) { console.error(`${id}'s server stopped:\n` + readFileSync(dir + 'server.log', 'utf8').slice(-3000)); return 1; } await sleep(100); }
  const r = JSON.parse(readFileSync(out, 'utf8')); unlinkSync(out);
  if (r.restart) { console.log(`(${id}'s World is out of date: ${r.restart}; starting a new server)`); while (alive(p2)) await sleep(100); return 'restart'; }
  process.stdout.write(r.log); if (r.error) console.error(r.error); return r.error ? 1 : 0;
}

async function serve(id) {
  const dir = `${ROOT}${id}/`, { registerHooks } = await import('node:module');
  // (each bake's code fresh: a module under tools/bake, tools/roads or src/layout imported from one of this bake's gets its
  // generation; the World's modules stay the ones it was built with)
  let gen = 0; const FRESH = /\/(tools\/bake|tools\/roads|src\/layout)\/[^?]*$/, loaded = new Set();
  registerHooks({
    resolve(spec, ctx, next) { const r = next(spec, ctx); if (gen && ctx.parentURL && /[?&]gen=\d+$/.test(ctx.parentURL) && r.url.startsWith('file:') && FRESH.test(r.url)) return { ...r, url: r.url + '?gen=' + gen }; return r; },
    load(url, ctx, next) { if (url.startsWith('file:') && !url.includes('?gen=')) loaded.add(fileURLToPath(url)); return next(url, ctx); },
  });
  const fetched = new Set(), f0 = globalThis.fetch; globalThis.fetch = (u, o) => { const s = String(u?.url ?? u); if (!/^https?:/.test(s)) fetched.add(s.startsWith('file:') ? fileURLToPath(s) : REPO + s.replace(/^\.?\//, '').split('?')[0]); return f0(u, o); };
  const { scopedWorld } = await import('./layout.mjs'), world = await scopedWorld(id);
  // (what the World was built from: every module loaded but the bake's own (tools/bake, tools/roads, src/layout/bake.js), every
  // data file read, the network bake)
  const deps = [...loaded].filter((f) => !/\/tools\/(bake|roads)\/|\/src\/layout\/bake\.js$/.test(f)).concat([...fetched], [REPO + `assets/real/${id}/net.bin.gz`]);
  const stamp = () => createHash('sha1').update(deps.map((f) => { try { return f + createHash('sha1').update(readFileSync(f)).digest('hex'); } catch { return f + ' missing'; } }).join('\n')).digest('hex'), s0 = stamp();
  writeFileSync(dir + 'READY', String(process.pid)); console.log(`[scoped] ${id}'s World built; serving ${dir} (${deps.length} files it was built from)`);
  let last = Date.now();
  for (;;) {
    const reqs = readdirSync(dir).filter((f) => f.endsWith('.req')).sort();
    if (!reqs.length) { if (Date.now() - last > IDLE) { console.log('[scoped] idle: stopping'); process.exit(0); } await sleep(100); continue; }
    for (const f of reqs) { const list = JSON.parse(readFileSync(dir + f, 'utf8')), out = dir + f.replace(/\.req$/, '.out'); unlinkSync(dir + f); last = Date.now();
      const put = (o) => { writeFileSync(out + '.tmp', JSON.stringify(o)); renameSync(out + '.tmp', out); };
      if (stamp() !== s0) { put({ restart: 'a file it was built from changed' }); for (const g of ['READY', 'pid']) if (existsSync(dir + g)) unlinkSync(dir + g); process.exit(0); }
      gen++; const lines = [], log = console.log, t0 = performance.now(); console.log = (...m) => lines.push(m.map(String).join(' '));
      let error = null; try { const L = await import(new URL('./layout.mjs?gen=' + gen, import.meta.url).href); for (const a of list.flatMap(L.areasOf)) await L.bakePlace(a, world); }
      catch (e) { error = e.stack || String(e); } finally { console.log = log; }
      lines.push(`(warm: ${((performance.now() - t0) / 1000).toFixed(1)} s on ${id}'s World)`); put({ log: lines.join('\n') + '\n', error }); }
  }
}
