// Who is aboard a vehicle and at its controls, and how much of it shows from how far: its small pieces go beyond a distance (built.js: rows of the renderer's table), its people too, and they are
// posed no more often than anyone could tell. What they feel, when they are posed and how: kern/aboard.h, in the flight's module, on the people's own (kern/folk/rig.h). How light each is drawn:
// kern/folk/show.h, by its size on the screen. Here: who sits where, told once, and the camera each drawn frame.
import { noWorld } from '../../../../src/worldK.js';
import { seen } from './flightK.js';

// The view they are judged against (main.js, each frame): the drawing buffer's height in pixels and the quality tier.
const VIEW = { h: 800, low: false }, LOOK = 41, SEAT = 25, ROW = 14; // (aboard.h Look, Seat, abCrew)
export function setCrewView(h, tier) { VIEW.h = h || 800; VIEW.low = tier === 'low'; }
// how many pixels a metre is, a metre off, in this camera; how many of them a lighter figure's surface may be out by
export const pixels = (camera) => VIEW.h * (camera.zoom || 1) / (2 * Math.tan(camera.fov * Math.PI / 360));
export const crewPx = () => (VIEW.low ? 1.5 : 1);
// the specific force on a vehicle, as its people feel it (the world's axes, in g), { x, y, z }; null: nobody has worked it out
export const feltIn = (ac) => ac.built?.aboard?.felt ?? null;
const spent = new FinalizationRegistry(({ E, p }) => E.abEnd(p));
export class Aboard {
  // built: the vehicle; radius: half its box's diagonal
  constructor(built, radius) { this.built = built; this.on = true; this.flown = false; /* (posed by the flight's own frame: roundK.js) */ this.seat = null; const E = (this.E = noWorld().E); this.p = E.abNew(40 + radius * 1.2, radius) >>> 0; spent.register(this, { E, p: this.p }, this); }
  view(what, n) { return new Float64Array(this.E.memory.buffer, this.E.abAt(this.p, what) >>> 0, n); }
  // what it's drawn by (craftV.js): where each of its people sits, and where a rider's grips are
  by(craft) {
    const { E, built: B } = this, at = (k) => craft.map[k] ?? -1; if (!craft.C) return; const D = B.crew.flatMap((c) => [c.who.p, at(c.node), +(c.ctl === 'bars'), c.grips.length, ...[0, 1].flatMap((i) => { const g = c.grips[i]; return g ? [at(g.node), at(B.tops[B.parts[g.node]]), ...g.p.toArray()] : [-1, -1, 0, 0, 0]; })]);
    const p = E.halloc(D.length * 8 + 8) >>> 0; new Float64Array(E.memory.buffer, p, D.length).set(D); E.abCrew(this.p, craft.C, p, D.length / ROW); E.hfree(p);
  }
  // someone out of it, or back (Built.place shows whoever isn't hidden)
  hide(c, hidden) { c.hidden = hidden; this.E.abHide(this.p, this.built.crew.indexOf(c), hidden ? 1 : 0); }
  // pose: its people posed less often far away, not at all unseen; own: the player's vehicle, whose people are whole in its cockpit views
  crewDetail({ pose = true, own = false } = {}) { this.own = own; this.E.abHow(this.p, pose ? 1 : 0, own ? 1 : 0); }
  // the seat looked out of (stations.js), for the camera to be where its sitter's eyes are
  from(st) {
    if (this.seat === st) return; this.seat = st; const who = st.live ? this.built.crew.findIndex((c) => c.who === st.rig) : -1, r = st.eyeRest;
    this.view(1, SEAT).set([who, +!!st.bike, ...st.eye.toArray(), ...(r ? r.toArray() : [0, 0, 0]), Math.min(0.05 * (st.s || 1), 0.4 * (st.clear ?? st.clear0 ?? 0.05)), ...(st.live ? st.live.elements : new Array(16).fill(0))]);
  }
  get felt() { const p = this.E.abAt(this.p, 2) >>> 0, f = p && new Float64Array(this.E.memory.buffer, p, 3); return f ? { x: f[0], y: f[1], z: f[2] } : null; }
  // a visual frame on (once the pieces they hold are where they should be), ac: whose numbers it flies by -> any of them moving
  pose(ac, dt) {
    if (this.flown || !this.built.craft.C) return false; const { E, p } = this; if (ac.counts) { let r; seen(ac, noWorld(), (d, n) => { r = E.abPose(p, d, n, ac.crewSteer ?? 0, dt); }); return !!r; }
    E.areset(); const c = ac.ctl, a = E.aalloc(21 * 8) >>> 0; new Float64Array(E.memory.buffer, a, 21).set([c.pitch || 0, c.roll || 0, c.yaw || 0, c.throttle ?? 0.4, ac.crewSteer || 0, ...this.built.root.matrixWorld.elements]); return !!E.abStand(p, a, a + 40, dt); // (the hangar's control check: standing still)
  }
  // its people as they sit, roughly (their lightest level): [{ p: 9 numbers a triangle }] in the world, for a shadow on the floor
  *shapes() { this.built.root.updateMatrixWorld(true); for (const c of this.built.crew) if (this.on && c.root.visible) yield { p: c.who.triangles(4, c.root.matrixWorld) }; }
  // a frame drawn: what shows from here
  update(camera) {
    const p = camera.position, L = this.view(0, LOOK), e = this.built.root.matrixWorld.elements; L.set([+!!camera.isPerspectiveCamera, p.x, p.y, p.z, camera.zoom || 0, camera.fov || 0, VIEW.h, +VIEW.low, +!!camera.userData.cockpit]); L.set(camera.projectionMatrix.elements, 9); L.set(camera.matrixWorldInverse.elements, 25);
    const on = !!this.E.abNear(this.p, e[12], e[13], e[14]); if (on !== this.on) { this.on = on; this.built.craft.near(on); for (const q of this.built.solos) if (q.near) q.seen = on; }
  }
  // its people for the screen (crew.js Shown), once update() has run
  people(camera, shown) { for (let o = this.built.root; shown && o; o = o.parent) shown = o.visible; const all = this.own && !!camera.userData.cockpit; return this.built.crew.map((c) => ({ crew: c.who, on: shown && this.on && c.root.visible, all })); }
  end() { if (!this.p) return; spent.unregister(this); this.E.abEnd(this.p); this.p = 0; }
}
