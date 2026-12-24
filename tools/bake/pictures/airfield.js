// Painters of the game's stored pictures (tools/bake/pictures.py): the airfield's lettering, a sheet of the glyphs the
// runway numbers and stand names are made of (kern/airpaint.h stamps them; the layout: src/airfieldPaint.js SHEET).
import { SHEET } from '../../../src/airfieldPaint.js';

function glyphs() {
  const { glyphs: G, font, w, h, ox, oy, cols } = SHEET, c = document.createElement('canvas'); c.width = w * cols; c.height = h * Math.ceil(G.length / cols); const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#fff'; g.font = `bold ${font}px Arial`; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  [...G].forEach((ch, i) => g.fillText(ch, (i % cols) * w + ox, Math.floor(i / cols) * h + oy));
  return c;
}
export const from = { SHEET };
export const paint = { glyphs };
