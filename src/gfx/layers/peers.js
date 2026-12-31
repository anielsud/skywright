// The other players' vehicles in multiplayer (#642 readiness), New mode. Classic draws each peer's vehicle as the
// player's is drawn: src/remote.js RemotePlane makes it with the same Aircraft builder (its batches by built.js, its
// running lights by navLights.js) and adds its root to the scene; net.js moves it from the peer's snapshots. Here each
// peer gets a drawing of its own as the player's has (layers/vehicleShow.js Shown), its running lights with it; the layer's
// materials and pictures are shared.
//
//   build side   remote.js / net.js, unchanged (F.net: main.js, the players with a RemotePlane)
// Not here: the peers' crew (layers/people.js draws the player's only) and their supersonic effects (layers/fx.js,
// kern/sonic.h); the name tags are the page's (DOM).
// Name: net.peers (each remote root is named so: remote.js).
import { registerLayer, registerFacts, ORDER, BITS } from '../layers.js';
import { Pictures, Shown, hungOn, vehicleMats } from './vehicleShow.js';

/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): a peer's design is not known when the flight's layers are made, so
   a flight in a room warms every vehicle output (the fact 'online': net.js has a role at the flight's start. A peer who joins
   a flight begun alone draws with what the player's vehicle warmed, and the rest at first use) */
export const OUTPUTS = {
  'net.peers': [{ output: 'vehicle_low', needs: ['online'] }, { output: 'vehicle_low_blend', needs: ['online'] }, { output: 'vehicle_low_a', needs: ['online'] }, { output: 'vehicle_low_clip', needs: ['online'] }, { output: 'vehicle_lamp_low', needs: ['online'] },
    { output: 'vehicle_low_l0', needs: ['online'] }, { output: 'vehicle_low_l8', needs: ['online'] }, { output: 'vehicle_low_blend_l0', needs: ['online'] }, { output: 'vehicle_low_clip_l0', needs: ['online'] }, { output: 'vehicle_low_add_l0', needs: ['online'] },
    { output: 'vehicle_lean_px', needs: ['online'] }, { output: 'vehicle_lean_cc', needs: ['online'] }, { output: 'vehicle_lean_skin', needs: ['online'] }, { output: 'vehicle_lean_grime', needs: ['online'] },
    { output: 'vehicle_lean_e1', needs: ['online'] }, { output: 'vehicle_lean_e2', needs: ['online'] }, { output: 'vehicle_lean_e3', needs: ['online'] }, { output: 'vehicle_lean_glass', needs: ['online'] },
    /* (#642 vehicles rest: the lean family's other outputs, the heat glow's pass too: a peer can pass Mach 1) */
    { output: 'vehicle_lean_rmap', needs: ['online'] }, { output: 'vehicle_lean_decal', needs: ['online'] }, { output: 'vehicle_lean_unlit', needs: ['online'] }, { output: 'vehicle_lean_skin_r', needs: ['online'] }, { output: 'vehicle_lean_skin_w', needs: ['online'] }, { output: 'vehicle_lean_grime_w', needs: ['online'] }, { output: 'vehicle_lean_e1_w', needs: ['online'] }, { output: 'vehicle_lean_e2_w', needs: ['online'] }, { output: 'vehicle_lean_e3_w', needs: ['online'] }, { output: 'vehicle_lean_heat', needs: ['online'] }],
};
/* (readiness 3: also while the session is being handed to a new host, net.js hostLost: no role then, for up to 45 s, and a
   Fly again in that window started a flight whose peers came back unwarmed. Measured: a peer of every kind appearing in a
   flight begun in a room, and in one begun alone, drew nothing first: warmReport().unwarmed 0) */
registerFacts((G, add) => { const F = G.flight; if (F) add('online', !!(F.net?.active || F.net?.migrating)); });

export const ID = 'net.peers';

registerLayer({
  id: ID, views: ['flight'], order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    if (!ctx.flight) throw new Error('no flight'); const M = await vehicleMats(ctx, { heat: true }), P = (ctx.peers = new Map()), pens = (f) => { for (const S of P.values()) if (S.ctx.pen) f(S.ctx.pen); }, sum = (k) => { let n = 0; pens((p) => { n += p[k]; }); return n; };
    ctx.make = () => new Shown(Object.create(ctx, { pen: { value: null, writable: true } }), M, { pics: (ctx.pics ||= new Pictures(ctx)) }); ctx.pen = { park: (on) => pens((p) => p.park(on)), drop: () => pens((p) => p.drop()), get drawables() { return sum('drawables'); }, get meshes() { return sum('meshes'); } }; /* (each has a pen of its own) */
  },
  update(ctx, { camera }) {
    const P = ctx.peers, seen = new Set(); for (const r of [ctx.flight?.left, ...[...(ctx.flight?.net?.players?.values() || [])].map((p) => p.remote)]) { /* (left: the other one of yours, #875) */
      const B = r?.ac?.built; if (!B?.V) continue; let S = P.get(r); if (!S) P.set(r, (S = ctx.make())); seen.add(r);
      S.is(B, () => ({ built: B, loose: hungOn(B), lamps: r.nav?.root === r.ac.root ? r.nav : null })); S.frame(ctx.on, camera); }
    for (const [r, S] of P) if (!seen.has(r)) { S.is(null); S.frame(false, null); P.delete(r); } /* (gone, or made again on a respawn) */
  },
  dispose(ctx) { for (const S of ctx.peers?.values() || []) S.end(); ctx.peers?.clear(); ctx.pics?.end(); },
});
