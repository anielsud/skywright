// Painters of the game's stored pictures (tools/bake/pictures.py): the cabs' instruments, screens, radios and stickers (src/cabKit.js has where each is), tread plate, brushed metal, carbon.
import { S, SWATCH, TILE } from '../../../src/cabKit.js';
import { mulberry32 } from '../../../src/noise.js';

function atlasCanvas() {
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  const font = (px, w = 'bold') => (g.font = `${w} ${px}px Helvetica, Arial, sans-serif`);
  const text = (s, x, y, px, col = '#e8e8e2', align = 'center') => { font(px); g.fillStyle = col; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  const dial = ([x0, y0, w], o = {}) => { // a round instrument: black face, ticks, numerals, a needle, a red arc
    const cx = x0 + w / 2, cy = y0 + w / 2, R = w * 0.46;
    g.fillStyle = '#060708'; g.fillRect(x0, y0, w, w); g.fillStyle = '#0d0e10'; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
    const a0 = Math.PI * 0.75, span = Math.PI * 1.5, n = o.n || 8;
    if (o.red) { g.strokeStyle = '#d22'; g.lineWidth = w * 0.035; g.beginPath(); g.arc(cx, cy, R * 0.86, a0 + span * o.red, a0 + span); g.stroke(); }
    if (o.green) { g.strokeStyle = '#2b2'; g.lineWidth = w * 0.035; g.beginPath(); g.arc(cx, cy, R * 0.86, a0 + span * o.green[0], a0 + span * o.green[1]); g.stroke(); }
    g.strokeStyle = '#eee'; for (let i = 0; i <= n * 2; i++) { const a = a0 + span * (i / (n * 2)), L = i % 2 ? 0.08 : 0.15; g.lineWidth = i % 2 ? w * 0.008 : w * 0.016; g.beginPath(); g.moveTo(cx + Math.cos(a) * R * 0.92, cy + Math.sin(a) * R * 0.92); g.lineTo(cx + Math.cos(a) * R * (0.92 - L), cy + Math.sin(a) * R * (0.92 - L)); g.stroke(); }
    if (o.nums) for (let i = 0; i <= n; i++) { const a = a0 + span * (i / n); text(String(o.nums[0] + i * o.nums[1]), cx + Math.cos(a) * R * 0.6, cy + Math.sin(a) * R * 0.6, w * 0.085); }
    if (o.label) text(o.label, cx, cy + R * 0.42, w * 0.07, '#bbb');
    if (o.at != null) { const na = a0 + span * o.at; g.strokeStyle = o.needle || '#f4f4f0'; g.lineWidth = w * 0.025; g.beginPath(); g.moveTo(cx - Math.cos(na) * R * 0.15, cy - Math.sin(na) * R * 0.15); g.lineTo(cx + Math.cos(na) * R * 0.82, cy + Math.sin(na) * R * 0.82); g.stroke();
      g.fillStyle = '#222'; g.beginPath(); g.arc(cx, cy, w * 0.04, 0, 7); g.fill(); }
  };
  const rr = (x, y, w, h, r, fill, stroke, lw = 2) => { g.beginPath(); g.roundRect(x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); } };
  g.fillStyle = '#1b1c1f'; g.fillRect(0, 0, S, S);
  // (the round dials' needles are geometry: gauge() below, moving ones liveDisplays.js)
  dial(TILE.gauge, { red: 0.82, nums: [0, 20], n: 6, label: 'PSI' });
  dial(TILE.tach, { red: 0.78, nums: [0, 1], n: 9, label: 'RPM x1000' });
  { // chart plotter: sea, land, depth contours, the boat's track and a menu bar
    const [x, y, w, h] = TILE.chart; g.fillStyle = '#1f5fa8'; g.fillRect(x, y, w, h);
    g.fillStyle = '#2e78c4'; g.beginPath(); g.ellipse(x + w * 0.35, y + h * 0.55, w * 0.42, h * 0.3, 0.4, 0, 7); g.fill();
    g.fillStyle = '#e9d27a'; g.beginPath(); g.moveTo(x + w * 0.6, y); g.bezierCurveTo(x + w * 0.55, y + h * 0.3, x + w * 0.85, y + h * 0.45, x + w * 0.7, y + h * 0.9); g.lineTo(x + w, y + h * 0.9); g.lineTo(x + w, y); g.fill();
    g.strokeStyle = '#9cc8ee'; g.lineWidth = 1.5; for (const k of [0.2, 0.32]) { g.beginPath(); g.ellipse(x + w * 0.62, y + h * 0.45, w * k, h * k * 1.2, 0.2, 0, 7); g.stroke(); }
    g.strokeStyle = '#ff3b3b'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + w * 0.15, y + h * 0.85); g.lineTo(x + w * 0.3, y + h * 0.6); g.lineTo(x + w * 0.42, y + h * 0.45); g.stroke();
    g.fillStyle = '#111'; g.beginPath(); g.moveTo(x + w * 0.42, y + h * 0.38); g.lineTo(x + w * 0.46, y + h * 0.5); g.lineTo(x + w * 0.38, y + h * 0.5); g.fill();
    g.fillStyle = 'rgba(10,14,20,0.85)'; g.fillRect(x, y + h * 0.9, w, h * 0.1); text('SOG 6.2  COG 341  DPT 12m', x + w / 2, y + h * 0.95, 14, '#e8e8e2');
  }
  { // radar: dark, range rings, a heading line, echoes
    const [x, y, w] = TILE.radar, cx = x + w / 2, cy = y + w / 2; g.fillStyle = '#05080a'; g.fillRect(x, y, w, w);
    g.strokeStyle = '#1f6f3a'; g.lineWidth = 1.5; for (const r of [0.15, 0.28, 0.41]) { g.beginPath(); g.arc(cx, cy, w * r, 0, 7); g.stroke(); }
    g.strokeStyle = '#7dffa8'; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx, cy - w * 0.45); g.stroke();
    const grd = g.createRadialGradient(cx, cy, 0, cx, cy, w * 0.45); grd.addColorStop(0, 'rgba(60,255,120,0.35)'); grd.addColorStop(1, 'rgba(60,255,120,0)');
    g.fillStyle = grd; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, w * 0.45, -0.6, 0.15); g.fill();
    g.fillStyle = '#ffd23c'; for (const [a, r, s] of [[0.3, 0.3, 6], [2.2, 0.36, 9], [4.0, 0.2, 5], [5.2, 0.4, 12], [1.2, 0.42, 14]]) { g.beginPath(); g.ellipse(cx + Math.cos(a) * w * r, cy + Math.sin(a) * w * r, s, s * 0.6, a, 0, 7); g.fill(); }
    text('0.75 NM', x + 34, y + 14, 13, '#7dffa8');
  }
  { // engine monitor: two engines' bars and numbers
    const [x, y, w, h] = TILE.engine; g.fillStyle = '#0b0d10'; g.fillRect(x, y, w, h);
    for (const [k, nm] of [[0, 'PORT'], [1, 'STBD']]) { const x0 = x + 12 + k * w / 2; text(nm, x0 + w / 4 - 12, y + 18, 15, '#9fd0ff');
      for (let i = 0; i < 4; i++) { const yy = y + 42 + i * 52, f = [0.62, 0.48, 0.71, 0.35][(i + k) % 4]; rr(x0, yy, w / 2 - 24, 16, 3, '#20242a'); rr(x0, yy, (w / 2 - 24) * f, 16, 3, i === 1 ? '#f2b705' : '#3ccf6a'); text(['1850', '82°', '4.2', '13.8'][i], x0 + w / 4 - 12, yy + 32, 15); } }
  }
  { // switch panel (race truck): two rows of toggles with labels, a guarded red ignition and a starter button
    const [x, y, w, h] = TILE.switches; g.fillStyle = '#2a2c30'; g.fillRect(x, y, w, h);
    g.strokeStyle = '#55595f'; g.lineWidth = 3; g.strokeRect(x + 4, y + 4, w - 8, h - 8);
    const L = ['FUEL', 'IGN', 'FAN', 'LIGHTS', 'PUMP', 'RADIO', 'BRAKE', 'NOS'];
    for (let i = 0; i < 8; i++) { const cx = x + 40 + i * 62; text(L[i], cx, y + 36, 15); rr(cx - 12, y + 52, 24, 34, 6, '#141518', '#666', 2); text(['', 'ON', '', '', '', '', '', ''][i] || 'ON', cx, y + 100, 11, '#aaa'); }
    for (let i = 0; i < 6; i++) { const cx = x + 40 + i * 62; rr(cx - 10, y + 140, 20, 20, 10, i < 3 ? '#3ccf6a' : '#e23b3b'); text(['OIL', 'H2O', 'GEN', 'FIRE', 'TEMP', 'LOW'][i], cx, y + 176, 13); }
    rr(x + w - 120, y + 128, 96, 96, 10, '#c8102e', '#ffd0d0', 3); text('START', x + w - 72, y + 176, 20, '#fff');
    text('KILL', x + w - 160, y + 230, 14, '#ffcc00');
  }
  { // VHF radio face: LCD with channel, buttons, a knob ring
    const [x, y, w, h] = TILE.vhf; g.fillStyle = '#121316'; g.fillRect(x, y, w, h);
    rr(x + 70, y + 16, 120, 62, 6, '#9ec08a'); text('16', x + 130, y + 50, 40, '#1a2a12'); text('USA  HI', x + 130, y + 24, 12, '#1a2a12');
    g.fillStyle = '#2a2c30'; g.beginPath(); g.arc(x + 34, y + 48, 24, 0, 7); g.fill(); g.strokeStyle = '#777'; g.lineWidth = 2; g.stroke();
    for (let i = 0; i < 5; i++) rr(x + 70 + i * 25, y + 90, 20, 22, 4, i === 0 ? '#c8102e' : '#33363b');
    g.fillStyle = '#2a2c30'; g.beginPath(); g.arc(x + 222, y + 64, 22, 0, 7); g.fill(); g.stroke();
  }
  { // fire monitor control panel: labelled buttons for the water cannons, pump pressure
    const [x, y, w, h] = TILE.monitor; g.fillStyle = '#b8bcc2'; g.fillRect(x, y, w, h);
    g.fillStyle = '#c8102e'; g.fillRect(x, y, w, 24); text('FIRE MONITOR', x + w / 2, y + 12, 15, '#fff');
    for (let i = 0; i < 3; i++) { const cx = x + 40 + i * 52; g.fillStyle = ['#c8102e', '#f2b705', '#2a7d3a'][i]; g.beginPath(); g.arc(cx, y + 62, 15, 0, 7); g.fill(); text(['FWD', 'ROOF', 'AFT'][i], cx, y + 94, 12, '#111'); }
    g.fillStyle = '#111'; g.beginPath(); g.arc(x + 214, y + 72, 30, 0, 7); g.fill(); text('PUMP', x + 214, y + 112, 12, '#111');
  }
  { // helicopter avionics stack: audio panel, two comm/nav radios, transponder, GPS
    const [x, y, w, h] = TILE.avionics; g.fillStyle = '#16171a'; g.fillRect(x, y, w, h);
    const unit = (yy, hh, lcd, label) => { rr(x + 6, yy, w - 12, hh - 6, 5, '#0d0e10', '#3a3d42', 2); if (lcd) { rr(x + 50, yy + 12, w - 100, hh - 36, 4, lcd); text(label, x + w / 2, yy + hh / 2 - 6, 22, '#071007'); }
      for (const sx of [26, w - 26]) { g.fillStyle = '#2b2d31'; g.beginPath(); g.arc(x + sx, yy + hh / 2 - 3, 14, 0, 7); g.fill(); g.strokeStyle = '#777'; g.lineWidth = 1.5; g.stroke(); } };
    unit(y + 4, 70, null); for (let i = 0; i < 8; i++) rr(x + 22 + i * 27, y + 24, 20, 20, 3, i % 3 ? '#33363b' : '#f2b705');
    unit(y + 80, 96, '#64e0ff', '121.50'); unit(y + 182, 96, '#64e0ff', '118.30'); unit(y + 284, 80, '#ffb347', '7000');
    unit(y + 370, 136, '#1f5fa8', ''); g.fillStyle = '#e9d27a'; g.fillRect(x + 60, y + 400, 60, 40); g.strokeStyle = '#ff3b3b'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 80, y + 470); g.lineTo(x + 170, y + 390); g.stroke();
  }
  { // annunciator strip
    const [x, y, w, h] = TILE.annun; g.fillStyle = '#0c0d0f'; g.fillRect(x, y, w, h);
    for (let i = 0; i < 6; i++) rr(x + 6 + i * 41, y + 8, 36, h - 16, 3, ['#7a1010', '#7a6010', '#103a7a', '#7a1010', '#2a5a1a', '#7a6010'][i]);
  }
  { // helicopter switch row: master, avionics, lights, fuel
    const [x, y, w, h] = TILE.heliSw; g.fillStyle = '#1e1f22'; g.fillRect(x, y, w, h);
    const L = ['BATT', 'ALT', 'AVION', 'NAV', 'STRB', 'LDG', 'FUEL'];
    for (let i = 0; i < 7; i++) { const cx = x + 22 + i * 35; text(L[i], cx, y + 22, 11); rr(cx - 7, y + 40, 14, 26, 4, '#111', '#666', 1.5); }
    rr(x + 20, y + 84, 216, 30, 4, '#0b0b0c', '#444', 2); text('CLUTCH   GOV   CARB HT', x + 128, y + 99, 12, '#ffcc00');
  }
  { // truck digital dash: shift lights, a speed and a gear
    const [x, y, w, h] = TILE.digi; g.fillStyle = '#050607'; g.fillRect(x, y, w, h);
    for (let i = 0; i < 10; i++) rr(x + 14 + i * 23, y + 10, 18, 12, 3, i < 5 ? '#3ccf6a' : i < 8 ? '#f2b705' : '#e23b3b');
    text('2', x + 54, y + 78, 64, '#fff'); text('48', x + 170, y + 70, 42, '#64e0ff'); text('MPH', x + 170, y + 104, 14, '#aaa');
  }
  { // attitude indicator
    const [x, y, w] = TILE.ai, cx = x + w / 2, cy = y + w / 2; g.fillStyle = '#060708'; g.fillRect(x, y, w, w);
    g.save(); g.beginPath(); g.arc(cx, cy, w * 0.44, 0, 7); g.clip(); g.fillStyle = '#2f7fd0'; g.fillRect(x, y, w, w / 2 + 10); g.fillStyle = '#7a4a22'; g.fillRect(x, y + w / 2 + 10, w, w / 2);
    g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, cy + 10); g.lineTo(x + w, cy + 10); g.stroke(); for (const d of [-30, 30]) { g.beginPath(); g.moveTo(cx - 24, cy + 10 + d); g.lineTo(cx + 24, cy + 10 + d); g.stroke(); } g.restore();
    g.strokeStyle = '#f2b705'; g.lineWidth = 6; g.beginPath(); g.moveTo(cx - 60, cy); g.lineTo(cx - 18, cy); g.lineTo(cx, cy + 14); g.lineTo(cx + 18, cy); g.lineTo(cx + 60, cy); g.stroke();
  }
  { // altimeter: 0-9 all the way round (hundreds on the long hand, thousands on the short one), a Kollsman window
    const [x0, y0, w] = TILE.alt, cx = x0 + w / 2, cy = y0 + w / 2, R = w * 0.46; g.fillStyle = '#060708'; g.fillRect(x0, y0, w, w); g.fillStyle = '#0d0e10'; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
    g.strokeStyle = '#eee'; for (let i = 0; i < 50; i++) { const a = -Math.PI / 2 + (i / 50) * Math.PI * 2, L = i % 5 ? 0.08 : 0.16; g.lineWidth = i % 5 ? w * 0.008 : w * 0.018; g.beginPath(); g.moveTo(cx + Math.cos(a) * R * 0.93, cy + Math.sin(a) * R * 0.93); g.lineTo(cx + Math.cos(a) * R * (0.93 - L), cy + Math.sin(a) * R * (0.93 - L)); g.stroke(); }
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i / 10) * Math.PI * 2; text(String(i), cx + Math.cos(a) * R * 0.62, cy + Math.sin(a) * R * 0.62, w * 0.1); }
    text('ALT', cx, cy - R * 0.3, w * 0.065, '#bbb'); text('100 FEET', cx, cy + R * 0.32, w * 0.05, '#bbb');
    g.fillStyle = '#1b1c1f'; g.fillRect(cx + R * 0.22, cy - R * 0.09, R * 0.42, R * 0.18); text('29.92', cx + R * 0.43, cy, w * 0.05, '#f2f2ee');
  }
  { // solid swatches in the attitude tile's corners (outside its round face): what needles and lamps are coloured from
    const [x, y] = TILE.ai; for (const [k, col] of [['white', '#ffffff'], ['orange', '#ff6a1a'], ['hub', '#222326']]) { const [u, v] = SWATCH[k]; g.fillStyle = col; g.fillRect(x + u, y + v, 14, 14); } }
  { // compass card (a magnetic compass's face)
    const [x, y, w] = TILE.compass; g.fillStyle = '#e8e4d6'; g.fillRect(x, y, w, w);
    for (let i = 0; i < 36; i++) { const xx = x + (i / 36) * w * 2 % w; g.fillStyle = '#111'; g.fillRect(xx, y + w * 0.3, 2, i % 3 ? 20 : 34); }
    for (const [k, s] of [[0, 'N'], [0.25, 'E'], [0.5, 'S'], [0.75, 'W']]) text(s, x + k * w + 12, y + w * 0.65, 34, '#111');
  }
  { // plain brushed plate with screws (blank panels)
    const [x, y, w, h] = TILE.plate; g.fillStyle = '#3a3d42'; g.fillRect(x, y, w, h);
    const rnd = mulberry32(116); for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(255,255,255,${rnd() * 0.05})`; g.fillRect(x, y + rnd() * h, w, 1); }
    for (const [sx, sy] of [[12, 12], [w - 12, 12], [12, h - 12], [w - 12, h - 12]]) { g.fillStyle = '#888'; g.beginPath(); g.arc(x + sx, y + sy, 5, 0, 7); g.fill(); }
  }
  { // placards: four 128 x 64 stickers (caution, fire extinguisher, data plate, kill switch)
    const [x, y] = TILE.placard, P = [['#f2c300', '#111', 'CAUTION', 'KEEP CLEAR'], ['#c8102e', '#fff', 'FIRE', 'EXTINGUISHER'], ['#d9dcdf', '#111', 'MAX 2 PERSONS', 'NO SMOKING'], ['#111', '#f2c300', 'KILL', 'SWITCH']];
    P.forEach(([bg, fg, a1, a2], k) => { const px = x + (k % 2) * 128, py = y + Math.floor(k / 2) * 64; g.fillStyle = bg; g.fillRect(px + 2, py + 2, 124, 60); g.strokeStyle = fg; g.lineWidth = 2; g.strokeRect(px + 6, py + 6, 116, 52); text(a1, px + 64, py + 24, 15, fg); text(a2, px + 64, py + 44, 11, fg); });
  }
  return c;
}
function tread() {
  const W = 128, c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, W); g.fillStyle = '#fff';
  for (const [x, y, a] of [[32, 32, 0.6], [96, 96, 0.6], [96, 32, -0.6], [32, 96, -0.6]]) { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.ellipse(0, 0, 22, 5, 0, 0, 7); g.fill(); g.restore(); }
  return c;
}
function brushed() {
    const r = mulberry32(5);
    const W = 128, c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d'); g.fillStyle = '#999'; g.fillRect(0, 0, W, W);
    for (let i = 0; i < 220; i++) { const v = 120 + r() * 90 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, r() * W, W, 1); }
    return c;
}
function carbon() {
  const W = 64, c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d');
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = (x + y) % 2 ? 70 : 40; g.fillStyle = `rgb(${v},${v},${v + 4})`; g.fillRect(x * 8, y * 8, 8, 8); g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(x * 8, y * 8 + ((x + y) % 2 ? 0 : 3), 8, 2); }
  return c;
}
export const from = { S, SWATCH, TILE };
export const paint = { cab: atlasCanvas, 'cab-tread': tread, 'cab-brushed': brushed, 'cab-carbon': carbon };
