// Low's haze (shaders.js FOG_LITE: FogLite's fogLiteV) as the owned materials' fog parameters (gfx/materials/params/
// fog.params, include/fog_vertex.glsl), from the same objects Classic's programs read them from: shaders.js FOG (setLiteFog's
// per-frame sums) and the scene's fog. Per material instance, until the frame-wide global slots land (#642: the ground
// port's table; then these come from there and this file goes). Used by the water, cloud and weather layers.
import { FOG } from '../../shaders.js';

const v3 = (v) => [v.x, v.y, v.z];
export function setLiteFogParams(g, mi, scene) {
  const f = scene?.fog, c = f?.color;
  g.setParam(mi, 'fogLin', 'float4', [c?.r ?? 0, c?.g ?? 0, c?.b ?? 0, f?.isFogLite || f?.near == null ? -1 : f.near]);
  g.setParam(mi, 'fogMode', 'float4', [f?.far ?? 0, FOG.fogLite.value, FOG.fogLE0.value, 0]);
  const sd = FOG.fogSunDir.value, sh = FOG.fogLSunH.value, lf = FOG.fogLF.value, lh = FOG.fogLH.value;
  g.setParam(mi, 'fogSun', 'float4', [sd.x, sd.y, sd.z, 0]);
  for (const k of ['fogLA', 'fogLB', 'fogLC', 'fogLP', 'fogLZ', 'fogLExt', 'fogLGlow']) g.setParam(mi, k, 'float3', v3(FOG[k].value));
  g.setParam(mi, 'fogLSF', 'float4', [sh.x, sh.y, lf.x, lf.y]);
  g.setParam(mi, 'fogLH', 'float4', [lh.x, lh.y, lh.z, lh.w]);
}
