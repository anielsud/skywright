// Cab kit's materials and pictures (what is built with them: tools/models/parts/cabkit.mjs): the small furniture of enclosed cabs (the monster truck's cab, the fireboat's wheelhouse, the helicopter's
// bubble), taken from what real ones carry: instrument faces, screens, radios and switch panels, all drawn on one
// texture atlas so a whole dashboard is one material (one draw call, a little self-lit like a real backlit panel);
// gauges with bezels, toggle switches and knobs as geometry where the eye goes; a racing containment seat, harness
// webbing and foam padding for roll-cage tubes.
//
// Faces are placed with a matrix whose local +Z points out of the panel towards the viewer (faceM), so a face built in
// local XY (a PlaneGeometry, a CircleGeometry) lies flat on the panel.
import * as THREE from 'three';
import { mergeGeometries } from './shapes.js';
import { mergeVertices } from './mergeVerts.js';
import { V, ringLoft, pipe } from './partDetail.js';
import { named } from './named.js';

const cache = new Map();
const cached = (k, make) => { if (!cache.has(k)) cache.set(k, make()); return cache.get(k); };

// ---------- the atlas ----------
export const S = 1024;
// tile rects [x, y, w, h] in atlas pixels (canvas y down)
export const TILE = {
  gauge: [0, 0, 256, 256], tach: [256, 0, 256, 256], chart: [512, 0, 256, 256], radar: [768, 0, 256, 256],
  engine: [0, 256, 256, 256], switches: [256, 256, 512, 256], vhf: [768, 256, 256, 128], monitor: [768, 384, 256, 128],
  avionics: [0, 512, 256, 512], annun: [256, 512, 256, 64], heliSw: [256, 576, 256, 128], digi: [512, 512, 256, 128],
  ai: [768, 512, 256, 256], alt: [512, 640, 256, 256], compass: [256, 704, 256, 256], plate: [768, 768, 256, 256], placard: [512, 896, 256, 128],
};
// solid swatches (pixel offsets in the attitude tile's corners): the needles' colours, and white for vertex-tinted pieces
const SWATCH = { white: [4, 4], orange: [22, 4], hub: [4, 22] };
export const swatchUV = (k) => { const [x, y] = TILE.ai, [u, v] = SWATCH[k]; return [(x + u + 7) / S, 1 - (y + v + 7) / S]; };
export const WHITE_UV = swatchUV('white');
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
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`; g.fillRect(x, y + Math.random() * h, w, 1); }
    for (const [sx, sy] of [[12, 12], [w - 12, 12], [12, h - 12], [w - 12, h - 12]]) { g.fillStyle = '#888'; g.beginPath(); g.arc(x + sx, y + sy, 5, 0, 7); g.fill(); }
  }
  { // placards: four 128 x 64 stickers (caution, fire extinguisher, data plate, kill switch)
    const [x, y] = TILE.placard, P = [['#f2c300', '#111', 'CAUTION', 'KEEP CLEAR'], ['#c8102e', '#fff', 'FIRE', 'EXTINGUISHER'], ['#d9dcdf', '#111', 'MAX 2 PERSONS', 'NO SMOKING'], ['#111', '#f2c300', 'KILL', 'SWITCH']];
    P.forEach(([bg, fg, a1, a2], k) => { const px = x + (k % 2) * 128, py = y + Math.floor(k / 2) * 64; g.fillStyle = bg; g.fillRect(px + 2, py + 2, 124, 60); g.strokeStyle = fg; g.lineWidth = 2; g.strokeRect(px + 6, py + 6, 116, 52); text(a1, px + 64, py + 24, 15, fg); text(a2, px + 64, py + 44, 11, fg); });
  }
  return c;
}
export const atlasMat = named('cab.atlasMat', () => {
  const t = new THREE.CanvasTexture(atlasCanvas()); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.55, metalness: 0, roughness: 0.35 });
});

// ---------- placing things on a panel ----------
// a box, centre c (local to m), size s
export function box(bag, m, c, s, mat) { const g = new THREE.BoxGeometry(...s); g.translate(...c); if (m) g.applyMatrix4(m); bag.add(g, mat); return g; }

// ---------- materials ----------
export const blackM = named('cab.blackM', () => kind('powder', new THREE.MeshStandardMaterial({ color: 0x141518, metalness: 0.2, roughness: 0.55 })));
export const satinBlack = named('cab.satinBlack', () => kind('powder', new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.1, roughness: 0.62 })));
// powder-coated / anodised sheet aluminium (dash panels, door cards, floor plates)
export const sheetAlu = named('cab.sheetAlu', (c) => kind('brushed', new THREE.MeshStandardMaterial({ color: c, metalness: 0.85, roughness: 0.42, roughnessMap: brushed() })), 0x9aa0a8);
export const carbon = named('cab.carbon', () => { const t = carbonTex(); return kind('carbon', new THREE.MeshPhysicalMaterial({ color: 0x2a2c30, map: t, metalness: 0.2, roughness: 0.38, clearcoat: 0.9, clearcoatRoughness: 0.12 })); });
// suede / race fabric (seat inserts, harness pads)
export const suede = named('cab.suede', (c) => kind('fabric', new THREE.MeshPhysicalMaterial({ color: c, metalness: 0, roughness: 0.95, sheen: 0.6, sheenRoughness: 0.7, sheenColor: new THREE.Color(0.25, 0.25, 0.25) })), 0x202124);
export const webbing = named('cab.webbing', (c) => kind('fabric', new THREE.MeshStandardMaterial({ color: c, metalness: 0, roughness: 0.8 })));
export const foam = named('cab.foam', (c) => kind('foam', new THREE.MeshStandardMaterial({ color: c, metalness: 0, roughness: 0.98 })), 0x1a1b1d);
// diamond tread plate (a race truck's floor): a bump map of raised diamonds on brushed aluminium, box uvs (repeat set per use)
export const treadPlate = named('cab.treadPlate', () => {
  const W = 128, c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, W); g.fillStyle = '#fff';
  for (const [x, y, a] of [[32, 32, 0.6], [96, 96, 0.6], [96, 32, -0.6], [32, 96, -0.6]]) { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.ellipse(0, 0, 22, 5, 0, 0, 7); g.fill(); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 30);
  return kind('floor', new THREE.MeshStandardMaterial({ color: 0xb4b9c0, metalness: 0.9, roughness: 0.35, bumpMap: t, bumpScale: 3, roughnessMap: brushed() }));
});
function brushed() {
  return cached('ckBrushed', () => {
    const W = 128, c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d'); g.fillStyle = '#999'; g.fillRect(0, 0, W, W);
    for (let i = 0; i < 220; i++) { const v = 120 + Math.random() * 90 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, Math.random() * W, W, 1); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  });
}
function carbonTex() {
  const W = 64, c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d');
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = (x + y) % 2 ? 70 : 40; g.fillStyle = `rgb(${v},${v},${v + 4})`; g.fillRect(x * 8, y * 8, 8, 8); g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(x * 8, y * 8 + ((x + y) % 2 ? 0 : 3), 8, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------- seats, belts, padding ----------
// A moulded seat shell lofted along a spine (frames: { o, N, hw, f }: o a point on the occupant's surface on the
// seat's centre line, N the unit normal towards the occupant there, hw the shell's half-width, f how far its side
// walls rise above that surface). Its section, across x and along N (n), is one closed U, every corner rounded (so
// smoothed normals never fold over a sharp edge): a rolled rim on each side wall (radius t / 2), the outer face
// down the side and round under the back (n = -c - t, bowed out by `bulge` in the middle), the inner face down the
// wall to the padding's bed at n = -c. Faces wind outwards; the outer half (rim tops, sides, back) takes `outer`, the
// inner half (rims' insides, walls, bed) `inner`; flat caps close the ends (each triangle turned to face away).
export function shellLoft(bag, frames, { c, t, R = 0.05, Ri = 0.03, bulge = 0.006 }, outer, inner) {
  const rr = t / 2, c45 = Math.SQRT1_2, nb = -c - t;
  const sec = (hw, f) => {
    const L = -hw + rr, Rx = hw - rr, Rc = Math.min(R, hw * 0.45), Ic = Math.min(Ri, (hw - t) * 0.45);
    return [[L, f + rr], [L - rr * c45, f + rr * c45], [-hw, f], [-hw, nb + Rc], [-hw + Rc * (1 - c45), nb + Rc * (1 - c45)], [-hw + Rc, nb], [0, nb - bulge],
      [hw - Rc, nb], [hw - Rc * (1 - c45), nb + Rc * (1 - c45)], [hw, nb + Rc], [hw, f], [Rx + rr * c45, f + rr * c45], [Rx, f + rr], // (12: outer ends)
      [Rx - rr * c45, f + rr * c45], [hw - t, f], [hw - t, -c + Ic], [hw - t - Ic * (1 - c45), -c + Ic * (1 - c45)], [hw - t - Ic, -c], [0, -c],
      [-(hw - t - Ic), -c], [-(hw - t - Ic * (1 - c45)), -c + Ic * (1 - c45)], [-(hw - t), -c + Ic], [-hw + t, f], [L + rr * c45, f + rr * c45]];
  };
  const X = V(1, 0, 0), secs = frames.map((fr) => sec(fr.hw, fr.f)), K = secs[0].length;
  const pt = (k, i) => frames[k].o.clone().addScaledVector(X, secs[k][i][0]).addScaledVector(frames[k].N, secs[k][i][1]);
  const strip = (ids, mat) => {
    const pos = [], uv = [], idx = [], n = ids.length; let v = 0; // (uvs in metres / 0.6 along the section and the spine: the carbon weave's scale)
    for (let k = 0; k < frames.length; k++) { if (k) v += frames[k].o.distanceTo(frames[k - 1].o); let u = 0, q = null; for (const i of ids) { const p = pt(k, i); if (q) u += p.distanceTo(q); q = p; pos.push(p.x, p.y, p.z); uv.push(u / 0.6, v / 0.6); } }
    for (let k = 0; k < frames.length - 1; k++) for (let j = 0; j < n - 1; j++) { const a = k * n + j, b = a + 1, cc = b + n, d = a + n; idx.push(a, b, cc, a, cc, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); bag.add(g, mat);
  };
  strip([...Array(13).keys()], outer); strip([...Array(K - 11).keys()].map((i) => (i + 12) % K), inner); // (round to point 0 again: the inner face meets the outer on both lips)
  for (const [k, k2] of [[0, 1], [frames.length - 1, frames.length - 2]]) {
    const q = secs[k], away = frames[k].o.clone().sub(frames[k2].o), tris = THREE.ShapeUtils.triangulateShape(q.map(([x, n]) => new THREE.Vector2(x, n)), []), pos = [];
    for (const tr of tris) { const [A, B, C] = tr.map((i) => pt(k, i)), flip = B.clone().sub(A).cross(C.clone().sub(A)).dot(away) < 0; for (const p of flip ? [A, C, B] : [A, B, C]) pos.push(p.x, p.y, p.z); }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cg.computeVertexNormals(); bag.add(cg, outer);
  }
}
// the seat's own frame: x across, s up the back's line, d behind its face (as seatGeo's surfaces), at `at` raked by tilt
export const seatM = ([ax, ay, az], tilt) => new THREE.Matrix4().makeBasis(V(1, 0, 0), V(0, Math.cos(tilt), Math.sin(tilt)), V(0, -Math.sin(tilt), Math.cos(tilt))).setPosition(ax, ay, az + 0.02);
export const stitchM = named('cab.stitchM', () => new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0, roughness: 0.8 }));
// a flat belt (webbing) along points, width wd, thickness th, its flat face turned towards `n` (or flat on the way)
export function strap(bag, pts, wd, th, mat, n = V(0, 0, 1)) {
  const rings = [];
  for (let i = 0; i < pts.length; i++) {
    const t = (i < pts.length - 1 ? pts[i + 1].clone().sub(pts[i]) : pts[i].clone().sub(pts[i - 1])).normalize();
    const side = t.clone().cross(n).normalize(), nn = side.clone().cross(t).normalize(), p = pts[i];
    rings.push([p.clone().addScaledVector(side, wd / 2).addScaledVector(nn, th / 2), p.clone().addScaledVector(side, -wd / 2).addScaledVector(nn, th / 2), p.clone().addScaledVector(side, -wd / 2).addScaledVector(nn, -th / 2), p.clone().addScaledVector(side, wd / 2).addScaledVector(nn, -th / 2)]);
  }
  bag.add(ringLoft(rings, true, true), mat);
}
export { mergeGeometries, pipe };
// leather upholstery (light aircraft and helicopter seats): a soft sheen, a fine grain from the roughness
export const leather = named('cab.leather', (c) => kind('leather', new THREE.MeshPhysicalMaterial({ color: c, metalness: 0, roughness: 0.55, sheen: 0.4, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.35, 0.35, 0.35), clearcoat: 0.15, clearcoatRoughness: 0.4 })), 0x8d9096);
// An upholstered cushion: a rounded box (corner radius r) whose faces bulge out by `bulge`, with `pleats` channels sewn
// across its front (-z) face. Centred on the origin, w x h x d. (As the boats' cushions.) seg: the box's segments
// (fewer for small pads: tablet triangles).
export function cushion(w, h, d, r = 0.04, bulge = 0.015, pleats = 0, seg = [12, 10, 8]) {
  const g = new THREE.BoxGeometry(w, h, d, ...seg), p = g.attributes.position, hw = w / 2, hh = h / 2, hd = d / 2, q = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    q.fromBufferAttribute(p, i); c.set(THREE.MathUtils.clamp(q.x, -hw + r, hw - r), THREE.MathUtils.clamp(q.y, -hh + r, hh - r), THREE.MathUtils.clamp(q.z, -hd + r, hd - r));
    const n = q.clone().sub(c); const L = n.length() || 1; n.divideScalar(L); q.copy(c).addScaledVector(n, r);
    const ux = q.x / hw, uy = q.y / hh, uz = q.z / hd;
    q.addScaledVector(n, bulge * Math.max(0, 1 - ux * ux) * Math.max(0, 1 - uy * uy) * Math.max(0, 1 - uz * uz) * 4);
    if (pleats && n.z < -0.5) { const t = (q.y / h + 0.5) * (pleats + 1); q.z += 0.01 * Math.exp(-(((t - Math.round(t)) / 0.08) ** 2)) * (Math.round(t) > 0 && Math.round(t) <= pleats ? 1 : 0); }
    p.setXYZ(i, q.x, q.y, q.z);
  }
  g.deleteAttribute('normal'); g.deleteAttribute('uv'); const m = mergeVertices(g, 1e-4); m.computeVertexNormals(); return m;
}

// ---------- surfaces: grain, wear and occlusion from the cab's shape ----------
// Real cab surfaces are never flat colour: powder coat and moulded plastic have a fine orange-peel and a mottle,
// brushed aluminium streaks, fabric a weave, foam pores, leather a grain, floors scuffs where feet go. Each kit
// material carries its kind (userData.cabKind); cabFinish() gives every interior mesh of a cab a variant of its
// material that adds, from the object-space position (no uvs needed, nothing to load): colour and roughness noise, a
// bump from the same field, and occlusion from the cab's inner box (corners and the floor's edges darker, the way
// light dies into a recess; a surface lying on a face of the box isn't darkened by that face). Cost: a few noise
// lookups per pixel, no textures, no extra draw calls (one variant per material per cab).
export function kind(k, m) { m.userData.cabKind = k; return m; }
const NOISE = /* glsl */`
  uniform vec3 uCab0; uniform vec3 uCab1; uniform float uCabAO;
  float cH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float cN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(cH(i), cH(i + vec3(1,0,0)), f.x), mix(cH(i + vec3(0,1,0)), cH(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(cH(i + vec3(0,0,1)), cH(i + vec3(1,0,1)), f.x), mix(cH(i + vec3(0,1,1)), cH(i + vec3(1,1,1)), f.x), f.y), f.z); }
  vec3 cBump(vec3 n, vec3 vp, float h, float k) { vec3 dpx = dFdx(vp), dpy = dFdy(vp); float dhx = dFdx(h), dhy = dFdy(h);
    vec3 r1 = cross(dpy, n), r2 = cross(n, dpx); float det = dot(dpx, r1); return normalize(abs(det) * n - k * sign(det) * (dhx * r1 + dhy * r2)); }
  float cFace(float d, float r, float w) { return d < 0.012 ? 1.0 : mix(1.0 - w, 1.0, smoothstep(0.0, r, d)); }
  float cabOcc(vec3 p) { if (uCabAO <= 0.0) return 1.0; vec3 a = p - uCab0, b = uCab1 - p; if (min(min(a.x, a.y), a.z) < -0.03 || min(min(b.x, b.y), b.z) < -0.03) return 1.0; a = max(a, 0.0); b = max(b, 0.0);
    return cFace(a.y, 0.22, 0.5 * uCabAO) * cFace(b.y, 0.25, 0.3 * uCabAO) * cFace(a.x, 0.18, 0.35 * uCabAO) * cFace(b.x, 0.18, 0.35 * uCabAO) * cFace(a.z, 0.18, 0.35 * uCabAO) * cFace(b.z, 0.18, 0.35 * uCabAO); }`;
// per kind: h (bump height field), k (its strength), c (colour factor), r (roughness offset)
const KIND = {
  powder: 'float h = (cN(p * 900.0) - 0.5) * 0.25 + (cN(p * 150.0) - 0.5) * 0.2; float k = 0.00035; float c = 1.0 + (cN(p * 55.0) - 0.5) * 0.1 + (cN(p * 7.0) - 0.5) * 0.12; float r = (cN(p * 35.0) - 0.5) * 0.22;',
  brushed: 'float s = cN(p * vec3(3.0, 420.0, 420.0)); float h = (s - 0.5) * 0.3 + (cN(p * 60.0) - 0.5) * 0.1; float k = 0.00022; float c = 1.0 + (s - 0.5) * 0.16 + (cN(p * 6.0) - 0.5) * 0.12; float r = (s - 0.5) * 0.3 + (cN(p * 9.0) - 0.5) * 0.15;',
  fabric: 'float fw = clamp(length(fwidth(p)) * 900.0, 0.0, 1.0); float h = mix(sin(p.x * 2600.0 + p.z * 900.0) * sin(p.y * 2600.0 - p.z * 1700.0) * 0.25, 0.0, fw) + (cN(p * 45.0) - 0.5) * 0.5; float k = 0.0006; float c = 1.0 + (cN(p * 30.0) - 0.5) * 0.14 + (cN(p * 5.0) - 0.5) * 0.1; float r = (cN(p * 25.0) - 0.5) * 0.1;',
  foam: 'float h = (cN(p * 380.0) - 0.5) * 0.8 + (cN(p * 45.0) - 0.5) * 0.5; float k = 0.0007; float c = 1.0 + (cN(p * 22.0) - 0.5) * 0.16; float r = (cN(p * 40.0) - 0.5) * 0.08;',
  leather: 'float h = (cN(p * 650.0) - 0.5) * 0.55 + (cN(p * 110.0) - 0.5) * 0.3; float k = 0.0004; float c = 1.0 + (cN(p * 14.0) - 0.5) * 0.12 + (cN(p * 70.0) - 0.5) * 0.05; float r = (cN(p * 30.0) - 0.5) * 0.18;',
  rubber: 'float h = (cN(p * 320.0) - 0.5) * 0.7 + (cN(p * 25.0) - 0.5) * 0.4; float k = 0.0006; float c = 1.0 + (cN(p * 18.0) - 0.5) * 0.14; float r = (cN(p * 20.0) - 0.5) * 0.1;',
  gel: 'float h = (cN(p * 800.0) - 0.5) * 0.2 + (cN(p * 120.0) - 0.5) * 0.12; float k = 0.0003; float c = 1.0 + (cN(p * 50.0) - 0.5) * 0.035 + (cN(p * 5.0) - 0.5) * 0.05; float r = (cN(p * 30.0) - 0.5) * 0.12;', // gelcoat: orange peel, a faint mottle
  carbon: 'float h = (cN(p * 400.0) - 0.5) * 0.05; float k = 0.0002; float c = 1.0 + (cN(p * 9.0) - 0.5) * 0.12; float r = (cN(p * 14.0) - 0.5) * 0.12;',
  // floors: grain plus lighter scuffs where feet go (worn towards the bare material), darker grime patches
  floor: 'float h = (cN(p * 700.0) - 0.5) * 0.25; float k = 0.0003; float sc = smoothstep(0.55, 0.8, cN(p * vec3(2.2, 1.0, 3.5)) * 0.7 + cN(p * 18.0) * 0.3); float c = 1.0 + sc * 0.28 - smoothstep(0.6, 0.85, cN(p * 4.0 + 7.0)) * 0.18 + (cN(p * 60.0) - 0.5) * 0.1; float r = sc * 0.2 + (cN(p * 30.0) - 0.5) * 0.15;',
};
// Every kind's snippet goes into the one shader, picked by the uCabKind uniform (each draw takes one branch throughout):
// one program per base material set-up instead of one per kind as well (each program costs a compile at load).
const KINDS = Object.keys(KIND);
const byKind = (tail) => KINDS.map((kd, i) => `${i ? 'else ' : ''}if (uCabKind < ${i}.5) { ${KIND[kd]} ${tail} }`).join('\n');
const _noOBC = THREE.Material.prototype.onBeforeCompile, _noKey = THREE.Material.prototype.customProgramCacheKey;
export const finished = named('cab.finish', (base, kd, box, ao) => {
  const v = base.clone(), bob = base.onBeforeCompile, bkey = base.customProgramCacheKey !== _noKey ? base.customProgramCacheKey() : '';
  const uni = { uCab0: { value: new THREE.Vector3(...box[0]) }, uCab1: { value: new THREE.Vector3(...box[1]) }, uCabAO: { value: ao }, uCabKind: { value: KINDS.indexOf(kd) } };
  v.onBeforeCompile = (sh, r) => {
    if (bob && bob !== _noOBC) bob.call(base, sh, r);
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCabP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCabP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCabP; uniform float uCabKind;\n' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>\n{ vec3 p = vCabP; ${byKind('diffuseColor.rgb *= c * mix(1.0, cabOcc(p), 0.45);')} }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n{ vec3 p = vCabP; ${byKind('roughnessFactor = clamp(roughnessFactor + r, 0.04, 1.0);')} }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n{ vec3 p = vCabP; ${byKind('normal = cBump(normal, -vViewPosition, h, k);')} }`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n{ float o = cabOcc(vCabP); reflectedLight.indirectDiffuse *= o; reflectedLight.indirectSpecular *= o; }');
  };
  v.customProgramCacheKey = () => 'cab2-' + bkey; return v;
});

// ---------- screens, glass, screws, placards ----------
export const screenGlass = named('cab.screenGlass', () => new THREE.MeshPhysicalMaterial({ color: 0x0a0c0e, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.14, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.4, depthWrite: false }));
export const screwM = named('cab.screwM', () => new THREE.MeshStandardMaterial({ color: 0x9a9fa6, metalness: 1, roughness: 0.35 }));
export const seamM = named('cab.seamM', () => new THREE.MeshStandardMaterial({ color: 0x08090a, metalness: 0, roughness: 0.9 }));
