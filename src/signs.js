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
// airportKit.js), three materials of it. The signs themselves are made in kern/signs.h, a group per relief cell (its shops,
// billboards) and per 250 m cell near the camera (street signs, gantries). No brands: every name and picture here is invented.
import * as THREE from 'three';
import { gunzipped } from './gunzip.js';
import { WorldK } from './worldK.js';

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
// where each face is in the picture, in kern/signs.h's order (F_*): u0, v0, u1, v1, in from its edges by some of a pixel; a flat colour is its middle's
const uvOf = ([x, y, w, h], inset) => [(x + inset) / AW, 1 - (y + h - inset) / AH, (x + w - inset) / AW, 1 - (y + inset) / AH], uvMid = ([x, y, w, h]) => uvOf([x + w / 2, y + h / 2, 0, 0], 0);
const run = (n, R) => Array.from({ length: n }, (_, i) => uvOf(R(i), 1.5));
const faces = (adv) => Float64Array.from([...run(N_SHOP, R_SHOP), ...run(N_NEON, R_NEON), ...run(N_BLADE, R_BLADE), ...run(N_BB, R_BB), ...run(N_BU, R_BU), ...run(N_PO, R_PO), ...run(N_TS, R_TS), ...['green', 'steel', 'dark', 'white', 'grey'].map((k) => uvMid(PATCH[k])),
  uvOf(R_STOP, 1), ...R_ONEWAY.map((r) => uvOf(r, 1)), ...adv.map((a, i) => { const [x, y] = R_GLYPH(i); return [(x + 1) / AW, 1 - (y + 63) / AH, (x + 1 + a) / AW, 1 - (y + 1) / AH]; })].flat());

// tier: storefront faces with the relief's level 2; billboards (share of low buildings by a street), Times Square's
// screens (how high up its walls, every wall or one) with level 1; street signs and gantries within these of the camera
export const TIER = {
  medium: { bb: 0.04, wall: 0.03, paint: 0.02, ts: 22, tsAll: false, tsGlow: 1.0, post: 260, gantry: 1100 },
  high: { bb: 0.07, wall: 0.05, paint: 0.035, ts: 55, tsAll: true, tsGlow: 1.8, post: 360, gantry: 1600 },
  ultra: { bb: 0.1, wall: 0.07, paint: 0.05, ts: 70, tsAll: true, tsGlow: 2.2, post: 460, gantry: 2000 },
};
const TIMES_SQ = [40.7580, -73.9855]; // (Times Square: the bowtie between 42nd and 47th Streets, Broadway and 7th Avenue)

// A group of signs is asked for here (todo) and made by src/gfx/layers/signs.js as it's sent (make): a relief cell's (its buildings' descriptors, its
// shops' boards) or a street cell's (its number, its level). Nothing of it is kept on the page
export class Signs {
  // meta: the place's (toLocal); q: the tier's name; solids: the city's (solidsK.js), what a board mustn't hang inside
  constructor(world, meta, q, solids) {
    const T = TIER[q]; this.w = world; this.solids = solids; this.on = !!T && typeof document !== 'undefined'; if (!this.on) return;
    const ta = performance.now(), { canvas, G } = drawAtlas(); this.atlasMs = performance.now() - ta;
    const tex = (this.tex = new THREE.CanvasTexture(canvas)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; // (mipmapped: the lettering blurs into its board's colour far off, no shimmer)
    // (the runs' materials, kern/signs.h's order: lit at night; the street's and the painted ads, just catching the street light; Times Square's, bright by day too)
    const mk = (name) => { const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0 }); m.name = name; return m; }; this.mats = [mk('signs'), mk('signs.street'), mk('signs.ts')]; this.open(meta, T, G);
    if (meta && world.loc?.id && typeof fetch !== 'undefined') this.load(world.loc.id);
  }
  // the module's part (T: a tier, G: the lettering's { adv, idx })
  open(meta, T, G) {
    this.G = G; this.tsGlow = T.tsGlow; const { solids } = this, at = meta ? toLocal(meta, TIMES_SQ[0], TIMES_SQ[1]) : [1e9, 1e9], f = faces(G.adv), n = f.length, E = (this.E = solids.E), p = E.halloc((n + G.adv.length) * 8) >>> 0; new Float64Array(E.memory.buffer, p, n + G.adv.length).set([...f, ...G.adv]);
    this.p = E.snNew(this.in(E, Float64Array.of(T.bb, T.wall, T.paint, T.ts, T.tsAll ? 1 : 0, T.post, T.gantry, ...at)), p, p + n * 8) >>> 0;
    this.todo = []; this.gone = []; this.streets = new Map(); this.want = []; return this; // (todo, gone: for the layer; streets: the groups by street cell)
  }
  in(E, A) { E.areset(); const p = E.aalloc(A.byteLength + 8) >>> 0; new A.constructor(E.memory.buffer, p, A.length).set(A); return p; }
  async load(id) {
    try { const r = await fetch(`assets/real/${id}/signs.json.gz`); if (r.ok) this.survey(JSON.parse(new TextDecoder().decode(await gunzipped(r)))); } catch (e) { console.warn('[signs]', e); }
  }
  // the place's survey in, in one block of whole numbers: its posts, stops and gantries, its names by their letters
  survey(D) {
    if (!this.p) return; const { E } = this, at = [0], text = []; for (const t of D.names) { for (const c of t || '') text.push(this.G.idx.get(c) ?? 0); at.push(text.length); }
    const L = [[D.posts.length / 10, D.stops.length / 5, D.gantries.length / 7], D.posts, D.stops, D.gantries, at, text], p = E.halloc(L.reduce((s, a) => s + a.length * 4, 8)) >>> 0; let q = p; const ps = L.map((a) => { new Int32Array(E.memory.buffer, q, a.length).set(a); const o = q; q += a.length * 4; return o; });
    E.snSurvey(this.p, ...ps, p);
  }
  // a relief cell's signs asked for (D: its buildings' descriptors, boards: the relief's, 9 numbers each, or none); let go of
  cell(x, z, D, boards) { const g = { x, z, D, boards }; this.todo.push(g); return g; }
  drop(g) { const i = this.todo.indexOf(g); if (i >= 0) this.todo.splice(i, 1); else this.gone.push(g); }
  // a group made, read where it lies, good until the module's next asked for anything: { x, z, vertices, indices, runs: [first, how many, box] a material }, or null
  make(g) { // (in the World's module, whose ground they stand on; what lasts is the session's, E: one heap has it all)
    const { E } = WorldK.of(this.w); let p; if (g.street !== undefined) p = E.snStreet(this.p, g.street, g.lv); else { const n = g.D.length, B = g.boards || [], A = new Float64Array(n + B.length); A.set(g.D); A.set(B, n); const a = this.in(E, A); p = E.snCell(this.p, g.x, g.z, a, n, a + n * 8, B.length / 9, this.solids.p); g.D = g.boards = null; }
    const b = E.memory.buffer, O = new Int32Array(b, p >>> 0, 8), box = new Float32Array(b, (p >>> 0) + 32, 18), nv = O[2]; if (!nv) return null;
    const [x, z] = new Float64Array(b, (p >>> 0) + 104, 2);
    return { x, z, nv, vertices: new Uint8Array(b, O[0] >>> 0, nv * 28), indices: new (nv > 65535 ? Uint32Array : Uint16Array)(b, O[1] >>> 0, O[3]), runs: [0, 1, 2].map((k) => [O[4 + k], O[5 + k] - O[4 + k], box.subarray(k * 6, k * 6 + 6)]) };
  }
  // the street signs and gantries near the camera (asked for nearest first, as the frame's share allows: next), and the signs' glow by the hour
  update(cam) {
    if (!this.on) return; const k = this.w.lightsK ?? (this.w.night ? 1 : 0), lit = Math.min(1, k / 0.12); [1.1 * lit, 0.3 * lit, 0.5 + this.tsGlow * lit].forEach((v, i) => { this.mats[i].emissiveIntensity = v; });
    const { E, p } = this; if (!cam || !E.snStep(p, cam.x, cam.z)) return; const list = (q) => { const n = E.snCount(p, q); return n ? [...new Int32Array(E.memory.buffer, E.snOut(p, q) >>> 0, n)] : []; };
    for (const c of list(0)) { this.gone.push(this.streets.get(c)); this.streets.delete(c); } this.want = list(1);
  }
  next() { if (this.todo.length) return this.todo.shift(); if (!this.want.length) return null; const [street, lv] = this.want.splice(0, 2), g = { street, lv }; this.streets.set(street, g); return g; }
  // how many of each have been made (kern/signs.h ST_*)
  get stats() { const { E } = this, n = new Int32Array(E.memory.buffer, E.snOut(this.p, 2) >>> 0, 10); return Object.fromEntries(['shop', 'neon', 'blade', 'bb', 'wall', 'paint', 'ts', 'post', 'stop', 'gantry'].map((k, i) => [k, n[i]])); }
  free() { if (this.p) { this.E.snFree(this.p); this.p = 0; } this.on = false; }
}
// (realworld.js toLocal, without its module: three.js only)
function toLocal(meta, lat, lon) {
  const th = THREE.MathUtils.degToRad(meta.north || 0), d = Math.PI / 180, R = 6371008.8;
  const E = (lon - meta.lon0) * d * R * Math.cos(meta.lat0 * d), N = (lat - meta.lat0) * d * R;
  return [E * Math.cos(th) - N * Math.sin(th), -(E * Math.sin(th) + N * Math.cos(th))];
}
