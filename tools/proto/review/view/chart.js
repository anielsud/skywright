// Profile chart for the selected road: what the scan measured, the DEM, decks over it, the solved line, pins (draggable),
// grade and clearance warnings. Hand-drawn canvas (same style as stages/view/chart.js).
import { niceTicks } from '/stages/view/util.js';

const MUT = '#7c848e', GRID = 'rgba(255,255,255,0.06)', AXIS = 'rgba(255,255,255,0.2)';
export const COL = { other: '#e0a3ff', rule: '#7fc79b', game: '#7ee07e', dem: '#8a8f96', ground: '#c9a46a', deck: '#4fc3e8', meas: '#e8edf2', solved: '#f08a3c', pin: '#ffd23f', warn: '#ff5d5d', cross: '#b58cf0', unit: 'rgba(240,138,60,0.09)', defer: '#9aa4b0' };

// scan deck surfaces over the road (solve_unit.cover_layers): the top one, and the lower one only if it is a separate deck
export function coverLayers(ln, k, h) { const t = ln.deck_top[k], l = ln.deck_low[k], o = []; if (t != null && t - h >= 2) o.push(t); if (l != null && l - h >= 2 && (t == null || t - l > 3)) o.push(l); return o; }

export class Chart {
  constructor(canvas, cb) {
    this.c = canvas; this.cb = cb; this.L = null; this.drag = null; this.hover = null; this.addMode = false; this.relMode = false; this.rsel = null;
    canvas.addEventListener('pointerdown', e => this._down(e)); canvas.addEventListener('pointermove', e => this._move(e));
    canvas.addEventListener('pointerup', e => this._up(e)); canvas.addEventListener('pointerleave', () => { if (!this.drag) { this.hover = null; this.draw(); this.cb.onHover?.(null); } });
    new ResizeObserver(() => this.draw()).observe(canvas.parentElement);
  }
  // d: {line, final, role, runs (this line's), pins [{key, s, h, label}], cross [{s, h, gap, name, warn}], limits, selPin}
  set(d) { this.L = d; this._range(); this.draw(); }
  update(d) { Object.assign(this.L, d); this.draw(); }
  clear() { this.L = null; this.draw(); }
  _range() {
    const { line: ln, runs } = this.L; const S = ln.s;
    let a = S[0], b = S[S.length - 1];
    if (runs.length) { a = Math.max(a, Math.min(...runs.map(r => r.s0)) - 70); b = Math.min(b, Math.max(...runs.map(r => r.s1)) + 70); }
    this.sa = a; this.sb = Math.max(b, a + 10);
  }
  _yr() {
    const { line: ln, final } = this.L, vals = [];
    for (let k = 0; k < ln.n; k++) {
      if (ln.s[k] < this.sa || ln.s[k] > this.sb) continue;
      for (const v of [ln.h[k], ln.dem[k], final[k], ln.g[k], ln.game?.[k], ln.dropped?.[k]]) if (v != null) vals.push(v);
      for (const v of [ln.deck_top[k], ln.deck_low[k]]) if (v != null) vals.push(v);
    }
    for (const p of this.L.pins) vals.push(p.h); for (const c of this.L.cross) vals.push(c.h);
    let lo = Math.min(...vals), hi = Math.max(...vals); if (!isFinite(lo)) { lo = 0; hi = 10; }
    const pad = Math.max(1, (hi - lo) * 0.08); return [lo - pad, hi + pad];
  }
  _geom() { const w = this.c.clientWidth, h = this.c.clientHeight; return { ml: 50, mr: 12, mt: 10, mb: 24, w, h }; }
  X(s) { const G = this.G; return G.ml + (s - this.sa) / (this.sb - this.sa) * (G.w - G.ml - G.mr); }
  Y(v) { const G = this.G; return G.h - G.mb - (v - this.lo) / (this.hi - this.lo) * (G.h - G.mt - G.mb); }
  invS(x) { const G = this.G; return this.sa + (x - G.ml) / (G.w - G.ml - G.mr) * (this.sb - this.sa); }
  invY(y) { const G = this.G; return this.lo + (G.h - G.mb - y) / (G.h - G.mt - G.mb) * (this.hi - this.lo); }
  draw() {
    const c = this.c, dpr = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    if (!this.L) { g.fillStyle = MUT; g.font = '13px system-ui'; g.textAlign = 'center'; g.fillText('Select a road (click it in the 3D view) to see its height profile.', w / 2, h / 2); return; }
    this.G = this._geom(); const G = this.G; if (!this.drag) [this.lo, this.hi] = this._yr();
    const { line: ln, final, role, runs, pins, cross, limits } = this.L, S = ln.s, X = s => this.X(s), Y = v => this.Y(v);
    const yb = G.h - G.mb;
    // axes
    g.font = '11px system-ui'; g.fillStyle = MUT; g.textAlign = 'right'; g.textBaseline = 'middle';
    for (const t of niceTicks(this.lo, this.hi, Math.max(2, Math.floor((yb - G.mt) / 32))).ticks) { const y = Y(t); g.strokeStyle = GRID; g.beginPath(); g.moveTo(G.ml, y); g.lineTo(w - G.mr, y); g.stroke(); g.fillText(t.toFixed(0), G.ml - 6, y); }
    g.textAlign = 'center'; g.textBaseline = 'top';
    for (const t of niceTicks(0, this.sb - this.sa, Math.max(3, Math.floor((w - G.ml) / 90))).ticks) { const x = X(this.sa + t); g.strokeStyle = GRID; g.beginPath(); g.moveTo(x, G.mt); g.lineTo(x, yb); g.stroke(); g.fillText(t + ' m', x, yb + 6); }
    g.save(); g.translate(12, (G.mt + yb) / 2); g.rotate(-Math.PI / 2); g.textBaseline = 'middle'; g.fillText('height (m)', 0, 0); g.restore();
    g.save(); g.beginPath(); g.rect(G.ml, G.mt - 2, w - G.ml - G.mr, yb - G.mt + 4); g.clip();
    // the unit's runs (unresolved stretches)
    for (const r of runs) { g.fillStyle = r.deferred ? 'rgba(154,164,176,0.12)' : COL.unit; g.fillRect(X(r.s0), G.mt, X(r.s1) - X(r.s0), yb - G.mt); }
    // the wrong-reading stretch being set (release), or the range being dragged
    const re = this.rsel ? [Math.min(...this.rsel), Math.max(...this.rsel)] : this.L.relEdit;
    if (re) { g.fillStyle = 'rgba(255,120,120,0.16)'; g.fillRect(X(re[0]) - 3, G.mt, X(re[1]) - X(re[0]) + 6, yb - G.mt); g.strokeStyle = 'rgba(255,120,120,0.8)'; g.lineWidth = 1; g.strokeRect(X(re[0]) - 3, G.mt, X(re[1]) - X(re[0]) + 6, yb - G.mt); }
    const path = (vals, keep = () => true) => { g.beginPath(); let pen = false; for (let k = 0; k < ln.n; k++) { const v = vals[k]; if (v == null || !keep(k)) { pen = false; continue; } pen ? g.lineTo(X(S[k]), Y(v)) : g.moveTo(X(S[k]), Y(v)); pen = true; } g.stroke(); };
    // DEM, and today's game road (origin/main) as a thin green reference
    g.strokeStyle = COL.dem; g.lineWidth = 1; g.setLineDash([4, 3]); path(ln.dem); g.setLineDash([]);
    if (ln.game) { g.strokeStyle = COL.game; g.lineWidth = 1; g.globalAlpha = 0.85; path(ln.game); g.globalAlpha = 1; }
    // decks over it (scan deck layers more than 2 m above the road)
    g.fillStyle = COL.deck;
    for (let k = 0; k < ln.n; k++) { const f = final[k] ?? ln.h[k] ?? ln.dem[k]; for (const v of [ln.deck_top[k], ln.deck_low[k]]) if (v != null && f != null && v - f >= 2) g.fillStyle = v === ln.deck_top[k] ? COL.deck : 'rgba(79,195,232,0.45)', g.fillRect(X(S[k]) - 3, Y(v) - 1.5, 6, 3); }
    // readings a rule upstream dropped as what is over the road (units.py over bits 1, 8, 16-256): struck through at the dropped height
    for (let k = 0; k < ln.n; k++) {
      const v = ln.dropped?.[k]; if (v == null) continue; const x = X(S[k]), y = Y(v);
      g.strokeStyle = 'rgba(255,170,120,0.9)'; g.lineWidth = 1.2; g.setLineDash([2, 2]); g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.stroke(); g.setLineDash([]);
      g.beginPath(); g.moveTo(x - 5, y + 5); g.lineTo(x + 5, y - 5); g.stroke();
    }
    // scan ground and measured road heights
    for (let k = 0; k < ln.n; k++) {
      if (ln.g[k] != null && ln.verdict[k] !== 1) { g.fillStyle = COL.ground; g.fillRect(X(S[k]) - 1.5, Y(ln.g[k]) - 1.5, 3, 3); }
      if (ln.h[k] != null && (ln.verdict[k] === 1 || ln.verdict[k] === 2)) {
        const x = X(S[k]), y = Y(ln.h[k]);
        if ((ln.over?.[k] && !this.L.useOver) || this.L.rel?.[k]) {   // a reading of what is over the road (units.py flag) or one the owner released: struck through, not used
          g.strokeStyle = 'rgba(255,120,120,0.9)'; g.lineWidth = 1.2; g.beginPath(); g.arc(x, y, 3, 0, 7); g.stroke(); g.beginPath(); g.moveTo(x - 5, y + 5); g.lineTo(x + 5, y - 5); g.stroke();
        } else { g.fillStyle = ln.verdict[k] === 2 ? COL.deck : COL.meas; g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); }
      }
    }
    // final line: measured part thin, solved part thick orange, steep segments red
    g.lineWidth = 1.2; g.strokeStyle = 'rgba(232,237,242,0.55)'; path(final, k => !role || !role[k] || role[k] === 'meas');
    const gm = (limits?.grade_max_pct ?? 8) / 100;
    for (let k = 1; k < ln.n; k++) {
      const a = final[k - 1], b = final[k]; if (a == null || b == null) continue;
      const free = role && (ln.unit[k] || ln.unit[k - 1]) && role[k] !== 'deferred'; if (!free) continue;
      const steep = Math.abs((b - a) / Math.max(0.5, S[k] - S[k - 1])) > gm;
      g.strokeStyle = steep ? COL.warn : (role[k] === 'rule' || role[k - 1] === 'rule') ? COL.rule : COL.solved; g.lineWidth = steep ? 3.5 : 2.6; g.beginPath(); g.moveTo(X(S[k - 1]), Y(a)); g.lineTo(X(S[k]), Y(b)); g.stroke();
    }
    // other roads' heights along this one (a match: the road it is matched with; while picking one, the road under the pointer)
    for (const o of this.L.others || []) {
      g.strokeStyle = COL.other; g.fillStyle = COL.other; g.lineWidth = 1.6; g.setLineDash([6, 3]); g.beginPath(); let pen = false, ps = null;
      for (const [s, v] of o.pts) { if (ps != null && s - ps > 12) pen = false; pen ? g.lineTo(X(s), Y(v)) : g.moveTo(X(s), Y(v)); pen = true; ps = s; }
      g.stroke(); g.setLineDash([]); for (const [s, v] of o.pts) { g.beginPath(); g.arc(X(s), Y(v), 1.8, 0, 7); g.fill(); }
    }
    // the ends of the orange stretches: handles to drag along the road (outward takes the road over up to there)
    if (!this.addMode && !this.relMode) for (const r of runs) for (const sE of [r.s0, r.s1]) { const x = X(sE); g.fillStyle = 'rgba(240,138,60,0.9)'; g.fillRect(x - 2, G.mt, 4, 14); g.fillRect(x - 2, yb - 14, 4, 14); }
    if (this.edge) { const a = Math.min(this.edge.s, this.edge.s1), b = Math.max(this.edge.s, this.edge.s1); g.fillStyle = 'rgba(240,138,60,0.22)'; g.fillRect(X(a), G.mt, X(b) - X(a), yb - G.mt); }
    // clearance ties to the deck over it, red when short
    const gmin = limits?.gap_min_m ?? 4.3;
    for (let k = 0; k < ln.n; k++) {
      if (!ln.unit[k] || final[k] == null) continue; const lay = coverLayers(ln, k, final[k]);
      if (!lay.length) continue; const d = Math.min(...lay), gap = d - final[k];
      if (gap < gmin) { g.strokeStyle = COL.warn; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(S[k]), Y(final[k])); g.lineTo(X(S[k]), Y(d)); g.stroke(); }
    }
    // crossings: the other road's height there, with the gap
    g.font = '11px system-ui'; g.textAlign = 'left'; g.textBaseline = 'middle';
    for (const cr of cross) {
      if (cr.s < this.sa || cr.s > this.sb) continue; const x = X(cr.s);
      g.strokeStyle = cr.warn ? COL.warn : COL.cross; g.lineWidth = 1; g.beginPath(); g.moveTo(x, Y(cr.h)); g.lineTo(x, Y(cr.hself)); g.stroke();
      g.fillStyle = cr.warn ? COL.warn : COL.cross; g.beginPath(); g.moveTo(x - 5, Y(cr.h) - 4); g.lineTo(x + 5, Y(cr.h) - 4); g.lineTo(x, Y(cr.h) + 3); g.fill();
      g.fillText(`${cr.gap.toFixed(1)} m`, x + 6, (Y(cr.h) + Y(cr.hself)) / 2);
    }
    // pins
    for (const p of pins) {
      const x = X(p.s), y = Y(p.h), sel = this.L.selPin === p.key;
      g.fillStyle = p.preview ? '#7fdcff' : COL.pin; /* (blue: a proposal being shown, not saved) */ g.strokeStyle = sel ? '#fff' : '#111'; g.lineWidth = sel ? 2.5 : 1.5; g.beginPath(); g.arc(x, y, sel ? 7 : 6, 0, 7); g.fill(); g.stroke();
      if (sel || (this.drag && this.drag.key === p.key)) { g.fillStyle = COL.pin; g.font = '600 12px system-ui'; g.fillText(`${p.h.toFixed(2)} m`, x + 10, y - 10); }
    }
    if (this.hover != null) { const x = X(S[this.hover]); g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, G.mt); g.lineTo(x, yb); g.stroke(); }
    g.restore();
    // key
    g.font = '11px system-ui'; g.textBaseline = 'top'; g.textAlign = 'left'; let kx = G.ml + 6;
    const key = (col, t, kind) => { g.fillStyle = col; g.strokeStyle = col; if (kind === 'dot') { g.beginPath(); g.arc(kx + 4, G.mt + 6, 2.5, 0, 7); g.fill(); } else if (kind === 'dash') { g.setLineDash([4, 3]); g.beginPath(); g.moveTo(kx, G.mt + 6); g.lineTo(kx + 12, G.mt + 6); g.stroke(); g.setLineDash([]); } else if (kind === 'box') g.fillRect(kx, G.mt + 2, 12, 8); else { g.lineWidth = 2.5; g.beginPath(); g.moveTo(kx, G.mt + 6); g.lineTo(kx + 12, G.mt + 6); g.stroke(); }
      g.fillStyle = '#aab2bc'; g.fillText(t, kx + 16, G.mt + 1); kx += 26 + Math.max(g.measureText(t).width, t.length * 6.2); };
    key(COL.meas, 'scan: road', 'dot'); key(COL.deck, 'scan: deck', 'dot'); key(COL.ground, 'scan: ground under', 'dot'); key(COL.dem, 'DEM', 'dash');
    key(COL.game, "today's game", 'line'); key('rgba(255,120,120,0.9)', 'reading not used', 'dot'); if (ln.dropped?.some(v => v != null)) key('rgba(255,170,120,0.9)', 'reading dropped by rule (hover names it)', 'dot'); key(COL.solved, 'solved', 'line'); if (role && role.includes('rule')) key(COL.rule, "the default's profile", 'line'); key(COL.pin, 'pin', 'dot'); for (const o of this.L.others || []) key(COL.other, o.label, 'dash'); key(COL.warn, 'over the limit', 'line'); key('rgba(240,138,60,0.35)', 'unresolved', 'box');
  }
  _ev(e) { const r = this.c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  _pinAt(x, y) { if (!this.L) return null; let best = null; for (const p of this.L.pins) { const d = Math.hypot(this.X(p.s) - x, this.Y(p.h) - y); if (d < 10 && (!best || d < best[0])) best = [d, p]; } return best && best[1]; }
  _down(e) {
    if (!this.L) return; const [x, y] = this._ev(e), p = this._pinAt(x, y);
    if (p) { this.drag = { key: p.key, y0: y, h0: p.h }; this.c.setPointerCapture(e.pointerId); this.cb.onPinSelect?.(p.key); return; }
    if (this.addMode) { this.cb.onAdd?.(this.invS(x), this.invY(y)); return; }
    const ed = this._edgeAt(x);
    if (ed && !this.relMode) { this.edge = { r: ed[0], end: ed[1], s: ed[1] ? ed[0].s1 : ed[0].s0, s1: ed[1] ? ed[0].s1 : ed[0].s0, x0: x }; this.c.setPointerCapture(e.pointerId); this.draw(); return; }
    if (this.relMode) { this.rdown = x; this.rsel = [this.invS(x), this.invS(x)]; this.c.setPointerCapture(e.pointerId); this.draw(); return; }
    this.cb.onPinSelect?.(null); this.cb.onPick?.(this.invS(x));
  }
  _move(e) {
    if (!this.L) return; const [x, y] = this._ev(e);
    if (this.rsel) { this.rsel[1] = this.invS(x); this.draw(); return; }
    if (this.edge) { this.edge.s1 = this.invS(x); this.draw(); return; }
    if (this.drag) { const h = Math.round(this.invY(y) * 20) / 20; const p = this.L.pins.find(q => q.key === this.drag.key); if (p) { p.h = h; this.draw(); this.cb.onPinDrag?.(p.key, h, false); } return; }
    const s = this.invS(x), S = this.L.line.s; let k = 0, b = Infinity; for (let i = 0; i < S.length; i++) { const d = Math.abs(S[i] - s); if (d < b) { b = d; k = i; } }
    this.hover = k; this.c.style.cursor = this._pinAt(x, y) ? 'ns-resize' : this.addMode || this.relMode ? 'crosshair' : this._edgeAt(x) ? 'ew-resize' : 'default'; this.draw(); this.cb.onHover?.(k);
  }
  _edgeAt(x) { if (!this.L || this.addMode || this.relMode) return null; let best = null;
    for (const r of this.L.runs) for (const [sE, end] of [[r.s0, 0], [r.s1, 1]]) { const d = Math.abs(this.X(sE) - x); if (d < 6 && (!best || d < best[2])) best = [r, end, d]; }
    return best; }
  _up(e) {
    if (this.edge) { const E = this.edge; this.edge = null; this.draw();
      if (Math.abs(this._ev(e)[0] - E.x0) < 4) { this.cb.onPick?.(E.s); return; }
      this.cb.onEdge?.(E.r, E.end, E.s1); return; }
    if (this.rsel) { const [a, b] = this.rsel, click = Math.abs(this._ev(e)[0] - this.rdown) < 4; this.rsel = null;
      if (click) this.cb.onRelClick?.(a); else this.cb.onRelRange?.(Math.min(a, b), Math.max(a, b)); return; }
    if (this.drag) { const p = this.L.pins.find(q => q.key === this.drag.key); this.drag = null; if (p) this.cb.onPinDrag?.(p.key, p.h, true); } }
}
