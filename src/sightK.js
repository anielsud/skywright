// What heavy g does to the eyes, the game's side: how it builds and clears and how dark it makes the view, in the World's module (kern/cockpit.h Sight). The page draws it (gvision.js),
// from the six numbers that go over with the readouts (readoutsK.js). The g is what the seat pushes the pilot with along their own head-to-feet axis (kern/aboard.h's specific force, the same
// one the crew figures sway against). Jet and rocket crews wear g-suits and tolerate more.
import { noWorld } from './worldK.js';
import { KeptK } from './keptK.js';
import { feltIn } from './aboard.js';

// The level a g heads for (0-1), for a seat with g-suit or not; positive for grey, negative for red
export const gTarget = (g, gsuit) => noWorld().E.gvTarget(g, gsuit ? 1 : 0);

export class GSight {
  constructor() { this.S = null; this.shown = false; } // (its numbers: made when it's first looked through: the page makes this before there's a memory to share)
  get N() { return (this.S ||= new KeptK(noWorld(), noWorld().E.gvSize())).view(9); } // (Sight: grey, red, the g now, then how each looks)
  get grey() { return this.S ? this.N[0] : 0; } set grey(v) { if (v || this.S) this.N[0] = v; }
  get red() { return this.S ? this.N[1] : 0; } set red(v) { if (v || this.S) this.N[1] = v; }
  get g() { return this.S ? this.N[2] : 1; }
  // its numbers, in the World's module: the flight's frame moves them on (kern/round.h)
  sight(world) { this.N; return this.S.in(world); }
  // From the vehicle: the specific force its crew feel (kern/aboard.h) (world frame, in g) along the seat's up;
  // st: the seat looked from (stations.js), show: in the cockpit view
  update(dt, ac, st, show) {
    const f = feltIn(ac), u = st?.up, q = ac.q; let g = 1; if (f && !ac.dead) g = noWorld().E.gvAlong(f.x, f.y, f.z, u ? u.x : 0, u ? u.y : 1, u ? u.z : 0, q.x, q.y, q.z, q.w);
    this.step(ac.dead ? 0 : dt, g, st ? st.kind === 'jet' || st.kind === 'space' : false, show && !ac.dead);
  }
  // gUp: the g along the pilot's head-to-feet axis; gsuit: their tolerance
  step(dt, gUp, gsuit, show) { this.N; this.S.E.gvStep(this.S.p, dt, gUp, gsuit ? 1 : 0, show ? 1 : 0); this.shown = !!show; }
  // edge, scale, haze of the grey, then of the red; nothing looked through: none of either
  look() { return this.shown ? Array.from(this.N.subarray(3, 9)) : [0, 1, 0, 0, 1, 0]; }
  clear() { this.grey = this.red = 0; this.shown = false; }
  end() { this.S?.end(); this.S = null; }
}
