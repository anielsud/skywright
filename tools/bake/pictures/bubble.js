// Painters of the game's stored pictures (tools/bake/pictures.py): the bubble canopy's panel (src/bubbleCockpit.js has where each instrument is).
import { A, ANN, ANN_LIT, BREAKERS, CELLS, DIAL, GAUGES, GEAR, KEY, KNOBS, PH, PX0, PX1, RADIO, SCREEN, SMALL, TH, TOGGLES, TW, cellRect, dk, pS, pX, pY } from '../../../src/bubbleCockpit.js';

function panelTextures() {
  const mk = () => { const c = document.createElement('canvas'); c.width = TW; c.height = TH; return c; };
  const cv = mk(), g = cv.getContext('2d', { willReadFrequently: true }), gv = mk(), e = gv.getContext('2d'), rv = mk(), r = rv.getContext('2d', { willReadFrequently: true });
  e.fillStyle = '#000'; e.fillRect(0, 0, TW, TH);
  // satin dark grey panel paint with a faint speckle
  // three sub-panels (the six-pack's, the avionics', the engine side's), each its own shade of satin grey
  const SUB = [[PX0, -0.085, '#3d4146'], [-0.085, 0.103, '#33363a'], [0.103, PX1, '#40444a']];
  for (const [x0, x1, col] of SUB) { g.fillStyle = col; g.fillRect(pX(x0), 0, pX(x1) - pX(x0), PH); }
  r.fillStyle = 'rgb(0,150,0)'; r.fillRect(0, 0, TW, TH); // roughness (G): satin paint, glossier glass and screens below
  { const img = g.getImageData(0, 0, TW, PH), d = img.data; let s = 12345; for (let i = 0; i < d.length; i += 4) { s = (s * 1103515245 + 12345) & 0x7fffffff; const n = ((s >> 16) & 15) - 7; d[i] += n; d[i + 1] += n; d[i + 2] += n; } g.putImageData(img, 0, 0); }
  const F = (px, w = 'bold') => `${w} ${Math.round(px)}px Helvetica, Arial, sans-serif`;
  const txt = (ctx, s, x, y, px, col = '#e8e8e2', align = 'center', w = 'bold') => { ctx.fillStyle = col; ctx.font = F(px, w); ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y); };
  const screw = (x, y, r = 5) => { g.fillStyle = '#9a9ea4'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = '#3a3c40'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x - r * 0.7, y - r * 0.3); g.lineTo(x + r * 0.7, y + r * 0.3); g.stroke(); };
  const arc = (cx, cy, r, a0, a1, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(cx, cy, r, a0, a1); g.stroke(); };
  const ticks = (cx, cy, r0, r1, a0, a1, n, w, col = '#f2f2ee') => { g.strokeStyle = col; g.lineWidth = w; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * (i / n); g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.stroke(); } };
  const needle = (cx, cy, a, L, w = 4, col = '#f4f4f0') => { g.save(); g.translate(cx, cy); g.rotate(a); g.fillStyle = col; g.beginPath(); g.moveTo(-L * 0.18, -w * 0.6); g.lineTo(L, 0); g.lineTo(-L * 0.18, w * 0.6); g.closePath(); g.fill(); g.restore(); g.fillStyle = '#202124'; g.beginPath(); g.arc(cx, cy, w * 1.4, 0, 7); g.fill(); };
  // a dial: v from v0 to v1 over the sweep from a0 (radians, 0 = 3 o'clock, clockwise)
  const scale = (cx, cy, R, { v0, v1, a0, a1, major, minor, label = (v) => v, num = 0.62, bands = [], val, title, sub }) => {
    const at = (v) => a0 + (a1 - a0) * ((v - v0) / (v1 - v0));
    for (const [b0, b1, col, rr = 0.86, w = 0.09] of bands) arc(cx, cy, R * rr, at(b0), at(b1), R * w, col);
    ticks(cx, cy, R * 0.8, R * 0.95, a0, a1, Math.round((v1 - v0) / minor), R * 0.025);
    ticks(cx, cy, R * 0.72, R * 0.95, a0, a1, Math.round((v1 - v0) / major), R * 0.045);
    for (let v = v0; v <= v1 + 1e-6; v += major) { const a = at(v); txt(g, String(label(v)), cx + Math.cos(a) * R * num, cy + Math.sin(a) * R * num, R * 0.2); }
    if (title) txt(g, title, cx, cy + R * 0.28, R * 0.13); if (sub) txt(g, sub, cx, cy + R * 0.45, R * 0.1, '#c8c8c0', 'center', 'normal');
    if (val != null) needle(cx, cy, at(val), R * 0.82, R * 0.07);
  };
  const T = -Math.PI / 2;
  for (const q of GAUGES) {
    const cx = pX(q.x), cy = pY(q.y), R = q.r * pS;
    // mounting screws round the bezel, the black face and its rim
    for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2, rr = R + 0.0085 * pS; screw(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, R > 60 ? 6 : 4.5); }
    g.fillStyle = '#0d0e10'; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
    switch (q.k) {
      case 'asi': case 'vsi': case 'tach': case 'map': case 'g': scale(cx, cy, R, DIAL[q.k]); break; // (their needles are live: bubbleInterior)
      case 'ai': {
        g.save(); g.beginPath(); g.arc(cx, cy, R * 0.97, 0, 7); g.clip(); g.translate(cx, cy); g.rotate(-0.08);
        g.fillStyle = '#2f7cc8'; g.fillRect(-R, -R, 2 * R, R + R * 0.06); g.fillStyle = '#7a4f2a'; g.fillRect(-R, R * 0.06, 2 * R, R);
        g.strokeStyle = '#f4f4f0'; g.lineWidth = R * 0.04; g.beginPath(); g.moveTo(-R, R * 0.06); g.lineTo(R, R * 0.06); g.stroke();
        g.lineWidth = R * 0.025; for (const [dy, w] of [[-0.18, 0.18], [-0.36, 0.32], [0.3, 0.18], [0.48, 0.32]]) { g.beginPath(); g.moveTo(-R * w, R * (0.06 + dy)); g.lineTo(R * w, R * (0.06 + dy)); g.stroke(); }
        g.restore();
        ticks(cx, cy, R * 0.8, R * 0.97, T - Math.PI / 3, T + Math.PI / 3, 6, R * 0.035); ticks(cx, cy, R * 0.86, R * 0.97, T - Math.PI / 9, T + Math.PI / 9, 4, R * 0.025);
        g.fillStyle = '#f29a1f'; g.beginPath(); g.moveTo(cx, cy - R * 0.78); g.lineTo(cx - R * 0.07, cy - R * 0.64); g.lineTo(cx + R * 0.07, cy - R * 0.64); g.fill();
        g.strokeStyle = '#f29a1f'; g.lineWidth = R * 0.07; g.beginPath(); g.moveTo(cx - R * 0.55, cy); g.lineTo(cx - R * 0.2, cy); g.lineTo(cx - R * 0.1, cy + R * 0.1); g.moveTo(cx + R * 0.55, cy); g.lineTo(cx + R * 0.2, cy); g.lineTo(cx + R * 0.1, cy + R * 0.1); g.stroke();
        g.fillStyle = '#f29a1f'; g.beginPath(); g.arc(cx, cy, R * 0.05, 0, 7); g.fill(); break;
      }
      case 'alt': {
        scale(cx, cy, R, { v0: 0, v1: 10, a0: T, a1: T + 2 * Math.PI - 1e-3, major: 1, minor: 0.2, label: (v) => (v < 10 ? v : ''), num: 0.64, title: 'ALT', sub: '1000 FT' });
        g.fillStyle = '#1b1c1f'; g.fillRect(cx + R * 0.32, cy - R * 0.1, R * 0.42, R * 0.2); txt(g, '29.92', cx + R * 0.53, cy, R * 0.13, '#f2f2ee'); break;
      }
      case 'tc': {
        ticks(cx, cy, R * 0.76, R * 0.95, Math.PI - 0.26, Math.PI, 1, R * 0.05); ticks(cx, cy, R * 0.76, R * 0.95, 0, 0.26, 1, R * 0.05);
        txt(g, 'L', cx - R * 0.62, cy + R * 0.32, R * 0.18); txt(g, 'R', cx + R * 0.62, cy + R * 0.32, R * 0.18);
        txt(g, 'TURN COORDINATOR', cx, cy - R * 0.55, R * 0.1); txt(g, '2 MIN', cx, cy - R * 0.4, R * 0.1);
        arc(cx, cy - R * 0.2, R * 0.82, Math.PI * 0.36, Math.PI * 0.64, R * 0.13, '#b9b5a6'); // (the inclinometer's tube, its fluid pale; the little aeroplane and the black ball are live)
        g.strokeStyle = '#f4f4f0'; g.lineWidth = R * 0.02; for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(cx + sx * R * 0.09, cy + R * 0.52); g.lineTo(cx + sx * R * 0.09, cy + R * 0.72); g.stroke(); }
        break;
      }
      case 'dg': {
        g.save(); g.translate(cx, cy); // (north up: the live card turns a copy of it; the aeroplane and lubber line are live too)
        const L = ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'];
        ticks(0, 0, R * 0.84, R * 0.96, 0, 2 * Math.PI, 72, R * 0.02); ticks(0, 0, R * 0.76, R * 0.96, 0, 2 * Math.PI, 36, R * 0.03);
        for (let i = 0; i < 12; i++) { g.save(); g.rotate((i / 12) * 2 * Math.PI); txt(g, L[i], 0, -R * 0.62, R * (L[i].length > 1 ? 0.16 : 0.2)); g.restore(); }
        g.restore(); break;
      }
      case 'xpdr': {
        g.fillStyle = '#18191c'; g.beginPath(); g.arc(cx, cy, R * 0.98, 0, 7); g.fill();
        const r0 = [cx - R * 0.62, cy - R * 0.35, R * 1.24, R * 0.5]; g.fillStyle = '#16301e'; g.fillRect(...r0); e.fillStyle = '#16301e'; e.fillRect(...r0);
        for (const ctx of [g, e]) { txt(ctx, '1200', cx, cy - R * 0.1, R * 0.36, '#7cf29a'); txt(ctx, 'ALT', cx, cy + R * 0.3, R * 0.16, '#d8d8d0'); }
        for (const sx of [-1, 1]) { g.fillStyle = '#55595f'; g.beginPath(); g.arc(cx + sx * R * 0.42, cy + R * 0.62, R * 0.12, 0, 7); g.fill(); }
        break;
      }
      default: { // the small engine gauges: a 100 degree arc over the top
        const lab = { oilT: 'OIL °F', oilP: 'OIL PSI', cht: 'CHT', fuelL: 'FUEL L', fuelR: 'FUEL R', amp: 'AMPS' }[q.k];
        const a0 = SMALL.a0, a1 = SMALL.a1, at = (v) => a0 + (a1 - a0) * v;
        const bands = q.k.startsWith('fuel') ? [[0, 0.12, '#e0412b'], [0.12, 1, '#2fa84f']] : q.k === 'amp' ? [[0.3, 0.8, '#2fa84f']] : [[0, 0.15, '#f2c300'], [0.15, 0.8, '#2fa84f'], [0.8, 0.95, '#f2c300'], [0.95, 1, '#e0412b']];
        for (const [b0, b1, col] of bands) arc(cx, cy + R * 0.25, R * 0.78, at(b0), at(b1), R * 0.12, col);
        ticks(cx, cy + R * 0.25, R * 0.62, R * 0.9, a0, a1, 4, R * 0.05);
        txt(g, lab, cx, cy + R * 0.5, R * 0.24); // (needle: live)
        if (q.k.startsWith('fuel')) { txt(g, 'E', cx - R * 0.62, cy - R * 0.25, R * 0.2); txt(g, 'F', cx + R * 0.62, cy - R * 0.25, R * 0.2); }
      }
    }
  }
  // the moving map: terrain, a lake, roads, the magenta course, range ring, the aircraft, data bars (and its glow)
  { const x0 = pX(SCREEN.x0), y0 = pY(SCREEN.y1), w = pX(SCREEN.x1) - x0, h = pY(SCREEN.y0) - y0;
    g.fillStyle = '#26282c'; g.fillRect(x0 - 22, y0 - 22, w + 44, h + 70); // bezel, soft keys under it
    for (let i = 0; i < 5; i++) { g.fillStyle = '#4a4e54'; g.fillRect(x0 + 10 + i * (w - 20) / 5, y0 + h + 18, (w - 20) / 5 - 14, 22); }
    for (let i = 0; i < 4; i++) { g.fillStyle = '#4a4e54'; g.fillRect(x0 + w + 4, y0 + 16 + i * 52, 14, 36); }
    for (const ctx of [g, e]) {
      ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
      ctx.fillStyle = '#3d6b3a'; ctx.fillRect(x0, y0, w, h);
      let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 70; i++) { ctx.fillStyle = ['#4f7d43', '#6b8a4a', '#8a8a56', '#a0915e', '#5d7a45'][i % 5]; ctx.beginPath(); ctx.ellipse(x0 + rnd() * w, y0 + rnd() * h, 20 + rnd() * 60, 14 + rnd() * 40, rnd() * 3, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#2f6fb0'; ctx.beginPath(); ctx.ellipse(x0 + w * 0.26, y0 + h * 0.3, w * 0.12, h * 0.09, 0.4, 0, 7); ctx.fill();
      ctx.strokeStyle = '#d8d8d0'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x0, y0 + h * 0.75); ctx.bezierCurveTo(x0 + w * 0.3, y0 + h * 0.6, x0 + w * 0.5, y0 + h * 0.85, x0 + w, y0 + h * 0.55); ctx.stroke();
      ctx.strokeStyle = '#f0f0e8'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x0 + w / 2, y0 + h * 0.8, h * 0.45, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      ctx.strokeStyle = '#e040e0'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(x0 + w / 2, y0 + h * 0.8); ctx.lineTo(x0 + w * 0.72, y0 + h * 0.12); ctx.stroke();
      ctx.fillStyle = '#f8f8f8'; ctx.beginPath(); ctx.moveTo(x0 + w / 2, y0 + h * 0.72); ctx.lineTo(x0 + w / 2 - 14, y0 + h * 0.86); ctx.lineTo(x0 + w / 2 + 14, y0 + h * 0.86); ctx.fill();
      ctx.fillStyle = '#0a0b0c'; ctx.fillRect(x0, y0, w, 44); ctx.fillRect(x0, y0 + h - 36, w, 36);
      txt(ctx, 'GS 112KT', x0 + 12, y0 + 22, 26, '#f2f2ee', 'left'); txt(ctx, 'DTK 040°', x0 + w / 2, y0 + 22, 26, '#e040e0'); txt(ctx, 'ETE 0:14', x0 + w - 12, y0 + 22, 26, '#7cf29a', 'right');
      for (const [i, t] of ['MAP', 'WPT', 'AUX', 'NRST'].entries()) txt(ctx, t, x0 + (i + 0.5) * (w / 4), y0 + h - 18, 22, '#e8e8e2');
      ctx.restore();
    }
  }
  // the com radio (green displays glow), two knobs (geometry) at its right end
  { const x0 = pX(RADIO.x0), y0 = pY(RADIO.y1), w = pX(RADIO.x1) - x0, h = pY(RADIO.y0) - y0;
    g.fillStyle = '#161719'; g.fillRect(x0, y0, w, h); g.strokeStyle = '#55595f'; g.lineWidth = 3; g.strokeRect(x0 + 2, y0 + 2, w - 4, h - 4);
    const d = [x0 + 18, y0 + 18, w * 0.66, h - 36]; g.fillStyle = '#10261a'; g.fillRect(...d); e.fillStyle = '#10261a'; e.fillRect(...d);
    for (const ctx of [g, e]) { txt(ctx, '118.300', d[0] + d[2] * 0.27, y0 + h / 2, h * 0.36, '#7cf29a'); txt(ctx, '121.500', d[0] + d[2] * 0.75, y0 + h / 2, h * 0.3, '#5fc07a'); }
    txt(g, 'COM', x0 + w * 0.78, y0 + h * 0.22, h * 0.16, '#c8c8c0'); }
  // annunciator lights over the screen
  const dim = (c, k = 0.3) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(c.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
  ANN.forEach(([t, x, col], i) => { const cx = pX(x), cy = pY(0.128); g.fillStyle = '#1a1b1e'; g.fillRect(cx - 44, cy - 16, 88, 32); g.fillStyle = dim(col); g.fillRect(cx - 40, cy - 12, 80, 24); txt(g, t, cx, cy, 15, dim(col, 0.12));
    const [lx, ly] = ANN_LIT(i); for (const ctx of [g, e]) { ctx.fillStyle = col; ctx.fillRect(lx, ly, 80, 24); txt(ctx, t, lx + 40, ly + 12, 15, '#1a1b1e'); } }); // (lit: liveDisplays lamps over the dim ones)
  { const cx = pX(GEAR.x), cy = pY(GEAR.y), R = GEAR.r * pS; txt(g, 'GEAR', pX(GEAR.x - 0.03), cy, 14);
    for (const [dx, dy] of GEAR.at) { g.fillStyle = '#18191c'; g.beginPath(); g.arc(cx + dx * pS, cy - dy * pS, R + 4, 0, 7); g.fill(); g.fillStyle = '#16351f'; g.beginPath(); g.arc(cx + dx * pS, cy - dy * pS, R, 0, 7); g.fill(); } }
  // the toggles' and knobs' labels, the circuit breakers, the key switch's positions
  for (const s of TOGGLES) { const cx = pX(s.x), cy = pY(s.y); g.fillStyle = '#5e6268'; g.beginPath(); g.arc(cx, cy, 16, 0, 7); g.fill(); txt(g, s.t, cx, pY(s.y - 0.021), 17); txt(g, 'ON', cx, pY(s.y + 0.017), 13, '#c8c8c0', 'center', 'normal'); }
  for (const k of KNOBS) { const cx = pX(k.x), cy = pY(k.y); g.fillStyle = '#5e6268'; g.beginPath(); g.arc(cx, cy, 20, 0, 7); g.fill(); txt(g, k.t, cx, pY(k.y - 0.022), 18); }
  for (const b of BREAKERS) { const cx = pX(b.x), cy = pY(b.y); g.fillStyle = '#0d0e10'; g.beginPath(); g.arc(cx, cy, 17, 0, 7); g.fill(); g.strokeStyle = '#b8bcc2'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, 19, 0, 7); g.stroke(); txt(g, String(b.a), cx, pY(b.y - 0.019), 17); }
  txt(g, 'CIRCUIT BREAKERS', pX(0.207), pY(-0.075), 16, '#c8c8c0');
  { const cx = pX(KEY.x), cy = pY(KEY.y); g.fillStyle = '#18191c'; g.beginPath(); g.arc(cx, cy, 44, 0, 7); g.fill();
    for (const [t, a] of [['OFF', -2.3], ['R', -1.75], ['L', -1.25], ['BOTH', -0.7], ['START', -0.1]]) txt(g, t, cx + Math.cos(a) * 62, cy + Math.sin(a) * 58, 14); }
  // roughness: glass over every instrument, the screen and displays; lettering is paint
  r.fillStyle = 'rgb(0,28,0)'; for (const q of GAUGES) { r.beginPath(); r.arc(pX(q.x), pY(q.y), q.r * pS, 0, 7); r.fill(); }
  r.fillRect(pX(SCREEN.x0), pY(SCREEN.y1), pX(SCREEN.x1) - pX(SCREEN.x0), pY(SCREEN.y0) - pY(SCREEN.y1)); r.fillStyle = 'rgb(0,60,0)'; r.fillRect(pX(RADIO.x0), pY(RADIO.y1), pX(RADIO.x1) - pX(RADIO.x0), pY(RADIO.y0) - pY(RADIO.y1));
  { const img = r.getImageData(0, 0, TW, PH), d = img.data; let sd = 99; for (let i = 0; i < d.length; i += 4) { sd = (sd * 1103515245 + 12345) & 0x7fffffff; d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + (((sd >> 16) & 31) - 15))); } r.putImageData(img, 0, 0); }
  // baked occlusion: the glareshield's shadow down the top of the panel, a soft dark ring round every bezel and inside
  // every instrument's rim (the faces sit back in the panel), shadows round the screen, radio, knobs and switches
  { const zt = -0.534, kk = dk(zt), w = A * kk - 0.018, h = 0.134 * kk, topL = (x) => (h * Math.sqrt(Math.max(0, 1 - (x / w) ** 2)) - 0.009 + 0.065) / Math.cos(0.2);
    for (let px = 0; px < TW; px += 4) { const x = PX0 + (px / TW) * (PX1 - PX0), y0 = Math.max(0, pY(Math.max(0.05, topL(x)))) - 4, gr = g.createLinearGradient(0, y0, 0, y0 + 150); gr.addColorStop(0, 'rgba(0,0,0,0.62)'); gr.addColorStop(0.35, 'rgba(0,0,0,0.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(px, y0, 4, 150); } }
  const ring = (cx, cy, r0, r1, a) => { const gr = g.createRadialGradient(cx, cy, r0, cx, cy, r1); gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, r1, 0, 7); g.arc(cx, cy, r0, 0, 7, true); g.fill(); };
  for (const q of GAUGES) { const cx = pX(q.x), cy = pY(q.y), R = q.r * pS; ring(cx, cy, R + 0.004 * pS, R + 0.013 * pS, 0.5);
    const gr = g.createRadialGradient(cx, cy - R * 0.1, R * 0.7, cx, cy, R); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.75)'); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
    if (q.k !== 'dg') { g.fillStyle = 'rgba(255,255,255,0.07)'; g.beginPath(); g.ellipse(cx - R * 0.3, cy - R * 0.4, R * 0.45, R * 0.18, -0.5, 0, 7); g.fill(); } } // (a glint on the glass; not on the heading card, which turns)
  for (const R of [SCREEN, RADIO]) { const x0 = pX(R.x0) - 30, y0 = pY(R.y1) - 30, w = pX(R.x1) - pX(R.x0) + 60, hh = pY(R.y0) - pY(R.y1) + (R === SCREEN ? 110 : 60); g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 16; g.strokeRect(x0 - 4, y0 - 4, w + 8, hh + 8); }
  for (const k of [...KNOBS, ...TOGGLES.map((t) => ({ ...t, small: 1 })), { ...KEY, big: 1 }]) { const cx = pX(k.x), cy = pY(k.y), R0 = k.big ? 46 : k.small ? 16 : 22;
    ring(cx, cy + 6, R0, R0 + 26, 0.45);
    let sd = Math.round(cx * 7 + cy); for (let i = 0; i < 40; i++) { sd = (sd * 16807) % 2147483647; const a = (sd % 628) / 100, rr = R0 + 4 + ((sd >> 8) % 30); g.fillStyle = 'rgba(200,204,210,0.10)'; g.fillRect(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 3, 2); } } // (fingers have worn the paint round them)
  // the sub-panels' seams (a dark gap, a lit edge) and their screws; the bottom edge rubbed lighter by knees and hands
  for (const x of [-0.085, 0.103]) { g.fillStyle = 'rgba(0,0,0,0.75)'; g.fillRect(pX(x) - 3, 0, 5, PH); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(pX(x) + 2, 0, 2, PH); }
  for (const x of [-0.355, -0.1, -0.07, 0.088, 0.118, 0.345]) for (const y of [-0.138, 0.06]) if (!(Math.abs(x) > 0.3 && y > 0.05)) screw(pX(x), pY(y), 6);
  { const gr = g.createLinearGradient(0, PH - 40, 0, PH); gr.addColorStop(0, 'rgba(210,214,220,0)'); gr.addColorStop(1, 'rgba(210,214,220,0.16)'); g.fillStyle = gr; g.fillRect(0, PH - 40, TW, 40); }
  // the placard every amateur-built aircraft carries in the cockpit
  { const cx = pX(0.009), cy = pY(0.151); g.fillStyle = '#d9d6cc'; g.fillRect(cx - 120, cy - 15, 240, 30); txt(g, 'EXPERIMENTAL', cx, cy + 1, 22, '#16171a'); r.fillStyle = 'rgb(0,90,0)'; r.fillRect(cx - 120, cy - 15, 240, 30); }
  // atlas cells: solid colours, the compass card (the band you see through its window), the fuel selector and
  // trim placards, the throttle quadrant's plate
  const fill = (i, col, w = 1) => { const [x0, y0, x1, y1] = cellRect(i, w); g.fillStyle = col; g.fillRect(x0 - 6, y0 - 8, x1 - x0 + 12, y1 - y0 + 14); };
  { const [x0, y0, x1, y1] = cellRect(CELLS.lamp); for (const ctx of [g, e]) { ctx.fillStyle = '#ffffff'; ctx.fillRect(x0 - 6, y0 - 8, x1 - x0 + 12, y1 - y0 + 14); } }
  fill(CELLS.red, '#c41e1e'); fill(CELLS.blue, '#1f4fa8'); fill(CELLS.white, '#e8e8e4'); fill(CELLS.yellow, '#f2c300'); fill(CELLS.black, '#151618'); fill(CELLS.green, '#2e7d32'); fill(CELLS.chrome, '#c9ccd1');
  { const [x0, y0, x1, y1] = cellRect(CELLS.compass), w = x1 - x0, h = y1 - y0; g.fillStyle = '#0c0c0d'; g.fillRect(x0, y0, w, h);
    g.fillStyle = '#f2f2ee'; g.fillRect(x0 + 4, y0 + h * 0.3, w - 8, h * 0.42); for (const [t, f] of [['33', 0.15], ['N', 0.5], ['3', 0.85]]) txt(g, t, x0 + w * f, y0 + h * 0.52, 22, '#111');
    g.fillStyle = '#e0412b'; g.fillRect(x0 + w / 2 - 2, y0 + h * 0.18, 4, h * 0.64); }
  { const [x0, y0, x1, y1] = cellRect(CELLS.fuel), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, r = (x1 - x0) / 2; g.fillStyle = '#c41e1e'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); g.fillStyle = '#151618'; g.beginPath(); g.arc(cx, cy, r * 0.88, 0, 7); g.fill();
    txt(g, 'L', cx - r * 0.58, cy, 22); txt(g, 'R', cx + r * 0.58, cy, 22); txt(g, 'OFF', cx, cy + r * 0.6, 16, '#e0412b'); txt(g, 'FUEL', cx, cy - r * 0.6, 14); }
  { const [x0, y0, x1, y1] = cellRect(CELLS.trim), w = x1 - x0, h = y1 - y0; g.fillStyle = '#151618'; g.fillRect(x0, y0, w, h); txt(g, 'NOSE DN', x0 + w / 2, y0 + 12, 13); txt(g, 'UP', x0 + w / 2, y1 - 12, 13);
    ticks(x0 + w * 0.3, y0 + h / 2, 0, w * 0.35, -0.0001, 0, 0, 1); g.fillStyle = '#e8e8e4'; for (let i = 0; i < 7; i++) g.fillRect(x0 + w * 0.3, y0 + 24 + i * (h - 48) / 6, w * 0.4, 2); g.fillStyle = '#f2c300'; g.fillRect(x0 + w * 0.22, y0 + h * 0.55, w * 0.56, 6); }
  { const [x0, y0, x1, y1] = cellRect(CELLS.quad, 3), w = x1 - x0, h = y1 - y0; g.fillStyle = '#2b2d31'; g.fillRect(x0, y0, w, h); g.fillStyle = '#060607'; g.fillRect(x0 + w * 0.08, y0 + h * 0.42, w * 0.84, h * 0.16);
    txt(g, 'THROTTLE', x0 + w * 0.42, y0 + h * 0.2, 18); txt(g, 'OPEN ►', x0 + w * 0.84, y0 + h * 0.2, 18); txt(g, '◄ IDLE', x0 + w * 0.16, y0 + h * 0.8, 15, '#c8c8c0'); txt(g, 'FRICTION', x0 + w * 0.7, y0 + h * 0.8, 13, '#c8c8c0', 'center', 'normal'); }
  return { 'bubble-colour': cv, 'bubble-glow': gv, 'bubble-rough': rv };
}
export const from = { A, ANN, ANN_LIT, BREAKERS, CELLS, DIAL, GAUGES, GEAR, KEY, KNOBS, PH, PX0, PX1, RADIO, SCREEN, SMALL, TH, TOGGLES, TW };
export const paint = panelTextures;
