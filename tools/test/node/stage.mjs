// Setting layers up in C++ (src/gfx/stageK.js, kern/stage.h) for a page made of maps (pagecore.mjs, ../ref/sky/page.js): there are no files here, so a material is four bytes, known by
// its name; a picture is what `pics` says ({ file: an image }), none: it never comes. What the C++ asks to be read back is answered by the page's own readback, as often as the frame asks.
import { FILES, stageOf } from '../../../src/gfx/stageK.js';

export function staged(gfx, C, { pics = {}, plain = true } = {}) {
  FILES.material = async () => new Uint8Array(4); FILES.picture = async (file) => pics[file] || null; const adopt = gfx.adopt; gfx.adopt = (id, names, name) => { adopt(id, names); C.named.set(id, plain ? name.replace(/_(sh|hdr)$/, '') : name); }; gfx.raw = gfx; C.asks = [];
  let was = null; return {
    // a flight's view, its layers about to be made: the quality it is drawn at (nothing warmed: no list of layers)
    view(world, more = {}) { const S = stageOf(gfx); if (was === world && !more.tier) return S; was = world; S.view({ view: 'flight', tier: world?.qName ?? null, map: null, sun: 1, shadows: true, post: true, smooth: true, pace: -1, facts: new Map(), ...more }, []); gfx.flush(); return S; },
    // after a frame's records are in: what it asked for, a little later
    answer() { gfx.flush(); for (const q of C.asks.splice(0)) Promise.resolve(gfx.readback(q.target, q.x, q.y, q.w, q.h)).then((r) => gfx.onRead({ requestId: q.id, data: r.data })); stageOf(gfx).frame(); },
  };
}
