// The glass screens of a vehicle (kern/build/live.h has their quads), drawn by C++ (kern/screens.h) on a picture a panel, its screens side by side down it, each at its own rate and only
// when what it shows has changed (kern/displays.h). Here: the picture as the renderer takes it (the rows drawn again: vehicleShow.js Album).
import * as THREE from 'three';
import { REST, dialsIn } from './liveDisplays.js';
import { noWorld } from './worldK.js';
import { put } from './worksK.js';

const left = new FinalizationRegistry(({ E, p }) => { if (p) E.panesEnd(p); });
const letters = new TextEncoder();

export class Glass {
  // panel k of vehicle V; null: it has no screens. paints: the pictures by number (paints.js), where its own goes
  static of(E, V, k, words, paints) {
    E.areset(); const p = E.liveGlass(V, k) >>> 0; if (!p) return null; const [pic, w, h, n] = new Float64Array(E.memory.buffer, p, 4), D = new Float64Array(E.memory.buffer, p + 32, n * 6);
    const G = new Glass(pic, w, h, Array.from({ length: n }, (_, i) => { const [draw, key, px, py, y, hz] = D.subarray(i * 6); return { draw: words[draw], key: key > 0 ? words[key] : '', px, py, y, hz }; })); paints.is(pic, G.tex); return G;
  }
  // screens: of each what draws it, what says it has changed ('': always drawn again), how wide and tall (pixels), how far down, how often a second
  constructor(pic, w, h, screens, E = noWorld().E) {
    E.areset(); this.pic = pic; this.screens = screens; this.E = E; this.own = { E, p: E.panesNew(w, h, screens.length, put(E, letters.encode(screens.map((s) => `${s.draw}\0${s.key}\0`).join(''))), put(E, Float64Array.from(screens.flatMap((s) => [s.px, s.py, s.y, s.hz])))) >>> 0 };
    if (!this.own.p) throw new Error(`screens: ${screens.map((s) => `${s.draw} ${s.key}`)}`); left.register(this, this.own, this.own); const at = E.panesPicture(this.own.p) >>> 0; E.panesRest(this.own.p, dialsIn(E, REST));
    const t = (this.tex = new THREE.DataTexture(null, w, h)); t.image = { width: w, height: h, get data() { return new Uint8Array(E.memory.buffer, at, w * h * 4); } }; /* (as it is now: the memory may have grown) */
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.userData.rects = []; /* (what's been drawn since the renderer last took it) */ t.needsUpdate = true;
  }
  // part of it has been drawn again: [x, y, wide, high] (displays.js)
  drew(r) { this.tex.userData.rects.push(r); this.tex.needsUpdate = true; }
  end() { left.unregister(this.own); if (this.own.p) this.E.panesEnd(this.own.p); this.own.p = 0; this.tex.dispose(); }
}
