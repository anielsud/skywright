// The people on the screen, drawn by C++ (kern/folk/show.h: a vehicle's crew, whoever is on foot, anyone knocked over; kern/throng.h: the people about town), one call a frame each.
// What is left here is the page's: the materials, and who is about, where their roots are now. Notes: src/gfx/layers/notes/people.md.
import { registerLayer, registerFacts, ORDER, BITS } from '../layers.js';
import { Pen } from '../pen.js';
import { Shown } from '../../crew.js';
import { ThrongK } from '../../peopleK.js';
import { pixels, crewPx } from '../../aboard.js';
import { CABIN } from '../../cabinLight.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'F.ac.crew': [{ output: 'crew_low', variants: ['skinned'] }, { output: 'crew_low_glass', variants: ['skinned'], needs: ['crew:crew_low_glass'] }, { output: 'crew_low_clear', variants: ['skinned'], needs: ['crew:crew_low_clear'] }, { output: 'crew_low_gold', variants: ['skinned'], needs: ['crew:crew_low_gold'] }],
  'hangar.crew': [{ output: 'crew_low', variants: ['skinned'] }, { output: 'crew_low_glass', variants: ['skinned'] }, { output: 'crew_low_clear', variants: ['skinned'] }, { output: 'crew_low_gold', variants: ['skinned'] }],
  'walker': [{ output: 'crew_low', variants: ['skinned'] }, { output: 'crew_low_glass', variants: ['skinned'] }, { output: 'crew_low_clear', variants: ['skinned'], needs: ['crew:crew_low_clear'] }, { output: 'crew_low_gold', variants: ['skinned'], needs: ['crew:crew_low_gold'] }],
  'tunnel.crew': [{ output: 'crew_low', variants: ['skinned'] }, { output: 'crew_low_glass', variants: ['skinned'] }, { output: 'crew_low_clear', variants: ['skinned'] }, { output: 'crew_low_gold', variants: ['skinned'] }],
  'world.crowd.fallers': [{ output: 'crew_low', variants: ['skinned'], needs: ['crowd'] }, { output: 'crew_low_glass', variants: ['skinned'], needs: ['crowd'] }, { output: 'crew_low_clear', variants: ['skinned'], warm: false }, { output: 'crew_low_gold', variants: ['skinned'], warm: false }],
  'world.crowd.group': [{ output: 'crowd_low', needs: ['crowd'] }],
  'net.crew': [{ output: 'crew_low', variants: ['skinned'], needs: ['online'] }, { output: 'crew_low_glass', variants: ['skinned'], needs: ['online'] }, { output: 'crew_low_clear', variants: ['skinned'], needs: ['online'] }, { output: 'crew_low_gold', variants: ['skinned'], needs: ['online'] }],
};
/* (every figure has bones: only the skinned variant is ever drawn. Warmed per flight: what the player's own crew wear (crew:<output>), the walker's (the pilot's, else 'light':
   glasses), the fallers' ('light'), on maps with the crowd. The hangar and the tunnel can show any design: all four) */
const COATS = ['crew_low', 'crew_low_glass', 'crew_low_gold', 'crew_low_clear']; // (by crew.js Crew.coats' bits)
registerFacts((G, add) => { const B = G.flight?.ac?.built; if (!B) return; const has = B.crew.reduce((b, c) => b | c.who.coats, 0); COATS.forEach((k, i) => add('crew:' + k, !!(has >> i & 1))); });

export const CREW = 'F.ac.crew', WALKER = 'walker', CROWD = 'world.crowd.group', HANGAR_CREW = 'hangar.crew', TUNNEL_CREW = 'tunnel.crew', FALLERS = 'world.crowd.fallers', PEER_CREW = 'net.crew';
export const PEOPLE_STATS = {}; // (each layer's last frame, by its id: { ms, meshes, tris, posed }: tools, the cost run)

const alone = (who, camera, on) => { for (let o = who.root; on && o; o = o.parent) on = o.visible; return { crew: who, on }; };
// a vehicle's people. (Its Aboard looks first at how far off they are: what shows, and how often they are posed)
const aboard = (built, camera, on) => { const A = built?.aboard; if (!A) return []; A.update(camera); return A.people(camera, on); };
// people as single figures: who(ctx, camera) -> [{ crew, on, all }]
function figures(id, who, { views = ['flight'], bits = BITS.world, life } = {}) {
  registerLayer({
    id, views, ...(life ? { life } : null), order: ORDER.world, bits,
    async create(ctx) { const ids = await Promise.all(COATS.map((n) => ctx.material(n))); ctx.folk = new Shown(); new Pen(ctx, ctx.folk.E, ctx.folk.p, ctx.caster).mats(Object.fromEntries(COATS.map((n, i) => [n, ids[i]]))); },
    update(ctx, { camera }) {
      if (!camera) return; const t0 = performance.now(), e = camera.matrixWorld.elements;
      const [meshes, tris, posed] = ctx.folk.frame(who(ctx, camera), { x: e[12], y: e[13], z: e[14] }, camera.isPerspectiveCamera ? pixels(camera) : 0, crewPx(), CABIN.uCabinSunDir.value, CABIN.uCabinSunBake.value); ctx.pen.send(); PEOPLE_STATS[id] = { ms: performance.now() - t0, meshes, tris, posed };
    },
    dispose(ctx) { ctx.folk?.free(); },
  });
}
figures(CREW, (ctx, camera) => aboard(ctx.flight?.ac?.built, camera, ctx.on));
figures(HANGAR_CREW, (ctx, camera) => aboard(ctx.hangar?.built, camera, ctx.on), { views: ['hangar'], bits: BITS.world | BITS.ground /* (also in the floor's reflection) */ });
figures(TUNNEL_CREW, (ctx, camera) => aboard(ctx.tunnel?.ac?.built, camera, ctx.on), { views: ['tunnel'] });
// (always whole: the camera walks right behind them, and even the first lighter level lets trousers through a shirt's hem from there)
figures(WALKER, (ctx, camera) => { const w = ctx.flight?.walker; return w?.rig ? [{ ...alone(w.rig, camera, ctx.on), all: true }] : []; });
// knocked over (crowd.js knock): a figure of their own while they tumble, lie and get up
figures(FALLERS, (ctx, camera) => (ctx.flight?.world?.crowd?.fallers || []).map((f) => alone(f.w.rig, camera, ctx.on)), { life: 'world' });
// the other players' crews (remote.js: each vehicle's people as the player's own). Warmed with every outfit on an online flight: a peer's isn't known when the layers are made
figures(PEER_CREW, (ctx, camera) => [...(ctx.flight?.net?.players?.values() || [])].flatMap((p) => aboard(p.remote?.ac?.built, camera, ctx.on)));

// the people about town. (Their clock is one of the view's numbers: frameGlobals.js, CONVENTIONS.md "Global slots")
registerLayer({
  id: CROWD, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) { ctx.mat = await ctx.material('crowd_low'); ctx.throng = null; },
  update(ctx) {
    const C = ctx.flight?.world?.crowd, t0 = performance.now(); if (!C?.on || !C.k) return;
    if (ctx.throng?.of !== C.k) { leave(ctx); ctx.throng = new ThrongK(C.k, C.figures.meta, C.figures.file); new Pen(ctx, ctx.throng.E, ctx.throng.p, ctx.caster).mats({ crowd_low: ctx.mat }); } /* (a crowd worked out again is another) */
    const runs = ctx.throng.frame(ctx.on && shown(C.group)); ctx.pen.send(); PEOPLE_STATS[CROWD] = { ms: performance.now() - t0, runs, near: C.stats.near, far: C.stats.far };
  },
  dispose(ctx) { ctx.throng?.free(); ctx.throng = null; },
});
function leave(ctx) { if (!ctx.throng) return; ctx.pen.drop(); ctx.pen = null; ctx.throng.free(); ctx.throng = null; }
