// Painters of the game's stored pictures (tools/bake/pictures.py): the city's signs (src/signs.js has where each face is). No brands: every name and picture here is invented.
import { AH, AW, GLYPHS, GLYPH_ADV, N_BB, N_BLADE, N_BU, N_NEON, N_PAINT, N_PO, N_SHOP, N_TS, PATCH, R_BB, R_BLADE, R_BU, R_GLYPH, R_NEON, R_ONEWAY, R_PO, R_SHOP, R_STOP, R_TS, SIGN_GREEN } from '../../../src/signs.js';

const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const pick = (a, h) => a[Math.floor(h * a.length) % a.length];
// the shops' boards, kind after kind as kern/shopKinds.h has them (how many of each there, and each one's ground): [name, ground, letters, font, frame, a line under it]
const SANS = 'bold {px}px sans-serif', SERIF = 'bold {px}px serif', SLANT = 'italic bold {px}px serif';
export const SHOPS = [
  ['DELI GROCERY', '#f0c020', '#b01818', SANS, '#b01818', 'COLD BEER   SANDWICHES   ATM'], ['LUCKY DELI', '#b81e1e', '#ffe24a', SANS, '#ffe24a', 'OPEN 24 HOURS'], ['CORNER GROCERY', '#1f6a34', '#ffffff', SANS, '#f0c020', 'DELI   COFFEE   LOTTO'], ['SUNRISE DELI', '#f0c020', '#1f6a34', SANS, '#1f6a34', 'BREAKFAST ALL DAY'],
  ['BODEGA', '#f4f0e4', '#b81e1e', SANS, '#b81e1e', 'GROCERIES   SNACKS   SODA'], ['EL SOL DELI', '#b81e1e', '#ffffff', SANS, '#ffffff', 'HERO SANDWICHES'], ['STAR MINI MARKET', '#f0c020', '#1a1a1a', SANS, null, 'ATM   PHONE CARDS   ICE'], ['PARK DELI', '#1f6a34', '#ffe24a', SANS, '#ffe24a', 'FRESH DAILY'],
  ['SUPERMARKET', '#2a7a30', '#ffffff', SANS, null, 'MEAT   PRODUCE   DAIRY'], ['METRO FOODS', '#c02020', '#ffffff', SANS, '#ffffff', 'LOW PRICES EVERY DAY'], ['FRUIT & VEG', '#f4f0e4', '#2a7a30', SANS, '#2a7a30', 'FROM THE FARM'], ['GREEN MARKET', '#2a7a30', '#ffe24a', SERIF, '#ffe24a', ''], ['HARVEST FOODS', '#e07818', '#ffffff', SANS, null, 'OPEN 7 DAYS'],
  ['TRATTORIA LUNA', '#1a1818', '#e8c860', SLANT, '#e8c860', ''], ['MARIA\'S', '#5a1420', '#f2e6c8', SLANT, '#d8b048', 'RISTORANTE'], ['THE GREEN FORK', '#1c3a2a', '#f2eee4', SERIF, null, 'KITCHEN & GARDEN'], ['BISTRO NOUR', '#f0e8d4', '#5a1420', SERIF, '#5a1420', ''], ['BLUE LANTERN', '#1c2c5a', '#ffffff', SERIF, '#e8c860', 'SEAFOOD'],
  ['GOLDEN DRAGON', '#a01818', '#ffe24a', SANS, '#ffe24a', 'NOODLES   DUMPLINGS'], ['SUSHI HANA', '#1a1818', '#ffffff', SANS, '#c02020', ''], ['CASA AZUL', '#2a5a6a', '#ffffff', SERIF, '#f0c020', 'TACOS & MORE'], ['TANDOORI NIGHTS', '#c8501c', '#fff4e0', SERIF, null, ''], ['SMOKE & SALT', '#1a1818', '#f0e8d4', SANS, null, 'BBQ'], ['CHEZ MIMI', '#5a1420', '#ffffff', SLANT, null, ''], ['THAI ORCHID', '#d8b048', '#3a1a3a', SERIF, '#3a1a3a', ''], ['OLIVE TREE', '#1c3a2a', '#e8d8a0', SLANT, '#e8d8a0', 'MEDITERRANEAN'], ['SEOUL GRILL', '#a01818', '#ffffff', SANS, null, ''], ['CITY DINER', '#f0e8d4', '#1c2c5a', SANS, '#a01818', 'SINCE 1954'],
  ['COFFEE', '#5a3a22', '#f4e8d0', SERIF, '#f4e8d0', 'ROASTED HERE'], ['CORNER BAKERY', '#f0e8d4', '#5a3a22', SLANT, '#5a3a22', 'BREAD   CAKES   PIES'], ['CAFE LULU', '#2a6a68', '#ffffff', SLANT, null, ''], ['SWEET STREET', '#d8a8a0', '#5a1a30', SLANT, '#5a1a30', 'CUPCAKES & ICE CREAM'], ['HOT BAGELS', '#5a3a22', '#ffd88a', SANS, null, 'BAKED ALL DAY'], ['ESPRESSO BAR', '#1a1818', '#ffffff', SANS, null, ''], ['MORNING CUP', '#f0e8d4', '#2a6a68', SERIF, null, 'COFFEE & TEA'],
  ['PIZZA', '#c02418', '#ffffff', SANS, '#ffffff', 'BY THE SLICE'], ['TONY\'S PIZZA', '#1f6a34', '#ffffff', SANS, '#c02418', 'BRICK OVEN'], ['FRIED CHICKEN', '#f0c020', '#c02418', SANS, '#c02418', ''], ['BURGER STOP', '#c02418', '#ffe24a', SANS, null, 'FRIES & SHAKES'], ['TACOS', '#e07818', '#ffffff', SANS, '#1f6a34', 'BURRITOS   QUESADILLAS'], ['HALAL GRILL', '#f4f0e4', '#1f6a34', SANS, '#1f6a34', 'GYROS   RICE   FALAFEL'], ['CHINESE FOOD', '#c02418', '#ffe24a', SANS, '#ffe24a', 'TAKE OUT'], ['WRAP & ROLL', '#e07818', '#2a1408', SANS, null, ''],
  ['PHARMACY', '#f8f8f4', '#b81e1e', SANS, null, 'PRESCRIPTIONS   VITAMINS'], ['CITY DRUGS', '#1c4fa0', '#ffffff', SANS, null, 'PHARMACY'], ['PHARMACY', '#f8f8f4', '#1f8a3a', SANS, '#1f8a3a', 'OPEN LATE'], ['RX PHARMACY', '#b81e1e', '#ffffff', SANS, null, ''],
  ['LAUNDROMAT', '#2a6ac0', '#ffffff', SANS, '#ffffff', 'WASH   DRY   FOLD'], ['BUBBLES', '#f8f8f4', '#2a6ac0', SANS, '#2a6ac0', 'LAUNDROMAT'], ['LAUNDROMAT', '#3a98b8', '#ffffff', SANS, null, 'OPEN 24 HOURS'], ['CLEANERS', '#2a6ac0', '#ffe24a', SANS, null, 'SAME DAY SERVICE'], ['DRY CLEANERS', '#1f6a34', '#ffffff', SANS, '#ffffff', 'ALTERATIONS'],
  ['BARBER SHOP', '#1c2c5a', '#ffffff', SANS, '#b81e1e', 'HAIRCUTS & SHAVES'], ['SAL\'S BARBERS', '#a01818', '#ffffff', SLANT, '#ffffff', ''], ['BARBER SHOP', '#f4f0e4', '#a01818', SERIF, '#1c2c5a', 'WALK RIGHT IN'],
  ['NAILS & SPA', '#c85a90', '#ffffff', SLANT, null, ''], ['HAIR STUDIO', '#6a3a90', '#ffffff', SANS, null, 'CUT   COLOR'], ['LILY NAILS', '#f4e4ea', '#a02a68', SLANT, '#a02a68', ''], ['SALON NOIR', '#1a1818', '#ffffff', SERIF, null, ''], ['BEAUTY SUPPLY', '#c85a90', '#ffffff', SANS, '#ffffff', 'WIGS   MAKEUP'],
  ['THE BLACK CAT', '#1a1818', '#e8c860', SERIF, '#e8c860', 'BAR'], ['O\'HARA\'S', '#1c3a2a', '#e8c860', SERIF, '#e8c860', 'PUB   EST. 1962'],
  ['WINE & LIQUOR', '#8a1420', '#f2e6c8', SERIF, '#f2e6c8', ''], ['LIQUORS', '#1a1818', '#ffffff', SANS, null, 'WINES   SPIRITS'], ['CELLAR WINES', '#1f4a32', '#f2e6c8', SLANT, '#f2e6c8', ''],
  ['HARBOR BANK', '#1c2c5a', '#ffffff', SERIF, null, ''], ['RIVER SAVINGS', '#4a5a64', '#ffffff', SANS, null, 'ATM   OPEN SATURDAYS'],
  ['SHOES', '#1a1818', '#ffffff', SANS, null, ''], ['ATELIER 9', '#f4f0e8', '#1a1818', SERIF, null, ''], ['DENIM & CO', '#1a1818', '#f4f0e8', SANS, null, ''], ['ROSE & THREAD', '#d8d4c8', '#5a1420', SLANT, null, 'CLOTHING'], ['SECOND ACT', '#7a2a3a', '#f4f0e8', SERIF, null, 'VINTAGE'],
  ['HARDWARE', '#d86818', '#ffffff', SANS, null, 'PAINT   KEYS   TOOLS'], ['KEYS & TOOLS', '#b81e1e', '#ffffff', SANS, '#ffffff', 'HOUSEWARES'], ['PHONES', '#1c4fa0', '#ffffff', SANS, '#f0c020', 'REPAIRS   CASES'], ['CELL CITY', '#f0c020', '#1c2c5a', SANS, null, 'WE FIX SCREENS'],
  ['FLOWERS', '#2a7a30', '#ffffff', SLANT, null, 'BOUQUETS & PLANTS'], ['BOOKS', '#1f4a32', '#f2e6c8', SERIF, '#f2e6c8', 'NEW & USED'], ['OPTICAL', '#f4f0e8', '#1c4fa0', SANS, null, 'EYE EXAMS'], ['GYM', '#5a6068', '#ffffff', SANS, null, 'FITNESS   YOGA'],
];
const SHOP_ST = [ // (the blades': [ground, letters, frame])
  ['#8a1c18', '#f6f0e2', '#e8c860'], ['#1f4a32', '#f2eee4', '#e8c860'], ['#1c2c5a', '#ffffff', null], ['#f2eee2', '#a01818', '#a01818'], ['#202020', '#e8c860', '#e8c860'], ['#d8b048', '#1a1a1a', null], ['#2a5a6a', '#ffffff', '#ffffff'], ['#ffffff', '#1c2c5a', '#1c2c5a'], ['#b8501c', '#fff8e8', null], ['#6a1a2a', '#f2e6c8', '#d8b048']];
const NEON = ['OPEN', 'BAR', 'PIZZA', 'COCKTAILS', 'LIQUORS', 'DINER', 'KARAOKE', 'TATTOO', 'HOTEL', 'BILLIARDS', 'NOODLES', 'OPEN 24 HRS'];
const NEON_C = ['#ff3a5a', '#3af0ff', '#ffd23a', '#7aff5a', '#ff7af0', '#ff8a2a'];
const BLADE = ['NAILS', 'BAR', 'DELI', '+RX', 'PIZZA', 'CAFE', 'OPEN', 'LAUNDRY', 'SUSHI', 'SHOES', 'BOOKS', 'TAVERN'];
const PATCH_C = { green: SIGN_GREEN, steel: '#5a5e62', dark: '#1e2024', white: '#e8e8e4', grey: '#8a8c8e' };

function signs() {
  const c = document.createElement('canvas'); c.width = AW; c.height = AH; const g = c.getContext('2d');
  const adv = [];
  g.fillStyle = '#303236'; g.fillRect(0, 0, AW, AH);
  const fit = (t, font, px, maxW) => { let s = px; g.font = font.replace('{px}', s); while (s > 8 && g.measureText(t).width > maxW) { s -= 2; g.font = font.replace('{px}', s); } return s; };
  // shops' boards: a name, a line under it or none, a frame or none
  if (SHOPS.length !== N_SHOP) throw new Error(`${SHOPS.length} shops' boards, not ${N_SHOP}`);
  for (let i = 0; i < N_SHOP; i++) {
    const [x, y, w, h] = R_SHOP(i), [name, ground, letters, font, frame, sub] = SHOPS[i]; g.fillStyle = ground; g.fillRect(x, y, w, h);
    if (frame) { g.strokeStyle = frame; g.lineWidth = 3; g.strokeRect(x + 4, y + 4, w - 8, h - 8); }
    g.fillStyle = letters; g.textAlign = 'center'; g.textBaseline = 'middle'; const s = fit(name, font, sub ? 38 : 46, w - 22); g.font = font.replace('{px}', s); g.fillText(name, x + w / 2, y + (sub ? h * 0.41 : h * 0.53));
    if (sub) { const q = fit(sub, 'bold {px}px sans-serif', 14, w - 24); g.font = `bold ${q}px sans-serif`; g.fillText(sub, x + w / 2, y + h * 0.8); }
  }
  // neon: bright letters on black, a glow round them (the tube's halo)
  for (let i = 0; i < N_NEON; i++) {
    const [x, y, w, h] = R_NEON(i), t = NEON[i % NEON.length], col = NEON_C[(i + Math.floor(i / NEON.length) * 3) % NEON_C.length];
    g.fillStyle = '#0c0a0e'; g.fillRect(x, y, w, h);
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    const font = i % 3 === 1 ? 'italic bold {px}px serif' : 'bold {px}px sans-serif', s = fit(t, font, 44, w - 30); g.font = font.replace('{px}', s);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = col; g.shadowBlur = 14; g.strokeStyle = col; g.lineWidth = 4; g.strokeText(t, x + w / 2, y + h / 2 + 2);
    g.shadowBlur = 6; g.lineWidth = 1.5; g.strokeStyle = '#ffffff'; g.strokeText(t, x + w / 2, y + h / 2 + 2);
    if (i % 2) { g.shadowBlur = 10; g.strokeStyle = col; g.lineWidth = 3; g.strokeRect(x + 6, y + 6, w - 12, h - 12); }
    g.restore();
  }
  // blades: the letters stacked down a narrow board
  for (let i = 0; i < N_BLADE; i++) {
    const [x, y, w, h] = R_BLADE(i), t = i === 12 ? 'BARBER' : BLADE[i % BLADE.length], st = SHOP_ST[(i * 3) % SHOP_ST.length], neon = i >= BLADE.length && i !== 12 && t !== '+RX' && t !== 'LAUNDRY';
    g.fillStyle = neon ? '#0c0a0e' : st[0]; g.fillRect(x, y, w, h);
    g.strokeStyle = neon ? NEON_C[i % NEON_C.length] : st[2] || st[1]; g.lineWidth = 3; g.strokeRect(x + 4, y + 4, w - 8, h - 8);
    if (t === '+RX') { g.fillStyle = '#f8f8f4'; g.fillRect(x, y, w, h); g.fillStyle = '#1f9a3e'; g.fillRect(x + 22, y + 18, 20, 56); g.fillRect(x + 4, y + 36, 56, 20); 'PHARMACY'.split('').forEach((c, k) => { g.font = 'bold 21px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(c, x + w / 2, y + 90 + k * 21); }); continue; } // (a green cross)
    const n = t.length, lh = Math.min(42, (h - 20) / n); g.font = `bold ${Math.round(lh * 0.9)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = neon ? '#ffffff' : st[1]; if (neon) { g.shadowColor = NEON_C[i % NEON_C.length]; g.shadowBlur = 10; }
    for (let k = 0; k < n; k++) g.fillText(t[k], x + w / 2, y + 10 + lh * (k + 0.5) + (h - 20 - lh * n) / 2);
    g.shadowBlur = 0;
  }
  // billboards: invented ads, big letters and a simple picture
  const BB = [
    ['#1e5ab4', '#ffd23a', 'FLY SKYWRIGHT', 'anywhere you can dream', 'plane'], ['#c81e2a', '#ffffff', 'FIZZY POP', 'the bubbly one', 'can'],
    ['#101418', '#f2c318', 'STARLIGHT', 'now playing', 'stars'], ['#f2a23a', '#3a1a0a', 'BIG APPLE PIZZA', 'by the slice since 1977', 'circle'],
    ['#2aa86a', '#ffffff', 'SUNNY JUICE', '100% squeezed', 'sun'], ['#6a2ab4', '#ffffff', 'ROCKET MOBILE', 'faster than ever', 'rocket'],
    ['#ffffff', '#1a1a1a', 'CLOUD NINE', 'mattresses', 'cloud'], ['#0a3a5a', '#7ae0ff', 'HARBOR BANK', 'your city, your bank', 'wave'],
  ];
  for (let i = 0; i < BB.length; i++) {
    const [x, y, w, h] = R_BB(i), [bg, fg, t, sub, pic] = BB[i];
    const gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, bg); gr.addColorStop(1, shade(bg, -0.35)); g.fillStyle = gr; g.fillRect(x, y, w, h);
    picture(g, pic, x + w * 0.78, y + h * 0.5, h * 0.36, fg);
    g.fillStyle = fg; g.textAlign = 'left'; g.textBaseline = 'middle'; const s = fit(t, 'bold {px}px sans-serif', 64, w * 0.6); g.font = `bold ${s}px sans-serif`; g.fillText(t, x + 24, y + h * 0.42);
    g.font = 'italic 26px serif'; g.fillText(sub, x + 26, y + h * 0.72);
    g.strokeStyle = '#e8e8e4'; g.lineWidth = 6; g.strokeRect(x + 3, y + 3, w - 6, h - 6);
  }
  // (#600) more billboards: 8 more 2:1 (some photographs, made here: photo()), 8 long bulletins, 12 posters (3:4) for
  // the boards on walls, the last N_PAINT of them painted on the brick of a side wall (faded, the mortar through them)
  const BB2 = [
    ['#2a7ab8', '#ffffff', 'ISLAND HOP', 'nonstop to paradise', 'p:beach'], ['#5a7a9a', '#ffffff', 'SNOWMELT 9', 'water from the very top', 'p:mountain'],
    ['#3a2a5a', '#ffe0a8', 'ONE PARKSIDE', 'homes above the park', 'p:dusk'], ['#2a1810', '#f2e0c0', 'MORNING ROAST', 'brewed slow, served fast', 'p:coffee'],
    ['#202428', '#7ae0ff', 'SPARKWAY EV', 'charge ahead', 'p:car'], ['#f2f0e8', '#1e5ab4', 'MUSEUM OF FLIGHT', 'the new wing is open', 'plane'],
    ['#0a6a3a', '#ffd23a', 'LUCKY 7 LOTTO', 'this week: $40 million', 'stars'], ['#e8e2d0', '#a01818', 'THE DAILY CITY', 'news that moves you', 'wave'],
  ];
  for (let i = 0; i < BB2.length; i++) {
    const [x, y, w, h] = R_BB(8 + i), [bg, fg, t, sub, pic] = BB2[i];
    if (pic.startsWith('p:')) { photo(g, pic.slice(2), x, y, w, h, bg); g.save(); g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 8; }
    else { const gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, bg); gr.addColorStop(1, shade(bg, -0.25)); g.fillStyle = gr; g.fillRect(x, y, w, h); picture(g, pic, x + w * 0.85, y + h * 0.5, h * 0.28, fg); g.save(); }
    g.fillStyle = fg; g.textAlign = 'left'; g.textBaseline = 'middle'; const s = fit(t, 'bold {px}px sans-serif', 60, w * (pic.startsWith('p:') ? 0.8 : 0.62)); g.font = `bold ${s}px sans-serif`; g.fillText(t, x + 24, y + h * (pic.startsWith('p:') ? 0.22 : 0.42));
    g.font = 'italic 25px serif'; g.fillText(sub, x + 26, y + h * (pic.startsWith('p:') ? 0.4 : 0.72)); g.restore();
    if (i % 3 === 1) { g.fillStyle = fg; g.fillRect(x + w - 150, y + h - 34, 130, 20); g.fillStyle = bg; g.font = 'bold 14px sans-serif'; g.textAlign = 'center'; g.fillText('LEARN MORE', x + w - 85, y + h - 23); }
  }
  const BU = [
    ['#f2d200', '#101010', 'HURT IN A CRASH?', 'CALL 1-800-555-0199', null], ['#101418', '#ffffff', 'ROOFTOP CINEMA', 'TONIGHT 8PM', 'stars'],
    ['#c8501c', '#fff4e0', 'HOT BAGELS 24/7', 'NEXT LEFT', 'circle'], ['#1a1a3a', '#ffd88a', 'CITY LIGHTS TOURS', 'SEE IT FROM THE AIR', 'p:dusk'],
    ['#ffffff', '#1a5a9a', 'STORAGE PLUS', 'MORE ROOM FOR LIFE', null], ['#ffcf1a', '#101010', 'QUICKCAB', 'A RIDE IN 2 MINUTES', 'can'],
    ['#2a8a3a', '#ffffff', 'GREEN LEAF', 'SALADS THAT FILL YOU UP', 'sun'], ['#2a7ab8', '#ffffff', 'SEASIDE RESORT', '2 HOURS FROM HERE', 'p:beach'],
  ];
  for (let i = 0; i < N_BU; i++) {
    const [x, y, w, h] = R_BU(i), [bg, fg, t, sub, pic] = BU[i], ph = pic && pic.startsWith('p:');
    if (ph) photo(g, pic.slice(2), x, y, w, h, bg); else { g.fillStyle = bg; g.fillRect(x, y, w, h); if (pic) picture(g, pic, x + w * 0.88, y + h * 0.5, h * 0.3, fg); }
    g.save(); if (ph) { g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = 6; }
    g.fillStyle = fg; g.textAlign = 'left'; g.textBaseline = 'middle'; let s = fit(t, 'bold {px}px sans-serif', 58, w * (pic ? 0.74 : 0.92)); g.font = `bold ${s}px sans-serif`; g.fillText(t, x + 18, y + h * 0.38);
    s = fit(sub, 'bold {px}px sans-serif', 26, w * (pic ? 0.74 : 0.92)); g.font = `bold ${s}px sans-serif`; g.fillText(sub, x + 20, y + h * 0.76); g.restore();
    if (!pic) { g.fillStyle = fg; g.fillRect(x, y + h - 8, w, 8); }
  }
  const PO = [
    ['#101018', '#e8c860', 'THE LAST WALTZ', 'a new musical', 'p:stage'], ['#0a1a3a', '#ffffff', 'MOONLIGHT', 'now on stage', 'p:moon'],
    ['#d8d0c4', '#1a1a1a', 'URBAN STRIDE', 'run the city', 'p:shoe'], ['#1a0a1a', '#f0c8e0', 'NOCTURNE', 'eau de parfum', 'p:bottle'],
    ['#7ad0f0', '#ffffff', 'POLAR SCOOP', 'ice cream since 1951', 'p:cone'], ['#1a1210', '#ffb84a', 'JAZZ AT NIGHT', 'fridays, 9pm', 'p:sax'],
    ['#e83a2a', '#ffffff', 'BIG SALE', 'up to 70% off', 'stars'], ['#1e5ab4', '#ffd23a', 'FLY SKYWRIGHT', 'anywhere you can dream', 'plane'],
    // painted on brick (ghost signs)
    ['#f2e8d0', '#7a1a14', 'HOTEL GRAND', 'ROOMS $2 · BATHS', null], ['#e8dcc0', '#1a3a5a', 'PIANOS', 'MOVING & STORAGE', null],
    ['#efe4c8', '#2a4a2a', 'DRINK FIZZY POP', '5 CENTS', 'can'], ['#e8dcc4', '#5a2a10', 'BAKER & SONS', 'FINE FURNITURE', null],
  ];
  for (let i = 0; i < N_PO; i++) {
    const [x, y, w, h] = R_PO(i), [bg, fg, t, sub, pic] = PO[i], paint = i >= N_PO - N_PAINT;
    if (paint) {
      brick(g, x, y, w, h);
      g.save(); g.globalAlpha = 0.88; g.fillStyle = bg; g.fillRect(x + 8, y + 8, w - 16, h - 16); g.globalAlpha = 0.85; g.fillStyle = fg;
      g.textAlign = 'center'; g.textBaseline = 'middle'; const words = t.split(' ');
      let yy = y + 34; for (const wd of words) { const s = fit(wd, 'bold {px}px serif', 44, w - 30); g.font = `bold ${s}px serif`; g.fillText(wd, x + w / 2, yy); yy += s + 6; }
      if (pic) picture(g, pic, x + w / 2, yy + 22, 20, fg);
      g.font = 'bold 14px sans-serif'; g.fillText(sub, x + w / 2, y + h - 30); g.fillRect(x + 20, y + h - 48, w - 40, 3); g.restore();
      // weathered: the paint worn off in patches and the mortar lines through it
      g.save(); g.globalAlpha = 0.5; brick(g, x, y, w, h, true); g.restore();
      for (let k = 0; k < 40; k++) { const a = hash(i * 50 + k, 7), b = hash(i * 50 + k, 9); g.fillStyle = `rgba(150,70,50,${0.15 + 0.3 * hash(k, i)})`; g.beginPath(); g.ellipse(x + a * w, y + b * h, 4 + 10 * hash(k, 3), 3 + 6 * hash(k, 5), 0, 0, Math.PI * 2); g.fill(); }
      continue;
    }
    if (pic && pic.startsWith('p:')) photo(g, pic.slice(2), x, y, w, h, bg); else { g.fillStyle = bg; g.fillRect(x, y, w, h); picture(g, pic, x + w / 2, y + h * 0.36, w * 0.3, fg); }
    g.save(); g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 5; g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    const s = fit(t, 'bold {px}px sans-serif', 30, w - 16); g.font = `bold ${s}px sans-serif`; g.fillText(t, x + w / 2, y + h * 0.8);
    g.font = 'italic 15px serif'; g.fillText(sub, x + w / 2, y + h * 0.91); g.restore();
  }
  // Times Square's screens: saturated, busy
  const TS = [['#ff2a6a', '#ffffff', 'DANCE!', 'stars'], ['#1a1aff', '#ffd23a', 'BROADWAY', 'circle'], ['#00c8ff', '#ffffff', 'SALE 50%', 'wave'], ['#ffd200', '#c8001e', 'HOT NEWS', 'sun'],
    ['#8a00ff', '#7affd2', 'NYC LIVE', 'stars'], ['#ff6a00', '#ffffff', 'SNACK TIME', 'can'], ['#00b45a', '#ffffff', 'GO GREEN', 'cloud'], ['#e0003a', '#ffe0a0', 'SHOW TONIGHT', 'rocket']];
  for (let i = 0; i < N_TS; i++) {
    const [x, y, w, h] = R_TS(i), [bg, fg, t, pic] = TS[i];
    const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, bg); gr.addColorStop(1, shade(bg, 0.35)); g.fillStyle = gr; g.fillRect(x, y, w, h);
    picture(g, pic, x + w / 2, y + h * 0.34, w * 0.26, fg);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; const s = fit(t, 'bold {px}px sans-serif', 56, w - 20); g.font = `bold ${s}px sans-serif`; g.fillText(t, x + w / 2, y + h * 0.72);
    if (i % 3 === 0) { g.fillStyle = shade(bg, -0.5); g.fillRect(x, y + h - 30, w, 30); g.fillStyle = '#ffffff'; g.font = 'bold 18px monospace'; g.textAlign = 'left'; g.fillText(['+++ NEWS +++ WEATHER 72F +++', 'TONIGHT 8PM +++ TICKETS', 'NYC +++ CITY NEWS +++'][i / 3], x + 6, y + h - 15); }
  }
  // street lettering: white on the signs' green, a glyph a cell (its advance kept)
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  for (let i = 0; i < GLYPHS.length; i++) {
    const [x, y, w, h] = R_GLYPH(i), ch = GLYPHS[i]; g.fillStyle = SIGN_GREEN; g.fillRect(x, y, w, h);
    g.font = 'bold 46px "Helvetica Neue", Helvetica, Arial, sans-serif'; let a = g.measureText(ch).width || 24; const sx = a > w - 4 ? (w - 4) / a : 1; a = Math.min(a, w - 4);
    g.save(); g.translate(x + 2, y + 50); g.scale(sx, 1); g.fillStyle = '#ffffff'; g.fillText(ch, 0, 0); g.restore();
    adv.push(ch === ' ' ? 16 : +(a + 2).toFixed(3));
  }
  // stop sign (red octagon, white rim and word), one-way arrows (black, white arrow and words)
  { const [x, y, w] = R_STOP, cx = x + w / 2, cy = y + w / 2; g.fillStyle = '#ffffff'; g.fillRect(x, y, w, w); oct(g, cx, cy, w / 2); g.fillStyle = '#ffffff'; g.fill(); oct(g, cx, cy, w / 2 - 6); g.fillStyle = '#c4121a'; g.fill();
    g.fillStyle = '#ffffff'; g.font = 'bold 36px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('STOP', cx, cy + 2); }
  for (let k = 0; k < 2; k++) {
    const [x, y, w, h] = R_ONEWAY[k]; g.fillStyle = '#ffffff'; g.fillRect(x, y, w, h); g.fillStyle = '#101010'; g.fillRect(x + 4, y + 4, w - 8, h - 8);
    g.fillStyle = '#ffffff'; g.save(); g.translate(x + w / 2, y + h / 2); if (k) g.scale(-1, 1);
    g.beginPath(); g.moveTo(-w * 0.42, -9); g.lineTo(w * 0.24, -9); g.lineTo(w * 0.24, -22); g.lineTo(w * 0.44, 0); g.lineTo(w * 0.24, 22); g.lineTo(w * 0.24, 9); g.lineTo(-w * 0.42, 9); g.closePath(); g.fill();
    g.restore(); g.fillStyle = '#101010'; g.font = 'bold 14px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ONE WAY', x + w / 2 + (k ? 12 : -12), y + h / 2 + 1);
  }
  for (const k in PATCH) { const [x, y, w, h] = PATCH[k]; g.fillStyle = PATCH_C[k]; g.fillRect(x, y, w, h); }
  if (adv.join() !== GLYPH_ADV.join()) throw new Error(`the street lettering's widths have changed: src/signs.js GLYPH_ADV = [${adv.join(', ')}]`);
  return c;
}
function shade(hex, k) { const n = parseInt(hex.slice(1), 16), f = (v) => Math.round(Math.max(0, Math.min(255, k < 0 ? v * (1 + k) : v + (255 - v) * k))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; }
function oct(g, cx, cy, r) { g.beginPath(); for (let k = 0; k < 8; k++) { const a = (k + 0.5) * Math.PI / 4; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } g.closePath(); }
function picture(g, kind, cx, cy, r, col) {
  g.save(); g.fillStyle = col; g.strokeStyle = col; g.lineWidth = r * 0.12;
  if (kind === 'plane') { g.translate(cx, cy); g.rotate(-0.3); g.beginPath(); g.ellipse(0, 0, r, r * 0.16, 0, 0, Math.PI * 2); g.fill(); g.beginPath(); g.moveTo(-r * 0.1, 0); g.lineTo(-r * 0.45, -r * 0.9); g.lineTo(-r * 0.2, -r * 0.9); g.lineTo(r * 0.3, 0); g.lineTo(-r * 0.2, r * 0.9); g.lineTo(-r * 0.45, r * 0.9); g.closePath(); g.fill(); g.fillRect(-r, -r * 0.4, r * 0.18, r * 0.4); }
  else if (kind === 'can') { g.fillRect(cx - r * 0.4, cy - r * 0.8, r * 0.8, r * 1.6); g.fillStyle = shade('#888888', 0.6); g.fillRect(cx - r * 0.4, cy - r * 0.8, r * 0.8, r * 0.14); g.fillRect(cx - r * 0.4, cy + r * 0.66, r * 0.8, r * 0.14); }
  else if (kind === 'stars') for (let k = 0; k < 5; k++) { const a = hash(k, 9) * 6.28, d = r * hash(k, 11); star(g, cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.8, r * (0.2 + 0.2 * hash(k, 13))); }
  else if (kind === 'circle') { g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); g.fillStyle = '#c81e1e'; for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(cx + Math.cos(k) * r * 0.55, cy + Math.sin(k) * r * 0.55, r * 0.14, 0, Math.PI * 2); g.fill(); } }
  else if (kind === 'sun') { g.beginPath(); g.arc(cx, cy, r * 0.55, 0, Math.PI * 2); g.fill(); for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; g.beginPath(); g.moveTo(cx + Math.cos(a) * r * 0.7, cy + Math.sin(a) * r * 0.7); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.stroke(); } }
  else if (kind === 'rocket') { g.translate(cx, cy); g.rotate(0.6); g.beginPath(); g.moveTo(0, -r); g.quadraticCurveTo(r * 0.35, -r * 0.4, r * 0.25, r * 0.6); g.lineTo(-r * 0.25, r * 0.6); g.quadraticCurveTo(-r * 0.35, -r * 0.4, 0, -r); g.fill(); g.fillStyle = '#ff8a2a'; g.beginPath(); g.moveTo(-r * 0.2, r * 0.65); g.lineTo(0, r); g.lineTo(r * 0.2, r * 0.65); g.fill(); }
  else if (kind === 'cloud') { for (const [dx, dy, rr] of [[-0.45, 0.1, 0.4], [0, -0.15, 0.55], [0.45, 0.1, 0.4], [0, 0.25, 0.4]]) { g.beginPath(); g.arc(cx + dx * r, cy + dy * r, rr * r, 0, Math.PI * 2); g.fill(); } }
  else if (kind === 'wave') for (let k = 0; k < 3; k++) { g.beginPath(); for (let t = -1; t <= 1.001; t += 0.05) g.lineTo(cx + t * r, cy + (k - 1) * r * 0.5 + Math.sin(t * 6 + k) * r * 0.15); g.stroke(); }
  g.restore();
}
// a red-brick wall (painted ads' ground), or (lines) just its mortar, dark, over what's there
function brick(g, x, y, w, h, lines = false) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  if (!lines) { g.fillStyle = '#8a4a36'; g.fillRect(x, y, w, h); for (let r = 0, yy = y; yy < y + h; r++, yy += 9) for (let xx = x - (r % 2) * 11; xx < x + w; xx += 22) { g.fillStyle = shade(['#8a4a36', '#7a3e2e', '#9a5640', '#84452f'][Math.floor(hash(r, Math.round(xx)) * 4)], 0); g.fillRect(xx + 1, yy + 1, 20, 7); } }
  else { g.fillStyle = 'rgba(70,50,40,0.55)'; for (let r = 0, yy = y; yy < y + h; r++, yy += 9) { g.fillRect(x, yy, w, 1.5); for (let xx = x - (r % 2) * 11; xx < x + w; xx += 22) g.fillRect(xx, yy, 1.5, 9); } }
  g.restore();
}
// a photograph-like picture (soft gradients, glows, blur, grain) filling a region: invented scenes, no brands
function photo(g, kind, x, y, w, h, bg) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  const lin = (y0, y1, stops) => { const gr = g.createLinearGradient(0, y0, 0, y1); stops.forEach(([t, c]) => gr.addColorStop(t, c)); return gr; };
  const glow = (cx, cy, r, c0, c1 = 'rgba(0,0,0,0)') => { const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r); gr.addColorStop(0, c0); gr.addColorStop(1, c1); g.fillStyle = gr; g.fillRect(x, y, w, h); };
  const blur = (px, f) => { g.save(); if ('filter' in g) g.filter = `blur(${px}px)`; f(); g.restore(); };
  if (kind === 'beach') {
    g.fillStyle = lin(y, y + h, [[0, '#4a9ad8'], [0.55, '#bfe4f2'], [0.56, '#1a8ab0'], [0.72, '#3ac0c8'], [0.74, '#f2e2b8'], [1, '#e0c898']]); g.fillRect(x, y, w, h);
    glow(x + w * 0.7, y + h * 0.42, h * 0.5, 'rgba(255,250,220,0.9)');
    blur(1.5, () => { g.fillStyle = '#1a2a18'; g.save(); g.translate(x + w * 0.12, y + h); g.beginPath(); g.moveTo(-4, 0); g.quadraticCurveTo(10, -h * 0.5, 30, -h * 0.85); g.lineTo(36, -h * 0.84); g.quadraticCurveTo(16, -h * 0.5, 6, 0); g.fill();
      for (let k = 0; k < 7; k++) { const a = -2.6 + k * 0.62; g.beginPath(); g.moveTo(33, -h * 0.85); g.quadraticCurveTo(33 + Math.cos(a) * 40, -h * 0.85 + Math.sin(a) * 30 - 10, 33 + Math.cos(a) * 70, -h * 0.85 + Math.sin(a) * 40 + 25); g.lineTo(33 + Math.cos(a) * 66, -h * 0.85 + Math.sin(a) * 40 + 30); g.quadraticCurveTo(33 + Math.cos(a) * 36, -h * 0.85 + Math.sin(a) * 28 - 4, 33, -h * 0.83); g.fill(); }
      g.restore(); });
  } else if (kind === 'mountain') {
    g.fillStyle = lin(y, y + h, [[0, '#6a9ad0'], [0.6, '#dbe8f0'], [1, '#9ab0c0']]); g.fillRect(x, y, w, h);
    for (const [k, c, yy, a] of [[0, '#9ab0c8', 0.42, 0.5], [1, '#6a86a0', 0.55, 0.7], [2, '#3a5068', 0.7, 0.9]]) blur(2 - k * 0.6, () => { g.globalAlpha = a; g.fillStyle = c; g.beginPath(); g.moveTo(x, y + h); for (let t = 0; t <= 1.001; t += 0.02) g.lineTo(x + t * w, y + h * yy - Math.abs(Math.sin(t * (7 + k * 3) + k)) * h * (0.32 - k * 0.07) - Math.sin(t * 23 + k) * 4); g.lineTo(x + w, y + h); g.fill();
      if (k === 0) { g.globalAlpha = 0.8; g.fillStyle = '#ffffff'; g.beginPath(); for (let t = 0; t <= 1.001; t += 0.02) { const yy2 = y + h * yy - Math.abs(Math.sin(t * 7)) * h * 0.32; g.lineTo(x + t * w, Math.min(yy2 + 14, y + h * yy - h * 0.18)); } g.lineTo(x + w, y); g.lineTo(x, y); g.fill(); } });
    glow(x + w * 0.85, y + h * 0.5, h * 0.6, 'rgba(255,255,255,0.35)');
  } else if (kind === 'dusk') {
    g.fillStyle = lin(y, y + h, [[0, '#2a1a4a'], [0.45, '#c8507a'], [0.75, '#f2a050'], [1, '#f8d080']]); g.fillRect(x, y, w, h);
    glow(x + w * 0.5, y + h, h * 0.8, 'rgba(255,200,120,0.6)');
    for (let i = 0, xx = x; xx < x + w; i++) { const bw = 12 + 30 * hash(i, 1), bh = h * (0.2 + 0.55 * hash(i, 2) ** 2); g.fillStyle = '#1a1424'; g.fillRect(xx, y + h - bh, bw, bh);
      g.fillStyle = 'rgba(255,214,140,0.85)'; for (let wy = y + h - bh + 4; wy < y + h - 3; wy += 6) for (let wx = xx + 2; wx < xx + bw - 3; wx += 5) if (hash(Math.round(wx), Math.round(wy)) < 0.35) g.fillRect(wx, wy, 2, 3); xx += bw + 1; }
  } else if (kind === 'coffee') {
    g.fillStyle = lin(y, y + h, [[0, '#4a2a18'], [1, '#1a0c06']]); g.fillRect(x, y, w, h);
    for (let k = 0; k < 9; k++) glow(x + w * hash(k, 21), y + h * hash(k, 22), 12 + 20 * hash(k, 23), 'rgba(255,190,110,0.35)');
    const cx = x + w * 0.75, cy = y + h * 0.62;
    g.fillStyle = '#f2ece2'; g.beginPath(); g.ellipse(cx, cy + h * 0.2, h * 0.3, h * 0.06, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(cx - h * 0.2, cy - h * 0.08); g.lineTo(cx - h * 0.16, cy + h * 0.18); g.quadraticCurveTo(cx, cy + h * 0.24, cx + h * 0.16, cy + h * 0.18); g.lineTo(cx + h * 0.2, cy - h * 0.08); g.fill();
    g.lineWidth = 7; g.strokeStyle = '#f2ece2'; g.beginPath(); g.arc(cx + h * 0.22, cy + h * 0.04, h * 0.07, -1.4, 1.4); g.stroke();
    g.fillStyle = '#5a3018'; g.beginPath(); g.ellipse(cx, cy - h * 0.08, h * 0.2, h * 0.045, 0, 0, Math.PI * 2); g.fill();
    blur(4, () => { g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 6; for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(cx + k * 18, cy - h * 0.12); g.bezierCurveTo(cx + k * 18 + 20, cy - h * 0.3, cx + k * 18 - 20, cy - h * 0.4, cx + k * 18 + 6, cy - h * 0.6); g.stroke(); } });
  } else if (kind === 'car') {
    g.fillStyle = lin(y, y + h, [[0, '#0a1420'], [0.6, '#2a4a6a'], [0.62, '#1a1c20'], [1, '#2a2c30']]); g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 3; g.setLineDash([18, 14]); g.beginPath(); g.moveTo(x, y + h * 0.86); g.lineTo(x + w, y + h * 0.86); g.stroke(); g.setLineDash([]);
    const cx = x + w * 0.66, cy = y + h * 0.7, L = w * 0.28; g.fillStyle = lin(cy - h * 0.2, cy + h * 0.08, [[0, '#9ae0ff'], [0.4, '#2a6a9a'], [1, '#0a1a2a']]);
    g.beginPath(); g.moveTo(cx - L, cy + h * 0.06); g.lineTo(cx - L, cy - h * 0.04); g.quadraticCurveTo(cx - L * 0.5, cy - h * 0.08, cx - L * 0.35, cy - h * 0.18); g.quadraticCurveTo(cx, cy - h * 0.24, cx + L * 0.4, cy - h * 0.12); g.quadraticCurveTo(cx + L, cy - h * 0.08, cx + L, cy + h * 0.02); g.lineTo(cx + L, cy + h * 0.06); g.fill();
    g.fillStyle = '#0a0a0c'; for (const s of [-0.62, 0.62]) { g.beginPath(); g.arc(cx + L * s, cy + h * 0.07, h * 0.075, 0, Math.PI * 2); g.fill(); }
    glow(cx + L, cy - h * 0.02, h * 0.25, 'rgba(160,230,255,0.7)');
  } else if (kind === 'stage') {
    g.fillStyle = '#0a0a10'; g.fillRect(x, y, w, h);
    for (const [cx, c] of [[0.3, 'rgba(255,220,150,0.55)'], [0.7, 'rgba(200,170,255,0.45)']]) { g.fillStyle = c; g.beginPath(); g.moveTo(x + w * cx, y); g.lineTo(x + w * (0.5 - (0.5 - cx) * 0.2) - 30, y + h * 0.72); g.lineTo(x + w * (0.5 - (0.5 - cx) * 0.2) + 30, y + h * 0.72); g.fill(); }
    blur(1, () => { g.fillStyle = '#000000'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(x + w / 2 + s * 16, y + h * 0.42, 9, 11, 0, 0, Math.PI * 2); g.fill(); g.beginPath(); g.moveTo(x + w / 2 + s * 16 - 12, y + h * 0.48); g.lineTo(x + w / 2 + s * 16 + 12, y + h * 0.48); g.lineTo(x + w / 2 + s * 16 + s * 22, y + h * 0.72); g.lineTo(x + w / 2 + s * 16 - s * 6, y + h * 0.72); g.fill(); } });
  } else if (kind === 'moon') {
    g.fillStyle = lin(y, y + h, [[0, '#0a1030'], [1, '#1a2a5a']]); g.fillRect(x, y, w, h);
    for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(255,255,255,${0.3 + 0.7 * hash(k, 31)})`; g.fillRect(x + w * hash(k, 32), y + h * 0.6 * hash(k, 33), 1.5, 1.5); }
    glow(x + w * 0.5, y + h * 0.34, h * 0.32, 'rgba(255,250,230,0.5)'); g.fillStyle = '#f4f0e0'; g.beginPath(); g.arc(x + w * 0.5, y + h * 0.34, w * 0.2, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(180,170,150,0.5)'; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + w * (0.42 + 0.16 * hash(k, 41)), y + h * (0.28 + 0.12 * hash(k, 42)), 3 + 5 * hash(k, 43), 0, Math.PI * 2); g.fill(); }
  } else if (kind === 'shoe') {
    g.fillStyle = lin(y, y + h, [[0, '#f2eee8'], [1, '#c8c0b4']]); g.fillRect(x, y, w, h);
    blur(5, () => { g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(x + w / 2, y + h * 0.56, w * 0.36, 8, 0, 0, Math.PI * 2); g.fill(); });
    const cx = x + w / 2, cy = y + h * 0.46; g.fillStyle = '#e8402a'; g.beginPath(); g.moveTo(cx - w * 0.38, cy + 12); g.quadraticCurveTo(cx - w * 0.4, cy - 18, cx - w * 0.18, cy - 26); g.lineTo(cx + w * 0.02, cy - 10); g.quadraticCurveTo(cx + w * 0.3, cy - 6, cx + w * 0.38, cy + 6); g.lineTo(cx + w * 0.38, cy + 12); g.fill();
    g.fillStyle = '#ffffff'; g.fillRect(cx - w * 0.39, cy + 8, w * 0.78, 7); g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.beginPath(); g.moveTo(cx - w * 0.3, cy - 2); g.quadraticCurveTo(cx, cy - 18, cx + w * 0.2, cy + 2); g.stroke();
  } else if (kind === 'bottle') {
    g.fillStyle = '#12060e'; g.fillRect(x, y, w, h); glow(x + w / 2, y + h * 0.42, h * 0.45, 'rgba(240,120,190,0.55)');
    const cx = x + w / 2, cy = y + h * 0.44; g.fillStyle = 'rgba(255,200,230,0.75)'; g.beginPath(); g.roundRect ? g.roundRect(cx - 28, cy - 30, 56, 66, 10) : g.rect(cx - 28, cy - 30, 56, 66); g.fill();
    g.fillStyle = '#d8b048'; g.fillRect(cx - 9, cy - 46, 18, 16); g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(cx - 20, cy - 24, 6, 50);
  } else if (kind === 'cone') {
    g.fillStyle = lin(y, y + h, [[0, '#8adcf8'], [1, '#e8f8ff']]); g.fillRect(x, y, w, h);
    const cx = x + w / 2, cy = y + h * 0.42; g.fillStyle = '#d8a050'; g.beginPath(); g.moveTo(cx - 26, cy); g.lineTo(cx, cy + 70); g.lineTo(cx + 26, cy); g.fill();
    for (const [dx, dy, c] of [[-12, -8, '#f8d8e0'], [12, -10, '#fff4dc'], [0, -30, '#7a4a30']]) { g.fillStyle = c; g.beginPath(); g.arc(cx + dx, cy + dy, 22, 0, Math.PI * 2); g.fill(); }
    glow(cx - 10, cy - 34, 18, 'rgba(255,255,255,0.6)');
  } else if (kind === 'sax') {
    g.fillStyle = '#140c08'; g.fillRect(x, y, w, h); glow(x + w * 0.5, y + h * 0.35, h * 0.5, 'rgba(255,170,60,0.45)');
    g.save(); g.translate(x + w * 0.5, y + h * 0.4); g.rotate(0.35); g.fillStyle = '#e8b040'; g.fillRect(-6, -60, 12, 70); g.beginPath(); g.moveTo(-6, 10); g.quadraticCurveTo(-6, 40, 16, 40); g.lineTo(26, 18); g.lineTo(34, 22); g.lineTo(22, 52); g.quadraticCurveTo(-18, 56, -18, 10); g.fill(); g.restore();
  } else { g.fillStyle = bg; g.fillRect(x, y, w, h); }
  // film grain: a photograph, not a flat drawing
  for (let k = 0; k < (w * h) / 40; k++) { const v = hash(k, x + y) * 255 | 0; g.fillStyle = `rgba(${v},${v},${v},0.06)`; g.fillRect(x + hash(k, 3 + x) * w, y + hash(k, 5 + y) * h, 1.5, 1.5); }
  g.restore();
}
function star(g, x, y, r) { g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, d = k % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); } g.closePath(); g.fill(); }
export const from = { AH, AW, GLYPHS, GLYPH_ADV, N_BB, N_BLADE, N_BU, N_NEON, N_PAINT, N_PO, N_SHOP, N_TS, PATCH, R_BB, R_BLADE, R_BU, R_GLYPH, R_NEON, R_ONEWAY, R_PO, R_SHOP, R_STOP, R_TS, SIGN_GREEN };
export const paint = { signs };
