// The glass screens of a vehicle built in compiled code (kern/build/live.h has their quads): the canvas each panel's screens share, side by side down it, drawn
// here by liveScreens.js, each at its own rate and only when what it shows has changed.
import * as THREE from 'three';
import * as SCREENS from './liveScreens.js';
import { REST, liveStats } from './liveDisplays.js';

export class Glass {
  // panel k of vehicle V; null: it has no screens. pics: the pictures by number (paints.js), where its own goes
  static of(E, V, k, words, pics) { E.areset(); const p = E.liveGlass(V, k) >>> 0; if (!p) return null; const [pic, w, h, n] = new Float64Array(E.memory.buffer, p, 4), D = new Float64Array(E.memory.buffer, p + 32, n * 6), L = Array.from({ length: n }, (_, i) => { const [draw, key, px, py, y, hz] = D.subarray(i * 6); return { draw: SCREENS[words[draw]], key: key > 0 ? SCREENS[words[key]] : null, px, py, y, hz, t: 0, last: undefined }; }); const G = new Glass(pic, w, h, L); pics[pic] = G.tex; return G; }
  constructor(pic, w, h, screens) {
    this.pic = pic; this.screens = screens; const c = (this.canvas = document.createElement('canvas')); c.width = w; c.height = h; this.ctx = c.getContext('2d');
    const t = (this.tex = new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.flipY = false; t.userData.rects = []; /* (what's been drawn since the renderer last took it) */ for (const s of screens) this.draw(s, REST); t.needsUpdate = true; // (not flipped: a screen's rows go up as they are)
  }
  draw(s, S) { const c = this.ctx; c.save(); c.beginPath(); c.rect(0, s.y, s.px, s.py); c.clip(); c.translate(0, s.y); s.draw(c, S, s.px, s.py); c.restore(); }
  // those due, a frame on
  update(S, dt) { let any = false; for (const s of this.screens) { s.t += dt; if (s.t < 1 / (s.hz * liveStats.rate)) continue; s.t = 0; if (s.key) { const k = s.key(S); if (k === s.last) continue; s.last = k; } this.draw(s, S); this.tex.userData.rects.push([0, s.y, s.px, s.py]); any = true; } if (any) { this.tex.needsUpdate = true; liveStats.bytes += this.canvas.width * this.canvas.height * 4; liveStats.uploads++; } }
  end() { this.tex.dispose(); }
}
