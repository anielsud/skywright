/* The paint bake for the lean vehicle programs (#642 vehicle lean adopt; gfx/materials/vehicle_lean.mat, CONVENTIONS.md "A
   cheap vehicle program"). Pure build-side code: no three, no core.

   A livery layer (liveries.js LIV_GLSL) is a function of the vehicle-space position (livPos), so over a triangle that no
   layer's edge crosses the paint is one colour: its corners carry it (CUSTOM0) and it draws with a program holding no
   livery code. A triangle a band's edge, a checker line, a flame or a decal crosses is an "edge" triangle: its corners
   carry the paint of the layers before the first one that varies over it (the base), and it draws with _e1 / _e2 / _e3,
   which evaluate per pixel only the layers from there on (their rows per vertex, CUSTOM2.w). Edge triangles with more
   than 3 such layers (the bikes' merged skins) are split further (MANY levels, #642 vehicles rest) until at most 3 cross
   each child; a child still crossed by more after them draws on _e3 with its first 3 (stats.trimTris: the layers
   above them lost over it). Such a triangle never split stays a FALLBACK triangle: today's mesh, today's program.
   The classification is conservative (vehicle_census.py's test): a triangle called plain is one colour for sure.

   The edge share is cut by subdividing edge triangles on the build side (SUB levels): each marked edge is split at its
   midpoint in every triangle that has it (found by position, across attribute seams), so no T-junction is made; the
   children are classified again, and the ones no edge crosses go to the plain range. (kern/vehicle.cpp paint) */

export const LEAN = { on: true, sub: 2, subMin: 0.06, many: 2 }; /* (sub: subdivision levels of edge triangles; subMin: only edges longer than this, m; many: more levels for those more than 3 layers cross) */
/* the lean vertices' attributes (vehicle_lean.mat's) over the buffers: positions, tangents, uv, the three vec4s, and with win the second map's uv */
export const LEAN_ATTRS = (win) => [
  { slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 },
  { slot: 'tangents', type: 'i16x4', normalized: true, buffer: 1, offset: 0, stride: 8 },
  { slot: 'uv0', type: 'f32x2', buffer: win ? 4 : 2, offset: 0, stride: 8 },
  { slot: 'uv1', type: 'f32x2', buffer: 2, offset: 0, stride: 8 },
  ...[0, 1, 2].map((k) => ({ slot: 'custom' + k, type: 'f32x4', buffer: 3, offset: 16 * k, stride: 48 })),
];
