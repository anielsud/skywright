// Setting layers up in C++ (src/gfx/stageK.js, kern/stage.h) for a page made of maps (pagecore.mjs, ../ref/sky/page.js): there are no files here, so a material is four bytes, known by
// its name; a picture is what `pics` says ({ file: an image }), or as Node decodes it (setup.mjs). What the C++ asks to be read back is answered by the page's own readback, as often as the frame asks.
import { FILES, stageOf, O } from '../../../src/gfx/stageK.js';
import { SCREEN } from '../../../src/gfx/quality.js';
import { SHARES } from '../../../src/gfx/pen.js';
SHARES.memory = () => true; /* (as in a browser: a mesh's, a picture's and a set's numbers are read where they lie when the records are sent, so what is given back too early shows here) */
const stored = FILES.picture;
export const PICS = {}; // (a picture by its file, for every page to come: what a suite gives)

export function staged(gfx, C, { pics = {}, plain = true } = {}) {
  FILES.material = async () => new Uint8Array(4); FILES.picture = async (file) => pics[file] || PICS[file] || stored(file); const adopt = gfx.adopt; gfx.adopt = (id, names, name) => { adopt(id, names); C.named.set(id, plain ? name.replace(/_(sh|hdr)$/, '') : name); }; gfx.raw = gfx; C.asks = []; gfx.records = (mem, at, words, count) => { gfx.flush(); C.apply(mem, at, words, count); };
  let was = null; return {
    // a flight's view, its layers about to be made: the quality it is drawn at (nothing warmed: no list of layers)
    view(flight, more = {}) { const world = flight?.world; const S = stageOf(gfx); if (was === world && !more.tier) return S; was = world; S.view({ view: 'flight', tier: world?.qName ?? null, map: null, sun: 1, shadows: true, post: true, smooth: true, pace: -1, facts: new Map([['boatfx', !!flight?.boatFx], ['streaks', !!flight?.streaks]]), ...more }, []); if (SCREEN[world?.qName]?.ao) S.v[O.screen] |= 1; /* (a suite has it on; kern/quality.h has it as it is) */ gfx.flush(); return S; },
    // after a frame's records are in: what it asked for, a little later
    answer() { gfx.flush(); for (const q of C.asks.splice(0)) Promise.resolve(gfx.readback(q.target, q.x, q.y, q.w, q.h)).then((r) => gfx.onRead({ requestId: q.id, data: r.data })); stageOf(gfx).frame(); },
  };
}
