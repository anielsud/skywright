// Painters of the game's stored pictures (tools/bake/pictures.py): the stunt parks' ground and their signs, a picture a style (tools/models/parks/plan.mjs has where each sign is), and the water park's.
import { ADS, ATLAS, TALL, THEME_SIGNS } from '../../models/parks/plan.mjs';
import { mulberry32 } from '../../../src/noise.js';
import { waveSum } from '../../../src/waves.js';

function dirtCanvas() { // tileable: integer-frequency waves with random phases, plus grit and pebbles
  const s = 256, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d'), r = mulberry32(5);
  const waves = []; for (let k = 0; k < 24; k++) { const f = 1 + Math.floor(r() * (k < 8 ? 4 : 18)); waves.push([f * Math.cos(r() * 7), f * Math.sin(r() * 7), r() * 7, 1 / Math.sqrt(f)].map((v, i) => (i < 2 ? Math.round(v) : v))); }
  const img = g.createImageData(s, s);
  const sum = waveSum(s, waves.map(([a, b, p, w]) => [a, b, w, p - Math.PI / 2])); /* (sin as a cosine) */
  for (let i = 0; i < s * s; i++) {
    const n = sum[i];
    const v = 196 + n * 9 + (r() - 0.5) * 34;
    img.data[i * 4] = v; img.data[i * 4 + 1] = v * 0.96; img.data[i * 4 + 2] = v * 0.91; img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  for (let k = 0; k < 220; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '90,66,46' : '246,236,220'},${0.12 + r() * 0.18})`; g.beginPath(); g.arc(r() * s, r() * s, 0.5 + r() * 1.4, 0, 7); g.fill(); }
  return c;
}
// each theme's lettering: [background, letters, edge] per board
const STYLE = {
  classic: { font: '"Arial Black", Impact, sans-serif', name: ['#d81e24', '#ffd21e'], start: ['#111111', '#ffffff', '#ffd21e'], loop: ['#1f6fd8', '#ffd21e'], jump: ['#b4553a', '#ffffff', '#ffd21e'], wall: ['#2a86f0', '#ffffff'], banked: ['#22b04a', '#ffffff'], tabletop: ['#ff7a1a', '#ffffff'], whoops: ['#8a4ad8', '#ffd21e'] },
  graffiti: { font: 'Impact, "Arial Black", sans-serif', name: ['#2b2b30', '#ff2d95'], start: ['#2b2b30', '#c6ff1a'], loop: ['#3a2b55', '#18e0e0'], jump: ['#2b2b30', '#ffb000'], wall: ['#2b3a3a', '#ff2d95'], banked: ['#2b2b30', '#c6ff1a'], tabletop: ['#2b2b30', '#18e0e0'], whoops: ['#3a2b55', '#ffd21e'], graffiti: true },
  alpine: { font: 'Georgia, "Times New Roman", serif', name: ['#7a4e2a', '#ffffff', '#d52b1e'], start: ['#d52b1e', '#ffffff'], loop: ['#d52b1e', '#ffffff'], jump: ['#7a4e2a', '#ffffff', '#d52b1e'], wall: ['#5e6c34', '#ffffff'], banked: ['#5e6c34', '#ffffff'], tabletop: ['#7a4e2a', '#ffffff'], whoops: ['#7a4e2a', '#ffd21e'], wood: true },
  tropical: { font: '"Arial Black", Impact, sans-serif', name: ['#6a4424', '#ffd23a', '#22c7b8'], start: ['#22c7b8', '#ffffff'], loop: ['#12a5c8', '#ffd23a'], jump: ['#3a3533', '#ff6f61', '#ffd23a'], wall: ['#ff6f61', '#ffffff'], banked: ['#3fbf5a', '#ffffff'], tabletop: ['#ff9f1c', '#ffffff'], whoops: ['#22c7b8', '#ffffff'], wood: true },
};
function board(signs) {
  const S = 1024, H = S * TALL, c = document.createElement('canvas'); c.width = S; c.height = H; const g = c.getContext('2d');
  const st = STYLE[signs.style] || STYLE.classic, words = { name: signs.name, start: 'START', loop: 'LOOP', jump: signs.jump, wall: signs.wall, banked: 'BANKED TURN', tabletop: 'TABLETOP', whoops: 'WHOOPS!', ...signs.words }; // (signs.words: a park's own boards, e.g. the water park's)
  const rnd = mulberry32(17);
  const box = (r, bg, fg, text, size, edge = '#ffffff') => {
    const x = r[0] * S, y = Math.round((1 - r[3]) * H), w = (r[2] - r[0]) * S, h = Math.round((r[3] - r[1]) * H);
    g.fillStyle = bg; g.fillRect(x, y, w, h);
    if (st.wood) for (let k = 0; k < h; k += 14) { g.fillStyle = `rgba(0,0,0,${0.06 + rnd() * 0.08})`; g.fillRect(x, y + k, w, 2); } // planks
    if (st.graffiti) for (let k = 0; k < 30; k++) { g.fillStyle = `rgba(255,255,255,${0.03 + rnd() * 0.05})`; g.fillRect(x + rnd() * w, y + rnd() * h, 6 + rnd() * 40, 3 + rnd() * 10); } // a scuffed wall
    if (!st.graffiti) { g.strokeStyle = edge; g.lineWidth = 10; g.strokeRect(x + 8, y + 8, w - 16, h - 16); }
    g.font = `900 ${size}px ${st.font}`; size = Math.min(size, (size * (w - 60)) / g.measureText(text).width); // (fit the board)
    g.font = `900 ${size}px ${st.font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const tx = x + w / 2, ty = y + h / 2 + size * 0.04;
    if (st.graffiti) { // spray paint: a fat dark outline, a bright drop shadow, a two-tone fill and drips
      g.save(); g.translate(tx, ty); g.rotate(-0.04); g.transform(1, 0, -0.12, 1, 0, 0);
      g.lineJoin = 'round'; g.lineWidth = size * 0.3; g.strokeStyle = '#111'; g.strokeText(text, 4, 4);
      g.lineWidth = size * 0.16; g.strokeStyle = '#ffffff'; g.strokeText(text, 0, 0);
      const gr = g.createLinearGradient(0, -size / 2, 0, size / 2); gr.addColorStop(0, fg); gr.addColorStop(1, '#ffd21e');
      g.fillStyle = gr; g.fillText(text, 0, 0); g.restore();
      g.fillStyle = fg; for (let k = 0; k < 7; k++) { const dx = x + 40 + rnd() * (w - 80), dl = 10 + rnd() * h * 0.25; g.fillRect(dx, ty + size * 0.3, 4, dl); g.beginPath(); g.arc(dx + 2, ty + size * 0.3 + dl, 4, 0, 7); g.fill(); }
      return;
    }
    g.lineWidth = size * 0.12; g.strokeStyle = '#111'; g.fillStyle = fg; g.strokeText(text, tx, ty); g.fillText(text, tx, ty);
  };
  const sizes = { name: 170, start: 92, loop: 100, jump: 96, wall: 74, banked: 62, tabletop: 76, whoops: 80 };
  for (const k of Object.keys(sizes)) box(ATLAS[k], st[k][0], st[k][1], words[k], sizes[k], st[k][2]);
  const R = (k) => { const r = ATLAS[k]; return [r[0] * S, Math.round((1 - r[3]) * H), (r[2] - r[0]) * S, Math.round((r[3] - r[1]) * H)]; };
  // the lanes' names, and the sponsors: a colour of their own each, slanted, with a flash behind
  for (const [k, t] of [['crush', 'CAR CRUSH'], ['bus', 'BUS JUMP'], ['finish', 'FINISH'], ['yard', 'FREESTYLE']]) box(ATLAS[k], st.start[0], st.start[1], t, 76, st.start[2]);
  ADS.forEach((t, i) => { const [x, y, w, h] = R(`ad${i}`), [bg, fg, hot] = [['#0b1f5c', '#ffffff', '#ffd21e'], ['#1a1a1a', '#ff7a1a', '#ffffff'], ['#d81e24', '#ffffff', '#ffd21e'], ['#ffd21e', '#d81e24', '#ffffff'], ['#14803c', '#ffffff', '#c6ff1a'], ['#f4f4f4', '#12357a', '#e0262a']][i];
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = bg; g.fillRect(x, y, w, h); g.fillStyle = hot; for (const u of [0.02, 0.9]) { g.beginPath(); g.moveTo(x + w * u + 26, y); g.lineTo(x + w * u + 52, y); g.lineTo(x + w * u + 26, y + h); g.lineTo(x + w * u, y + h); g.fill(); }
    let z = 66; g.font = `italic 900 ${z}px "Arial Black", Impact, sans-serif`; z = Math.min(z, (z * (w - 130)) / g.measureText(t).width); g.font = `italic 900 ${z}px "Arial Black", Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = z * 0.14; g.strokeStyle = 'rgba(0,0,0,0.45)'; if (i < 5 && i !== 3) g.strokeText(t, x + w / 2 + 3, y + h / 2 + 5); g.fillStyle = fg; g.fillText(t, x + w / 2, y + h / 2 + 2); g.restore(); });
  // chevrons (boost pads) and a chequered start line
  { const [x, y, w, h] = R('chev'); g.fillStyle = '#1a1a1a'; g.fillRect(x, y, w, h); g.fillStyle = '#ffb000';
    for (let k = 0; k < 2; k++) { const y0 = y + h * (0.9 - k * 0.5); g.beginPath(); g.moveTo(x + w * 0.1, y0); g.lineTo(x + w * 0.5, y0 - h * 0.32); g.lineTo(x + w * 0.9, y0); g.lineTo(x + w * 0.9, y0 - h * 0.12); g.lineTo(x + w * 0.5, y0 - h * 0.44); g.lineTo(x + w * 0.1, y0 - h * 0.12); g.closePath(); g.fill(); } }
  { const [x, y] = R('check'), n = 8, q = (S * 0.25) / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#fff'; g.fillRect(x + i * q, y + j * q, q, q); } }
  // the daredevil jump (tools/models/parks/evel.mjs): its sign, stars on blue, a red-white-blue rocket chevron, the TV camera board, stripes
  { const [x, y, w, h] = R('daredevil'); g.fillStyle = '#0a2a6c'; g.fillRect(x, y, w, h);
    for (let k = 0; k < 7; k++) { g.fillStyle = k % 2 ? '#ffffff' : '#c8102e'; g.fillRect(x, y + h * 0.78 + k * (h * 0.22 / 7), w, h * 0.22 / 7 + 1); }
    g.fillStyle = '#ffffff'; for (let k = 0; k < 9; k++) star(g, x + 26 + k * (w - 52) / 8, y + 22, 10);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = '#111';
    for (const [t, yy, sz, cc] of [['DAREDEVIL', 0.33, 74, '#ffd21e'], ['CANYON JUMP', 0.6, 58, '#ffffff']]) { g.font = `900 ${sz}px "Arial Black", Impact, sans-serif`; g.strokeText(t, x + w / 2, y + h * yy); g.fillStyle = cc; g.fillText(t, x + w / 2, y + h * yy); } }
  { const [x, y, w, h] = R('stars'); g.fillStyle = '#0a2a6c'; g.fillRect(x, y, w, h); g.fillStyle = '#ffffff'; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) star(g, x + w * (0.18 + i * 0.32), y + h * (0.18 + j * 0.32), 13); }
  { const [x, y, w, h] = R('rocket'); g.fillStyle = '#0a2a6c'; g.fillRect(x, y, w, h);
    for (let k = 0; k < 2; k++) { const y0 = y + h * (0.92 - k * 0.48); g.fillStyle = k ? '#ffffff' : '#c8102e'; g.beginPath(); g.moveTo(x + w * 0.08, y0); g.lineTo(x + w * 0.5, y0 - h * 0.34); g.lineTo(x + w * 0.92, y0); g.lineTo(x + w * 0.92, y0 - h * 0.14); g.lineTo(x + w * 0.5, y0 - h * 0.48); g.lineTo(x + w * 0.08, y0 - h * 0.14); g.closePath(); g.fill(); } }
  { const [x, y, w, h] = R('tv'); g.fillStyle = '#111'; g.fillRect(x, y, w, h); g.fillStyle = '#c8102e'; g.beginPath(); g.arc(x + w * 0.2, y + h * 0.5, h * 0.14, 0, 7); g.fill();
    g.font = '900 52px "Arial Black", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff'; g.fillText('LIVE', x + w * 0.6, y + h * 0.52); }
  { const [x, y, w, h] = R('stripes'); for (let k = 0; k < 8; k++) { g.fillStyle = k % 2 ? '#ffffff' : '#c8102e'; g.fillRect(x + k * w / 8, y, w / 8 + 1, h); } }
  return c;
}
function star(g, x, y, r) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.42 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); g.fill(); }
export const from = { ADS, ATLAS, THEME_SIGNS };
export const paint = () => ({ 'stunt-dirt': dirtCanvas(), ...Object.fromEntries(Object.entries(THEME_SIGNS).map(([k, s]) => [`stunt-${k}`, board(s)])) });
