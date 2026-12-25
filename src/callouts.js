// Cockpit voice callouts (pre-rendered clips assets/sfx/vo_*.ogg, played through Audio.say): radio-altimeter counts on
// landing, GPWS-style warnings, take-off calls. Which is said when: kern/heard.h Caller, from the vehicle and the ground
// where they lie; here, they're said.
import { analyze } from './design.js';
import { acKind } from './vehicleKind.js';
import { noWorld } from './worldK.js';
import { KeptK } from './keptK.js';
import { lent } from './flightK.js';

const CALLS = ['pullup', 'stall', 'sinkrate', 'gear', 'bank', 'rotate', 'posrate', 'smooth', 'firm', 100, 50, 40, 30, 20, 10].map((n) => `vo_${n}`); // (Caller::PULLUP ...)
const KINDS = ['plane', 'heli', 'rocket']; // (cars, bikes and boats get none: a car off a jump is not an aircraft on approach)

export class Callouts {
  constructor(audio, ac, kind = acKind(ac)) {
    this.audio = audio; this.ac = ac; this.kind = kind; const k = KINDS.indexOf(kind); if (k < 0) return;
    const st = analyze(ac.design).stall, K = noWorld(); this.S = new KeptK(K, K.E.coSize()); lent(ac, K, (d, n) => K.E.coNew(this.S.p, k, d, n, Number.isFinite(st) ? Math.max(18, st * 1.15) : Infinity)); // (the speed it lifts off at)
  }
  // which of them could be said now, a bit each
  get can() { const A = this.audio; return A.callouts === false || !A.ctx ? 0 : CALLS.reduce((m, n, k) => (A.buffers[n] ? m | (1 << k) : m), 0); }
  said() { if (!this.S) return; const N = this.S.view(9), L = Array.from(N.subarray(1, 1 + N[0])); for (const k of L) this.audio.say(CALLS[k]); }
  landing(vs) { if (this.S && !this.ac.dead) { this.S.E.coLand(this.S.p, vs, this.can); this.said(); } }
  update(world, dt) { if (!this.S) return; const S = this.S.in(world), can = this.can; lent(this.ac, S.K, (d) => S.E.coFrame(S.p, d, dt, can)); this.said(); }
}
