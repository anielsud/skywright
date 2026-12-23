// Jet cockpit furniture: the fighter canopy's cockpit (partDetail.cockpitBuild 'ck_fighter', after the F-16 / Hawk /
// L-39) and the tandem canopy's two stations (supersonicParts.tandemCanopy, after the SR-71's pilot and RSO cockpits).
// Assembled from what the real ones have (museum photos on Wikimedia Commons):
//   - an ejection seat: padded back and pan, the head box (parachute) on top with its headrest pad, side plates, the
//     catapult rails behind, the survival-kit pan under the cushion (a fighter's), the yellow/black firing handles (a
//     face-curtain loop on the head box, the seat-pan handle between the knees);
//   - side consoles shaped to the tub, their tops covered in switch panels (knobs, toggles, legends, Dzus fasteners);
//     the side-stick on its raised mount and the forearm's armrest (fighter); the throttle quadrant is crew.js's;
//   - the instrument panel: MFDs in their bezels, the up-front control panel (keypad), standby gauges, caution lights,
//     side wings angled to the pilot with the landing-gear handle, the glare shield with its padded lip, the HUD's body
//     and combiner (fighter); the SR-71's black panel dense with round gauges, the triple display, its periscope; the
//     RSO's own panel with the big round viewsight;
//   - the mirrors on the canopy bow, a bulkhead and avionics deck behind the seat (fighter).
// The pictures (panels, screens, dials, legends) are one canvas atlas on one material, so all of it costs one draw call;
// the knobs and toggles that stand off them are small kit-material pieces in the near bag (hidden beyond a few dozen
// metres, and not built at all for traffic). Every seat, control and obstacle is declared for crew.js.
import { grainK } from './pixelK.js';
import * as THREE from 'three';
import { FOG } from './shaders.js';
import { named } from './named.js';

// cockpit paint (matt, a little sheen)
// Cockpit paint (consoles, panel bodies, seat frames, cushions) is a solid swatch of the atlas: the furniture shares the
// panels' material, one draw call. jetPaint(c) names a swatch; a bag wrapped by paintBag puts geometry added with it on
// the atlas at that swatch.
// Each swatch has a surface (cls): 0 painted metal / plastic (powder-coat grain), 0.5 the anti-glare coaming (a coarse
// matt texture), 1 fabric (cushions, webbing: a weave, quilting seams and stitching). The atlas material's shader
// (panelMat) draws the grain, roughness and bump from the part-space position, so nothing needs UVs.
// (0x5f6367: the F-16's tub, consoles and panel, FS 36231 dark gull grey, checked against museum photos; 0x55585c the
// same in the sidewall linings; 0x85898e it worn bright)
export const SWATCHES = [0x2c3035, 0x222428, 0x3a3e44, 0x596067, 0x141518, 0x2a2c30, 0x55594c, 0x24262a, 0x4f5440, 0x16171a, 0x5d6168, 0x2f6b34, 0xd8b21c, 0x5f6367, 0x55585c, 0x85898e];

// ---------- the atlas ----------
export const S = 1024, SH = 1152; // (wide x tall: the bottom 128 rows hold the F-16 panel's grey side wings)
export const CELLS = {
  mfdA: [0, 0, 256, 256], mfdB: [256, 0, 256, 256], ufc: [768, 0, 256, 160], warn: [768, 160, 256, 80], // (swatches in 768..1024 x 240..256)
  sr71: [0, 256, 512, 448], rso: [512, 256, 512, 384], gauges: [512, 640, 256, 192], wingL: [768, 640, 256, 192],
  ped: [512, 0, 96, 256], pedT: [512, 0, 96, 158], aux: [608, 0, 160, 112], aux2: [608, 112, 160, 112], aoa: [608, 224, 64, 32], nws: [672, 224, 64, 32], // (the F-16's centre pedestal, its knee panels, the glare shield's indexers)
  sw0: [0, 704, 256, 160], sw1: [256, 704, 256, 160], sw2: [0, 864, 256, 160], sw3: [256, 864, 256, 160], sw4: [512, 832, 256, 192], sw5: [768, 832, 256, 192],
  wingFL: [0, 1024, 171, 128], wingFR: [171, 1024, 171, 128], // (the F-16 panel's side wings: grey faces, the threat scope; the engine gauges)
};
// The F-16's instrument panel faces are painted dark gull grey (FS 36231) with white lettering, as its consoles and tub
// are; the switch panels on the consoles and sidewalls are black lighting plates. GREY: the cells painted grey.
const GF = '#5f6367', GREY = new Set(['gauges', 'ped', 'aux', 'aux2', 'wingFL', 'wingFR']);
// round instruments on the big panels, cell-normalised (u, v; r a fraction of the cell's width): drawn into the atlas,
// and their bezels built where they are
export const DIALS = {
  sr71: [{ u: 0.5, v: 0.3, r: 0.1, k: 'adi' }, { u: 0.5, v: 0.66, r: 0.095, k: 'hsi', live: 1 }, { u: 0.21, v: 0.38, r: 0.075, live: 1 }, { u: 0.21, v: 0.62, r: 0.075, live: 1 }, { u: 0.21, v: 0.85, r: 0.058 },
    { u: 0.07, v: 0.3, r: 0.045 }, { u: 0.07, v: 0.5, r: 0.045 }, { u: 0.07, v: 0.7, r: 0.045 }, { u: 0.07, v: 0.88, r: 0.04 }, { u: 0.34, v: 0.86, r: 0.045 },
    { u: 0.79, v: 0.2, r: 0.06 }, { u: 0.79, v: 0.42, r: 0.06 }, { u: 0.79, v: 0.64, r: 0.06 }, { u: 0.79, v: 0.86, r: 0.055 }, { u: 0.66, v: 0.86, r: 0.045 },
    { u: 0.93, v: 0.2, r: 0.045 }, { u: 0.93, v: 0.38, r: 0.045 }, { u: 0.93, v: 0.56, r: 0.045 }, { u: 0.93, v: 0.74, r: 0.045 }, { u: 0.66, v: 0.36, r: 0.042 }],
  rso: [{ u: 0.5, v: 0.56, r: 0.15, k: 'scope' }, { u: 0.12, v: 0.32, r: 0.055 }, { u: 0.12, v: 0.56, r: 0.055 }, { u: 0.12, v: 0.8, r: 0.055 }, { u: 0.26, v: 0.38, r: 0.05 },
    { u: 0.26, v: 0.66, r: 0.05 }, { u: 0.88, v: 0.32, r: 0.055 }, { u: 0.88, v: 0.56, r: 0.055 }, { u: 0.88, v: 0.8, r: 0.055 }, { u: 0.74, v: 0.38, r: 0.05 }, { u: 0.74, v: 0.66, r: 0.05 }],
  gauges: [{ u: 0.5, v: 0.42, r: 0.17, k: 'adi' }, { u: 0.16, v: 0.32, r: 0.12, live: 1 }, { u: 0.84, v: 0.32, r: 0.12, live: 1 }, { u: 0.16, v: 0.78, r: 0.09 }, { u: 0.84, v: 0.78, r: 0.09 }, { u: 0.5, v: 0.86, r: 0.08, k: 'hsi', live: 1 }],
  wingFL: [{ u: 0.3, v: 0.36, r: 0.19, k: 'scope' }], // (the threat warning's azimuth scope)
  wingFR: [{ u: 0.19, v: 0.3, r: 0.135 }, { u: 0.5, v: 0.3, r: 0.135 }, { u: 0.81, v: 0.3, r: 0.135 }, { u: 0.19, v: 0.73, r: 0.135 }, { u: 0.5, v: 0.73, r: 0.135 }, { u: 0.81, v: 0.73, r: 0.135 }], // (fuel flow, oil, nozzle, rpm, FTIT, hydraulics)
};
const rnd = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const LEGENDS = ['NAV', 'TACAN', 'ILS', 'FUEL', 'ECM', 'IFF', 'UHF', 'VHF', 'OXY', 'ANTI ICE', 'PROBE', 'LIGHTS', 'MASTER', 'ARM', 'SAFE', 'GEN', 'BATT', 'INS', 'RADAR', 'HOOK', 'AUX', 'TRIM', 'PITOT', 'EPU', 'ENG', 'FLCS', 'AIR', 'TEMP', 'VOL', 'MODE', 'CHAFF', 'FLARE'];
// A switch panel's items (cell-normalised: u across, v down): two or three sub-panels, each a row of knobs, toggles and
// buttons with their legends. The same layout draws the picture and places the knobs and toggles on it.
function layout(name) {
  const [, , w, h] = CELLS[name], r = rnd(name.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 99991 + 1), items = [], subs = [];
  const n = h / w > 0.7 ? 3 : 2; let v0 = 0;
  for (let i = 0; i < n; i++) {
    const v1 = i === n - 1 ? 1 : v0 + (0.8 + r() * 0.4) / n, k = 2 + Math.floor(r() * 3); subs.push([v0, v1]);
    for (let j = 0; j < k; j++) {
      const t = r(), kind = t < 0.42 ? 'knob' : t < 0.8 ? 'tog' : 'btn';
      items.push({ kind, u: (j + 0.5) / k + (r() - 0.5) * 0.06, v: v0 + (v1 - v0) * 0.6, r: kind === 'knob' ? 0.045 + r() * 0.03 : 0.03, label: LEGENDS[Math.floor(r() * LEGENDS.length)], guard: kind === 'tog' && r() < 0.18 });
    }
    v0 = v1;
  }
  return { items, subs };
}
const LAYOUTS = new Map(); export const layoutOf = (name) => { if (!LAYOUTS.has(name)) LAYOUTS.set(name, layout(name)); return LAYOUTS.get(name); };

function drawAtlas() {
  const mk = () => { const c = document.createElement('canvas'); c.width = S; c.height = SH; return c; };
  const cA = mk(), cE = mk(), cR = mk(), g = cA.getContext('2d', { willReadFrequently: true }), e = cE.getContext('2d'), ro = cR.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#1a1c1f'; g.fillRect(0, 0, S, SH); e.fillStyle = '#000'; e.fillRect(0, 0, S, SH);
  ro.fillStyle = 'rgb(0,175,0)'; ro.fillRect(0, 0, S, SH); // (roughness in G: 0.69 painted panels; glass and screens glossy)
  const gloss = (x, y, w, h, v, round = false) => { ro.fillStyle = `rgb(0,${Math.round(v * 255)},0)`; if (round) { ro.beginPath(); ro.arc(x, y, w, 0, Math.PI * 2); ro.fill(); } else ro.fillRect(x, y, w, h); };
  const lit = (s, x, y, px, col = '#e4e6df') => { txt(g, s, x, y, px, col); txt(e, s, x, y, px, 'rgba(255,232,196,0.42)'); }; // backlit white lettering
  // a screen sunk in its bezel: shadowed inner edges (on the glow too), a lit lip round it
  const inset = (x, y, w, h) => { for (const [c, a] of [[g, 0.55], [e, 0.9]]) { c.strokeStyle = `rgba(0,0,0,${a})`; c.lineWidth = 7; c.strokeRect(x + 2, y + 2, w - 4, h - 4); c.lineWidth = 3; c.strokeStyle = `rgba(0,0,0,${a * 0.6})`; c.strokeRect(x + 6, y + 6, w - 12, h - 12); } g.strokeStyle = 'rgba(160,165,172,0.35)'; g.lineWidth = 1; g.strokeRect(x - 1.5, y - 1.5, w + 3, h + 3); };
  const halo = (x, y, r) => { const gr = g.createRadialGradient(x + 1.5, y + 2.5, r * 0.6, x + 1.5, y + 2.5, r * 1.9); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x + 1.5, y + 2.5, r * 1.9, 0, Math.PI * 2); g.fill(); }; // (occlusion round a knob)
  let plates = 0;
  const both = (f) => { f(g); f(e); };
  const circ = (c, x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); };
  const rr = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
  const txt = (c, s, x, y, px, col = '#d9dcd6', al = 'center') => { c.font = `bold ${px}px Helvetica, Arial, sans-serif`; c.textAlign = al; c.textBaseline = 'middle'; c.fillStyle = col; c.fillText(s, x, y); };
  const dzus = (x, y) => { circ(g, x, y, 2.6); g.fillStyle = '#7d8187'; g.fill(); g.strokeStyle = '#2a2c2f'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 2, y); g.lineTo(x + 2, y); g.stroke(); };
  // a console module: its own shade (they vary panel to panel), a black seam round it, shadowed inner edges, the edge
  // nearest the pilot's hands worn lighter with a few scuffs, Dzus fasteners at the corners, a semi-gloss finish
  const plate = (x, y, w, h, col) => {
    const R2 = rnd(++plates * 131 + 7), k = col ? 0 : Math.round((R2() - 0.5) * 16), base = col === GF ? `rgb(${95 + k},${99 + k},${103 + k})` : col || `rgb(${42 + k},${45 + k},${50 + k})`;
    g.fillStyle = '#08090a'; g.fillRect(x, y, w, h); g.fillStyle = base; g.fillRect(x + 1.5, y + 1.5, w - 3, h - 3);
    for (let i = 0; i < 4; i++) { g.strokeStyle = `rgba(0,0,0,${0.32 - i * 0.07})`; g.lineWidth = 1; g.strokeRect(x + 2 + i, y + 2 + i, w - 4 - 2 * i, h - 4 - 2 * i); }
    g.fillStyle = 'rgba(190,196,204,0.22)'; g.fillRect(x + 2, y + h - 4, w - 4, 1.5); g.fillStyle = 'rgba(190,196,204,0.12)'; g.fillRect(x + 2, y + 2, 1.2, h - 4);
    for (let i = 0; i < 14; i++) { const sx = x + 4 + R2() * (w - 8), sy = y + h - 4 - R2() * R2() * h * 0.4; g.fillStyle = `rgba(200,205,210,${0.06 + R2() * 0.12})`; g.fillRect(sx, sy, 1 + R2() * 5, 0.8); }
    gloss(x + 1.5, y + 1.5, w - 3, h - 3, 0.58 + R2() * 0.12);
    for (const [a, b] of [[x + 6, y + 6], [x + w - 6, y + 6], [x + 6, y + h - 6], [x + w - 6, y + h - 6]]) dzus(a, b);
  };
  // a round instrument: a black face, white ticks and numbers, a needle (or an attitude ball, a compass card, a scope)
  const dial = (x, y, r, k = 'gauge', seed = 1, live = 0) => { dialFace(x, y, r, k, seed, live); gloss(x, y, r, 0, 0.1, true);
    g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = Math.max(1, r * 0.08); g.beginPath(); g.arc(x, y, r * 0.8, Math.PI * 1.1, Math.PI * 1.45); g.stroke(); }; // (the glass over it catches the light)
  const dialFace = (x, y, r, k, seed, live) => { // (live: its needle, or the heading card's lubber line, is geometry: liveDials)
    const R = rnd(seed * 97 + 13); halo(x, y, r + 2);
    circ(g, x, y, r + 2); g.fillStyle = '#3a3d41'; g.fill();
    if (k === 'adi') {
      g.save(); circ(g, x, y, r); g.clip(); const roll = (R() - 0.5) * 0.3; g.translate(x, y); g.rotate(roll);
      g.fillStyle = '#3d7fc4'; g.fillRect(-r, -r, 2 * r, r + r * 0.08); g.fillStyle = '#6b4a2b'; g.fillRect(-r, r * 0.08, 2 * r, r);
      g.strokeStyle = '#f2f2f2'; g.lineWidth = Math.max(1, r * 0.04); g.beginPath(); g.moveTo(-r, r * 0.08); g.lineTo(r, r * 0.08); g.stroke();
      for (let i = -3; i <= 3; i++) if (i) { const yy = r * 0.08 - i * r * 0.2, L = r * (i % 2 ? 0.18 : 0.32); g.beginPath(); g.moveTo(-L, yy); g.lineTo(L, yy); g.stroke(); }
      g.restore();
      g.strokeStyle = '#f6a01a'; g.lineWidth = Math.max(2, r * 0.07); g.beginPath(); g.moveTo(x - r * 0.55, y); g.lineTo(x - r * 0.18, y); g.lineTo(x - r * 0.1, y + r * 0.1); g.moveTo(x + r * 0.55, y); g.lineTo(x + r * 0.18, y); g.lineTo(x + r * 0.1, y + r * 0.1); g.stroke();
      return;
    }
    if (k === 'scope') {
      circ(g, x, y, r + r * 0.12); g.fillStyle = '#26282b'; g.fill();
      both((c) => { c.save(); circ(c, x, y, r); c.clip(); c.fillStyle = '#0c2a1a'; c.fillRect(x - r, y - r, 2 * r, 2 * r);
        const Q = rnd(5); for (let i = 0; i < 70; i++) { const a = Q() * 6.28, d = Q() * r, s = 3 + Q() * r * 0.25; c.fillStyle = `rgba(${60 + Q() * 40 | 0},${120 + Q() * 70 | 0},${70 + Q() * 30 | 0},0.35)`; circ(c, x + Math.cos(a) * d, y + Math.sin(a) * d, s); c.fill(); }
        c.strokeStyle = '#7dffa6'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x - r, y); c.lineTo(x + r, y); c.moveTo(x, y - r); c.lineTo(x, y + r); c.stroke();
        for (const k2 of [0.33, 0.66]) { circ(c, x, y, r * k2); c.stroke(); } c.restore(); });
      return;
    }
    circ(g, x, y, r); g.fillStyle = '#0b0c0d'; g.fill();
    g.strokeStyle = '#e8e8e0'; g.lineWidth = Math.max(1, r * 0.035);
    const a0 = k === 'hsi' ? 0 : -Math.PI * 1.25, a1 = k === 'hsi' ? Math.PI * 2 : Math.PI * 0.25, N = k === 'hsi' ? 36 : 10 + Math.floor(R() * 8);
    for (let i = 0; i <= N; i++) { const a = a0 + (a1 - a0) * (i / N), L = i % (k === 'hsi' ? 3 : 2) ? 0.12 : 0.22; g.beginPath(); g.moveTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92); g.lineTo(x + Math.cos(a) * r * (0.92 - L), y + Math.sin(a) * r * (0.92 - L)); g.stroke(); }
    if (r > 14) for (let i = 0; i <= (k === 'hsi' ? 11 : 5); i++) { const a = k === 'hsi' ? (i / 12) * Math.PI * 2 - Math.PI / 2 : a0 + (a1 - a0) * (i / 5); txt(g, k === 'hsi' ? ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'][i] : String(i * 2), x + Math.cos(a) * r * 0.58, y + Math.sin(a) * r * 0.58, Math.max(6, r * 0.2)); }
    if (k === 'hsi' && live) return;
    if (k === 'hsi') { g.strokeStyle = '#f2c300'; g.lineWidth = Math.max(2, r * 0.06); g.beginPath(); g.moveTo(x, y - r * 0.7); g.lineTo(x, y + r * 0.7); g.stroke(); g.fillStyle = '#f2f2f2'; g.fillRect(x - r * 0.25, y - 1, r * 0.5, 3); return; }
    if (live) return;
    const a = a0 + (a1 - a0) * (0.2 + R() * 0.6); g.strokeStyle = '#f4f4f0'; g.lineWidth = Math.max(1.5, r * 0.07); g.beginPath(); g.moveTo(x - Math.cos(a) * r * 0.15, y - Math.sin(a) * r * 0.15); g.lineTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8); g.stroke();
    circ(g, x, y, Math.max(1.5, r * 0.08)); g.fillStyle = '#555'; g.fill();
  };
  const at = (name, f) => { const [x, y, w, h] = CELLS[name]; for (const c of [g, e, ro]) { c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); } f(w, h); for (const c of [g, e, ro]) c.restore(); };
  const green = '#5dff7a';
  // MFDs: a bezel with five buttons a side, a radar page and a horizontal situation page
  for (const [name, page] of [['mfdA', 0], ['mfdB', 1]]) at(name, (w, h) => {
    rr(g, 2, 2, w - 4, h - 4, 14); g.fillStyle = '#25272a'; g.fill(); g.strokeStyle = '#0d0e0f'; g.lineWidth = 3; g.stroke();
    for (let i = 0; i < 5; i++) { const t = 58 + i * 35; for (const [bx, by] of [[t - 9, 8], [t - 9, h - 26], [8, t - 9], [w - 26, t - 9]]) { halo(bx + 9, by + 9, 9); rr(g, bx, by, 18, 18, 3); g.fillStyle = '#4a4d52'; g.fill(); g.fillStyle = '#e6e6e0'; g.fillRect(bx + 6, by + 8, 6, 2); } }
    both((c) => { c.fillStyle = '#020604'; c.fillRect(36, 36, w - 72, h - 72); }); gloss(36, 36, w - 72, h - 72, 0.08);
    both((c) => { c.save(); c.beginPath(); c.rect(36, 36, w - 72, h - 72); c.clip(); c.strokeStyle = green; c.fillStyle = green; c.lineWidth = 1.6;
      const cx = w / 2, cy = h - 50;
      if (page === 0) { for (const k of [0.25, 0.5, 0.75, 1]) { c.beginPath(); c.arc(cx, cy, 140 * k, -Math.PI * 0.8, -Math.PI * 0.2); c.stroke(); } for (const a of [-0.8, -0.65, -0.5, -0.35, -0.2]) { c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a * Math.PI) * 140, cy + Math.sin(a * Math.PI) * 140); c.stroke(); } for (const [x, y] of [[100, 92], [150, 120], [128, 76]]) c.fillRect(x, y, 7, 5); }
      else { const cy2 = h / 2 + 10; c.beginPath(); c.arc(cx, cy2, 62, 0, 7); c.stroke(); for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2, L = i % 3 ? 5 : 10; c.beginPath(); c.moveTo(cx + Math.cos(a) * 62, cy2 + Math.sin(a) * 62); c.lineTo(cx + Math.cos(a) * (62 - L), cy2 + Math.sin(a) * (62 - L)); c.stroke(); } c.beginPath(); c.moveTo(cx, cy2 - 12); c.lineTo(cx, cy2 + 12); c.moveTo(cx - 10, cy2 - 2); c.lineTo(cx + 10, cy2 - 2); c.stroke(); c.beginPath(); c.moveTo(cx, cy2); c.lineTo(cx + 40, cy2 - 46); c.stroke(); }
      const labs = page ? ['HSD', 'SMS', 'DCLT', 'FCR', 'SWAP'] : ['CRM', 'RWS', 'NORM', 'OVRD', 'CNTL']; labs.forEach((s, i) => { txt(c, s, 58 + i * 35, 46, 9, green); txt(c, ['DTE', 'TEST', 'FLIR', 'TFR', 'WPN'][i], 58 + i * 35, h - 46, 9, green); });
      c.restore(); }); inset(36, 36, w - 72, h - 72);
  });
  // up-front controls: the data entry display over a keypad
  at('ufc', (w, h) => { g.fillStyle = '#2c2f33'; g.fillRect(0, 0, w, h); both((c) => { c.fillStyle = '#071008'; c.fillRect(56, 8, 144, 40); }); gloss(56, 8, 144, 40, 0.08);
    both((c) => { ['UHF  242.00  STPT  8', '  VHF  10  *  15:42:07', ' M1 3  C   MAN  T 75X'].forEach((s, i) => { c.font = 'bold 10px monospace'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = '#9dff6e'; c.fillText(s, 60, 16 + i * 12); }); }); inset(56, 8, 144, 40);
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'RCL', '0', 'ENTR'];
    keys.forEach((k, i) => { const x = 66 + (i % 3) * 42, y = 58 + Math.floor(i / 3) * 25; halo(x + 18, y + 11, 13); rr(g, x, y, 36, 21, 4); g.fillStyle = '#4b4f55'; g.fill(); lit(k, x + 18, y + 11, k.length > 1 ? 8 : 12); });
    for (const x of [10, w - 46]) for (let i = 0; i < 4; i++) { rr(g, x, 58 + i * 25, 36, 21, 4); g.fillStyle = '#3d4045'; g.fill(); lit(['COM1', 'COM2', 'IFF', 'LIST', 'A-A', 'A-G', 'NAV', 'MRK'][i + (x > 50 ? 4 : 0)], x + 18, 69 + i * 25, 8); } });
  // caution lights: a grid of legends, two lit amber and one green
  at('warn', (w, h) => { g.fillStyle = '#202225'; g.fillRect(0, 0, w, h); const lit = { 4: '#ffb020', 9: '#ffb020', 14: '#41ff5a' };
    for (let i = 0; i < 18; i++) { const x = 8 + (i % 6) * 41, y = 6 + Math.floor(i / 6) * 24; g.fillStyle = '#3a2a12'; g.fillRect(x, y, 36, 20); const L = LEGENDS[(i * 7) % LEGENDS.length]; txt(g, L, x + 18, y + 10, 8, '#8a7550');
      gloss(x, y, 36, 20, 0.12); if (lit[i]) { e.shadowColor = lit[i]; e.shadowBlur = 8; both((c) => { c.fillStyle = lit[i]; c.fillRect(x, y, 36, 20); }); e.shadowBlur = 0; both((c) => txt(c, L, x + 18, y + 10, 8, '#1a1200')); } } });
  SWATCHES.forEach((c, i) => { g.fillStyle = '#' + c.toString(16).padStart(6, '0'); g.fillRect(768 + 16 * i, 240, 16, 16); gloss(768 + 16 * i, 240, 16, 16, [0.62, 0.66, 0.55, 0.6, 0.62, 0.6, 0.95, 0.85, 0.95, 0.97, 0.5, 0.45, 0.4, 0.6, 0.64, 0.48][i]); });
  g.fillStyle = '#ffffff'; g.fillRect(736, 224, 32, 32); // (white: what liveDials' needles and symbols are tinted from)
  // the F-16's standby instruments between the MFDs
  at('gauges', (w, h) => { plate(0, 0, w, h, GF); DIALS.gauges.forEach((d, i) => dial(d.u * w, d.v * h, d.r * w, d.k, i + 3, d.live)); });
  // the F-16's centre pedestal under the standby instruments: fuel quantity and flow over a caution block, the
  // oxygen and cabin-pressure gauges, a row of push buttons at the bottom
  at('ped', (w, h) => { plate(0, 0, w, 104, GF); dial(w * 0.5, 36, 27, 'gauge', 61); both((c) => { c.fillStyle = '#05070a'; c.fillRect(18, 74, w - 36, 16); }); inset(18, 74, w - 36, 16);
    both((c) => { c.font = 'bold 11px monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#ffd36a'; c.fillText('3200', w / 2, 82); }); lit('FUEL QTY', w / 2, 96, 8);
    plate(0, 104, w, 54, GF); const on = { 1: '#ffb020', 6: '#41ff5a' };
    for (let i = 0; i < 8; i++) { const x = 8 + (i % 2) * 42, y = 112 + Math.floor(i / 2) * 11; g.fillStyle = '#3a2a12'; g.fillRect(x, y, 38, 9); const L = LEGENDS[(i * 5 + 3) % LEGENDS.length]; txt(g, L, x + 19, y + 4.5, 6, '#8a7550'); gloss(x, y, 38, 9, 0.12);
      if (on[i]) { e.shadowColor = on[i]; e.shadowBlur = 6; both((c) => { c.fillStyle = on[i]; c.fillRect(x, y, 38, 9); }); e.shadowBlur = 0; both((c) => txt(c, L, x + 19, y + 4.5, 6, '#1a1200')); } }
    plate(0, 158, w, 98, GF); dial(w * 0.28, 188, 18, 'gauge', 62); dial(w * 0.72, 188, 18, 'gauge', 63); lit('OXY', w * 0.28, 214, 8); lit('CABIN', w * 0.72, 214, 8);
    for (let i = 0; i < 3; i++) { const x = 10 + i * 27, y = 226; halo(x + 11, y + 9, 10); rr(g, x, y, 22, 17, 3); g.fillStyle = '#3d4045'; g.fill(); lit(['FCR', 'RALT', 'ECM'][i], x + 11, y + 8.5, 7); } });
  // the glare shield's indexers: angle of attack (a green chevron, an amber doughnut, a red chevron; the doughnut lit)
  // and the air-refuelling / nose-wheel-steering lights (RDY, AR/NWS, DISC; the middle one lit)
  at('aoa', (w, h) => { g.fillStyle = '#101113'; g.fillRect(0, 0, w, h); const cx = [12, 32, 52];
    g.lineWidth = 3; g.strokeStyle = '#1f3a22'; g.beginPath(); g.moveTo(5, 10); g.lineTo(12, 20); g.lineTo(19, 10); g.stroke(); g.strokeStyle = '#3a1a16'; g.beginPath(); g.moveTo(45, 22); g.lineTo(52, 12); g.lineTo(59, 22); g.stroke();
    both((c) => { c.lineWidth = 3.5; c.strokeStyle = '#ffb020'; circ(c, cx[1], 16, 7); c.stroke(); }); gloss(0, 0, w, h, 0.1); });
  at('nws', (w, h) => { g.fillStyle = '#101113'; g.fillRect(0, 0, w, h);
    ['RDY', 'NWS', 'DISC'].forEach((L, i) => { const x = 3 + i * 20.5; g.fillStyle = '#1c2216'; g.fillRect(x, 8, 18, 16); txt(g, L, x + 9, 16, 6, '#5d6a4a'); if (i === 1) { e.shadowColor = '#41ff5a'; e.shadowBlur = 6; both((c) => { c.fillStyle = '#41ff5a'; c.fillRect(x, 8, 18, 16); }); e.shadowBlur = 0; both((c) => txt(c, L, x + 9, 16, 6, '#062a0c')); } }); gloss(0, 0, w, h, 0.1); });
  // the SR-71 pilot's panel: black, dense with round gauges; the triple display (speed, Mach, altitude) top left
  at('sr71', (w, h) => { g.fillStyle = '#111214'; g.fillRect(0, 0, w, h); for (let i = 1; i < 4; i++) { g.fillStyle = '#060607'; g.fillRect((w * i) / 4 + (i === 2 ? 0 : 0), 0, 2, h); }
    for (const [x, y] of [[8, 8], [w - 8, 8], [8, h - 8], [w - 8, h - 8], [w / 2, 8], [w / 2, h - 8]]) dzus(x, y);
    DIALS.sr71.forEach((d, i) => dial(d.u * w, d.v * h, d.r * w, d.k, i + 11, d.live));
    g.fillStyle = '#222428'; g.fillRect(w * 0.08, h * 0.06, w * 0.28, h * 0.13); both((c) => { ['KEAS 310', 'MACH 3.17', 'ALT 78500'].forEach((s, i) => { c.fillStyle = '#05070a'; c.fillRect(w * 0.1, h * 0.07 + i * 18, w * 0.24, 15); c.font = 'bold 12px monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#ffd36a'; c.fillText(s, w * 0.22, h * 0.07 + i * 18 + 8); }); }); gloss(w * 0.1, h * 0.07, w * 0.24, 52, 0.1); inset(w * 0.08, h * 0.06, w * 0.28, h * 0.13);
    for (let i = 0; i < 6; i++) { const x = w * 0.37 + i * 26, y = h * 0.06; g.fillStyle = '#2a1d0c'; g.fillRect(x, y, 22, 14); if (i === 2) both((c) => { c.fillStyle = '#ffb020'; c.fillRect(x, y, 22, 14); }); }
    for (let i = 0; i < 9; i++) lit(['FUEL', 'OIL', 'HYD A', 'HYD B', 'INLET', 'EGT', 'RPM', 'NOZ', 'CIT'][i], w * (0.6 + (i % 3) * 0.1), h * (0.96 - Math.floor(i / 3) * 0.02 - 0.02), 8); });
  // the RSO's panel: the viewsight's big round scope in the middle, the navigation display over it, gauges either side
  at('rso', (w, h) => { g.fillStyle = '#121315'; g.fillRect(0, 0, w, h); for (const [x, y] of [[8, 8], [w - 8, 8], [8, h - 8], [w - 8, h - 8]]) dzus(x, y);
    DIALS.rso.forEach((d, i) => dial(d.u * w, d.v * h, d.r * w, d.k, i + 41));
    g.fillStyle = '#2a2d31'; g.fillRect(w * 0.33, h * 0.04, w * 0.34, h * 0.2); both((c) => { c.fillStyle = '#041007'; c.fillRect(w * 0.35, h * 0.06, w * 0.3, h * 0.16); ['ANS  STAR TRK  3', 'LAT N 34 12.4', 'LON W118 06.9', 'DEST 07  ETA 12'].forEach((s, i) => { c.font = 'bold 10px monospace'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = '#7dff8a'; c.fillText(s, w * 0.37, h * 0.085 + i * 13); }); }); gloss(w * 0.35, h * 0.06, w * 0.3, h * 0.16, 0.08); inset(w * 0.35, h * 0.06, w * 0.3, h * 0.16);
    for (let i = 0; i < 10; i++) { const x = w * 0.18 + i * 34, y = h * 0.92; halo(x + 13, y + 7, 12); g.fillStyle = '#3c3f44'; g.fillRect(x, y, 26, 14); lit(['CAM', 'SLR', 'TEOC', 'ELINT', 'DEF', 'REC', 'ON', 'OFF', 'TEST', 'IFF'][i], x + 13, y + 7, 7); } });
  // switch panels (consoles and the panel's side wings) from their layouts
  for (const name of ['sw0', 'sw1', 'sw2', 'sw3', 'sw4', 'sw5', 'wingL', 'aux', 'aux2']) at(name, (w, h) => {
    const L = layoutOf(name);
    for (const [v0, v1] of L.subs) plate(0, v0 * h, w, (v1 - v0) * h, GREY.has(name) ? GF : undefined);
    for (const it of L.items) {
      const x = it.u * w, y = it.v * h, r = it.r * w;
      lit(it.label, x, y - r - 9, 9);
      halo(x, y, it.kind === 'knob' ? r : r * 0.8);
      if (it.kind === 'knob') { for (let i = 0; i <= 6; i++) { const a = -Math.PI * 1.2 + (i / 6) * Math.PI * 1.4; g.strokeStyle = '#d9dcd6'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x + Math.cos(a) * r * 1.25, y + Math.sin(a) * r * 1.25); g.lineTo(x + Math.cos(a) * r * 1.5, y + Math.sin(a) * r * 1.5); g.stroke(); } circ(g, x, y, r); g.fillStyle = '#0c0c0d'; g.fill(); }
      else if (it.kind === 'tog') { if (it.guard) { g.fillStyle = '#b4161b'; g.fillRect(x - r * 1.4, y - r * 1.8, r * 2.8, r * 3.6); } circ(g, x, y, r * 0.7); g.fillStyle = '#9a9ea4'; g.fill(); lit('ON', x + r * 2.1, y - r * 0.9, 7); lit('OFF', x + r * 2.3, y + r * 0.9, 7); }
      else { rr(g, x - r * 1.6, y - r * 1.1, r * 3.2, r * 2.2, 2); g.fillStyle = '#3f4247'; g.fill(); e.shadowColor = it.u > 0.5 ? '#3cff64' : '#ffb020'; e.shadowBlur = 6; both((c) => { c.fillStyle = it.u > 0.5 ? '#3cff64' : '#ffb020'; c.fillRect(x - r * 1.2, y - r * 0.3, r * 2.4, r * 0.6); }); e.shadowBlur = 0; gloss(x - r * 1.6, y - r * 1.1, r * 3.2, r * 2.2, 0.15); }
    }
  });
  // the F-16 panel's side wings (grey, after the F-16A's in the NMUSAF): the left one the threat warning's azimuth scope
  // over its prime buttons, a column of buttons and the arm switches; the right one six engine and fuel gauges
  at('wingFL', (w, h) => { plate(0, 0, w, h, GF); DIALS.wingFL.forEach((d, i) => dial(d.u * w, d.v * h, d.r * w, d.k, i + 71)); lit('THREAT WARNING', w * 0.3, h * 0.72, 7);
    for (let i = 0; i < 4; i++) { const x = w * 0.62, y = 10 + i * 17; halo(x + 9, y + 6, 8); rr(g, x, y, 18, 12, 2); g.fillStyle = '#3d4045'; g.fill(); lit(['HAND', 'LNCH', 'MODE', 'SYS'][i], x + 9, y + 6, 6); }
    lit('GEAR', w * 0.83, h * 0.12, 7); for (const [i, s] of ['MASTER ARM', 'LASER ARM'].entries()) { const x = w * (0.2 + i * 0.45), y = h * 0.88; lit(s, x + 18, y - 6, 7); circ(g, x, y + 3, 3.5); g.fillStyle = '#9a9ea4'; g.fill(); } });
  at('wingFR', (w, h) => { plate(0, 0, w, h, GF); DIALS.wingFR.forEach((d, i) => { dial(d.u * w, d.v * h, d.r * w, 'gauge', i + 81); lit(['FUEL FLOW', 'OIL', 'NOZ POS', 'RPM', 'FTIT', 'HYD'][i], d.u * w, d.v * h + d.r * w + 8, 6); }); });
  // a fine plastic / powder-coat grain over all of it (colour and roughness)
  { const id = g.getImageData(0, 0, S, SH), ir = ro.getImageData(0, 0, S, SH);
    grainK(id.data, ir.data, 77, 9, 14);
    g.putImageData(id, 0, 0); ro.putImageData(ir, 0, 0); }
  const tex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  return { map: tex(cA), emissiveMap: tex(cE), roughnessMap: tex(cR, false) };
}
// The surface shader: the atlas picture times a grain from the part-space position (colour and roughness), the baked
// occlusion (uv1.x: darker diffuse and reflections), and a bump: fine grain on paint, a weave with quilting seams and
// stitches on fabric (uv1.y = 1), a coarse matt texture on the coaming (0.5); faded out where it would alias.
const SURF = /* glsl */`
  varying vec3 vJP; varying vec2 vJA;
  float jH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float jN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(jH(i), jH(i + vec3(1,0,0)), f.x), mix(jH(i + vec3(0,1,0)), jH(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(jH(i + vec3(0,0,1)), jH(i + vec3(1,0,1)), f.x), mix(jH(i + vec3(0,1,1)), jH(i + vec3(1,1,1)), f.x), f.y), f.z); }
  vec3 jBump(vec3 n, vec3 vp, float h, float k) { vec3 dpx = dFdx(vp), dpy = dFdy(vp); float dhx = dFdx(h), dhy = dFdy(h);
    vec3 r1 = cross(dpy, n), r2 = cross(n, dpx); float det = dot(dpx, r1); return normalize(abs(det) * n - k * sign(det) * (dhx * r1 + dhy * r2)); }`;
export const panelMat = named('jet.panelMat', () => {
  const t = drawAtlas(), m = new THREE.MeshStandardMaterial({ map: t.map, emissiveMap: t.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 1, roughnessMap: t.roughnessMap, metalness: 0.1 });
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, FOG); // (the shared height fog's uniforms, shaders.js: without them a material is drawn unhazed)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vJP; varying vec2 vJA;\n#ifndef USE_UV1\nattribute vec2 uv1;\n#endif')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvJP = position; vJA = uv1;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + SURF)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float jFab = step(0.75, vJA.y), jCoam = step(0.25, vJA.y) * (1.0 - jFab), jG = jN(vJP * 260.0), jF = jN(vJP * 1500.0);
        float jFw = clamp(length(fwidth(vJP)) * 500.0, 0.0, 1.0);
        float jSeam = abs(fract(vJP.y / 0.065) - 0.5) * 0.065;
        diffuseColor.rgb *= (0.92 + 0.12 * jG + 0.06 * (jF - 0.5) * (1.0 - jFw)) * (1.0 - min(vJA.x, 0.9) * 0.62) * (1.0 - jFab * 0.3 * smoothstep(0.004, 0.0, jSeam));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (jG - 0.5) * 0.14 + (jF - 0.5) * 0.08, 0.04, 1.0);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 q = vJP * 1100.0; float h = (jF - 0.5) * 0.35 * roughnessFactor;
          h += jFab * (sin(q.x + q.z) * sin(q.y) * 0.45 - smoothstep(0.005, 0.0, jSeam) * 2.0 + step(0.5, fract((vJP.x + vJP.z) * 140.0)) * smoothstep(0.009, 0.006, jSeam) * smoothstep(0.004, 0.006, jSeam) * 0.8);
          h += jCoam * (jN(vJP * 700.0) - 0.5) * 1.4;
          normal = jBump(normal, -vViewPosition, h * (1.0 - jFw), 0.0005); }`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= 1.0 - min(vJA.x, 0.9) * 0.5; reflectedLight.indirectSpecular *= 1.0 - min(vJA.x, 0.9) * 0.6;');
  };
  m.customProgramCacheKey = () => 'jetSurf1';
  return m;
});
// (the HUD's symbology: liveHud.js)

// the combiner: clear glass plates with the faintest green-gold cast (as the F-16's: you see the symbology, hardly the glass)
export const combinerMat = named('jet.combinerMat', () => new THREE.MeshBasicMaterial({ color: 0x3a4422, transparent: true, opacity: 0.06, depthWrite: false, side: THREE.DoubleSide, fog: false })); // (barely there: the faintest green-gold dimming, as a real combiner's coating; a lit glass material mirrored the bright sky over the whole plate, and a light tint lifted a dark sea behind it)

// ---------- small geometry ----------

// ---------- live instruments (liveDisplays.js) ----------

// ---------- the ejection seat ----------

// ---------- the fighter's cockpit ----------

// ---------- the SR-71's two stations ----------
