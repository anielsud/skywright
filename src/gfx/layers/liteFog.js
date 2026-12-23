// The haze (shaders.js FOG_LITE: FogLite's fogLiteV) as the owned materials' fog parameters (gfx/materials/params/fog.params,
// include/fog_vertex.glsl) for the instances that don't take it from the frame-wide slots: the water's, the clouds', the rain's
// and snow's, the streams' and falls'. Its sums are the game's module's (kern/air.h, src/airK.js): each instance is sent what differs.
import { air } from '../../airK.js';

export const HAZE = [['fogLin', 'float4'], ['fogMode', 'float4'], ['fogSun', 'float4'], ...['fogLA', 'fogLB', 'fogLC', 'fogLP', 'fogLZ', 'fogLExt', 'fogLGlow'].map((k) => [k, 'float3']), ['fogLSF', 'float4'], ['fogLH', 'float4']];
// a layer's instances with the haze: look(mi) as each is made, step(ctx, frame) each frame it is drawn, end() as the layer goes
export class Hazed {
  constructor(g, ...mis) { this.g = g; this.A = air(); this.L = mis.map((mi) => this.A.look(g, mi, HAZE)); }
  step(ctx, { camera, n }) { const A = this.A; A.step(ctx.flight, ctx.scene, camera, n); A.begin(); for (const l of this.L) A.add(l); A.end(this.g); }
  end() { for (const l of this.L) this.A.free(l); this.L = []; }
}

// a layer's parameter setter that sends a value only when it changed (per material instance and name; one per layer
// context, so a recycled instance id never inherits another layer's values): most of these values change only with the
// light or the weather, and were ~10-25 records a frame per instance (#642 sweep)
export function cachedParams(g) {
  const seen = new Map();
  return (mi, name, type, v) => {
    let c = seen.get(mi); if (!c) seen.set(mi, (c = new Map()));
    const o = c.get(name), n = typeof v === 'number' || typeof v === 'boolean' ? 1 : v.length;
    if (o && o.length === n) { let same = true; if (n === 1 && typeof v !== 'object') same = o[0] === +v; else for (let i = 0; i < n; i++) if (o[i] !== v[i] && (o[i] === o[i] || v[i] === v[i])) { same = false; break; } if (same) return false; }
    c.set(name, typeof v === 'object' ? Array.from(v) : [+v]); g.setParam(mi, name, type, v); return true;
  };
}
