// src/look.js as it was in JavaScript, for tools/test/fxdraw.js.
// The picture's look this frame, as numbers: the colour grade, the bloom, the sun's flare, a crash's shock, heat shimmer,
// ambient occlusion and sun shafts. main.js sets them each frame; the render core's layers read them (globals.look:
// src/gfx/quality.js gradeOf, src/gfx/layers.js applyPost, src/gfx/layers/flare.js; shock, the shimmer, ao and rays:
// src/gfx/layers/screen.js). Nothing is drawn here.
import * as THREE from 'three';

const u = (value) => ({ value });
export class Look {
  constructor() {
    this.grade = { uniforms: {
      saturation: u(1.12), contrast: u(1.06), warmth: u(0), vignette: u(0.32), grain: u(0.025), film: u(0), shock: u(0), time: u(0),
      sunUV: u(new THREE.Vector2(0.5, 0.5)), sunVis: u(0), sunTint: u(new THREE.Color(1, 0.9, 0.7)), aspect: u(1.6),
      shimSeg: u([0, 1, 2, 3].map(() => new THREE.Vector4())), shimPar: u([0, 1, 2, 3].map(() => new THREE.Vector2())), shimOn: u(0) } };
    this.bloom = { strength: 0.45, threshold: 0.92 };
    this.rays = { uv: new THREE.Vector2(0.5, 0.5), k: 0, tint: new THREE.Color(1, 0.9, 0.75) };
    this.ao = { on: true, radiusK: 0.035, rMin: 0.6, rMax: 14 };
  }
  // once a drawn frame: the clock the grain and the shimmer move by, and the crash shock dying away
  tick(dt) { const g = this.grade.uniforms; g.time.value = (g.time.value + dt) % 100; g.shock.value *= Math.max(0, 1 - dt * 3); }
  look(o) { for (const k in o) if (this.grade.uniforms[k]) this.grade.uniforms[k].value = o[k]; if (o.bloom !== undefined) this.bloom.strength = o.bloom; if (o.threshold !== undefined) this.bloom.threshold = o.threshold; }
  flare(uv, vis, tint, aspect) { const g = this.grade.uniforms; g.sunUV.value.copy(uv); g.sunVis.value = vis; g.sunTint.value.copy(tint); g.aspect.value = aspect; }
  shock(a) { this.grade.uniforms.shock.value = Math.min(1.5, this.grade.uniforms.shock.value + a); }
  // segs: [{ a:[u,v], b:[u,v], r, s }] in screen UV (r in screen heights), at most 4
  shimmer(segs, on = true) {
    const g = this.grade.uniforms; let n = 0;
    if (on && segs) for (const sg of segs) { if (n >= 4) break; if (![...sg.a, ...sg.b, sg.r, sg.s].every(Number.isFinite)) continue; g.shimSeg.value[n].set(sg.a[0], sg.a[1], sg.b[0], sg.b[1]); g.shimPar.value[n].set(sg.r, sg.s); n++; }
    for (let i = n; i < 4; i++) g.shimPar.value[i].set(0, 0);
    g.shimOn.value = n ? 1 : 0;
  }
  // sun shafts: the sun's position in screen UV (may be off screen), strength 0..1, colour
  shafts(uv, k, tint) { this.rays.uv.copy(uv); this.rays.k = k; if (tint) this.rays.tint.copy(tint); }
  // ambient occlusion: the world radius as a share of the distance and its clamp, how far out it reaches (metres)
  ambientOcclusion(o) { Object.assign(this.ao, o, { on: o.on !== false }); }
}
