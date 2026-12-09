// Developer viewer only (src/viewer.js): the measured-surface prototype's bare mesh (tools/proto/surface/s3_mesh.py), drawn
// over a place when its static files are there (.viewer/surface/<loc>.json + .bin, gitignored; nothing in the game loads
// this). Key M cycles: off -> on (over today's ground and roads) -> on alone (the layout and road tiles hidden) -> off.
export async function load(T3, scene, loc) {
  let meta;
  try { const r = await fetch('.viewer/surface/' + encodeURIComponent(loc) + '.json'); if (!r.ok) return null; meta = await r.json(); } catch { return null; }
  const group = new T3.Group(); group.name = 'measuredSurface'; group.visible = false; scene.add(group);
  const mat = new T3.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: T3.DoubleSide });
  for (const a of meta.areas) {
    const buf = await (await fetch('.viewer/surface/' + a.file)).arrayBuffer();
    const pos = new Float32Array(buf, 0, a.nv * 3), col = new Uint8Array(buf, a.nv * 12, a.nv * 4), idx = new Uint32Array(buf, a.nv * 16, a.ni);
    const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(pos, 3)); g.setAttribute('color', new T3.BufferAttribute(col, 4, true)); g.setIndex(new T3.BufferAttribute(idx, 1));
    g.computeVertexNormals(); g.computeBoundingSphere();
    const m = new T3.Mesh(g, mat); m.name = 'measuredSurface ' + a.name; m.receiveShadow = true; group.add(m);
  }
  return { group, meta, mode: 0 };
}
// mode 0 off, 1 on, 2 on alone; hide: the things to hide in mode 2 (the layout's groups, the road tiles)
export function setMode(S, mode, hide) {
  S.mode = mode; S.group.visible = mode > 0;
  for (const o of hide) if (o) { if (o.userData.vwWas === undefined) o.userData.vwWas = o.visible; o.visible = mode === 2 ? false : o.userData.vwWas; }
  return ['measured surface: off', 'measured surface: ON (over today\'s)', 'measured surface: ON alone (layout + roads hidden)'][mode];
}
