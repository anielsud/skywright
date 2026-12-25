// G-vision: what heavy g does to the eyes in the cockpit view. Pulling hard (eyeballs down, the blood drains from the
// head) a dark grey haze creeps in from the edges of the view (tunnel vision, a greyout); pushing over hard (eyeballs
// up, blood forced into the head) a red one does (a redout). It builds over seconds of sustained g, so a crash's or a
// landing's one-frame spike never shows, and fades over about a second when the g comes off.
//
// Never a blackout: at its worst the haze covers the whole view but it can still be seen through, and the controls
// keep working, in every mode.
//
// The g is what the seat pushes the pilot with along their own head-to-feet axis (kern/aboard.h's specific force,
// the same one the crew figures sway against). Jet and rocket crews wear g-suits and tolerate more.
//
// Drawn as two page layers over the 3D view (under the HUD): a big radial ring whose clear middle shrinks by its
// transform, and a flat haze for the middle. Only opacity and transform change per frame (the compositor's job, no
// repaint), and nothing depends on post-processing, so it costs nothing on Low. How it builds and clears, and how each
// layer looks for it: kern/cockpit.h Sight.
import { feltIn } from './aboard.js';
import { noWorld } from './worldK.js';
import { KeptK } from './keptK.js';

const TINT = { grey: [18, 18, 20], red: [120, 4, 0] };
// The level a g heads for (0-1), for a seat with g-suit or not; positive for grey, negative for red
export const gTarget = (g, gsuit) => noWorld().E.gvTarget(g, gsuit ? 1 : 0);

const RING = 256; // (css px: a small soft gradient, scaled up by its transform; upscaling a soft gradient costs nothing)
export class GVision {
  constructor(parent) {
    this.S = null; this.shown = false; /* (its numbers: made when it's first looked through: the page makes this before there's a memory to share) */
    this.el = document.createElement('div'); this.el.className = 'gvision';
    this.layers = {};
    for (const k of ['grey', 'red']) {
      const [r, g, b] = TINT[k], c = (a) => `rgba(${r},${g},${b},${a})`;
      const ring = document.createElement('div'), haze = document.createElement('div');
      ring.className = 'gv-ring'; haze.className = 'gv-haze';
      // the ring spans 4 screen diagonals (scale 1): clear to 0.22 diagonal from the middle, fully tinted by 0.5, so
      // the corners (0.5) darken first; at scale 0.3 the clear middle is small and the ring still covers the screen
      ring.style.cssText = `width:${RING}px;height:${RING}px;margin:${-RING / 2}px 0 0 ${-RING / 2}px;background:radial-gradient(circle closest-side, ${c(0)} 11%, ${c(0.35)} 17%, ${c(1)} 25%, ${c(1)} 100%)`;
      haze.style.background = c(1);
      this.el.append(ring, haze); this.layers[k] = { ring, haze, a: -1, s: -1, h: -1 };
    }
    parent.prepend(this.el); // (under the HUD)
    this.resize(); this.onResize = () => this.resize(); addEventListener('resize', this.onResize);
    this.draw(false);
  }
  resize() { this.k = (4 * Math.hypot(innerWidth, innerHeight)) / RING; for (const k in this.layers) this.layers[k].s = -1; }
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
  step(dt, gUp, gsuit, show) { this.N; this.S.E.gvStep(this.S.p, dt, gUp, gsuit ? 1 : 0, show ? 1 : 0); this.draw(show); }
  draw(show) {
    this.shown = !!show; const N = show ? this.N : null;
    ['grey', 'red'].forEach((k, i) => {
      const Y = this.layers[k], a = N ? N[3 + i * 3] : 0, s = N ? N[4 + i * 3] : 1, h = N ? N[5 + i * 3] : 0;
      if (a !== Y.a) { Y.ring.style.opacity = a; Y.ring.style.visibility = a > 0 ? 'visible' : 'hidden'; Y.a = a; }
      if (s !== Y.s) { Y.ring.style.transform = `scale(${(s * this.k).toFixed(3)})`; Y.s = s; }
      if (h !== Y.h) { Y.haze.style.opacity = h; Y.haze.style.visibility = h > 0 ? 'visible' : 'hidden'; Y.h = h; }
    });
  }
  dispose() { removeEventListener('resize', this.onResize); this.el.remove(); this.S?.end(); this.S = null; }
}
