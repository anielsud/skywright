// Answers kept by what was asked, up to so many bytes of them, the least lately asked for going first: the flight builds the
// vehicle the hangar has just built, number for number, and asks its dearest questions again (interior.js cutK, skinK.js,
// simplified.js). Keys: simplifyK.js contentHash of all that goes in. An answer is not to be changed: copy what you hand on.
export function keeper(room) {
  const M = new Map(); let bytes = 0;
  return {
    get(key) { const r = M.get(key); if (r) { M.delete(key); M.set(key, r); } return r?.v; },
    set(key, v, n) { if (n > room / 2 || M.has(key)) return; M.set(key, { v, n }); bytes += n; for (const [k, r] of M) { if (bytes <= room) break; M.delete(k); bytes -= r.n; } },
  };
}

// A built tree of meshes copied: its own geometries (one shared by two meshes shared by the copies too), the same materials,
// and what its objects say of each other (userData: a prop, its spinner, a wing's hinges) said of the copies. null: something
// in there that can't be copied (a function, an object outside the tree).
export function copyOf(root) {
  const said = [], from = [], at = new Map(), geo = new Map(); root.traverse((o) => { from.push(o); said.push(o.userData); o.userData = {}; });
  let c; try { c = root.clone(); } finally { from.forEach((o, i) => { o.userData = said[i]; }); }
  const to = []; c.traverse((o) => { at.set(from[to.length], o); to.push(o); });
  let ok = true; const tell = (v) => {
    if (typeof v === 'function') ok = false; if (v === null || typeof v !== 'object') return v; if (v.isObject3D) { const o = at.get(v); if (!o) ok = false; return o; } if (v.isMaterial || v.isTexture) return v;
    if (Array.isArray(v)) return v.map(tell); const P = Object.getPrototypeOf(v); if (P === Object.prototype || P === null) { const o = {}; for (const k in v) o[k] = tell(v[k]); return o; }
    if (v.isVector2 || v.isVector3 || v.isMatrix4 || v.isQuaternion) return v.clone(); ok = false; return null;
  };
  to.forEach((o, i) => { if (o.geometry) { const g = o.geometry; if (!geo.has(g)) geo.set(g, g.clone()); o.geometry = geo.get(g); } o.userData = tell(said[i]); });
  return ok ? c : null;
}
export function bytesOf(o) { const seen = new Set(); let n = 0; o.traverse((m) => { const g = m.geometry; if (!g || seen.has(g)) return; seen.add(g); for (const a of [g.index, ...Object.values(g.attributes)]) n += a?.array.byteLength || 0; }); return n; }
// make(), or a copy of what it made for this key before (K: a keeper's)
export function built(K, key, make) {
  const was = K.get(key); if (was) return copyOf(was); const o = make(), c = copyOf(o); if (c) K.set(key, c, bytesOf(c)); return o;
}
