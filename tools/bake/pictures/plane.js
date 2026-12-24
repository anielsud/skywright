// Painters of the game's stored pictures (tools/bake/pictures.py): the plane's windows, markings, tyres, dials, soot and wear, and what other surfaces share (src/planeMaterials.js, src/materials.js).
import { mulberry32 } from '../../../src/noise.js';
import { noisesK } from '../../../src/pixelK.js';

// Cabin windows for airliner tubes: channel-0 lathe UVs (u along the body 0..1, v around: 0 top, 0.25 right, 0.75 left).
function windowTexture(count) {
    const w = 2048, h = 512, c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), exitI = Math.round(count * 0.47);
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    // canvas y = (1 - v) * h because CanvasTexture flips Y; rows sit just above the side midline
    for (const yc of [(1 - 0.236) * h, (1 - 0.764) * h]) {
      // cheatline below the windows
      g.fillStyle = 'rgba(40,52,70,0.55)'; const below = yc > h / 2 ? -1 : 1; // canvas direction of 'down the fuselage side' for this row
      g.fillRect(w * 0.06, yc + below * 17 - 3, w * 0.9, 6);
      for (let i = 0; i < count; i++) {
        const x = w * (0.19 + 0.62 * (i / (count - 1)));
        if (i === exitI) continue; // overwing exit
        g.fillStyle = '#8f98a3'; g.beginPath(); g.roundRect(x - 11, yc - 10, 22, 20, 8); g.fill();
        const gr = g.createLinearGradient(0, yc - 8 * below, 0, yc + 8 * below); gr.addColorStop(0, '#2c3e52'); gr.addColorStop(0.45, '#121a24'); gr.addColorStop(1, '#0b1118');
        g.fillStyle = gr; g.beginPath(); g.roundRect(x - 9, yc - 8, 18, 16, 7); g.fill();
      }
      // doors: front, overwing exit, rear
      g.strokeStyle = '#7d8691'; g.lineWidth = 2;
      for (const [fx, dw, dh] of [[0.15, 70, 76], [0.19 + 0.62 * (exitI / (count - 1)), 38, 46], [0.845, 64, 72]]) { g.beginPath(); g.roundRect(w * fx - dw / 2, yc - dh / 2 + below * 18, dw, dh, 9); g.stroke(); }
      g.fillStyle = '#1b2430'; for (const fx of [0.15, 0.845]) { g.beginPath(); g.roundRect(w * fx - 8, yc - 8, 16, 16, 6); g.fill(); }
    }
    return c;
}

function roundelTexture() {
    const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
    const g = c.getContext('2d');
    for (const [rr, col] of [[0.48, '#f2f2ee'], [0.44, '#1d4e89'], [0.29, '#f2f2ee'], [0.15, '#c8102e']]) { g.fillStyle = col; g.beginPath(); g.arc(s / 2, s / 2, rr * s, 0, 7); g.fill(); }
    return c;
}
function tyreTexture() {
  // TorusGeometry: u runs around the wheel, v around the tube (v = 0/1 is the tread). R = bump, G = roughness.
  // Sidewalls (v ~ 0.25 / 0.75): a moulded rib near the rim and a band of raised lettering.
  const w = 256, h = 128, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), img = g.createImageData(w, h), rnd = mulberry32(7), glyph = [];
  for (let x = 0; x < w; x++) glyph.push((x % 64) < 40 && rnd() < 0.55); // little blocks of 'letters', three words round the tyre
  for (let y = 0; y < h; y++) {
    const v = y / h, d = Math.min(v, 1 - v); // distance from tread centre
    const groove = d < 0.12 && [0.02, 0.06, 0.1].some((q) => Math.abs(d - q) < 0.008);
    for (let x = 0; x < w; x++) {
      const rib = Math.abs(d - 0.31) < 0.006, letter = d > 0.2 && d < 0.24 && glyph[x] && ((y >> 1) + (x >> 2)) % 3 !== 0;
      const R = groove ? 60 : rib ? 255 : letter ? 250 : 230, G = d < 0.13 ? 255 : letter ? 150 : 200;
      const i = (y * w + x) * 4; img.data[i] = R; img.data[i + 1] = G; img.data[i + 2] = 0; img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

// Brushed-metal roughness streaks (G channel), planar or cylinder UVs.
function brushedTexture() {
  const W = 256, c = document.createElement('canvas'); c.width = c.height = W;
  const g = c.getContext('2d'), img = g.createImageData(W, W), rnd = mulberry32(3), row = new Float32Array(W);
  for (let y = 0; y < W; y++) row[y] = rnd();
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const v = 150 + (row[y] - 0.5) * 70 + (rnd() - 0.5) * 20 + Math.sin((x / W) * Math.PI * 2 * 3 + row[(y * 7) % W] * 6) * 8, i = (y * W + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.max(0, Math.min(255, v)); img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
function dialTexture() {
    const S = 64, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
    g.fillStyle = '#0c0d0f'; g.fillRect(0, 0, S, S);
    g.strokeStyle = '#d8d8d0'; g.lineWidth = 3; g.beginPath(); g.arc(32, 32, 28, 0, 7); g.stroke();
    g.lineWidth = 2; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.beginPath(); g.moveTo(32 + Math.cos(a) * 20, 32 + Math.sin(a) * 20); g.lineTo(32 + Math.cos(a) * 26, 32 + Math.sin(a) * 26); g.stroke(); }
    // (the needle is geometry: partDetail.openCockpitBuild, liveDisplays.js)
    return c;
}
// (a W x H picture's points: x, y by the texel, y0 the first row's)
const grid = (W, H, dx, dy, y0 = 0) => [Float64Array.from({ length: W * H }, (_, i) => (i % W) * dx), Float64Array.from({ length: W * H }, (_, i) => y0 + Math.floor(i / W) * dy)];
// u = along the streak (0 at the exhaust), v = across (0..1). alphaMap reads G.
function sootTexture() {
    const W = 256, H = 64, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), img = g.createImageData(W, H), N = noisesK(9, 3, ...grid(W, H, 3 / W, 14 / H, -7));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H - 0.5, streak = 0.75 + 0.25 * N[y * W + x];
      const a = Math.pow(1 - u, 1.4) * Math.exp(-(v * v) / (0.02 + u * 0.06)) * streak * Math.min(1, u * 25);
      const i = (y * W + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.max(0, Math.min(255, a * 300)); img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
}
// Non-slip walkway: dark grey grit with a black border line, "NO STEP" style hatching ends.
function walkwayTexture() {
    const W = 128, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), rnd = mulberry32(21);
    g.fillStyle = 'rgba(52,54,57,1)'; g.fillRect(6, 6, W - 12, H - 12);
    for (let i = 0; i < 2500; i++) { const v = 40 + rnd() * 40 | 0; g.fillStyle = `rgb(${v},${v},${v + 2})`; g.fillRect(6 + rnd() * (W - 12), 6 + rnd() * (H - 12), 1.5, 1.5); }
    g.strokeStyle = '#141414'; g.lineWidth = 4; g.strokeRect(3, 3, W - 6, H - 6);
    return c;
}
// Leading-edge erosion: solid along the edge (u = 0.5), breaking up into chips towards both borders.
function wearTexture() {
    const W = 512, H = 64, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), img = g.createImageData(W, H), N = noisesK(13, 3, ...grid(W, H, 1 / 18, 1 / 6));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const d = Math.abs(y / H - 0.5) * 2, k = N[y * W + x] * 0.5 + 0.5;
      const a = d < 0.35 ? 1 : k > 0.35 + (d - 0.35) * 1.2 ? 1 : 0, i = (y * W + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = a * 255; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
}
// ---------- shared surfaces ----------
function grimeTexture() {
  const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d'), img = g.createImageData(s, s), X = new Float64Array(s * s), Y = new Float64Array(s * s);
  /* (tileable-ish by sampling on a torus) */
  for (let y = 0, i = 0; y < s; y++) { const b = (y / s) * Math.PI * 2, cb = Math.cos(b) * 0.7, sb = Math.sin(b) * 0.7; for (let x = 0; x < s; x++, i++) { const a = (x / s) * Math.PI * 2; X[i] = Math.cos(a) * 1.5 + cb; Y[i] = Math.sin(a) * 1.5 + sb; } }
  const R = mulberry32(17), V = noisesK(7, 4, X, Y); for (let i = 0; i < s * s; i++) { const k = 200 + V[i] * 40 + (R() - 0.5) * 10, o = i * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = k; img.data[o + 3] = 255; }
  g.putImageData(img, 0, 0);
  return c;
}
// Panel seams and rivet lines (bump map) so bodies read as real aircraft skins.
function panelTexture() {
  const s = 512, c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
  g.strokeStyle = '#3a3a3a'; g.lineWidth = 2;
  for (let x = 0; x <= s; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, s); g.stroke(); }
  for (let y = 0; y <= s; y += 128) { g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke(); }
  for (let y = 32; y < s; y += 128) for (let x = 0; x < s; x += 64) { g.beginPath(); g.moveTo(x + 6, y + 40); g.lineTo(x + 58, y + 40); g.stroke(); }
  g.fillStyle = '#5c5c5c';
  for (let x = 0; x <= s; x += 64) for (let y = 4; y < s; y += 9) { g.beginPath(); g.arc(x + 5, y, 1.2, 0, 7); g.fill(); }
  for (let y = 0; y <= s; y += 128) for (let x = 4; x < s; x += 9) { g.beginPath(); g.arc(x, y + 5, 1.2, 0, 7); g.fill(); }
  return c;
}
// Soft round puff (clouds, smoke)
function puffTexture() {
    const s = 128, c = document.createElement('canvas'); c.width = c.height = s;
    const g = c.getContext('2d');
    const img = g.createImageData(s, s), at = Float64Array.from({ length: s * s }, (_, i) => (i % s) / 28), N = noisesK(3, 4, at, at.map((_, i) => Math.floor(i / s) / 28));
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const dx = x / s - 0.5, dy = y / s - 0.5, r = Math.sqrt(dx * dx + dy * dy) * 2;
      const nn = N[y * s + x] * 0.35;
      let a = Math.max(0, 1 - (r + nn * 0.6)); a = a * a * (3 - 2 * a);
      const i = (y * s + x) * 4;
      const shade = 230 + 25 * (0.5 - dy) ;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.min(255, shade); img.data[i + 3] = a * 255;
    }
    g.putImageData(img, 0, 0);
    return c;
}

function glowTexture() {
    const s = 64, c = document.createElement('canvas'); c.width = c.height = s;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
    return c;
}
export const from = {};
export const paint = { 'windows-46': () => windowTexture(46), roundel: roundelTexture, tyre: tyreTexture, brushed: brushedTexture, dial: dialTexture, soot: sootTexture, walkway: walkwayTexture, wear: wearTexture, grime: grimeTexture, panels: panelTexture, puff: puffTexture, glow: glowTexture };
