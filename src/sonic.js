// Supersonic and heat effects for one aircraft (ours or a remote player's). In C++ (kern/sonic.h), part of the flight's effects and drawn with them: the
// vapour cone in the transonic band, the sonic boom's rings, the plasma sheath at very high Mach, how hot the skin is, where hot air shimmers. Here: the shock diamonds in
// afterburner and rocket flames (meshes hung on the vehicle, drawn with it), and the skin's glow, red -> orange -> white-hot with speed, leading edges first (its paints').
// Visual only: nothing here causes damage.
import * as THREE from 'three';
import { WRAPS } from './materialMerge.js';
import { lookKey, setLook } from './matLook.js';
import { SOLO } from './solo.js';
import { seen } from './flightK.js';
import { noWorld } from './worldK.js';

const OUTS = 18; // (kern/sonic.h Sonic::out)

// Shock diamonds: a row of bright knots inside a flame cone (engine-local, along +Z behind the nozzle), shaped and coloured by the works (kern/build/knots.h) -> { mesh, up: the node it hangs on }, or null
function diamondsIn(built, k) {
  const { shop: { E }, V } = built; E.areset(); const at = E.vehicleKnots(V, k) >>> 0; if (!at) return null; const b = E.memory.buffer, [P, N, ix, nv, ni, up, r, g_, b_] = new Float64Array(b, at, 9), g = new THREE.BufferGeometry(), of = (p) => new THREE.BufferAttribute(new Float32Array(b, p, nv * 3).slice(), 3);
  g.setAttribute('position', of(P)); g.setAttribute('normal', of(N)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, ix, ni).slice(), 1));
  return { mesh: new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g_, b_), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })), up };
}

// Hot-skin glow: patched copy of a lit material. Kinetic heating peaks where the air stagnates, so each fragment gets
// its own temperature: surfaces facing into the airflow (nose cone, rounded wing/tail leading edges, intake lips) run
// near the full skin temperature, the nose region is hottest of all, and the heat falls off along the body and on
// faces turned away from the flow, where the paint stays visible. Colour is a cheap black-body ramp in HDR, so only
// the hottest spots get bright enough to catch the bloom.
export function heatMaterial(mat, U) {
  const m = mat.clone();
  m.userData.heat = true; WRAPS.set(m, { inner: mat, tag: 'heat', U }); // (materialMerge.js: its hook adds only the plane-wide heat uniforms)
  setLook(m, 'skyheat2|' + lookKey(mat), [{ uHeatFwd: U.fwd, uHeatAxis: U.axis, uHeatNose: U.nose, uHeatLen: U.len, uHeatC: U.c, uHeatAmb: U.amb }], { heat: true }, mat.look);
  return m;
}
// How hot a vehicle's skin is, as its paints read it (built.js lays the glow over them all), for three's own drawing of them; the renderer's: kern/vessel.h
export function heatOf() { return { fwd: { value: new THREE.Vector3(0, 0, -1) }, axis: { value: new THREE.Vector3(0, 0, -1) }, nose: { value: new THREE.Vector3() }, len: { value: 1 }, c: { value: 15 }, amb: { value: 15 } }; }

export class SonicFX {
  // fx: the flight's effects, which it is part of (none: a vehicle on show, only its glow and its diamonds)
  constructor(ac, fx = null) {
    this.ac = ac; this.fx = fx; this.p = 0; this.onBoom = null; this.onMilestone = null;
    // its size as designed, about its middle (kern/sonic.h sonicSize): its nose, length, width and height either side
    const K = noWorld(), [minZ, len, span, hgt] = seen(ac, K, (d, n) => { const E = K.E, o = E.halloc(32) >>> 0; E.sonicSize(d, n, ac.radius, o); const s = new Float64Array(E.memory.buffer, o, 4).slice(); E.hfree(o); return s; });
    ac.vessel.len = len; ac.vessel.told(); if (fx?.p) this.p = fx.E.sonicNew(fx.p, minZ, len, span, hgt, ac.mach || 0) >>> 0;
    // shock diamonds in every flame
    this.diamonds = [];
    for (const p of ac.parts) for (const f of ac.built?.of(p.i, SOLO.FLAME) || []) {
      const q = diamondsIn(ac.built, f.k); if (!q) continue; ac.built.hang(q.up, q.mesh, f, ac.parts.indexOf(p)); this.diamonds.push(q.mesh);
    }
  }
  // what it came to: which way the air meets it, how hot it is, how strongly each effect shows (kern/sonic.h Sonic::out)
  get out() { return new Float64Array(this.fx.E.memory.buffer, this.p, OUTS); }
  get live() { return this.p && this.fx.p; }

  // dt: game seconds
  update(dt, { world } = {}) {
    if (!this.live) return; const { ac, fx } = this, W = world?.W, L = world?.smoke?.lit;
    seen(ac, fx.K, (d, n) => fx.E.sonicStep(fx.p, this.p, d, n, dt, ac.root.visible ? 1 : 0, (W?.rain || 0) * 0.3 + (W?.cover || 0) * 0.15, L ? 1 : 0, L?.r || 0, L?.g || 0, L?.b || 0)); seen(ac, noWorld(), (d, n) => noWorld().E.vsAired(ac.vessel.p, d, n, this.p, ac.root.visible ? 1 : 0)); this.shown();
  }
  // what the step came to, on the page's side: a boom's sound (kern/round.h steps it in a flight)
  shown() {
    if (!this.live) return; const { ac, out: o } = this; if (o[11]) this.onBoom?.(ac.x.clone(), ac.v.clone()); if (o[12]) this.onMilestone?.(o[12]);
  }
  boom() { if (!this.live) return; const { ac, fx } = this; seen(ac, fx.K, (d, n) => fx.E.sonicBoom(fx.p, this.p, d, n)); this.onBoom?.(ac.x.clone(), ac.v.clone()); }
  // how strongly the vapour and the plasma show (0: not at all), how many rings there are and how long the last of them has to go (tools)
  look() { const o = this.live ? this.out : new Array(OUTS).fill(0); return { vapour: o[13], plasma: o[14], rings: o[15], left: o[16] }; }

  dispose() {
    for (const d of this.diamonds) { this.ac.built.unhang(d); d.geometry.dispose(); d.material.dispose(); }
    this.ac.vessel.told(undefined, undefined, 2); if (this.live) this.fx.E.sonicEnd(this.fx.p, this.p); this.p = 0;
  }
}
