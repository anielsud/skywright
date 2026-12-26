// Painters of the game's stored pictures (tools/bake/pictures.py): the hangar's signs, posters and boards (makeAtlas().R: where each is, for tools/models/hangar.mjs), and the hills outside; and the wind tunnel's sign.
import { rng } from '../../../src/hangarEnv.js';

// ---------- the sign / poster atlas (one canvas, one texture) ----------
export function makeAtlas() {
  const S = 2048, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.fillStyle = '#777'; g.fillRect(0, 0, S, S);
  const R = {}; let x = 0, y = 0, rowH = 0;
  const region = (name, w, h, draw) => {
    if (x + w > S) { x = 0; y += rowH + 4; rowH = 0; }
    g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); draw(g, w, h); g.restore();
    R[name] = [x / S, 1 - (y + h) / S, w / S, h / S]; x += w + 4; rowH = Math.max(rowH, h);
  };
  const text = (t, px, cx, cy, color, font = 'bold', align = 'center') => { g.fillStyle = color; g.font = `${font} ${px}px system-ui, -apple-system, Segoe UI, Arial, sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(t, cx, cy); };
  region('logo', 1536, 256, (g, w, h) => {
    g.fillStyle = '#e9edf1'; g.fillRect(0, 0, w, h); g.fillStyle = '#16324f'; g.fillRect(0, 0, w, 26); g.fillRect(0, h - 26, w, 26);
    g.save(); g.translate(150, h / 2); g.scale(2.6, 2.6); g.fillStyle = '#f6a400';
    g.beginPath(); g.moveTo(0, -26); g.lineTo(5, -4); g.lineTo(28, 4); g.lineTo(28, 9); g.lineTo(5, 5); g.lineTo(3, 20); g.lineTo(11, 25); g.lineTo(11, 28); g.lineTo(0, 25); g.lineTo(-11, 28); g.lineTo(-11, 25); g.lineTo(-3, 20); g.lineTo(-5, 5); g.lineTo(-28, 9); g.lineTo(-28, 4); g.lineTo(-5, -4); g.closePath(); g.fill(); g.restore();
    text('SKYWRIGHT', 120, 860, h / 2 - 18, '#16324f', '900'); text('AIRCRAFT WORKS  ·  HANGAR 1', 44, 860, h / 2 + 62, '#3c5a78', '700');
  });
  const blueprint = (seed) => (g, w, h) => {
    const r = rng(seed); g.fillStyle = '#1d4f8f'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.13)'; g.lineWidth = 1; for (let i = 0; i < w; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); } for (let i = 0; i < h; i += 16) { g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
    g.strokeStyle = 'rgba(235,245,255,0.9)'; g.lineWidth = 2.5; g.strokeRect(8, 8, w - 16, h - 16);
    const cx = w * 0.42, cy = h * 0.48, L = w * 0.62, span = w * (0.55 + r() * 0.2);
    g.beginPath(); g.ellipse(cx, cy, L / 2, h * 0.045, 0, 0, Math.PI * 2); g.stroke(); // fuselage, top view
    g.beginPath(); g.moveTo(cx - L * 0.06, cy - span / 2 * 0.0); g.lineTo(cx - L * 0.02, cy - span / 2); g.lineTo(cx + L * 0.1, cy - span / 2); g.lineTo(cx + L * 0.12, cy); g.lineTo(cx + L * 0.1, cy + span / 2); g.lineTo(cx - L * 0.02, cy + span / 2); g.closePath(); g.stroke();
    g.beginPath(); g.moveTo(cx + L * 0.38, cy); g.lineTo(cx + L * 0.4, cy - h * 0.16); g.lineTo(cx + L * 0.47, cy - h * 0.16); g.lineTo(cx + L * 0.5, cy); g.lineTo(cx + L * 0.47, cy + h * 0.16); g.lineTo(cx + L * 0.4, cy + h * 0.16); g.closePath(); g.stroke();
    g.lineWidth = 1.2; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(cx - L * 0.55, cy); g.lineTo(cx + L * 0.55, cy); g.stroke(); g.setLineDash([]);
    for (let i = 0; i < 6; i++) { const yy = cy - span / 2 + (i + 0.5) * span / 6; g.beginPath(); g.moveTo(cx - L * 0.03, yy); g.lineTo(cx + L * 0.11, yy); g.stroke(); }
    g.fillStyle = 'rgba(235,245,255,0.9)'; g.fillRect(w - 150, h - 64, 136, 50); g.fillStyle = '#1d4f8f'; g.font = 'bold 14px monospace'; g.textAlign = 'left'; g.fillText('SW-' + (100 + seed), w - 142, h - 46); g.fillText('SCALE 1:20', w - 142, h - 26);
    g.fillStyle = 'rgba(235,245,255,0.85)'; g.font = '13px monospace'; g.fillText(`SPAN ${(8 + r() * 10).toFixed(1)} m`, 22, h - 26);
  };
  region('bp1', 512, 352, blueprint(1)); region('bp2', 512, 352, blueprint(7)); region('bp3', 512, 352, blueprint(4));
  const poster = (bg, fg, title, sub, icon) => (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.fillRect(0, 0, w, 70); text(title, 34, w / 2, 36, bg, '900');
    g.save(); g.translate(w / 2, h * 0.5); icon(g); g.restore(); text(sub, 22, w / 2, h - 40, fg, '700');
  };
  region('p_safety', 256, 352, poster('#fff6d6', '#1c7a32', 'SAFETY FIRST', 'WEAR YOUR GOGGLES', (g) => { g.fillStyle = '#1c7a32'; g.beginPath(); g.arc(0, 0, 70, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff6d6'; g.fillRect(-14, -48, 28, 96); g.fillRect(-48, -14, 96, 28); }));
  region('p_fod', 256, 352, poster('#ffffff', '#c62828', 'F.O.D.', 'PICK IT UP!', (g) => { g.strokeStyle = '#c62828'; g.lineWidth = 14; g.beginPath(); g.arc(0, 0, 66, 0, Math.PI * 2); g.stroke(); g.fillStyle = '#333'; for (let i = 0; i < 5; i++) { g.save(); g.rotate(i * 1.3); g.fillRect(-6 + i * 4, -20 + i * 6, 34, 10); g.restore(); } g.beginPath(); g.moveTo(-47, 47); g.lineTo(47, -47); g.stroke(); }));
  region('p_props', 256, 352, poster('#ffe9a8', '#16324f', 'STAND CLEAR', 'OF PROPELLERS', (g) => { g.fillStyle = '#16324f'; for (let i = 0; i < 3; i++) { g.save(); g.rotate(i * 2.094); g.beginPath(); g.ellipse(0, -42, 14, 44, 0, 0, Math.PI * 2); g.fill(); g.restore(); } g.beginPath(); g.arc(0, 0, 16, 0, Math.PI * 2); g.fillStyle = '#f6a400'; g.fill(); }));
  region('fire', 160, 160, (g, w, h) => { g.fillStyle = '#c8102e'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(80, 22); g.bezierCurveTo(120, 60, 120, 110, 80, 132); g.bezierCurveTo(40, 110, 38, 70, 64, 52); g.bezierCurveTo(66, 74, 76, 80, 80, 22); g.fill(); text('FIRE', 26, 80, 146, '#fff', '900'); });
  region('nosmoke', 160, 160, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#333'; g.fillRect(38, 74, 84, 14); g.strokeStyle = '#c8102e'; g.lineWidth = 14; g.beginPath(); g.arc(80, 80, 60, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.moveTo(38, 38); g.lineTo(122, 122); g.stroke(); });
  region('exit', 256, 96, (g, w, h) => { g.fillStyle = '#0a8a3a'; g.fillRect(0, 0, w, h); text('EXIT', 56, 150, 50, '#fff', '900'); g.fillStyle = '#fff'; g.fillRect(24, 22, 40, 54); g.fillStyle = '#0a8a3a'; g.fillRect(32, 30, 24, 46); });
  region('pegboard', 768, 320, (g, w, h) => {
    const r = rng(11); g.fillStyle = '#c9a57a'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(60,40,20,0.55)';
    for (let yy = 10; yy < h; yy += 20) for (let xx = 10; xx < w; xx += 20) { g.beginPath(); g.arc(xx, yy, 2.4, 0, Math.PI * 2); g.fill(); }
    const tool = (tx, ty, kind, s) => {
      g.save(); g.translate(tx, ty); g.fillStyle = 'rgba(30,30,30,0.35)'; g.fillRect(-3, -s * 0.55, 6, 6); // hook
      const metal = ['#9aa3ab', '#b9c0c6', '#7d868e'][Math.floor(r() * 3)], grip = ['#d1342f', '#1f5fbf', '#f2b01e', '#222'][Math.floor(r() * 4)];
      if (kind === 0) { g.fillStyle = metal; g.fillRect(-4, -s * 0.5, 8, s); g.fillRect(-12, -s * 0.5, 24, 12); } // wrench
      else if (kind === 1) { g.fillStyle = grip; g.fillRect(-7, -s * 0.5, 14, s * 0.45); g.fillStyle = metal; g.fillRect(-2, -s * 0.05, 4, s * 0.55); } // screwdriver
      else if (kind === 2) { g.fillStyle = '#6b4a2b'; g.fillRect(-4, -s * 0.2, 8, s * 0.7); g.fillStyle = '#555'; g.fillRect(-16, -s * 0.5, 32, 14); } // hammer
      else { g.fillStyle = grip; g.save(); g.rotate(0.15); g.fillRect(-9, -s * 0.05, 7, s * 0.55); g.restore(); g.save(); g.rotate(-0.15); g.fillRect(2, -s * 0.05, 7, s * 0.55); g.restore(); g.fillStyle = metal; g.fillRect(-6, -s * 0.5, 12, s * 0.45); } // pliers
      g.restore();
    };
    for (let i = 0; i < 26; i++) tool(30 + (i % 13) * 56 + r() * 8, 90 + Math.floor(i / 13) * 150 + r() * 10, Math.floor(r() * 4), 80 + r() * 50);
  });
  region('office', 512, 192, (g, w, h) => { // a lit office seen through the glass: blinds, a desk lamp glow, a plant
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#fff3d8'); gr.addColorStop(1, '#c9b38f'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(90,80,60,0.35)'; g.fillRect(0, h * 0.62, w, h * 0.38);
    g.fillStyle = '#6d5a43'; g.fillRect(40, h * 0.6, 180, 14); g.fillStyle = '#2c3e50'; g.fillRect(90, h * 0.38, 70, 46);
    g.fillStyle = '#3a7d3a'; g.beginPath(); g.arc(400, h * 0.5, 30, 0, Math.PI * 2); g.fill(); g.fillStyle = '#8a5a3a'; g.fillRect(388, h * 0.58, 24, 30);
    g.fillStyle = 'rgba(240,235,225,0.8)'; for (let yy = 0; yy < h * 0.32; yy += 9) g.fillRect(0, yy, w, 5);
    g.strokeStyle = '#3d4a55'; g.lineWidth = 8; g.strokeRect(0, 0, w, h); g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
  });
  region('hangar1', 512, 512, (g, w, h) => { g.fillStyle = '#9aaab8'; g.fillRect(0, 0, w, h); g.fillStyle = '#f2f4f6'; g.beginPath(); g.arc(w / 2, h / 2, 230, 0, Math.PI * 2); g.fill(); text('1', 380, w / 2, h / 2 + 20, '#16324f', '900'); });
  region('crane', 512, 96, (g, w, h) => { g.fillStyle = '#f2b01e'; g.fillRect(0, 0, w, h); text('SWL 5 t', 64, w / 2, h / 2 + 2, '#111', '900'); });
  region('jeta1', 512, 128, (g, w, h) => { g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, w, h); g.fillStyle = '#c8102e'; g.fillRect(0, h - 28, w, 28); text('JET A-1', 76, w / 2, h / 2 - 12, '#111', '900'); });
  region('bins', 256, 64, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.font = 'bold 30px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('AN960-10', w / 2, h / 2); });
  region('clock_panel', 128, 128, (g, w, h) => { g.fillStyle = '#2b3a48'; g.fillRect(0, 0, w, h); });
  region('chart', 512, 352, (g, w, h) => { // a progress board for the build in the background
    g.fillStyle = '#f7f7f2'; g.fillRect(0, 0, w, h); g.fillStyle = '#16324f'; g.fillRect(0, 0, w, 56); text('BUILD PROGRESS', 30, w / 2, 29, '#fff', '900');
    const items = ['Fuselage frames', 'Stringers', 'Wing ribs', 'Engine', 'Paint']; items.forEach((s, i) => { text(s, 22, 26, 90 + i * 52, '#222', '600', 'left'); g.fillStyle = '#ddd'; g.fillRect(240, 76 + i * 52, 240, 26); g.fillStyle = ['#2e7d32', '#2e7d32', '#f6a400', '#f6a400', '#c62828'][i]; g.fillRect(240, 76 + i * 52, 240 * [1, 0.9, 0.6, 0.35, 0.05][i], 26); });
  });
  return { canvas: c, R };
}
// distant hills: a painted band all around
function hills() {
  const W = 2048, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const ridge = (base, amp, f, color, seed) => { const rr = rng(seed); const ph = [rr() * 6, rr() * 6, rr() * 6]; g.fillStyle = color; g.beginPath(); g.moveTo(0, H); for (let i = 0; i <= W; i += 4) { const t = (i / W) * Math.PI * 2; const y = base - amp * (0.55 * Math.sin(t * f + ph[0]) + 0.3 * Math.sin(t * f * 2.7 + ph[1]) + 0.15 * Math.sin(t * f * 6.1 + ph[2])); g.lineTo(i, y); } g.lineTo(W, H); g.fill(); };
  ridge(150, 70, 3, '#9fb3c4', 1); ridge(185, 45, 5, '#7f9a84', 2);
  const rr = rng(9); g.fillStyle = '#4e6b45'; for (let i = 0; i < 900; i++) { const xx = rr() * W, yy = 200 + rr() * 30, s = 3 + rr() * 6; g.beginPath(); g.arc(xx, yy, s, 0, Math.PI * 2); g.fill(); }
  g.fillRect(0, 222, W, H);
  return c;
}
// the sign over the wind tunnel's hall
function tunnelSign(w = 1024, h = 256, bg = '#11161d', fg = '#ffcf4a') {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = fg; g.lineWidth = 10; g.strokeRect(14, 14, w - 28, h - 28); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [t, size, y] of [['WIND TUNNEL', 120, 105], ['TEST SECTION 1  ·  AIR FLOWS THIS WAY  →', 44, 195]]) { g.font = `800 ${size}px system-ui, sans-serif`; g.fillText(t, w / 2, y); } return c;
}
export const from = {};
export const paint = { 'hangar-signs': () => makeAtlas().canvas, 'hangar-hills': hills, 'tunnel-sign': () => tunnelSign() };
