// The game's side of the mixer (kern/sound.h) while the game still runs from JavaScript (src/main.js): what happens in a flight is told to it here, and once a frame what there is to hear is put in.
// All of it is computed there and goes to the page over the border (border/sound.h; src/audio.js plays it). Without a border opened (open) nothing is done.
import { noWorld, WorldK } from './worldK.js';
import { KeptK } from './keptK.js';
import { lent } from './flightK.js';
import { putIn } from './kernMod.js';
import { isMotor } from './motorSound.js';
import { MISSIONS, PLAYS, VOICES } from './soundClips.js';

const KINDS = ['piston', 'radial', 'turboprop', 'jet', 'fan', 'rocket', 'rotor']; // (kern/heard.h Heard::PISTON ...)
const PLACES = { lauterbrunnen: 1, alpine: 2, nyc: 3 }, HEAVY = new Set(['tanker', 'garbage', 'citybus', 'schoolbus', 'firetruck', 'towtruck']); // (traffic model ids: vehicles.js)
const mask = (kinds) => kinds.reduce((m, k) => (VOICES.includes(k) ? m | (1 << VOICES.indexOf(k)) : m), 0);

// the living world's sounds round the camera, of one World (kern/heard.h): which there are, where, how loud
export class Hears {
  constructor(world, traffic) {
    this.world = world; this.traffic = traffic; this.others = new Map(); this.ids = 0;
    const W = WorldK.of(world), E = W.E, types = traffic?.vehicles?.K.types || [];
    this.S = new KeptK(W, E.hsSize(), (K) => { this.about(K); for (const o of this.others.values()) o.ac = o.kinds = null; }); E.areset(); // (their engines' kinds went with the old module)
    E.hsNew(this.S.p, PLACES[world.loc.id] || 0, (Math.random() * 4294967296) >>> 0, putIn(E, Uint8Array.from(types, (t) => (HEAVY.has(t) ? 1 : 0)), E.aalloc), types.length); this.about(W);
  }
  // what of the place it reads, once: the towns, and the real railways (OSM), but for their tunnels
  about(K) {
    const w = this.world, E = K.E, towns = (w.net?.towns || []).flatMap((t) => [t.c.x, t.c.z, t.size]), pts = [], of = []; (w.real?.osm?.rails || []).forEach(([, , flat, , tun], i) => { if (tun) return; for (let k = 0; k < flat.length; k += 2) { pts.push(flat[k], flat[k + 1]); of.push(i); } });
    E.areset(); E.hsAbout(this.S.p, w.real?.waterAt ? 1 : 0, putIn(E, Float64Array.from(towns), E.aalloc), towns.length / 3, putIn(E, Float64Array.from(pts), E.aalloc), putIn(E, Int32Array.from(of), E.aalloc), of.length);
  }
  // the other players' vehicles, each lent as it is
  hear(players) {
    const { K, p } = this.S, L = [...(players || [])]; for (const [pl, o] of this.others) if (!L.includes(pl)) { if (o.kinds) K.E.hfree(o.kinds); this.others.delete(pl); }
    for (const pl of L) {
      const ac = pl.remote?.ac; if (!ac) continue; let o = this.others.get(pl); if (!o) this.others.set(pl, (o = { id: ++this.ids }));
      if (o.ac !== ac) { if (o.kinds) K.E.hfree(o.kinds); o.ac = ac; o.kinds = putIn(K.E, Int8Array.from([...ac.parts.filter((q) => q.engine).map((q) => (KINDS.includes(q.engine.sound) ? KINDS.indexOf(q.engine.sound) : isMotor(q.engine.sound) ? 0 : -1)), -1])); } // (a car or a boat: the piston recording stands in)
      lent(ac, K, (d, n) => K.E.hsOther(p, o.id, !ac.dead && ac.root.visible ? 1 : 0, d, n, o.kinds));
    }
  }
  end() { const { E, p } = this.S; for (const o of this.others.values()) if (o.kinds) E.hfree(o.kinds); this.others.clear(); E.hsEnd(p); this.S.end(); }
}

export class Sounds {
  // the border is open: link.way (link.js)
  open(way, seed = (Math.random() * 4294967296) >>> 0) { this.E = noWorld().E; this.M = this.E.sndNew(way.p, seed) >>> 0; }
  // its clock moved on: what was put off till now is told
  now() { if (this.M) this.E.sndNow(this.M, performance.now() / 1000); return this.M; }
  // there is sound (the page has made its audio)
  on() { return !!this.M && !!this.E.sndOn(this.M); }
  // the flight numbered `flight` (audio.newFlight) starts, its engines running or not
  begin(flight, running, world, traffic) { this.end(); if (this.now()) { this.E.sndBegin(this.M, flight, running ? 1 : 0); this.hears = new Hears(world, traffic); } }
  end() { this.hears?.end(); this.hears = null; if (this.now()) this.E.sndBegin(this.M, -1, 1); } // (nothing put off outlives its flight)
  // by name (soundClips.js PLAYS), at pos (ground: what is underfoot, sound.h footfall), `after` s from now
  play(name, p = 1, pos = null, after = 0) { const i = PLAYS.indexOf(name); if (i >= 0 && this.now()) this.E.sndPlay(this.M, i, p, pos ? 1 : 0, pos?.x || 0, pos?.y || 0, pos?.z || 0, pos?.ground || 0, after); }
  boom(P, pos, cockpit) { if (this.now()) this.E.sndBoom(this.M, P, pos.x, pos.y, pos.z, cockpit ? 1 : 0); }
  strain(pos, cockpit) { if (this.now()) this.E.sndStrain(this.M, pos.x, pos.y, pos.z, cockpit ? 1 : 0); }
  mission(kind, n = 1, total = 12, after = 0) { if (this.now()) this.E.sndMission(this.M, MISSIONS.indexOf(kind), n, total, after); }
  // the engines of these kinds start, or stop
  start(kinds) { if (this.now()) this.E.sndStart(this.M, mask(kinds)); }
  stop(kinds) { if (this.now()) this.E.sndStop(this.M, mask(kinds)); }
}
