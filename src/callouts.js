// Cockpit voice callouts (pre-rendered clips assets/sfx/vo_*.ogg): radio-altimeter counts on landing, GPWS-style warnings, take-off calls. Which is said when:
// kern/heard.h Caller, from the vehicle and the ground where they lie; said by the mixer (kern/run.h saw, kern/sound.h). Here, it's only made.
import { analyze } from './design.js';
import { acKind } from './vehicleKind.js';
import { noWorld } from './worldK.js';
import { KeptK } from './keptK.js';
import { lent } from './flightK.js';

const KINDS = ['plane', 'heli', 'rocket']; // (cars, bikes and boats get none: a car off a jump is not an aircraft on approach)

export class Callouts {
  constructor(ac, kind = acKind(ac)) {
    this.kind = kind; const k = KINDS.indexOf(kind); if (k < 0) return;
    const st = analyze(ac.design).stall, K = noWorld(); this.S = new KeptK(K, K.E.coSize()); lent(ac, K, (d, n) => K.E.coNew(this.S.p, k, d, n, Number.isFinite(st) ? Math.max(18, st * 1.15) : Infinity)); // (the speed it lifts off at)
  }
}
