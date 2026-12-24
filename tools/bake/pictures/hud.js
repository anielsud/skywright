// Painters of the game's stored pictures (tools/bake/pictures.py): the fighter's head-up display: its pitch ladder and heading tape.
import { HUD_LADW as LADW } from '../../../src/liveHud.js';

// the pitch ladder by elevation (-90 at the bottom .. 90 at the top) and azimuth (-LADW .. LADW): the horizon line, and
// a rung every 5 degrees (solid above, dashed below, the ends turned towards the horizon), numbered. ~23 texels a
// degree up, 32 across: lines a tenth of a degree, as thin as a real HUD's
function ladder() {
  const W = 1024, H = 4096, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true });
  const X = (az) => W / 2 + (az / LADW) * (W / 2), Y = (el) => (1 - (el + 90) / 180) * H, ax = (W / (2 * LADW)) / (H / 180); // (ax: texels a degree across / up: the numbers drawn wider so they come out square)
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = 'butt';
  g.lineWidth = 3; g.beginPath(); g.moveTo(X(-LADW), Y(0)); g.lineTo(X(-1.4), Y(0)); g.moveTo(X(1.4), Y(0)); g.lineTo(X(LADW), Y(0)); g.stroke();
  g.font = '600 26px Helvetica, Arial, sans-serif'; g.textBaseline = 'middle';
  for (let p = -85; p <= 85; p += 5) {
    if (!p) continue; const y = Y(p), tick = (p > 0 ? 1 : -1) * 0.45 * (H / 180); g.lineWidth = 2.8; g.setLineDash(p < 0 ? [20, 14] : []);
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(X(s * 3.6), y + tick); g.lineTo(X(s * 3.6), y); g.lineTo(X(s * 0.9), y); g.stroke(); }
    g.setLineDash([]); const t = String(Math.abs(p));
    for (const [x0, al] of [[X(3.9), 'left'], [X(-3.9), 'right']]) { g.save(); g.translate(x0, y + (p > 0 ? 1 : -1) * 0.25 * (H / 180)); g.scale(ax, 1); g.textAlign = al; g.fillText(t, 0, 0); g.restore(); }
  }
  for (const p of [-90, 90]) { g.lineWidth = 2.3; g.beginPath(); g.arc(X(0), Y(p) + (p > 0 ? 20 : -20), 16, 0, 7); g.stroke(); }
  return c;
}
// the heading tape: 0..360 degrees across, ticks every 5, numbered every 10 (tens of degrees, as the F-16's), in a
// band 1.2 degrees tall
function tape() {
  const W = 4096, H = 128, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 3; g.font = '600 96px Helvetica, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const sq = (W / 360) * 3 / (H / 1.2); // (texels per HUD degree across (3 degrees of heading to one) / up: the numbers squeezed to come out square)
  for (let d = 0; d < 360; d += 5) { const x = (d / 360) * W; g.beginPath(); g.moveTo(x, H); g.lineTo(x, d % 10 ? H - 18 : H - 34); g.stroke(); if (!(d % 10)) { const s = String(d / 10).padStart(2, '0'); for (const xx of x < 60 ? [x, x + W] : [x]) { g.save(); g.translate(xx, 46); g.scale(sq, 1); g.fillText(s, 0, 0); g.restore(); } } }
  return c;
}
export const from = { LADW };
export const paint = { 'jet-ladder': ladder, 'jet-tape': tape };
