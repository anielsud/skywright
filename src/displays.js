// The live displays of the vehicle you fly (kern/displays.h): its needles, screens and head-up display follow it in the frame's own call (roundK.js see), while the camera is in the
// cockpit. Here: what of them the page has to say first (the map, who else is flying), and which parts of their pictures the renderer must take again.
import * as THREE from 'three';
import { MOTORS } from './motorSound.js';
import { noWorld, ASK } from './worldK.js';
import { putIn } from './kernMod.js';
import { REST, dialsIn } from './liveDisplays.js';
import { watched } from './liveHud.js';
import { SOLO } from './solo.js';

const STALLWARN = 1, METRIC = 2, ROUND = 1, DOWN = 2; // (cockpit.h Dials; displays.h Displays: what its screens show)
const NEEDLES = Object.keys(REST).length, letters = new TextEncoder(), hue = new THREE.Color();
const left = new FinalizationRegistry(({ E, p }) => { if (p) E.dsEnd(p); });
const MAP = { of: null, ver: -1, p: 0, n: 0 }; // (the one map there is: which, and where its copy lies when the ground's module has a memory of its own)
function mapIn(E, V) {
  const { px, n } = V; if (px.buffer === E.memory.buffer) return px.byteOffset; if (MAP.of === V.c && MAP.ver === V.ver) return MAP.p;
  if (n !== MAP.n) { if (MAP.p) E.hfree(MAP.p); MAP.p = E.halloc(n * n * 4) >>> 0; MAP.n = n; } new Uint8Array(E.memory.buffer, MAP.p, n * n * 4).set(px); MAP.of = V.c; MAP.ver = V.ver; return MAP.p;
}
export class Displays {
  // null: it has none
  static of(ac, world) { return ac.built?.hasLive ? new Displays(ac, world) : null; }
  constructor(ac, world) {
    const B = ac.built, { E } = noWorld(), kinds = Int8Array.from(ac.parts.filter((p) => p.engine), (p) => MOTORS.indexOf(p.engine.sound)); E.areset(); this.E = E; this.world = world; this.glasses = B.panels; this.huds = B.solos.filter((q) => q.what === SOLO.HUD).map((q) => q.mesh);
    const own = (this.own = { E, p: E.dsNew(putIn(E, kinds, E.aalloc), kinds.length, world?.loc?.north || 0) >>> 0 }); this.p = own.p; left.register(this, own, own); dialsIn(E, REST, this.p); this.looks = 0;
    const add = (n) => { if (n < 0) throw new Error('displays: more of them than there is room for'); this.looks = n; }; for (const g of this.glasses) add(E.dsGlass(this.p, g.own.p)); for (const h of this.huds) add(E.dsHud(this.p, h.numbers.p));
    this.live = (dials, dt) => B.shop.live(B.V, new Float64Array(E.memory.buffer, dials, NEEDLES), dt);
  }
  // before a frame seen from the cockpit, the vehicle at x, z. rate: how fast the screens are drawn (1: as they were made to); warns: it says when it stalls; metric; players: the others flying (net.js)
  before(x, z, { rate = 1, warns = true, metric = false, players = null } = {}) {
    const { E, p, looks } = this; ASK.live = this.live; const V = looks & DOWN ? this.world?.mapTiles?.view(x, z) : null, map = V ? mapIn(E, V) : 0; let n = 0;
    if (looks & ROUND && players?.size) {
      const L = []; let m = 0; for (const q of players.values()) { const a = q.remote?.ac; if (a && !a.dead) { const b = letters.encode(q.name || 'Player'); L.push([a.x.x, a.x.y, a.x.z, 2, a.isCar || a.isBoat || a.onGround ? 1 : 0, hue.set(q.color || '#ffd23a').getHex(), m, b.length, b]); m += b.length; } }
      n = L.length; const at = E.dsPlayers(p, n, m) >>> 0, names = E.dsAt(p, 4) >>> 0, D = new Float64Array(E.memory.buffer, at, n * 8), N = new Uint8Array(E.memory.buffer, names, m); L.forEach((r, k) => { D.set(r.slice(0, 8), k * 8); N.set(r[8], r[6]); });
    }
    new Float64Array(E.memory.buffer, E.dsAt(p, 0) >>> 0, 8).set([rate, (warns ? STALLWARN : 0) | (metric ? METRIC : 0), map, V ? V.n : 0, V ? V.x0 : 0, V ? V.z0 : 0, V ? V.span : 0, n]);
  }
  // after it: what was drawn again, for the renderer
  after() {
    const { E, p } = this, b = E.memory.buffer, n = new Int32Array(b, E.dsAt(p, 3) >>> 0, 1)[0];
    if (n) { const L = new Int32Array(b, E.dsAt(p, 2) >>> 0, n * 5); for (let k = 0; k < n; k++) { const [of, ...r] = L.subarray(k * 5, k * 5 + 5); if (of >= 0) this.glasses[of].drew(r); else this.huds[-1 - of].drew(r); } }
    if (this.huds.length) { const S = new Float64Array(b, E.dsAt(p, 1) >>> 0, 4); for (const h of this.huds) h.says.set(S); watched(this.huds.at(-1)); }
  }
  end() { if (ASK.live === this.live) ASK.live = null; left.unregister(this.own); if (this.p) this.E.dsEnd(this.p); this.p = this.own.p = 0; }
}
