// The other players' vehicles in multiplayer (#642 readiness), New mode. Classic draws each peer's vehicle as the
// player's is drawn: src/remote.js RemotePlane makes it with the same Aircraft builder (its batches by acBatch.js, its
// running lights by navLights.js) and adds its root to the scene; net.js moves it from the peer's snapshots. Here each
// peer gets the player's vehicle drawing (layers/vehicle.js drawVehicle, the lean family) on a context of its own: its
// own build, part table, texture copies and lamps, the layer's loaded materials shared. Nothing in vehicle.js changes.
//
//   build side   remote.js / net.js, unchanged (F.net: main.js, the players with a RemotePlane)
//   Classic      unchanged: the remote roots in the scene
//   New          this module: per peer, drawVehicle on a child context whose flight is the peer's (its nav lamps, no
//                break-up pieces: those are pushed into F.debris and the player's vehicle layer draws them already)
// Not here: the peers' crew (layers/people.js draws the player's only) and their supersonic effects (layers/sonic.js reads
// F.sonic only); the name tags are the page's (DOM).
// Name: net.peers (each remote root is named so: remote.js).
import { registerLayer, registerFacts, ORDER, BITS } from '../layers.js';
import { setup, drawVehicle } from './vehicle.js';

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
const NO_DEBRIS = [];

// a peer's own drawing state: the layer's materials and neutral textures shared, everything a build makes its own
function peerCtx(ctx, r) {
  const sub = Object.create(ctx), V = ctx.veh;
  sub.veh = { mats: V.mats, white: V.white, zero: V.zero, tex: new Map(), built: null, ms: 0, frames: 0, uploads: 0, bytes: 0, builds: 0, live: { ms: 0, updates: 0, meshUploads: 0, bytes: 0, texMs: 0, texUpdates: 0, texUploads: 0, texBytes: 0 } };
  sub.flight = Object.create(ctx.flight); sub.flight.nav = r.nav; sub.flight.debris = NO_DEBRIS;
  return sub;
}

registerLayer({
  id: ID, views: ['flight'], order: ORDER.world, bits: BITS.world,
  async create(ctx) { if (!ctx.flight) throw new Error('no flight'); await setup(ctx, true); ctx.peers = new Map(); },
  update(ctx, { camera }) {
    const P = ctx.peers, net = ctx.flight?.net, seen = new Set();
    for (const p of net?.players?.values() || []) {
      const r = p.remote; if (!r?.ac) continue;
      let e = P.get(r); if (!e) P.set(r, (e = { sub: peerCtx(ctx, r) }));
      seen.add(r); drawVehicle(e.sub, r.ac, camera); e.sub.veh.frames++;
    }
    for (const [r, e] of P) if (!seen.has(r)) { drawVehicle(e.sub, null, camera); P.delete(r); } /* (gone, or made again on a respawn: its build dropped) */
  },
  dispose(ctx) { ctx.peers?.clear(); /* (everything the builds made went through ctx: destroyed for it) */ },
});
