// The city's signs' JavaScript, as it was before kern/signs.h: what tools/test/signsk.js holds the compiled one to.
// Signs (#564, quality ladder): lettering and pictures for a city's street level, Medium up (Low: none of this runs).
//  - storefronts (High up, with the building relief's sign boards, relief.js signBoard(): its sink): a lettered face on
//    each board (invented shop names: DELI, PIZZA, PHARMACY...), some of them neon (bright letters on black, lit at
//    night), and blade signs standing out from the wall over some shops;
//  - rooftop billboards (Medium up, on low buildings by a street: invented ads), more of them a tier up; round Times
//    Square, its facades covered in bright screens (High up: more of them, glowing at night);
//  - street-name blades at the junctions (the real names: tools/realworld/signs.py, assets/real/<id>/signs.json.gz),
//    one-way arrows on their posts, stop signs at the T junctions; green gantries over the expressways before their
//    exits (the real route numbers and destinations).
// One atlas texture (drawn on a canvas at load: every face, the street lettering's glyphs, a few flat colours for posts
// and frames), mipmapped; one material program (MeshStandardMaterial with map + emissiveMap, the airport signs' own:
// airportKit.js), three materials of it (lit by night: shops and billboards; Times Square: bright by day too; street
// signs: just catching the street light). A mesh per relief cell (its shops, billboards) and per 250 m cell near the
// camera (street signs, gantries). No brands: every name and picture here is invented.
import * as THREE from 'three';
import { OldHits } from './hits.js';
import { KIND } from '../../../src/layout/format.js';
import { gunzipped } from '../../../src/gunzip.js';

const AW = 2048, AH = 3072; // (#600: 2048 tall until the billboards' 28 more designs; 3072 x 2048 RGBA, mipmapped: 32 MB)
const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const pick = (a, h) => a[Math.floor(h * a.length) % a.length];

// ---------------- the atlas ----------------
const SHOP = ['DELI', 'PIZZA', 'PHARMACY', 'LAUNDROMAT', 'HARDWARE', 'BAGELS', 'NAIL SALON', 'BAKERY', 'CAFE', 'DINER', 'GROCERY', 'FLOWERS', 'BARBER', 'SHOE REPAIR',
  'DRY CLEANERS', 'WINE & LIQUOR', 'BOOKS', 'NOODLES', 'TACOS', 'SUSHI', 'OPTICAL', 'JEWELRY', 'LOCKSMITH', 'FRUIT & VEG', 'PHONES', 'HOT DOGS'];
const OWNER = ['', 'LUCKY', 'GOLDEN', 'SUNRISE', 'CORNER', 'PARK', 'EMPIRE', 'NEW', 'ROYAL', 'HAPPY', 'METRO', 'BEST', 'TONY\'S', 'MARIA\'S', 'STAR', 'UPTOWN'];
const SUB = ['EST. 1962', 'OPEN 7 DAYS', 'SINCE 1988', 'OPEN 24 HOURS', 'FAMILY OWNED', 'FRESH DAILY', 'WE DELIVER', ''];
const SHOP_ST = [ // [bg, fg, font, frame]
  ['#8a1c18', '#f6f0e2', 'bold {px}px sans-serif', '#e8c860'], ['#1f4a32', '#f2eee4', 'bold {px}px serif', '#e8c860'], ['#1c2c5a', '#ffffff', 'bold {px}px sans-serif', null],
  ['#f2eee2', '#a01818', 'bold {px}px sans-serif', '#a01818'], ['#202020', '#e8c860', 'bold italic {px}px serif', '#e8c860'], ['#d8b048', '#1a1a1a', 'bold {px}px sans-serif', null],
  ['#2a5a6a', '#ffffff', 'bold {px}px sans-serif', '#ffffff'], ['#ffffff', '#1c2c5a', 'bold {px}px serif', '#1c2c5a'], ['#b8501c', '#fff8e8', 'bold {px}px sans-serif', null], ['#6a1a2a', '#f2e6c8', 'italic bold {px}px serif', '#d8b048'],
];
const NEON = ['OPEN', 'BAR', 'PIZZA', 'COCKTAILS', 'LIQUORS', 'DINER', 'KARAOKE', 'TATTOO', 'HOTEL', 'BILLIARDS', 'NOODLES', 'OPEN 24 HRS'];
const NEON_C = ['#ff3a5a', '#3af0ff', '#ffd23a', '#7aff5a', '#ff7af0', '#ff8a2a'];
const BLADE = ['HOTEL', 'BAR', 'DELI', 'PAWN', 'PIZZA', 'CAFE', 'OPEN', 'GYM', 'SUSHI', 'SHOES', 'BOOKS', 'TAVERN'];
const N_SHOP = 80, N_NEON = 24, N_BLADE = 24, N_BB = 16, N_BU = 8, N_PO = 12, N_PAINT = 4, N_TS = 8;
const GLYPHS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.-&/\',()#';
const SIGN_GREEN = '#0b6a45';
// regions (pixels: x, y, w, h)
const R_SHOP = (i) => [(i % 8) * 256, Math.floor(i / 8) * 64, 256, 64]; // 80: y 0..640
const R_NEON = (i) => [(i % 8) * 256, 640 + Math.floor(i / 8) * 64, 256, 64]; // 24: y 640..832
const R_BLADE = (i) => [i * 64, 832, 64, 256]; // 24: x 0..1536, y 832..1088
const R_BB = (i) => [(i % 4) * 512, (i < 8 ? 1088 : 2048 - 512) + Math.floor(i / 4) * 256, 512, 256]; // 16 (2:1): y 1088..1600, 2048..2560
const R_BU = (i) => [(i % 4) * 512, 2560 + Math.floor(i / 4) * 144, 512, 144]; // 8 bulletins (3.5:1): y 2560..2848
const R_PO = (i) => [i * 168, 2848, 168, 224]; // 12 posters (3:4): y 2848..3072; the last N_PAINT painted on brick
const R_TS = (i) => [i * 256, 1600, 256, 320]; // 8: y 1600..1920
const R_GLYPH = (i) => [(i % 51) * 40, 1920 + Math.floor(i / 51) * 64, 40, 64]; // y 1920..2048
const R_STOP = [1536, 832, 128, 128], R_ONEWAY = [[1664, 832, 256, 64], [1664, 896, 256, 64]]; // (one way: arrow right, arrow left)
const PATCH = { green: [1536, 960, 32, 32], steel: [1568, 960, 32, 32], dark: [1600, 960, 32, 32], white: [1632, 960, 32, 32], grey: [1664, 960, 32, 32] };
const PATCH_C = { green: SIGN_GREEN, steel: '#5a5e62', dark: '#1e2024', white: '#e8e8e4', grey: '#8a8c8e' };

function drawAtlas() {
  const c = document.createElement('canvas'); c.width = AW; c.height = AH; const g = c.getContext('2d');
  const G = { adv: [], idx: new Map() };
  if (!g?.fillRect) return { canvas: c, G };
  g.fillStyle = '#303236'; g.fillRect(0, 0, AW, AH);
  const fit = (t, font, px, maxW) => { let s = px; g.font = font.replace('{px}', s); while (s > 8 && g.measureText(t).width > maxW) { s -= 2; g.font = font.replace('{px}', s); } return s; };
  // shop boards: a name (an owner's and the trade), sometimes a line under it, in one of the styles, a frame
  for (let i = 0; i < N_SHOP; i++) {
    const [x, y, w, h] = R_SHOP(i), st = SHOP_ST[i % SHOP_ST.length], trade = SHOP[i % SHOP.length], own = pick(OWNER, hash(i, 3)), sub = pick(SUB, hash(i, 5));
    const name = own && trade.length < 10 ? own + ' ' + trade : trade;
    g.fillStyle = st[0]; g.fillRect(x, y, w, h);
    if (st[3]) { g.strokeStyle = st[3]; g.lineWidth = 3; g.strokeRect(x + 4, y + 4, w - 8, h - 8); }
    g.fillStyle = st[1]; g.textAlign = 'center'; g.textBaseline = 'middle';
    const big = sub ? 34 : 42, s = fit(name, st[2], big, w - 22); g.font = st[2].replace('{px}', s); g.fillText(name, x + w / 2, y + (sub ? h * 0.42 : h * 0.53));
    if (sub) { g.font = 'bold 13px sans-serif'; g.fillText(sub, x + w / 2, y + h * 0.8); }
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
    const [x, y, w, h] = R_BLADE(i), t = BLADE[i % BLADE.length], st = SHOP_ST[(i * 3) % SHOP_ST.length], neon = i >= BLADE.length;
    g.fillStyle = neon ? '#0c0a0e' : st[0]; g.fillRect(x, y, w, h);
    g.strokeStyle = neon ? NEON_C[i % NEON_C.length] : st[3] || st[1]; g.lineWidth = 3; g.strokeRect(x + 4, y + 4, w - 8, h - 8);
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
    G.adv.push(ch === ' ' ? 16 : a + 2); G.idx.set(ch, i);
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
  return { canvas: c, G };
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
// a region's uv rectangle [u0, v0 (bottom), u1, v1 (top)], inset half a texel (a patch: its middle)
// a Times Square screen's picture by its shape (#600): tall ones its own screens or a poster, wide ones a 2:1 board's, the
// widest a bulletin's (u: 0..1, which)
const tsFace = (a, u) => a < 1 ? (u < 0.5 ? R_TS(Math.floor(u * 2 * N_TS)) : R_PO(Math.floor((u - 0.5) * 2 * (N_PO - N_PAINT)))) : a < 2.6 ? R_BB(Math.floor(u * N_BB)) : R_BU(Math.floor(u * N_BU));
const uvOf = ([x, y, w, h], inset = 0.5) => [(x + inset) / AW, 1 - (y + h - inset) / AH, (x + w - inset) / AW, 1 - (y + inset) / AH];
const uvPatch = (k) => { const [x, y, w, h] = PATCH[k]; const u = (x + w / 2) / AW, v = 1 - (y + h / 2) / AH; return [u, v, u, v]; };

// ---------------- geometry: quads (two triangles), positions about a cell's origin ----------------
class Quads {
  // (typed arrays grown as needed: a Times Square cell is thousands of rectangles, plain arrays and spreads cost ms)
  constructor(ox, oz) { this.ox = ox; this.oz = oz; this.n3 = 0; this.cap = 0; this.grow(256); }
  grow(nv) { if (nv <= this.cap) return; const cap = Math.max(nv, this.cap * 2), f = (A, k) => { const b = new Float32Array(cap * k); if (A) b.set(A.subarray(0, this.n3 / 3 * k)); return b; }; this.p = f(this.p, 3); this.n = f(this.n, 3); this.uv = f(this.uv, 2); this.cap = cap; }
  get count() { return this.n3 / 3; }
  // a rectangle: at o, right r (unit, horizontal), up u (unit), normal nn; from (t0, y0) to (t1, y1); uv rect U (u0 v0 u1 v1)
  rect(o, r, u, nn, t0, y0, t1, y1, U) {
    const ox = o[0] - this.ox, oy = o[1], oz = o[2] - this.oz;
    const ax = ox + r[0] * t0 + u[0] * y0, ay = oy + r[1] * t0 + u[1] * y0, az = oz + r[2] * t0 + u[2] * y0, bx = ox + r[0] * t1 + u[0] * y0, by = oy + r[1] * t1 + u[1] * y0, bz = oz + r[2] * t1 + u[2] * y0;
    const cx = ox + r[0] * t1 + u[0] * y1, cy = oy + r[1] * t1 + u[1] * y1, cz = oz + r[2] * t1 + u[2] * y1, dx = ox + r[0] * t0 + u[0] * y1, dy = oy + r[1] * t0 + u[1] * y1, dz = oz + r[2] * t0 + u[2] * y1;
    this.tri(ax, ay, az, bx, by, bz, cx, cy, cz, nn, U[0], U[1], U[2], U[1], U[2], U[3]); this.tri(ax, ay, az, cx, cy, cz, dx, dy, dz, nn, U[0], U[1], U[2], U[3], U[0], U[3]);
  }
  tri(ax, ay, az, bx, by, bz, cx, cy, cz, nn, ua, va, ub, vb, uc, vc) {
    const i = this.n3; this.grow(i / 3 + 3); const P = this.p, N = this.n, T = this.uv, j = (i / 3) * 2;
    P[i] = ax; P[i + 1] = ay; P[i + 2] = az; P[i + 3] = bx; P[i + 4] = by; P[i + 5] = bz; P[i + 6] = cx; P[i + 7] = cy; P[i + 8] = cz;
    for (let k = 0; k < 9; k += 3) { N[i + k] = nn[0]; N[i + k + 1] = nn[1]; N[i + k + 2] = nn[2]; }
    T[j] = ua; T[j + 1] = va; T[j + 2] = ub; T[j + 3] = vb; T[j + 4] = uc; T[j + 5] = vc; this.n3 = i + 9;
  }
  // an upright box (centre x, z; half sizes along its axis a (unit x, z) and across; y0..y1), flat colour U, sides and top
  box(x, z, ax, az, ha, hc, y0, y1, U) {
    const cx = -az, cz = ax;
    for (const [nx, nz, ex, ez, h, w] of [[ax, az, cx, cz, ha, hc], [-ax, -az, -cx, -cz, ha, hc], [cx, cz, -ax, -az, hc, ha], [-cx, -cz, ax, az, hc, ha]]) this.rect([x + nx * h, 0, z + nz * h], [ex, 0, ez], [0, 1, 0], [nx, 0, nz], -w, y0, w, y1, U);
    this.rect([x, y1, z], [ax, 0, az], [cx, 0, cz], [0, 1, 0], -ha, -hc, ha, hc, U);
  }
  mesh(mat) {
    const n = this.n3; if (!n) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p.slice(0, n), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.n.slice(0, n), 3)); g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, (n / 3) * 2), 2));
    g.computeBoundingSphere(); this.p = this.n = this.uv = null;
    const m = new THREE.Mesh(g, mat); m.position.set(this.ox, 0, this.oz); m.matrixAutoUpdate = false; m.updateMatrix(); m.receiveShadow = true; m.name = 'signs';
    return m;
  }
}
const UP = [0, 1, 0];
// a wall's frame (p -> r: the wall seen from outside, as relief.js writes it): its unit along, its normal out
const wallFrame = (p, r) => { const L = Math.hypot(r[0] - p[0], r[1] - p[1]) || 1, ux = (r[0] - p[0]) / L, uz = (r[1] - p[1]) / L; return { L, along: [ux, 0, uz], out: [-uz, 0, ux] }; };

// tier: storefront faces with the relief's level 2; billboards (share of low buildings by a street), Times Square's
// screens (how high up its walls, every wall or one) with level 1; street signs and gantries within these of the camera
export const TIER = {
  medium: { bb: 0.04, wall: 0.03, paint: 0.02, ts: 22, tsAll: false, tsGlow: 1.0, post: 260, gantry: 1100 },
  high: { bb: 0.07, wall: 0.05, paint: 0.035, ts: 55, tsAll: true, tsGlow: 1.8, post: 360, gantry: 1600 },
  ultra: { bb: 0.1, wall: 0.07, paint: 0.05, ts: 70, tsAll: true, tsGlow: 2.2, post: 460, gantry: 2000 },
};
export const GLYPH_LIST = GLYPHS;
const TIMES_SQ = [40.7580, -73.9855], TS_R = 130; // (Times Square: the bowtie between 42nd and 47th Streets, Broadway and 7th Avenue)
const CELL = 250; // (m: the street signs' cells)

export class Signs {
  // city: the CityScenery (its world, group, toLocal meta); q: the tier's name
  constructor(world, meta, group, q) {
    this.T = TIER[q]; this.w = world; this.group = group; this.on = !!this.T && typeof document !== 'undefined';
    if (!this.on) return;
    const ta = performance.now(), { canvas, G } = drawAtlas(); this.G = G; this.atlasMs = performance.now() - ta;
    const tex = (this.tex = new THREE.CanvasTexture(canvas)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; // (mipmapped: the lettering blurs into its board's colour far off, no shimmer)
    // (the airport signs' features, map + emissiveMap: their program, airportKit.js)
    const mk = () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0 });
    this.mat = mk(); this.tsMat = mk(); this.stMat = mk(); this.mat.name = 'signs'; this.tsMat.name = 'signs.ts'; this.stMat.name = 'signs.street';
    const [tx, tz] = meta ? toLocal(meta, TIMES_SQ[0], TIMES_SQ[1]) : [NaN, NaN]; this.ts = [tx, tz];
    this.stats = { shop: 0, neon: 0, blade: 0, bb: 0, wall: 0, paint: 0, ts: 0, post: 0, stop: 0, gantry: 0, cells: 0, tris: 0 };
    this.cells = new Map(); this.at = null; this.Q = []; this.ver = 0; /* (ver: a mesh made or dropped, for New mode's draw side, src/gfx/layers/signs.js) */
    if (meta && world.loc?.id && typeof fetch !== 'undefined') this.load(world.loc.id);
  }
  async load(id) {
    try {
      const r = await fetch(`assets/real/${id}/signs.json.gz`); if (!r.ok) return;
      const D = JSON.parse(new TextDecoder().decode(await gunzipped(r))); this.D = D;
      // (by cell: posts, stops, gantries' offsets)
      const by = (this.by = new Map()), put = (k, x, z, i) => { const key = Math.floor(x / 10 / CELL) + ',' + Math.floor(z / 10 / CELL); let c = by.get(key); if (!c) by.set(key, (c = { p: [], s: [], g: [] })); c[k].push(i); };
      for (let i = 0; i < D.posts.length; i += 10) put('p', D.posts[i], D.posts[i + 1], i);
      for (let i = 0; i < D.stops.length; i += 5) put('s', D.stops[i], D.stops[i + 1], i);
      for (let i = 0; i < D.gantries.length; i += 7) put('g', D.gantries[i], D.gantries[i + 1], i);
      this.at = null;
    } catch (e) { console.warn('[signs]', e); }
  }
  // ---- a relief cell's signs (realCity.js relStep): its shops' boards (the relief's sink, sb: [p, r, a, b, y0, y1, s]
  // each), billboards and Times Square's screens (from the buildings' descriptors, rd), at relief level L
  cellMeshes(x, z, sb, rd, L) {
    if (!this.on) return null;
    const A = new Quads(x, z), B = new Quads(x, z), C = new Quads(x, z), T = this.T;
    for (const b of rd) if (L >= 1) this.roof(A, B, C, b, T);
    const n1 = A.count;
    if (L >= 2) for (const s of sb) this.shop(A, s);
    const out = { m: A.mesh(this.mat), ts: B.mesh(this.tsMat), pw: C.mesh(this.stMat), n1 }; // (pw: ads painted on walls, lit only as the street signs are)
    for (const m of [out.m, out.ts, out.pw]) if (m) { this.group.add(m); this.stats.tris += m.geometry.attributes.position.count / 3; }
    this.ver++; return out;
  }
  dropCell(o) { if (!o) return; this.ver++; for (const m of [o.m, o.ts, o.pw]) if (m) { this.group.remove(m); this.stats.tris -= m.geometry.attributes.position.count / 3; m.geometry.dispose(); } }
  // a shop's board's face: lettered (or neon), and over some shops a blade standing out from the wall
  shop(Q, [p, r, a, b, y0, y1, s]) {
    const F = wallFrame(p, r), w = b - a, h = y1 - y0; if (w < 1 || h < 0.3) return;
    const o = [p[0] + F.out[0] * 0.305, 0, p[1] + F.out[2] * 0.305], neon = s * 97 % 1 < 0.2;
    const fh = h * 0.86, fw = Math.min(w - 0.12, fh * (neon ? 4.6 : 4.2)), t0 = a + (w - fw) / 2;
    const U = uvOf(neon ? R_NEON(Math.floor(s * 7919) % N_NEON) : R_SHOP(Math.floor(s * 104729) % N_SHOP), 1.5);
    Q.rect(o, F.along, UP, F.out, t0, y0 + (h - fh) / 2, t0 + fw, y0 + (h + fh) / 2, U);
    this.stats[neon ? 'neon' : 'shop']++;
    if (s * 31 % 1 < 0.22 && w > 2.5) { // a blade: out from the wall at the shop's edge, over the board
      const t = a + 0.35, bx = p[0] + F.along[0] * t, bz = p[1] + F.along[2] * t, bw = 0.62, bh = 2.4, yb = y1 + 0.5, o0 = 0.35;
      const c = [bx + F.out[0] * o0, 0, bz + F.out[2] * o0], Ub = uvOf(R_BLADE(Math.floor(s * 6151) % N_BLADE), 1.5), Uk = uvPatch('dark');
      Q.rect(c, F.out, UP, [-F.along[0], 0, -F.along[2]], 0, yb, bw, yb + bh, Ub); // (its two faces: each read from its side)
      Q.rect([c[0] + F.out[0] * bw, 0, c[2] + F.out[2] * bw], [-F.out[0], 0, -F.out[2]], UP, F.along, 0, yb, bw, yb + bh, Ub);
      Q.box(bx + F.out[0] * 0.17, bz + F.out[2] * 0.17, F.out[0], F.out[2], 0.18, 0.03, yb + bh - 0.12, yb + bh - 0.04, Uk); // (its bracket)
      this.stats.blade++;
    }
  }
  // a building's roof sign (a billboard on a low building by a street) or Times Square's screens on its walls
  roof(A, B, C, b, T) {
    const { P, street } = b; if (!street || P.length < 3) return;
    const n = P.length; let cx = 0, cz = 0; for (const q of P) { cx += q[0]; cz += q[1]; } cx /= n; cz /= n;
    const inTS = Math.hypot(cx - this.ts[0], cz - this.ts[1]) < TS_R;
    if (inTS) {
      for (let k = 0; k < n; k++) {
        if (!street[k]) continue;
        const p = P[(k + 1) % n], r = P[k], F = wallFrame(p, r); if (F.L < 6) continue;
        const top = Math.min(b.eave - 1, b.yFloor + T.ts), y0 = b.yFloor + 5; if (top < y0 + 4) continue;
        if (!T.tsAll && hash(b.o, k) < 0.5) continue;
        // (rows of screens of their own heights, some wide, some gaps where the building shows: as the square's are)
        const o = [p[0] + F.out[0] * 0.5, 0, p[1] + F.out[2] * 0.5], Uk = uvPatch('dark');
        for (let y = y0, row = 0; y + 3 < top; row++) {
          const ph = 4 + 7 * hash(b.o * 7 + k, row), y1 = Math.min(y + ph, top); let t = 0.4;
          while (t < F.L - 1.5) {
            const h = hash(b.o * 13 + k * 5 + row, Math.round(t * 10)), cw = Math.min(F.L - 0.4 - t, 3 + 11 * h * h);
            if (h > 0.18 || !row) { B.rect(o, F.along, UP, F.out, t, y, t + cw, y1, uvOf(tsFace(cw / (y1 - y), hash(h * 1e4, 3)), 1.5)); B.rect([o[0] - F.out[0] * 0.02, 0, o[2] - F.out[2] * 0.02], F.along, UP, F.out, t - 0.15, y - 0.15, t + cw + 0.15, y1 + 0.15, Uk); this.stats.ts++; } // (its dark frame round it)
            t += cw + 0.3;
          }
          y = y1 + 0.5 + (hash(b.o, row + 50) < 0.3 ? 3 : 0);
        }
      }
      return;
    }
    // (#600) a board on the roof (a low building by a street), on a street wall's upper floors, or painted on a side wall
    const H = b.wTop - b.yFloor; if (H < 7) return;
    if (H <= 32 && hash(b.o, 811) < T.bb) { this.rooftop(A, b, P, street); return; }
    if (H >= 10 && H <= 90 && hash(b.o, 821) < T.wall) this.wallBoard(A, b, P, street);
    if (H >= 10 && H <= 50 && hash(b.o, 831) < T.paint) this.painted(C, b, P, street);
  }
  // is the air in front of a wall clear (ds m out, at heights ys, at t0, the middle and t1 along)? A wall the city calls a
  // street's can still have a neighbour built against it, and a side wall shows only above the lower roofs next door:
  // a board there would be drawn inside the next building (the city's collision boxes, realCity.js hit)
  clear(p, F, t0, t1, ys, ds) {
    const city = this.w.towns?.city; if (!city) return true; const old = OldHits.of(this.w);
    const q = this.q3 || (this.q3 = { x: 0, y: 0, z: 0 });
    for (const d of ds) for (const t of [t0, (t0 + t1) / 2, t1]) for (const y of ys) { q.x = p[0] + F.along[0] * t + F.out[0] * d; q.z = p[1] + F.along[2] * t + F.out[2] * d; q.y = y; if (old.gridHit(q)) return false; }
    return true;
  }
  // the longest wall (of a street's, or of the others: side), k its index, or -1
  longest(P, street, side, min) { let best = -1, bl = min; for (let k = 0; k < P.length; k++) { if (!street[k] === !side) continue; const q = P[k], s = P[(k + 1) % P.length], L = Math.hypot(s[0] - q[0], s[1] - q[1]); if (L > bl) { bl = L; best = k; } } return best; }
  // lamps along a board's top or foot (gooseneck arms out from it, white heads: lit at night with the board, the
  // material's emissive), at height y, out from o (the board's face) along the frame F, n of them over [t0, t0 + W]
  lamps(Q, o, F, t0, W, y, n, down) {
    const Us = uvPatch('steel'), Uw = uvPatch('white');
    for (let k = 0; k < n; k++) { const t = t0 + W * (k + 0.5) / n, x = o[0] + F.along[0] * t, z = o[2] + F.along[2] * t;
      Q.box(x + F.out[0] * 0.5, z + F.out[2] * 0.5, F.out[0], F.out[2], 0.5, 0.03, y - 0.03, y + 0.03, Us);
      Q.box(x + F.out[0] * 1.0, z + F.out[2] * 1.0, F.along[0], F.along[2], 0.22, 0.12, down ? y - 0.12 : y, down ? y : y + 0.12, Uw); }
  }
  rooftop(A, b, P, street) {
    const n = P.length, best = this.longest(P, street, false, 9); if (best < 0) return;
    const p = P[(best + 1) % n], r = P[best], F = wallFrame(p, r), bl = F.L, f = hash(b.o, 815), bu = f < 0.4; // (formats: a long bulletin, a 2:1 board in two sizes)
    const W = Math.min(bu ? 15 : f < 0.7 ? 9 : 14, bl - 2), Hb = bu ? W / 3.55 : W * 0.5, t0 = (F.L - W) / 2, yb = b.wTop + 1.6, back = -1.6;
    const o = [p[0] + F.out[0] * back, 0, p[1] + F.out[2] * back], U = uvOf(bu ? R_BU(Math.floor(hash(b.o, 813) * N_BU)) : R_BB(Math.floor(hash(b.o, 813) * N_BB)), 1.5), Uk = uvPatch('dark'), Us = uvPatch('steel');
    A.rect(o, F.along, UP, F.out, t0, yb, t0 + W, yb + Hb, U);
    const ob = [o[0] - F.out[0] * 0.25, 0, o[2] - F.out[2] * 0.25]; A.rect(ob, [-F.along[0], 0, -F.along[2]], UP, [-F.out[0], 0, -F.out[2]], -(t0 + W), yb, -t0, yb + Hb, Uk); // (its back)
    for (let k = 0; k <= 2; k++) { const t = t0 + 0.4 + (W - 0.8) * k / 2, x = ob[0] + F.along[0] * t, z = ob[2] + F.along[2] * t; A.box(x, z, F.along[0], F.along[2], 0.12, 0.12, b.wTop - 0.2, yb + Hb * 0.85, Us); }
    A.box(ob[0] + F.along[0] * (t0 + W / 2) + F.out[0] * 0.5, ob[2] + F.along[2] * (t0 + W / 2) + F.out[2] * 0.5, F.along[0], F.along[2], W / 2, 0.45, yb - 0.12, yb - 0.04, Us); // (its catwalk)
    this.lamps(A, o, F, t0, W, yb - 0.1, Math.max(2, Math.round(W / 4)), false); // (lamps on the catwalk, lighting it from below)
    this.stats.bb++;
  }
  // a board hung on a street wall's upper floors: a poster (3:4) or a 2:1 board, a dark frame round it, standing off the
  // wall on brackets, two lamps over it
  wallBoard(A, b, P, street) {
    const n = P.length, k = this.longest(P, street, false, 7); if (k < 0) return;
    const p = P[(k + 1) % n], r = P[k], F = wallFrame(p, r), po = hash(b.o, 823) < 0.6;
    let W = po ? Math.min(5, Math.max(3, F.L * 0.3)) : Math.min(9, Math.max(5, F.L * 0.5)), Hb = po ? W * 4 / 3 : W / 2;
    const top = Math.min(b.eave ?? b.wTop, b.wTop) - 1.5, y0 = Math.max(b.yFloor + 5, top - Hb); if (top - y0 < 2.5 || W > F.L - 1) return;
    Hb = top - y0; if (po) W = Math.min(W, Hb * 0.75); else W = Math.min(W, Hb * 2);
    const t0 = 0.6 + hash(b.o, 825) * (F.L - W - 1.2), off = 0.35, o = [p[0] + F.out[0] * off, 0, p[1] + F.out[2] * off];
    if (!this.clear(p, F, t0, t0 + W, [y0 + 0.5, y0 + Hb - 0.5], [1.5, 8, 16])) return; // (facing a street, not a light well)
    const U = uvOf(po ? R_PO(Math.floor(hash(b.o, 827) * (N_PO - N_PAINT))) : R_BB(Math.floor(hash(b.o, 827) * N_BB)), 1.5), Uk = uvPatch('dark'), Us = uvPatch('steel');
    A.rect(o, F.along, UP, F.out, t0, y0, t0 + W, y0 + Hb, U);
    const of = [o[0] - F.out[0] * 0.03, 0, o[2] - F.out[2] * 0.03]; A.rect(of, F.along, UP, F.out, t0 - 0.18, y0 - 0.18, t0 + W + 0.18, y0 + Hb + 0.18, Uk); // (its frame)
    for (const t of [t0 + 0.3, t0 + W - 0.3]) for (const y of [y0 + 0.3, y0 + Hb - 0.3]) { const x = p[0] + F.along[0] * t + F.out[0] * off / 2, z = p[1] + F.along[2] * t + F.out[2] * off / 2; A.box(x, z, F.out[0], F.out[2], off / 2, 0.05, y - 0.05, y + 0.05, Us); } // (brackets)
    this.lamps(A, o, F, t0, W, y0 + Hb + 0.25, 2, true);
    this.stats.wall++;
  }
  // an old ad painted on the brick of a side wall, high up where it shows over the lower roofs next door
  painted(C, b, P, street) {
    const n = P.length, k = this.longest(P, street, true, 7); if (k < 0) return;
    const p = P[(k + 1) % n], r = P[k], F = wallFrame(p, r), top = b.wTop - 1.2;
    let W = Math.min(F.L - 2, 9), Hb = W * 4 / 3; if (top - Hb < b.yFloor + 3) { Hb = top - b.yFloor - 3; W = Hb * 0.75; } if (W < 3) return;
    const t0 = (F.L - W) / 2, o = [p[0] + F.out[0] * 0.08, 0, p[1] + F.out[2] * 0.08];
    if (!this.clear(p, F, t0, t0 + W, [top - Hb * 0.6, top - 0.5], [1.5, 8])) return; // (its upper part at least clear of the roofs next door)
    C.rect(o, F.along, UP, F.out, t0, top - Hb, t0 + W, top, uvOf(R_PO(N_PO - N_PAINT + Math.floor(hash(b.o, 833) * N_PAINT)), 1.5));
    this.stats.paint++;
  }
  // ---- street signs and gantries near the camera: a mesh per 250 m cell, made when it comes within reach (posts, or
  // gantries' longer reach), one a frame; dropped past it
  update(cam, budget) {
    if (!this.on) return;
    const k = this.w.lightsK ?? (this.w.night ? 1 : 0), lit = Math.min(1, k / 0.12);
    this.mat.emissiveIntensity = 1.1 * lit; this.stMat.emissiveIntensity = 0.3 * lit; this.tsMat.emissiveIntensity = 0.5 + this.T.tsGlow * lit;
    if (!this.by || !cam) return;
    if (!this.at || Math.hypot(cam.x - this.at.x, cam.z - this.at.z) > 40) {
      this.at = { x: cam.x, z: cam.z }; const R = this.T.gantry, r = Math.ceil(R / CELL), gx = Math.floor(cam.x / CELL), gz = Math.floor(cam.z / CELL), want = new Map();
      for (let i = gx - r; i <= gx + r; i++) for (let j = gz - r; j <= gz + r; j++) {
        const key = i + ',' + j, c = this.by.get(key); if (!c) continue;
        const d = Math.hypot(Math.max(i * CELL - cam.x, 0, cam.x - (i + 1) * CELL), Math.max(j * CELL - cam.z, 0, cam.z - (j + 1) * CELL)), lv = d < this.T.post ? 2 : d < R && c.g.length ? 1 : 0;
        if (lv) want.set(key, [d, lv]);
      }
      for (const [key, e] of this.cells) if ((want.get(key)?.[1] || 0) !== e.lv) { this.dropStreet(e); this.cells.delete(key); }
      this.Q = [...want].filter(([key]) => !this.cells.has(key)).sort((a, b) => a[1][0] - b[1][0]).map(([key, [, lv]]) => [key, lv]);
    }
    const t0 = performance.now();
    while (this.Q.length) { const [key, lv] = this.Q.shift(); this.cells.set(key, this.street(key, lv)); if (performance.now() - t0 > budget) break; }
  }
  dropStreet(e) { this.ver++; if (e.m) { this.group.remove(e.m); this.stats.tris -= e.m.geometry.attributes.position.count / 3; e.m.geometry.dispose(); } this.stats.cells--; }
  groundY(x, z) { const L = this.w.layout, y = L?.placeY?.(x, z); return y === y && y !== undefined ? y : this.w.sampleGrid(x, z); }
  // the post's place: out from the junction's middle along the corner's bisector, past the kerb (the baked layout's
  // tarmac and kerb, as signals.js places its poles), or 9 m out
  postAt(x, z, bx, bz) {
    const L = this.w.layout; let d = 9;
    if (L?.on && L.kindAt(x, z) >= 0) { let was = false; for (let s = 0; s < 40; s += 0.25) { const k = L.kindAt(x + bx * s, z + bz * s); if (k < 0) break; const road = k === KIND.tarmac || k === KIND.kerb; if (road) was = true; else if (was) { d = s + 0.9; break; } } } // (as signals.js's poles)
    return [x + bx * d, z + bz * d];
  }
  street(key, lv) {
    const c = this.by.get(key), D = this.D, [i, j] = key.split(',').map(Number), Q = new Quads(i * CELL, j * CELL), Us = uvPatch('steel'), Ug = uvPatch('grey');
    if (lv >= 2) {
      for (const o of c.p) {
        const v = D.posts; const [x, z] = this.postAt(v[o] / 10, v[o + 1] / 10, v[o + 2] / 100, v[o + 3] / 100), y = this.groundY(x, z);
        Q.box(x, z, 1, 0, 0.045, 0.045, y, y + 3.75, Us);
        this.blade(Q, x, y + 3.62, z, v[o + 4] / 1000, D.names[v[o + 5]]); this.blade(Q, x, y + 3.3, z, v[o + 7] / 1000, D.names[v[o + 8]]);
        if (v[o + 6]) this.oneway(Q, x, y + 2.75, z, v[o + 4] / 1000, v[o + 6]); else if (v[o + 9]) this.oneway(Q, x, y + 2.75, z, v[o + 7] / 1000, v[o + 9]);
        this.stats.post++;
      }
      for (const o of c.s) {
        const v = D.stops, ux = v[o + 2] / 100, uz = v[o + 3] / 100, hw = v[o + 4] / 10, rx = uz, rz = -ux; // (the side street's way out; the approaching driver's right)
        const x = v[o] / 10 + ux * 9 + rx * (hw + 1.4), z = v[o + 1] / 10 + uz * 9 + rz * (hw + 1.4), y = this.groundY(x, z);
        Q.box(x, z, 1, 0, 0.035, 0.035, y, y + 2.4, Us);
        this.octagon(Q, x + ux * 0.05, y + 2.45, z + uz * 0.05, ux, uz, 0.38, uvOf(R_STOP, 1), false); this.octagon(Q, x + ux * 0.03, y + 2.45, z + uz * 0.03, -ux, -uz, 0.38, Ug, true);
        this.stats.stop++;
      }
    }
    for (const o of c.g) this.gantry(Q, o);
    const m = Q.mesh(this.stMat); if (m) { this.group.add(m); this.stats.tris += m.geometry.attributes.position.count / 3; }
    this.stats.cells++; this.ver++;
    return { m, lv };
  }
  // a run of the street lettering (text, glyph height gh m) on a face: from t0 along r, at y0 (its bottom), as
  // rect()'s; returns its width
  textW(t, gh) { let w = 0; for (const ch of t) w += this.G.adv[this.G.idx.get(ch) ?? 0]; return (w / 64) * gh; }
  text(Q, o, r, nn, t, t0, y0, gh) {
    let s = t0;
    for (const ch of t) {
      const gi = this.G.idx.get(ch) ?? 0, [x, y] = R_GLYPH(gi), a = this.G.adv[gi], w = (a / 64) * gh;
      Q.rect(o, r, UP, nn, s, y0, s + w, y0 + gh, [(x + 1) / AW, 1 - (y + 63) / AH, (x + 1 + a) / AW, 1 - (y + 1) / AH]); s += w;
    }
  }
  // a street's name blade at the top of a post (x, y its middle, z), along heading a (rad, in x z); both faces
  blade(Q, x, y, z, a, name) {
    if (!name) return;
    const gh = 0.24, L = this.textW(name, gh) + 0.3, h = 0.28, ax = Math.cos(a), az = Math.sin(a), Ugr = uvPatch('green');
    const cx = x + ax * (L / 2 + 0.05), cz = z + az * (L / 2 + 0.05); // (out from the post along its street)
    for (const sd of [1, -1]) {
      const nx = -az * sd, nz = ax * sd, rx = nz, rz = -nx, o = [cx + nx * 0.012, 0, cz + nz * 0.012]; // (the face's normal; the reader's right)
      Q.rect(o, [rx, 0, rz], UP, [nx, 0, nz], -L / 2, y - h / 2, L / 2, y + h / 2, Ugr);
      this.text(Q, [o[0] + nx * 0.004, 0, o[2] + nz * 0.004], [rx, 0, rz], [nx, 0, nz], name, -L / 2 + 0.15, y - gh / 2 - 0.01, gh);
    }
  }
  // a ONE WAY sign under the blades: along heading a, the arrow the way the traffic goes (f: +1 along a, -1 against)
  oneway(Q, x, y, z, a, f) {
    const ax = Math.cos(a) * f, az = Math.sin(a) * f, L = 0.9, h = 0.24, cx = x + Math.cos(a) * 0.5, cz = z + Math.sin(a) * 0.5;
    for (const sd of [1, -1]) {
      const nx = -Math.sin(a) * sd, nz = Math.cos(a) * sd, rx = nz, rz = -nx, right = rx * ax + rz * az > 0;
      Q.rect([cx + nx * 0.012, 0, cz + nz * 0.012], [rx, 0, rz], UP, [nx, 0, nz], -L / 2, y - h / 2, L / 2, y + h / 2, uvOf(R_ONEWAY[right ? 0 : 1], 1));
    }
  }
  // an octagonal plate facing (nx, nz), radius r, centre (x, y, z): uv over U's square (a flat colour: one texel)
  octagon(Q, x, y, z, nx, nz, r, U) {
    const rx = nz, rz = -nx, cu = (U[0] + U[2]) / 2, cv = (U[1] + U[3]) / 2, hu = (U[2] - U[0]) / 2, hv = (U[3] - U[1]) / 2, ox = Q.ox, oz = Q.oz;
    const pt = (k) => { const a = (k + 0.5) * Math.PI / 4, c = Math.cos(a), s = Math.sin(a); return [[x + rx * c * r - ox, y + s * r, z + rz * c * r - oz], [cu + c * hu, cv + s * hv]]; };
    const C = [[x - ox, y, z - oz], [cu, cv]];
    for (let k = 0; k < 8; k++) { const A = pt(k), B = pt(k + 1); Q.tri(...C[0], ...A[0], ...B[0], [nx, 0, nz], ...C[1], ...A[1], ...B[1]); }
  }
  // an overhead gantry: two posts beyond the carriageway's edges, a truss across, a green panel facing the traffic
  // (its exit number, route and destination in the street lettering)
  gantry(Q, o) {
    const v = this.D.gantries, N = this.D.names, x = v[o] / 10, z = v[o + 1] / 10, a = v[o + 2] / 1000, w = v[o + 3] / 10;
    const tx = Math.cos(a), tz = Math.sin(a), rx = -tz, rz = tx, y = this.w.groundAt?.(x, z, this.w.sampleGrid(x, z) + 40)?.h ?? this.groundY(x, z), Us = uvPatch('steel'), Ugr = uvPatch('green'), Ug = uvPatch('grey');
    const half = w / 2 + 1.6, yT = y + 6.4;
    for (const s of [-1, 1]) Q.box(x + rx * half * s, z + rz * half * s, tx, tz, 0.18, 0.18, y, yT + 0.9, Us);
    Q.box(x, z, rx, rz, half, 0.12, yT, yT + 0.12, Us); Q.box(x, z, rx, rz, half, 0.12, yT + 0.78, yT + 0.9, Us);
    const lines = [v[o + 5] >= 0 ? N[v[o + 5]] : null, v[o + 6] >= 0 ? N[v[o + 6]] : null].filter(Boolean), ex = v[o + 4] >= 0 ? N[v[o + 4]] : null; if (!lines.length) return;
    const gh = 0.85, lw = Math.max(...lines.map((t) => this.textW(t, gh))), W = Math.min(w + 2 * 1.4, lw + 0.8), H = lines.length * 1.0 + 0.3; // (letters about 0.45 m: legible from a few hundred metres)
    const nx = -tx, nz = -tz, fo = [x + nx * 0.2, 0, z + nz * 0.2]; // (facing the traffic: its normal against the way it goes; the reader's right)
    const right = [nz, 0, -nx], yb = yT - 0.2 - H + 1.0;
    Q.rect(fo, right, UP, [nx, 0, nz], -W / 2, yb, W / 2, yb + H, Ugr);
    Q.rect([x + nx * 0.17, 0, z + nz * 0.17], [-right[0], 0, -right[2]], UP, [-nx, 0, -nz], -W / 2, yb, W / 2, yb + H, Ug); // (its back)
    const fo2 = [fo[0] + nx * 0.005, 0, fo[2] + nz * 0.005];
    lines.forEach((t, k) => this.text(Q, fo2, right, [nx, 0, nz], t, -this.textW(t, gh) / 2, yb + H - 0.15 - (k + 1) * 1.0 + 0.05, gh));
    if (ex) { const ew = this.textW(ex, 0.42) + 0.4; Q.rect(fo, right, UP, [nx, 0, nz], W / 2 - ew, yb + H, W / 2, yb + H + 0.6, Ugr); this.text(Q, fo2, right, [nx, 0, nz], ex, W / 2 - ew + 0.2, yb + H + 0.08, 0.42); }
    this.stats.gantry++;
  }
}
// (realworld.js toLocal, without its module: three.js only)
function toLocal(meta, lat, lon) {
  const th = THREE.MathUtils.degToRad(meta.north || 0), d = Math.PI / 180, R = 6371008.8;
  const E = (lon - meta.lon0) * d * R * Math.cos(meta.lat0 * d), N = (lat - meta.lat0) * d * R;
  return [E * Math.cos(th) - N * Math.sin(th), -(E * Math.sin(th) + N * Math.cos(th))];
}
