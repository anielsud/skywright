// Stratified random sample of NYC road stations; measures the layout surface, pavements, physics deck and the traffic car height.
import { writeFileSync } from 'node:fs';
export default async ({ w, src }) => {
  const { KIND } = await src('layout/format.js');
  const { LaneGraph } = await src('laneGraph.js');
  const { Vehicles } = await src('vehicles.js');
  const THREE = await import('three');
  const L = w.layout, R = w.net.roads;
  let seed = 12345; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const K = 30, res = new Map(), seen = new Map();
  const jcell = new Map(); R.forEach((rd) => (rd.jn || []).forEach(([j]) => { const p = rd.pts[j]; if (!p) return; const k = Math.floor(p.x / 20) + ',' + Math.floor(p.z / 20); (jcell.get(k) || jcell.set(k, []).get(k)).push(p); }));
  const nearJ = (x, z, r) => { for (let i = Math.floor((x - r) / 20); i <= Math.floor((x + r) / 20); i++) for (let j = Math.floor((z - r) / 20); j <= Math.floor((z + r) / 20); j++) for (const p of jcell.get(i + ',' + j) || []) if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) return true; return false; };
  R.forEach((rd, ri) => {
    if (rd.kind === 'rail' || rd.minor || !['street', 'main', 'highway'].includes(rd.kind)) return;
    const P = rd.pts, n = P.length; if (n < 2) return;
    const S = [0]; for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
    const trans = []; if (rd.tube) for (let i = 1; i < n; i++) if (!!rd.tube[i] !== !!rd.tube[i - 1]) trans.push(S[i]);
    for (let i = 0; i + 1 < n; i++) {
      const seg = S[i + 1] - S[i]; if (seg < 0.5) continue;
      for (let s = rnd() * 10; s < seg; s += 10) {
        const t = s / seg, x = P[i].x + (P[i + 1].x - P[i].x) * t, z = P[i].z + (P[i + 1].z - P[i].z) * t, sa = S[i] + s;
        if (Math.abs(x) > 1e9) continue;
        const tube = rd.tube?.[i] && rd.tube?.[i + 1], br = rd.bridge?.[i] && rd.bridge?.[i + 1];
        const tg = Math.abs((rd.terr ? rd.terr[i + 1] - rd.terr[i] : 0) / seg);
        let wet = false; if (rd.wet || rd.terr) for (let k = Math.max(0, i - 3); k <= Math.min(n - 1, i + 4); k++) if (rd.wet?.[k] || (rd.terr && rd.terr[k] < 1.5)) wet = true;
        const st = tube ? 'tunnel' : trans.some((q) => Math.abs(q - sa) < 40) ? 'portal' : br ? 'elevated' : (rd.kind === 'highway' && Math.abs((P[i + 1].y - P[i].y) / seg) > 0.03) ? 'ramp' : nearJ(x, z, rd.width / 2 + 10) ? 'junction' : wet ? 'waterfront' : tg > 0.03 ? 'sloped' : 'flat';
        const key = rd.kind + '|' + st, c = (seen.get(key) || 0) + 1; seen.set(key, c);
        let arr = res.get(key); if (!arr) res.set(key, (arr = []));
        const item = { ri, i, t, x, z, st, cls: rd.kind };
        if (arr.length < K) arr.push(item); else { const j = Math.floor(rnd() * c); if (j < K) arr[j] = item; }
      }
    }
  });
  // traffic: the lane graph as vehicles.js builds it, cars' height by its own pathPoint
  const G = new LaneGraph(w.net, rnd); G.surf = (x, z) => L.placeY(x, z);
  const byRoad = new Map(); for (const ln of G.lanes) (byRoad.get(ln.piece.rd) || byRoad.set(ln.piece.rd, []).get(ln.piece.rd)).push(ln);
  const V = { world: w }, out3 = new THREE.Vector3(), dir = new THREE.Vector3();
  const carAt = (rd, i, x, z) => {
    const ln = (byRoad.get(rd) || []).find((q) => q.piece.a <= i && i < q.piece.b); if (!ln) return null;
    G.ensure(ln); let best = 1e9, bs = 0; for (let k = 0; k + 1 < ln.pts.length; k++) { const a = ln.pts[k], b = ln.pts[k + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1; let u = ((x - a.x) * dx + (z - a.z) * dz) / l2; u = Math.max(0, Math.min(1, u)); const px = a.x + dx * u, pz = a.z + dz * u, d = (px - x) ** 2 + (pz - z) ** 2; if (d < best) { best = d; bs = ln.len[k] + u * (ln.len[k + 1] - ln.len[k]); } }
    Vehicles.prototype.pathPoint.call(V, ln, bs, out3, dir, null, false); return { y: out3.y - 0.02, x: out3.x, z: out3.z };
  };
  const samples = [];
  for (const [key, arr] of res) for (const it of arr) {
    const rd = R[it.ri], P = rd.pts, a = P[it.i], b = P[it.i + 1], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l;
    const hw = rd.width / 2, e = Math.max(1, hw - 0.4), x = it.x, z = it.z, roadY = a.y + (b.y - a.y) * it.t;
    const pt = (o) => { const px = x - uz * o, pz = z + ux * o; return { x: px, z: pz, h: L.heightAt(px, pz), k: L.kindAt(px, pz) }; };
    const C = pt(0), Lf = pt(e), Rt = pt(-e);
    let paveL = null, paveR = null; for (const o of [hw + 0.8, hw + 1.5, hw + 2.5]) { if (!paveL) { const q = pt(o); if (q.k === KIND.pave) paveL = q; } if (!paveR) { const q = pt(-o); if (q.k === KIND.pave) paveR = q; } }
    const g = w.groundAt(x, z, roadY + 2.5), car = carAt(rd, it.i, x, z);
    samples.push({ ...it, w: rd.width, oneway: rd.oneway, roadY, lat: null, C, Lf, Rt, e, paveL, paveR, phys: g ? g.h : null, physType: g?.type ?? null, car: car?.y ?? null, carX: car?.x, carZ: car?.z, carPhys: car ? (w.groundAt(car.x, car.z, roadY + 2.5)?.h ?? null) : null, terr: rd.terr?.[it.i] ?? null });
  }
  // every tunnel: the car's height along it vs its deck, and its steps
  const tunnels = [];
  R.forEach((rd, ri) => { if (!rd.tube?.some(Boolean) || rd.kind === 'rail' || rd.minor) return; for (const ln of byRoad.get(rd) || []) { G.ensure(ln); let off = 0, tubeLen = 0, maxStep = 0, prev = null; const pts = ln.pts; let maxOff = 0;
    for (let s = 0; s < ln.total; s += 1) { Vehicles.prototype.pathPoint.call(V, ln, s, out3, dir, null, false); const k = ln.len.findIndex((q) => q > s) - 1, idx = ln.fwd ? ln.piece.a + Math.max(0, k) : ln.piece.b - Math.max(0, k), inT = rd.tube[idx]; const deck = pts[Math.max(0, k)].y; // (lane point y: rd's y unless relevelled)
      const dy = (() => { const kk = Math.max(0, k), a2 = pts[kk], b2 = pts[Math.min(kk + 1, pts.length - 1)]; const roadY = rd.pts[idx].y; return out3.y - 0.02 - roadY; })();
      if (inT) { tubeLen++; if (Math.abs(dy) > 1) off++; maxOff = Math.max(maxOff, Math.abs(dy)); }
      if (prev != null) maxStep = Math.max(maxStep, Math.abs(out3.y - prev)); prev = out3.y; }
    tunnels.push({ ri, fwd: ln.fwd, kind: rd.kind, tubeLen, offPct: tubeLen ? +(100 * off / tubeLen).toFixed(1) : 0, maxOff: +maxOff.toFixed(1), maxStepPerM: +maxStep.toFixed(2), a: [Math.round(rd.pts[0].x), Math.round(rd.pts[0].z)] }); } });
  const counts = Object.fromEntries(seen);
  writeFileSync(process.env.OUT || '/tmp/x.json', JSON.stringify({ counts, samples, tunnels }));
  return { counts, n: samples.length, tunnels: tunnels.length };
};
