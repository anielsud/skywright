// The airfield's ground (#227 phase 2): its plan, the mown grass over the levelled infield, and what the shoulders, blast pads, fence and landside road (kern/airport.h) are painted with.
//
// The infield (World.rawHeight levels it: x -250..450, |z| < 1150, exactly runway height) is repainted in the ground
// bake (World.baseColor -> infieldPaint) with the colour of the ground just outside it (the real imagery or the map's
// own colours, water and concrete left out), faded in over its last 110 m. The terrain shader then lights it like the
// land around it, and it hides what the imagery shows under the levelled ground (the real Grand Canyon Airport's
// runway beside ours, the water under New York's pad). (A separate grass plane did this before: lit by a different
// material it never matched the terrain, too blue in the Alps and too dark in Arizona from the air.)
import * as THREE from 'three';
import { PLAN } from './placeK.js';
import { tarmacMaterial, roadStyle, REGION } from './roadSurface.js';

// The plan (kern/airportPlan.h, which says why it is as it is): the levelled ground, LEVEL_PARTS, and what is inside the fence, FENCE_PARTS, each rectangles [x0, x1, z0, z1]; KEEP_PARTS: what a
// real place's roads (KEEP_ROAD m off), buildings (KEEP_BUILDING) and trees keep clear of, the fence's inside and the approach lights' rows.
export const LEVEL_PARTS = PLAN.LEVEL, KEEP_PARTS = PLAN.KEEP, FENCE_PARTS = KEEP_PARTS.slice(0, 2), KEEP_ROAD = PLAN.KEEP_ROAD, KEEP_BUILDING = PLAN.KEEP_BUILDING;
// how far (x, z) is outside the levelled ground (0 inside); how far inside it (0 outside)
export const levelOut = (x, z) => { let d = Infinity; for (const [x0, x1, z0, z1] of LEVEL_PARTS) { const dx = Math.max(0, x0 - x, x - x1), dz = Math.max(0, z0 - z, z - z1), e = Math.hypot(dx, dz); if (e < d) d = e; } return d; }; /* (loops, no arrays: World.rawHeight's, every sample of the terrain) */
export const levelIn = (x, z) => { let d = 0; for (const [x0, x1, z0, z1] of LEVEL_PARTS) { const e = Math.min(x - x0, x1 - x, z - z0, z1 - z); if (e > d) d = e; } return d; };
// whether (x, z) is within m of what a real place's roads, buildings and trees keep clear of: inside the fence, or on the lights' rows
export const inAirport = (x, z, m = 0) => { for (const [x0, x1, z0, z1] of KEEP_PARTS) if (x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m) return true; return false; };

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const tex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

// the infield's colour (sRGB, as baseColor gives it): the mean of the ground just outside the levelled box (kern/placeData.h pdInfield), or the place's own grass
function infieldTint(W) { const g = new THREE.Color(W.loc.colors?.grass?.[1] ?? 0x5f7f35).convertLinearToSRGB(), D = W.real; D.E.pdInfield(D.p, W.waterLevel, g.r, g.g, g.b); D.F.views(); const o = D.out; return new THREE.Color().setRGB(o[0], o[1], o[2]); }
// World.baseColor: the infield's ground colour, faded in over the box's last 110 m (a little of the imagery's texture
// left in, so it isn't a flat sheet)
const FADE = 110;
export function infieldPaint(W, x, z, c) {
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

// blast pad: yellow chevrons pointing at the runway (towards -v), on dark asphalt
function blastTexture() {
  const [c, g] = canvas(256, 256);
  if (g?.fillRect) {
    g.fillStyle = '#3e3f42'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#e2b52a'; g.lineWidth = 9;
    for (let y = -64; y < 300; y += 64) { g.beginPath(); g.moveTo(0, y + 60); g.lineTo(128, y); g.lineTo(256, y + 60); g.stroke(); }
  }
  return tex(c);
}
// chain-link: diamond mesh with see-through holes (alpha-tested), posts drawn separately
function chainTexture() {
  const [c, g] = canvas(64, 64);
  if (g?.clearRect) {
    g.clearRect(0, 0, 64, 64); g.strokeStyle = 'rgba(170,174,176,1)'; g.lineWidth = 2.2;
    for (let k = -64; k < 128; k += 16) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 64, 64); g.stroke(); g.beginPath(); g.moveTo(k + 64, 0); g.lineTo(k, 64); g.stroke(); }
    g.fillStyle = 'rgba(150,154,156,1)'; g.fillRect(0, 0, 64, 3); // top wire
  }
  const t = tex(c); t.wrapS = THREE.RepeatWrapping; return t;
}
// what lies flat on the airfield or is seen through, as the World draws it: S, its shapes (sitesK.js airport)
export function groundMeshes(W, S) {
  const mesh = (name, geometry, material, up = 0) => { const m = new THREE.Mesh(geometry, material); m.name = name; m.position.y = up; m.receiveShadow = true; return m; }, over = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 };
  const shTex = W.detailTexture(); shTex.repeat.set(2, 120);
  const L = [mesh('runway shoulders', S.edge, new THREE.MeshStandardMaterial({ color: 0x77777a, map: shTex, roughness: 0.95, ...over }), 0.025), mesh('blast pads', S.blast, new THREE.MeshStandardMaterial({ map: blastTexture(), roughness: 0.9, ...over }), 0.03),
    mesh('perimeter fence', S.fence, new THREE.MeshStandardMaterial({ map: chainTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.3 }))]; // (map + alphaTest + double-sided: the same shader as flora's impostor cards, compiled anyway)
  L[2].receiveShadow = false; if (S.road) L.push(mesh('landside road', S.road, tarmacMaterial(roadRegion(W)))); return L;
}
const roadRegion = (W) => REGION[W.loc.id] || 'ch';
export const landsideStyle = (W) => roadStyle(roadRegion(W), { width: PLAN.ROAD_W, kind: 'main' }, false); // (how the landside road is marked: the road surface the road network uses, roadSurface.js)
