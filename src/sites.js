// Where each place's marina, stunt park, canyon jump and water park stand: worked out once from the place's real data (heights, water, buildings, the map) by
// tools/sites/find.mjs, looked at, and pinned here, the same on every graphics tier. A new place, or one whose ground is baked again: run it, pin
// what it finds.
// Each place's marina site (#381), the same on every tier. The towns leave its patch clear (onMarina: realBuildings.js, realCity.js). A place without one
// here has no marina: tools/sites/find.mjs finds one.
export const MARINAS = {
  islands: { score: 83.11050323545848, x: 5730.050393577178, z: -3630.0200493005646, s: { x: 0.19509032201612866, y: 0, z: 0.9807852804032303 }, side: -1, len: 58, channel: 450, wl: 0, depth: 1.4108622317172979 },
  lauterbrunnen: { score: 48.93733274445665, x: -1554, z: 3820, s: { x: -1, y: 0, z: 0 }, side: -1, len: 58, channel: 450, wl: 561, depth: 2.0196500000001834 },
  nyc: { score: 101.97678209724906, x: -1489.4651226111291, z: 252.96240514177444, s: { x: -0.19509032201612833, y: 0, z: -0.9807852804032304 }, side: -1, len: 58, channel: 450, wl: 0, depth: 1.5494229342275985 },
  canyon: { score: 26.788475242354178, x: 394.00167189275396, z: -17275.195107662144, s: { x: -0.016261402506864645, y: 0, z: 0.9998677746524837 }, w: 35, wl: 753.4, down: -1.5707963267948966, side: -1 },
};
export const pinnedMarina = (id) => (MARINAS[id] ? JSON.parse(JSON.stringify(MARINAS[id])) : undefined);
// The stunt park's middle and the way its straights run (stuntPark.js planStunts). The Grand Canyon's stands behind its jump; New York's is pinned in realworld.js.
export const STUNT_SITES = {
  islands: { x: 4534.1, z: 580.6, yaw: 1.2495738325293273 },
  lauterbrunnen: { x: -1097.6, z: -1232.9, yaw: 1.3920907669353395 },
};
// The canyon jump's gap (evelJump.js planEvel): its launch rim's edge, the way across, how wide it is, how high its rims are (the jump's model is built for it: tools/models/parks/index.mjs)
export const JUMP_GAPS = {
  canyon: { x: -6359.848077530122, z: -10131.73648177667, dx: 0.17364817766692997, dz: -0.9848077530122081, yaw: 1.396263401595464, gap: 330, hA: 2113.4550604715546, hB: 2129.8599467390154 },
};
// The water park's origin and the way its course runs (waterPark.js)
export const WATER_SITES = {
  islands: { x: 5050.7, z: 327.7, yaw: 0.7190915607219805 },
  lauterbrunnen: { x: -989.2, z: -1726.7, yaw: 1.0185618576897553 },
  nyc: { x: -7374.9, z: 14452.4, yaw: 4.399152553401156 },
};

// New York's rooftop helipads (helipad.js): the roof each stands on: its height, its middle, the way its long side runs, half its length and width
export const HELIPAD_ROOFS = {
  '55 Water Street': { y: 211.375, cx: -5050.25, cz: 12890.6875, ux: 0.9567805413616636, uz: 0.29081092770334777, hl: 49.677918, hw: 25.466256 },
  'One Penn Plaza': { y: 240.125, cx: -6689.543024, cz: 7586.06474, ux: 0.9986471377580314, uz: -0.051998983140938884, hl: 46.875917, hw: 12.394008 },
  'Javits Federal Building': { y: 188.375, cx: -5417.622904, cz: 11488.875543, ux: -0.008403064652344153, uz: 0.9999646936289542, hl: 36.939347, hw: 22.313288 },
};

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
