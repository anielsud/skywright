// The city's drawables as the checks read them. realCity.js makes core records (cityDraw.js CoreDraw: geo, geo.m) for the
// game, and three's meshes only for the bakes (CityScenery.bake); both are read here the same way.
export const geoOf = (m) => m.geo ?? m.geometry;
export const placeOf = (m) => (m.geo ? [m.geo.m[12], m.geo.m[14]] : [m.position.x, m.position.z]);
// a building mesh's arrays in a fixed order (with the shade byte the wall cut keeps beside the colour)
export function arraysOf(m) {
  const g = geoOf(m), A = g.attributes, out = Object.keys(A).sort().map((k) => [k, A[k].array]);
  if (A.color?.rank) out.push(['shade', A.color.rank]);
  out.push(['index', g.index.array]);
  return out;
}
// a roof furniture drawable: its instances' count, and their numbers as arrays
export const instCount = (f) => (f.isInst ? f.n : f.count);
export const instArrays = (f) => (f.isInst ? [f.rec] : [...['fi', 'fcA', 'fcB', 'fl', 'dmg'].map((k) => f.geometry.attributes[k].array), f.instanceMatrix.array]);
