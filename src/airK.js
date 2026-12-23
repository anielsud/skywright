// The air of a frame: its light, haze and sky as the materials take them, made in the game's module (kern/air.h). Here: the
// World's numbers put in (once a frame, by whichever layer comes first: World.applyLighting's and update's, the sky's fitted
// curves, quality.js's looks), and what was made of them handed on as the core's finished records. A reader is a look: a material
// instance's parameters, each a cell of what the module makes (its AIR_OUT) or one of the instance's own numbers; it is sent what
// differs from what it has. Readers: layers/frameGlobals.js, sky.js, water.js, and through layers/liteFog.js clouds, rain and falls.
import { noWorld } from './worldK.js';
import { putIn } from './kernMod.js';
import { FOG, FOG_RING, LITE_SPACE, LEAN_U } from './shaders.js';
import { PLANET } from './sky.js';
import { MOON_U } from './moon.js';
import { HDR, SHADE, LOOK, GROUND_LOOK } from './gfx/quality.js';
import { PARAM, PARAM_WORDS } from './gfx/gfx.js';

// what the ground photos' white balance (satWB) is multiplied by above Low: the sky's light is toned there (quality.js GROUND_LOOK hemi, env: a strong blue,
// the only light in shade, where a street's is a cool grey: its colour is drawn in at the same luminance), and the photo must be divided by the light as drawn
export const wbK = [1, 1, 1];
const lit = (L) => { if (!L) return 0; for (let o = L; o; o = o.parent) if (o.visible === false) return 0; return 1; };
const cells = (s) => { const m = new Map(); let k = 0; for (const x of s.trim().split(' ')) { const [n, w] = x.split(':'); m.set(n, [k, +w]); k += +w; } m.size_ = k; return m; };

class AirK {
  constructor() {
    const E = (this.E = noWorld().E); this.p = E.airNew() >>> 0; this.i = E.airIn(this.p) >>> 0; this.w = E.airWb(this.p) >>> 0; this.O = E.answer() >>> 0; this.n = -1; this.flight = null; this.up = 0; this.buf = null;
    const b = new Uint8Array(E.memory.buffer), a = E.anames() >>> 0; let e = a; while (b[e]) e++; const [i, o] = new TextDecoder().decode(b.slice(a, e)).split('|'); this.ins = cells(i); this.outs = cells(o);
  }
  get heap() { const b = this.E.memory.buffer; if (b !== this.buf) { this.buf = b; this.I = new Float64Array(b, this.i, this.ins.size_); this.WB = new Float64Array(b, this.w, 3); this.o = new Float64Array(b, this.O, 8); } return this; }
  // this frame's (n: its number), made for the first layer that asks. 0: the sky from the ground, 1: from high up, 2: and the land melting into the planet
  step(flight, scene, camera, n) {
    if (n === this.n && this.flight?.deref() === flight) return this.up; this.n = n; if (this.flight?.deref() !== flight) this.flight = flight ? new WeakRef(flight) : null; /* (weak: this outlives every flight, and one holds its World) */ const W = flight?.world, U = W?.sky?.material.uniforms, I = this.heap.I; let k = 0;
    const v = (h) => { const q = h.value; I[k++] = q.x; I[k++] = q.y; I[k++] = q.z; }, c = (q) => { I[k++] = q.r; I[k++] = q.g; I[k++] = q.b; }, f = scene?.fog, G = FOG, R = FOG_RING, Q = LITE_SPACE, S = W?.sun, H = W?.hemi, M = MOON_U, L = LEAN_U;
    if (!W || !U || !S || !H) return (this.up = 0);
    c(f ? f.color : BLACK); I[k++] = f?.near ?? 0; I[k++] = f?.far ?? 1; I[k++] = f ? 1 : 0; I[k++] = f && (f.isFogLite || f.near == null) ? 1 : 0; I[k++] = G.fogLite.value; I[k++] = G.fogSkyMix.value; v(G.fogExt); I[k++] = G.fogEnd.value; c(G.fogSunColor.value); v(G.fogSunDir); I[k++] = G.fogFalloff.value; I[k++] = G.fogBase.value; I[k++] = G.fogLin.value; I[k++] = G.fogSpace.value;
    c(R.a); c(R.b); c(R.k); c(R.p); c(R.z); c(Q.a); c(Q.b); c(Q.k); c(Q.p); I[k++] = Q.tau; I[k++] = Q.alt;
    I[k++] = lit(S); c(S.color); I[k++] = S.intensity; I[k++] = W.lightDir.x; I[k++] = W.lightDir.y; I[k++] = W.lightDir.z; I[k++] = W.sunDir.y; I[k++] = W.sunElev; I[k++] = lit(H); c(H.color); c(H.groundColor); I[k++] = H.intensity; I[k++] = H.position.x; I[k++] = H.position.y; I[k++] = H.position.z;
    c(G.envLiteHz.value); c(G.envLiteZen.value); c(G.envLiteGnd.value); I[k++] = G.envLiteK.value; { const q = L.uLeanSky.value; I[k++] = q.x ?? q.r; I[k++] = q.y ?? q.g; I[k++] = q.z ?? q.b; } v(L.uLeanK); I[k++] = L.uLeanK.value.w; I[k++] = W.renderer?.toneMappingExposure ?? 1;
    I[k++] = HDR.on ? 1 : 0; I[k++] = HDR.gain; I[k++] = HDR.threshold; I[k++] = LOOK.on ? 1 : 0; I[k++] = LOOK.env; I[k++] = LOOK.k; I[k++] = LOOK.glass; I[k++] = LOOK.sheen; I[k++] = SHADE.on ? 1 : 0; I[k++] = SHADE.fill; I[k++] = GROUND_LOOK.hemi; I[k++] = GROUND_LOOK.env;
    v(U.sunDir); c(U.sunDisc.value); I[k++] = U.stars.value; I[k++] = U.grey.value; c(U.greyCol.value); I[k++] = U.space.value; v(M.moonDir); v(M.moonLit); c(M.moonCol.value); c(M.moonGlow.value); c(M.moonSky.value); I[k++] = M.moonR.value;
    { const e = PLANET.toEcef.value.elements; for (let j = 0; j < 9; j++) I[k++] = e[j]; } I[k++] = PLANET.cloudCov.value; c(PLANET.sunLight.value); c(PLANET.planetAmb.value);
    I[k++] = camera.position.x; I[k++] = camera.position.y; I[k++] = camera.position.z; { const p = camera.projectionMatrix.elements, w = camera.matrixWorldInverse.elements; for (let j = 0; j < 16; j++) { I[k + j] = p[j]; I[k + 16 + j] = w[j]; } k += 32; }
    I[k++] = W.crowd?.on ? W.crowd.t : 0; I[k++] = U.uTime.value; I[k++] = G.uTime.value; v(PLANET.planetCam); I[k++] = PLANET.planetC.value; I[k++] = PLANET.cloudOff.value.x; I[k++] = PLANET.cloudOff.value.y;
    if (k !== this.ins.size_) throw new Error(`air: ${k} numbers put in, not ${this.ins.size_}`);
    this.up = this.E.airStep(this.p); const w = this.heap.WB; wbK[0] = w[0]; wbK[1] = w[1]; wbK[2] = w[2]; return this.up;
  }
  // list: [[the parameter, its type, where from: a cell's name (the parameter's own if left out), or a number: which of the instance's own numbers]]
  look(g, mi, list, own = 0) {
    const E = this.E, ids = g.paramIds(mi, list.map((e) => e[0])), d = new Int32Array(list.length * 4);
    list.forEach(([name, type, from = name], i) => { const t = PARAM[type], c = typeof from === 'number' ? ~from : this.outs.get(from)?.[0]; if (c === undefined) throw new Error('air: no ' + from); d.set([ids[i], t, PARAM_WORDS[t], c], i * 4); });
    const q = putIn(E, d), p = E.lookNew(mi, q, list.length, own) >>> 0; E.hfree(q); return { p, own: E.lookOwn(p) >>> 0, n: own, buf: null, f: null };
  }
  // a look's own numbers, to write
  own(l) { const b = this.E.memory.buffer; if (l.buf !== b) { l.buf = b; l.f = new Float32Array(b, l.own, l.n); } return l.f; }
  free(l) { if (l?.p) this.E.hfree(l.p); if (l) l.p = 0; }
  begin() { this.E.airBegin(this.p); }
  add(l) { this.E.lookSend(this.p, l.p); }
  end(g) { const q = this.E.airTape(this.p) >>> 0, o = this.heap.o; if (o[1]) g.records(this.E.memory.buffer, q, o[0], o[1]); return o[1]; }
  send(g, l) { this.begin(); this.add(l); return this.end(g); }
  // the frame-wide slots (fresh: the core has none of them yet)
  slots(g, fresh) { this.begin(); this.E.airSlots(this.p, fresh ? 1 : 0); return this.end(g); }
  // what was made (tools, tests): a cell's numbers
  cell(name) { const [k, n] = this.outs.get(name), at = this.E.airIn(this.p) + this.ins.size_ * 16; return new Float32Array(this.E.memory.buffer, at + k * 4, n); }
}
const BLACK = { r: 0, g: 0, b: 0 };
let one = null;
export const air = () => (one ||= new AirK()); // (it lives as long as the page, in the module no World is in)
