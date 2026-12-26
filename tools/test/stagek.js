// Node suite: setting the layers up (kern/stage.h, setup.h, src/gfx/stageK.js) against the page's own that did it before (ref/layersWas.js). The same eighty layers on two pages, each asking for some
// of its materials, over flights, hangars and tunnels at every quality: what is loaded, in what order, under which name and with which parameters, what is warmed as what, the shadows, the passes
// on the whole picture, the numbers quality.js keeps, through day and night, the switches and a change of quality; what a layer let go of is gone. Then the C++'s own: its pictures,
// and a file that doesn't come. (The thirteen layers made in C++, at every quality: onecall.js.)
import { readFileSync } from 'node:fs';
import { Layers, registerLayer, registerFacts, layerDefs, WARM_PACE } from '../../src/gfx/layers.js?eighty'; // (its own list of layers: another suite in this worker has the game's own in the page's)
import * as Was from './ref/layersWas.js';
import * as Q from '../../src/gfx/quality.js';
import * as QW from '../../src/gfx/quality.js?was';
import { FILES, stageOf } from '../../src/gfx/stageK.js';
import { paramsOf } from '../../src/gfx/matNames.js';
import { mulberry32 } from '../../src/noise.js';
import { pageCore } from './node/pagecore.mjs';
import { PAGE, cam } from './node/beside.mjs';
import { puffPixels, cloudNoisePixels } from './ref/sky/pictures.js';
const WARM = JSON.parse(readFileSync(new URL('../../assets/gfx/materials/warm.json', import.meta.url), 'utf8')), TIERS = ['low', 'medium', 'high', 'ultra'];
export const nodeSuite = { files: ['kern/stage.h', 'kern/setup.h', 'kern/skypics.h', 'kern/outputs.h', 'kern/quality.h', 'kern/pen.h', 'gfx/build/tables.mjs', 'src/gfx/stageK.js', 'src/gfx/layers.js', 'src/gfx/quality.js', 'src/gfx/matNames.js', 'assets/gfx/materials/warm.json', 'src/gfx/layers/*.js', 'tools/test/ref/layersWas.js', 'tools/test/ref/sky/pictures.js', 'tools/test/node/stage.mjs', 'tools/test/stagek.js'], headless: true };
export const cases = () => [...TIERS.map((q) => ({ id: `asked for, ${q} first`, what: 'asked', q, cost: 2 })), { id: 'pictures', what: 'pictures', cost: 1 }, { id: 'a file lost', what: 'lost', cost: 1 }];
const soon = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((f) => setImmediate(f)); };
const bytesOf = (name) => new TextEncoder().encode(name.padEnd(8 + (name.length % 5), '.')), nameIn = (b) => new TextDecoder().decode(b).replace(/\.+$/, '');
const file = (url) => /([^/]+)\.filamat$/.exec(String(url))[1];
let refuse = new Set();
async function page() { // (a page whose files are their own names)
  const P = await pageCore({}, false), C = P.C; C.files = []; P.gfx.warmMarks = () => []; FILES.material = async (name) => { if (refuse.has(name)) throw new Error('HTTP 404'); return bytesOf(name); }; return P;
}
const alive = (C) => [...C.materials.keys()].map((id) => C.named.get(id)).sort(), took = (C) => C.files.splice(0).map((f) => `${nameIn(f.bytes)} ${f.names.join()}`);

/* (each layer once a worker: whether it is there in a hangar or a tunnel too; it asks for what the case says) */
const ON = {}; let put_ = false;
function layers(ids) {
  if (put_) return; put_ = true; for (const put of [registerFacts, Was.registerFacts]) put((g, add) => { for (const [k, v] of g.said || []) add(k, v); });
  ids.forEach((id, i) => { const views = i % 5 === 1 ? ['flight', 'hangar'] : i % 9 === 2 ? ['tunnel'] : ['flight'], life = i % 7 === 3 ? 'world' : 'flight'; [Was.registerLayer, registerLayer].forEach((put, k) => put({ id, views, life, async create(ctx) { const L = await Promise.all(ON.plan(id).map(([n, twin]) => ctx.material(n, undefined, { twin }))); ON.got[k].set(id, L.map((m) => ON.core[k].named.get(m)).join()); } })); });
}
async function asked(c, { ok, add }) {
  const R = mulberry32(5 + TIERS.indexOf(c.q)), ids = Object.keys(WARM.layers), say = new Map(), A = await page(), B = await page(), named = A.gfx.createMaterial; /* (B last: the C++ writes for it) */
  A.gfx.createMaterial = (b, n) => { const id = named(b, n); A.gfx.flush(); A.C.named.set(id, nameIn(b)); return id; }; globalThis.fetch = async (url) => ({ ok: true, arrayBuffer: async () => bytesOf(file(url)).buffer });
  /* (what each layer asks for, flight by flight, the same on both) */
  let visit = 0; const asks = new Map(), got = [new Map(), new Map()], plan = (id) => { const k = visit + id; if (!asks.has(k)) asks.set(k, WARM.layers[id].outputs.filter(() => R() < 0.4).map((o) => [o.output, R() < 0.85]).concat(R() < 0.04 ? [['post_ao', true]] : [])); return asks.get(k); };
  Object.assign(ON, { plan, got, core: [A.C, B.C] }); layers(ids);
  const facts = [...new Set(ids.flatMap((id) => WARM.layers[id].outputs.flatMap((o) => o.needs || [])).map((n) => n.replace('!', '')))];
  for (const q of [Q, QW]) { Object.assign(q.SHADE, { on: false, fill: 0 }); Object.assign(q.LOOK, { on: false, env: 0, glass: 0 }); Object.assign(q.HDR, { on: false, gain: 0, threshold: 4 }); } /* (as a page begins) */
  const old = new Was.Layers(A.gfx), now = new Layers(B.gfx); old.manifest = WARM; const err = console.error; console.error = () => {}; /* (what isn't declared is told: L.refused) */
  const bad = {}, fault = (k, why) => { bad[k] ||= why; }, seen = { warm: 0, night: 0, twins: 0, shade: 0, post: 0 };
  const both = (f) => { const a = f(old, QW, A), b = f(now, Q, B); return [a, b]; };
  const same = (k, at, f) => { const [a, b] = both(f).map((v) => JSON.stringify(v)); if (a !== b) { let i = 0; while (a[i] === b[i]) i++; fault(k, `${at}: ${a.slice(Math.max(0, i - 60), i + 90)} | ${b.slice(Math.max(0, i - 60), i + 90)}`); } return a; };
  const check = (at) => {
    A.gfx.flush(); B.gfx.flush(); same('loaded', at, (L, q, P) => took(P.C)); if (!at.endsWith('begun')) { /* (the old one's materials come and go a moment later, and it warmed what several layers have a layer at a time: as many in all) */
      same('kept', at, (L, q, P) => alive(P.C)); const w = same('warmed', at, (L, q, P) => { const M = new Map(); for (const [id, bits, pace] of P.C.warm.splice(0)) { const k = P.C.named.get(id) + (at.endsWith('left while loading') ? '' : ' ' + pace); /* (the shadows come on while a file is on its way: the old one warmed what was asked before at its own pace, now all of it goes at the last one's) */ M.set(k, M.get(k) | bits); } return [...M].sort(); }); if (w.length > 4) seen.warm++; }
    if (same('shadows', at, (L, q, P) => P.C.shade?.map((v) => Math.fround(v)))) seen.shade++; if (same('passes', at, (L, q, P) => P.C.post)) seen.post++; same('numbers', at, (L, q) => [q.SHADE, q.LOOK, q.GROUND_LOOK, q.HDR, q.PTS]);
    same('told', at, (L) => [!!L.sh, L.shOn, ...(at.endsWith('begun') ? [] : [L.pending, L.warming]), /* (as it begins the old one counted those that are here already too, for a moment) */ [...L.warmed].map(([n, b]) => [n.replace(/^.*\//, ''), b]).sort(), L.obtained.size, L.refused, L.lastWarm]); same('given', at, (L) => [...got[L === now ? 1 : 0]].sort()); same('reported', at, (L) => { const r = L.warmReport(); return [r.outputs, at.endsWith('begun') || r.pending, r.refused, r.compat, r.neverDrawn.slice().sort()]; });
    if ([...got[1].values()].some((v) => /_sh|_hdr/.test(v))) seen.twins++; if (!now.shOn && now.sh) seen.night++;
  };
  const world = (tier) => ({ qName: tier, sun: { visible: true, color: { r: 1, g: 0.9, b: 0.8 }, intensity: R() < 0.3 ? 0.01 : 2 }, lightDir: { y: 0.1 + R() * 0.9 }, W: { cover: R(), rain: R() < 0.3 ? 1 : 0, snow: 0 }, lightsK: R(), loc: { city: R() < 0.5, waterReef: R() < 0.5 } }), maps = [null, 'islands', 'nyc', 'alps', 'desert', 'nowhere'], look_ = () => (R() < 0.2 ? undefined : { grade: { uniforms: { saturation: { value: 1 + R() * 0.3 }, contrast: { value: 1 + R() * 0.2 }, warmth: { value: R() * 0.3 } } }, bloom: { strength: R() * 1.4, threshold: 3 + R() * 2 } });
  try {
    let W = null, g = null; const first = TIERS.indexOf(c.q);
    for (visit = 0; visit < 14; visit++) {
      const tier = TIERS[(first + (visit * 3)) % 4], view = visit % 5 === 3 ? 'hangar' : visit % 7 === 5 ? 'tunnel' : 'flight'; if (visit % 3 !== 1 || !W || view !== 'flight') { if (W) W.disposed = true; W = world(tier); } /* (every third flight on the last one's World) */
      g = { view, tier: visit % 2 && view !== 'flight' ? tier : undefined, said: facts.filter(() => R() < 0.7).map((k) => [k, R() < 0.6]), look: look_() }; if (view === 'flight') g.flight = { world: W, cfg: { location: maps[(R() * 6) | 0] } }; else g.scene = {};
      both((L, q) => { q.QUALITY.shadows = visit % 6 !== 4; q.QUALITY.post = visit % 8 !== 6; L.antialias = visit % 4 !== 2; L.frame(cam, g); }); check(`visit ${visit}, ${view} ${tier}: begun`);
      if (visit % 6 === 5) { both((L) => L.frame(cam, {})); await soon(); check(`visit ${visit}: left while loading`); continue; } await soon(); check(`visit ${visit}, ${view} ${tier}: up`);
      for (let i = 0; i < 12; i++) { if (i % 3 === 1) W.sun.intensity = [2, 0.03, 0.04, 0.06, 0.07][(R() * 5) | 0] / (0.92 * W.lightDir.y); /* (about where the shadows go off, and come on again) */ if (i % 5 === 2) g = { ...g, look: look_() }; both((L, q) => { if (i === 5) L.setShadows(!q.QUALITY.shadows); if (i === 7) L.setPost(!q.QUALITY.post); if (i === 8) L.antialias = !L.antialias; if (i === 9) L.setShadows(!q.QUALITY.shadows); L.frame(cam, g); }); await soon(3); check(`visit ${visit}, ${view} ${tier}: frame ${i}`); }
      if (visit % 4 === 3) { both((L) => L.frame(cam, {})); await soon(); check(`visit ${visit}: nothing on`); } for (const m of got) m.clear();
    }
    W.disposed = true; both((L) => L.frame(cam, {})); await soon(); check('the end');
    for (const [k, what] of Object.entries({ loaded: 'the same files loaded, in the same order, their bytes and parameters whole', kept: 'the same materials kept, frame by frame', warmed: 'warmed: the same programs, as many a frame', shadows: 'the shadows as they were', passes: 'the passes on the whole picture as they were', numbers: "quality.js's numbers as they were", told: 'what the page is told of it', given: 'each layer got what it asked for, or its twin', reported: 'the report the same' })) add(what, bad[k], 'all of it');
    ok('some asked for what they had not declared', now.refused.length > 0, now.refused.length); ok('twins, nights, shadows and passes all seen', seen.twins && (c.q === 'low' || seen.night) && seen.shade && seen.post && seen.warm > 8, JSON.stringify(seen)); add('nothing refused by the renderer', B.C.bad[0] || A.C.bad[0]);
    const S = stageOf(B.gfx); let left = ''; for (let f = 0; f < S.nm * 3; f++) { S.v; const w = S.kb[f * 16 + 9]; if (S.users(f) !== (w ? 1 : 0)) left ||= `${S.nameOf(f)}: ${S.users(f)}`; } add('only what was warmed is still held, once', left); ok('some of it was let go', alive(B.C).length === S.warmed().length, `${alive(B.C).length}, ${S.warmed().length} warmed`);
  } finally { console.error = err; }
}
// what the C++ paints and turns, and the numbers the materials' parameters go by
async function pictures(c, { ok, add }) {
  const B = await page(), S = stageOf(B.gfx); S.view({ view: 'flight', tier: 'high', map: null, sun: 1, shadows: true, post: true, smooth: true, pace: -1, facts: new Map() }, []);
  const pic = (w, h, k) => ({ width: w, height: h, data: Uint8Array.from({ length: w * h * 4 }, (_, i) => (i * 7 + k * 31) & 255) }), P = { 'pictures/jet-ladder.webp': pic(8, 6, 1), 'pictures/jet-tape.webp': pic(16, 5, 2), 'pictures/puff.webp': pic(4, 4, 3), 'pictures/glow.webp': pic(4, 4, 4) }; FILES.picture = async (f) => P[f]; FILES.pixels = (im) => im.data; FILES.late = () => null;
  const H = ['world.sky', 'world.clouds.mesh', 'F.hud', 'fx'].map((id) => S.hold(id)); await Promise.all(H.map((h) => h.ready)); B.gfx.flush(); const tex = (n) => B.C.tex.get(S.idOf(S.nm * 3 + n)), eq = (T, d) => { const a = new Uint8Array(T.data); if (a.length !== d.length) return `${a.length} bytes, not ${d.length}`; const i = a.findIndex((v, k) => v !== d[k]); return i < 0 ? '' : `byte ${i}: ${a[i]}, not ${d[i]}`; };
  add('the puffs of cloud, a pixel for a pixel', eq(tex(4), puffPixels())); add('the noise, a pixel for a pixel', eq(tex(3), cloudNoisePixels()));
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
export async function runCase(c) {
  const get = document.getElementById, real = performance.now, had = globalThis.fetch, keep = { ...FILES }, out = [], ok = (name, good, why = '') => out.push({ name, ok: !!good, why: String(why) }), add = (name, bad, why = '') => ok(name, !bad, bad || why); let clock = 0; document.getElementById = (id) => (id === 'c' ? PAGE : get.call(document, id)); performance.now = () => (clock += 1); refuse = new Set();
  try { await { asked, pictures, lost }[c.what](c, { ok, add }); } finally { Object.assign(FILES, keep); globalThis.fetch = had; document.getElementById = get; performance.now = real; } return out;
}
