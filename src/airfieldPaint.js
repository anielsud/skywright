// The airfield's painted pictures (world.js buildRunway): the runway strips, the two taxiway pictures, the apron and its
// floodlights' glow, painted by compiled code (kern/airpaint.h) into data textures, bottom row first. The same every time
// (a seed a picture). Their lettering is stamped from the stored glyph sheet (assets/pictures/glyphs.webp, tools/bake/pictures/airfield.js).
import * as THREE from 'three';
import { pictureImage } from './pictures.js';
import { stripK, taxiwayK, apronK, floodlitK } from './paintK.js';
import { STANDS, APRON_MASTS } from './airportPlan.js';

// the sheet: these glyphs in bold Arial at `font` px, white on black, `cols` cells of w x h a row, each glyph's origin (left, baseline) at ox, oy
export const SHEET = { glyphs: '0123456789ABCDEFLR', font: 96, w: 80, h: 96, ox: 6, oy: 78, cols: 9 };
// their advance widths (Arial Bold, in 2048ths of the size)
const ADVANCE = { A: 1479, B: 1479, C: 1479, D: 1479, E: 1366, F: 1251, L: 1251, R: 1479 }, adv = (c) => ((ADVANCE[c] || 1139) / 2048) * SHEET.font;
// a label of up to three glyphs, centred: [count, (cell, pen) x 3]
const label = (s) => { const out = [s.length]; let pen = -[...s].reduce((w, c) => w + adv(c), 0) / 2; for (const c of s) { out.push(SHEET.glyphs.indexOf(c), pen); pen += adv(c); } while (out.length < 7) out.push(0); return out; };
const lettering = (labels) => Float64Array.from([SHEET.w, SHEET.h, SHEET.ox, SHEET.oy, SHEET.cols, SHEET.font, ...labels.flatMap(label)]);
// the sheet's coverage, a byte a texel (read once); null while it isn't in (a picture without lettering: in Node, whose stub has no pixels)
let got = null;
function sheet() {
  if (got) return got;
  const im = pictureImage('glyphs'), w = SHEET.w * SHEET.cols, h = SHEET.h * Math.ceil(SHEET.glyphs.length / SHEET.cols); if (!im || im.width !== w || im.height !== h) return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
  const px = g.getImageData(0, 0, w, h).data; got = new Uint8Array(w * h); for (let i = 0; i < got.length; i++) got[i] = px[i * 4]; return got;
}
function texture(data, w, h, anisotropy) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy; t.needsUpdate = true; return t;
}
// a runway { len, width } with its ends' numbers (name at the z = +len / 2 end)
export const runwayTexture = (rwy, name, back, seed, glyphs = sheet()) => texture(stripK(512, 4096, rwy.len, rwy.width, seed, glyphs, lettering([name, back])), 512, 4096, 16);
// the taxiway ('taxi', repeating along its length) or a connector ('conn') with its hold-short bars
export function taxiTexture(kind, len) {
  const conn = kind === 'conn', h = conn ? 512 : 256, t = texture(taxiwayK(conn, conn ? 202 : 201), 128, h, 8); t.wrapT = THREE.RepeatWrapping; if (!conn) t.repeat.set(1, len / 40); return t;
}
export const standName = (z) => String.fromCharCode(65 + Math.floor((z + 200) / 70)) + (1 + (Math.round(Math.abs(z) / 40) % 9));
export const apronTexture = (glyphs = sheet()) => texture(apronK(301, STANDS.flatMap(([x, z]) => [x, z]), glyphs, lettering(STANDS.map(([, z]) => standName(z)))), 1024, 2048, 8);
// the apron floodlights' pools of light (emissive, lit at night with the windows: World.windowMats), warm white, brightest
// under the lamps. Same mapping as apronTexture.
export const apronGlow = () => texture(floodlitK(APRON_MASTS.flat()), 256, 512, 1);
