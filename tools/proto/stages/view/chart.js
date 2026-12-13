// Profile charts for one road (hand-drawn canvas): heights by series along the station, source + deck bands, bounds;
// and a width chart (left above the centre line, right below).
import { niceTicks, fmtM, esc } from './util.js';

const INK = '#c9ced5', MUTED = '#7c848e', GRID = 'rgba(255,255,255,0.06)', AXIS = 'rgba(255,255,255,0.18)';
const SCAN_RE = /scan|lidar|sample/i;

export class Profile {
  constructor({ hCanvas, wCanvas, readout, legend, onHover }) {
    Object.assign(this, { hCanvas, wCanvas, readout, legend, onHover });
    this.road = null; this.hidden = new Set(); this.hover = null;
    for (const c of [hCanvas, wCanvas]) {
      c.addEventListener('mousemove', e => this._move(c, e));
      c.addEventListener('mouseleave', () => { this.hover = null; this.draw(); this.onHover?.(null); });
    }
    new ResizeObserver(() => this.draw()).observe(hCanvas.parentElement);
  }
  set(road, meta) {   // meta: {series, src, catColor, stageNum, stageId}
    this.road = road; this.meta = meta; this.hover = null;
    const ids = Object.keys(meta.series).filter(k => road.y && road.y[k]);
    this.order = ids; this.scanId = ids.find(k => SCAN_RE.test(k) || SCAN_RE.test(meta.series[k].title || '')) ?? null;
    this.buildLegend(); this.draw();
  }
  setStage(stageId) { if (this.meta) { this.meta.stageId = stageId; this.buildLegend(); } }
  boundColor(b) { const k = Object.keys(this.road.bounds || {}).indexOf(b); return ['#e0505a', '#a58bf0', '#e2b84a', '#4fc3e8'][Math.max(0, k) % 4]; }
  colorOf(id, k = 0) { return this.meta.series[id]?.color || ['#9aa4b0', '#62c4b8', '#e2b84a', '#e8743b', '#f2f2f2', '#a58bf0'][k % 6]; }
  buildLegend() { this._list(); }
  // series list = legend (click to hide/show) + the values at the hovered station
  _list() {
    const { series, stageNum, stageId } = this.meta, r = this.road, i = this.hover, val = v => v == null ? '–' : fmtM(v);
    let h = this.order.map((id, k) => {
      const s = series[id], n = stageNum(s.stage), cur = s.stage === stageId, v = i == null ? '' : val(r.y[id][i]);
      return `<div class="sr ${this.hidden.has(id) ? 'off' : ''} ${cur ? 'cur' : ''}" data-id="${esc(id)}" title="${esc(s.title || id)} (stage ${n ?? '?'}). Click to hide or show.">
        <i style="background:${this.colorOf(id, k)}" class="${id === this.scanId ? 'dot' : ''}"></i><b>${n ?? ''}</b><span class="nm">${esc(s.title || id)}</span><span class="v">${v}</span></div>`;
    }).join('');
    for (const b of Object.keys(r.bounds || {})) if ((r.bounds[b] || []).some(v => v != null))
      h += `<div class="sr ${this.hidden.has('b:' + b) ? 'off' : ''}" data-id="b:${esc(b)}" title="bound: ${esc(b)}"><i class="dash" style="background:repeating-linear-gradient(90deg, ${this.boundColor(b)} 0 3px, transparent 3px 5px)"></i><b></b><span class="nm">${esc(b.replace(/_/g, ' '))}</span><span class="v">${i == null ? '' : val(r.bounds[b][i])}</span></div>`;
    if (i != null) for (const id of Object.keys(r.w || {}))
      h += `<div class="sr wr" title="width ${esc(id)}, left | right"><i class="none"></i><b></b><span class="nm">width ${esc(this.meta.series[id]?.title || id)}</span><span class="v">${val(r.w[id].L?.[i])} | ${val(r.w[id].R?.[i])}</span></div>`;
    this.legend.innerHTML = h;
    this.legend.querySelectorAll('.sr[data-id]').forEach(el => el.onclick = () => {
      const id = el.dataset.id; this.hidden.has(id) ? this.hidden.delete(id) : this.hidden.add(id); this.draw();
    });
  }
  _ctx(c) {
    const dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); return { g, w, h };
  }
  _geom(c) {
    const w = c.clientWidth, h = c.clientHeight, isH = c === this.hCanvas;
    return { ml: 54, mr: 10, mt: 10, mb: isH ? 52 : 26, w, h };
  }
  _move(c, e) {
    if (!this.road) return; const G = this._geom(c), r = c.getBoundingClientRect(), x = e.clientX - r.left;
    const s0 = this.road.s[0], s1 = this.road.s[this.road.s.length - 1], s = s0 + (x - G.ml) / (G.w - G.ml - G.mr) * (s1 - s0);
    const S = this.road.s; let i = 0, best = Infinity;
    for (let k = 0; k < S.length; k++) { const d = Math.abs(S[k] - s); if (d < best) { best = d; i = k; } }
    this.hover = i; this.draw(); this.onHover?.(i);
  }
  draw() {
    if (!this.road) return; this._drawH(); this._drawW(); this._readout();
  }
  _xScale(G) { const S = this.road.s, s0 = S[0], s1 = S[S.length - 1] || 1; return s => G.ml + (s - s0) / ((s1 - s0) || 1) * (G.w - G.ml - G.mr); }
  _xAxis(g, G, X, yAxis) {
    const S = this.road.s, { ticks } = niceTicks(S[0], S[S.length - 1], Math.max(3, Math.floor((G.w - G.ml) / 90)));
    g.fillStyle = MUTED; g.font = '11px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top';
    for (const t of ticks) { const x = X(t); g.strokeStyle = GRID; g.beginPath(); g.moveTo(x, G.mt); g.lineTo(x, yAxis); g.stroke(); g.fillText(t + '', x, G.h - 14); }
    g.textAlign = 'right'; g.fillText('m', G.w - G.mr, G.h - 14);
  }
  _yAxis(g, G, Y, lo, hi, fmt = v => v) {
    const { ticks } = niceTicks(lo, hi, Math.max(2, Math.floor((G.h - G.mt - G.mb) / 34)));
    g.fillStyle = MUTED; g.font = '11px system-ui, sans-serif'; g.textAlign = 'right'; g.textBaseline = 'middle';
    for (const t of ticks) { const y = Y(t); g.strokeStyle = GRID; g.beginPath(); g.moveTo(G.ml, y); g.lineTo(G.w - G.mr, y); g.stroke(); g.fillText(fmt(t), G.ml - 6, y); }
  }
  _path(g, X, Y, S, vals) {
    g.beginPath(); let pen = false;
    for (let k = 0; k < S.length; k++) { const v = vals[k]; if (v == null || !Number.isFinite(v)) { pen = false; continue; } pen ? g.lineTo(X(S[k]), Y(v)) : g.moveTo(X(S[k]), Y(v)); pen = true; }
    g.stroke();
  }
  _drawH() {
    const c = this.hCanvas, { g } = this._ctx(c), G = this._geom(c), r = this.road, S = r.s, X = this._xScale(G);
    const vis = this.order.filter(id => !this.hidden.has(id)), bnd = Object.keys(r.bounds || {}).filter(b => !this.hidden.has('b:' + b));
    let lo = Infinity, hi = -Infinity;
    for (const id of vis) for (const v of r.y[id]) if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (const b of bnd) for (const v of r.bounds[b] || []) if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (!Number.isFinite(lo)) { lo = 0; hi = 1; } const pad = Math.max(0.3, (hi - lo) * 0.08); lo -= pad; hi += pad;
    const yb = G.h - G.mb, Y = v => yb - (v - lo) / (hi - lo) * (yb - G.mt);
    this._yAxis(g, G, Y, lo, hi, v => v.toFixed(Math.abs(hi - lo) < 4 ? 1 : 0)); this._xAxis(g, G, X, yb);
    g.strokeStyle = AXIS; g.beginPath(); g.moveTo(G.ml, yb + 0.5); g.lineTo(G.w - G.mr, yb + 0.5); g.stroke();
    g.save(); g.translate(11, (G.mt + yb) / 2); g.rotate(-Math.PI / 2); g.fillStyle = MUTED; g.textAlign = 'center'; g.fillText('height (m)', 0, 0); g.restore();
    // bands: per-sample source, then deck
    const band = (y, h, colorAt) => {
      for (let k = 0; k < S.length; k++) {
        const col = colorAt(k); if (!col) continue;
        const xa = X(k ? (S[k - 1] + S[k]) / 2 : S[0]), xb = X(k < S.length - 1 ? (S[k] + S[k + 1]) / 2 : S[k]);
        g.fillStyle = col; g.fillRect(xa, y, Math.max(1, xb - xa + 0.5), h);
      }
    };
    g.font = '10px system-ui, sans-serif'; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillStyle = MUTED;
    if (r.src) { band(yb + 5, 9, k => r.src[k] ? (this.meta.src[r.src[k]]?.color || this.meta.catColor(r.src[k])) : null); g.fillStyle = MUTED; g.fillText('source', G.ml - 6, yb + 9.5); }
    if (r.deck) { band(yb + 18, 6, k => r.deck[k] ? '#d9dde3' : 'rgba(255,255,255,0.06)'); g.fillStyle = MUTED; g.fillText('deck', G.ml - 6, yb + 21); }
    g.save(); g.beginPath(); g.rect(G.ml, G.mt - 2, G.w - G.ml - G.mr, yb - G.mt + 4); g.clip();
    for (const b of bnd) { g.setLineDash([5, 4]); g.strokeStyle = this.boundColor(b); g.lineWidth = 1.3; this._path(g, X, Y, S, r.bounds[b] || []); g.setLineDash([]); }
    this.order.forEach((id, k) => {
      if (this.hidden.has(id)) return; const col = this.colorOf(id, k), vals = r.y[id];
      if (id === this.scanId) { g.fillStyle = col; for (let i = 0; i < S.length; i++) if (vals[i] != null) { g.beginPath(); g.arc(X(S[i]), Y(vals[i]), 2, 0, 7); g.fill(); } }
      else { g.strokeStyle = col; g.lineWidth = 1.6; g.globalAlpha = 0.95; this._path(g, X, Y, S, vals); g.globalAlpha = 1; }
    });
    if (this.hover != null) {
      const x = X(S[this.hover]); g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, G.mt); g.lineTo(x, yb); g.stroke();
      this.order.forEach((id, k) => { const v = r.y[id][this.hover]; if (v == null || this.hidden.has(id)) return; g.fillStyle = this.colorOf(id, k); g.strokeStyle = '#111';
        g.beginPath(); g.arc(x, Y(v), 3.5, 0, 7); g.fill(); g.stroke(); });
    }
    g.restore();
  }
  _drawW() {
    const c = this.wCanvas, { g } = this._ctx(c), G = this._geom(c), r = this.road, S = r.s, X = this._xScale(G), W = r.w || {};
    const ids = Object.keys(W); let m = 1;
    for (const id of ids) for (const side of ['L', 'R']) for (const v of W[id][side] || []) if (v != null) m = Math.max(m, Math.abs(v));
    m *= 1.1; const yb = G.h - G.mb, Y = v => G.mt + (m - v) / (2 * m) * (yb - G.mt);
    this._yAxis(g, G, Y, -m, m, v => Math.abs(v).toFixed(0)); this._xAxis(g, G, X, yb);
    g.strokeStyle = AXIS; g.beginPath(); g.moveTo(G.ml, Y(0)); g.lineTo(G.w - G.mr, Y(0)); g.stroke();
    g.font = '10px system-ui, sans-serif'; g.fillStyle = MUTED; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText('left', G.ml + 4, G.mt + 1);
    g.textBaseline = 'bottom'; g.fillText('right', G.ml + 4, yb - 1);
    if (!ids.length) { g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('no width data', (G.ml + G.w) / 2, (G.mt + yb) / 2); return; }
    ids.forEach((id, k) => {
      const col = this.colorOf(id, k + 1); g.strokeStyle = col; g.lineWidth = 1.5;
      this._path(g, X, Y, S, (W[id].L || []).map(v => v == null ? null : Math.abs(v))); this._path(g, X, Y, S, (W[id].R || []).map(v => v == null ? null : -Math.abs(v)));
    });
    g.save(); g.translate(11, (G.mt + yb) / 2); g.rotate(-Math.PI / 2); g.fillStyle = MUTED; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('width (m)', 0, 0); g.restore();
    if (this.hover != null) { const x = X(S[this.hover]); g.strokeStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.moveTo(x, G.mt); g.lineTo(x, yb); g.stroke(); }
    this.wLegend = ids.map((id, k) => `<span class="wk"><i style="background:${this.colorOf(id, k + 1)}"></i>${esc(this.meta.series[id]?.title || id)}</span>`).join('');
    const el = c.closest('.wwrap').querySelector('.wlegend'); if (el && el.innerHTML !== this.wLegend) el.innerHTML = this.wLegend;
  }
  _readout() {
    const r = this.road, i = this.hover;
    if (i == null) this.readout.innerHTML = `<div class="hint">Hover a chart: values at that station, and a ring marks it on the map.</div>`;
    else {
      const src = r.src?.[i], sc = src ? (this.meta.src[src]?.color || this.meta.catColor(src)) : null;
      this.readout.innerHTML = `<div class="st">station <b>${fmtM(r.s[i])} m</b>${r.deck?.[i] ? ' <span class="dk">on deck</span>' : ''}</div>
        ${src ? `<div class="srcl" title="${esc(this.meta.src[src]?.label || src)}"><i style="background:${sc}"></i>${esc(this.meta.src[src]?.label || src)}</div>` : ''}`;
    }
    this._list();
  }
}
