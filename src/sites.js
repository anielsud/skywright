// Where each place's marina, stunt park, canyon jump and water park stand, and New York's rooftop helipads (kern/looks.h SITES: worked out by tools/sites/find.mjs, looked at, pinned).
import { SITES } from './placeK.js';

export const { marinas: MARINAS, stunts: STUNT_SITES, gaps: JUMP_GAPS, water: WATER_SITES, roofs: HELIPAD_ROOFS } = SITES;
export const pinnedMarina = (id) => (MARINAS[id] ? structuredClone(MARINAS[id]) : undefined);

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
