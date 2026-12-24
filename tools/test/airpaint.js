// Node suite: the airfield's painted pictures (src/airfieldPaint.js, kern/airpaint.h): known texels of a runway strip, the
// taxiway, the apron (its lines where STANDS says) and the floodlights' glow; the same bytes every time; the lettering's
// place and way up, stamped from a made-up glyph sheet (Node can't decode the stored one).
import { runwayTexture, taxiTexture, apronTexture, apronGlow, standName, SHEET } from '../../src/airfieldPaint.js';
import { STANDS, APRON_MASTS } from '../../src/airportPlan.js';

export const nodeSuite = { files: ['kern/airpaint.h', 'kern/paint.cpp', 'vendor/kern/paint.js', 'src/paintK.js', 'src/airfieldPaint.js', 'src/airportPlan.js', 'tools/test/airpaint.js'], headless: true };
export const cases = () => [{ id: "the airfield's pictures", cost: 1 }];

// a texel as a canvas would address it (the data's bottom row is first)
const at = (t, x, y) => { const { data, width, height } = t.image, o = ((height - 1 - Math.floor(y)) * width + Math.floor(x)) * 4; return [data[o], data[o + 1], data[o + 2]]; };
const is = (p, r, g, b, e = 0) => Math.abs(p[0] - r) <= e && Math.abs(p[1] - g) <= e && Math.abs(p[2] - b) <= e;
const white = (p) => is(p, 0xe9, 0xe9, 0xe4), yellow = (p) => p[0] > 140 && p[1] > 110 && p[2] < 110 && p[0] - p[2] > 70, red = (p) => p[0] - p[1] > 40, grey = (p) => p[0] > 35 && p[0] < 110 && Math.abs(p[0] - p[1]) < 8 && Math.abs(p[2] - p[0]) < 14;
const same = (a, b) => Buffer.from(a.image.data).equals(Buffer.from(b.image.data));
// every glyph the top left quarter of its box (from the origin to half a digit's width, the upper half of a capital's height)
function madeUp() {
  const { w, h, ox, oy, cols, font, glyphs } = SHEET, W = w * cols, s = new Uint8Array(W * h * Math.ceil(glyphs.length / cols));
  for (let i = 0; i < glyphs.length; i++) for (let y = Math.round(oy - 0.716 * font); y < Math.round(oy - 0.358 * font); y++) for (let x = ox; x < ox + 27; x++) s[(Math.floor(i / cols) * h + y) * W + (i % cols) * w + x] = 255;
  return s;
}
export async function runCase() {
  const out = [], t = (name, bad) => out.push({ name, ok: !bad.length, why: bad.slice(0, 6).join(', ') });
  const need = (L) => L.filter(([, ok]) => !ok).map(([n]) => n);
  const rwy = { len: 1800, width: 45 }, ppm = 4096 / 1800, A = runwayTexture(rwy, '05R', '23L', 101);
  t('a runway strip: its markings and its asphalt', need([['left edge', white(at(A, 16, 2000))], ['right edge', white(at(A, 496, 2000))], ['centreline', white(at(A, 256, 135 * ppm))], ['centreline gap', grey(at(A, 256, 160 * ppm))],
    ['threshold bar', white(at(A, 43, 40))], ['its gap', grey(at(A, 57, 40))], ['the far threshold bar', white(at(A, 43, 4096 - 40))], ['aiming point', white(at(A, 358, 900))], ['far aiming point', white(at(A, 154, 4096 - 900))], ['asphalt', grey(at(A, 100, 2000))]]));
  { const d = A.image.data, seen = new Set(); for (let x = 100; x < 200; x++) seen.add(at(A, x, 2000)[0]); t('the same seed, the same bytes; another, others', need([['the same', same(A, runwayTexture(rwy, '05R', '23L', 101))], ['another', !same(A, runwayTexture(rwy, '05R', '23L', 301))], ['opaque', d[3] === 255 && d[d.length - 1] === 255], ['grit', seen.size > 5]])); }
  { const T = taxiTexture('taxi', 1800), C = taxiTexture('conn'); t('the taxiway and a connector', need([['centreline', yellow(at(T, 64, 100))], ['edges', yellow(at(T, 5, 100)) && yellow(at(T, 122, 100))], ['paving', grey(at(T, 30, 100))], ["connector's centreline", yellow(at(C, 64, 50))], ['hold-short bar', yellow(at(C, 30, 172)) && yellow(at(C, 30, 180))], ['its dashes', yellow(at(C, 4, 190)) && grey(at(C, 12, 190))], ['repeats', T.repeat.y === 45]])); }
  const S = 1024 / 232, X = (x) => (x - 98) * S, Z = (z) => ((z + 200) * 2048) / 400, P = apronTexture(null);
  t("the apron: its lines where STANDS says", need([['taxi lane', [-190, 3, 190].every((z) => yellow(at(P, X(128), Z(z))))], ...STANDS.flatMap(([x, z], k) => [[`stand ${k} stop bar`, yellow(at(P, X(x + 14), Z(z + 3)))], [`stand ${k} lead-in`, yellow(at(P, X(170), Z(z)))], [`stand ${k} box`, red(at(P, X(x - 14), Z(z - 14) + 30))]]),
    ['road dashes', at(P, X(258), Z(-198) + 4)[0] > 180 && at(P, X(258), Z(-198) + 20)[0] < 130], ['hatched zone', yellow(at(P, X(262), Z(-130)))], ['concrete', grey(at(P, X(110), Z(-100) + 9))], ['the same every time', same(P, apronTexture(null))]]));
  // lettering: '05R' near end upright, '23L' far end turned about; a stand's name turned a quarter, its top away from the taxi lane
  const g = madeUp(), L = runwayTexture(rwy, '05R', '23L', 101, g), near = 4096 - 60 * ppm, far = 60 * ppm, ink = (p) => p[0] > 180 && p[1] > 180 && p[2] > 180;
  t('runway numbers: where they belong, the right way up and round', need([['near number', ink(at(L, 235, near - 24))], ['not mirrored', !ink(at(L, 243, near - 24))], ['not upside down', !ink(at(L, 235, near - 7))], ['far number', ink(at(L, 276, far + 24))], ['far not mirrored', !ink(at(L, 268, far + 24))], ['far turned about', !ink(at(L, 276, far + 7))], ['none without the sheet', !ink(at(A, 235, near - 24)) && !ink(at(A, 276, far + 24))]]));
  { const Q = apronTexture(g), [x, z] = STANDS[0], tx = X(x + 20), ty = Z(z); t('stand names', need([['name', yellow(at(Q, tx + 12, ty - 11))], ['top away from the lane', !yellow(at(Q, tx + 4, ty - 11))], ['not mirrored', !yellow(at(Q, tx + 12, ty - 4))], ['none without the sheet', !yellow(at(P, tx + 12, ty - 11))]])); }
  { const names = [...STANDS.map(([, z]) => standName(z)), ...Array.from({ length: 36 }, (_, i) => String(i + 1).padStart(2, '0') + 'LRC')].join(''), no = [...new Set(names)].filter((c) => !SHEET.glyphs.includes(c)); t('the sheet has every glyph a name can need', no); }
  { const G = apronGlow(), [mx, mz] = APRON_MASTS[0], gx = ((mx + 34 - 98) * 256) / 232, gz = ((mz + 20 + 200) * 512) / 400, c = at(G, gx, gz); t("the floodlights' glow", need([['warm under a lamp', c[0] > 30 && c[0] > c[1] && c[1] > c[2]], ['fading', at(G, gx, gz + 30)[0] < c[0] && at(G, gx, gz + 30)[0] > 0], ['dark between', is(at(G, 128, 150), 0, 0, 0)]])); }
  return out;
}
