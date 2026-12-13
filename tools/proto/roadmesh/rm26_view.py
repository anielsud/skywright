"""3D viewer for the merged surface (rm25): measured (smoothed) + fills sharing vertices; removed walls as an overlay.
Usage: rm26_view.py C -> out/rm26_C.html"""
import base64, json, os, sys
from pathlib import Path
import numpy as np
D = Path(os.environ.get('RM_OUT', Path(__file__).parent / 'out')); A = sys.argv[1]
z = np.load(next(D / f'{p_}_{A}.npz' for p_ in ('rm32', 'rm34', 'rm31', 'rm25') if (D / f'{p_}_{A}.npz').exists())); V, T, src, cls, W = z['V'], z['T'], z['src'], z['cls'], z['walls']; rep = json.loads((D / f'rm25_{A}.json').read_text())
cx, cz = float(V[:, 0].mean()), float(V[:, 1].mean()); ymin = float(np.percentile(V[:, 2], 1))
P = np.stack([V[T][:, :, 0] - cx, V[T][:, :, 2], V[T][:, :, 1] - cz], -1)
cr = (P[:, 1, 0] - P[:, 0, 0]) * (P[:, 2, 2] - P[:, 0, 2]) - (P[:, 1, 2] - P[:, 0, 2]) * (P[:, 2, 0] - P[:, 0, 0]); P[cr > 0] = P[cr > 0][:, [0, 2, 1]]
# kerb faces and walls (class 5) drawn last with smooth horizontal normals: a wall along an edge that zigzags by centimetres
# reads as one surface, not a strip per segment catching the light differently
o_ = np.argsort(cls == 5, kind='stable'); T, src, cls, P = T[o_], src[o_], cls[o_], P[o_]; NW0 = int((cls != 5).sum())
from scipy.spatial import cKDTree as _KD
_n = np.cross(P[NW0:, 1] - P[NW0:, 0], P[NW0:, 2] - P[NW0:, 0]); _n[:, 1] = 0; _n /= np.maximum(np.linalg.norm(_n, axis=1, keepdims=True), 1e-9)
WN = _n.copy()
if len(_n):
    _c = P[NW0:].mean(1); _tr = _KD(_c[:, [0, 2]]); _acc = np.zeros_like(_n)
    for i, js in enumerate(_tr.query_ball_point(_c[:, [0, 2]], 1.5)):
        d_ = _n[js] @ _n[i]; _acc[i] = (_n[js] * np.sign(d_)[:, None] * (np.abs(d_) > 0.5)[:, None]).sum(0)
    WN = _acc / np.maximum(np.linalg.norm(_acc, axis=1, keepdims=True), 1e-9)
WN = np.repeat(WN, 3, 0).astype(np.float32)
COL = {1: (0.36, 0.38, 0.41), 2: (0.85, 0.80, 0.69), 3: (0.37, 0.62, 0.33), 4: (0.23, 0.43, 0.65), 5: (0.55, 0.55, 0.55)}
if 'layer' in z.files: COL[4] = (0.42, 0.40, 0.30)   # (the network builder's terrain; 5 its kerb faces and walls)
FCOL = {1: (0.62, 0.30, 0.70), 2: (0.90, 0.68, 0.92), 3: (0.62, 0.45, 0.80), 4: (0.55, 0.35, 0.80)}
C = np.array([(FCOL if s else COL)[int(c)] for s, c in zip(src, cls)], np.float32); C = np.repeat(C, 3, 0)
WP = np.stack([W[:, :, 0] - cx, W[:, :, 2], W[:, :, 1] - cz], -1).reshape(-1, 3).astype(np.float32) if len(W) else np.zeros((0, 3), np.float32)
pins = []
if (D / f'rm22_{A}.json').exists():
    pins = [{'label': f"{i}: {r['road'][:28]} ({r['length_m']} m)", 'x': r['mid'][0] - cx, 'z': r['mid'][1] - cz, 'y': float(np.mean(r['ends_m']))} for i, r in enumerate(json.loads((D / f'rm22_{A}.json').read_text())['fills'])]
for r in rep['regions']:
    if 'stage2-path' not in r['seeds'] and (r['dev_from_pred_max_m'] > 1.5 or r['overshoot_m'] > 0.3):
        pins.insert(0, {'label': f"CHECK fill strays {r['dev_from_pred_max_m']} m ({r['area_m2']:.0f} m2)", 'x': r['mid'][0] - cx, 'z': r['mid'][1] - cz, 'y': float(np.median(V[:, 2]))})
# OSM centre lines draped on the merged surface: each way picks, sample by sample, the surface height that keeps it continuous
# (Viterbi over the stacked heights at each metre); bridge/layer>0 ways start on the higher surface, tunnel/layer<0 the lower
import shapely
sys.path.insert(0, str(Path.home() / 'Development/sw-lidarproto/tools/proto/surface')); import common as CM
TP = V[T][:, :, :2]; TREE = shapely.STRtree(shapely.polygons(np.concatenate([TP, TP[:, :1]], 1)))
def surf(Q):
    ip, it = TREE.query(shapely.points(Q), predicate='intersects'); a, b, c = TP[it, 0], TP[it, 1], TP[it, 2]; v0, v1, v2 = b - a, c - a, Q[ip] - a
    den = v0[:, 0] * v1[:, 1] - v1[:, 0] * v0[:, 1]; den = np.where(np.abs(den) < 1e-12, 1e-12, den)
    l1 = (v2[:, 0] * v1[:, 1] - v1[:, 0] * v2[:, 1]) / den; l2 = (v0[:, 0] * v2[:, 1] - v2[:, 0] * v0[:, 1]) / den; H3 = V[T[it], 2]
    return ip, H3[:, 0] * (1 - l1 - l2) + H3[:, 1] * l1 + H3[:, 2] * l2
KIND = {'motorway': 0, 'motorway_link': 0, 'trunk': 1, 'trunk_link': 1, 'primary': 2, 'primary_link': 2, 'secondary': 3, 'secondary_link': 3, 'tertiary': 3, 'tertiary_link': 3,
        'footway': 5, 'path': 5, 'steps': 5, 'cycleway': 5, 'pedestrian': 5, 'corridor': 5}
LCOL = [(1.0, 0.25, 0.25), (1.0, 0.55, 0.1), (1.0, 0.85, 0.1), (0.95, 0.95, 0.95), (0.75, 0.75, 0.75), (0.2, 0.9, 0.95)]
LS, LC, LK = [], [], []
import pickle
for name, cl, Q, own, st in pickle.loads((D / f'rm29_{A}_lines.pkl').read_bytes()):
    k = KIND.get(cl, 4)
    for i in range(len(Q) - 1):
        if not (np.isfinite(own[i]) and np.isfinite(own[i + 1])): continue
        bad = st[i] != 'OK' or st[i + 1] != 'OK'
        LS += [[Q[i, 0] - cx, own[i] + 0.25, Q[i, 1] - cz], [Q[i + 1, 0] - cx, own[i + 1] + 0.25, Q[i + 1, 1] - cz]]
        col = (1.0, 0.0, 0.2) if bad else LCOL[k]; LC += [col, col]; LK += [6 if bad else k] * 2
_cj = json.loads((D / f'rm29_{A}.json').read_text()); cov = _cj['merged']
for c_ in _cj.get('conflicts', [])[::-1]:
    pins.insert(0, {'label': f"CONFLICT {c_['m']} m {c_['road'][:22]}: scan has ground over the road's level", 'x': c_['x'] - cx, 'z': c_['z'] - cz, 'y': c_['level']})
if (D / f'rm32_{A}.json').exists():
    for c_ in json.loads((D / f'rm32_{A}.json').read_text())['islands']['kept_roadbed_for_review'][::-1]:
        pins.insert(0, {'label': f"ISLAND? {c_['m2']} m2 roadbed, no road line on it (kept)", 'x': c_['x'] - cx, 'z': c_['z'] - cz, 'y': c_['h']})
if (D / f'rm33_{A}_candidates.json').exists():   # (places the scan can't settle: the road model guessed or hit a limit - corrections.json decides them)
    for c_ in json.loads((D / f'rm33_{A}_candidates.json').read_text())[::-1]:
        if 'kinds' in c_: pins.insert(0, {'label': f"CORRECT? {' + '.join(k_.split(',')[0] for k_ in c_['kinds'])} · {' / '.join(c_['lines'])[:60]} ({c_['m']} m)", 'x': c_['x'] - cx, 'z': c_['z'] - cz, 'y': c_['h']})
if (D / f'rm35_{A}.json').exists():   # (lumpy road surface anywhere across the width: rm35)
    for c_ in json.loads((D / f'rm35_{A}.json').read_text())['lumps'][::-1]:
        pins.insert(0, {'label': f"LUMP {c_['worst_cm']} cm ({c_['verts']} verts)", 'x': c_['x'] - cx, 'z': c_['z'] - cz, 'y': c_['h']})
for b_ in cov['breaks'][::-1]:
    pins.insert(0, {'label': f"BREAK {b_['m']} m {b_['road'][:22]} ({'/'.join(b_['kinds'])})", 'x': b_['x'] - cx, 'z': b_['z'] - cz, 'y': b_['level'] if b_['level'] is not None else float(np.median(V[:, 2]))})
LS = np.array(LS, np.float32).reshape(-1, 3); LC = np.array(LC, np.float32).reshape(-1, 3); LK = np.array(LK, np.float32)
# road model edges (rm33): the drawn left/right edge of every road at its level; yellow on the ground, orange on a deck
ES, EC = [], []
if (D / f'rm40_{A}_edges.pkl').exists():   # (the constructed layout's own kerb lines, at the surface's height there)
    for m_ in pickle.loads((D / f'rm40_{A}_edges.pkl').read_bytes()):
        Q_ = m_['Q']; d_ = np.gradient(Q_, axis=0); d_ /= np.maximum(np.hypot(*d_.T), 1e-9)[:, None]; nr_ = np.c_[-d_[:, 1], d_[:, 0]]
        for e_, he_, sh_ in ((m_['L'], m_['hL'], m_.get('showL')), (m_['R'], m_['hR'], m_.get('showR'))):
            E_ = Q_ + nr_ * e_[:, None]
            for i in range(len(Q_) - 1):
                if sh_ is not None and not (sh_[i] and sh_[i + 1]): continue
                ES += [[E_[i, 0] - cx, he_[i] + 0.05, E_[i, 1] - cz], [E_[i + 1, 0] - cx, he_[i + 1] + 0.05, E_[i + 1, 1] - cz]]
                c_ = (1.0, 0.55, 0.1) if m_['deck'][i] else (1.0, 0.9, 0.2); EC += [c_, c_]
elif (D / f'rm33_{A}_model.pkl').exists():
    for m_ in pickle.loads((D / f'rm33_{A}_model.pkl').read_bytes())['lines']:
        Q_, h_ = m_['Q'], m_['h']
        if len(Q_) < 2: continue
        d_ = np.gradient(Q_, axis=0); d_ /= np.maximum(np.hypot(*d_.T), 1e-9)[:, None]; nr_ = np.c_[-d_[:, 1], d_[:, 0]]
        for e_ in (m_['L'], m_['R']):
            E_ = Q_ + nr_ * e_[:, None]
            for i in range(len(Q_) - 1):
                if not (np.isfinite(h_[i]) and np.isfinite(h_[i + 1])): continue
                ES += [[E_[i, 0] - cx, h_[i] + 0.3, E_[i, 1] - cz], [E_[i + 1, 0] - cx, h_[i + 1] + 0.3, E_[i + 1, 1] - cz]]
                c_ = (1.0, 0.55, 0.1) if m_['deck'][i] else (1.0, 0.9, 0.2); EC += [c_, c_]
ES = np.array(ES, np.float32).reshape(-1, 3); EC = np.array(EC, np.float32).reshape(-1, 3)
# with a constructed layout: the scan-fitted edges (rm33) as a second layer, cyan, to compare with the layout's splines
ES2 = []
if (D / f'rm40_{A}_edges.pkl').exists() and (D / f'rm33_{A}_model.pkl').exists():
    for m_ in pickle.loads((D / f'rm33_{A}_model.pkl').read_bytes())['lines']:
        Q_, h_ = m_['Q'], m_['h']
        if len(Q_) < 2: continue
        d_ = np.gradient(Q_, axis=0); d_ /= np.maximum(np.hypot(*d_.T), 1e-9)[:, None]; nr_ = np.c_[-d_[:, 1], d_[:, 0]]
        for e_ in (m_['L'], m_['R']):
            E_ = Q_ + nr_ * e_[:, None]
            for i in range(len(Q_) - 1):
                if np.isfinite(h_[i]) and np.isfinite(h_[i + 1]) and np.isfinite(e_[i]) and np.isfinite(e_[i + 1]): ES2 += [[E_[i, 0] - cx, h_[i] + 0.05, E_[i, 1] - cz], [E_[i + 1, 0] - cx, h_[i + 1] + 0.05, E_[i + 1, 1] - cz]]
ES2 = np.array(ES2, np.float32).reshape(-1, 3)
LABELS = []
try:
    from scipy.spatial import cKDTree as _K
    _S = pickle.loads((D / f'rm29_{A}_lines.pkl').read_bytes()); _P = np.vstack([np.c_[Q_, o_] for _, _, Q_, o_, _ in _S]); _P = _P[np.isfinite(_P[:, 2])]; _T = _K(_P[:, :2])
    for w in CM.osm_ways(A):
        tg = w['tags']
        if 'highway' not in tg or tg['highway'] in ('footway', 'path', 'steps', 'cycleway', 'pedestrian', 'corridor', 'elevator', 'platform', 'track', 'bridleway') or len(w['x']) < 2: continue
        Lw = shapely.LineString(np.c_[w['x'], w['z']])
        for frac in ([0.5] if Lw.length < 120 else [0.2, 0.5, 0.8]):
            mp = Lw.interpolate(frac, normalized=True); d_, k_ = _T.query([mp.x, mp.y])
            if d_ > 3: continue
            nm = tg.get('name') or tg.get('ref') or ''; lay = (' L' + tg['layer']) if 'layer' in tg else ''; br = ' bridge' if tg.get('bridge') not in (None, 'no') else (' tunnel' if tg.get('tunnel') not in (None, 'no') else '')
            LABELS.append([float(mp.x - cx), float(_P[k_, 2]), float(mp.y - cz), f"{nm + ' · ' if nm else ''}#{w['id']} · {_P[k_, 2]:.1f} m{lay}{br}"])
except Exception as e_: print('labels skipped:', e_)
b64 = lambda a: base64.b64encode(np.ascontiguousarray(a, np.float32).tobytes()).decode()
html = f"""<!doctype html><html><head><meta charset="utf-8"><title>Merged road surface, area {A}</title>
<style>html,body{{margin:0;height:100%;background:#15171a;overflow:hidden;font:13px -apple-system,system-ui,sans-serif;color:#e8edf2}}
.p{{position:fixed;background:#0e1218d9;padding:10px 12px;border-radius:8px;line-height:1.7}} #ui{{left:12px;top:12px;max-width:340px}} #pins{{right:12px;top:12px;max-height:90%;overflow:auto;width:280px}}
#pins div{{cursor:pointer;padding:1px 4px;border-radius:4px}} #pins div:hover{{background:#2a3340}} label{{display:block;cursor:pointer}} .sw{{display:inline-block;width:11px;height:11px;border-radius:2px;margin-right:6px;vertical-align:-1px}}</style>
<script type="importmap">{{"imports":{{"three":"https://unpkg.com/three@0.160.0/build/three.module.js","three/addons/":"https://unpkg.com/three@0.160.0/examples/jsm/"}}}}</script></head>
<body><div id="ui" class="p"><b>Merged road surface, area {A}</b><br>{len(T):,} triangles ({int(src.sum()):,} fill) · smoothed · {len(W)} wall triangles removed<br>
measured: <span class="sw" style="background:#5c6169"></span>roadbed <span class="sw" style="background:#d9ccb0"></span>sidewalk <span class="sw" style="background:#5f9e55"></span>median<br>
fill: <span class="sw" style="background:#9e4db3"></span>roadbed <span class="sw" style="background:#e6adeb"></span>sidewalk (fills share vertices with the measured edge)<br>
<label><input type="checkbox" id="cl" checked> OSM centre lines: <span style="color:#ff4040">motorway</span> <span style="color:#ff8c1a">trunk</span> <span style="color:#ffd91a">primary</span> <span style="color:#eee">secondary/tertiary</span> <span style="color:#bbb">other</span>; <b style="color:#ff0033">red = no road surface at the line's own level</b></label>
<label><input type="checkbox" id="fw"> footways, paths and steps (cyan)</label><label><input type="checkbox" id="lab" checked> road labels (name · OSM way id · level; shown near the view centre)</label><label><input type="checkbox" id="top"> lines always on top (show through decks)</label>
<label><input type="checkbox" id="edg" checked> {"layout splines" if len(ES2) else "road model edges"} (<span style="color:#ffe633">ground</span> / <span style="color:#ff8c1a">deck</span>)</label>{'<label><input type="checkbox" id="edg2"> scan-fitted edges (<span style="color:#33e6ff">cyan</span>)</label>' if len(ES2) else ""}<label><input type="checkbox" id="h"> colour by height</label><label><input type="checkbox" id="wire"> wireframe</label>
<label><input type="checkbox" id="walls"> removed wall triangles (red)</label>
<label>height exaggeration <input type="range" id="ex" min="1" max="10" step="0.5" value="1"> <span id="exv">1×</span></label>
<span style="opacity:.7">drag: orbit · right-drag: pan · scroll: zoom</span></div><div id="pins" class="p"><b>CONFLICT = OSM road where the scan shows ground over its level (left open); BREAK = centre line with no surface at its level (red on the map); LUMP = road surface off a smooth plane by > 6 cm; CHECK = flagged fill; then underpasses</b></div>
<script type="module">
import * as THREE from 'three'; import {{ OrbitControls }} from 'three/addons/controls/OrbitControls.js'; import {{ CSS2DRenderer, CSS2DObject }} from 'three/addons/renderers/CSS2DRenderer.js';
const dec = (s) => new Float32Array(Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer);
const LS = dec("{b64(LS)}"), LCc = dec("{b64(LC)}"), LK = dec("{b64(LK)}"); const NW0 = {NW0}, WN = dec("{b64(WN)}"); const P = dec("{b64(P.reshape(-1, 3))}"), C0 = dec("{b64(C)}"), WP = dec("{b64(WP)}"); const YMIN = {ymin}, PINS = {json.dumps(pins)};
const r = new THREE.WebGLRenderer({{antialias:true}}); r.setPixelRatio(devicePixelRatio); r.setSize(innerWidth, innerHeight); document.body.appendChild(r.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x15171a);
const cam = new THREE.PerspectiveCamera(50, innerWidth/innerHeight, 0.5, 5000); cam.position.set(-220, 260, 260);
const ctl = new OrbitControls(cam, r.domElement); ctl.update();
scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x2a2620, 1.1)); const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(-200, 400, 150); scene.add(sun);
const base = P.slice(), Cc = C0.slice(); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
geo.addGroup(0, NW0 * 3, 0); geo.addGroup(NW0 * 3, P.length / 3 - NW0 * 3, 1);
const mesh = new THREE.Mesh(geo, [new THREE.MeshStandardMaterial({{vertexColors:true, roughness:0.95, flatShading:true, side:THREE.DoubleSide}}), new THREE.MeshStandardMaterial({{vertexColors:true, roughness:0.95, side:THREE.DoubleSide}})]); scene.add(mesh);
const wire = new THREE.LineSegments(new THREE.WireframeGeometry(geo), new THREE.LineBasicMaterial({{color:0x000000, transparent:true, opacity:0.35}})); wire.visible = false; scene.add(wire);
const wb = WP.slice(); const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(WP, 3)); const wm = new THREE.Mesh(wg, new THREE.MeshBasicMaterial({{color:0xff3030, transparent:true, opacity:0.6, side:THREE.DoubleSide}})); wm.visible = false; scene.add(wm);
const lb = LS.slice(); const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(LS, 3)); lg.setAttribute('color', new THREE.BufferAttribute(LCc, 3));
const lmat = new THREE.LineBasicMaterial({{vertexColors:true}}); const lines = new THREE.LineSegments(lg, lmat); lines.renderOrder = 2; scene.add(lines);
const ES = dec("{b64(ES)}"), EC = dec("{b64(EC)}"); const eb = ES.slice(); const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(ES, 3)); eg.setAttribute('color', new THREE.BufferAttribute(EC, 3));
const emat = new THREE.LineBasicMaterial({{vertexColors:true}}); const edges = new THREE.LineSegments(eg, emat); edges.renderOrder = 2; scene.add(edges);
const ES2 = dec("{b64(ES2)}"); const eb2 = ES2.slice(); const eg2 = new THREE.BufferGeometry(); eg2.setAttribute('position', new THREE.BufferAttribute(ES2, 3));
const edges2 = new THREE.LineSegments(eg2, new THREE.LineBasicMaterial({{color: 0x33e6ff}})); edges2.renderOrder = 2; edges2.visible = false; scene.add(edges2);
if (document.getElementById('edg2')) document.getElementById('edg2').onchange = (ev) => edges2.visible = ev.target.checked;
function evis() {{ for (let v = 0; v < ES.length / 3; v++) ES[v*3+1] = (eb[v*3+1] - YMIN) * EX; eg.attributes.position.needsUpdate = true; for (let v = 0; v < ES2.length / 3; v++) ES2[v*3+1] = (eb2[v*3+1] - YMIN) * EX; eg2.attributes.position.needsUpdate = true; }}
document.getElementById('edg').onchange = (ev) => edges.visible = ev.target.checked;
const L0 = LCc.slice(); function lvis() {{ const a = document.getElementById('cl').checked, f = document.getElementById('fw').checked;
  for (let v = 0; v < LK.length; v++) {{ const on = LK[v] == 6 ? true : (LK[v] == 5 ? f : a); for (let k = 0; k < 3; k++) LCc[v*3+k] = on ? L0[v*3+k] : 0; }}
  // hidden segments: collapse to a point so they draw nothing
  for (let v = 0; v < LK.length; v++) {{ const on = LK[v] == 6 ? true : (LK[v] == 5 ? f : a); for (let k = 0; k < 3; k++) LS[v*3+k] = on ? (k == 1 ? (lb[v*3+1] - YMIN) * EX : lb[v*3+k]) : 0; }}
  lg.attributes.color.needsUpdate = true; lg.attributes.position.needsUpdate = true; }}
document.getElementById('cl').onchange = lvis; document.getElementById('fw').onchange = lvis;
document.getElementById('top').onchange = (ev) => {{ lmat.depthTest = emat.depthTest = !ev.target.checked; lmat.needsUpdate = emat.needsUpdate = true; }};
let EX = 1;
function setEx(e) {{ EX = e; for (let i = 1; i < P.length; i += 3) P[i] = (base[i] - YMIN) * e; for (let i = 1; i < WP.length; i += 3) WP[i] = (wb[i] - YMIN) * e;
  geo.attributes.position.needsUpdate = true; geo.computeVertexNormals(); geo.attributes.normal.array.set(WN, NW0 * 9); geo.attributes.normal.needsUpdate = true; wg.attributes.position.needsUpdate = true; if (typeof lvis === 'function') lvis(); if (typeof evis === 'function') evis(); wire.geometry.dispose(); wire.geometry = new THREE.WireframeGeometry(geo); document.getElementById('exv').textContent = e + '×'; }}
setEx(1); document.getElementById('ex').oninput = (ev) => setEx(+ev.target.value);
document.getElementById('wire').onchange = (ev) => wire.visible = ev.target.checked; document.getElementById('walls').onchange = (ev) => wm.visible = ev.target.checked;
let lo = Infinity, hi = -Infinity; for (let i = 1; i < base.length; i += 3) {{ lo = Math.min(lo, base[i]); hi = Math.max(hi, base[i]); }}
document.getElementById('h').onchange = (ev) => {{ const c = new THREE.Color(); for (let v = 0; v < base.length / 3; v++) {{
  if (ev.target.checked) {{ c.setHSL(0.7 * (1 - (base[v*3+1] - lo) / (hi - lo)), 0.75, 0.5); Cc[v*3] = c.r; Cc[v*3+1] = c.g; Cc[v*3+2] = c.b; }} else {{ Cc[v*3] = C0[v*3]; Cc[v*3+1] = C0[v*3+1]; Cc[v*3+2] = C0[v*3+2]; }} }}
  geo.attributes.color.needsUpdate = true; }};
const qs = new URLSearchParams(location.search);
if (qs.get('ex')) {{ document.getElementById('ex').value = qs.get('ex'); setEx(+qs.get('ex')); }}
if (qs.get('h')) {{ document.getElementById('h').checked = true; document.getElementById('h').onchange({{target:{{checked:true}}}}); }}
if (qs.get('top')) {{ document.getElementById('top').checked = true; lmat.depthTest = false; lmat.needsUpdate = true; }}
if (qs.get('walls')) {{ wm.visible = true; document.getElementById('walls').checked = true; }}
if (qs.get('at')) {{ const [x, z, y, d, el, hd] = qs.get('at').split(',').map(Number); const t = new THREE.Vector3(x - {cx}, (y - YMIN) * EX, z - {cz}); const H = (hd || 45) * Math.PI / 180, E = (el || 35) * Math.PI / 180;
  ctl.target.copy(t); cam.position.set(t.x - Math.sin(H) * Math.cos(E) * d, t.y + Math.sin(E) * d, t.z + Math.cos(H) * Math.cos(E) * d); ctl.update(); }}
const pl = document.getElementById('pins');
PINS.forEach(p => {{ const d = document.createElement('div'); d.textContent = p.label; d.onclick = () => {{ const t = new THREE.Vector3(p.x, (p.y - YMIN) * EX, p.z); ctl.target.copy(t); cam.position.set(t.x - 45, t.y + 35, t.z + 45); ctl.update(); }}; pl.appendChild(d); }});
const lr = new CSS2DRenderer(); lr.setSize(innerWidth, innerHeight); lr.domElement.style.position = 'absolute'; lr.domElement.style.top = '0'; lr.domElement.style.pointerEvents = 'none'; document.body.appendChild(lr.domElement);
const LABELS = {json.dumps(LABELS)}; const labs = [];
function copyText(t, d) {{   // (click a label: its text to the clipboard; the label flashes 'copied')
  const done = () => {{ const o = d.textContent; d.textContent = 'copied'; d.style.background = '#2a7a3aee'; setTimeout(() => {{ d.textContent = o; d.style.background = '#000a'; }}, 700); }};
  const fall = () => {{ const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); done(); }};
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, fall); else fall(); }}
for (const [x, y, z, t] of LABELS) {{ const d = document.createElement('div'); d.textContent = t; d.title = 'click to copy'; d.style.cssText = 'font:11px system-ui;color:#fff;background:#000a;padding:1px 4px;border-radius:3px;white-space:nowrap;pointer-events:auto;cursor:copy;user-select:none';
  d.addEventListener('pointerdown', e => e.stopPropagation()); d.addEventListener('click', e => {{ e.stopPropagation(); copyText(t, d); }});
  const o = new CSS2DObject(d); o.position.set(x, (y - YMIN) * EX + 1.2, z); o.userData = {{y}}; scene.add(o); labs.push(o); }}
function updLabels() {{ const on = document.getElementById('lab').checked; const R = Math.max(60, cam.position.distanceTo(ctl.target) * 0.9);
  for (const o of labs) {{ o.position.y = (o.userData.y - YMIN) * EX + 1.2; const dd = Math.hypot(o.position.x - ctl.target.x, o.position.z - ctl.target.z); o.visible = on && dd < R; }} }}
addEventListener('resize', () => {{ cam.aspect = innerWidth/innerHeight; cam.updateProjectionMatrix(); r.setSize(innerWidth, innerHeight); lr.setSize(innerWidth, innerHeight); }});
(function loop() {{ requestAnimationFrame(loop); updLabels(); r.render(scene, cam); lr.render(scene, cam); }})();
</script></body></html>"""
out = D / f'rm26_{A}.html'; out.write_text(html); print(out, round(out.stat().st_size / 1e6, 1), 'MB')
