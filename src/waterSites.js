// The water park's and the marina's searched sites (waterPark.js findWaterSite, marina.js findShore / findRiver). Each
// search is the same every time for a place at a graphics tier with the layout on or off (fixed seeds, the place's own
// data), but takes ~0.06 s of every flight's start (more on a tablet). So: the deploy works them all out (tools/bake/boot.py
// -> assets/boot/water.json, used only for that same build, COMMIT), and one found here is kept for the visit.
// The marina's depends on the tier (Low leaves out small buildings, which the search keeps the boathouse clear of), so
// every site is keyed by place, tier and layout. A site is always used as plain JSON, so a baked one and one found here
// are used the same way.
import { COMMIT } from './version.js';

const SITES = new Map();
export const waterStats = { baked: 0, kept: 0, found: 0 }; // (tools/test/startbakes.js)
let baked = null;
if (COMMIT !== 'dev') fetch(new URL('../assets/boot/water.json', import.meta.url)).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.key === COMMIT) baked = j.sites; }).catch(() => {});
export const takeWater = (sites) => { baked = sites; }; // (a bake round-tripped through JSON: tools/test/startbakes.js)

export const waterKey = (kind, w) => `${kind}|${w.loc.id}|${w.qName}|${w.layout ? 1 : 0}`;
const copy = (s) => (s == null ? null : JSON.parse(JSON.stringify(s)));
// kind: 'park' | 'marina'; find(): the search
export function waterSite(kind, w, find) {
  const k = waterKey(kind, w);
  if (SITES.has(k)) { waterStats.kept++; return copy(SITES.get(k)); }
  if (baked && Object.hasOwn(baked, k)) { SITES.set(k, baked[k]); waterStats.baked++; return copy(baked[k]); }
  const s = copy(find()); SITES.set(k, s); waterStats.found++; return copy(s);
}
// every site worked out (or taken) this visit, for the bake
export const solvedWater = () => Object.fromEntries(SITES);
export const forgetWater = () => { SITES.clear(); baked = null; }; // (tools/test/startbakes.js: search afresh)

// The marina's patch, the ground its buildings leave clear (marina.js onMarina), as plain data: site, the marina's water
// site (World.marinaSite: x, z, side, s (the way along the shore)); river: on a real river. null: no marina. F: the patch on
// land (Marina.foot) in the marina's own frame (x along the shore, z out over the water): [x0, x1, z0, z1].
export function marinaPatch(site, river) {
  if (!site) return null;
  const F = river ? [-24, 46, -22, 2] : [Math.min(site.side * 16 - 8, -4), Math.max(site.side * 16 + 8, 4), -24, 4], yaw = Math.atan2(site.s.x, site.s.z);
  return { x: site.x, z: site.z, cs: Math.cos(yaw), sn: Math.sin(yaw), F };
}
// does a footprint (P: [[x, z]...]) stand on the patch (pad m round it)? Its corners or its middle inside it.
export function onPatch(pt, P, pad = 3) {
  if (!pt) return false;
  const F = pt.F, inside = (x, z) => { const dx = x - pt.x, dz = z - pt.z, lx = dx * pt.cs - dz * pt.sn, lz = dx * pt.sn + dz * pt.cs; return lx > F[0] - pad && lx < F[1] + pad && lz > F[2] - pad && lz < F[3] + pad; };
  let cx = 0, cz = 0; for (const p of P) { if (inside(p[0], p[1])) return true; cx += p[0]; cz += p[1]; }
  return P.length > 0 && inside(cx / P.length, cz / P.length);
}
