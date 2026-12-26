// A mapped place's railways as they are drawn, the page's side of kern/tracks.h (the layers: gfx/layers/towns.js). They are laid on the ground in C++, a square a job of the stream workers' (kern/cityShown.h Railways).
import { Lasting } from './lastingK.js';
import { crewed } from './crewK.js';
import { STEP } from './stepClock.js';

const alone = () => STEP.on || typeof Worker === 'undefined'; // (under the test stepper and in Node: made here, not by a worker)
export class TracksK extends Lasting {
  // a World's, E: its functions; null: it has none. What was made without a worker is here at once, else a square comes a frame at most
  static of(E) { const p = E.rwTake() >>> 0; if (!p) return null; const T = new TracksK(E, p); T.laying = true; if (alone()) while (T.laying) T.step(); return T; }
  constructor(E, p) { super(); this.E = E; this.p = p; this.laying = false; }
  get count() { return this.p ? this.E.rwCount(this.p) : 0; } // (how many meshes there are)
  // a frame of it
  step() { if (this.laying && this.live) { const here = alone(); this.laying = !!this.E.rwFrame(here ? 0 : crewed(), here ? 1 : 0); } }
  end() { this.E.tracksFree(this.p); }
  left() { this.E.tracksLeave(this.p, 1); }
}
