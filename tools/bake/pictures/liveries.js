// Painters of the game's stored pictures (tools/bake/pictures.py): what the stock paint schemes have drawn on them (a picture a scheme, its drawings where src/liveries.js artPlace has them), and the
// registrations bodies wear, dark for light paint and light for dark (kern/build/shop.h PM.reg).
import { LIVERIES, artPlace } from '../../../src/liveries.js';
import '../../../src/stockLiveries.js';
import { REGS } from '../../../src/pictures.js';

// ---------- art helpers ----------
const FONT = '"Arial Black", "Helvetica Neue", Impact, Arial, sans-serif';
const ART = {
  // text centred in the box, squeezed to fit; opts: fill, stroke, strokeW, italic, weight, font, shadow
  text: (txt, w, h, o = {}) => ({ w, h, draw(g) {
    g.font = `${o.italic ? 'italic ' : ''}${o.weight || 900} ${Math.round(h * (o.scale || 0.78))}px ${o.font || FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const tw = g.measureText(txt).width, k = Math.min(1, (w * 0.96 - (o.strokeW || 0) * 2) / tw);
    g.translate(w / 2, h / 2 + h * 0.04); g.scale(k, 1);
    if (o.shadow) { g.fillStyle = o.shadow; g.fillText(txt, h * 0.05, h * 0.05); }
    if (o.stroke) { g.lineJoin = 'round'; g.lineWidth = o.strokeW || h * 0.1; g.strokeStyle = o.stroke; g.strokeText(txt, 0, 0); }
    g.fillStyle = o.fill || '#fff'; g.fillText(txt, 0, 0);
  } }),
  // racing number in a disc (or rounded square): bg, fg, ring colour
  number: (txt, s, o = {}) => ({ w: s, h: s, draw(g) {
    const r = s / 2 - 4; g.fillStyle = o.ring || '#111'; g.beginPath(); o.square ? g.roundRect(4, 4, s - 8, s - 8, s * 0.12) : g.arc(s / 2, s / 2, r, 0, 7); g.fill();
    g.fillStyle = o.bg || '#fff'; g.beginPath(); o.square ? g.roundRect(s * 0.08, s * 0.08, s * 0.84, s * 0.84, s * 0.09) : g.arc(s / 2, s / 2, r * 0.86, 0, 7); g.fill();
    g.font = `italic 900 ${Math.round(s * 0.62)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const tw = g.measureText(txt).width, k = Math.min(1, (s * 0.72) / tw); g.translate(s / 2, s / 2 + s * 0.04); g.scale(k, 1);
    g.fillStyle = o.fg || '#111'; g.fillText(txt, 0, 0);
  } }),
  // sharkmouth, nose to the LEFT of the drawing (side projection puts image-left at the front)
  shark: (w, h) => ({ w, h, draw(g) {
    const top = (x) => h * (0.42 + 0.1 * Math.pow(x / w, 1.4)), bot = (x) => h * (0.5 + 0.42 * Math.sin(Math.PI * Math.pow(x / w, 0.8)) * (1 - 0.25 * x / w));
    const path = () => { g.beginPath(); g.moveTo(0, h * 0.47); for (let x = 0; x <= w; x += 4) g.lineTo(x, top(x)); for (let x = w; x >= 0; x -= 4) g.lineTo(x, bot(x)); g.closePath(); };
    path(); g.fillStyle = '#b3101c'; g.fill();
    // throat shadow
    const gr = g.createLinearGradient(0, h * 0.45, 0, h); gr.addColorStop(0, 'rgba(60,0,0,0.6)'); gr.addColorStop(1, 'rgba(60,0,0,0)'); g.fillStyle = gr; path(); g.fill();
    // teeth along both jaws
    g.fillStyle = '#fbfbf6'; g.strokeStyle = '#222'; g.lineWidth = 2;
    const N = 11;
    for (let i = 0; i < N; i++) {
      const x0 = (i / N) * w * 0.98 + w * 0.01, x1 = ((i + 1) / N) * w * 0.98 + w * 0.01, xm = (x0 + x1) / 2;
      const tl = h * (0.12 + 0.12 * Math.sin(Math.PI * (i + 0.5) / N));
      g.beginPath(); g.moveTo(x0, top(x0) - 1); g.lineTo(x1, top(x1) - 1); g.lineTo(xm, top(xm) + tl); g.closePath(); g.fill(); g.stroke();
      if (i > 0 && i < N - 1) { g.beginPath(); g.moveTo(x0, bot(x0) + 1); g.lineTo(x1, bot(x1) + 1); g.lineTo(xm, bot(xm) - tl * 0.9); g.closePath(); g.fill(); g.stroke(); }
    }
    path(); g.strokeStyle = '#0d0d0f'; g.lineWidth = h * 0.035; g.stroke();
    // the eye: white, black pupil, a mean brow
    const ex = w * 0.62, ey = h * 0.2, er = h * 0.12;
    g.fillStyle = '#fbfbf6'; g.beginPath(); g.ellipse(ex, ey, er * 1.25, er, -0.15, 0, 7); g.fill(); g.lineWidth = h * 0.03; g.strokeStyle = '#0d0d0f'; g.stroke();
    g.fillStyle = '#0d0d0f'; g.beginPath(); g.arc(ex - er * 0.35, ey + er * 0.1, er * 0.55, 0, 7); g.fill();
    g.beginPath(); g.moveTo(ex - er * 1.6, ey - er * 0.6); g.lineTo(ex + er * 1.5, ey - er * 1.5); g.lineTo(ex + er * 1.4, ey - er * 0.9); g.closePath(); g.fill();
  } }),
  // a five-pointed star (stencil-style insignia)
  star: (s, o = {}) => ({ w: s, h: s, draw(g) {
    if (o.disc) { g.fillStyle = o.disc; g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 2, 0, 7); g.fill(); }
    g.fillStyle = o.fill || '#fff'; g.beginPath();
    for (let i = 0; i < 10; i++) { const r = (i % 2 ? 0.2 : 0.48) * s * (o.disc ? 0.85 : 1), a = -Math.PI / 2 + (i * Math.PI) / 5; g.lineTo(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r); }
    g.closePath(); g.fill();
  } }),
  // anything else: a custom draw(ctx, w, h)
  custom: (w, h, draw) => ({ w, h, draw: (g) => draw(g, w, h) }),
};

// ---------- drawings ----------
// lightning bolt pointing to the right of the drawing (towards the tail on the left side)
const bolt = (w, h, fill = '#f2b705', edge = '#111') => ART.custom(w, h, (g) => {
  const P = [[0.02, 0.42], [0.42, 0.3], [0.38, 0.5], [0.72, 0.36], [0.68, 0.55], [0.98, 0.5], [0.62, 0.78], [0.66, 0.6], [0.32, 0.74], [0.36, 0.56], [0.02, 0.62]];
  g.beginPath(); P.forEach(([x, y], i) => (i ? g.lineTo(x * w, y * h) : g.moveTo(x * w, y * h))); g.closePath();
  g.lineJoin = 'round'; g.lineWidth = h * 0.06; g.strokeStyle = edge; g.stroke(); g.fillStyle = fill; g.fill();
});
// A star field (seeded, so every build looks the same) that reads as sparkle, not dirt: a few big four-point twinkles
// with long thin rays, some five-point stars, a sprinkling of pin-prick dots, each with a soft glow round it. n is the
// number of stars and twinkles; sizes vary over 1:4. Use it with a decal layer's glow so they shine.
const starField = (w, h, n, cols) => ART.custom(w, h, (g) => {
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), pts = [];
  const free = (x, y, r) => pts.every(([px, py, pr]) => Math.hypot(px - x, py - y) > (pr + r) * 1.3); // keep them apart: sparse, not clumped
  const glow = (x, y, r, c) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, c + '88'); gr.addColorStop(0.25, c + '30'); gr.addColorStop(1, c + '00'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const star = (x, y, r, pointsN, inner) => { g.beginPath(); for (let k = 0; k < pointsN * 2; k++) { const a = -Math.PI / 2 + (k * Math.PI) / pointsN, rr = k % 2 ? r * inner : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); g.fill(); };
  for (let i = 0, tries = 0; i < n && tries < n * 40; tries++) {
    const big = i < Math.max(2, Math.round(n * 0.18)), r = (big ? 0.12 + rnd() * 0.05 : 0.03 + rnd() * 0.035) * h, x = r + rnd() * (w - 2 * r), y = r + rnd() * (h - 2 * r);
    if (!free(x, y, r)) continue;
    pts.push([x, y, r]); const c = cols[i % cols.length]; i++;
    glow(x, y, r * (big ? 0.75 : 1.0), c);
    g.fillStyle = c;
    if (big) { star(x, y, r, 4, 0.16); g.fillStyle = '#ffffff'; star(x, y, r * 0.45, 4, 0.3); } // a twinkle: long rays and a white-hot centre
    else { star(x, y, r * 0.75, 5, 0.45); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x, y, r * 0.16, 0, 7); g.fill(); }
  }
  for (let i = 0; i < n * 1.5; i++) { const x = rnd() * w, y = rnd() * h, r = (0.005 + rnd() * 0.006) * h; if (!free(x, y, r * 2)) continue; glow(x, y, r * 3, cols[i % cols.length]); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
});
// googly eyes and a big grin (nose to the left)
const face = ART.custom(640, 420, (g, w, h) => {
  for (const [x, y, r] of [[0.62, 0.3, 0.2]]) {
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x * w, y * h, r * h, 0, 7); g.fill(); g.lineWidth = h * 0.025; g.strokeStyle = '#111'; g.stroke();
    g.fillStyle = '#111'; g.beginPath(); g.arc((x - 0.06) * w, (y + 0.05) * h, r * h * 0.5, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc((x - 0.08) * w, (y + 0.0) * h, r * h * 0.14, 0, 7); g.fill();
  }
  g.beginPath(); g.moveTo(0.06 * w, 0.62 * h); g.quadraticCurveTo(0.3 * w, 0.98 * h, 0.7 * w, 0.72 * h); g.quadraticCurveTo(0.35 * w, 0.82 * h, 0.06 * w, 0.62 * h);
  g.fillStyle = '#7a0d2a'; g.fill(); g.lineWidth = h * 0.025; g.strokeStyle = '#111'; g.stroke();
  g.fillStyle = '#fff'; for (let i = 0; i < 4; i++) { const x = (0.2 + i * 0.1) * w; g.fillRect(x, 0.69 * h + i * 0.012 * h, 0.06 * w, 0.06 * h); }
});
// monster-truck grille: a shark grin across the front (the headlights are modelled on the body) (front projection: drawing as seen from ahead)
const grin = ART.custom(900, 360, (g, w, h) => {
  g.fillStyle = '#111'; g.beginPath(); g.roundRect(0.02 * w, 0.04 * h, 0.96 * w, 0.92 * h, h * 0.18); g.fill();
  g.fillStyle = '#9b0f1c'; g.beginPath(); g.roundRect(0.17 * w, 0.14 * h, 0.66 * w, 0.72 * h, h * 0.16); g.fill();
  g.fillStyle = '#fbfbf6'; g.strokeStyle = '#222'; g.lineWidth = 3; const N = 8, x0 = 0.17 * w, W = 0.66 * w;
  for (let i = 0; i < N; i++) { const a = x0 + (i / N) * W, b = a + W / N, m = (a + b) / 2;
    g.beginPath(); g.moveTo(a, 0.14 * h); g.lineTo(b, 0.14 * h); g.lineTo(m, 0.48 * h); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(a, 0.86 * h); g.lineTo(b, 0.86 * h); g.lineTo(m, 0.54 * h); g.closePath(); g.fill(); g.stroke(); }
});
// airline tail logo: an orange-ringed disc with a white paper plane
const planeLogo = ART.custom(512, 512, (g, s) => {
  g.fillStyle = '#ff8a1f'; g.beginPath(); g.arc(s / 2, s / 2, s * 0.47, 0, 7); g.fill();
  g.fillStyle = '#16306e'; g.beginPath(); g.arc(s / 2, s / 2, s * 0.4, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0.2 * s, 0.56 * s); g.lineTo(0.8 * s, 0.3 * s); g.lineTo(0.5 * s, 0.76 * s); g.lineTo(0.46 * s, 0.6 * s); g.closePath(); g.fill();
  g.fillStyle = '#c9d3e6'; g.beginPath(); g.moveTo(0.46 * s, 0.6 * s); g.lineTo(0.8 * s, 0.3 * s); g.lineTo(0.42 * s, 0.7 * s); g.closePath(); g.fill();
});

// ---------- each scheme's ----------
const ARTS = {
  kestrel: { num: ART.text('21', 260, 160, { fill: '#f4f4f0', italic: true }), title: ART.text('KESTREL', 600, 130, { fill: '#1d4e89', italic: true }) },
  viper: { shark: ART.shark(640, 300), bolt: bolt(512, 200), num: ART.text('07', 256, 160, { fill: '#f4f4f0' }) },
  tempest: { title: ART.text('TEMPEST', 600, 140, { fill: '#f2b705', stroke: '#111', strokeW: 10, italic: true }) },
  twinpod: { bolt: bolt(700, 180), one: ART.number('1', 200, { ring: '#f2b705' }), two: ART.number('2', 200, { ring: '#f2b705' }) },
  albatross: { title: ART.text('ALBATROSS', 700, 130, { fill: '#0f4f5c', italic: true }) },
  airline: { title: ART.text('SKYWRIGHT', 1000, 150, { fill: '#16306e', weight: 900 }), logo: planeLogo },
  centipede: { face, title: ART.text('CENTIPEDE', 1000, 150, { fill: '#f2b705', stroke: '#2c0f40', strokeW: 12, italic: true }) },
  firecracker: { stars: starField(512, 512, 26, ['#f2b705', '#fff6c8', '#ffd24a']), title: ART.text('FIRECRACKER', 900, 140, { fill: '#f4f4f0', stroke: '#7a0a05', strokeW: 10, italic: true }) },
  rescue: {
    rescue: ART.text('RESCUE', 700, 150, { fill: '#c8102e' }),
    cross: ART.custom(256, 256, (g, w) => {
      g.fillStyle = '#f4f4f0'; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 4, 0, 7); g.fill();
      g.fillStyle = '#c8102e'; const a = w * 0.13, b = w * 0.36; g.fillRect(w / 2 - a, w / 2 - b, a * 2, b * 2); g.fillRect(w / 2 - b, w / 2 - a, b * 2, a * 2);
    }),
    num: ART.text('R-08', 300, 120, { fill: '#f4f4f0' }),
  },
  buggy: {
    num: ART.number('8', 256, { bg: '#f4f4f0', fg: '#111', ring: '#e8601c' }),
    nitro: ART.text('NITRO', 400, 140, { fill: '#f2b705', stroke: '#111', strokeW: 14, italic: true }),
    wing: ART.text('SKYWRIGHT RACING', 900, 120, { fill: '#f4f4f0', italic: true }),
  },
  stardust: { title: ART.text('STARDUST', 900, 150, { fill: '#f4f4f0' }), x: ART.text('X-8', 300, 150, { fill: '#f4f4f0' }), stars: starField(512, 512, 16, ['#ffffff', '#cfdcff', '#fff1c4']) },
  chomper: { grin, title: ART.text('CHOMPER', 700, 160, { fill: '#f2b705', stroke: '#111', strokeW: 14, italic: true }) },
  racer: { num: ART.number('88', 256, { ring: '#c8102e' }), bolt: bolt(700, 180, '#c8102e') },
  rocket: { title: ART.text('SKYWRIGHT', 1000, 150, { fill: '#c8102e' }) },
  dirtbike: { num: ART.number('21', 256, { square: true, bg: '#f4f4f0', fg: '#111', ring: '#111' }), bolt: bolt(600, 200, '#f4f4f0', '#111'), title: ART.text('SKYWRIGHT', 700, 140, { fill: '#111', italic: true }) },
  sportbike: { num: ART.number('7', 256, { bg: '#f4f4f0', fg: '#1d4e89', ring: '#c8102e' }), title: ART.text('SKYWRIGHT', 900, 150, { fill: '#f4f4f0', italic: true }) },
  blackbird: { num: ART.text('71', 300, 160, { fill: '#c8202c' }), title: ART.text('SKYWRIGHT', 900, 120, { fill: '#d6d6d0' }), star: ART.star(256, { fill: '#e8e8e2' }) },
};
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
export function art(id) {
  const { W, H, at } = artPlace(LIVERIES[id].art), [c, g] = canvas(W, H); for (const [k, [px, py, w, h]] of Object.entries(at)) { const it = ARTS[id][k]; if (it.w !== w || it.h !== h) throw new Error(`${id} ${k}: ${it.w} x ${it.h}, not ${w} x ${h}`); g.save(); g.translate(px, py); g.beginPath(); g.rect(0, 0, w, h); g.clip(); it.draw(g, w, h); g.restore(); } return c;
}
export function letters(text, dark) {
  const w = 1024, h = 256, [c, g] = canvas(w, h); g.font = 'bold 200px "Arial Narrow", Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const k = Math.min(1, (w * 0.94) / g.measureText(text).width);
  g.translate(w / 2, h / 2 + 8); g.scale(k, 1); g.fillStyle = dark ? '#1c2129' : '#f4f4f0'; g.fillText(text, 0, 0); return c;
}
export const paint = { ...Object.fromEntries(Object.keys(ARTS).map((id) => ['livery-' + id, () => art(id)])), ...Object.fromEntries(Object.values(REGS).flatMap((t) => [['reg-' + t + '-dark', () => letters(t, true)], ['reg-' + t + '-light', () => letters(t, false)]])) };
export const from = { REGS, art: Object.fromEntries(Object.keys(ARTS).map((id) => [id, artPlace(LIVERIES[id].art)])) };
