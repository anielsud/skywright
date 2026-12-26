// Painters of the game's stored pictures (tools/bake/pictures.py): what the plane in the circuit has painted on it (tools/traffic/rigs.mjs): a Kestrel's registration, light on its blue, and its scheme's number and name.
import { letters } from '../../../src/planeMaterials.js';
import { LIVERIES, compile } from '../../../src/liveries.js';
import '../../../src/stockLiveries.js';

const REG = 'N172SW';
export const paint = { 'traffic-reg': () => letters(REG, false).image, 'traffic-livery': () => compile('kestrel').art.image };
export const from = { REG, letters, art: Object.fromEntries(Object.entries(LIVERIES.kestrel.art).map(([k, a]) => [k, [a.w, a.h, String(a.draw)]])) };
