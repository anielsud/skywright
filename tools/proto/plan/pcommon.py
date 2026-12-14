"""Stage 4 (plan shape): shared paths, constants and geometry helpers. See README.md."""
import json, math, os, sys
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'city'))
import city  # noqa: E402  (read-only: never edited from here)

CITY = Path.home() / '.cache/skywright-real/nyc/planimetric/city'
OUT = CITY / 'plan'
SNAP = Path(os.environ.get('PLAN_SNAPSHOT', str(OUT / 'snapshot')))
TILE = 2000.0
MARGIN = 60.0
STEP = 2.5           # station spacing, m
H = 40.0             # cross-section half length, m
OFF_TOL = 3.0        # line may sit this far outside the roadbed
PAR_COS = math.cos(math.radians(30))
LANE_MIN, LANE_MAX = 2.6, 4.6
PARK_W = 2.4
BIKE_W = {'conventional': 1.5, 'buffered': 2.1, 'protected': 3.0}
NOMINAL_LANE = 3.3
BIKE_LANE = {'Conventional': 'conventional', 'Conventional Buffered': 'buffered', 'Curbside': 'conventional',
             'Curbside Buffered': 'buffered', 'Protected': 'protected'}
LEVELS = {'ground': 0, 'under': 1, 'deck': 2, 'tunnel': 3}
STATE = {'measured': 0, 'junction': 1, 'no_roadbed': 2, 'structure': 3, 'off_line': 4}
SRC = {'roadbed': 0, 'roadbed_shared': 1, 'cscl_width': 2, 'class_rule': 3, 'interpolated': 4}
SHARE = {'none': 0, 'opposite': 1, 'added_lane': 2, 'parallel': 3}
NO_PARK = {'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link'}
# flags (bit field on stations)
F_SPIKE, F_SHARED_LINE_OUT, F_ON_MEDIAN, F_OPEN_L, F_OPEN_R, F_TWO_CW = 1, 2, 4, 8, 16, 32
# why a station's placed lanes differ from its stretch's tagged ones (bit field, stations.npz `why`; README "Lane policy")
WHY = {1: 'parking dropped right (lanes < 2.6 m)', 2: 'parking dropped left (lanes < 2.6 m)',
       4: 'travel lane dropped forward (lanes < 2.6 m)', 8: 'travel lane dropped backward (lanes < 2.6 m)',
       16: 'parking added right (lanes > 4.6 m)', 32: 'parking added left (lanes > 4.6 m)', 64: 'travel lanes added (rule count)',
       128: 'short pinch (< 30 m): lanes kept, narrow', 256: 'painted margin (lanes > 4.6 m)',
       512: 'narrow at the minimum (one lane per direction, no parking)'}


def tile_of(x, z):
    return np.floor(np.asarray(x) / TILE).astype(int), np.floor(np.asarray(z) / TILE).astype(int)


def tile_box(i, j, m=MARGIN):
    return (i * TILE - m, j * TILE - m, (i + 1) * TILE + m, (j + 1) * TILE + m)


def polys(layer, bbox, keep=None):
    """[(shapely polygon, props)] of a polygon layer, made valid; keep(props) filters"""
    import shapely
    from shapely.geometry import Polygon
    out = []
    for f in city.layer(layer, bbox):
        if keep is not None and not keep(f['props']): continue
        for k, rs in f['geom']:
            if k != 'poly' or len(rs[0]) < 3: continue
            p = Polygon(rs[0], [r for r in rs[1:] if len(r) >= 3])
            if not p.is_valid:
                p = shapely.make_valid(p)
                parts = [q for q in shapely.get_parts(p) if q.geom_type == 'Polygon' and q.area > 0]
                p = parts[0] if len(parts) == 1 else shapely.MultiPolygon(parts) if parts else None
                if p is None: continue
            if not p.is_empty: out.append((p, f['props'], f['fid']))
    return out


def lines(layer, bbox, keep=None):
    """[(N,2) array, props, fid] of a line layer"""
    out = []
    for f in city.layer(layer, bbox):
        if keep is not None and not keep(f['props']): continue
        for k, rs in f['geom']:
            if k == 'line' and len(rs[0]) >= 2: out.append((rs[0], f['props'], f['fid']))
    return out


def boundary_segments(g):
    """(M,4) segments x0 z0 x1 z1 of a (multi)polygon's rings"""
    import shapely
    if g.is_empty: return np.zeros((0, 4))
    b = shapely.get_parts(g.boundary)
    c, idx = shapely.get_coordinates(b, return_index=True)
    same = idx[1:] == idx[:-1]
    return np.concatenate([c[:-1][same], c[1:][same]], 1)


def polyline_segments(arrs):
    """list of (N,2) -> (M,4) segments and the source index of each"""
    segs, src = [], []
    for k, a in enumerate(arrs):
        if len(a) < 2: continue
        segs.append(np.concatenate([a[:-1], a[1:]], 1)); src.append(np.full(len(a) - 1, k))
    if not segs: return np.zeros((0, 4)), np.zeros(0, int)
    return np.concatenate(segs), np.concatenate(src)


def section_hits(px, pz, nx, nz, segs, half=H, chunk=20000):
    """intersections of station cross-sections p + n t (t in [-half, half]) with segments.
    Returns station index, segment index, t, u (position along the segment 0..1)."""
    import shapely
    if len(segs) == 0 or len(px) == 0:
        e = np.zeros(0, int); return e, e, np.zeros(0), np.zeros(0)
    tree = shapely.STRtree(shapely.linestrings(segs.reshape(-1, 2, 2)))
    I, J, T, U = [], [], [], []
    for c0 in range(0, len(px), chunk):
        sl = slice(c0, c0 + chunk)
        a = np.stack([px[sl] - nx[sl] * half, pz[sl] - nz[sl] * half, px[sl] + nx[sl] * half, pz[sl] + nz[sl] * half], 1)
        q = tree.query(shapely.linestrings(a.reshape(-1, 2, 2)))
        if q.shape[1] == 0: continue
        i, j = q[0], q[1]
        ox, oz = px[sl][i], pz[sl][i]; dx, dz = nx[sl][i], nz[sl][i]
        sx, sz = segs[j, 0], segs[j, 1]; ex, ez = segs[j, 2] - sx, segs[j, 3] - sz
        den = dx * ez - dz * ex
        ok = np.abs(den) > 1e-9
        den = np.where(ok, den, 1.0)
        wx, wz = sx - ox, sz - oz
        t = (wx * ez - wz * ex) / den
        u = (wx * dz - wz * dx) / den
        m = ok & (t >= -half) & (t <= half) & (u >= 0) & (u <= 1)
        I.append(i[m] + c0); J.append(j[m]); T.append(t[m]); U.append(u[m])
    if not I:
        e = np.zeros(0, int); return e, e, np.zeros(0), np.zeros(0)
    return np.concatenate(I), np.concatenate(J), np.concatenate(T), np.concatenate(U)


def sorted_hits(n, I, T):
    """group hits per station sorted by t: returns (order, start, end) with start/end per station"""
    o = np.lexsort((T, I)); Is = I[o]
    start = np.searchsorted(Is, np.arange(n), 'left'); end = np.searchsorted(Is, np.arange(n), 'right')
    return o, start, end


def pick(arr, k, start, end):
    """arr[k] where start <= k < end, else NaN"""
    ok = (k >= start) & (k < end)
    out = np.full(len(k), np.nan)
    out[ok] = arr[k[ok]]
    return out


def load_json(p):
    return json.loads(Path(p).read_text())


def dump_json(obj, p, indent=None):
    p = Path(p); tmp = p.with_suffix(p.suffix + '.tmp')
    tmp.write_text(json.dumps(obj, indent=indent, separators=(',', ':') if indent is None else None))
    tmp.rename(p)


def savez(p, **kw):
    p = Path(p); tmp = p.with_name(p.stem + '.tmp.npz')
    np.savez_compressed(tmp, **kw); tmp.rename(p)


def runmed3(v):
    o = v.copy()
    a = np.stack([np.r_[v[:1], v[:-1]], v, np.r_[v[1:], v[-1:]]])
    with np.errstate(all='ignore'):
        m = np.nanmedian(a, 0) if np.isfinite(a).any() else o
    return m
