// Painter of what the new road signs are lettered from (tools/bake/pictures.py; src/signText.js says what it is and where each thing is). Red: a sign's second colour; yellow (red and
// green): the third over it; black: the sign's own.
import { GLYPHS, GLYPH_ADV } from '../../../src/signs.js';
import { CELLS, CELL_OF, K, LETTER, TH, TW } from '../../../src/signText.js';

const A = '#ff0000', B = '#ffff00', FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';
function text(g, t, x, y, cap, wide, col) { g.save(); g.translate(x, y); g.font = `bold ${cap / 0.72}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = col; g.scale(Math.min(1.1, wide / g.measureText(t).width), 1); g.fillText(t, 0, cap / 2); g.restore(); }
// a shield's outline about its middle, u and q half its width and height
const SHAPE = {
  I(g, u, q) { g.moveTo(-u * 0.75, -q); g.quadraticCurveTo(0, -q * 0.8, u * 0.75, -q); g.quadraticCurveTo(u * 1.25, q * 0.3, 0, q); g.quadraticCurveTo(-u * 1.25, q * 0.3, -u * 0.75, -q); },
  U(g, u, q) { g.moveTo(-u * 0.8, -q); g.lineTo(0, -q * 0.85); g.lineTo(u * 0.8, -q); g.lineTo(u, -q * 0.6); g.quadraticCurveTo(u * 0.75, 0, u * 0.95, q * 0.45); g.quadraticCurveTo(u * 0.6, q * 0.8, 0, q); g.quadraticCurveTo(-u * 0.6, q * 0.8, -u * 0.95, q * 0.45); g.quadraticCurveTo(-u * 0.75, 0, -u, -q * 0.6); },
  N(g, u, q) { g.moveTo(-u * 0.85, -q * 0.75); g.lineTo(-u * 0.3, -q * 0.7); g.lineTo(0, -q); g.lineTo(u * 0.3, -q * 0.7); g.lineTo(u * 0.85, -q * 0.75); g.quadraticCurveTo(u * 1.15, 0, u * 0.7, q * 0.75); g.lineTo(0, q); g.lineTo(-u * 0.7, q * 0.75); g.quadraticCurveTo(-u * 1.15, 0, -u * 0.85, -q * 0.75); },
  J(g, u, q) { g.ellipse(0, 0, u, q, 0, 0, 7); },
};
export function signsText() {
  const c = document.createElement('canvas'); c.width = TW; c.height = TH; const g = c.getContext('2d'); g.fillStyle = '#000000'; g.fillRect(0, 0, TW, TH);
  for (let i = 0; i < GLYPHS.length; i++) { const [x, y] = CELL_OF(i), w = (GLYPH_ADV[i] - 2) * K; g.font = `bold ${46 * K}px ${FONT}`; const a = g.measureText(GLYPHS[i]).width || 1; g.save(); g.translate(x + 0.5 + K, y + LETTER.base); g.scale(Math.min(1, w / a), 1); g.fillStyle = A; g.fillText(GLYPHS[i], 0, 0); g.restore(); }
  const at = (n, f) => { const [x, y, w, h] = CELLS[n]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x + w / 2, y + h / 2); f(w, h); g.restore(); };
  { const [x, y, w, h] = CELLS.solid; g.fillStyle = A; g.fillRect(x - 6, y - 6, w + 12, h + 12); }
  // a corner of a sign's border, its top left one: the line 6 thick, 7 in from the edge, round by 24
  at('frame', (w, h) => { g.translate(-w / 2, -h / 2); g.strokeStyle = A; g.lineWidth = 6; g.beginPath(); g.moveTo(10, h + 9); g.lineTo(10, 34); g.arcTo(10, 10, 34, 10, 24); g.lineTo(w + 9, 10); g.stroke(); });
  at('diamond', (w) => { const r = w / 2 * 0.92; g.strokeStyle = A; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -r); g.lineTo(r, 0); g.lineTo(0, r); g.lineTo(-r, 0); g.closePath(); g.stroke(); });
  at('noEntry', (w) => { const z = w * 72 / 76; g.fillStyle = A; g.beginPath(); g.arc(0, 0, z / 2, 0, 7); g.fill(); g.fillStyle = B; g.fillRect(-z * 0.38, -z * 0.07, z * 0.76, z * 0.14); text(g, 'DO NOT', 0, -z * 0.24, z * 0.13, z * 0.52, B); text(g, 'ENTER', 0, z * 0.24, z * 0.13, z * 0.44, B); });
  for (const [n, s] of [['right', 1], ['left', -1]]) at(n, (w, h) => { const u = w * 84 / 92 / 2, q = h * 26 / 32 / 2; g.fillStyle = A; g.beginPath(); g.moveTo(s * u, 0); for (const [x, y] of [[0.66, -1], [0.66, -0.62], [-1, -0.62], [-1, 0.62], [0.66, 0.62], [0.66, 1]]) g.lineTo(s * u * x, q * y); g.fill(); text(g, 'ONE WAY', -s * u * 0.12, 0, q * 0.7, u * 1.26, B); });
  at('arrow', () => { const z = 100; g.strokeStyle = g.fillStyle = A; g.lineWidth = z * 0.15; g.beginPath(); g.moveTo(0, z / 2); g.lineTo(0, -z * 0.15); g.stroke(); g.beginPath(); g.moveTo(0, -z / 2); g.lineTo(z * 0.32, -z * 0.02); g.lineTo(-z * 0.32, -z * 0.02); g.fill(); });
  for (const n of ['I', 'U', 'N', 'J']) at(n, (w) => { const u = 50, q = 50; g.fillStyle = A; g.beginPath(); SHAPE[n](g, u, q); g.fill(); if (n !== 'I') return; g.fillStyle = B; g.save(); g.beginPath(); SHAPE.I(g, u * 0.9, q * 0.92); g.clip(); g.fillRect(-w, -q, 2 * w, q * 0.46); g.fillRect(-w, -q * 0.46, 2 * w, 2 * q); g.restore(); }); // (the interstate's: white round it and between its red and its blue)
  return c;
}
export const from = { GLYPHS, GLYPH_ADV, CELLS, K, LETTER, TH, TW };
export const paint = { 'signs-text': signsText };
