// The city's drawables as the checks read them. realCity.js hands its meshes to C++ (cityDraw.js CoreDraw, geo: with no layer to draw
// them, as here, their arrays wait there) in the game, and three's meshes only for the bakes (CityScenery.bake); both are read here the same way.
import { LAYOUT } from '../../src/cityDraw.js';
export const geoOf = (m) => m.geo ?? m.geometry;
// a geo's numbers (attributes and index, as three's geometry has them), read out of the core's buffers with what was written into
// them since (cityDraw.js CoreGeo): positions, normals and colours three a vertex, damage one
const views = new WeakMap();
export function viewOf(m) {
  const g = geoOf(m); if (g.attributes) return g; const was = views.get(g); if (was && was.puts === g.puts.length) return was;
  const at = LAYOUT[g.layout], a = Object.fromEntries(at.map((k) => [k, g.puts.length ? g.a[k].slice() : g.a[k]])), index = g.puts.length ? g.index.slice() : g.index;
  for (const [k, first, d, v] of g.puts) if (k === 'index') index.set(d, first); else if (k === 'flag') damage(a.dmg, g.rank, first, d, v); else { const A = a[at[k]]; A.set(d, first * (A.length / g.n)); }
  const n = g.n, few = (A, w) => { const s = A.length / n; if (s === w) return A; const o = new A.constructor(n * w); for (let v = 0; v < n; v++) for (let k = 0; k < w; k++) o[v * w + k] = A[v * s + k]; return o; }, Q = a.normal, one = Q instanceof Int16Array ? 32767 : 127, N = new Float32Array(n * 3);
  if (Q) for (let v = 0; v < n; v++) { const q = v * 4, x = Q[q] / one, y = Q[q + 1] / one, z = Q[q + 2] / one, w = Q[q + 3] / one; N[v * 3] = 2 * (x * z + w * y); N[v * 3 + 1] = 2 * (y * z - w * x); N[v * 3 + 2] = 1 - 2 * (x * x + y * y); } // (+Z through the quaternion)
  const A = { ...a, position: few(a.position, 3), ...(Q ? { normal: N } : {}), ...(a.color ? { color: few(a.color, 3) } : {}), ...(a.dmg ? { dmg: few(a.dmg, 1) } : {}) };
  const o = { puts: g.puts.length, attributes: Object.fromEntries(Object.entries(A).map(([k, array]) => [k, { array, count: n }])), index: { array: index } }; views.set(g, o); return o;
}
const damage = (D, rank, s, n, val) => { for (let v = s; v < s + n; v++) { D[v * 4] = val; D[v * 4 + 1] = rank ? rank[v] : 0; } }; // (kern/cityDraw.h flag)
export const placeOf = (m) => (m.geo ? m.geo.at.slice(1) : [m.position.x, m.position.z]);
// a building mesh's arrays in a fixed order
export function arraysOf(m) {
  const g = geoOf(m); if (g.a) return [...LAYOUT[g.layout].map((k) => [k, g.a[k]]), ['index', g.index]];
  const A = g.attributes, out = Object.keys(A).sort().map((k) => [k, A[k].array]);
  out.push(['index', g.index.array]);
  return out;
}
// a roof furniture drawable: its instances' count, and their numbers as arrays
export const instCount = (f) => (f.isInst ? f.n : f.count);
export const instArrays = (f) => (f.isInst ? [f.rec] : [...['fi', 'fcA', 'fcB', 'fl', 'dmg'].map((k) => f.geometry.attributes[k].array), f.instanceMatrix.array]);
