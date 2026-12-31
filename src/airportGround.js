// The airfield's ground (#227 phase 2): its plan, the mown grass over the levelled infield, and how the landside road (kern/airport.h) is marked.
//
// The infield (World.rawHeight levels it: x -250..450, |z| < 1150, exactly runway height) is repainted in the ground
// bake (World.baseColor -> infieldPaint) with the colour of the ground just outside it (the real imagery or the map's
// own colours, water and concrete left out), faded in over its last 110 m. The terrain shader then lights it like the
// land around it, and it hides what the imagery shows under the levelled ground (the real Grand Canyon Airport's
// runway beside ours, the water under New York's pad). (A separate grass plane did this before: lit by a different
// material it never matched the terrain, too blue in the Alps and too dark in Arizona from the air.)
import * as THREE from 'three';
import { PLAN } from './placeK.js';
import { roadStyle, REGION } from './roadSurface.js';

// The plan (kern/airportPlan.h, which says why it is as it is): the levelled ground, LEVEL_PARTS, and what is inside the fence, FENCE_PARTS, each rectangles [x0, x1, z0, z1]; KEEP_PARTS: what a
// real place's roads (KEEP_ROAD m off), buildings (KEEP_BUILDING) and trees keep clear of, the fence's inside and the approach lights' rows.
export const LEVEL_PARTS = PLAN.LEVEL, KEEP_PARTS = PLAN.KEEP, FENCE_PARTS = KEEP_PARTS.slice(0, 2), KEEP_ROAD = PLAN.KEEP_ROAD, KEEP_BUILDING = PLAN.KEEP_BUILDING;
// how far (x, z) is outside the levelled ground (0 inside); how far inside it (0 outside)
export const levelOut = (x, z) => { let d = Infinity; for (const [x0, x1, z0, z1] of LEVEL_PARTS) { const dx = Math.max(0, x0 - x, x - x1), dz = Math.max(0, z0 - z, z - z1), e = Math.hypot(dx, dz); if (e < d) d = e; } return d; }; /* (loops, no arrays: World.rawHeight's, every sample of the terrain) */
export const levelIn = (x, z) => { let d = 0; for (const [x0, x1, z0, z1] of LEVEL_PARTS) { const e = Math.min(x - x0, x1 - x, z - z0, z1 - z); if (e > d) d = e; } return d; };
// whether (x, z) is within m of what a real place's roads, buildings and trees keep clear of: inside the fence, or on the lights' rows
export const inAirport = (x, z, m = 0) => { for (const [x0, x1, z0, z1] of KEEP_PARTS) if (x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m) return true; return false; };

// the infield's colour (sRGB, as baseColor gives it): the mean of the ground just outside the levelled box (kern/placeData.h pdInfield), or the place's own grass
function infieldTint(W) { const g = new THREE.Color(W.loc.colors?.grass?.[1] ?? 0x5f7f35).convertLinearToSRGB(), D = W.real; D.E.pdInfield(D.p, W.waterLevel, g.r, g.g, g.b); const o = D.out; return new THREE.Color().setRGB(o[0], o[1], o[2]); }
// World.baseColor: the infield's ground colour, faded in over the box's last 110 m (a little of the imagery's texture
// left in, so it isn't a flat sheet)
const FADE = 110;
export function infieldPaint(W, x, z, c) {
  if (W.loc.airport) return; /* (a place's own is as its photograph has it) */
  const d = levelIn(x, z);
  if (d <= 0) return;
  W.infieldTint ||= infieldTint(W);
  const t = Math.min(1, d / FADE), w = t * t * (3 - 2 * t) * 0.9;
  c.lerp(W.infieldTint, w);
}

// A real place's detailed imagery (realworld.js RealData.uniforms: the terrain shader's satHi texture) with the infield
// painted in: the ground colour, faded in over the last 110 m, a little of the photo left in, faint mowing stripes
// 12 m wide along the runways. bmp: the imagery bitmap, r: its square ({ x0, z0, size }), gain: the imagery's colour
// gain (sRGB). Returns a canvas, or null where there is no canvas to draw on (Node tests).
export function paintInfieldImagery(W, bmp, r, gain) {
  const w = bmp?.width, h = bmp?.height, own = !!bmp?.getContext, cv = own ? bmp : typeof document !== 'undefined' && w ? document.createElement('canvas') : null, g = cv?.getContext?.('2d'); // (own: a canvas already, the layout's map painted on it (groundMap.js): this over it, no second one)
  if (!g?.drawImage) return null;
  if (!own) { cv.width = w; cv.height = h; g.drawImage(bmp, 0, 0); }
  const t = W.infieldTint || (W.infieldTint = infieldTint(W)), px = (x) => ((x - r.x0) / r.size) * w, pz = (z) => ((z - r.z0) / r.size) * h, ppm = w / r.size;
  const rgb = (k) => `rgb(${Math.round(Math.min(1, t.r * k / gain) * 255)},${Math.round(Math.min(1, t.g * k / gain) * 255)},${Math.round(Math.min(1, t.b * k / gain) * 255)})`;
  const STEPS = 12;
  for (let k = 0; k < STEPS; k++) { // nested rectangles: the fade in from the box edge
    const inset = (FADE * k) / STEPS, a = (k + 1) / STEPS, s = a * a * (3 - 2 * a);
    const prev = k ? 0.9 * ((k / STEPS) ** 2 * (3 - 2 * k / STEPS)) : 0; // (each rectangle adds what takes the coverage from the last step's to this one's)
    g.fillStyle = rgb(1); g.globalAlpha = 1 - (1 - 0.9 * s) / (1 - prev);
    g.beginPath(); for (const [x0, x1, z0, z1] of LEVEL_PARTS) g.rect(px(x0 + inset), pz(z0 + inset), (x1 - x0 - 2 * inset) * ppm, (z1 - z0 - 2 * inset) * ppm); g.fill(); // (both parts in one path: their overlap filled once)
  }
  if (ppm > 0.12) for (let x = PLAN.INX0 + FADE; x < PLAN.INX1 - FADE; x += 24) { // mowing stripes (where the imagery is fine enough to hold them)
    g.globalAlpha = 0.9; g.fillStyle = rgb(1.06); g.beginPath();
    for (const [x0, x1, z0, z1] of LEVEL_PARTS) { const a = Math.max(x, x0 + FADE), b = Math.min(x + 12, x1 - FADE); if (b > a) g.rect(px(a), pz(z0 + FADE), (b - a) * ppm, (z1 - z0 - 2 * FADE) * ppm); }
    g.fill();
  }
  g.globalAlpha = 1;
  return cv;
}

const roadRegion = (W) => REGION[W.loc.id] || 'ch';
export const landsideStyle = (W) => roadStyle(roadRegion(W), { width: PLAN.ROAD_W, kind: 'main' }, false); // (how the landside road is marked: the road surface the road network uses, roadSurface.js)
