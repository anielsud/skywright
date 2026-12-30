// Node suite: setting the layers up (kern/stage.h, setup.h, src/gfx/stageK.js): the pictures the C++ paints and turns, the
// materials' parameters, what is let go of is gone, and a file that doesn't come. (The thirteen layers made in C++, at every
// quality: onecall.js.)
import { FILES, stageOf, O } from '../../src/gfx/stageK.js';
import { GROUND_LOOK } from '../../src/gfx/quality.js';
import { paramsOf } from '../../src/gfx/matNames.js';
import { pageCore } from './node/pagecore.mjs';
import { PAGE } from './node/beside.mjs';
export const nodeSuite = { files: ['kern/stage.h', 'kern/setup.h', 'kern/skypics.h', 'kern/outputs.h', 'kern/pen.h', 'gfx/build/tables.mjs', 'src/gfx/stageK.js', 'src/gfx/matNames.js', 'tools/test/node/stage.mjs', 'tools/test/stagek.js'], headless: true };
export const cases = () => [{ id: 'pictures', what: 'pictures', cost: 1 }, { id: 'a file lost', what: 'lost', cost: 1 }, { id: 'numbers', what: 'numbers', cost: 1 }];
const soon = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((f) => setImmediate(f)); };
const bytesOf = (name) => new TextEncoder().encode(name.padEnd(8 + (name.length % 5), '.')), nameIn = (b) => new TextDecoder().decode(b).replace(/\.+$/, '');
let refuse = new Set();
async function page() { // (a page whose files are their own names)
  const P = await pageCore({}, false), C = P.C; C.files = []; P.gfx.warmMarks = () => []; FILES.material = async (name) => { if (refuse.has(name)) throw new Error('HTTP 404'); return bytesOf(name); }; return P;
}
const alive = (C) => [...C.materials.keys()].map((id) => C.named.get(id)).sort();

// what the C++ paints and turns, and the numbers the materials' parameters go by
async function pictures(c, { ok, add }) {
  const B = await page(), S = stageOf(B.gfx); S.view({ view: 'flight', tier: 'high', map: null, sun: 1, shadows: true, post: true, smooth: true, pace: -1, facts: new Map() }, []);
  const pic = (w, h, k) => ({ width: w, height: h, data: Uint8Array.from({ length: w * h * 4 }, (_, i) => (i * 7 + k * 31) & 255) }), P = { 'pictures/jet-ladder.webp': pic(8, 6, 1), 'pictures/jet-tape.webp': pic(16, 5, 2), 'pictures/puff.webp': pic(4, 4, 3), 'pictures/glow.webp': pic(4, 4, 4) }; FILES.picture = async (f) => P[f]; FILES.pixels = (im) => im.data; FILES.late = () => null;
  const H = ['world.sky', 'world.clouds.mesh', 'F.hud', 'fx'].map((id) => S.hold(id)); await Promise.all(H.map((h) => h.ready)); B.gfx.flush(); const tex = (n) => B.C.tex.get(S.idOf(S.nm * 3 + n)), eq = (T, d) => { const a = new Uint8Array(T.data); if (a.length !== d.length) return `${a.length} bytes, not ${d.length}`; const i = a.findIndex((v, k) => v !== d[k]); return i < 0 ? '' : `byte ${i}: ${a[i]}, not ${d[i]}`; };
  const paints = (n) => { const a = new Uint8Array(tex(n).data); return a.length > 0 && a.some((v) => v !== a[0]); }; ok('the puffs of cloud and the noise are painted', paints(4) && paints(3));
  for (const [n, f] of [[7, 'pictures/jet-ladder.webp'], [8, 'pictures/jet-tape.webp']]) { const { width: w, height: h, data } = P[f], want = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) want[y * w + x] = data[((h - 1 - y) * w + x) * 4]; add(`${f}: one channel, its bottom row first`, eq(tex(n), want)); }
  ok('a layer is up without its late pictures', S.state(S.nm * 3) === 1 && S.E.stageReady(S.p, H[0].p) === 1, S.state(S.nm * 3));
  let wrong = ''; for (const f of B.C.files) { const name = nameIn(f.bytes), W = paramsOf(name); if (name !== B.C.named.get(f.id) || JSON.stringify(f.names) !== JSON.stringify(W)) wrong ||= `${name}: ${f.names} | ${W}`; } add("every material's parameters told by the numbers matNames.js has", wrong, `${B.C.named.size} materials`);
  for (const h of H) S.let(h); B.gfx.flush(); ok('let go of: all of it gone', !B.C.tex.size && !B.C.materials.size, `${B.C.tex.size} pictures, ${B.C.materials.size} materials`); ok('nothing refused', !B.C.bad.length, B.C.bad[0]);
}
// a file that doesn't come: the layer isn't made, the rest is; asked for again by the next that wants it; one still coming when it is let go of doesn't stay
async function lost(c, { ok }) {
  const B = await page(), S = stageOf(B.gfx); S.view({ view: 'flight', tier: 'medium', map: null, sun: 1, shadows: true, post: true, smooth: true, pace: -1, facts: new Map() }, []); refuse = new Set([S.nameOf(S.E.stageAsk(S.p, S.N.layers.get('world.rain'), S.N.mat.get('precip_low_rain'), 1, 0))]); S.drop(S.fileOf([...refuse][0])); S.serve(); await soon();
  const a = S.hold('world.rain'), b = S.hold('world.snow'); let why = ''; await a.ready.catch((e) => { why = e.message; }); await b.ready; ok('told why', why === 'HTTP 404', why); ok('the others are up', S.E.stageReady(S.p, b.p) === 1 && S.E.stageReady(S.p, a.p) === -1); S.let(a); refuse = new Set(); const d = S.hold('world.rain'); await d.ready; ok('asked for again, and there', S.E.stageReady(S.p, d.p) === 1);
  const e = S.hold('world.clouds.mesh'); S.let(e); S.let(b); S.let(d); await soon(); B.gfx.flush(); ok('one let go of while it is coming: not kept', !B.C.materials.size && !B.C.tex.size, `${alive(B.C)}, ${B.C.tex.size}`); ok('nothing refused', !B.C.bad.length, B.C.bad[0]);
}
// what the page reads back, at every quality: all of it there; and the picture graded once: by its materials, or in the pass over the whole of it
async function numbers(c, { ok }) {
  const B = await page(), S = stageOf(B.gfx);
  for (const tier of ['low', 'medium', 'high', 'ultra']) {
    S.view({ view: 'flight', tier, map: null, sun: 1, shadows: true, post: true, smooth: true, pace: -1, facts: new Map() }, ['world.sky']); const none = Object.keys(O).filter((k) => !Number.isFinite(S.out(k)));
    ok(`${tier}: every number is there`, !none.length, none.join()); ok(`${tier}: graded once`, GROUND_LOOK.film === (S.out('posted') ? 0 : 1) && S.out('posted') === +(tier === 'high' || tier === 'ultra'), `materials ${GROUND_LOOK.film}, the pass ${S.out('posted')}`);
  }
}
export async function runCase(c) {
  const get = document.getElementById, real = performance.now, had = globalThis.fetch, keep = { ...FILES }, out = [], ok = (name, good, why = '') => out.push({ name, ok: !!good, why: String(why) }), add = (name, bad, why = '') => ok(name, !bad, bad || why); let clock = 0; document.getElementById = (id) => (id === 'c' ? PAGE : get.call(document, id)); performance.now = () => (clock += 1); refuse = new Set();
  try { await { pictures, lost, numbers }[c.what](c, { ok, add }); } finally { Object.assign(FILES, keep); globalThis.fetch = had; document.getElementById = get; performance.now = real; } return out;
}
