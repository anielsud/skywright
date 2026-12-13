"""Stage browser dumps (SCHEMA.md): what each pipeline stage produced, written for tools/proto/stages/view.

Active only when STAGE_DUMP=<dir> is set (dir = tools/proto/stages/out/<AREA>). The pipeline scripts load this file by
path and call it at a few points: `keep`/`put`/`keep_add` copy a stage's intermediate state (never touching the
script's own objects), `write_*` turn a finished script's globals into layer files + a manifest part + a roads part
under <dir>/_parts. `python dump.py assemble <dir> <AREA>` merges the parts into manifest.json and roads.json.
Nothing here feeds back into the pipeline: every array handed in is copied, every geometry only read.
"""
import json, os, pickle, sys
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
DIR = Path(os.environ['STAGE_DUMP']) if os.environ.get('STAGE_DUMP') else None
KEEP = {}
STAGE_ORDER = {'s0-raw': 0, 's1-scan': 1, 's2-levels': 2, 's3-model': 3, 's4-build': 4, 's5-mesh': 5}

# ---------------------------------------------------------------- state copies (called from inside the scripts)
def _cp(v):
    if isinstance(v, np.ndarray): return v.copy()
    if isinstance(v, tuple): return tuple(_cp(x) for x in v)
    if isinstance(v, list): return [_cp(x) for x in v]
    return v
def keep(name, val): KEEP[name] = _cp(val)
def put(name, idx, val): KEEP.setdefault(name, {})[idx] = _cp(val)
def keep_add(name, val): KEEP.setdefault(name, []).append(_cp(val))

# ---------------------------------------------------------------- writing helpers
def R(a, nd=2):
    """rounded list, None where not finite"""
    a = np.round(np.asarray(a, float), nd)
    if a.size == 0 or np.isfinite(a).all(): return a.tolist()
    o = a.astype(object); o[~np.isfinite(a)] = None; return o.tolist()
def parts_dir():
    p = DIR / '_parts'; p.mkdir(parents=True, exist_ok=True); return p
def wjson(name, obj):
    p = DIR / name; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(json.dumps(obj, separators=(',', ':'), allow_nan=False)); return name
def stage(entry):
    (parts_dir() / f"stage_{STAGE_ORDER[entry['id']]}.json").write_text(json.dumps(entry, indent=1, allow_nan=False))
def roads_part(stage_id, roads, series=None, wseries=None, src=None):
    """roads: {road id: {s?, y: {sid: [...]}, w: {wid: {L, R}}, src?, deck?, bounds?, ...}} on that stage's own stations (s)"""
    (parts_dir() / f"roads_{STAGE_ORDER[stage_id]}.json").write_text(json.dumps({'stage': stage_id, 'roads': {str(k): v for k, v in roads.items()}, 'series': series or {}, 'wseries': wseries or {}, 'src': src or {}}, separators=(',', ':'), allow_nan=False))
def write_mesh(base, V, T, tricat=None, cats=None):
    """V: (n, 3) game x, y (up), z; T: (m, 3) vertex indices; tricat: (m,) category index"""
    V = np.asarray(V, np.float32); T = np.asarray(T, np.uint32)
    (DIR / f'{base}.f32').write_bytes(V.astype('<f4').tobytes()); (DIR / f'{base}.u32').write_bytes(T.astype('<u4').tobytes())
    h = {'nv': int(len(V)), 'nt': int(len(T)), 'v': f'{base}.f32', 't': f'{base}.u32'}
    if tricat is not None:
        (DIR / f'{base}.u8').write_bytes(np.asarray(tricat, np.uint8).tobytes()); h['tricat'] = f'{base}.u8'; h['cats'] = {str(k): v for k, v in cats.items()}
    return wjson(f'{base}.json', h)
def write_png(name, rgba):
    from PIL import Image
    Image.fromarray(np.ascontiguousarray(rgba, np.uint8), 'RGBA').save(DIR / name, optimize=True); return name
def ramp_rgba(v, lo, hi, cmap='viridis'):
    import matplotlib; c = matplotlib.colormaps[cmap]((np.clip((v - lo) / max(hi - lo, 1e-9), 0, 1)))
    out = (c * 255).astype(np.uint8); out[~np.isfinite(v)] = 0; return out
def hexc(rgb): return '#%02x%02x%02x' % tuple(int(round(255 * x)) for x in rgb[:3])
PALETTE = ['#4e9be6', '#e8743b', '#62c4b8', '#e2b84a', '#d46ad8', '#8bc34a', '#e0505a', '#a58bf0', '#f0a13c', '#5cc8d8', '#c8a27a', '#9aa4b0', '#ff8fb1', '#7fd18b', '#b0b6ff', '#d8d27a']
def cat_colors(names, fixed=None):
    fixed = fixed or {}; out = {}; i = 0
    for n in names:
        if n in fixed: out[n] = fixed[n]
        else: out[n] = PALETTE[i % len(PALETTE)]; i += 1
    return out
def poly_items(g, cat, pre, nd=2):
    """polys layer items from a shapely (multi)polygon"""
    import shapely
    out = []
    for i, p in enumerate(shapely.get_parts(g) if g is not None and not g.is_empty else []):
        if p.geom_type != 'Polygon' or p.is_empty: continue
        out.append({'id': f'{pre}{len(out)}', 'cat': cat, 'rings': [R(np.asarray(p.exterior.coords)[:, :2], nd)] + [R(np.asarray(r.coords)[:, :2], nd) for r in p.interiors]})
    return out
def station(Q):
    Q = np.asarray(Q, float); return np.r_[0.0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))] if len(Q) > 1 else np.zeros(len(Q))
def moves(d, mn):
    """count of samples a stage moved by more than mn, and p50/p95/max of those moves (m)"""
    d = np.abs(np.asarray(d, float)); d = d[np.isfinite(d)]; m = d[d > mn]
    return {'samples': int(len(d)), 'moved': int(len(m)), 'min_m': mn, 'p50': round(float(np.percentile(m, 50)), 3) if len(m) else None,
            'p95': round(float(np.percentile(m, 95)), 3) if len(m) else None, 'max': round(float(m.max()), 3) if len(m) else None}
def runs(b):
    i = np.flatnonzero(np.diff(np.r_[0, np.asarray(b, int), 0])); return list(zip(i[::2], i[1::2]))
SRC = {'measured': {'label': 'measured: within 5 cm of the scan level', 'color': '#4e9be6'},
       'smoothed': {'label': 'smoothed: measured, moved > 5 cm', 'color': '#62c4b8'},
       'overridden': {'label': 'overridden: measured, but the solve let the scan go (read as a drape)', 'color': '#ff8fb1'},
       'eased': {'label': 'eased: unmeasured, from its measured ends / joins', 'color': '#e2b84a'},
       'pinned': {'label': 'pinned: decided by corrections.json', 'color': '#d46ad8'},
       'clearance': {'label': 'clearance: held at the 5.2 m bound', 'color': '#e0505a'},
       'gradecap': {'label': 'gradecap: held at the 8% cap', 'color': '#a58bf0'},
       'junction': {'label': 'junction: moved > 5 cm to a higher-ranked road', 'color': '#f2f2f2'}}
TRICAT = {0: {'label': 'measured', 'color': '#4e9be6'}, 1: {'label': 'smoothed', 'color': '#62c4b8'}, 2: {'label': 'eased', 'color': '#e2b84a'},
          3: {'label': 'pinned', 'color': '#d46ad8'}, 4: {'label': 'invented', 'color': '#e8743b'}, 5: {'label': 'terrain', 'color': '#8a8f7a'},
          6: {'label': 'face (kerb, wall, barrier: vertical, by rule)', 'color': '#c9c9c9'}}

# ================================================================ s2-levels: rm29_coverage.py (RM29_LEVELS=measured)
ST_CAT = {'OK': 'measured', 'STEP': 'measured, step 0.3-1.5 m', 'JUMP': 'measured, kink / jump', 'NONE': 'not measured: no surface', 'OFF-LEVEL': 'not measured: surface at another level only'}
ST_COL = {'measured': '#4e9be6', 'measured, step 0.3-1.5 m': '#62c4b8', 'measured, kink / jump': '#8bc34a', 'not measured: no surface': '#e0505a', 'not measured: surface at another level only': '#e2b84a'}
def write_rm29(g):
    A, SAMP, META, WAYS = g['A'], g['SAMP'], g['META'], g['WAYS']
    WB = {w['id']: w for w in WAYS}; items, roads = [], {}
    for li, (name, cl, Q, own, st) in enumerate(SAMP):
        meas = np.array([x in ('OK', 'STEP', 'JUMP') for x in st]) & np.isfinite(own)
        items.append({'id': f'l{li}', 'road': li, 'name': f'{li}: {name}', 'xz': R(Q), 'y': R(own), 'cat': [ST_CAT[x] for x in st]})
        wids = list(dict.fromkeys(int(w_) for w_ in META[li]['wid'])) if META is not None and li < len(META) else []
        roads[li] = {'id': li, 'name': name, 'cls': cl, 'wids': wids, 's': R(station(Q)), 'xz': R(Q), 'y': {'scan': R(np.where(meas, own, np.nan))}, 'layer': [int(x) for x in META[li]['layer']] if META is not None else None}
    # which OSM ways went into which line (META: each sample's own way); a way in two lines is a bad chain
    inl = {}
    for li, mt in enumerate(META or []):
        for w_ in dict.fromkeys(int(x) for x in mt['wid']): inl.setdefault(w_, []).append(li)
    wi = []
    for w_, ls in inl.items():
        w = WB.get(w_)
        if w is None: continue
        cat = f'line {ls[0]}' if len(ls) == 1 else 'in 2+ lines (bad chain)'
        wi.append({'id': f'w{w_}', 'name': f"#{w_} {w['tags'].get('name') or w['tags'].get('ref') or ''} -> line {', '.join(map(str, ls))}", 'xz': R(np.c_[w['x'], w['z']]), 'cat': cat, 'lines': ls})
    cats_w = cat_colors(sorted({x['cat'] for x in wi}, key=lambda c: (c.startswith('in'), int(c.split()[1]) if c.startswith('line') else 0)), {'in 2+ lines (bad chain)': '#ff2d55'})
    wjson('s2_lines.json', {'items': items, 'cats': ST_COL, 'unit': 'm'})
    wjson('s2_ways.json', {'items': wi, 'cats': cats_w})
    allst = [x for _, _, _, _, st in SAMP for x in st]
    stage({'id': 's2-levels', 'title': 'Lines and levels (rm29)', 'script': 'roadmesh/rm29_coverage.py (RM29_LEVELS=measured)',
           'what': 'Chains the OSM road ways (not footways, paths, steps, cycleways) into lines - named roads by their name, unnamed ways where two meet end to end - samples each line every metre and reads its own level from the scan mesh (rm9): the cheapest path along the line that stays on one surface, changing by at most 0.3 m + 10 cm per metre. A sample is measured where a surface lies within 0.3 m of that level; elsewhere rm29 interpolates (or holds the last value flat), which the next stage throws away.',
           'layers': [{'id': 'lines', 'title': 'Lines: each sample measured / not measured (y = scan level)', 'type': 'lines', 'file': 's2_lines.json', 'on': True},
                      {'id': 'ways', 'title': 'OSM ways by the line they went into', 'type': 'lines', 'file': 's2_ways.json', 'on': False}],
           'stats': {'lines': len(SAMP), 'samples': len(allst), **{ST_CAT[k]: allst.count(k) for k in ST_CAT}, 'ways_in_2+_lines': sum(len(v) > 1 for v in inl.values())}})
    roads_part('s2-levels', roads, series={'scan': {'title': 'Scan level (rm29, measured samples only)', 'stage': 's2-levels', 'color': '#9aa4b0'}})

# ================================================================ s3-model: rm33_model.py
def write_rm33(g):
    import shapely
    M, LINES, A = g['M'], g['LINES'], g['A']; CLEAR = g['CLEAR']; n_all = len(M)
    sm = KEEP['rm33_smooth']; fit = KEEP.get('rm33_fit', []); mn = KEEP.get('rm33_min'); ps = KEEP.get('rm33_ps'); cp = KEEP.get('rm33_cap')
    corr = {}
    for li, ks in KEEP.get('rm33_corr', []): corr.setdefault(li, set()).update(int(k) for k in ks)
    ONE = g.get('ONE_SURF', set())
    solved = 'hall2' in g and 'off' in g
    off = g['off'] if solved else None
    HD = set(int(x) for x in g['hd_']) if solved else set()
    GC = set()
    if solved:
        for x in g['gc_']: GC.update((int(x), int(x) + 1))
    WD = {}
    if solved:
        for a_, w_ in zip(g['anchors'], g['wd']): WD[int(a_)] = float(w_)
    roads, src_all = {}, {}
    hs_it, hv_it, pw_it, raw_pts, raw_cat, raw_y, fe_items, fl_items, sr_items = [], [], [], [], [], [], [], [], []
    d_smooth, d_solve, d_plan = [], [], []
    for li, m in enumerate(M):
        Q = np.asarray(m['Q'], float); n = len(Q); own = np.asarray(LINES[li][3], float); h0, seen0 = sm[li]; h1 = np.asarray(m['h'], float)
        hid = np.asarray(m['hidden'], bool); psc = np.asarray(m.get('pscan', np.zeros(n, bool)), bool); seenF = np.asarray(m['seen'], bool)
        sol = np.asarray(m.get('solved', np.zeros(n, bool)), bool); wid = np.asarray(m.get('wid', np.zeros(n, int)))
        cr = np.zeros(n, bool); cr[list(corr.get(li, ()))] = True; cr |= sol & np.isin(wid, list(ONE)) if ONE else False
        # per-sample source of the model's level
        src = np.full(n, 'eased', object); measF = seenF & ~hid & np.isfinite(own)
        src[measF] = np.where(np.abs(h1[measF] - own[measF]) <= 0.05, 'measured', 'smoothed')
        rule = np.full(n, '', object)
        for k in range(n):
            gk = (off[li] + k) if solved else -1
            if not sol[k]: continue
            if gk in HD: src[k] = 'clearance'; rule[k] = 'clearance bound (5.2 m under the cover)'
            elif gk in GC: src[k] = 'gradecap'; rule[k] = 'grade cap (8%)'
            elif cr[k]: src[k] = 'pinned'; rule[k] = 'corrections.json'
            elif measF[k] and WD.get(gk, 3.0) < 1.0: src[k] = 'overridden'; rule[k] = 'solve: scan let go (drape)'
            elif measF[k]: rule[k] = 'solve: soft scan anchor'
            else: rule[k] = 'solve: eased from joins'
        src_all[li] = src
        # height whiskers: smoothing (measured samples: scan -> smoothed), solve (smoothed -> solved)
        ds = np.where(seen0, h0 - own, np.nan); d_smooth.append(ds)
        for k in np.flatnonzero(np.abs(np.nan_to_num(ds)) > 0.05):
            hs_it.append({'road': li, 'from': R([Q[k, 0], own[k], Q[k, 1]]), 'to': R([Q[k, 0], h0[k], Q[k, 1]]), 'd': round(float(ds[k]), 2), 'rule': 'smoothing'})
        dv = np.where(sol & np.isfinite(h0) & np.isfinite(h1), h1 - h0, np.nan); d_solve.append(dv)
        for k in np.flatnonzero(np.abs(np.nan_to_num(dv)) > 0.05):
            hv_it.append({'road': li, 'from': R([Q[k, 0], h0[k], Q[k, 1]]), 'to': R([Q[k, 0], h1[k], Q[k, 1]]), 'd': round(float(dv[k]), 2), 'rule': rule[k] or 'solve'})
        # edges: raw cross-section (RAW) -> merge split (S) -> straight pieces (fit) -> 3 m minimum -> post-scan width -> kept clear -> end blend (final)
        t = np.gradient(Q, axis=0) if n > 1 else np.array([[1.0, 0.0]]); t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]; nr = np.c_[-t[:, 1], t[:, 0]]
        RAW, S = np.asarray(m['RAW'], float), np.asarray(m['S'], float)
        chain_names = ['merge split / drift drop', 'straight-piece fit', '3 m minimum width', 'post-scan width (OSM lanes)', 'kept clear of a post-scan road', 'end blend (joined ends, 25 m)']
        for side, j in (('L', 0), ('R', 1)):
            fin = np.asarray(m[side], float)
            st_ = [RAW[:, j], S[:, j], fit[li][j] if li < len(fit) else fin, mn[li][j] if mn else fin, ps[li][j] if ps else fin, cp[li][j] if cp else fin, fin]
            for k in np.flatnonzero(np.isfinite(RAW[:, j])):
                raw_pts.append(Q[k] + nr[k] * RAW[k, j]); raw_y.append(h1[k]); raw_cat.append('measured edge' if np.isfinite(S[k, j]) else 'measured, dropped (merge split / inside half the typical width)')
                d = fin[k] - RAW[k, j]; d_plan.append(d)
                if abs(d) <= 0.25: continue
                vals = [x[k] for x in st_]; prev = vals[0]; steps = []
                for q in range(1, len(vals)):
                    v = vals[q] if np.isfinite(vals[q]) else prev; steps.append(abs(v - prev)); prev = v
                if not np.isfinite(S[k, j]): steps[0] = max(steps[0], abs(d))
                a3 = Q[k] + nr[k] * RAW[k, j]; b3 = Q[k] + nr[k] * fin[k]
                pw_it.append({'road': li, 'from': R([a3[0], h1[k], a3[1]]), 'to': R([b3[0], h1[k], b3[1]]), 'd': round(float(d), 2), 'rule': chain_names[int(np.argmax(steps))]})
            E = Q + nr * fin[:, None]
            fe_items.append({'id': f'e{li}{side}', 'road': li, 'name': f'{li} {side} edge: {m["name"][:40]}', 'xz': R(E), 'y': R(h1), 'cat': ['deck' if x else 'ground' for x in np.asarray(m['deck'], bool)]})
        fl = np.where(psc, 'post-scan structure (OSM bridge, no deck in the scan)', np.where(cr & hid, 'hidden by corrections.json', np.where(hid, 'hidden (under a cover / tunnel)', np.where(np.asarray(m['deck'], bool), 'deck', 'ground'))))
        fl_items.append({'id': f'f{li}', 'road': li, 'name': f'{li}: {m["name"][:50]}', 'xz': R(Q), 'y': R(h1), 'cat': fl.tolist()})
        sr_items.append({'id': f's{li}', 'road': li, 'name': f'{li}: {m["name"][:50]}', 'xz': R(Q), 'y': R(h1), 'cat': src.tolist()})
        cov = np.asarray(m.get('cover_h', np.full(n, np.nan)), float); sd = np.asarray(m.get('side', -np.ones(n)), int)
        roads[li] = {'s': R(station(Q)), 'y': {'smoothed': R(h0), 'solved': R(h1)}, 'w': {'section': {'L': R(RAW[:, 0]), 'R': R(RAW[:, 1])}, 'model': {'L': R(m['L']), 'R': R(m['R'])}},
                     'src': src.tolist(), 'deck': [int(x) for x in np.asarray(m['deck'], bool)],
                     'bounds': {'clear_max': R(np.where(hid & (sd < 0) & np.isfinite(cov), cov - CLEAR, np.nan)), 'clear_min': R(np.where(hid & (sd > 0) & np.isfinite(cov), cov + CLEAR, np.nan))},
                     'flags': {'hidden': [int(x) for x in hid], 'pscan': [int(x) for x in psc], 'corrected': [int(x) for x in cr]}}
    rules_h = cat_colors(sorted({x['rule'] for x in hv_it}), {'clearance bound (5.2 m under the cover)': '#e0505a', 'grade cap (8%)': '#a58bf0', 'corrections.json': '#d46ad8', 'solve: scan let go (drape)': '#ff8fb1', 'solve: eased from joins': '#e2b84a', 'solve: soft scan anchor': '#4e9be6'})
    wjson('s3_hsmooth.json', {'items': hs_it, 'rules': {'smoothing': '#62c4b8'}})
    wjson('s3_hsolve.json', {'items': hv_it, 'rules': rules_h})
    wjson('s3_plan.json', {'items': pw_it, 'rules': cat_colors(['merge split / drift drop', 'straight-piece fit', '3 m minimum width', 'post-scan width (OSM lanes)', 'kept clear of a post-scan road', 'end blend (joined ends, 25 m)'])})
    wjson('s3_rawedges.json', {'xz': R(np.array(raw_pts).reshape(-1, 2)), 'y': R(raw_y), 'cat': raw_cat, 'cats': {'measured edge': '#f2f2f2', 'measured, dropped (merge split / inside half the typical width)': '#e0505a'}})
    wjson('s3_edges.json', {'items': fe_items, 'cats': {'ground': '#5cc8d8', 'deck': '#f0a13c'}})
    wjson('s3_flags.json', {'items': fl_items, 'cats': {'ground': '#7d8794', 'deck': '#f0a13c', 'hidden (under a cover / tunnel)': '#a58bf0', 'hidden by corrections.json': '#d46ad8', 'post-scan structure (OSM bridge, no deck in the scan)': '#e0505a'}})
    wjson('s3_src.json', {'items': sr_items, 'cats': {k: v['color'] for k, v in SRC.items() if k != 'junction'}})
    CANDS = g.get('CANDS', []); DECIS = g.get('DECIS', [])
    wjson('s3_cands.json', {'xz': R([[c['x'], c['z']] for c in CANDS]) if CANDS else [], 'y': R([c['h'] for c in CANDS]), 'cat': [c['kind'] for c in CANDS], 'label': [f"{c['kind']}: {c['what']} - {c['chose']} ({', '.join(c['lines'])})" for c in CANDS], 'cats': cat_colors(sorted({c['kind'] for c in CANDS}))})
    wjson('s3_decis.json', {'xz': R([d[6] for d in DECIS]) if DECIS else [], 'y': R([d[2] for d in DECIS]), 'cat': ['at grade' if d[5] == 'at grade' else d[5].split(':')[0] for d in DECIS], 'label': [f'{d[0]} x {d[1]} at {d[2]} m (approaches {d[3]} / {d[4]}): {d[5]}' for d in DECIS], 'cats': {'at grade': '#9aa4b0', 'under': '#a58bf0', 'over': '#f0a13c'}})
    dsm, dsv, dpl = np.concatenate(d_smooth) if d_smooth else np.zeros(0), np.concatenate(d_solve) if d_solve else np.zeros(0), np.array(d_plan)
    stage({'id': 's3-model', 'title': 'Road model (rm33)', 'script': 'roadmesh/rm33_model.py',
           'what': "Smooths each line's measured scan level (penalised spline, lambda 625; a sample more than 25 cm off the curve counts for almost nothing), then solves every road the scan can't see - under a deck, in a tunnel, a bridge built after the 2017 scan, or named in corrections.json - over the whole area at once: smooth profiles, roads held to one height where they meet at an OSM node, at most 8% grade, and at least 5.2 m under the deck over them. It then reads each road's edges from the scan points across it every metre (cells within 0.3 m of its level) and fits them as few straight pieces (at least 25 samples each, 3 m minimum width), blending ends that run on into each other over 25 m.",
           'layers': [{'id': 'src', 'title': 'Level source per sample (y = model level)', 'type': 'lines', 'file': 's3_src.json', 'on': True},
                      {'id': 'flags', 'title': 'Hidden / deck / post-scan flags', 'type': 'lines', 'file': 's3_flags.json', 'on': False},
                      {'id': 'hsmooth', 'title': 'Height moves: smoothing (> 5 cm)', 'type': 'whiskers', 'file': 's3_hsmooth.json', 'min': 0.05, 'on': True},
                      {'id': 'hsolve', 'title': 'Height moves: area-wide solve (> 5 cm)', 'type': 'whiskers', 'file': 's3_hsolve.json', 'min': 0.05, 'on': True},
                      {'id': 'rawedges', 'title': 'Measured cross-section edges (raw)', 'type': 'points', 'file': 's3_rawedges.json', 'on': False},
                      {'id': 'edges', 'title': 'Fitted edges', 'type': 'lines', 'file': 's3_edges.json', 'on': True},
                      {'id': 'plan', 'title': 'Plan moves: raw edge -> fitted edge (> 0.25 m)', 'type': 'whiskers', 'file': 's3_plan.json', 'min': 0.25, 'on': False},
                      {'id': 'cands', 'title': 'Correction candidates (places the scan cannot settle)', 'type': 'points', 'file': 's3_cands.json', 'on': False},
                      {'id': 'decis', 'title': 'Crossing decisions (two roads on one scanned surface)', 'type': 'points', 'file': 's3_decis.json', 'on': False}],
           'stats': {'moves': {'height: smoothing (measured samples)': moves(dsm, 0.05), 'height: area-wide solve': moves(dsv, 0.05), 'plan: raw edge -> fitted edge': moves(dpl, 0.25)},
                     'solve': {k: v for k, v in g.get('REP0', {}).items() if not k.endswith('_at') and k != 'clearance_conflicts'}, 'src': {k: int(sum((s == k).sum() for s in src_all.values())) for k in SRC},
                     'candidates': len(CANDS), 'decisions': len(DECIS)}})
    roads_part('s3-model', roads, series={'smoothed': {'title': 'Smoothed level (rm33 step 1)', 'stage': 's3-model', 'color': '#62c4b8'}, 'solved': {'title': 'After the area-wide solve (rm33 model level)', 'stage': 's3-model', 'color': '#e2b84a'}},
               wseries={'section': {'title': 'Measured cross-section edges (rm33 raw, from the model centre line)', 'stage': 's3-model', 'color': '#f2f2f2'}, 'model': {'title': 'Fitted edges (rm33, from the model centre line)', 'stage': 's3-model', 'color': '#5cc8d8'}})
    (parts_dir() / 'rm33_src.pkl').write_bytes(pickle.dumps({li: s.tolist() for li, s in src_all.items()}))

# ================================================================ s4-build + s5-mesh: net/build.py
def _gname(g, layer):
    c = g // 100000 if g >= 100000 else g
    return {1: 'road', 2: 'sidewalk', 3: 'median', 4: 'terrain', 6: 'barrier'}.get(c, str(c))
def emit_seen(L):
    """inside build.py's emit (its locals): where two owners meet, whether they were welded (and by how much) or got a face"""
    E, key, Va, dlt, wall_ok, max_wall, layer, X = L['E'], L['key'], L['Va'], L['dlt'], L['wall_ok'], L['max_wall'], L['layer'], L['X']
    out = KEEP.setdefault('b_seams', [])
    for (a_, b_), gs in E.items():
        gs = sorted(gs)
        if len(gs) != 2: continue
        pa, pb, qa, qb = key[(a_, gs[0])], key[(a_, gs[1])], key[(b_, gs[0])], key[(b_, gs[1])]
        dza, dzb = abs(Va[pa, 2] - Va[pb, 2]), abs(Va[qa, 2] - Va[qb, 2]); dz = max(dza, dzb)
        nm = '-'.join(sorted({_gname(gs[0], layer), _gname(gs[1], layer)})) + (' (two owners)' if _gname(gs[0], layer) == _gname(gs[1], layer) else '')
        nm = ('deck ' if layer else '') + nm
        if dz < 0.02:
            if not all(i in dlt for i in (pa, pb, qa, qb)): continue   # (welded: both owners' copies at both ends; a terrain copy follows by rule, not a weld)
            gap = max(abs(dlt[pa] - dlt[pb]), abs(dlt[qa] - dlt[qb]))
            if gap >= 0.005: out.append(('weld', nm, X[a_], X[b_], max(Va[pa, 2], Va[pb, 2]), max(Va[qa, 2], Va[qb, 2]), gap, gap))
            continue
        kind = 'face' if wall_ok(gs[0], gs[1]) and not (max_wall is not None and dz > max_wall) else ('open: step > 1.5 m, no face' if wall_ok(gs[0], gs[1]) else 'open: step, no face allowed')
        out.append((kind, nm, X[a_], X[b_], max(Va[pa, 2], Va[pb, 2]), max(Va[qa, 2], Va[qb, 2]), dza, dzb))
def write_build(g):
    import shapely
    from shapely.ops import unary_union
    from scipy.spatial import cKDTree
    M, LIVE, A = g['M'], g['LIVE'], g['A']; PROF = g['PROF']
    rbok, okd, ancd = KEEP.get('b_rbok', {}), KEEP.get('b_ok', {}), KEEP.get('b_anc', {})
    p33 = DIR / '_parts' / 'rm33_src.pkl'; S33 = pickle.loads(p33.read_bytes()) if p33.exists() else {}
    roads, km_it, kb_it, c0_it, c1_it, cw_it, kw_it, hj_it = {}, [], [], [], [], [], [], []
    d_cen, d_kerb, d_junc = [], [], []; SRCF = {}
    for li in LIVE:
        m = M[li]; Q0, nr0, Q, nr = m['Q0'], m['nr0'], m['Q'], m['nr']; n = len(Q); h = np.asarray(m['h'], float); hp = np.asarray(PROF.get(li, h), float)
        ok, far, W0 = okd.get(li, (np.zeros(n, bool), np.zeros(n, bool), np.full(n, np.nan))); rb = rbok.get(li, np.zeros(n, bool)); anc, tgt = ancd.get(li, (np.zeros(n, bool), h))
        dk = np.asarray(m['dk'], bool)
        for side, Lm, Lw in (('L', m['Lm'], m['Lw']), ('R', m['Rm'], m['Rw'])):
            for a, e in runs(np.isfinite(Lm)):
                if e - a < 2: continue
                K = Q0[a:e] + nr0[a:e] * Lm[a:e, None]; km_it.append({'id': f'km{li}{side}{a}', 'road': li, 'name': f'{li} {side} kerb measured: {m["name"][:40]}', 'xz': R(K), 'y': R(h[a:e]), 'cat': ['city roadbed' if x else 'scan (deck / where the city roadbed disagrees)' for x in rb[a:e]]})
            KB = Q + nr * Lw[:, None]; kb_it.append({'id': f'kb{li}{side}', 'road': li, 'name': f'{li} {side} kerb built: {m["name"][:40]}', 'xz': R(KB), 'y': R(hp), 'cat': ['deck' if x else 'ground' for x in dk]})
            Pm = Q0 + nr0 * Lm[:, None]; dd = np.hypot(*(KB - Pm).T); d_kerb.append(dd)
            for k in np.flatnonzero(np.isfinite(dd) & (dd > 0.25)):
                rule = 'ignored: within 15 m of a junction node' if not far[k] else ('ignored: > 1.5 m off the 31 m running median' if not ok[k] else 'width + centre smoothing')
                kw_it.append({'road': li, 'from': R([Pm[k, 0], h[k], Pm[k, 1]]), 'to': R([KB[k, 0], hp[k], KB[k, 1]]), 'd': round(float(dd[k]), 2), 'rule': rule})
        c0_it.append({'id': f'c0{li}', 'road': li, 'name': f'{li}: {m["name"][:50]} (model centre)', 'xz': R(Q0), 'y': R(h)})
        c1_it.append({'id': f'c1{li}', 'road': li, 'name': f'{li}: {m["name"][:50]} (built centre)', 'xz': R(Q), 'y': R(hp), 'cat': ['deck' if x else 'ground' for x in dk]})
        dc = np.hypot(*(Q - Q0).T); d_cen.append(dc)
        for k in np.flatnonzero(dc > 0.25):
            cw_it.append({'road': li, 'from': R([Q0[k, 0], h[k], Q0[k, 1]]), 'to': R([Q[k, 0], hp[k], Q[k, 1]]), 'd': round(float(dc[k]), 2), 'rule': 'midway between measured kerbs, smoothed' if ok[k] else 'smoothed (no usable kerb here)'})
        dj = hp - h; d_junc.append(dj)
        for k in np.flatnonzero(np.abs(dj) > 0.05):
            hj_it.append({'road': li, 'from': R([Q[k, 0], h[k], Q[k, 1]]), 'to': R([Q[k, 0], hp[k], Q[k, 1]]), 'd': round(float(dj[k]), 2), 'rule': 'junction agreement (held to the higher-ranked road)' if anc[k] else 'junction agreement (eased along, ~10 m)'})
        s33 = np.array(S33.get(li, ['eased'] * n), object) if len(S33.get(li, [])) == n else np.full(n, 'eased', object)
        sf = s33.copy(); sf[np.abs(dj) > 0.05] = 'junction'; SRCF[li] = (s33, sf)
        roads[li] = {'s': R(station(M[li]['Q0'])), 'y': {'junction': R(hp)}, 'w': {'kerb_meas': {'L': R(m['Lm']), 'R': R(m['Rm'])}, 'kerb_built': {'L': R(m['Lw']), 'R': R(m['Rw'])}},
                     'src': sf.tolist(), 'deck': [int(x) for x in dk], 'xz_built': R(Q)}
    wjson('s4_kerbs_meas.json', {'items': km_it, 'cats': {'city roadbed': '#f2f2f2', 'scan (deck / where the city roadbed disagrees)': '#f0a13c'}})
    wjson('s4_kerbs_built.json', {'items': kb_it, 'cats': {'ground': '#5cc8d8', 'deck': '#f0a13c'}})
    wjson('s4_centre_model.json', {'items': c0_it, 'cats': {}})
    wjson('s4_centre_built.json', {'items': c1_it, 'cats': {'ground': '#f2f2f2', 'deck': '#f0a13c'}})
    wjson('s4_centre_moves.json', {'items': cw_it, 'rules': {'midway between measured kerbs, smoothed': '#62c4b8', 'smoothed (no usable kerb here)': '#e2b84a'}})
    wjson('s4_kerb_moves.json', {'items': kw_it, 'rules': {'width + centre smoothing': '#62c4b8', 'ignored: within 15 m of a junction node': '#e2b84a', 'ignored: > 1.5 m off the 31 m running median': '#e0505a'}})
    wjson('s4_hjunc.json', {'items': hj_it, 'rules': {'junction agreement (held to the higher-ranked road)': '#f2f2f2', 'junction agreement (eased along, ~10 m)': '#9aa4b0'}})
    # ---- outlines by kind and by how they arose (each piece of the final outline credited to the first rule, in build order, that covers it)
    E0 = shapely.Polygon()
    def U(x): return unary_union([q for q in x if q is not None and not q.is_empty]).buffer(0) if x else E0
    ROAD, MED, SIDE = g['ROAD'], g['MED'], g['SIDE']
    RIBU = U([c[0] for c in g['GCH']]); FIL = U(g.get('fil', [])); GAPS = g.get('gaps', E0); ADD = U(g.get('_add', []) or []); DGA = U(g.get('_dga', []) or [])
    pieces, taken = [], E0
    for nm, src_ in (('road: ribbon (the road between its kerbs)', RIBU), ('road: junction corner (rounded 6-8 m)', FIL), ('road: city-roadbed gap fill (gores, wide junctions)', GAPS), ('road: city roadbed within 6 m of a ribbon, at the ground', ADD), ('road: gap between a deck and a ground road at its level', DGA)):
        p = ROAD.intersection(src_).difference(taken).buffer(0) if not src_.is_empty else E0
        pieces.append((nm, p)); taken = unary_union([taken, p]).buffer(0)
    pieces.append(('road: crack closing (slots < 0.6 m between pieces)', ROAD.difference(taken).buffer(0)))
    RS_ = g.get('_rs', E0) if not isinstance(g.get('_rs', E0), list) else E0
    pieces += [('median (city outline, +0.15 m)', MED), ('sidewalk (city outline)', SIDE.difference(RS_).buffer(0) if not RS_.is_empty else SIDE), ('sidewalk: gap fill between road and sidewalk (< 2 m)', SIDE.intersection(RS_).buffer(0) if not RS_.is_empty else E0)]
    if g.get('DCH'):
        DFP = g['DECKFP']; PREG = g.get('PREG', {}); PU = U(list(PREG.values())); DEXT = g.get('DEXT', E0); DMED = g.get('DMED', E0); DSIDE = g.get('DSIDE', E0)
        pieces += [('deck: ribbon pieces', DFP), ('deck: city roadbed carried by the deck', DEXT.difference(DFP).buffer(0) if not DEXT.is_empty else E0), ('deck: median', DMED.difference(DFP).buffer(0) if not DMED.is_empty else E0),
                   ('deck: gap fill between carriageways / structures', PU.difference(DFP).difference(DEXT).difference(DMED).buffer(0) if not PU.is_empty else E0), ('deck: sidewalk', DSIDE)]
    items = []
    for nm, p in pieces: items += poly_items(p, nm, f'o{len(items)}_')
    fixed = {'road: ribbon (the road between its kerbs)': '#5a6b7d', 'road: junction corner (rounded 6-8 m)': '#e8743b', 'road: city-roadbed gap fill (gores, wide junctions)': '#e2b84a', 'road: city roadbed within 6 m of a ribbon, at the ground': '#d8d27a',
             'road: gap between a deck and a ground road at its level': '#ff8fb1', 'road: crack closing (slots < 0.6 m between pieces)': '#e0505a', 'median (city outline, +0.15 m)': '#5f9e55', 'sidewalk (city outline)': '#c8bfa4', 'sidewalk: gap fill between road and sidewalk (< 2 m)': '#a58bf0',
             'deck: ribbon pieces': '#c46a1d', 'deck: city roadbed carried by the deck': '#f0a13c', 'deck: median': '#8fbf6a', 'deck: gap fill between carriageways / structures': '#d46ad8', 'deck: sidewalk': '#e3b07a'}
    wjson('s4_outlines.json', {'items': items, 'cats': {nm: fixed.get(nm, '#999999') for nm, _ in pieces}})
    area_by = {nm: round(float(p.area), 1) for nm, p in pieces}
    # ---- welds and faces (as lines: the seam, y = the higher copy, val = the height closed by the weld / the face's height)
    seams = KEEP.get('b_seams', [])
    WALL = g['WALL']; nE, nS, nD = KEEP.get('b_wall_emit', len(WALL)), KEEP.get('b_wall_struct', len(WALL)), KEEP.get('b_wall_edge', len(WALL))
    extra = []
    for i0, i1, nm in ((nE, nS, 'deck: face between side-by-side structures'), (nS, nD, 'deck: edge face down to the ground road'), (nD, len(WALL), 'deck: barrier / edge face between carriageways')):
        for q in range(i0, i1 - 1, 2):
            t1, t2 = np.asarray(WALL[q]), np.asarray(WALL[q + 1]); extra.append(('face', nm, t1[0][:2], t1[1][:2], max(t1[0][2], t2[2][2]), max(t1[1][2], t1[2][2]), abs(t1[0][2] - t2[2][2]), abs(t1[1][2] - t1[2][2])))
    wl, fl_ = [], []
    for kind, nm, a, b, ya, yb, va, vb in seams + extra:
        it = {'id': f'{kind[0]}{len(wl) + len(fl_)}', 'xz': R([a[:2], b[:2]]), 'y': R([ya, yb]), 'val': R([va, vb], 3), 'cat': (nm if kind == 'weld' else (nm if kind == 'face' else kind + ': ' + nm))}
        (wl if kind == 'weld' else fl_).append(it)
    wjson('s4_welds.json', {'items': wl, 'cats': cat_colors(sorted({x['cat'] for x in wl})), 'unit': 'm'})
    wjson('s4_faces.json', {'items': fl_, 'cats': cat_colors(sorted({x['cat'] for x in fl_}), {k: '#ff2d55' for k in {x['cat'] for x in fl_} if k.startswith('open')}), 'unit': 'm'})
    seam_stats = {}
    for kind, nm, a, b, ya, yb, va, vb in seams + extra:
        k_ = f'{kind}: {nm}'; s_ = seam_stats.setdefault(k_, {'segments': 0, 'length_m': 0.0, 'max_m': 0.0}); s_['segments'] += 1; s_['length_m'] += float(np.hypot(*(np.asarray(b[:2]) - np.asarray(a[:2])))); s_['max_m'] = max(s_['max_m'], float(max(va, vb)))
    for s_ in seam_stats.values(): s_['length_m'] = round(s_['length_m'], 1); s_['max_m'] = round(s_['max_m'], 3)
    dcen, dkerb, djun = np.concatenate(d_cen), np.concatenate(d_kerb), np.concatenate(d_junc)
    stage({'id': 's4-build', 'title': 'Builder (net/build.py)', 'script': 'net/build.py',
           'what': "Draws each road's kerbs - at grade from the city's 2022 roadbed outline (where it gives a width of 2.5-30 m within 4 m of the scan's), on decks from the scan - puts the centre line midway between them and smooths centre and width as curves (~10 m; kerbs within 15 m of a junction node or more than 1.5 m off a 31 m running median are ignored), and takes the model's heights except where a road joins a higher-ranked one within 0.6 m, which it is held to there, the change eased along it over ~10 m. It then outlines road ribbons, rounded junction corners (6-8 m), city-roadbed gap fills, medians (+0.15 m) and sidewalks (kerb +0.15 m, rising 1.5%), gives every triangle one owner, welds owners within 15 cm (50 cm at a junction) and stands a vertical face between owners further apart (up to 1.5 m; steeper steps are left open).",
           'layers': [{'id': 'outlines', 'title': 'Outlines by kind and how they arose', 'type': 'polys', 'file': 's4_outlines.json', 'on': True},
                      {'id': 'kerbs_meas', 'title': 'Kerbs as measured (city roadbed / scan)', 'type': 'lines', 'file': 's4_kerbs_meas.json', 'on': False},
                      {'id': 'kerbs_built', 'title': 'Kerbs after smoothing', 'type': 'lines', 'file': 's4_kerbs_built.json', 'on': True},
                      {'id': 'kerb_moves', 'title': 'Plan moves: measured kerb -> built kerb (> 0.25 m)', 'type': 'whiskers', 'file': 's4_kerb_moves.json', 'min': 0.25, 'on': False},
                      {'id': 'centre_model', 'title': "Centre line before (the model's)", 'type': 'lines', 'file': 's4_centre_model.json', 'on': False},
                      {'id': 'centre_built', 'title': 'Centre line after (midway, smoothed)', 'type': 'lines', 'file': 's4_centre_built.json', 'on': False},
                      {'id': 'centre_moves', 'title': 'Plan moves: centre line (> 0.25 m)', 'type': 'whiskers', 'file': 's4_centre_moves.json', 'min': 0.25, 'on': True},
                      {'id': 'hjunc', 'title': 'Height moves: junction agreement (> 5 cm)', 'type': 'whiskers', 'file': 's4_hjunc.json', 'min': 0.05, 'on': True},
                      {'id': 'welds', 'title': 'Welds (val = height closed)', 'type': 'lines', 'file': 's4_welds.json', 'on': False},
                      {'id': 'faces', 'title': 'Vertical faces and open steps (val = height)', 'type': 'lines', 'file': 's4_faces.json', 'on': False}],
           'stats': {'moves': {'plan: centre line': moves(dcen, 0.25), 'plan: measured kerb -> built kerb': moves(dkerb, 0.25), 'height: junction agreement': moves(djun, 0.05)}, 'outline_m2': area_by, 'seams': seam_stats,
                     'kerbs_from_city_roadbed_pct': round(100 * float(np.mean(np.concatenate([rbok.get(li, np.zeros(len(M[li]['Q']), bool)) for li in LIVE]))), 1), 'report': {k: v for k, v in g['REP'].items() if k != 'seconds'}}})
    # ---- s5: the final mesh, a source per triangle
    V, T, cls, layer, WA = g['V'], g['T'], g['cls'], g['layer'], g['WA']
    MAPC = {'measured': 0, 'smoothed': 1, 'overridden': 2, 'eased': 2, 'pinned': 3, 'clearance': 4, 'gradecap': 4}
    def scode(li, ks):
        s33, sf = SRCF.get(li, (None, None))
        if s33 is None: return np.full(len(ks), 4)
        c = np.array([MAPC.get(s33[k], 2) for k in ks]); jn = np.array([sf[k] == 'junction' for k in ks], bool)
        c[jn & (c == 0)] = 1; return c
    tc_all = []
    for ch in KEEP.get('b_tri', []):
        if ch[0] == 'ground':
            _, grp, cls_g, cen, KG, GL, RIB = ch; tc = np.full(len(grp), 4)
            tc[cls_g == 4] = 5
            rd = np.flatnonzero(cls_g == 1)
            for ld in np.unique(grp[rd] % 100000):
                ix = rd[grp[rd] % 100000 == ld]; li, a, b = KG[ld]; poly = RIB.get(KG[ld])
                ins = shapely.contains_xy(poly.buffer(0.05), cen[ix, 0], cen[ix, 1]) if poly is not None else np.zeros(len(ix), bool)
                k_ = a + cKDTree(M[li]['Q'][a:b + 1]).query(cen[ix])[1]; c = scode(li, k_); tc[ix] = np.where(ins, c, 4)
        else:
            _, gr_, cl_, cen, KS, ls, RIB = ch; tc = np.full(len(gr_), 4)
            rd = np.flatnonzero((gr_ >= 100000) & (gr_ // 100000 == 1))
            for ld in np.unique(gr_[rd] % 100000):
                ix = rd[gr_[rd] % 100000 == ld]; li, a, b = KS[ld]; poly = RIB.get(KS[ld])
                ins = shapely.contains_xy(poly.buffer(0.05), cen[ix, 0], cen[ix, 1]) if poly is not None else np.zeros(len(ix), bool)
                k_ = a + cKDTree(M[li]['Q'][a:b + 1]).query(cen[ix])[1]; c = scode(li, k_); tc[ix] = np.where(ins, c, 4)
        tc_all.append(tc)
    tricat = np.r_[np.concatenate(tc_all) if tc_all else np.zeros(0, int), np.full(len(WA), 6)]
    VW, TW = g['VW'], g['TW']
    if len(tricat) != len(TW): tricat = np.full(len(TW), 4); print('  stage dump: triangle chunks do not match the mesh; tricat all invented', flush=True)
    write_mesh('s5_mesh', np.c_[VW[:, 0], VW[:, 2], VW[:, 1]], TW, tricat, TRICAT)
    # the final mesh sampled back on each road's built centre line (its road triangles on the sample's own level)
    rt = np.flatnonzero(np.isin(cls, (1, 3))); P3 = V[T[rt]]; TR = shapely.STRtree(shapely.polygons(P3[:, :, :2])); fin_d = []   # (road or median: a two-way road drawn down its median has the median under its line)
    for li in LIVE:
        m = M[li]; Q = m['Q']; hp = np.asarray(PROF.get(li, m['h']), float); dk = np.asarray(m['dk'], bool); z = np.full(len(Q), np.nan)
        pi, ti = TR.query(shapely.points(Q), predicate='intersects')
        for p_, t_ in zip(pi, ti):
            if layer[rt[t_]] != int(dk[p_]): continue
            A_ = P3[t_]; Mx = np.c_[A_[:, :2], np.ones(3)]
            if abs(np.linalg.det(Mx)) < 1e-12: continue
            zz = float(np.linalg.solve(Mx.T, np.r_[Q[p_], 1.0]) @ A_[:, 2])
            if not np.isfinite(z[p_]) or abs(zz - hp[p_]) < abs(z[p_] - hp[p_]): z[p_] = zz
        roads[li]['y']['final'] = R(z); fin_d.append(z - hp)
    fd = np.concatenate(fin_d) if fin_d else np.zeros(0)
    cnt = np.bincount(tricat.astype(int), minlength=7); P2 = VW[TW]; e1, e2 = P2[:, 1, :2] - P2[:, 0, :2], P2[:, 2, :2] - P2[:, 0, :2]; ar = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) / 2
    stage({'id': 's5-mesh', 'title': 'Final mesh', 'script': 'net/build.py (rm32_<A>.npz)',
           'what': "The built surface: ground roads, sidewalks, medians and terrain as one height field, each deck structure as its own surface, and the vertical faces between them. A road triangle is coloured by its owner road's nearest sample - measured (within 5 cm of the scan level), smoothed (measured, moved more than 5 cm by smoothing or a junction), eased (unmeasured: interpolated, or solved from its joins), pinned (corrections.json) or invented (held at the 5.2 m clearance bound or the 8% grade cap) - and any triangle outside its owner's ribbon (corners, gap fills), every median and sidewalk (heights by rule) is invented; terrain is the 2017 DEM.",
           'layers': [{'id': 'mesh', 'title': 'Surface by source', 'type': 'mesh', 'file': 's5_mesh.json', 'on': True}],
           'stats': {'triangles': {TRICAT[c]['label']: int(cnt[c]) for c in range(7)}, 'plan_area_m2': {TRICAT[c]['label']: round(float(ar[tricat == c].sum())) for c in range(6)},
                     'moves': {'height: final mesh on the centre line vs the profile after junctions': moves(fd, 0.05)}, 'centre_samples_off_mesh': int(np.isnan(fd).sum())}})
    roads_part('s4-build', roads, series={'junction': {'title': 'After junction agreement (build.py, on the built centre line: same samples, moved in plan)', 'stage': 's4-build', 'color': '#e8743b'},
                                          'final': {'title': 'Final mesh sampled on the built centre line (road or median triangles on the sample\'s own level, nearest the profile)', 'stage': 's5-mesh', 'color': '#f2f2f2'}},
               wseries={'kerb_meas': {'title': 'Kerbs measured (build.py, from the model centre line)', 'stage': 's4-build', 'color': '#f0a13c'}, 'kerb_built': {'title': 'Kerbs built (from the built centre line)', 'stage': 's4-build', 'color': '#e8743b'}}, src=SRC)

# ================================================================ assemble
def _resample(vals, s_from, s_to):
    v = np.array([np.nan if x is None else x for x in vals], float); s_from = np.asarray(s_from, float); s_to = np.asarray(s_to, float); ok = np.isfinite(v)
    if ok.sum() < 2: return [None] * len(s_to)
    out = np.interp(s_to, s_from[ok], v[ok]); gap = np.ones(len(s_to), bool)
    nb = np.searchsorted(s_from, s_to).clip(1, len(s_from) - 1); gap = ok[nb] | ok[nb - 1]; out[~gap] = np.nan   # (no value across a stretch with none)
    return R(out)
def assemble(d, area):
    global DIR
    DIR = Path(d); P = DIR / '_parts'
    sys.path.insert(0, str(HERE.parent / 'surface')); import common as CM
    stages = [json.loads(p.read_text()) for p in sorted(P.glob('stage_*.json'), key=lambda p: int(p.stem.split('_')[1]))]
    parts = [json.loads(p.read_text()) for p in sorted(P.glob('roads_*.json'), key=lambda p: int(p.stem.split('_')[1]))]
    base = next((q for q in parts if q['stage'] == 's2-levels'), None); roads = {}; series, wseries, src = {}, {}, {}
    if base:
        for k, r in base['roads'].items(): roads[k] = dict(r); roads[k]['y'] = dict(r['y']); roads[k]['w'] = {}
    for q in parts:
        series.update(q['series']); wseries.update(q['wseries']); src.update(q.get('src') or {})
        if q is base: continue
        res = []
        for k, r in q['roads'].items():
            if k not in roads: continue
            b = roads[k]; n = len(b['s']); same = len(r.get('s', [])) == n
            for sid, v in r.get('y', {}).items(): b['y'][sid] = v if same else _resample(v, r['s'], b['s'])
            for wid_, v in r.get('w', {}).items(): b['w'][wid_] = v if same else {s_: _resample(v[s_], r['s'], b['s']) for s_ in ('L', 'R')}
            if not same: res.append(k)
            for f in ('src', 'deck', 'flags', 'bounds', 'xz_built'):
                if f in r: b[f] = r[f] if same else b.get(f)
        if res:
            for sid in list(q['series']) + list(q['wseries']):
                (series if sid in series else wseries)[sid]['title'] += f' (resampled by station on roads {", ".join(res)})'
    if not src: src = SRC
    for b in roads.values():
        b.setdefault('src', ['eased'] * len(b['s'])); b.setdefault('deck', [0] * len(b['s'])); b.setdefault('bounds', {})
        b['y'] = {sid: b['y'][sid] for sid in series if sid in b['y']}
    (DIR / 'roads.json').write_text(json.dumps({'roads': [roads[k] for k in sorted(roads, key=int)], 'series': series, 'wseries': wseries, 'src': src}, separators=(',', ':'), allow_nan=False))
    man = {'area': area, 'box': list(CM.box(area)), 'stages': stages, 'roads': 'roads.json'}
    (DIR / 'manifest.json').write_text(json.dumps(man, indent=1, allow_nan=False))
    print(area, 'manifest:', [s['id'] for s in stages], 'roads:', len(roads))

if __name__ == '__main__' and len(sys.argv) >= 4 and sys.argv[1] == 'assemble': assemble(sys.argv[2], sys.argv[3])
