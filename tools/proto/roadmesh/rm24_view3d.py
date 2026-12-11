"""3D viewer: measured road mesh + stage-1/2 fills + underpass fills (rm22) + scan points around each underpass.
Forked from rm13_view.py. Usage: rm24_view3d.py C -> out/rm24_C.html
Original: 3D viewer for the road-surface mesh (rm9_<area>.npz): a single self-contained HTML page (three.js from a CDN).
Each triangle uses its own material's corner heights (so kerbs are real steps); kerb faces are the vertical quads where a
roadbed triangle meets a raised one along a shared edge. Usage: rm13_view.py A  ->  rm13_A.html"""
import base64, json, os, sys
from pathlib import Path
import numpy as np
D = Path(os.environ.get('RM_OUT', Path(__file__).parent / 'out')); A = sys.argv[1] if len(sys.argv) > 1 else 'A'
m = np.load(D / f'rm9_{A}.npz'); s = json.loads((D / f'rm9_{A}.json').read_text())
COL = {1: (0.36, 0.38, 0.41), 2: (0.85, 0.80, 0.69), 3: (0.37, 0.62, 0.33), 4: (0.23, 0.43, 0.65)}
KERB = (0.62, 0.62, 0.60)
pos, col, flag, kpos = [], [], [], []
cx = cz = None
for sh in ('ground', 'deck'):
    if f'{sh}_X' not in m: continue
    X, Y, T, tc = m[f'{sh}_X'], m[f'{sh}_Y'], m[f'{sh}_T'], m[f'{sh}_tc']; st = m[f'{sh}_struct'] if f'{sh}_struct' in m else np.zeros(len(T), bool)
    if cx is None: cx, cz = float(X[:, 0].mean()), float(X[:, 1].mean())
    h = Y[T, (tc - 1)[:, None]]                                   # (n,3) corner heights in each triangle's own material
    ok = np.all(np.isfinite(h), 1); T, tc, h, st = T[ok], tc[ok], h[ok], st[ok]
    P = np.stack([X[T, 0] - cx, h, X[T, 1] - cz], -1)              # (n,3,3)
    # keep three.js winding consistent (counter-clockwise seen from above, +y)
    cr = (P[:, 1, 0] - P[:, 0, 0]) * (P[:, 2, 2] - P[:, 0, 2]) - (P[:, 1, 2] - P[:, 0, 2]) * (P[:, 2, 0] - P[:, 0, 0])
    P[cr > 0] = P[cr > 0][:, [0, 2, 1]]
    pos.append(P.reshape(-1, 3)); c = np.array([COL[int(v)] for v in tc]); col.append(np.repeat(c, 3, 0)); flag.append(np.repeat(st.astype(np.float32), 3))
    # kerb faces: shared edges between a roadbed triangle and a raised (sidewalk/median/unmapped) one
    E = {}
    for k, f in enumerate(T):
        for a, b in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])): E.setdefault((min(a, b), max(a, b)), []).append(k)
    for (a, b), ks in E.items():
        if len(ks) != 2 or tc[ks[0]] == tc[ks[1]]: continue
        ca, cb = int(tc[ks[0]]) - 1, int(tc[ks[1]]) - 1
        ya0, ya1, yb0, yb1 = Y[a, ca], Y[a, cb], Y[b, ca], Y[b, cb]
        if not np.all(np.isfinite([ya0, ya1, yb0, yb1])) or max(abs(ya0 - ya1), abs(yb0 - yb1)) < 0.02: continue
        pa, pb = X[a] - [cx, cz], X[b] - [cx, cz]
        q = [(pa[0], ya0, pa[1]), (pb[0], yb0, pb[1]), (pb[0], yb1, pb[1]), (pa[0], ya1, pa[1])]
        kpos += [q[0], q[1], q[2], q[0], q[2], q[3]]
pos = np.vstack(pos).astype(np.float32); col = np.vstack(col).astype(np.float32); flag = np.concatenate(flag).astype(np.float32)
kpos = np.asarray(kpos, np.float32).reshape(-1, 3)
def tri_layer(X3, T):
    if not len(T): return np.zeros((0, 3), np.float32)
    P = np.stack([X3[T][:, :, 0] - cx, X3[T][:, :, 2], X3[T][:, :, 1] - cz], -1); return P.reshape(-1, 3).astype(np.float32)
f1 = np.load(D / f'rm15_{A}.npz'); f2 = np.load(D / f'rm18_{A}.npz'); U = np.load(D / f'rm22_{A}.npz'); UR = json.loads((D / f'rm22_{A}.json').read_text())['fills']
L1, L2, LU = tri_layer(f1['X'], f1['T']), tri_layer(f2['X'], f2['T']), tri_layer(U['X'], U['T'])
pts = np.load(Path.home() / f'.cache/skywright-real/nyc/planimetric/2017/{A}_pts.npz'); PX = np.c_[pts['x'], pts['z']]
from scipy.spatial import cKDTree
near = np.zeros(len(PX), bool)
if len(U['X']):
    d, _ = cKDTree(U['X'][:, :2]).query(PX, distance_upper_bound=12); near = np.isfinite(d)
idx = np.flatnonzero(near)
if len(idx) > 400000: idx = np.random.default_rng(0).choice(idx, 400000, replace=False)
SP = np.c_[PX[idx, 0] - cx, pts['y'][idx], PX[idx, 1] - cz].astype(np.float32)
CL = {1: (0.6, 0.62, 0.65), 2: (0.18, 0.8, 0.44), 17: (1.0, 0.62, 0.11)}
SC = np.array([CL.get(int(c), (0.6, 0.6, 0.6)) for c in pts['cls'][idx]], np.float32) if len(idx) else np.zeros((0, 3), np.float32)
PINS = [{'label': f"{i}: {r['road'][:28]} ({r['length_m']} m)", 'x': r['mid'][0] - cx, 'z': r['mid'][1] - cz, 'y': float(np.mean(r['ends_m']))} for i, r in enumerate(UR)]
b64 = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()
ymin = float(np.percentile(pos[:, 1], 1))
info = {'area': A, 'tris': int(len(pos) // 3), 'kerb_tris': int(len(kpos) // 3), 'total': s['total_triangles'], 'ymin': ymin}
html = f"""<!doctype html><html><head><meta charset="utf-8"><title>Roads + fills, area {A}</title>
<style>html,body{{margin:0;height:100%;background:#15171a;overflow:hidden;font:13px -apple-system,system-ui,sans-serif;color:#e8edf2}}
#pins{{position:fixed;right:12px;top:12px;bottom:12px;overflow:auto;background:#0e1218d9;padding:8px 10px;border-radius:8px;width:290px}} #pins div{{cursor:pointer;padding:2px 4px;border-radius:4px}} #pins div:hover{{background:#2a3340}}
#ui{{position:fixed;left:12px;top:12px;background:#0e1218d9;padding:10px 12px;border-radius:8px;line-height:1.7;max-width:330px}}
#ui b{{font-weight:600}} label{{display:block;cursor:pointer}} .sw{{display:inline-block;width:11px;height:11px;border-radius:2px;margin-right:6px;vertical-align:-1px}}</style>
<script type="importmap">{{"imports":{{"three":"https://unpkg.com/three@0.160.0/build/three.module.js","three/addons/":"https://unpkg.com/three@0.160.0/examples/jsm/"}}}}</script></head>
<body><div id="ui"><b>Road surface from the 2017 scan, area {A}</b><br>
{info['tris']:,} surface triangles + {info['kerb_tris']:,} kerb-face triangles<br>
<span class="sw" style="background:#5c6169"></span>roadbed <span class="sw" style="background:#d9ccb0;margin-left:8px"></span>sidewalk
<span class="sw" style="background:#5f9e55;margin-left:8px"></span>median <span class="sw" style="background:#3b6ea6;margin-left:8px"></span>unmapped paved<br>
<span class="sw" style="background:#1f6feb"></span>stage-1 fill <span class="sw" style="background:#ff2d55;margin-left:8px"></span>stage-2 fill <span class="sw" style="background:#d600ff;margin-left:8px"></span>underpass fill<br><label><input type="checkbox" id="l1" checked> stage-1 fills</label><label><input type="checkbox" id="l2" checked> stage-2 fills</label><label><input type="checkbox" id="lu" checked> underpass fills</label><label><input type="checkbox" id="mm" checked> measured mesh</label><label><input type="checkbox" id="sp"> scan points near underpasses (green ground, orange deck, grey other)</label><label><input type="checkbox" id="wire"> wireframe</label>
<label><input type="checkbox" id="struct"> tint triangles on a structure (orange)</label>
<label><input type="checkbox" id="kerb" checked> kerb faces</label>
<label>height exaggeration <input type="range" id="ex" min="1" max="5" step="0.5" value="1"> <span id="exv">1×</span></label>
<span style="opacity:.7">drag: orbit · right-drag: pan · scroll: zoom · click a fill on the right to fly there</span></div><div id="pins"><b>Underpass fills ({len(PINS)})</b></div>
<script type="module">
import * as THREE from 'three'; import {{ OrbitControls }} from 'three/addons/controls/OrbitControls.js';
const dec = (s) => new Float32Array(Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer);
const P = dec("{b64(pos)}"), Cc = dec("{b64(col)}"), F = dec("{b64(flag)}"), K = dec("{b64(kpos)}");
const YMIN = {ymin}; const L1 = dec("{b64(L1)}"), L2 = dec("{b64(L2)}"), LU = dec("{b64(LU)}"), SP = dec("{b64(SP)}"), SC = dec("{b64(SC)}"); const PINS = {json.dumps(PINS)};
const r = new THREE.WebGLRenderer({{antialias:true}}); r.setPixelRatio(devicePixelRatio); r.setSize(innerWidth, innerHeight); document.body.appendChild(r.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x15171a);
const cam = new THREE.PerspectiveCamera(50, innerWidth/innerHeight, 0.5, 5000); cam.position.set(-220, 260, 260);
const ctl = new OrbitControls(cam, r.domElement); ctl.target.set(0, 0, 0); ctl.update();
scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x2a2620, 1.1)); const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(-200, 400, 150); scene.add(sun);
const base = P.slice(); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
const col0 = Cc.slice(); geo.setAttribute('color', new THREE.BufferAttribute(Cc, 3)); geo.computeVertexNormals();
const mat = new THREE.MeshStandardMaterial({{vertexColors:true, roughness:0.95, metalness:0, flatShading:true, side:THREE.DoubleSide}});
const mesh = new THREE.Mesh(geo, mat); scene.add(mesh);
const kbase = K.slice(); const kg = new THREE.BufferGeometry(); kg.setAttribute('position', new THREE.BufferAttribute(K, 3)); kg.computeVertexNormals();
const kmesh = new THREE.Mesh(kg, new THREE.MeshStandardMaterial({{color:0x9e9e99, roughness:0.9, side:THREE.DoubleSide, flatShading:true}})); scene.add(kmesh);
const wire = new THREE.LineSegments(new THREE.WireframeGeometry(geo), new THREE.LineBasicMaterial({{color:0x000000, transparent:true, opacity:0.35}})); wire.visible = false; scene.add(wire);
const layers = [];
function addLayer(A, color, id) {{ const g = new THREE.BufferGeometry(); const b = A.slice(); g.setAttribute('position', new THREE.BufferAttribute(A, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({{color, roughness:0.9, flatShading:true, side:THREE.DoubleSide, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2}}));
  const w = new THREE.LineSegments(new THREE.WireframeGeometry(g), new THREE.LineBasicMaterial({{color:0xffffff, transparent:true, opacity:0.25}})); m.add(w);
  scene.add(m); layers.push([A, b, g, w]); document.getElementById(id).onchange = (ev) => m.visible = ev.target.checked; }}
addLayer(L1, 0x1f6feb, 'l1'); addLayer(L2, 0xff2d55, 'l2'); addLayer(LU, 0xd600ff, 'lu');
const spb = SP.slice(); const spg = new THREE.BufferGeometry(); spg.setAttribute('position', new THREE.BufferAttribute(SP, 3)); spg.setAttribute('color', new THREE.BufferAttribute(SC, 3));
const spts = new THREE.Points(spg, new THREE.PointsMaterial({{size:0.12, vertexColors:true}})); spts.visible = false; scene.add(spts);
document.getElementById('sp').onchange = (ev) => spts.visible = ev.target.checked;
function setEx(e) {{
  for (const [A, b, g, w] of layers) {{ for (let i = 1; i < A.length; i += 3) A[i] = (b[i] - YMIN) * e; g.attributes.position.needsUpdate = true; g.computeVertexNormals(); w.geometry.dispose(); w.geometry = new THREE.WireframeGeometry(g); }}
  for (let i = 1; i < SP.length; i += 3) SP[i] = (spb[i] - YMIN) * e; spg.attributes.position.needsUpdate = true; EX = e;
  for (let i = 1; i < P.length; i += 3) P[i] = (base[i] - YMIN) * e; for (let i = 1; i < K.length; i += 3) K[i] = (kbase[i] - YMIN) * e;
  geo.attributes.position.needsUpdate = true; geo.computeVertexNormals(); kg.attributes.position.needsUpdate = true; kg.computeVertexNormals();
  wire.geometry.dispose(); wire.geometry = new THREE.WireframeGeometry(geo); document.getElementById('exv').textContent = e + '×';
}}
let EX = 1; setEx(1);
document.getElementById('mm').onchange = (ev) => {{ mesh.visible = ev.target.checked; kmesh.visible = ev.target.checked && document.getElementById('kerb').checked; }};
const pl = document.getElementById('pins');
function fly(p) {{ const t = new THREE.Vector3(p.x, (p.y - YMIN) * EX, p.z); ctl.target.copy(t); cam.position.set(t.x - 45, t.y + 35, t.z + 45); ctl.update(); }}
PINS.forEach(p => {{ const d = document.createElement('div'); d.textContent = p.label; d.onclick = () => fly(p); pl.appendChild(d); }});
document.getElementById('ex').oninput = (ev) => setEx(+ev.target.value);
document.getElementById('wire').onchange = (ev) => wire.visible = ev.target.checked;
document.getElementById('kerb').onchange = (ev) => kmesh.visible = ev.target.checked;
document.getElementById('struct').onchange = (ev) => {{
  for (let v = 0; v < F.length; v++) {{ const on = ev.target.checked && F[v] > 0.5;
    Cc[v*3] = on ? 0.85 : col0[v*3]; Cc[v*3+1] = on ? 0.45 : col0[v*3+1]; Cc[v*3+2] = on ? 0.15 : col0[v*3+2]; }}
  geo.attributes.color.needsUpdate = true; }};
addEventListener('resize', () => {{ cam.aspect = innerWidth/innerHeight; cam.updateProjectionMatrix(); r.setSize(innerWidth, innerHeight); }});
(function loop() {{ requestAnimationFrame(loop); r.render(scene, cam); }})();
</script></body></html>"""
out = D / f'rm24_{A}.html'; out.write_text(html); print(out, round(out.stat().st_size / 1e6, 1), 'MB', info)
