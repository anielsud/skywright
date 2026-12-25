// Supersonic and heat effects for one aircraft (ours or a remote player's). In C++ (kern/sonic.h), part of the flight's effects and drawn with them: the
// vapour cone in the transonic band, the sonic boom's rings, the plasma sheath at very high Mach, how hot the skin is, where hot air shimmers. Here: the shock diamonds in
// afterburner and rocket flames (meshes hung on the vehicle, drawn with it), and the skin's glow, red -> orange -> white-hot with speed, leading edges first (its paints').
// Visual only: nothing here causes damage.
import * as THREE from 'three';
import { WRAPS } from './materialMerge.js';
import { mergeGeometries } from './shapes.js';
import { clamp } from './noise.js';
import { lookKey, setLook } from './matLook.js';
import { SOLO } from './solo.js';
import { seen } from './flightK.js';

const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const OUTS = 17; // (kern/sonic.h Sonic::out)

// Shock diamonds: a row of bright knots inside a flame cone (engine-local, along +Z behind the nozzle).
function diamondGeometry({ radius: rc, height: h, z }) {
  const z0 = z - h / 2;
  const parts = [];
  for (let k = 0; k < 5; k++) {
    const s = rc * (0.78 - 0.1 * k), g = new THREE.SphereGeometry(1, 12, 6);
    g.scale(s, s, s * 0.55); g.translate(0, 0, z0 + h * (0.1 + 0.17 * k)); parts.push(g); // flattened "Mach disks"
  }
  const m = mergeGeometries(parts); parts.forEach((g) => g.dispose()); return m;
}
const diamondMat = () => new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.5, 2.2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });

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
// How hot a vehicle's skin is, as its paints read it (built.js lays the glow over them all): one set of numbers for the whole of it
export function heatOf(ac) { return { fwd: { value: new THREE.Vector3(0, 0, -1) }, axis: { value: new THREE.Vector3(0, 0, -1) }, nose: { value: new THREE.Vector3() }, len: { value: ac.radius * 2 }, c: { value: 15 }, amb: { value: 15 } }; }

export class SonicFX {
  // fx: the flight's effects, which it is part of (none: a vehicle on show, only its glow and its diamonds)
  constructor(ac, fx = null) {
    this.ac = ac; this.fx = fx; this.p = 0; this.onBoom = null; this.onMilestone = null;
    // body-frame extent (relative to the centre of mass)
    const { min, max } = ac.extent(false, true), c = ac.com, none = !(min.z <= max.z), minZ = none ? -ac.radius : min.z - c.z, maxZ = none ? ac.radius : max.z - c.z, reach = (k) => (none ? 0.5 : Math.max(0.5, c[k] - min[k], max[k] - c[k]));
    this.U = ac.heat; const len = (this.U.len.value = Math.max(2, maxZ - minZ)); if (fx?.p) this.p = fx.E.sonicNew(fx.p, minZ, len, reach('x'), reach('y'), ac.mach || 0) >>> 0;
    // shock diamonds in every flame
    this.diamonds = [];
    for (const p of ac.parts) for (const f of ac.built?.of(p.i, SOLO.FLAME) || []) {
      const cone = f.cone(); if (!cone) continue; const d = new THREE.Mesh(diamondGeometry(cone), diamondMat()); d.visible = false; d.frustumCulled = false;
      ac.built.hang(f.up, d); this.diamonds.push({ p, d, f });
    }
  }
  // what it came to: which way the air meets it, how hot it is, how strongly each effect shows (kern/sonic.h Sonic::out)
  get out() { return new Float64Array(this.fx.E.memory.buffer, this.p, OUTS); }
  get live() { return this.p && this.fx.p; }

  // dt: game seconds
  update(dt, { world } = {}) {
    if (!this.live) return; const { ac, fx } = this, W = world?.W, L = world?.smoke?.lit;
    seen(ac, fx.K, (d, n) => fx.E.sonicStep(fx.p, this.p, d, n, dt, ac.root.visible ? 1 : 0, (W?.rain || 0) * 0.3 + (W?.cover || 0) * 0.15, L ? 1 : 0, L?.r || 0, L?.g || 0, L?.b || 0)); this.shown();
  }
  // what the step came to, on the page's side: the vehicle's glow, its flames' diamonds, a boom's sound (kern/round.h steps it in a flight)
  shown() {
    if (!this.live) return; const { ac } = this, U = this.U, dead = ac.dead || !ac.root.visible;
    const o = this.out, boom = o[11], mile = o[12], M = dead ? 0 : ac.mach || 0; U.fwd.value.set(o[0], o[1], o[2]); U.axis.value.set(o[3], o[4], o[5]); U.nose.value.set(o[6], o[7], o[8]); U.c.value = o[9]; U.amb.value = o[10];
    for (const { p, d, f } of this.diamonds) {
      const on = p.alive && !dead && f.seen ? f.clear : 0, k = on * (0.45 + 0.55 * smooth(0.6, 1.4, M)) * (0.85 + Math.random() * 0.3);
      d.visible = k > 0.03; d.material.opacity = Math.min(1, k * 1.2);
    }
    if (boom) this.onBoom?.(ac.x.clone(), ac.v.clone()); if (mile) this.onMilestone?.(mile);
  }
  boom() { if (!this.live) return; const { ac, fx } = this; seen(ac, fx.K, (d, n) => fx.E.sonicBoom(fx.p, this.p, d, n)); this.onBoom?.(ac.x.clone(), ac.v.clone()); }
  // how strongly the vapour and the plasma show (0: not at all), how many rings there are and how long the last of them has to go (tools)
  look() { const o = this.live ? this.out : new Array(OUTS).fill(0); return { vapour: o[13], plasma: o[14], rings: o[15], left: o[16] }; }

  dispose() {
    for (const { d } of this.diamonds) { this.ac.built.unhang(d); d.geometry.dispose(); d.material.dispose(); }
    if (this.live) this.fx.E.sonicEnd(this.fx.p, this.p); this.p = 0;
  }
}
