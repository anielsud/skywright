import { readFileSync } from 'node:fs';
export default async ({ w }) => {
  const P = '/private/tmp/claude-501/-Users-anielsud-Development/fd59be90-5ef8-4b51-b179-c86bf66cdc76/scratchpad/streets';
  const tag = process.env.TAG, A = JSON.parse(readFileSync(P + '/area-' + tag + '.json'));
  const R = w.net.roads, segs = new Map(), jc = new Map();
  R.forEach((rd, ri) => { if (rd.kind === 'rail') return; const Q = rd.pts; for (let i = 0; i + 1 < Q.length; i++) { const k = Math.floor(Q[i].x / 25) + ',' + Math.floor(Q[i].z / 25); (segs.get(k) || segs.set(k, []).get(k)).push([ri, i]); } (rd.jn || []).forEach(([j]) => { const p = Q[j]; if (!p) return; const k = Math.floor(p.x / 25) + ',' + Math.floor(p.z / 25); (jc.get(k) || jc.set(k, []).get(k)).push(p); }); });
  const around = (m, x, z, f) => { for (let i = Math.floor(x / 25) - 2; i <= Math.floor(x / 25) + 2; i++) for (let j = Math.floor(z / 25) - 2; j <= Math.floor(z / 25) + 2; j++) for (const e of m.get(i + ',' + j) || []) if (f(e)) return true; return false; };
  const out = {};
  for (const an of Object.keys(A)) { const c = {}; for (const r of A[an]) { if (!(r.cs > 0.04) || r.cls === 'highway') continue;
      const jn = around(jc, r.x, r.z, (p) => Math.hypot(p.x - r.x, p.z - r.z) < 22);
      const side = !jn && around(segs, r.x, r.z, ([ri, i]) => { const rd = R[ri], a = rd.pts[i], b = rd.pts[i + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((r.x - a.x) * dx + (r.z - a.z) * dz) / l2)), d = Math.hypot(a.x + dx * t - r.x, a.z + dz * t - r.z); return d > 1 && d < rd.width / 2 + 9 && !rd.minor; });
      const k = jn ? 'junction' : side ? 'beside another road' : 'other'; c[k] = (c[k] || 0) + 1; }
    out[an] = c; }
  return out;
};
