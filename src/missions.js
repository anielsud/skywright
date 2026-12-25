// Game modes: free flight, ring race, landing challenge. Where the rings stand, when one is flown through, the clock and the
// score: kern/missions.h, in the World's module, stepped with the flight's frame (kern/round.h see). Here, how they look and what they say.
// update() is a step of one's own, for the tests.
import * as THREE from 'three';
import { Place } from './place.js';
import { WorldK } from './worldK.js';
import { KeptK } from './keptK.js';
import { lent } from './flightK.js';

export const MODES = {
  free: { name: 'Free Flight', desc: 'Go anywhere. Do anything. Break everything.' },
  rings: { name: 'Ring Race', desc: 'Fly through 12 glowing rings as fast as you can.' },
  landing: { name: 'Landing Challenge', desc: 'Start on final approach. Land gently on the centreline.' },
};

const RINGS = 12, RING = 9, HEAD = 7; // (Race: its own numbers, then each ring's: where, which way, passed, how it glows, its size)

export class RingRace {
  get race() { return true; }
  constructor(scene, world, ac, realism) {
    this.scene = scene; this.world = world; this.group = new Place('mission'); scene.add(this.group);
    const K = WorldK.of(world); this.S = new KeptK(K, K.E.rrSize()); K.E.rrNew(this.S.p, world.loc.seed, world.loc.cloudBase, ['arcade', 'pilot'].indexOf(realism) < 0 ? 2 : ['arcade', 'pilot'].indexOf(realism), ac.radius); this.R = this.N[3];
    const mat = new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0xff8a00, emissiveIntensity: 1.2, metalness: 0.2, roughness: 0.4 });
    const tor = new THREE.TorusGeometry(this.R, 1.3, 12, 48);
    this.rings = Array.from({ length: RINGS }, (_, i) => {
      const o = HEAD + i * RING, N = this.N, p = new THREE.Vector3(N[o], N[o + 1], N[o + 2]), n = new THREE.Vector3(N[o + 3], N[o + 4], N[o + 5]), m = new THREE.Mesh(tor, mat.clone());
      m.position.copy(p); m.lookAt(p.clone().add(n)); this.group.addMoving(m); return { p, n, mesh: m, passed: false };
    });
  }
  get N() { return this.S.view(HEAD + RINGS * RING); }
  get idx() { return this.N[0]; } get time() { return this.N[1]; } get done() { return this.N[2] !== 0; }
  update(dt, ac, events) { if (this.done) return; const S = this.S.in(this.world); lent(ac, S.K, (d) => S.E.rrFrame(S.p, d, dt, performance.now())); this.told(events); }
  // what the frame came to: its events, and the rings as they are to be drawn
  told(events) {
    const N = this.N, [idx, time, , , count, through, over] = N;
    if (count >= 0) events.push({ type: 'count', n: count });
    if (through) { const r = this.rings[idx - 1], m = r.mesh.material; r.passed = true; m.color.set(0x40ff80); m.emissive.set(0x20c060); m.opacity = 0.3; m.transparent = true; events.push({ type: 'ring', n: idx, total: RINGS }); }
    if (over) { events.push({ type: 'raceDone', time }); return; }
    for (let i = idx; i < RINGS; i++) { const m = this.rings[i].mesh, o = HEAD + i * RING; m.material.emissiveIntensity = N[o + 7]; m.scale.setScalar(N[o + 8]); } // (the next one pulses)
  }
  target() { return this.done ? null : this.rings[this.idx].p; }
  hud() { return this.done ? `Finished! ${this.time.toFixed(1)} s` : `Ring ${this.idx + 1}/${RINGS} · ${this.time.toFixed(1)} s`; }
  dispose() { this.scene.remove(this.group); this.S.end(); }
}

export class LandingChallenge {
  // side: +1 = approach from +z (the spawn planner may pick the other end)
  constructor(world, side = 1, rwyX = 0, rwyName = '36R') {
    this.world = world; this.rwyName = rwyName; const K = WorldK.of(world); this.S = new KeptK(K, K.E.apSize()); K.E.apNew(this.S.p, side, rwyX); this.aim = new THREE.Vector3(0, world.loc.rwyH, this.N[6]);
  }
  get N() { return this.S.view(11); } // (Approach: done, score, vs, x, z, on the runway, where to aim, crashed, over now, which end it comes from, the runway's x)
  get side() { return this.N[9]; } get rwyX() { return this.N[10]; }
  get done() { return this.N[0] !== 0; } get score() { return this.done ? this.N[1] : null; }
  update(dt, ac, events) {
    if (this.done) return; const S = this.S.in(this.world), hit = ac.events.find((e) => e.type === 'landing')?.vs ?? NaN; lent(ac, S.K, (d) => S.E.apFrame(S.p, d, hit)); this.told(events, ac);
  }
  // (over: in the frame it ended, and only then)
  told(events, ac) {
    const [, score, vs, x, z, on, aim, crashed, over] = this.N; if (over) events.push(crashed ? { type: 'landingDone', score, crashed: true } : { type: 'landingDone', score, vs, cl: x, aim: z - aim, parts: ac.stats.partsLost, onRwy: on !== 0 });
  }
  target() { return this.done ? null : this.aim; }
  hud() { const vs = this.N[2]; return this.done ? `Score: ${this.score}` : vs === vs ? `Touchdown ${vs.toFixed(1)} m/s — now stop!` : `Land on runway ${this.rwyName} · aim for the big white blocks`; }
  dispose() { this.S.end(); }
}
