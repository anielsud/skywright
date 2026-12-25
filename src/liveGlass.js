// The glass screens of a vehicle (kern/build/live.h has their quads), drawn by C++ (kern/screens.h) on a picture a panel, its screens side by side down it, each at its own rate and only
// when what it shows has changed. Here: the picture as the renderer takes it (the rows drawn again: vehicleShow.js Pictures), and what the screens can't see for themselves: the map of the
// ground (maptiles.js, copied in when it changes) and who else is about.
import * as THREE from 'three';
import { REST, liveStats, dialsIn } from './liveDisplays.js';
import { noWorld } from './worldK.js';
import { put } from './worksK.js';

const left = new FinalizationRegistry(({ E, p }) => { if (p) E.panesEnd(p); });
const LOOKS_DOWN = new Set(['fighterMap', 'airlinerND', 'chartBoat', 'chartRoad', 'boatRadar', 'planeMap']), LOOKS_ROUND = new Set(['fighterRadar', 'fighterMap', 'airlinerND', 'boatRadar']); // (those that show the ground, and who's about)
const MAP = { of: null, ver: -1, p: 0, n: 0 }; // (the one map there is: which, and where its copy lies)
function mapIn(E, V) {
  if (MAP.of === V.c && MAP.ver === V.ver) return MAP.p; const n = V.c.width; if (n !== MAP.n) { if (MAP.p) E.hfree(MAP.p); MAP.p = E.halloc(n * n * 4) >>> 0; MAP.n = n; }
  const d = V.c.getContext('2d').getImageData(0, 0, n, n).data; new Uint8Array(E.memory.buffer, MAP.p, d.length).set(d); MAP.of = V.c; MAP.ver = V.ver; return MAP.p;
}
const letters = new TextEncoder(), hue = new THREE.Color();
// everyone about: the traffic's plane and helicopter, and the other players wherever they are and whatever they're in; rows of kern/screens.h Seen, and their names
export function about(env) {
  const D = [], N = [], tr = env?.traffic, one = (p, kind, ground = 0, col = 0, name = '') => { const b = letters.encode(name); D.push(p.x, p.y, p.z, kind, ground, col, N.length, b.length); N.push(...b); };
  if (tr?.pattern) one(tr.pattern.pos, 0); if (tr?.heli) one(tr.heli.pos, 1);
  for (const p of env?.net?.players?.values?.() || []) { const a = p.remote?.ac; if (a && !a.dead) one(a.x, 2, a.isCar || a.isBoat || a.onGround ? 1 : 0, hue.set(p.color || '#ffd23a').getHex(), p.name || 'Player'); }
  return { D, N };
}

export class Glass {
  // panel k of vehicle V; null: it has no screens. pics: the pictures by number (paints.js), where its own goes
  static of(E, V, k, words, pics) {
    E.areset(); const p = E.liveGlass(V, k) >>> 0; if (!p) return null; const [pic, w, h, n] = new Float64Array(E.memory.buffer, p, 4), D = new Float64Array(E.memory.buffer, p + 32, n * 6);
    const G = new Glass(pic, w, h, Array.from({ length: n }, (_, i) => { const [draw, key, px, py, y, hz] = D.subarray(i * 6); return { draw: words[draw], key: key > 0 ? words[key] : '', px, py, y, hz }; })); pics[pic] = G.tex; return G;
  }
  // screens: of each what draws it, what says it has changed ('': always drawn again), how wide and tall (pixels), how far down, how often a second
  constructor(pic, w, h, screens, E = noWorld().E) {
    E.areset(); this.pic = pic; this.screens = screens; this.E = E; this.own = { E, p: E.panesNew(w, h, screens.length, put(E, letters.encode(screens.map((s) => `${s.draw}\0${s.key}\0`).join(''))), put(E, Float64Array.from(screens.flatMap((s) => [s.px, s.py, s.y, s.hz])))) >>> 0 };
    if (!this.own.p) throw new Error(`screens: ${screens.map((s) => `${s.draw} ${s.key}`)}`); left.register(this, this.own, this.own); const at = E.panesPicture(this.own.p) >>> 0; this.down = screens.some((s) => LOOKS_DOWN.has(s.draw)); this.round = screens.some((s) => LOOKS_ROUND.has(s.draw)); this.afloat = screens.some((s) => s.draw === 'chartBoat');
    const t = (this.tex = new THREE.DataTexture(null, w, h)); t.image = { width: w, height: h, get data() { return new Uint8Array(E.memory.buffer, at, w * h * 4); } }; /* (as it is now: the memory may have grown) */
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.userData.rects = []; /* (what's been drawn since the renderer last took it) */ this.update(REST, 0); t.userData.rects.length = 0; t.needsUpdate = true;
  }
  // those due, a frame on
  update(S, dt) {
    const { E, own } = this; if (!own.p) return; E.areset(); const env = S.env, W = env?.world, V = this.down && W?.mapTiles?.view?.(S.x, S.z), map = V ? mapIn(E, V) : 0, who = this.round ? about(env) : { D: [], N: [] }, a = E.aalloc(56) >>> 0, deep = this.afloat && W ? W.waterLevel - W.heightAt(S.x, S.z) : NaN;
    const dials = dialsIn(E, S), D = put(E, Float64Array.from(who.D)), N = put(E, Uint8Array.from(who.N)), out = E.aalloc(this.screens.length * 4 + 4) >>> 0, B = E.memory.buffer; new Int32Array(B, a, 3).set([map, V ? V.c.width : 0, who.D.length / 8]); new Float64Array(B, a + 16, 4).set([V ? V.x0 : 0, V ? V.z0 : 0, V ? V.span : 0, deep]); new Uint32Array(B, a + 48, 2).set([D, N]);
    const n = E.panesStep(own.p, dials, a, dt, liveStats.rate, out); if (!n) return; const { width } = this.tex.image; for (const k of new Int32Array(E.memory.buffer, out, n)) { const s = this.screens[k]; this.tex.userData.rects.push([0, s.y, width, s.py]); liveStats.bytes += width * s.py * 4; liveStats.uploads++; } this.tex.needsUpdate = true;
  }
  end() { left.unregister(this.own); if (this.own.p) this.E.panesEnd(this.own.p); this.own.p = 0; this.tex.dispose(); }
}
