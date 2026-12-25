// What the new road signs are lettered from (kern/boards.h; gfx/materials/sign_low.mat): one small picture, assets/pictures/signs-text.webp, painted by tools/bake/pictures/signs-text.js.
// It has no colours: its red says where a sign's second colour is over its first, its green where the third is over those, so that a letter, a shield or an arrow
// comes in whatever colours its sign has. Here: where each thing is in it, for the painter and for the kernel alike.
import { GLYPHS, GLYPH_ADV } from './signs.js';

export const TW = 1024, TH = 512, K = 60 / 46; // (K: its letters to those of the street names, whose widths they have: signs.js)
export const LETTER = { w: 51, h: 64, base: 47, cap: 43.2 }; // (a letter's cell, its foot from the cell's top, how high its capitals are; pixels)
// in kern/boards.h's order: x, y, w, h
export const CELLS = { frame: [576, 392, 48, 48], solid: [656, 408, 16, 16], diamond: [456, 392, 104, 104], noEntry: [4, 264, 184, 184], right: [196, 264, 253, 88], left: [196, 360, 253, 88], arrow: [912, 268, 72, 112], I: [456, 268, 104, 104], U: [568, 268, 104, 104], N: [680, 268, 104, 104], J: [792, 268, 104, 104] };
export const CELL_OF = (i) => [(i % 20) * LETTER.w, Math.floor(i / 20) * LETTER.h];
// for the kernel (pdLetters): the cells', then each letter's rectangle: u0, v0 (its top), u1, v1; then the letters' widths, their cells' height, foot and capitals
export const letters = () => Float32Array.from([...Object.values(CELLS).flatMap(([x, y, w, h]) => [x / TW, y / TH, (x + w) / TW, (y + h) / TH]),
  ...[...GLYPHS].flatMap((_, i) => { const [x, y] = CELL_OF(i); return [(x + 0.5) / TW, y / TH, (x + 0.5 + GLYPH_ADV[i] * K) / TW, (y + LETTER.h) / TH]; }), ...GLYPH_ADV.map((a) => a * K), LETTER.h, LETTER.base, LETTER.cap]);
