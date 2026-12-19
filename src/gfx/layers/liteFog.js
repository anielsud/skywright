// Low's haze (shaders.js FOG_LITE: FogLite's fogLiteV) as the owned materials' fog parameters (gfx/materials/params/
// fog.params, include/fog_vertex.glsl), from the same objects Classic's programs read them from: shaders.js FOG (setLiteFog's
// per-frame sums) and the scene's fog. Per material instance, until the frame-wide global slots land (#642: the ground
// port's table; then these come from there and this file goes). Used by the water, cloud and weather layers.
import { FOG } from '../../shaders.js';

const v3 = (v) => [v.x, v.y, v.z];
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
// P: a cachedParams setter (else every value is sent)
export function setLiteFogParams(g, mi, scene, P = null) {
  const f = scene?.fog, c = f?.color;
  if (P) g = { setParam: P };
  g.setParam(mi, 'fogLin', 'float4', [c?.r ?? 0, c?.g ?? 0, c?.b ?? 0, f?.isFogLite || f?.near == null ? -1 : f.near]);
  g.setParam(mi, 'fogMode', 'float4', [f?.far ?? 0, FOG.fogLite.value, FOG.fogLE0.value, 0]);
  const sd = FOG.fogSunDir.value, sh = FOG.fogLSunH.value, lf = FOG.fogLF.value, lh = FOG.fogLH.value;
  g.setParam(mi, 'fogSun', 'float4', [sd.x, sd.y, sd.z, 0]);
  for (const k of ['fogLA', 'fogLB', 'fogLC', 'fogLP', 'fogLZ', 'fogLExt', 'fogLGlow']) g.setParam(mi, k, 'float3', v3(FOG[k].value));
  g.setParam(mi, 'fogLSF', 'float4', [sh.x, sh.y, lf.x, lf.y]);
  g.setParam(mi, 'fogLH', 'float4', [lh.x, lh.y, lh.z, lh.w]);
}
