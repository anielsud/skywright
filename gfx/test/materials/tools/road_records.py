#!/usr/bin/env python3
"""Road records from today's data (#642 roads, test tooling only: src/ is not touched).

The game's street shader (layoutRoad|true, src/layout/runtime.js roadMat) reads ten per-vertex vec4 aM0..aM9
(src/layout/mesh.js rib.mark, MARK_K = 4 lines x MARK_S = 8 floats + 4 x 2 stretch ends):
    per line i (o = 8 i):  m[o] u (along)  m[o+1] v (across)  m[o+2..o+5] dj0..dj3 (past each of 4 mouths)
                           m[o+6] hw (0: no line)  m[o+7] lane bits
    m[32 + 2 i], m[33 + 2 i]  lo, hi (the line's stretch along it)
This tool takes every carriageway triangle of the exported snapshot, checks which values are constant over it
(hw, lane, lo, hi) and fits the others as straight-line functions of world x, z from its three corners. A line
becomes (cu, cv, dx, dz): u = cu + dx x + dz z, v = cv - dz x + dx z (a unit direction and its left normal); a
mouth (gx, gz, c): dj = c + gx x + gz z (a unit gradient, or 0 for the constant 99 of "no mouth"). It then checks
the fit against every corner that uses the same record (the worst residual is reported) and deduplicates.

RECORD LAYOUT (RGBA32F, 20 texels per record, RECORDS_PER_ROW records per row):
    t[i]          K_i = (hw, lane, lo, hi)       line i's constants (hw 0: no line)
    t[4 + i]      L_i = (cu, cv, dx, dz)         line i's frame
    t[8 + 3 i ..] mouths of line i: (g0x, g0z, c0, g1x) (g1z, c1, g2x, g2z) (c2, g3x, g3z, c3)
Two tables per mesh:
    full     the data as the game has it (4 line slots, 4 mouths each), for candidates a and b
    reduced  exact build-side simplifications, for candidates c and d:
             - lines that can never win anywhere in the triangle are dropped, the rest packed to the front in
               their order (the shader takes the first of equal scores, so order is kept);
             - a line whose nearest mouth is the same one everywhere in the triangle keeps only that mouth (in
               slot 0) and gets lane bit 512 ("one mouth": the vertex stage evaluates it, the pixel reads none);
             - a stretch the whole triangle lies inside becomes (-1e9, 1e9).
Vertices: one per (game vertex, record): corners shared by triangles with different records are split, corners of
triangles with the same record stay welded (the welding rule the build side must keep).

  python3 gfx/test/materials/tools/road_records.py            (every pose in snapshot/: roads_<pose>.json + .bin.gz)
  python3 gfx/test/materials/tools/road_records.py --stats     (statistics only)
"""
import argparse, gzip, itertools, json, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SNAP = os.path.join(HERE, '..', 'snapshot')
TEX = 20                       # texels per record
RPR = 2048 // TEX              # records per row (102: 2040 texels, under the GLES 3.0 minimum width of 2048)
ZEBRA_IN, ZEBRA_OUT = 0.5, 3.5  # src/layout/mesh.js
BIG = 1e9
ONE_MOUTH = 512.0


def load_buffers(poses):
    bufs = {}
    for p in poses:
        r = json.load(open(os.path.join(SNAP, p + '.json')))
        b = gzip.decompress(open(os.path.join(SNAP, r['bin'] + '.gz'), 'rb').read())
        for e in r['buffers']: bufs[e['id']] = b[e['off']:e['off'] + e['bytes']]
    return bufs


def attr(bufs, b, n):
    if 'constant' in b: return np.tile(np.array(b['constant'][:4], np.float32), (n, 1))
    assert b['type'] == 5126, b
    a = np.frombuffer(bufs[b['buf']], np.float32)
    st = (b['stride'] or b['size'] * 4) // 4
    cnt = (len(a) - b['offset'] // 4 - b['size']) // st + 1
    return np.lib.stride_tricks.as_strided(a[b['offset'] // 4:], (cnt, b['size']), (st * 4, 4)).copy()


def fit(P, F):
    """affine fits f = c + gx x + gz z of every column of F (3 x k) from 3 corners P (3 x 2); None if degenerate"""
    A = np.c_[np.ones(3), P - P.mean(0)]
    if abs(np.linalg.det(A)) < 1e-9: return None
    s = np.linalg.solve(A, F)                       # rows: c (at the centroid), gx, gz
    s[0] -= P.mean(0) @ s[1:]                       # c at the origin
    return s


def tri_score_bounds(line, mouths, P):
    """(max over the triangle of the score with no zebra bonus, lower bound of the score anywhere in it) of a line:
    mScore's d = sqrt(v^2 + ex^2) - hw is convex in (x, z), so its maximum is at a corner; its minimum is at least
    max(min |v|, min ex) - hw. The zebra band's -1e4 can only lower it: where it can apply, the lower bound drops."""
    cu, cv, dx, dz, hw, lane, lo, hi = line
    u = cu + dx * P[:, 0] + dz * P[:, 1]; v = cv - dz * P[:, 0] + dx * P[:, 1]
    ex = np.maximum(0, np.maximum(lo - u, u - hi)); d = np.sqrt(v * v + ex * ex) - hw
    vmin = 0.0 if v.min() <= 0 <= v.max() else np.abs(v).min()
    exmin = max(0.0, lo - u.max(), u.min() - hi)
    lb = max(vmin, exmin) - hw
    bonus = False
    if lane >= 128 and int(lane // 64) % 2 == 1 and lb < 0:
        dj = np.array([[g[2] + g[0] * x + g[1] * z for (x, z) in P] for g in mouths])   # (mouths x corners)
        lo_dj = min(dj.min(), -np.abs(dj).max()) if (dj.min() < 0 < dj.max()) else dj.min()
        # mDj is one of the mouths' values: its range over the triangle lies within the mouths' joint range
        if lo_dj < ZEBRA_OUT and dj.max() > ZEBRA_IN: bonus = True
    return d.max(), (lb - 1e4 if bonus else lb)


def dominant_mouth(mouths, P):
    """the index of a mouth whose |dj| is the least everywhere in the triangle (exact: (f_k - f_j)(f_k + f_j) >= 0
    with both factors of one sign at all three corners, so over the whole triangle), else None"""
    F = np.array([[g[2] + g[0] * x + g[1] * z for (x, z) in P] for g in mouths])
    for j in range(len(mouths)):
        ok = True
        for k in range(len(mouths)):
            if k == j or mouths[k] == mouths[j]: continue
            a, b = F[k] - F[j], F[k] + F[j]
            if not ((a >= 0).all() and (b >= 0).all() or (a <= 0).all() and (b <= 0).all()): ok = False; break
        if ok: return j
    return None


class Clusters:
    """affine functions of world x, z shared by many triangles, found by prediction: a triangle's fit joins the first
    cluster (in its coarse cell or a neighbour) whose function matches its corners within TOL, then every cluster is
    refitted by least squares over all its corners. kind 'line': (u, v) = (cu + dx x + dz z, cv - dz x + dx z);
    kind 'mouth': dj = c + gx x + gz z."""
    TOL = 1e-3

    def __init__(self, kind): self.kind, self.cells, self.params, self.items, self.assign = kind, {}, [], [], []

    def eval(self, q, P):
        p = self.params[q]
        if self.kind == 'line': cu, cv, dx, dz = p; return np.c_[cu + dx * P[:, 0] + dz * P[:, 1], cv - dz * P[:, 0] + dx * P[:, 1]]
        c, gx, gz = p; return (c + gx * P[:, 0] + gz * P[:, 1])[:, None]

    def cell(self, p):
        if self.kind == 'line': cu, cv, dx, dz = p; return (round(dx * 200), round(dz * 200), round(cv / 2), round(cu / 2))
        c, gx, gz = p; return (round(gx * 200), round(gz * 200), round(c / 2))

    def place(self, j, skip=None):
        est, P, F = self.items[j]; k = self.cell(est)
        for dk in itertools.product((0, -1, 1), repeat=len(k)):
            for q in self.cells.get(tuple(a + b for a, b in zip(k, dk)), ()):
                if q != skip and np.abs(self.eval(q, P) - F).max() < self.TOL: return q
        q = len(self.params); self.params.append(est); self.cells.setdefault(k, []).append(q); return q

    def add(self, est, P, F):
        """est: the triangle's own fit; P corners (3 x 2); F the corners' values (3 x 2 or 3 x 1): an item id"""
        self.items.append((est, P, F)); self.assign.append(self.place(len(self.items) - 1)); return len(self.items) - 1

    def finish(self):
        """refit every cluster over its corners; items its refit misses by more than TOL move (or start their own)"""
        for _ in range(8):
            self.refit(); moved = 0
            for j, (est, P, F) in enumerate(self.items):
                if np.abs(self.eval(self.assign[j], P) - F).max() >= self.TOL: self.assign[j] = self.place(j, skip=self.assign[j]); moved += 1
            if not moved: break
        self.refit()
        used = sorted(set(self.assign)); self.used = len(used)

    def refit(self):
        groups = {}
        for j, q in enumerate(self.assign): groups.setdefault(q, []).append(j)
        for q, J in groups.items():
            P = np.concatenate([self.items[j][1] for j in J]); F = np.concatenate([self.items[j][2] for j in J]); o = P.mean(0); X = P - o
            if self.kind == 'line':      # u = a + dx X + dz Z, v = b - dz X + dx Z: linear in (a, b, dx, dz)
                n = len(X); A = np.zeros((2 * n, 4)); y = np.r_[F[:, 0], F[:, 1]]
                A[:n, 0] = 1; A[:n, 2] = X[:, 0]; A[:n, 3] = X[:, 1]; A[n:, 1] = 1; A[n:, 2] = X[:, 1]; A[n:, 3] = -X[:, 0]
                a, b, dx, dz = np.linalg.lstsq(A, y, rcond=None)[0]; l = np.hypot(dx, dz); dx, dz = dx / l, dz / l
                a = np.mean(F[:, 0] - dx * X[:, 0] - dz * X[:, 1]); b = np.mean(F[:, 1] + dz * X[:, 0] - dx * X[:, 1])
                self.params[q] = (a - dx * o[0] - dz * o[1], b + dz * o[0] - dx * o[1], dx, dz)
            else:
                A = np.c_[np.ones(len(X)), X]; c, gx, gz = np.linalg.lstsq(A, F[:, 0], rcond=None)[0]
                if np.hypot(gx, gz) < 1e-4: gx = gz = 0.0; c = float(F[:, 0].mean())
                self.params[q] = (c - gx * o[0] - gz * o[1], gx, gz)


def convert_draw(bufs, d, mesh):
    pos = attr(bufs, d['vao']['position'], 0); n_vert = len(pos)
    nrm = attr(bufs, d['vao']['normal'], n_vert)
    M = np.concatenate([attr(bufs, d['vao'][f'aM{k}'], n_vert)[:n_vert] for k in range(10)], 1).astype(np.float64)
    W = np.array(mesh['matrixWorld'], np.float64).reshape(4, 4).T
    wp = (np.c_[pos.astype(np.float64), np.ones(n_vert)] @ W.T)[:, :3]
    it = np.uint32 if d['indexType'] == 5125 else np.uint16
    ix = np.frombuffer(bufs[d['elem']], it)[d['offset'] // it().itemsize:][:d['count']].astype(np.int64).reshape(-1, 3)
    st = dict(tris=len(ix), verts=n_vert, constMaxDiff=0.0, degenerate=0, gradUnitErr=0.0, gradPerpErr=0.0, mouthGradErr=0.0,
              linesPerTri={}, linesPerTriReduced={}, mouthsDistinctPerLine={}, mouthReducible=0, mouthLines=0, stretchInside=0, activeLines=0)
    LC, MC = Clusters('line'), Clusters('mouth')
    raw = []                    # per triangle: per line slot None or (K, line cluster, [mouth clusters])
    for t, vs in enumerate(ix):
        P = wp[vs][:, [0, 2]]; V = M[vs]; lines = []
        for i in range(4):
            o = i * 8
            K = V[:, [o + 6, o + 7, 32 + 2 * i, 33 + 2 * i]]
            st['constMaxDiff'] = max(st['constMaxDiff'], float(np.abs(K - K[0]).max()))
            F = V[:, [o, o + 1, o + 2, o + 3, o + 4, o + 5]]
            if K[0][0] == 0 and K[0][1] == 0 and not F.any(): lines.append(None); continue
            s = fit(P, F)
            if s is None: st['degenerate'] += 1; lines.append(('degenerate', tuple(K[0]), F[0])); continue
            g = s[1:, 0]; gl = np.hypot(*g); dx, dz = g / gl
            st['gradUnitErr'] = max(st['gradUnitErr'], abs(gl - 1)); st['gradPerpErr'] = max(st['gradPerpErr'], float(np.abs(s[1:, 1] - [-dz, dx]).max()))
            est = (float(np.mean(F[:, 0] - dx * P[:, 0] - dz * P[:, 1])), float(np.mean(F[:, 1] + dz * P[:, 0] - dx * P[:, 1])), dx, dz)
            lq = LC.add(est, P, F[:, :2]); mq = []
            for k in range(4):
                gm = s[1:, 2 + k]; ml = np.hypot(*gm)
                if ml >= 1e-4: st['mouthGradErr'] = max(st['mouthGradErr'], abs(ml - 1))
                mq.append(MC.add((float(s[0, 2 + k]), float(gm[0]), float(gm[1])), P, F[:, 2 + k:3 + k]))
            lines.append((tuple(float(x) for x in K[0]), lq, tuple(mq)))
        raw.append(lines)
    LC.finish(); MC.finish()
    full, red = [], []
    for t, vs in enumerate(ix):
        P = wp[vs][:, [0, 2]]; lines = []
        for l in raw[t]:
            if l is None: lines.append(None); continue
            if l[0] == 'degenerate':  # (no pixels: a constant line at its first corner's values, along +x)
                K, F0 = l[1], l[2]; lines.append(((F0[0], F0[1], 1.0, 0.0) + tuple(K), ((0.0, 0.0, F0[2]),) * 1 + tuple((0.0, 0.0, F0[2 + k]) for k in range(1, 4)))); continue
            K, lq, mq = l
            lq = LC.assign[lq]; mq = [MC.assign[m] for m in mq]
            lines.append((tuple(LC.params[lq]) + K, tuple(tuple(float(x) for x in (MC.params[m][1], MC.params[m][2], MC.params[m][0])) for m in mq)))
        full.append(tuple(lines))
        act = [l for l in lines if l is not None and l[0][4] > 0]
        st['activeLines'] += len(act)
        st['linesPerTri'][len(act)] = st['linesPerTri'].get(len(act), 0) + 1
        # ---- the reduced record ----
        keep = act
        if len(act) > 1 and not any(l[0][5] >= 256 for l in act):
            b = [tri_score_bounds(l[0], l[1], P) for l in act]
            for j in range(len(act)):
                if all(b[j][0] < b[k][1] - 1e-3 for k in range(len(act)) if k != j): keep = [act[j]]; break
        st['linesPerTriReduced'][len(keep)] = st['linesPerTriReduced'].get(len(keep), 0) + 1
        rl = []
        for (ln, mouths) in keep:
            ln = list(ln); dm = sorted(set(mouths)); st['mouthsDistinctPerLine'][len(dm)] = st['mouthsDistinctPerLine'].get(len(dm), 0) + 1
            st['mouthLines'] += 1
            if ln[5] < 256:
                u = ln[0] + ln[2] * P[:, 0] + ln[3] * P[:, 1]
                if u.min() >= ln[6] and u.max() <= ln[7]: ln[6], ln[7] = -BIG, BIG; st['stretchInside'] += 1
            j = dominant_mouth(mouths, P)
            if j is not None:
                st['mouthReducible'] += 1; ln[5] += ONE_MOUTH; mouths = (mouths[j],) * 4
            rl.append((tuple(ln), tuple(mouths)))
        red.append(tuple(rl))
        # per-pixel record reads of forms c and d over this triangle, weighted by its ground area (a stand-in for pixels)
        e1 = P[1] - P[0]; e2 = P[2] - P[0]; area = abs(e1[0] * e2[1] - e1[1] * e2[0]) / 2
        nl = len(rl); one = sum(1 for l in rl if l[0][5] >= ONE_MOUTH)
        rc = nl + 3 * (nl - one); rd = 0 if (0 < nl <= 2 and one == nl) else rc
        for k, v in (('readsC', rc), ('readsD', rd)): st.setdefault(k, {}); st[k][v] = st[k].get(v, 0) + area
        st['area'] = st.get('area', 0) + area
    st['lineClusters'] = LC.used; st['mouthClusters'] = MC.used
    return wp, pos, nrm, ix, M, full, red, st


def pack(records, compact):
    """records (tuples) -> RGBA32F table, RPR records per row, TEX texels each"""
    n = len(records); rows = max(1, -(-n // RPR)); w = min(max(n, 1), RPR) * TEX
    T = np.zeros((rows, w, 4), np.float32)
    for r, rec in enumerate(records):
        lines = [l for l in rec if l is not None] if compact else list(rec)
        y, x0 = r // RPR, (r % RPR) * TEX
        for i, l in enumerate(lines):
            if l is None: continue
            (cu, cv, dx, dz, hw, lane, lo, hi), mouths = l
            T[y, x0 + i] = (hw, lane, lo, hi); T[y, x0 + 4 + i] = (cu, cv, dx, dz)
            flat = [c for m in mouths for c in m]
            for q in range(3): T[y, x0 + 8 + 3 * i + q] = flat[4 * q:4 * q + 4]
        if not compact:
            for i, l in enumerate(lines):           # (an empty slot: its mouths' constant 0, as the game's zeros)
                pass
    return T


def build(wp, pos, nrm, ix, trirec):
    """records deduplicated; vertices one per (game vertex, record)"""
    rid, recs = {}, []
    tri_r = []
    for rec in trirec:
        if rec not in rid: rid[rec] = len(recs); recs.append(rec)
        tri_r.append(rid[rec])
    vmap, src, rv = {}, [], []
    out = np.zeros_like(ix)
    for t, vs in enumerate(ix):
        for c, v in enumerate(vs):
            k = (int(v), tri_r[t])
            if k not in vmap: vmap[k] = len(src); src.append(int(v)); rv.append(tri_r[t])
            out[t, c] = vmap[k]
    src = np.array(src)
    return recs, out.astype(np.uint32), pos[src], nrm[src], np.array(rv, np.float32), src


def predict(rec, P, compact):
    """the 40 floats at points P (n x 2) from a record, as the game's aM layout (float64)"""
    out = np.zeros((len(P), 40))
    lines = [l for l in rec if l is not None] if compact else list(rec)
    for i, l in enumerate(lines):
        if l is None: continue
        (cu, cv, dx, dz, hw, lane, lo, hi), mouths = l
        o = 8 * i
        out[:, o] = cu + dx * P[:, 0] + dz * P[:, 1]; out[:, o + 1] = cv - dz * P[:, 0] + dx * P[:, 1]
        for k in range(4): g = mouths[k]; out[:, o + 2 + k] = g[2] + g[0] * P[:, 0] + g[1] * P[:, 1]
        out[:, o + 6] = hw; out[:, o + 7] = lane; out[:, 32 + 2 * i] = lo; out[:, 33 + 2 * i] = hi
    return out


def main(a):
    idx = json.load(open(os.path.join(SNAP, 'index.json')))
    poses = idx['poses']; bufs = load_buffers(poses)
    seen = {}
    allstats = {}
    for p in poses:
        r = json.load(open(os.path.join(SNAP, p + '.json')))
        out = {'texelsPerRecord': TEX, 'recordsPerRow': RPR, 'draws': {}}; chunks = []; off = [0]
        def put(arr):
            b = np.ascontiguousarray(arr).tobytes(); at = off[0]; chunks.append(b); off[0] += len(b); return at
        for di, d in enumerate(r['draws']):
            if not d['family'].startswith('layoutRoad|true'): continue
            key = (d['elem'], d['offset'], d['count'], json.dumps(d['vao']['aM0']))
            if key not in seen:
                wp, pos, nrm, ix, M, full, red, st = convert_draw(bufs, d, r['meshes'][d['mesh']])
                res = {'stats': st}
                for name, trirec, compact in (('full', full, False), ('reduced', red, True)):
                    recs, ix2, pos2, nrm2, rv, src = build(wp, pos, nrm, ix, trirec)
                    T = pack(recs, compact)
                    # residual: every corner against its record (float64), and as float32 the shader would compute
                    worst, worst32 = 0.0, 0.0
                    if name == 'full':
                        P = wp[src][:, [0, 2]]
                        for q in range(len(recs)):
                            sel = np.where(rv == q)[0]
                            pr = predict(recs[q], P[sel], False); gm = M[src[sel]]
                            e = np.abs(pr - gm); worst = max(worst, float(e.max()))
                            for i in range(4): st['residualUV'] = max(st.get('residualUV', 0), float(e[:, 8 * i:8 * i + 2].max())); st['residualDJ'] = max(st.get('residualDJ', 0), float(e[:, 8 * i + 2:8 * i + 6].max()))
                            st['residualConst'] = max(st.get('residualConst', 0), float(e[:, [6, 7, 14, 15, 22, 23, 30, 31] + list(range(32, 40))].max()))
                            Tq = T[q // RPR, (q % RPR) * TEX:(q % RPR + 1) * TEX].astype(np.float32); P32 = P[sel].astype(np.float32)
                            for i in range(4):
                                cu, cv, dx, dz = Tq[4 + i]
                                u32 = cu + dx * P32[:, 0] + dz * P32[:, 1]; v32 = cv - dz * P32[:, 0] + dx * P32[:, 1]
                                act = Tq[i][0] > 0
                                if act: worst32 = max(worst32, float(np.abs(u32 - gm[:, 8 * i]).max()), float(np.abs(v32 - gm[:, 8 * i + 1]).max()))
                        st['residualMax'] = worst; st['residualMaxFloat32UV'] = worst32
                    lines = set(); mouths = set()
                    for rec in recs:
                        for l in rec:
                            if l is None: continue
                            lines.add(tuple(np.round(l[0][:4], 4))); mouths.update(tuple(np.round(m, 4)) for m in l[1])
                    res[name] = {'records': len(recs), 'verts': len(pos2), 'tex': [int(T.shape[1]), int(T.shape[0])], 'distinctLines': len(lines), 'distinctMouths': len(mouths),
                                 'arrays': (pos2.astype(np.float32), nrm2.astype(np.float32), rv, ix2, T)}
                seen[key] = res
            res = seen[key]
            e = {'mesh': d['mesh'], 'stats': res['stats']}
            for name in ('full', 'reduced'):
                pos2, nrm2, rv, ix2, T = res[name]['arrays']
                e[name] = {k: v for k, v in res[name].items() if k != 'arrays'}
                e[name].update(position=put(pos2), normal=put(nrm2), rid=put(rv), index=put(ix2), indexCount=int(ix2.size), table=put(T))
            out['draws'][str(di)] = e
            s = res['stats']
            print(f"{p} draw {di} mesh {d['mesh']}: {s['tris']} tris, {s['verts']} verts | full {res['full']['records']} records, {res['full']['distinctLines']} lines, {res['full']['distinctMouths']} mouths, {res['full']['verts']} verts, tex {res['full']['tex']} | reduced {res['reduced']['records']} records, {res['reduced']['verts']} verts, tex {res['reduced']['tex']}")
            print(f"   lines/tri {dict(sorted(s['linesPerTri'].items()))} -> reduced {dict(sorted(s['linesPerTriReduced'].items()))}; distinct mouths/line {dict(sorted(s['mouthsDistinctPerLine'].items()))}; one-mouth lines {s['mouthReducible']}/{s['mouthLines']}; stretch inside {s['stretchInside']}")
            ar = s['area']; fmt = lambda h: {k: float(round(100 * v / ar, 1)) for k, v in sorted(h.items())}
            print(f"   reads per pixel (% of carriageway area): form c {fmt(s['readsC'])}, form d {fmt(s['readsD'])}")
            print(f"   const max diff {s['constMaxDiff']:.3g}; |grad u|-1 {s['gradUnitErr']:.3g}; grad v vs perp {s['gradPerpErr']:.3g}; |grad dj|-1 {s['mouthGradErr']:.3g}; degenerate {s['degenerate']}; residual max {s.get('residualMax', 0):.3g} (u,v {s.get('residualUV', 0):.3g}, dj {s.get('residualDJ', 0):.3g}, const {s.get('residualConst', 0):.3g}; float32 u,v {s.get('residualMaxFloat32UV', 0):.3g})")
        if not a.stats:
            open(os.path.join(SNAP, f'roads_{p}.bin.gz'), 'wb').write(gzip.compress(b''.join(chunks), 6))
            json.dump(out, open(os.path.join(SNAP, f'roads_{p}.json'), 'w'), indent=0)
        allstats[p] = out


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--stats', action='store_true')
    main(ap.parse_args())
