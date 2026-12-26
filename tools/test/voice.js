// The voice in the cockpit by a test's hand (kern/heard.h Caller, made by src/callouts.js): in the game kern/run.h asks it which calls it makes and the mixer says them; here say(clip) does.
//   A: { buffers: which clips are in, by name; ctx; callouts: false if it's not wanted; say(name) }
import { Callouts } from '../../src/callouts.js';
import { lent } from '../../src/flightK.js';
const CALLS = ['pullup', 'stall', 'sinkrate', 'gear', 'bank', 'rotate', 'posrate', 'smooth', 'firm', 100, 50, 40, 30, 20, 10].map((n) => `vo_${n}`); // (Caller::PULLUP ...)
export class Voice extends Callouts {
  constructor(A, ac, kind) { super(ac, kind); this.A = A; this.ac = ac; }
  // which of them could be said now, a bit each
  get can() { const { A } = this; return A.callouts === false || !A.ctx ? 0 : CALLS.reduce((m, n, k) => (A.buffers[n] ? m | (1 << k) : m), 0); }
  said() { if (!this.S) return; const N = this.S.view(9), L = Array.from(N.subarray(1, 1 + N[0])); for (const k of L) this.A.say(CALLS[k]); }
  landing(vs) { if (this.S && !this.ac.dead) { this.S.E.coLand(this.S.p, vs, this.can); this.said(); } }
  update(world, dt) { if (!this.S) return; const S = this.S.in(world), can = this.can; lent(this.ac, S.K, (d) => S.E.coFrame(S.p, d, dt, can)); this.said(); }
}
