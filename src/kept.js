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
