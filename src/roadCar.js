// A street car as someone drives it (#875): get into one that is parked and it is a vehicle like any other, its body and wheels the parked one's own (tools/traffic/roadcars.mjs, tools/models/parts/roadcars.mjs),
// with windows to see through and seats inside. Here: which parts those are, its design, and its picture: the bits of the traffic's pictures it wears (roadCarCuts.js), painted its own colour, as kern/stage.h's
// material does it for the parked ones. Made when it's first asked for (pictures.js: 'car-<which>-<colour>', and 'car-<which>-data': how rough and how metal), never stored.
import { CUTS } from './roadCarCuts.js';

export const STREET = Object.keys(CUTS), bodyId = (car) => `car_${car}`, wheelId = (car, steer) => `carwheel_${car}${steer ? '_steer' : ''}`;
const NAME = /^car-([a-z]+)-(data|[0-9a-f]{6})$/, hex = (c) => (c >>> 0).toString(16).padStart(6, '0');
export const isCar = (name) => { const m = NAME.exec(name); return !!m && m[1] in CUTS; };
export const carPicture = (car, color) => `car-${car}-${hex(color)}`, carData = (car) => `car-${car}-data`;
// the pictures a design's street cars wear
export const carNames = (design) => [...new Set((design?.parts || []).flatMap((p) => { const car = STREET.find((c) => p.id === bodyId(c) || p.id === wheelId(c) || p.id === wheelId(c, true)); return car ? [carPicture(car, p.color), carData(car)] : []; }))];

// the design of one: rows, its parts as kern/roadcar.h has them: { 0 the body, 1 a wheel, 2 one that steers; where; mirrored }
export const carDesign = (car, color, rows) => ({ name: 'Car', parts: rows.map(([what, x, y, z, m]) => ({ id: what ? wheelId(car, what === 2) : bodyId(car), pos: [x, y, z], quat: [0, 0, 0, 1], mirror: !!m, color, parent: what ? 0 : -1 })) });

const files = new Map(); // (one of the traffic's pictures, while a car is being painted)
const sheet = (f) => { let p = files.get(f); if (!p) { p = fetch(new URL(`../assets/traffic/${f}`, import.meta.url)).then((r) => { if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.blob(); }).then((b) => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })); files.set(f, p); p.catch(() => files.delete(f)); } return p; };
let idle = 0; const letGo = () => { clearTimeout(idle); idle = setTimeout(() => { for (const p of files.values()) p.then((b) => b.close(), () => {}); files.clear(); }, 2000); }; // (48 MB, the big one)
// its bits of a picture drawn at `of` of the atlas's size, together -> their pixels
function cut(im, { size: [w, h], cuts }, of) {
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true }); for (const [x, y, cw, ch, tx, ty] of cuts) g.drawImage(im, x * of, y * of, cw * of, ch * of, tx, ty, cw, ch); return g.getImageData(0, 0, w, h);
}
export async function paintCar(name) {
  const [, car, what] = NAME.exec(name), K = CUTS[car], data = cut(await sheet('data.webp'), K, 0.5), d = data.data; let out = data;
  if (what === 'data') for (let i = 0; i < d.length; i += 4) { d[i] = d[i + 3] = 255; } else { out = cut(await sheet('atlas.webp'), K, 1); tint(out.data, d, parseInt(what, 16)); }
  letGo(); return createImageBitmap(out, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}
// px (sRGB, four a texel) times the colour where the paint is (how much: the first of `mask`'s four), worked out in light, as the renderer does it
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const s = i / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }), back = (l) => Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055));
export function tint(px, mask, color) {
  const C = [16, 8, 0].map((s) => LIN[(color >> s) & 255]), T = C.map((c) => new Map()); /* (few different pairs: each worked out once) */
  for (let i = 0; i < px.length; i += 4) { const k = mask[i]; px[i + 3] = 255; if (!k) continue; for (let e = 0; e < 3; e++) { const q = (px[i + e] << 8) | k; let v = T[e].get(q); if (v === undefined) T[e].set(q, (v = back(LIN[px[i + e]] * (1 + (C[e] - 1) * k / 255)))); px[i + e] = v; } }
}
