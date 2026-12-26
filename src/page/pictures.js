// The pictures of vehicles the page keeps: which there are, by what they show, saved and stock. Who draws one that's missing: the game (../thumbs.js).
const STYLE = 4; // bump when the look of the pictures changes: every picture is redrawn (3: land vehicles, 4: nothing floating)
export const SAVED_SIZE = [320, 240], STOCK_SIZE = [400, 300];

// A short hash of everything that changes how a design looks (not its name or description).
export function designKey(d) {
  const s = STYLE + JSON.stringify([d.livery || null, !!d.vertical, d.parts]);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}
export const presetSlug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------- saved pictures ----------
const KEY = 'skywright.thumbs';
export function savedThumbs() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
// Store a saved vehicle's picture; pictures of designs that are no longer saved (`keep`: their keys) are dropped.
export function storeThumb(key, url, keep) {
  const all = savedThumbs(), t = {};
  for (const k of keep) if (all[k]) t[k] = all[k];
  if (url) t[key] = url;
  try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* storage full: the picture is drawn again next time */ }
}

// ---------- stock pictures ----------
let stockIndex = null;
// assets/thumbs/index.json: { slug: designKey } of the pictures there (null if there is none)
export function stockThumbs() {
  stockIndex ??= fetch('assets/thumbs/index.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return stockIndex;
}
