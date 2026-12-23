// (used by the tools: tools/gfx/readiness.py, glprobe.py, budget.py...; the render core's layer ids are these names, src/gfx/layers.js)
// names for the scene's unnamed groups: the property that holds each (world.roadGroup, F.traffic.group, ...)
export function ownerLabels(holders) {
  const lab = new Map();
  const scan = (o, pre, depth) => { for (const k of Object.keys(o)) { let v; try { v = o[k]; } catch { continue; }
    if (v?.isObject3D || v?.isPlace) { if (!lab.has(v)) lab.set(v, pre + k); } else if (v && typeof v === 'object' && depth > 0 && !Array.isArray(v) && !(v instanceof Map) && !(v instanceof Set) && !v.isMaterial && !v.isBufferGeometry && !v.isTexture) scan(v, pre + k + '.', depth - 1); } };
  for (const [o, pre] of holders) if (o) scan(o, pre, 1);
  return lab;
}
