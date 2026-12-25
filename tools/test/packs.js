// Node suite: the site's packs. A small site made here, packed by the deploy's own tool (tools/manifest.py --site), and read by the game's code (src/packs.js, src/predownload.js) through caches and a
// network that are a few lines here: what is waited for at launch and what isn't, that every file of a square is on the site in a pack only and still comes to whoever asks for it (before its pack is in, after, gone
// from the caches, with no network, with a pack that fails), nearest the player first, and that a launch cut short goes on where it was.
import { execFileSync } from 'node:child_process'; import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join, dirname } from 'node:path'; import { fileURLToPath } from 'node:url';
export const nodeSuite = { files: ['src/packs.js', 'src/packWorker.js', 'src/predownload.js', 'tools/manifest.py', 'tools/test/packs.js'], headless: true };
export const cases = () => [{ id: 'the site' }, { id: 'launch and after' }, { id: 'no network' }, { id: 'a square asked for' }, { id: 'the old layout trimmed' }];
const REPO = fileURLToPath(new URL('../../', import.meta.url)), SQ = 'assets/real/nyc/squares/';
const text = (p, more = '') => `${p}${more} `.repeat(40);
function site() {
  const dir = mkdtempSync(join(tmpdir(), 'skysite-')), put = (p, t = text(p)) => { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), t); }, sq = [[0, 0], [-5, 4], [5, 0], [30, 0], [31, 2], [-40, -12]];
  for (const p of ['tex/a.jpg', 'assets/sfx/b.ogg', 'assets/music/m.mp3', 'assets/gfx/x.mat', 'assets/real/nyc/city.bin.gz', 'assets/real/nyc/layout/0_0.bin', SQ + 'parts.gz', SQ + 'buildings.gz', 'assets/real/canyon/squares.txt']) put(p); for (const [a, c] of sq) for (const k of 'nftp') put(`${SQ}${k}/${a}_${c}.gz`);
  const run = (...a) => execFileSync('python3', [join(REPO, 'tools/manifest.py'), dir, ...a], { encoding: 'utf8' }); return { dir, put, sq, run, man: () => JSON.parse(readFileSync(join(dir, 'assets/manifest.json'), 'utf8')), end: () => rmSync(dir, { recursive: true, force: true }) };
}
// the browser's part: caches, a network that serves the folder (down: none), and what was fetched
function browser(dir) {
  const stores = new Map(), url = (k) => (typeof k === 'string' ? k : k.url), net = { down: false, bad: null, log: [] };
  const open = async (n) => { if (!stores.has(n)) stores.set(n, new Map()); const M = stores.get(n); return { put: async (k, r) => { M.set(url(k), new Uint8Array(await r.arrayBuffer())); }, match: async (k) => (M.has(url(k)) ? new Response(M.get(url(k))) : undefined), keys: async () => [...M.keys()].map((u) => ({ url: u })), delete: async (k) => M.delete(url(k)) }; };
  const fetch = async (u) => { const p = String(u).replace('http://site/', '').split('?')[0]; net.log.push(p); if (net.down) throw new TypeError('no network'); const f = join(dir, p); if (!existsSync(f) || net.bad?.test(p)) return new Response('no', { status: 404 }); return new Response(readFileSync(f)); };
  return { net, stores, caches: { open }, fetch, has: (p) => [...stores.values()].some((M) => M.has('http://site/' + p)), drop: (p) => { for (const M of stores.values()) M.delete('http://site/' + p); } };
}
const dec = (b) => new TextDecoder().decode(b);
export async function runCase(c) {
  const out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: String(why) }), S = site(), was = { fetch: globalThis.fetch, caches: globalThis.caches };
  const { Packs, Later, storeOf, siteBytes } = await import('../../src/packs.js');
  try {
    if (c.id === 'the old layout trimmed') { /* tools/bake/layout_trim.mjs: what it takes is what the game passes over (src/squares.js touches, src/layout/runtime.js), and only its files */
      const { trimLayout, SIDE } = await import('../bake/layout_trim.mjs'), Q = await import('../../src/squares.js'), ch = (ix, iz) => ({ ix, iz, file: `${ix}_${iz}.a.gz`, pm: `${ix}_${iz}.b.gz`, mg: 'x' }), all = []; for (let i = -7; i < 9; i++) for (let j = -7; j < 9; j++) all.push(ch(i, j));
      const ix = { v: 3, size: 500, mk: 'k', chunks: all, ground: [[0, 1, 2]], lanes: 1 }, sq = { n: [0, 0, 1, 0, -3, 2] }, T = trimLayout(ix, sq), is = { a0: -3, c0: 0, na: 5, nc: 3, is: new Uint8Array(15), at: Q.Squares.prototype.at }; for (let k = 0; k < 6; k += 2) is.is[sq.n[k + 1] * 5 + sq.n[k] + 3] = 1;
      const game = all.filter((q) => Q.Squares.prototype.touches.call(is, q.ix * 500, q.iz * 500, (q.ix + 1) * 500, (q.iz + 1) * 500)); ok('the chunks the game passes over, no others', SIDE === Q.SIDE && game.length > 3 && JSON.stringify(game) === JSON.stringify(T.gone) && T.gone.length + T.index.chunks.length === all.length, `${T.gone.length} of ${all.length}`);
      ok('the rest of the index as it was', JSON.stringify({ ...T.index, chunks: 0 }) === JSON.stringify({ ...ix, chunks: 0 }));
      const d = 'assets/real/nyc/', L = d + 'layout/'; S.put(L + 'index.json', JSON.stringify(ix) + '\n'); S.put(d + 'squares.json', JSON.stringify(sq)); for (const q of all) { S.put(L + q.file); S.put(L + q.pm); } const run = (...a) => execFileSync(process.execPath, [join(REPO, 'tools/bake/layout_trim.mjs'), 'nyc', '--root', S.dir, ...a], { encoding: 'utf8' }), there = (q) => existsSync(join(S.dir, L + q.file)) && existsSync(join(S.dir, L + q.pm));
      run(); ok('nothing done without --write', all.every(there) && readFileSync(join(S.dir, L + 'index.json'), 'utf8') === JSON.stringify(ix) + '\n'); run('--write'); ok('with it: their files gone, the others there', !T.gone.some(there) && T.index.chunks.every(there) && readFileSync(join(S.dir, L + 'index.json'), 'utf8') === JSON.stringify(T.index) + '\n' && existsSync(join(S.dir, L + '0_0.bin')));
      ok('a second time: nothing', /^nyc: 0 of/.test(run('--write'))); return out;
    } else if (c.id === 'the site') {
      S.run(); ok('without --site nothing is taken away', existsSync(join(S.dir, SQ + 'n/0_0.gz'))); const told = S.run('--site'), M = S.man(), one = (p) => existsSync(join(S.dir, p)), packed = M.files.filter((f) => f[0].startsWith(SQ));
      ok('every file of a square in a pack, none by itself', packed.length === S.sq.length * 4 + 2 && packed.every((f) => !one(f[0])), packed.length); ok('the rest is there both ways', M.files.filter((f) => !f[0].startsWith(SQ)).every((f) => one(f[0])) && one('assets/music/m.mp3') && one('assets/gfx/x.mat'));
      const bytes = M.files.filter(([p, n, , k, o]) => dec(readFileSync(join(S.dir, M.packs[k][0])).subarray(o, o + n)) !== text(p)); ok('each file is where the manifest says', !bytes.length, bytes[0]);
      const later = M.files.filter((f) => M.packs[f[3]][3]).map((f) => f[0]).sort(), want = S.sq.filter(([a, q]) => a < -5 || a > 4 || q < -5 || q > 4).flatMap(([a, q]) => ['n', 'p', 't'].map((k) => `${SQ}${k}/${a}_${q}.gz`)).sort(); ok('later: near ground and traffic, but round the airfield', later.length > 4 && later.join() === want.join(), later);
      const P = M.packs.filter((p) => p[3]); ok('a pack a block, told where it is', P.length === 3 && P.some((p) => p[4] === 4000 && p[5] === 0) && P.some((p) => p[4] === 12000) && P.some((p) => p[4] === -16000 && p[5] === -4000), JSON.stringify(P)); ok('the sizes said', /at launch .* later/.test(told) && M.total === M.packs.reduce((n, p) => n + p[1], 0), told); return out;
    }
    S.run('--site'); const M = S.man(), B = browser(S.dir); globalThis.fetch = B.fetch; globalThis.caches = B.caches; const n = (p) => B.net.log.filter((q) => q === p).length, pack = (p) => M.packs[M.files.find((f) => f[0] === p)[3]][0];
    const launch = async (all) => { const P = await new Packs('http://site/', M).open(); for (const k of P.due(false)) { await P.take(k); if (!all) break; } await P.tidy(); await P.save(); return P; };
    const later = () => { const said = [], L = new Later((m) => said.push(m)), got = (id) => said.find((m) => m.id === id); return { L, said, got, ask: async (id, path) => { L.on({ root: 'http://site/', id, path }); for (let k = 0; k < 6000 && !got(id); k++) await new Promise((r) => setTimeout(r, 1)); return got(id) || {}; }, till: async (f) => { for (let k = 0; k < 6000 && !f(); k++) await new Promise((r) => setTimeout(r, 1)); return f(); } }; };
    if (c.id === 'launch and after') {
      let P = await launch(false); const first = P.due(false).length; B.net.log.length = 0; P = await new Packs('http://site/', M).open(); ok('cut short: goes on with the rest', first > 0 && P.due(false).length === first, `${first}, ${P.due(false).length}`);
      P = await launch(true); ok('all that is waited for is in, in its store', M.files.filter((f) => !M.packs[f[3]][3]).every((f) => B.stores.get(storeOf(f[0])).has('http://site/' + f[0]))); ok('the rest is not', !B.has(SQ + 'n/30_0.gz') && P.due(true).length === 3, P.due(true));
      B.net.log.length = 0; const T = later(); T.L.on({ root: 'http://site/', at: [12000, 0], go: true }); ok('it all comes', await T.till(() => T.said.some((m) => m.done)) && M.files.every((f) => B.has(f[0]))); ok('nearest first', B.net.log.filter((p) => /pack$/.test(p)).join() === [SQ + 'n/30_0.gz', SQ + 'n/5_0.gz', SQ + 'n/-40_-12.gz'].map(pack).join(), B.net.log);
      P = await new Packs('http://site/', M).open(); ok('the next launch: nothing to come', !P.todo.size, P.todo.size); B.drop(SQ + 't/31_2.gz'); B.drop('tex/a.jpg'); P = await new Packs('http://site/', M).open(); ok('what is gone from the caches comes again', P.due(false).length === 1 && P.due(true).length === 1, `${P.due(false)} ${P.due(true)}`);
      await B.caches.open(storeOf('tex/old.jpg')).then((s) => s.put('http://site/tex/old.jpg', new Response('x'))); await launch(true); ok('what the site no longer has is deleted', !B.has('tex/old.jpg') && B.has('tex/a.jpg'));
    } else if (c.id === 'a square asked for') {
      await launch(true); const T = later(), p = SQ + 't/31_2.gz', r = await T.ask(1, p); ok('before its pack is in: the pack is fetched, and the file is it', dec(r.b) === text(p), r.why); ok('one fetch for it and all beside it', n(pack(p)) === 1 && B.has(SQ + 'n/30_0.gz')); const q = await T.ask(2, SQ + 'n/30_0.gz'); ok('one beside it: from the cache', dec(q.b) === text(SQ + 'n/30_0.gz') && n(pack(p)) === 1);
      B.drop(p); const again = await T.ask(3, p); ok('gone from the cache: its pack again', dec(again.b) === text(p) && n(pack(p)) === 2, again.why); const no = await T.ask(4, SQ + 'n/99_99.gz'); ok('one that is nowhere is said to be gone', no.gone && !no.b, JSON.stringify(no)); ok('nothing else was fetched', B.net.log.filter((x) => /pack$/.test(x)).length === M.packs.filter((k) => !k[3]).length + 2, B.net.log.length);
      /* by itself, as a local server has it: no thread, no manifest */ S.put(p); const b = await siteBytes('http://site/' + p + '?v=1'); ok('by itself where there are no packs', dec(b) === text(p)); let e = null; try { await siteBytes('http://site/' + SQ + 'n/98_98.gz?v=1'); } catch (x) { e = x; } ok('and gone there', e?.gone === true, e);
    } else {
      await launch(true); const T = later(); await T.ask(1, SQ + 'n/0_0.gz'); B.net.down = true; const r = T.ask(2, SQ + 'n/30_0.gz'), here = await T.ask(3, SQ + 'n/0_0.gz'); ok('what is in comes with no network', dec(here.b) === text(SQ + 'n/0_0.gz')); const w = await r; ok('what is not: an error, not “gone”, after a few tries', !w.b && !w.gone && w.why && n(pack(SQ + 'n/30_0.gz')) === 3, JSON.stringify(w));
      B.net.down = false; const x = await T.ask(4, SQ + 'n/30_0.gz'); ok('with the network back: there', dec(x.b) === text(SQ + 'n/30_0.gz'), x.why);
    }
  } finally { globalThis.fetch = was.fetch; if (was.caches === undefined) delete globalThis.caches; else globalThis.caches = was.caches; S.end(); }
  return out;
}
