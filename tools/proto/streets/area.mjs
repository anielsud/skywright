// Dense metrics over the two test areas: every 10 m of every street/main/highway; truth = the 1 m DEM mosaics.
import { writeFileSync } from 'node:fs';
export default async ({ w, src }) => {
  const P = '/private/tmp/claude-501/-Users-anielsud-Development/fd59be90-5ef8-4b51-b179-c86bf66cdc76/scratchpad/streets';
  const { demGround } = await import('/Users/anielsud/Development/sw-streets/tools/bake/dem.mjs');
  const { KIND } = await src('layout/format.js'); const { LaneGraph } = await src('laneGraph.js'); const { Vehicles } = await src('vehicles.js'); const THREE = await import('three');
  const dem = demGround([P + '/lowerman.json', P + '/wahts.json'], w.real.meta), L = w.layout, R = w.net.roads;
  const areas = { lowerman: [-12 * 500, 24 * 500, -9 * 500, 27 * 500], wahts: [-18 * 500, -9 * 500, -15 * 500, -6 * 500] };
  const G = new LaneGraph(w.net, Math.random); G.surf = (x, z) => L.placeY(x, z);
  const byRoad = new Map(); for (const ln of G.lanes) (byRoad.get(ln.piece.rd) || byRoad.set(ln.piece.rd, []).get(ln.piece.rd)).push(ln);
  const V = { world: w }, o = new THREE.Vector3(), dir = new THREE.Vector3(), out = {};
  for (const [an, [x0, z0, x1, z1]] of Object.entries(areas)) {
    const rows = []; const inA = (p) => p.x > x0 + 20 && p.x < x1 - 20 && p.z > z0 + 20 && p.z < z1 - 20;
    R.forEach((rd) => { if (rd.kind === 'rail' || rd.minor || !['street', 'main', 'highway'].includes(rd.kind)) return; const P2 = rd.pts;
      for (let i = 0; i + 1 < P2.length; i++) { const a = P2[i], b = P2[i + 1]; if (!inA(a)) continue; const l = Math.hypot(b.x - a.x, b.z - a.z); if (l < 0.5) continue; const ux = (b.x - a.x) / l, uz = (b.z - a.z) / l, hw = rd.width / 2, e = Math.max(1, hw - 0.4);
        const tube = rd.tube?.[i] && rd.tube?.[i + 1], br = rd.bridge?.[i] && rd.bridge?.[i + 1];
        for (let s = 5; s < l; s += 10) { const x = a.x + ux * s, z = a.z + uz * s, roadY = a.y + (b.y - a.y) * s / l, r = { cls: rd.kind, st: tube ? 'tunnel' : br ? 'elevated' : 'grade', x, z };
          if (!tube && !br) { const hl = L.heightAt(x - uz * e, z + ux * e), hr = L.heightAt(x + uz * e, z - ux * e), hc = L.heightAt(x, z), kl = L.kindAt(x - uz * e, z + ux * e), kr = L.kindAt(x + uz * e, z - ux * e);
            if (kl === KIND.tarmac && kr === KIND.tarmac && hl === hl && hr === hr) r.cs = Math.abs(hl - hr) / (2 * e);
            const tl = dem(x - uz * e, z + ux * e), tr = dem(x + uz * e, z - ux * e), tc = dem(x, z); if (tl != null && tr != null) r.cst = Math.abs(tl - tr) / (2 * e); if (tc != null && hc === hc && L.kindAt(x, z) === KIND.tarmac) r.dz = hc - tc;
            for (const sd of [1, -1]) { const ox = -uz * sd, oz = ux * sd; for (const d of [hw + 0.8, hw + 1.5]) { if (L.kindAt(x + ox * d, z + oz * d) === KIND.pave) { const hp = L.heightAt(x + ox * d, z + oz * d), he = L.heightAt(x + ox * e, z + oz * e); if (hp === hp && he === he) (r.kerb ||= []).push(hp - he); break; } } } }
          const ln = (byRoad.get(rd) || []).find((q) => q.piece.a <= i && i < q.piece.b); if (ln) { G.ensure(ln); let best = 1e9, bs = 0; for (let k = 0; k + 1 < ln.pts.length; k++) { const p = ln.pts[k], q = ln.pts[k + 1], dx = q.x - p.x, dz = q.z - p.z, l2 = dx * dx + dz * dz || 1; let u = ((x - p.x) * dx + (z - p.z) * dz) / l2; u = Math.max(0, Math.min(1, u)); const dd = (p.x + dx * u - x) ** 2 + (p.z + dz * u - z) ** 2; if (dd < best) { best = dd; bs = ln.len[k] + u * (ln.len[k + 1] - ln.len[k]); } }
            Vehicles.prototype.pathPoint.call(V, ln, bs, o, dir, null, false); const deck = tube ? roadY : (w.groundAt(o.x, o.z, roadY + 2.5)?.h ?? NaN); r.traffic = o.y - 0.02 - deck; }
          rows.push(r); } } });
    out[an] = rows;
  }
  writeFileSync(P + '/area-' + (globalThis.process?.env?.TAG || 'x') + '.json', JSON.stringify(out));
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length]));
};
