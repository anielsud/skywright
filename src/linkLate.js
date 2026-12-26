// Another way over behind a delay (tests only: globalThis.SKY_LINK_LATE = how many frames, before the page opens the link): what the page sends comes n frames late, what comes back n more,
// some of it twice, some never. What works through this works in the app. rnd: 0..1, how the delays, the repeats and the gaps fall; the same every time unless it's given.
export function late(F, n = 3, rnd = null) {
  let q = 7, t = 0, sent = null, last = null; rnd ||= () => (q = (q * 16807) % 2147483647) / 2147483647; const go = [], back = [];
  const put = (L, b) => L.push([Math.max(L.at(-1)?.[0] ?? 0, t + n + (rnd() < 0.2 ? 1 + Math.floor(rnd() * 3) : 0)), b.slice()]); // (never past the one before)
  const due = (L) => { let b = null; while (L.length && L[0][0] <= t) b = L.shift()[1]; return b; }; // (two at once: only the newer)
  return { ...F, borrow: undefined, how: `${F.how}, ${n} late`, cross(b) { /* (nothing lent: as the app) */
    t++; if (b) put(go, b); const came = due(go) || (rnd() < 0.2 ? sent : null); if (came) sent = came; const p = F.cross(came); if (p) put(back, p); return (last = due(back) || last);
  } };
}
