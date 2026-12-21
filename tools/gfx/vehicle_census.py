#!/usr/bin/env python3
"""What the stock vehicles' materials actually use (#642 vehicle lean): per vehicle, in the hangar (every mesh by itself,
Classic at Low), each mesh's material features, the livery's layers and each skin's mask (which layers can touch it),
and the triangle split a per-vertex paint bake would make: a triangle no layer edge crosses is one paint colour all
over (its corners' colour is exact), the others ("edge" triangles) need the livery per pixel.

  python3 tools/gfx/vehicle_sweep.py --keep                    (two warm Chromes; this tool uses the Classic one)
  python3 tools/gfx/vehicle_census.py --attach C:N:HTTP --out FILE.json [--only Kestrel]

A triangle is an edge triangle for a layer (conservative: a triangle called plain is one colour for sure) when its
corners differ in the layer's paint or box test, or when the layer's feature can sit inside it without a corner seeing
it: a decal whose rectangle overlaps the triangle's projected bounds, flames whose region overlaps them, a checker or a
repeating stripe smaller than the triangle. Areas are in square metres of the parts' rest pose (vehicle space).
"""
import argparse, asyncio, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hangar_shots import connect, HELPERS  # noqa: E402

CENSUS = r"""
window.__vc = async (name) => {
  const S = __sky, h = S.hangar, T = S.THREE, MM = await import('/src/materialMerge.js');
  await __hs.load(name);
  const g = h.designGroup; g.updateMatrixWorld(true);
  const inv = new T.Matrix4().copy(g.matrixWorld).invert(), m4 = new T.Matrix4(), v = new T.Vector3();
  const out = { name, meshes: 0, tris: 0, area: 0, feat: {}, featArea: {}, livery: null, skins: [] };
  const add = (k, a, n = 1) => { out.feat[k] = (out.feat[k] || 0) + n; out.featArea[k] = (out.featArea[k] || 0) + a; };
  let L0 = null;
  /* one layer's paint at a point (liveries.js LIV_GLSL with px = 0: hard edges), and a triangle test */
  const lay = (L, i) => { const d = L.data.image.data, r = (k) => [0, 1, 2, 3].map((c) => d[i * 24 + k * 4 + c]); return { t0: r(0), t1: r(1), A: r(2), B: r(3), bmin: r(4), bmax: r(5) }; };
  const Q = (l, P) => ((l.t0[1] | 0) & 1 ? [Math.abs(P[0]), P[1], P[2]] : P);
  const inBox = (l, q) => q.every((x, k) => x >= l.bmin[k] && x <= l.bmax[k]);
  const hash = (n) => { const x = Math.sin(n * 91.345 + 7.13) * 43758.5453; return x - Math.floor(x); };
  function paint(l, P, N) { /* [a, key]: coverage and a colour key (checker cell parity) */
    const q = Q(l, P); if (!inBox(l, q)) return [0, 0];
    const type = Math.round(l.t0[0]), proj = Math.round(l.t0[2]), A = l.A, B = l.B;
    let uv = proj === 0 ? [q[2], q[1]] : proj === 1 ? [q[0], q[2]] : [q[0], q[1]];
    if (type === 1) { let vv = q[0] * A[0] + q[1] * A[1] + q[2] * A[2] + A[3] + l.t0[3] * Math.sin(q[2] * l.t0[2]); if (B[2] > 0) vv -= B[2] * Math.floor(vv / B[2]); return [vv >= B[0] && vv <= B[1] ? 1 : 0, 0]; }
    if (type === 2) { if (proj === 3) uv = [q[2], Math.atan2(q[0], q[1] - B[3]) * A[3]]; const c = Math.floor((uv[0] - A[1]) / A[0]) + Math.floor((uv[1] - A[2]) / A[0]); return [1, ((c % 2) + 2) % 2]; }
    if (type === 3) { const u = (q[2] - A[0]) / A[1], w = proj === 0 ? (q[1] - A[2]) / A[3] : q[0] / A[3]; return [u > -0.02 && u < 1 && Math.abs(w) < 1.15 ? 0.5 : 0, 0]; }
    if (type === 4) { const face = Math.abs(proj === 0 ? N[0] : proj === 1 ? N[1] : N[2]); return [face > 0.15 ? 0.5 : 0, 0]; }
    return [0, 0];
  }
  function edgeOf(l, P3, N) { /* true: the layer's paint changes inside the triangle */
    const p = P3.map((P) => paint(l, P, N)); if (p.some((x) => x[0] !== p[0][0] || x[1] !== p[0][1])) return true;
    const type = Math.round(l.t0[0]), proj = Math.round(l.t0[2]), A = l.A, B = l.B, q = P3.map((P) => Q(l, P));
    const lo = [0, 1, 2].map((k) => Math.min(...q.map((x) => x[k]))), hi = [0, 1, 2].map((k) => Math.max(...q.map((x) => x[k])));
    const boxHit = [0, 1, 2].every((k) => hi[k] >= l.bmin[k] && lo[k] <= l.bmax[k]); if (!boxHit) return false;
    if (q.some((x) => !inBox(l, x))) return true; /* (the box's own edge crosses it) */
    const ext = Math.max(...[0, 1, 2].map((k) => hi[k] - lo[k]));
    if (type === 1) { if (B[2] > 0 && ext * Math.hypot(A[0], A[1], A[2]) >= B[2] * 0.5) return true; const vv = q.map((x) => x[0] * A[0] + x[1] * A[1] + x[2] * A[2] + A[3]); const a = Math.min(...vv) - Math.abs(l.t0[3]), b = Math.max(...vv) + Math.abs(l.t0[3]); return (a <= B[0] && b >= B[0]) || (a <= B[1] && b >= B[1]); }
    if (type === 2) return ext >= A[0] * 0.5 || proj === 3;
    if (type === 3) { const u0 = (lo[2] - A[0]) / A[1], u1 = (hi[2] - A[0]) / A[1]; const w0 = proj === 0 ? (lo[1] - A[2]) / A[3] : lo[0] / A[3], w1 = proj === 0 ? (hi[1] - A[2]) / A[3] : hi[0] / A[3]; return u1 > -0.02 && u0 < 1 && w1 > -1.15 && w0 < 1.15; }
    if (type === 4) { const face = Math.abs(proj === 0 ? N[0] : proj === 1 ? N[1] : N[2]); if (face <= 0.15) return false;
      const ax = proj === 0 ? [2, 1] : proj === 1 ? [0, 2] : [0, 1], c = [A[0], A[1]], hs = [A[2] / 2, A[3] / 2];
      const lo2 = ax.map((k) => lo[k]), hi2 = ax.map((k) => hi[k]); return hi2[0] >= c[0] - hs[0] && lo2[0] <= c[0] + hs[0] && hi2[1] >= c[1] - hs[1] && lo2[1] <= c[1] + hs[1]; }
    return false;
  }
  const KIND = ['', 'band', 'checker', 'flames', 'decal'];
  g.traverse((o) => {
    if (!o.isMesh || !o.visible) return; let vis = true; for (let p = o; p; p = p.parent) if (!p.visible) vis = false; if (!vis) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material, geo = o.geometry, pos = geo.attributes.position; if (!pos) return;
    m4.multiplyMatrices(inv, o.matrixWorld);
    const idx = geo.index, nt = idx ? idx.count / 3 : pos.count / 3, P = (i) => v.fromBufferAttribute(pos, i).applyMatrix4(m4).toArray();
    let area = 0; const tri = [];
    for (let t = 0; t < nt; t++) { const ia = [0, 1, 2].map((k) => (idx ? idx.getX(t * 3 + k) : t * 3 + k)), p = ia.map(P);
      const e1 = [0, 1, 2].map((k) => p[1][k] - p[0][k]), e2 = [0, 1, 2].map((k) => p[2][k] - p[0][k]);
      const c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], a = Math.hypot(...c) / 2; area += a; tri.push([ia, a, c.map((x) => x / (2 * a || 1))]); }
    out.meshes++; out.tris += nt; out.area += area;
    const liv = MM.LIVERY.get(m), skin = /uGrime|grime/.test(String(m.onBeforeCompile)) || !!m.userData?.grime;
    const f = [];
    if (m.transparent) f.push(/canopy|glass/i.test(m.name + String(m.onBeforeCompile)) || (m.opacity < 1 && m.isMeshPhysicalMaterial) ? 'glass/blended' : 'blended');
    if (m.isMeshBasicMaterial) f.push('basic (unlit)');
    if (m.map) f.push('map'); if (m.bumpMap) f.push('bumpMap'); if (m.roughnessMap) f.push('roughnessMap'); if (m.aoMap) f.push('aoMap'); if (m.emissiveMap) f.push('emissiveMap'); if (m.alphaMap) f.push('alphaMap'); if (m.metalnessMap) f.push('metalnessMap'); if (m.normalMap) f.push('normalMap');
    if ((m.metalness ?? 0) >= 0.5) f.push('metal >= 0.5'); if (m.clearcoat > 0) f.push('clearcoat'); if (m.sheen > 0) f.push('sheen');
    if (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) * (m.emissiveIntensity ?? 1) > 0.01) f.push('emissive colour');
    if (geo.attributes.color) f.push('vertex colours'); if (geo.attributes.pvRM) f.push('per-vertex roughness/metal'); if (geo.attributes.cabin || geo.attributes.cabinLight) f.push('cabin light');
    if (skin) f.push('grime (skin)'); if (liv) f.push('livery');
    if (!f.length) f.push('plain (colour + lighting only)');
    for (const k of f) add(k, area);
    if (!f.some((k) => /map|livery|grime|vertex|glass|blended|basic|sheen|cabin|emissive/.test(k))) add('ONLY colour + roughness/metal/clearcoat', area);
    if (liv) {
      const L = liv.L; L0 ||= L; const lp = geo.attributes.livPos;
      const bits = []; for (let k = 0; k < L.n; k++) if (liv.mask & (1 << k)) bits.push(k);
      const ls = bits.map((k) => lay(L, k));
      let edgeA = 0, edgeN = 0; const perLayer = bits.map(() => 0);
      if (lp) for (const [ia, a, n] of tri) { const p3 = ia.map((i) => [lp.getX(i), lp.getY(i), lp.getZ(i)]); let any = false; ls.forEach((l, j) => { if (edgeOf(l, p3, n)) { any = true; perLayer[j] += a; } }); if (any) { edgeA += a; edgeN++; } }
      /* (the layers that ever paint a corner or an edge of this skin: the ones its program needs) */
      out.skins.push({ mesh: o.name || o.parent?.name || '', tris: nt, area: +area.toFixed(3), maskLayers: bits.length, kinds: bits.map((k) => KIND[Math.round(lay(L, k).t0[0])]),
        livPos: !!lp, edgeTris: edgeN, edgeArea: +edgeA.toFixed(3), layersTouching: perLayer.filter((x) => x > 0).length, perLayerEdgeArea: perLayer.map((x) => +x.toFixed(3)) });
    }
  });
  if (L0) out.livery = { layers: L0.n, kinds: Array.from({ length: L0.n }, (_, k) => KIND[Math.round(lay(L0, k).t0[0])]), art: L0.art?.image ? [L0.art.image.width, L0.art.image.height] : null };
  out.area = +out.area.toFixed(2); for (const k in out.featArea) out.featArea[k] = +out.featArea[k].toFixed(2);
  return out;
};
1
"""


async def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--attach', required=True); ap.add_argument('--out', required=True); ap.add_argument('--only', default='')
    a = ap.parse_args()
    cc = int(a.attach.split(':')[0]); C = await connect(cc)
    await C.js(HELPERS); await C.js(CENSUS)
    names = [n for n in a.only.split(',') if n] or await C.js('__sky.presets.map((p) => p.name)')
    res = []
    for n in names:
        r = await C.js(f'__vc({json.dumps(n)})', timeout=240)
        res.append(r)
        liv = r['livery']; sk = r['skins']
        la = sum(s['area'] for s in sk); ea = sum(s['edgeArea'] for s in sk)
        print(f"{n:22s} meshes {r['meshes']:4d} tris {r['tris']:7d} area {r['area']:7.1f}  livery {liv['layers'] if liv else 0:2d} {','.join(liv['kinds']) if liv else '':40s}"
              f" skins {len(sk):3d} liv area {la:6.1f} edge {100 * ea / la if la else 0:5.1f}%  mask max {max([s['maskLayers'] for s in sk] or [0])} touching max {max([s['layersTouching'] for s in sk] or [0])}", flush=True)
        json.dump(res, open(a.out, 'w'), indent=1)


if __name__ == '__main__':
    asyncio.run(main())
