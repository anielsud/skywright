// Small shared helpers: colour registry, ramps, stats, ticks, formatting.

// Fallback palette for categories the data gives no colour for (distinguishable on a dark background).
const PALETTE = ['#4e9be6', '#e8743b', '#62c4b8', '#d46ad8', '#e2b84a', '#a58bf0', '#e0505a', '#7fbf5a', '#f08fb0', '#4fc3e8', '#c7a46a', '#9aa4b0'];
const REG = new Map();   // category name -> '#hex', shared by every layer so one source keeps one colour everywhere

export function registerCats(cats) {
  if (!cats) return;
  for (const [k, v] of Object.entries(cats)) {
    const name = typeof v === 'object' && v ? (v.label ?? k) : k, col = typeof v === 'object' && v ? v.color : v;
    if (col && !REG.has(name)) REG.set(name, col);
  }
}
export function catColor(name, cats) {
  if (cats && typeof cats[name] === 'string') return cats[name];
  if (REG.has(name)) return REG.get(name);
  let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const col = PALETTE[h % PALETTE.length]; REG.set(name, col); return col;
}
export function hexRgb(hex) {
  const h = String(hex).replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h.slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
const rgbHex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');

// Ramps: sequential (dark blue -> teal -> yellow) and diverging (blue - grey - red) for values that straddle zero.
const SEQ = [[0.17, 0.22, 0.45], [0.16, 0.45, 0.62], [0.20, 0.66, 0.60], [0.58, 0.80, 0.38], [0.98, 0.88, 0.30]];
const DIV = [[0.25, 0.50, 0.90], [0.55, 0.72, 0.92], [0.80, 0.80, 0.80], [0.95, 0.62, 0.45], [0.90, 0.28, 0.25]];
function interp(stops, t) {
  t = Math.max(0, Math.min(1, t)) * (stops.length - 1); const i = Math.min(stops.length - 2, Math.floor(t)), f = t - i;
  return stops[i].map((v, k) => v + (stops[i + 1][k] - v) * f);
}
export function makeRamp(vals, given) {
  let lo, hi;
  if (given && given.min != null && given.max != null) { lo = given.min; hi = given.max; }
  else {
    const f = vals.filter(Number.isFinite); if (!f.length) return { lo: 0, hi: 1, div: false, rgb: () => [0.6, 0.6, 0.6], css: '' };
    lo = quantile(f, 0.02); hi = quantile(f, 0.98); if (hi <= lo) hi = lo + 1;
  }
  const div = lo < 0 && hi > 0; let a = lo, b = hi;
  if (div) { const m = Math.max(-lo, hi); a = -m; b = m; }
  const stops = div ? DIV : SEQ;
  return { lo: a, hi: b, div, rgb: v => interp(stops, (v - a) / (b - a)), css: `linear-gradient(90deg, ${stops.map(rgbHex).join(',')})` };
}

export function quantile(arr, q) {
  if (!arr.length) return NaN; const s = Float64Array.from(arr).sort(); const p = (s.length - 1) * q, i = Math.floor(p);
  return i + 1 < s.length ? s[i] + (s[i + 1] - s[i]) * (p - i) : s[i];
}
export function summarize(ds) {
  if (!ds.length) return { n: 0, p50: NaN, p95: NaN, max: NaN };
  const s = Float64Array.from(ds).sort(), q = p => { const x = (s.length - 1) * p, i = Math.floor(x); return i + 1 < s.length ? s[i] + (s[i + 1] - s[i]) * (x - i) : s[i]; };
  return { n: s.length, p50: q(0.5), p95: q(0.95), max: s[s.length - 1] };
}
export function niceTicks(lo, hi, n = 5) {
  const span = hi - lo || 1, raw = span / n, mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag, out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(+v.toFixed(10));
  return { ticks: out, step };
}
export const fmtM = v => !Number.isFinite(v) ? '–' : Math.abs(v) >= 10 ? v.toFixed(1) : Math.abs(v) >= 1 ? v.toFixed(2) : v.toFixed(2);
export const fmtN = n => n.toLocaleString('en-US');
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
