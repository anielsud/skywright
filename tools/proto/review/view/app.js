// Road review: one work unit at a time. What the scan measured, what is unresolved, author an answer (pins or a level
// choice), see the re-solved result at once. Server: ../serve.py (port 8375).
import * as THREE from 'three';
import { OrbitControls } from '/vendor/addons/OrbitControls.js';
import { Chart, COL, coverLayers } from '/view/chart.js';
import { esc } from '/stages/view/util.js';

const $ = s => document.querySelector(s);
const STATE_NAMES = ['out', 'ground', 'seen', 'eased', 'hidden', 'no-data', 'mixed', 'post-scan'];
const STATE_COL = { 1: '#6d737b', 2: '#4e9be6', 3: '#62c4b8', 4: '#f08a3c', 5: '#9aa4b0', 6: '#b58cf0', 7: '#f06aa8', 8: '#5b8a72', 0: '#6d737b' };
const STATE_WORD = { 1: 'on the ground (measured)', 2: 'seen by the scan', 3: 'eased by rule (short, both ends measured)', 4: 'hidden (under a deck or in a tunnel)', 5: 'no scan data', 6: 'two surfaces mixed', 7: 'built after the 2017 scan', 8: 'closed by an approved default', 0: 'outside the scope' };
const NEUTRAL_COL = '#6d737b'; const warned = new Set();
// a state this page does not know: drawn neutral, warned once (never a crash)
const stCol = k => { if (k in STATE_COL) return STATE_COL[k]; if (!warned.has(k)) { warned.add(k); console.warn('review: unknown sample state', k, '- drawn neutral'); } return NEUTRAL_COL; };
const stWord = k => STATE_WORD[k] ?? `state ${k} (unknown to this page)`;
const PTS_COL = { 2: [0.69, 0.54, 0.35], 17: [0.25, 0.76, 0.91], 1: [0.55, 0.58, 0.61] };
const EFFORT = { S: 'small: a few minutes', M: 'medium: a sitting', L: 'large: a whole structure' };
const KIND_WORD = { pins: 'Height pins', level: 'Level', 'use-dem': 'Use the DEM', 'defer-to-game': 'Defer to today\'s game', note: 'Note', reopen: 'Reopened as decide (default overturned)', release: 'Reading is wrong here (not this road)' };

// ------------------------------------------------------------------ state
let Q = null, FR = null, LIST = [], IDX = 0;
let UD = null, SOL = null, ANSW = [], SAVED = '[]', UNDO = [];
let SEL = { li: null, run: null, k: null }, SELPIN = null, MODE = null, REL = null;
let CX = 0, CZ = 0, EXAG = 1;
const hashU = () => new URLSearchParams(location.hash.slice(1)).get('u');
const hashW = () => new URLSearchParams(location.hash.slice(1)).get('w');
const USE_OVER = () => $('#useOver').checked;

// ------------------------------------------------------------------ three
const canvas = $('#gl'), view = $('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(devicePixelRatio || 1); renderer.setClearColor(0x121417);
const scene = new THREE.Scene(), world = new THREE.Group(); scene.add(world);
scene.add(new THREE.HemisphereLight(0xe6ecf2, 0x3a3e44, 1.2)); const sun = new THREE.DirectionalLight(0xffffff, 1.3); sun.position.set(-0.5, 0.8, -0.3); scene.add(sun);
const camera = new THREE.PerspectiveCamera(45, 1, 1, 30000);
const controls = new OrbitControls(camera, canvas); controls.screenSpacePanning = false; controls.maxPolarAngle = Math.PI * 0.495; controls.zoomToCursor = true;
const G = { ground: null, points: null, outl: null, roads: new THREE.Group(), pins: new THREE.Group(), ties: new THREE.Group(), sel: new THREE.Group(), marker: null };
world.add(G.roads, G.pins, G.ties, G.sel);
let need = false; const req = () => { if (!need) { need = true; requestAnimationFrame(render); } };
function render() { need = false; renderer.render(scene, camera); compass(); labels(); }
function resize() { const w = view.clientWidth, h = view.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); req(); }
new ResizeObserver(resize).observe(view);
controls.addEventListener('change', req);
const sc = (x, y, z) => new THREE.Vector3(x - CX, y, z - CZ);

// frame: game x, z <-> lat, lon (tools/proto/surface/common.py)
let CS = 1, SN = 0, KE = 1, KN = 1;
function setFrame(f) { const th = f.north * Math.PI / 180, R = 6371008.8, d2r = Math.PI / 180; CS = Math.cos(th); SN = Math.sin(th); KE = R * d2r * Math.cos(f.lat0 * d2r); KN = R * d2r; FR = f; }
function ll(x, z) { const E = CS * x - SN * z, N = -SN * x - CS * z; return [FR.lat0 + N / KN, FR.lon0 + E / KE]; }
const NORTH = () => new THREE.Vector3(-SN, 0, -CS);             // north in the game frame
const heading = (dx, dz) => ((Math.atan2(CS * dx - SN * dz, -SN * dx - CS * dz) * 180 / Math.PI) + 360) % 360;

// ------------------------------------------------------------------ loading
const J = async (u, o) => { const r = await fetch(u, o); const d = await r.json(); if (!r.ok) throw new Error(d.error || r.status); return d; };
async function boot() {
  Q = await J('/api/queue'); setFrame(Q.frame);
  for (const w of Q.warnings || []) console.warn('review data:', w);
  patOptions();
  for (const id of ['#patSel', '#stSel', '#arSel']) $(id).onchange = () => { if (id !== '#patSel') patOptions(); buildList(); go(0, true); };
  buildList();
  let h = hashU(); const w = hashW();
  if (!h && w) { const r = await J('/api/way/' + encodeURIComponent(w)); h = r.units[0]; }   // (#w=<OSM way id>: survives unit id churn)
  if (h && !LIST.some(u => u.id === h)) { $('#stSel').value = 'all'; $('#arSel').value = ''; $('#patSel').value = ''; patOptions(); buildList(); }
  const k = Math.max(0, LIST.findIndex(u => u.id === h)); go(k, true);
}
// the queue's order of work: patterns in the final queue's order (work_pattern groups), open units by queue position, then the
// closed ones; counts and progress (accepted / drafts / open) per pattern for the current status and area filter
const pg = (us) => ({ acc: us.filter(u => u.pg === 'accepted').length, dr: us.filter(u => u.pg === 'draft').length, open: us.filter(u => u.st === 'open' && !u.pg).length });
function scoped() { const st = $('#stSel').value, ar = $('#arSel').value; return Q.units.filter(u => (st === 'all' || (st === 'open' ? u.st === 'open' : u.st !== 'open')) && (!ar || u.ar === ar)); }
function patOptions() {
  const us = scoped(), cur = $('#patSel').value, order = [...(Q.order || []), ...new Set(Q.units.map(u => u.p))].filter((p, i, a) => a.indexOf(p) === i && us.some(u => u.p === p));
  $('#patSel').innerHTML = `<option value="">every kind of place (${us.length})</option>` + order.map(p => { const g = us.filter(u => u.p === p), c = pg(g);
    return `<option value="${p}">${esc(Q.titles[p] || p)}: ${g.length} (${c.acc} accepted / ${c.dr} drafts / ${c.open} open)</option>`; }).join('');
  if ([...$('#patSel').options].some(o => o.value === cur)) $('#patSel').value = cur;
}
function buildList() {
  const p = $('#patSel').value, rank = Object.fromEntries((Q.order || []).map((q, i) => [q, i]));
  LIST = scoped().filter(u => !p || u.p === p).sort((a, b) => (a.st !== 'open') - (b.st !== 'open') || (a.q ?? 1e9) - (b.q ?? 1e9) || (rank[a.p] ?? 99) - (rank[b.p] ?? 99) || (a.id < b.id ? -1 : 1));
}
function progLine() {
  const u = LIST[IDX]; if (!u) return ''; const grp = LIST.filter(q => q.p === u.p && q.ar === u.ar), c = pg(grp);
  return `${esc(u.ar === 'new' ? 'New area' : "Today's baked area")} · ${esc(Q.titles[u.p] || u.p)}: <b>${c.acc}</b> accepted / <b>${c.dr}</b> drafts / <b>${c.open}</b> open of ${grp.length}${u.wi ? ` · work item ${u.wi}` : ''}`;
}
async function go(k, keepHash) {
  if (!LIST.length) { $('#head').innerHTML = '<p>No places match the filter.</p>'; return; }
  if (dirty() && !confirm('This place has unsaved changes. Leave without saving?')) return;
  IDX = (k + LIST.length) % LIST.length; const id = LIST[IDX].id;
  if (hashU() !== id && !(keepHash && hashW())) history.replaceState(null, '', '#u=' + id + (LIST[IDX].ways?.length ? '&w=' + LIST[IDX].ways[0] : ''));
  $('#pos').textContent = `${IDX + 1} of ${LIST.length}`; $('#prog').innerHTML = progLine(); status('loading ' + id + '…');
  UD = await J('/api/unit/' + id + (USE_OVER() ? '?over=1' : '')); SOL = UD.solved; ANSW = UD.answers.map(a => structuredClone(a)); SAVED = JSON.stringify(ANSW); UNDO = [];
  SEL = { li: null, run: null, k: null }; SELPIN = null; REL = null; setMode(null);
  const b = UD.box; CX = (b[0] + b[2]) / 2; CZ = (b[1] + b[3]) / 2;
  header(); clearScene(); buildRoads(); buildPins(); buildTies(); fit(); panels(); chartSel();
  status(''); loadEvidence(id); mapFollow();   // (the point count replaces this once the evidence is in)
  const H = new URLSearchParams(location.hash.slice(1)), sw = +H.get('sel');
  if (!sw) { const li = UD.lines.findIndex(l => l.in_unit); if (li >= 0) selectLine(li, UD.lines[li].unit.findIndex(u => u)); }   // (the first unresolved road, so the chart shows something)
  if (sw) { const li = UD.lines.findIndex(l => l.in_unit && l.way.some((w, k) => w === sw && l.unit[k])); const li2 = li >= 0 ? li : UD.lines.findIndex(l => l.way.includes(sw)); if (li2 >= 0) selectLine(li2, UD.lines[li2].way.findIndex((w, k) => w === sw && UD.lines[li2].unit[k])); }
  if (H.get('view') === 'north') northUp(false); if (H.get('view') === 'top') northUp(true);
  if (H.get('map') === '1') mapShow(true);
  if (H.get('cam')) { const c = H.get('cam').split(',').map(Number); controls.target.set(c[3] - CX, c[4] * EXAG, c[5] - CZ); camera.position.set(c[0] - CX, c[1] * EXAG, c[2] - CZ); controls.update(); }
}
async function loadEvidence(id) {
  const [gr, pts, ol] = await Promise.all([J(`/api/unit/${id}/ground`), fetch(`/api/unit/${id}/points`).then(r => r.arrayBuffer()), J(`/api/unit/${id}/outlines`)]);
  if (!UD || UD.unit.id !== id) return;
  buildGround(gr); buildPoints(pts); buildOutlines(ol, gr); req();
}
function clearScene() {
  for (const k of ['ground', 'points', 'outl']) if (G[k]) { world.remove(G[k]); G[k].geometry?.dispose(); G[k] = null; }
  for (const g of [G.roads, G.pins, G.ties, G.sel]) g.clear();
}

// ------------------------------------------------------------------ evidence: ground, points, outlines
let GRID = null;
function gridH(x, z) { if (!GRID) return null; const i = Math.floor((x - GRID.x0) / GRID.cell), j = Math.floor((z - GRID.z0) / GRID.cell); if (i < 0 || j < 0 || i >= GRID.nx || j >= GRID.nz) return null; return GRID.h[j * GRID.nx + i]; }
function buildGround(g) {
  GRID = g; const { nx, nz, cell, x0, z0, h } = g, P = new Float32Array(nx * nz * 3), C = new Float32Array(nx * nz * 3), I = [];
  let lo = Infinity, hi = -Infinity; for (const v of h) if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, v = h[k] ?? lo; P.set([x0 + (i + 0.5) * cell - CX, v, z0 + (j + 0.5) * cell - CZ], k * 3);
    const t = (v - lo) / Math.max(1, hi - lo), c = 0.16 + 0.16 * t; C.set([c, c * 1.02, c * 1.05], k * 3);
  }
  for (let j = 0; j + 1 < nz; j++) for (let i = 0; i + 1 < nx; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; if (h[a] == null || h[b] == null || h[c] == null || h[d] == null) continue; I.push(a, c, b, b, c, d); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.BufferAttribute(C, 3)); geo.setIndex(I); geo.computeVertexNormals();
  G.ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.78, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 })); G.ground.renderOrder = -1;
  G.ground.visible = $('#gnd').checked; world.add(G.ground);
}
const PT_VS = `attribute vec3 color; attribute float cls; uniform float size; uniform float lo; uniform float hi; uniform float exag; uniform vec3 show; varying vec3 vC; varying float vK;
void main() { vC = color; float on = cls < 1.5 ? show.z : cls < 2.5 ? show.x : show.y; vK = (position.y >= lo && position.y <= hi) ? on : 0.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = size; }`;
const PT_FS = `varying vec3 vC; varying float vK; void main() { if (vK < 0.5) discard; vec2 q = gl_PointCoord * 2.0 - 1.0; if (dot(q, q) > 1.0) discard; gl_FragColor = vec4(vC, 1.0); }`;
const PU = { size: { value: 2.2 * (devicePixelRatio || 1) }, lo: { value: -1e9 }, hi: { value: 1e9 }, exag: { value: 1 }, show: { value: new THREE.Vector3(1, 1, 1) } };
function buildPoints(buf) {
  const n = new DataView(buf).getUint32(0, true), xyz = new Float32Array(buf, 4, n * 3), cls = new Uint8Array(buf, 4 + n * 12, n);
  const P = new Float32Array(n * 3), C = new Float32Array(n * 3), K = new Float32Array(n); let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { P[i * 3] = xyz[i * 3] - CX; P[i * 3 + 1] = xyz[i * 3 + 1]; P[i * 3 + 2] = xyz[i * 3 + 2] - CZ; const c = PTS_COL[cls[i]] || PTS_COL[1]; C.set(c, i * 3); K[i] = cls[i]; lo = Math.min(lo, xyz[i * 3 + 1]); hi = Math.max(hi, xyz[i * 3 + 1]); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.BufferAttribute(C, 3)); geo.setAttribute('cls', new THREE.BufferAttribute(K, 1));
  G.points = new THREE.Points(geo, new THREE.ShaderMaterial({ vertexShader: PT_VS, fragmentShader: PT_FS, uniforms: PU })); G.points.frustumCulled = false; world.add(G.points);
  if (!isFinite(lo)) { lo = 0; hi = 1; } lo = Math.floor(lo); hi = Math.ceil(hi);
  for (const el of [$('#sliceLo'), $('#sliceHi')]) { el.min = lo; el.max = hi; } $('#sliceLo').value = lo; $('#sliceHi').value = hi; slice();
  $('#status').textContent = `${n.toLocaleString()} scan points shown`;
}
function slice() { let a = +$('#sliceLo').value, b = +$('#sliceHi').value; if (a > b) [a, b] = [b, a]; PU.lo.value = a - 0.01; PU.hi.value = b + 0.01; $('#sliceOut').textContent = `${a}–${b} m`; req(); }
$('#sliceLo').oninput = slice; $('#sliceHi').oninput = slice;
document.querySelectorAll('#ptsGrp button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#ptsGrp button').forEach(q => q.classList.toggle('on', q === b)); const c = b.dataset.c;
  PU.show.value.set(c === 'all' || c === '2' ? 1 : 0, c === 'all' || c === '17' ? 1 : 0, c === 'all' || c === '1' ? 1 : 0); req();
});
function buildOutlines(o, g) {
  const P = [], C = [], col = { roadbed: [0.75, 0.77, 0.8], median: [0.45, 0.7, 0.45], transport_struct: [0.35, 0.75, 0.9] };
  for (const [name, rings] of Object.entries(o)) for (const r of rings) {
    for (let k = 0; k + 3 < r.length; k += 2) {
      const a = [r[k], r[k + 1]], b = [r[k + 2], r[k + 3]], ha = gridH(...a), hb = gridH(...b);
      if (ha == null || hb == null) continue; P.push(a[0] - CX, ha + 0.25, a[1] - CZ, b[0] - CX, hb + 0.25, b[1] - CZ); C.push(...col[name], ...col[name]);
    }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  G.outl = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.45 })); G.outl.visible = $('#outl').checked; world.add(G.outl);
}
$('#gnd').onchange = () => { if (G.ground) G.ground.visible = $('#gnd').checked; req(); };
$('#outl').onchange = () => { if (G.outl) G.outl.visible = $('#outl').checked; req(); };
$('#gameRef').onchange = () => { if (G.game) G.game.visible = $('#gameRef').checked; req(); };

// ------------------------------------------------------------------ roads (ribbons at the road's width, coloured by state)
const finalOf = li => { const ln = UD.lines[li], s = SOL.lines[ln.id]; return s ? s.final : ln.h.map((v, k) => (ln.verdict[k] === 1 || ln.verdict[k] === 2) && ln.state[k] !== 7 && ln.state[k] !== 8 && !(ln.over?.[k] && !USE_OVER()) ? v : null); };
const roleOf = li => SOL.lines[UD.lines[li].id]?.role || null;
// the scene: every unit with unresolved road in view is solved (server serve.solved) and editable here
const solL = li => SOL.lines[UD.lines[li].id] || null;
const ownerOf = (li, k) => solL(li)?.uid?.[k] ?? null;          // the unit that solves this sample (any unit in view), or null
const editable = (li, k) => ownerOf(li, k) != null;
const lineEditable = li => (solL(li)?.uid || []).some(u => u);
const relOf = (li, k) => !!solL(li)?.rel?.[k];                   // released: the owner said this reading is not this road
const unitWord = u => { const q = (SOL.scene || []).find(x => x.id === u); return q?.names?.length ? q.names[0] : 'unnamed road'; };
// heights to draw: final, with gaps (not this unit's, unmeasured) bridged straight between their measured ends
function drawH(li) {
  const f = finalOf(li).slice(), ln = UD.lines[li], S = ln.s;
  let k = 0; while (k < f.length) { if (f[k] != null) { k++; continue; } let a = k; while (k < f.length && f[k] == null) k++;
    const ha = a > 0 ? f[a - 1] : null, hb = k < f.length ? f[k] : null;
    for (let j = a; j < k; j++) f[j] = ha != null && hb != null ? ha + (hb - ha) * (S[j] - S[a - 1]) / (S[k] - S[a - 1]) : (ha ?? hb ?? ln.dem[j]); }
  return f;
}
function sampleColor(li, k, warnSet) {
  const ln = UD.lines[li], role = roleOf(li);
  if (editable(li, k)) { if (role && role[k] === 'deferred') return '#7d8590'; if (role && finalOf(li)[k] == null) return '#3b4047'; if (warnSet.has(k)) return '#ff4d4d';
    if (role && role[k] === 'rule') return '#7fc79b'; if (relOf(li, k)) return '#f08a3c'; return ln.state[k] === 7 ? '#f06aa8' : ln.state[k] === 6 ? '#b58cf0' : '#f08a3c'; }
  if (relOf(li, k)) return '#3b4047';
  return stCol(ln.state[k]);
}
function warnSamples(li) {
  const ln = UD.lines[li], f = finalOf(li), out = new Set(), gm = UD.limits.grade_max_pct / 100, gmin = UD.limits.gap_min_m;
  for (let k = 1; k < ln.n; k++) { if (!(editable(li, k) || editable(li, k - 1)) || f[k] == null || f[k - 1] == null) continue; if (Math.abs((f[k] - f[k - 1]) / Math.max(0.5, ln.s[k] - ln.s[k - 1])) > gm) { out.add(k); out.add(k - 1); } }
  for (let k = 0; k < ln.n; k++) { if (!editable(li, k) || f[k] == null) continue; const lay = coverLayers(ln, k, f[k]); if (lay.length && Math.min(...lay) - f[k] < gmin) out.add(k); }
  return out;
}
function ribbon(li, colorFn, lift = 0.15, widen = 1) {
  const ln = UD.lines[li], H = drawH(li), n = ln.n, P = new Float32Array(n * 6), C = new Float32Array(n * 6), I = [];
  const c3 = new THREE.Color();
  for (let k = 0; k < n; k++) {
    const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1); let tx = ln.x[b] - ln.x[a], tz = ln.z[b] - ln.z[a]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const w = Math.max(2.5, (ln.hw[k] || 4)) * widen, y = H[k] + lift;
    P.set([ln.x[k] - tz * w - CX, y, ln.z[k] + tx * w - CZ, ln.x[k] + tz * w - CX, y, ln.z[k] - tx * w - CZ], k * 6);
    c3.set(colorFn(k)); C.set([c3.r, c3.g, c3.b, c3.r, c3.g, c3.b], k * 6);
    if (k) I.push((k - 1) * 2, k * 2, (k - 1) * 2 + 1, (k - 1) * 2 + 1, k * 2, k * 2 + 1);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.BufferAttribute(C, 3)); geo.setIndex(I);
  const op = lineEditable(li) ? 1 : 0.5;
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: op < 1, opacity: op, depthWrite: op >= 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
}
function buildRoads() {
  G.roads.clear();
  UD.lines.forEach((ln, li) => { const ws = warnSamples(li); const m = ribbon(li, k => sampleColor(li, k, ws)); m.userData.li = li; G.roads.add(m); });
  // today's game roads (origin/main net.bin.gz, matched per sample by units.py): a thin green reference line
  const P = [];
  for (const ln of UD.lines) { const g = ln.game || []; for (let k = 1; k < ln.n; k++) if (g[k] != null && g[k - 1] != null && Math.abs(g[k] - g[k - 1]) < 3) P.push(ln.x[k - 1] - CX, g[k - 1] + 0.3, ln.z[k - 1] - CZ, ln.x[k] - CX, g[k] + 0.3, ln.z[k] - CZ); }
  if (P.length) { const gl = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(P, 3)), new THREE.LineBasicMaterial({ color: 0x7ee07e, transparent: true, opacity: 0.8 })); gl.visible = $('#gameRef')?.checked ?? true; G.roads.add(gl); G.game = gl; }
  buildSel(); req();
}
function buildSel() {
  G.sel.clear(); if (SEL.li == null) return;
  const ln = UD.lines[SEL.li], H = drawH(SEL.li), P = [];
  for (let k = 0; k < ln.n; k++) P.push(new THREE.Vector3(ln.x[k] - CX, H[k] + 0.6, ln.z[k] - CZ));
  G.sel.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(P), new THREE.LineBasicMaterial({ color: 0xffffff })));
  const r = SEL.run != null ? SOL.runs[SEL.run] : null;
  if (r && r.line === ln.id) { const Q2 = P.filter((_, k) => ln.s[k] >= r.s0 - 0.1 && ln.s[k] <= r.s1 + 0.1); if (Q2.length > 1) G.sel.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(Q2.map(p => p.clone().setY(p.y + 0.4))), new THREE.LineBasicMaterial({ color: 0xffd23f }))); }
}

// ------------------------------------------------------------------ pins
const pinKey = (aid, i) => `${aid}:${i}`;
function pinStation(ln, p) { const m = ln.wmap[String(p.way)]; if (!m) return null; const [off, fwd, L] = m, s = off + (fwd ? p.at_m : L - p.at_m); return s >= ln.s[0] - 0.5 && s <= ln.s[ln.n - 1] + 0.5 ? s : null; }
function atS(ln, s, arr) { const S = ln.s; let k = 1; while (k < ln.n - 1 && S[k] < s) k++; const a = k - 1, f = Math.max(0, Math.min(1, (s - S[a]) / ((S[k] - S[a]) || 1))); const va = arr[a], vb = arr[k]; return va == null ? vb : vb == null ? va : va + (vb - va) * f; }
function allPins() {   // [{key, a, i, li, s, h, p}]
  const out = [];
  for (const a of ANSW) (a.pins || []).forEach((p, i) => { for (let li = 0; li < UD.lines.length; li++) { const ln = UD.lines[li]; if (!lineEditable(li)) continue; const s = pinStation(ln, p); if (s != null) { out.push({ key: pinKey(a.id, i), a, i, li, s, h: p.h, p }); break; } } });
  return out;
}
function buildPins() {
  G.pins.clear();
  for (const P of allPins()) {
    const ln = UD.lines[P.li], x = atS(ln, P.s, ln.x), z = atS(ln, P.s, ln.z), sel = SELPIN === P.key;
    const m = new THREE.Mesh(new THREE.SphereGeometry(sel ? 2.2 : 1.7, 16, 12), new THREE.MeshLambertMaterial({ color: sel ? 0xffffff : 0xffd23f, emissive: 0x443300 }));
    m.position.set(x - CX, P.h + 1.7, z - CZ); m.userData.pin = P.key; G.pins.add(m);
    const g = gridH(x, z) ?? P.h - 5;
    G.pins.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x - CX, Math.min(g, P.h), z - CZ), new THREE.Vector3(x - CX, P.h + 1.7, z - CZ)]), new THREE.LineBasicMaterial({ color: 0xffd23f })));
  }
  req();
}

// ------------------------------------------------------------------ clearance ties and their numbers
let LABELS = [];
function buildTies() {
  G.ties.clear(); LABELS = [];
  for (const c of SOL.crossings || []) {
    const lo = Math.min(c.h_a, c.h_b), hi = Math.max(c.h_a, c.h_b), bad = c.warn.length > 0;
    G.ties.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([sc(c.x, lo, c.z), sc(c.x, hi, c.z)]), new THREE.LineBasicMaterial({ color: bad ? 0xff5d5d : 0xb58cf0 })));
    LABELS.push({ p: sc(c.x, (lo + hi) / 2, c.z), t: `${c.gap_m.toFixed(1)} m`, bad, ways: [c.a, c.b], near: c.gap_m < 10 });
  }
  for (const L of SOL.level || []) if (L.kind === 'order' && L.worst_m != null && L.x != null) {
    const ln = UD.lines.find(l => l.id === L.at_line); if (!ln) continue; const li = UD.lines.indexOf(ln), f = finalOf(li), k = ln.s.findIndex(s => Math.abs(s - L.at_s) < 0.01); if (k < 0 || f[k] == null) continue;
    const top = L.rel === 'under' ? f[k] + L.worst_m : f[k] - L.worst_m, bad = L.warn.length > 0;
    G.ties.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([sc(L.x, f[k], L.z), sc(L.x, top, L.z)]), new THREE.LineBasicMaterial({ color: bad ? 0xff5d5d : 0x62c4b8 })));
    LABELS.push({ p: sc(L.x, (f[k] + top) / 2, L.z), t: `${L.worst_m.toFixed(1)} m (asks ≥ ${L.min_gap_m})`, bad, always: true });
  }
}
const labelBox = document.createElement('div'); labelBox.style.cssText = 'position:absolute;inset:0;pointer-events:none;'; view.appendChild(labelBox);
function labels() {
  // numbers only where they matter: warnings, and the crossings of the selected road
  const selW = SEL.li != null ? new Set(UD.lines[SEL.li].way) : new Set(), w = view.clientWidth, h = view.clientHeight, used = []; let html = '';
  for (const L of LABELS) {
    if (!(L.bad || L.always || (L.near && L.ways && L.ways.some(q => selW.has(q))))) continue;
    const v = L.p.clone(); v.y *= EXAG; v.project(camera); if (v.z > 1) continue; const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h;
    if (used.some(([a, b]) => Math.abs(a - x) < 46 && Math.abs(b - y) < 14)) continue; used.push([x, y]);
    html += `<div style="position:absolute;left:${x + 6}px;top:${y - 8}px;font:600 11px system-ui;color:${L.bad ? '#ff7a7a' : '#d9c8ff'};text-shadow:0 0 3px #000,0 0 3px #000">${esc(L.t)}</div>`;
  }
  labelBox.innerHTML = html;
}

// ------------------------------------------------------------------ camera
function fit() {
  const b = UD.box, s = Math.max(b[2] - b[0], b[3] - b[1]); let hs = []; for (const ln of UD.lines) for (const v of ln.h) if (v != null) hs.push(v); hs.sort((a, b) => a - b);
  const y = hs.length ? hs[Math.floor(hs.length / 2)] : 0; controls.target.set(0, y * EXAG, 0);
  const n = NORTH(); camera.position.set(-n.x * s * 0.55, y * EXAG + s * 0.75, -n.z * s * 0.55); camera.up.set(0, 1, 0); controls.update(); req();
}
function northUp(top) {
  const t = controls.target, off = camera.position.clone().sub(t), d = off.length(), n = NORTH();
  const pol = top ? 0.001 : Math.max(0.15, Math.acos(Math.max(-1, Math.min(1, off.y / d))));
  camera.position.set(t.x - n.x * d * Math.sin(pol), t.y + d * Math.cos(pol), t.z - n.z * d * Math.sin(pol)); controls.update(); req();
}
$('#northUp').onclick = () => northUp(false); $('#topBtn').onclick = () => northUp(true); $('#resetBtn').onclick = () => fit();
function compass() {
  const t = controls.target.clone(), a = t.clone().project(camera), b = t.clone().add(NORTH().multiplyScalar(20)).project(camera);
  const ang = Math.atan2((b.y - a.y) * view.clientHeight, (b.x - a.x) * view.clientWidth) * 180 / Math.PI;   // screen angle of north (0 = right, 90 = up)
  $('#compass svg').style.transform = `rotate(${90 - ang}deg)`;
}
$('#exag').oninput = () => { const t = controls.target.y / EXAG; EXAG = +$('#exag').value; world.scale.y = EXAG; $('#exagOut').textContent = EXAG; controls.target.y = t * EXAG; controls.update(); req(); };

// ------------------------------------------------------------------ picking, hover, pin drag in 3D
const ray = new THREE.Raycaster(); const mouse = new THREE.Vector2();
function pick(e, objs) { const r = canvas.getBoundingClientRect(); mouse.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(mouse, camera); return ray.intersectObjects(objs, false)[0] || null; }
function nearestK(ln, x, z) { let k = 0, b = Infinity; for (let i = 0; i < ln.n; i++) { const d = Math.hypot(ln.x[i] - x, ln.z[i] - z); if (d < b) { b = d; k = i; } } return k; }
let DRAG3 = null, downAt = null;
canvas.addEventListener('pointerdown', e => {
  downAt = [e.clientX, e.clientY];
  const hp = pick(e, G.pins.children.filter(o => o.userData.pin));
  if (hp) { const key = hp.object.userData.pin; selectPin(key); const n = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    DRAG3 = { key, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(n, hp.object.getWorldPosition(new THREE.Vector3())) }; controls.enabled = false; canvas.setPointerCapture(e.pointerId); }
});
canvas.addEventListener('pointermove', e => {
  if (DRAG3) { const r = canvas.getBoundingClientRect(); mouse.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(mouse, camera);
    const p = new THREE.Vector3(); if (ray.ray.intersectPlane(DRAG3.plane, p)) { const h = Math.round((p.y / EXAG - 1.7) * 20) / 20; setPinH(DRAG3.key, h, false); pinTip(e, h); } return; }
  const hit = pick(e, G.roads.children.filter(o => o.isMesh)); const tip = $('#tip');
  if (hit) { const li = hit.object.userData.li, ln = UD.lines[li], pt = hit.point.clone(); pt.y /= EXAG; const k = nearestK(ln, pt.x + CX, pt.z + CZ), f = drawH(li)[k];
    tip.hidden = false; tip.style.left = (e.offsetX + 14) + 'px'; tip.style.top = (e.offsetY + 10) + 'px';
    tip.innerHTML = `<b>${esc(ln.name || ln.hwy)}</b> · ${esc(editable(li, k) ? 'unresolved' + (ownerOf(li, k) !== UD.unit.id ? ` (place ${ownerOf(li, k)})` : '') + ': ' + (relOf(li, k) ? 'reading released by you' : stWord(ln.state[k])) : relOf(li, k) ? 'reading released, not tied to an open place' : stWord(ln.state[k]))} · ${f != null ? f.toFixed(1) + ' m' : ''} · way ${ln.way[k]}`;
    canvas.style.cursor = MODE ? 'crosshair' : 'pointer'; } else { tip.hidden = true; canvas.style.cursor = MODE ? 'crosshair' : ''; }
});
canvas.addEventListener('pointerup', e => {
  if (DRAG3) { const k = DRAG3.key; DRAG3 = null; controls.enabled = true; $('#pinTip').hidden = true; const P = allPins().find(q => q.key === k); if (P) setPinH(k, P.h, true); return; }
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 4) return;     // a drag of the view, not a click
  const hit = pick(e, G.roads.children.filter(o => o.isMesh));
  if (!hit) { if (!MODE) { selectLine(null); selectPin(null); } return; }
  const li = hit.object.userData.li, ln = UD.lines[li], pt = hit.point.clone(); pt.y /= EXAG; const k = nearestK(ln, pt.x + CX, pt.z + CZ);
  if (MODE === 'pin') { addPinAt(li, ln.s[k], drawH(li)[k]); return; }
  if (MODE === 'release') { releaseClick(li, k); return; }
  if (MODE === 'under' || MODE === 'over') { levelRel(MODE, li); return; }
  selectLine(li, k);
});
function pinTip(e, h) { const t = $('#pinTip'); t.hidden = false; t.style.left = (e.offsetX + 16) + 'px'; t.style.top = (e.offsetY - 24) + 'px'; t.textContent = `${h.toFixed(2)} m`; }

// ------------------------------------------------------------------ selection
function runAt(li, s) { const id = UD.lines[li].id; return SOL.runs.findIndex(r => r.line === id && s >= r.s0 - 5.5 && s <= r.s1 + 5.5); }
function selectLine(li, k = null) {
  SEL.li = li; SEL.k = li == null ? null : k; SEL.run = li == null ? null : (k != null ? runAt(li, UD.lines[li].s[k]) : SOL.runs.findIndex(r => r.line === UD.lines[li].id));
  if (SEL.run < 0) SEL.run = null;
  buildSel(); chartSel(); panels(); links(); req();
}
function selectPin(key) { SELPIN = key; const P = allPins().find(q => q.key === key); if (P && P.li !== SEL.li) { SEL.li = P.li; SEL.run = runAt(P.li, P.s); buildSel(); } buildPins(); chartSel(); panels(); }

// ------------------------------------------------------------------ chart
const chart = new Chart($('#chart'), {
  onHover: k => { marker(k); if (k == null || SEL.li == null) { $('#readout').textContent = ''; return; } const ln = UD.lines[SEL.li], f = finalOf(SEL.li);
    const deck = f[k] != null ? coverLayers(ln, k, f[k]) : [];
    $('#readout').innerHTML = `at ${(ln.s[k] - ln.s[0]).toFixed(0)} m · road ${f[k] != null ? f[k].toFixed(2) + ' m' : '–'}${ln.h[k] != null ? ` (scan ${ln.h[k].toFixed(2)})` : ''}${ln.dropped?.[k] != null ? ` (reading ${ln.dropped[k].toFixed(2)} dropped by rule: ${ln.over[k] & 16 ? 'under_end, the ground under the road\'s own deck' : ln.over[k] & 32 ? 'beside_end, the rim of a cut beside the road' : ln.over[k] & 64 ? 'over_both, what is over the road (its own surface seen on both sides)' : ln.over[k] & 128 ? 'zone_cut_gap, the bare-earth DEM past a deck, outside the scan zone' : ln.over[k] & 8 ? 'over_end, the surface over the road at the end of a hidden stretch' : 'over_road, the deck of something over the road'})` : ''} · DEM ${ln.dem[k] != null ? ln.dem[k].toFixed(2) : '–'}${deck.length ? ` · deck over it ${Math.min(...deck).toFixed(2)} (gap ${(Math.min(...deck) - f[k]).toFixed(2)} m)` : ''} · ${esc(stWord(ln.state[k]))}`; },
  onPinDrag: (key, h, done) => setPinH(key, h, done),
  onPinSelect: key => selectPin(key),
  onAdd: (s, h) => { if (SEL.li != null) addPinAt(SEL.li, s, h); },
  onPick: s => { if (SEL.li == null) return; SEL.k = nearS(UD.lines[SEL.li], s); panels(); },   // (a click on the chart picks the point, e.g. a wrong reading)
  onRelClick: s => { if (SEL.li != null) releaseClick(SEL.li, nearS(UD.lines[SEL.li], s)); },
  onRelRange: (a, b) => { if (SEL.li != null) releaseRange(SEL.li, nearS(UD.lines[SEL.li], a), nearS(UD.lines[SEL.li], b)); },
});
const nearS = (ln, s) => { let k = 0, b = Infinity; for (let i = 0; i < ln.n; i++) { const d = Math.abs(ln.s[i] - s); if (d < b) { b = d; k = i; } } return k; };
function chartData() {
  if (SEL.li == null) return null; const li = SEL.li, ln = UD.lines[li], f = finalOf(li);
  const runs = SOL.runs.filter(r => r.line === ln.id), pins = allPins().filter(P => P.li === li).map(P => ({ key: P.key, s: P.s, h: P.h }));
  const cross = []; const ws = new Set(ln.way);
  for (const c of SOL.crossings || []) { const mine = ws.has(c.a) ? 'a' : ws.has(c.b) ? 'b' : null; if (!mine) continue; const k = nearestK(ln, c.x, c.z);
    const hs = mine === 'a' ? c.h_a : c.h_b, ho = mine === 'a' ? c.h_b : c.h_a; cross.push({ s: ln.s[k], h: ho, hself: hs, gap: Math.abs(ho - hs), warn: c.warn.length > 0 }); }
  const line = { ...ln, unit: ln.unit.map((_, k) => editable(li, k)) };   // (the chart draws every unit's solved stretches in view)
  return { line, final: f, role: roleOf(li), runs, pins, cross, limits: UD.limits, selPin: SELPIN, useOver: USE_OVER(), rel: solL(li)?.rel || null, relEdit: MODE === 'release' && REL && REL.li === li ? [ln.s[REL.ka], ln.s[REL.kb]] : null };
}
function chartSel() {
  const d = chartData(); if (!d) { chart.clear(); $('#roadTitle').textContent = 'Select a road to see its height profile.'; return; }
  const ln = d.line, r = SEL.run != null ? SOL.runs[SEL.run] : null;
  $('#roadTitle').innerHTML = `${esc(ln.name || ln.hwy)} <span class="hint">ways ${[...new Set(ln.way)].slice(0, 6).join(', ')}${r ? ` · unresolved stretch ${r.len_m} m, max grade ${r.max_grade_pct}%${r.min_gap_m != null ? `, ${r.min_gap_m} m under the deck` : ''}` : ''}</span>`;
  chart.set(d);
}
function marker(k) {
  if (G.marker) { world.remove(G.marker); G.marker = null; }
  if (k != null && SEL.li != null) { const ln = UD.lines[SEL.li], H = drawH(SEL.li); G.marker = new THREE.Mesh(new THREE.TorusGeometry(4, 0.5, 6, 24), new THREE.MeshBasicMaterial({ color: 0xffffff })); G.marker.rotation.x = Math.PI / 2; G.marker.position.set(ln.x[k] - CX, H[k] + 0.8, ln.z[k] - CZ); world.add(G.marker); }
  req();
}

// ------------------------------------------------------------------ editing answers
const dirty = () => JSON.stringify(ANSW) !== SAVED;
const snap = () => { UNDO.push(JSON.stringify(ANSW)); if (UNDO.length > 200) UNDO.shift(); };
const nid = () => 'a-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + Math.random().toString(16).slice(2, 8);
const locked = a => a.status === 'accepted';
function runStretches(run) {   // the run's OSM ways with the distance range along each (node order), one sample beyond either end
  const ln = UD.lines.find(l => l.id === run.line), by = {};
  for (let k = 0; k < ln.n; k++) { if (ln.s[k] < run.s0 - 5.5 || ln.s[k] > run.s1 + 5.5) continue; const w = ln.way[k]; (by[w] ||= []).push(ln.wd[k]); }
  return Object.entries(by).map(([w, d]) => ({ way: +w, from_m: Math.min(...d), to_m: Math.max(...d) }));
}
function mergeStretches(a, add) { for (const st of add) { const o = a.stretches.find(q => q.way === st.way); if (o) { o.from_m = Math.min(o.from_m, st.from_m); o.to_m = Math.max(o.to_m, st.to_m); } else a.stretches.push({ ...st }); } }
function workPins(run) {   // the session's pins answer for this run's place, else a draft pins answer already on these roads, else a new one
  const ws = new Set(runStretches(run).map(q => q.way)), here = q => q.kind === 'pins' && !locked(q) && (q.stretches || []).concat(q.pins || []).some(t => ws.has(t.way));
  let a = ANSW.find(q => here(q) && q._session); if (!a) a = ANSW.find(here); if (!a) a = ANSW.find(q => q.kind === 'pins' && !locked(q) && q._session && q._uid === (run.uid || UD.unit.id)); if (!a) { a = { id: nid(), kind: 'pins', status: 'draft', by: 'owner', reason: '', stretches: [], pins: [], _session: true, _uid: run.uid || UD.unit.id }; ANSW.push(a); } return a; }
function addPinAt(li, s, h) {
  const ln = UD.lines[li], ri = runAt(li, s);
  if (ri < 0) { flash('Pins go on unresolved stretches (orange). Click an orange road, or first mark a wrong reading with "This reading is wrong here".'); return; }
  const k = nearestK(ln, atS(ln, s, ln.x), atS(ln, s, ln.z)), way = ln.way[k], [off, fwd, L] = ln.wmap[String(way)];
  const at = Math.max(0, Math.min(L, fwd ? s - off : L - (s - off)));
  snap(); const a = workPins(SOL.runs[ri]); mergeStretches(a, runStretches(SOL.runs[ri]));
  a.pins.push({ way, at_m: +at.toFixed(2), h: +(+h).toFixed(2) }); SELPIN = pinKey(a.id, a.pins.length - 1); SEL.li = li; SEL.run = ri;
  changed();
}
function setPinH(key, h, done) {
  const P = allPins().find(q => q.key === key); if (!P) return;
  if (locked(P.a)) { if (done) flash('That answer is accepted (locked). Unlock it in the list to change it.'); buildPins(); chartSel(); return; }
  if (!DRAGGING) { snap(); DRAGGING = true; } P.a.pins[P.i].h = +h.toFixed(2); if (done) DRAGGING = false;
  buildPins(); solveSoon(); if (done) panels();
}
let DRAGGING = false;
function delPin() {
  const P = allPins().find(q => q.key === SELPIN); if (!P) { flash('Select a pin first (click it).'); return; }
  if (locked(P.a)) { flash('That answer is accepted (locked). Unlock it first.'); return; }
  snap(); P.a.pins.splice(P.i, 1); SELPIN = null; if (!P.a.pins.length && P.a._session) ANSW = ANSW.filter(q => q !== P.a); changed();
}
function selRun() { if (SEL.run == null) { flash('Select an unresolved (orange) stretch first: click it.'); return null; } return SOL.runs[SEL.run]; }
function addAnswer(kind, extra = {}) { const r = selRun(); if (!r) return; snap(); ANSW.push({ id: nid(), kind, status: 'draft', by: 'owner', reason: '', stretches: runStretches(r), pins: [], _session: true, ...extra }); changed(); }
function levelRel(rel, li2) {
  const r = SOL.runs[SEL.run], other = UD.lines[li2]; setMode(null);
  if (!r) return; if (other.id === r.line) { flash('Pick a different road.'); return; }
  const ways = [...new Set(other.way)];
  snap(); ANSW.push({ id: nid(), kind: 'level', status: 'draft', by: 'owner', reason: `${r.name} runs ${rel} ${other.name || other.hwy}.`, stretches: runStretches(r), pins: [], level: { [rel]: ways }, _session: true }); changed();
}
function changed() { buildPins(); panels(); chartSel(); solveSoon(); }
const _solved = () => { if (UD && UD.unit.status === 'closed') header(); };
let INFL = false, PEND = false;
async function solveSoon() {
  if (INFL) { PEND = true; return; } INFL = true; status('solving…');
  try { const r = await J(`/api/unit/${UD.unit.id}/solve`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers: ANSW.map(clean), use_over: USE_OVER() }) }); SOL = r.solved; }
  catch (e) { flash('Solve failed: ' + e.message); }
  INFL = false; buildRoads(); buildTies(); chartUpdate(); if (!DRAGGING) { _solved(); panels(); } status(dirty() ? 'unsaved changes' : '');
  const lone = ANSW.filter(a => a.kind === 'release' && SOL.scene_answers && !SOL.scene_answers.includes(a.id));
  if (lone.length) flash('That wrong-reading stretch does not reach an unresolved road here, so it changes nothing yet: make it reach the orange road.');
  if (PEND) { PEND = false; solveSoon(); }
}
function chartUpdate() { const d = chartData(); if (!d) return; if (chart.drag) chart.update({ line: d.line, final: d.final, role: d.role, runs: d.runs, cross: d.cross, rel: d.rel, relEdit: d.relEdit }); else chartSel(); }
const clean = a => { const o = { ...a }; delete o._session; delete o._uid; return o; };
async function save(accept) {
  if (accept) {
    const todo = ANSW.filter(a => !locked(a));
    if (!todo.length && !dirty()) { flash('Nothing to accept: add an answer first.'); return; }
    const w = SOL.warnings.length;
    if (!confirm(`Accept ${todo.length} answer(s) for this place? They become locked data.` + (w ? `\n\n${w} warning(s) are still showing (grade or clearance). Accept anyway?` : ''))) return;
    for (const a of todo) a.status = 'accepted';
  }
  const saved = JSON.parse(SAVED), ids = new Set(ANSW.map(a => a.id));
  const del = saved.filter(a => !ids.has(a.id)).map(a => a.id), up = ANSW.filter(a => JSON.stringify(a) !== JSON.stringify(saved.find(q => q.id === a.id))).map(clean);
  try { const r = await J(`/api/unit/${UD.unit.id}/save`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ upsert: up, delete: del, use_over: USE_OVER() }) });
    SOL = r.solved; ANSW = r.answers.map(a => structuredClone(a)); SAVED = JSON.stringify(ANSW); UNDO = []; flash(accept ? 'Accepted and saved.' : 'Saved as draft.');
    const act = ANSW.filter(a => a.kind !== 'note'), me = Q.units.find(u => u.id === UD.unit.id);
    if (me) me.pg = act.some(a => a.status === 'draft') ? 'draft' : act.length ? 'accepted' : null; $('#prog').innerHTML = progLine(); patOptions(); }
  catch (e) { flash('Save failed: ' + e.message); if (accept) for (const a of ANSW) if (!JSON.parse(SAVED).find(q => q.id === a.id && q.status === 'accepted')) a.status = 'draft'; }
  buildRoads(); buildPins(); buildTies(); panels(); chartSel(); status('');
}
function undo() { if (!UNDO.length) { flash('Nothing to undo.'); return; } ANSW = JSON.parse(UNDO.pop()); SELPIN = null; changed(); }
// ------------------------------------------------------------------ "this reading is wrong here" (a release answer)
// The owner says the scan's reading on a stretch is not this road (e.g. the street over a tunnel portal): the stretch becomes
// unresolved (orange) and takes pins; the fixed end moves out to the next reading still trusted. Deleting the answer undoes it.
const hasReading = (ln, k) => ln.h[k] != null && (ln.verdict[k] === 1 || ln.verdict[k] === 2);
function lineStretches(li, ka, kb) {   // samples ka..kb of a line as OSM way + distance ranges (node order)
  const ln = UD.lines[li], by = {}; if (ka > kb) [ka, kb] = [kb, ka];
  for (let k = ka; k <= kb; k++) (by[ln.way[k]] ||= []).push(ln.wd[k]);
  return Object.entries(by).map(([w, d]) => ({ way: +w, from_m: Math.min(...d), to_m: Math.max(...d) }));
}
function releaseDefault(li, k) {
  // from the click to the adjoining unresolved road: on this road the nearest orange sample; else the nearest junction with
  // an orange road; else just the clicked reading
  const ln = UD.lines[li]; let best = null;
  for (let j = 0; j < ln.n; j++) if (editable(li, j) && !relOf(li, j) && (best == null || Math.abs(j - k) < Math.abs(best - k))) best = j;
  if (best != null) return best === k ? [k, k] : best > k ? [k, best - 1] : [best + 1, k];
  let bj = null;
  for (const J of UD.joins || []) { const me = J.at.find(([l]) => l === li); if (!me) continue;
    if (!J.at.some(([l2, s2]) => l2 !== li && UD.lines[l2].s.some((q, j) => Math.abs(q - s2) < 3 && editable(l2, j)))) continue;
    const kn = nearS(ln, me[1]); if (bj == null || Math.abs(kn - k) < Math.abs(bj - k)) bj = kn; }
  if (bj != null) return [Math.min(k, bj), Math.max(k, bj)];
  return [k, k];
}
function releaseStart() {
  if (SEL.li == null || SEL.k == null) { flash('Click the road where the reading is wrong first.'); return; }
  const li = SEL.li, ln = UD.lines[li], k = SEL.k;
  if (!hasReading(ln, k)) { flash('There is no scan reading at that point to set aside. Click a measured road (blue, teal, grey or purple).'); return; }
  const [ka, kb] = releaseDefault(li, k);
  snap(); const a = { id: nid(), kind: 'release', status: 'draft', by: 'owner', reason: `The scan reading on ${ln.name || ln.hwy} here is not this road.`, stretches: lineStretches(li, ka, kb), pins: [], _session: true };
  ANSW.push(a); REL = { aid: a.id, li, ka, kb }; setMode('release'); changed();
}
function releaseSet(ka, kb) {
  const a = ANSW.find(q => q.id === REL?.aid); if (!a) { setMode(null); return; }
  if (ka > kb) [ka, kb] = [kb, ka]; REL.ka = ka; REL.kb = kb; a.stretches = lineStretches(REL.li, ka, kb); changed();
}
function releaseClick(li, k) {
  if (!REL) return; if (li !== REL.li) { flash(`Click ${UD.lines[REL.li].name || UD.lines[REL.li].hwy} to move an end of the wrong stretch, or Esc to finish.`); return; }
  snap(); if (Math.abs(k - REL.ka) <= Math.abs(k - REL.kb)) releaseSet(k, REL.kb); else releaseSet(REL.ka, k);
}
function releaseRange(li, ka, kb) { if (!REL || li !== REL.li) return; snap(); releaseSet(ka, kb); }
function setMode(m) { if (MODE === 'release' && m !== 'release') REL = null; MODE = m; $('#aPin').classList.toggle('on', m === 'pin'); $('#aRelease').classList.toggle('on', m === 'release'); chart.addMode = m === 'pin'; chart.relMode = m === 'release'; const el = $('#mode');
  const rn = REL ? (UD.lines[REL.li].name || UD.lines[REL.li].hwy) : '';
  el.hidden = !m; el.textContent = m === 'pin' ? 'Click an orange road (here or on the chart) to add a pin · Esc to stop' : m === 'release' ? `Wrong reading on ${rn}: click the road (here or on the chart) to move the nearer end, or drag across the chart · Esc when done` : m ? `Click the road that is ${m === 'under' ? 'over' : 'under'} the selected one · Esc to cancel` : ''; if (UD) chartSel(); }
$('#aPin').onclick = () => setMode(MODE === 'pin' ? null : 'pin');
$('#aRelease').onclick = () => { if (MODE === 'release') setMode(null); else releaseStart(); };
$('#aDelPin').onclick = delPin;
$('#aDem').onclick = () => addAnswer('use-dem', { reason: 'Follows the bare-earth ground here.' });
$('#aDefer').onclick = () => addAnswer('defer-to-game', { reason: 'Keep today\'s game geometry here for now.' });
$('#aDeck').onclick = () => addAnswer('level', { level: { surface: 'deck' }, reason: 'The road\'s own surface here is the deck.' });
$('#aGround').onclick = () => addAnswer('level', { level: { surface: 'ground' }, reason: 'The road\'s own surface here is the ground.' });
$('#aUnder').onclick = () => { if (selRun()) setMode('under'); };
$('#aOver').onclick = () => { if (selRun()) setMode('over'); };
$('#aNote').onclick = () => { const t = prompt('Note for this place:'); if (!t) return; const r = SEL.run != null ? SOL.runs[SEL.run] : null;
  snap(); ANSW.push({ id: nid(), kind: 'note', status: 'draft', by: 'owner', reason: t, stretches: r ? runStretches(r) : SOL.runs.filter(q => q.line != null).flatMap(runStretches), pins: [], _session: true }); changed(); };
$('#useOver').onchange = () => solveSoon();
$('#undo').onclick = undo; $('#saveDraft').onclick = () => save(false); $('#accept').onclick = () => save(true);
$('#prev').onclick = () => go(IDX - 1); $('#next').onclick = () => go(IDX + 1);
addEventListener('keydown', e => {
  if (e.target.matches('textarea, input[type=text]')) return;
  if (e.key === 'Escape') setMode(null);
  else if (e.key === 'ArrowLeft') go(IDX - 1); else if (e.key === 'ArrowRight') go(IDX + 1);
  else if (e.key === 'p' || e.key === 'P') setMode(MODE === 'pin' ? null : 'pin');
  else if (e.key === 'Delete' || e.key === 'Backspace') delPin();
  else if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); }
  else if (e.key === 's' && !e.ctrlKey && !e.metaKey) save(false);
});
addEventListener('beforeunload', e => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });

// ------------------------------------------------------------------ panels
function header() {
  const U = UD.unit, nm = U.names?.length ? U.names.slice(0, 3).join(' / ') : (U.group_name || 'an unnamed road');
  $('#head').innerHTML = `<h1>${esc(nm)}</h1><div class="sub">${esc(U.borough || '')}${U.group_name && U.group_name !== nm ? ' · ' + esc(U.group_name) : ''} · ${U.id}${U.example ? ' · the example for its kind' : ''}</div>
    <span class="pat">${esc(UD.title || U.pattern)}</span>
    <span class="lbl">What is unresolved, and why</span><p>${esc(U.why)}</p>
    <span class="lbl">How this place was grouped</span><p>${groupWords(U)}</p>
    <span class="lbl">What an answer looks like</span><p>${esc(U.answer)}</p>
    <span class="lbl">Effort</span><p><span class="eff">${esc(EFFORT[U.effort] || U.effort)}</span> (${esc(U.effort_why)})</p>
    ${closedBox(U)}
    ${U.status !== 'closed' && U.default?.proposed ? `<span class="lbl">Default</span><p class="dflt">${esc(U.default.proposed)} <br>Settles this place: <b class="bad">no</b> (${esc(U.default.check)})</p>` : ''}
    ${U.status !== 'closed' && !U.default?.proposed ? `<p class="dflt">${esc(U.default?.check || 'no default: decide individually')}</p>` : ''}
    <div id="results"></div>`;
  $('#reopenBtn')?.addEventListener('click', reopen);
  links();
}
function groupWords(U) {
  const others = (SOL.scene || []).filter(q => q.id !== U.id && q.in_view !== false), lk = q => `<a href="#u=${q.id}">${q.id}</a> (${esc(q.names?.[0] || 'unnamed road')})`;
  const inView = new Set(others.map(q => q.id)), sib = (UD.work_item_units || []).filter(q => !inView.has(q.id));
  return `Unresolved road within ${UD.link_m ?? 25} m of other unresolved road ${U.group_name ? `in the same structure (${esc(U.group_name)})` : 'with no mapped structure over it'} makes one place.`
    + (others.length ? ` Also in view, and answered from here: ${others.map(lk).join(', ')}.` : ' No other place is in view.')
    + (sib.length ? ` Work item ${U.work_item} also holds ${sib.map(lk).join(', ')}.` : '');
}
function closedBox(U) {
  if (U.status !== 'closed') return '';
  const reo = SOL.reopened?.length, res = U.resolution ? fmtRes(U.resolution) : '';
  return `<div class="closedbox"><div class="rule">${reo ? 'Reopened as decide by the owner (the default is overturned)' : 'Closed by an approved default'}</div>
    <div>${esc(U.resolved_by || '')}</div><div class="hint">${esc(U.default?.check || '')}${U.audited ? ' · in the audit sample' : ''}</div>
    ${res ? `<pre>${esc(res.slice(0, 700))}</pre>` : ''}
    <div class="hint">${reo ? 'The roads are solved as an open place now; delete the reopen answer to restore the default.' : 'The roads show the default\'s profile (green). If it is wrong here:'}</div>
    ${reo ? '' : '<button id="reopenBtn" title="Write an answer that overturns the default for this place: it becomes an open decide place">Overturn: reopen as decide…</button>'}</div>`;
}
// a resolution (units.py) in plain lines: "key: value", numbers to 2 decimals, lists one item a line
function fmtRes(o, ind = '') {
  const v = x => typeof x === 'number' ? (+x.toFixed(2)).toString() : x == null ? '–' : String(x);
  const out = [];
  for (const [k, x] of Object.entries(o)) {
    const key = k.replace(/_/g, ' ');
    if (Array.isArray(x)) { out.push(`${ind}${key}:`); for (const it of x) out.push(`${ind}  · ` + (it && typeof it === 'object' ? Object.entries(it).map(([a, b]) => `${a.replace(/_/g, ' ')} ${b && typeof b === 'object' ? Object.values(b).map(v).join('/') : v(b)}`).join(', ') : v(it))); }
    else if (x && typeof x === 'object') { out.push(`${ind}${key}:`); out.push(fmtRes(x, ind + '  ')); }
    else out.push(`${ind}${key}: ${v(x)}`);
  }
  return out.join('\n');
}
function reopen() {
  const t = prompt('Why is the default wrong here? (this reopens the place as a decide unit)'); if (!t) return;
  snap(); ANSW.push({ id: nid(), kind: 'reopen', status: 'draft', by: 'owner', reason: t, stretches: SOL.runs.filter(q => q.line != null && (q.uid || UD.unit.id) === UD.unit.id).flatMap(runStretches), pins: [], _session: true }); changed(); header(); panels();
}
function zoomFor() { const b = UD.box, ext = Math.max(b[2] - b[0], b[3] - b[1]), lat = UD.unit.lat * Math.PI / 180; return Math.max(15, Math.min(20, Math.floor(Math.log2(156543.03 * Math.cos(lat) * 640 / ext)))); }
function streetView() {
  const li = SEL.li ?? UD.lines.findIndex(l => l.in_unit); if (li < 0) return null; const ln = UD.lines[li];
  let ks = []; for (let k = 0; k < ln.n; k++) if (ln.unit[k]) ks.push(k); const k = ks.length ? ks[Math.floor(ks.length / 2)] : Math.floor(ln.n / 2);
  const a = Math.max(0, k - 1), b = Math.min(ln.n - 1, k + 1), [lat, lon] = ll(ln.x[k], ln.z[k]);
  return { url: `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat.toFixed(6)},${lon.toFixed(6)}&heading=${heading(ln.x[b] - ln.x[a], ln.z[b] - ln.z[a]).toFixed(0)}`, name: ln.name || ln.hwy };
}
function links() {
  const U = UD.unit, z = zoomFor(), sv = streetView();
  $('#links').innerHTML = `<a href="${U.osm}" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>
    <a href="https://www.google.com/maps/@?api=1&map_action=map&center=${U.lat},${U.lon}&zoom=${z}&basemap=satellite" target="_blank" rel="noopener noreferrer">Google Maps (satellite)</a>
    ${sv ? `<a href="${sv.url}" target="_blank" rel="noopener noreferrer" title="Street View on ${esc(sv.name)}, facing along it">Street View: ${esc(sv.name)}</a>` : ''}
    ${U.stage_link ? `<a href="${U.stage_link}" target="_blank" rel="noopener noreferrer">Stage browser</a>` : ''}`;
}
function fmtStretch(a) { return a.stretches.slice(0, 4).map(s => `#${s.way} ${s.from_m.toFixed(0)}–${s.to_m.toFixed(0)} m`).join(', ') + (a.stretches.length > 4 ? ` +${a.stretches.length - 4}` : ''); }
function levelWord(L) { if (!L) return ''; if (L.surface) return `own surface: the ${L.surface}`; if (L.one_deck) return 'both directions are one deck'; const r = L.under ? 'under' : 'over'; return `${r} ${(L.under || L.over).slice(0, 4).map(w => '#' + w).join(', ')}${(L.under || L.over).length > 4 ? '…' : ''}${L.min_gap_m ? `, at least ${L.min_gap_m} m apart` : ''}`; }
function panels() {
  const S = SOL, U = UD.unit;
  // results
  const row = (r, i) => `<tr data-i="${i}" class="${SEL.run === i ? 'sel' : ''}${moved(r) ? ' moved' : ''}"><td>${esc(r.name)}${r.deferred ? ' <span class="hint">(deferred)</span>' : ''}${r.pins ? ` · ${r.pins} pin${r.pins > 1 ? 's' : ''}` : ''}${moved(r) ? ` <span class="mv" title="How far this stretch moved from its saved solve because of the change on this page (not saved yet)">moved ${r.moved_m >= 99 ? '(newly solved or unsolved)' : r.moved_m.toFixed(2) + ' m'} by this change${r.line == null ? ', outside this view' : ''}</span>` : ''}</td><td>${r.len_m} m</td>
    <td class="${Math.abs(r.max_grade_pct) > UD.limits.grade_max_pct && !r.deferred ? 'bad' : ''}">${Math.abs(r.max_grade_pct).toFixed(1)}%</td><td class="${r.min_gap_m != null && r.min_gap_m < UD.limits.gap_min_m && !r.deferred ? 'bad' : ''}">${r.min_gap_m != null ? r.min_gap_m.toFixed(1) + ' m' : '–'}</td></tr>`;
  // grouped by place: this place first, then the others in view (all editable here), then the places solved together with
  // this one that are outside the view (their stretches only when the unsaved change moves them by more than 5 cm)
  const MOVED = 0.05, together = new Set(S.together || []), moved = r => r.moved_m != null && r.moved_m > MOVED && (r.uid || U.id) !== U.id;
  const shown = r => r.line != null || moved(r);
  const order = (S.scene || [{ id: U.id }]).map(q => q.id), groups = order.map(id => [id, S.runs.map((r, i) => [r, i]).filter(([r]) => (r.uid || U.id) === id && shown(r))]).filter(([, g]) => g.length);
  const tag = id => together.has(id) ? ' <span class="hint">· solved together with this place</span>' : '';
  const rows = groups.map(([id, g]) => `<tr class="grp"><td colspan="4">${id === U.id ? `<b>${id}</b> this place` : `<a href="#u=${id}" title="Open ${id} on its own">${id}</a> ${esc(unitWord(id))}${tag(id)}`}</td></tr>` + g.map(([r, i]) => row(r, i)).join('')).join('');
  const knock = S.runs.filter(moved);
  const warns = S.warnings.map(w => `<li>${w.uid && w.uid !== U.id ? `<span class="hint">${w.uid}</span> ` : ''}${esc(w.where)}: ${esc(w.what)}</li>`).join('');
  const ho = (S.handover || []).filter(h => (h.uid || U.id) === U.id);
  const nv = S.runs.filter(r => r.line != null).length, lk = id => `<a href="#u=${id}" title="Open ${id}">${id}</a> (${esc(unitWord(id))})`;
  const tog = (S.together || []).length ? `<p class="together">Solved together with ${S.together.map(lk).join(', ')}: their unresolved road meets this place's with no trusted reading between, so they are solved as one and agree where they meet. A change here moves them as far as the next trusted reading.</p>` : '';
  const kn = knock.length ? `<div class="mv">This unsaved change also moves ${knock.length} stretch${knock.length === 1 ? '' : 'es'} of ${[...new Set(knock.map(r => r.uid))].map(lk).join(', ')} by more than 5 cm (marked below).</div>` : '';
  const el = $('#results'); if (el) el.innerHTML = `${tog}<span class="lbl">Result now (${nv} unresolved stretch${nv === 1 ? '' : 'es'} in view)</span>${kn}
    <table class="res"><tr><th>road</th><th>length</th><th>steepest</th><th>under deck</th></tr>${rows}</table>
    ${ho.length ? `<div class="hint">Where the road leaves the area we rebuild, it is tied to today's game height: ${ho.map(h => `${esc(h.name)} ${h.h.toFixed(1)} m`).join(', ')}.</div>` : ''}
    ${warns ? `<ul class="warns">${warns}</ul>` : '<div class="good">No grade or clearance warnings.</div>'}
    ${S.open_into?.length ? `<div class="hint">Continues into unresolved road outside this place (not tied): ${[...new Set(S.open_into.map(o => o.road))].map(esc).join(', ')}</div>` : ''}
    ${S.open_cut?.length ? `<div class="hint">Not solved past ${UD.limits.open_hold_m ?? 30} m from the last fixed point (dark grey): a pin at the far end is needed.</div>` : ''}
    ${S.pins_ignored?.length ? `<div class="hint">${S.pins_ignored.length} pin(s) of these answers lie outside this place's unresolved stretches and apply elsewhere.</div>` : ''}`;
  document.querySelectorAll('table.res tr[data-i]').forEach(tr => tr.onclick = () => { const r = SOL.runs[+tr.dataset.i]; const li = UD.lines.findIndex(l => l.id === r.line); if (li < 0) { flash(`That stretch of ${r.uid} is outside this view: open ${r.uid} to see it.`); return; } SEL.li = li; SEL.run = +tr.dataset.i; buildSel(); chartSel(); panels(); links(); req(); });
  // answers
  const sel = SEL.run != null ? SOL.runs[SEL.run] : null;
  const sk = SEL.li != null && SEL.k != null ? SEL.k : null, sln = SEL.li != null ? UD.lines[SEL.li] : null;
  const meas = sln && sk != null && hasReading(sln, sk) && !relOf(SEL.li, sk) && (!editable(SEL.li, sk) || sln.state[sk] === 6);
  $('#selHint').innerHTML = (sel ? `Selected: <b>${esc(sel.name)}</b>${sel.uid && sel.uid !== U.id ? ` (place ${sel.uid})` : ''}, unresolved ${sel.len_m} m` : sln ? `Selected: <b>${esc(sln.name || sln.hwy)}</b>, measured here` : 'Click a road to select it. Orange roads are the unresolved ones; every orange road in view can be answered here.')
    + (meas ? `<br>Scan reading here: ${sln.h[sk].toFixed(1)} m. If that is not this road (e.g. the street over a tunnel), press <b>This reading is wrong here</b>.` : '');
  $('#aRelease').disabled = !(meas || MODE === 'release');
  const A = ANSW.map(a => `<div class="ans ${a.status} ${SELPIN && SELPIN.startsWith(a.id + ':') ? 'sel' : ''}" data-id="${a.id}">
      <div class="top"><span class="k">${esc(KIND_WORD[a.kind] || a.kind)}</span><span class="hint">${esc(levelWord(a.level))}</span><span class="st">${a.status}</span></div>
      ${a.pins?.length ? `<div class="pins">${a.pins.map((p, i) => `<span>${pinKey(a.id, i) === SELPIN ? '▶ ' : ''}${p.h.toFixed(2)} m <span class="hint">#${p.way} @${p.at_m.toFixed(0)} m${p.under ? ' under #' + p.under : ''}</span></span>`).join('')}</div>` : ''}
      <textarea placeholder="Why (in your words)" ${locked(a) ? 'disabled' : ''}>${esc(a.reason || '')}</textarea>
      <div class="meta">${esc(fmtStretch(a))}${a.by ? ' · ' + esc(a.by) : ''}${a.at ? ' · ' + esc(String(a.at).slice(0, 10)) : ''}${a.source ? ' · from ' + esc(a.source.split(' ').slice(-1)[0]) : ''}</div>
      <div class="row">${locked(a) ? `<button data-act="unlock">Unlock</button>` : `<button data-act="del">Delete</button>`}</div></div>`).join('');
  $('#answers').innerHTML = `<h3>Answers touching this place (${ANSW.length})</h3>${A || '<div class="hint">None yet.</div>'}`;
  document.querySelectorAll('#answers .ans').forEach(el => {
    const a = ANSW.find(q => q.id === el.dataset.id);
    el.querySelector('textarea').onchange = e => { snap(); a.reason = e.target.value; $('#dirty').textContent = dirty() ? 'Unsaved changes' : ''; };
    el.querySelector('[data-act=del]')?.addEventListener('click', () => { snap(); ANSW = ANSW.filter(q => q !== a); SELPIN = null; changed(); });
    el.querySelector('[data-act=unlock]')?.addEventListener('click', () => { if (!confirm('Unlock this accepted answer so it can be changed? It goes back to draft.')) return; snap(); a.status = 'draft'; changed(); });
  });
  $('#dirty').textContent = dirty() ? 'Unsaved changes' : '';
}
function flash(t) { const el = $('#status'); el.textContent = t; el.style.color = '#ffd772'; clearTimeout(flash.t); flash.t = setTimeout(() => { el.style.color = ''; el.textContent = dirty() ? 'unsaved changes' : ''; }, 4000); }
function status(t) { $('#status').textContent = t || ''; }
$('#legend3d').innerHTML = [['#f08a3c', 'unresolved (solved)'], ['#7fc79b', 'closed by a default (its profile)'], ['#ff4d4d', 'over a limit'], ['#3b4047', 'not solved: needs a pin'], ['#7d8590', 'deferred (drawn on the ground)'], ['#7ee07e', "today's game"], ['#5b8a72', 'closed (other units)'], ['#4e9be6', 'seen'], ['#62c4b8', 'eased by rule'], ['#b58cf0', 'mixed'], ['#f06aa8', 'post-scan'], ['#6d737b', 'ground']].map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('')
  + '<br>' + [['#b08a59', 'scan: ground'], ['#40c2e8', 'scan: deck'], ['#8c949c', 'scan: other']].map(([c, t]) => `<span><i class="pt" style="background:${c}"></i>${t}</span>`).join('') + '<span><i class="pt" style="background:#ffd23f"></i>pin</span>';

// ------------------------------------------------------------------ Google Maps beside (keyless embed, satellite)
let MAP = false;
// the keyless embed (https://www.google.com/maps?ll=..&z=..&t=k&output=embed) answers with a redirect carrying
// X-Frame-Options: SAMEORIGIN, so the page uses the redirect's target form directly (5e1 = satellite, 1d = view span in m)
function mapURL(lat, lon) { const z = UD ? zoomFor() : 17, d = 3018.04 * 2 ** (17 - z);
  return `https://www.google.com/maps/embed?origin=mfe&pb=!1m11!1m8!1m3!1d${d.toFixed(1)}!2d${lon.toFixed(6)}!3d${lat.toFixed(6)}!3m2!1i1024!2i768!4f13.1!5e1!6i${z}`; }
function mapFollow() { if (!MAP || !UD) return; $('#mapFrame').src = mapURL(UD.unit.lat, UD.unit.lon); }
function mapShow(on) { MAP = on; $('#mapPane').hidden = !on; $('#gutter').hidden = !on; $('#mapBtn').classList.toggle('on', on); try { localStorage.setItem('review.map', on ? '1' : ''); } catch (e) {} if (on) mapFollow(); resize(); }
$('#mapBtn').onclick = () => mapShow(!MAP); $('#mapClose').onclick = () => mapShow(false);
$('#mapCentre').onclick = () => { const t = controls.target, [lat, lon] = ll(t.x + CX, t.z + CZ); $('#mapFrame').src = mapURL(lat, lon); };
{ const gut = $('#gutter'); let drag = false; gut.onpointerdown = e => { drag = true; gut.setPointerCapture(e.pointerId); };
  gut.onpointermove = e => { if (!drag) return; const r = $('#split').getBoundingClientRect(); $('#mapPane').style.width = Math.max(200, Math.min(r.width - 300, r.right - e.clientX)) + 'px'; resize(); };
  gut.onpointerup = () => { drag = false; }; }
try { if (localStorage.getItem('review.map')) MAP = true; } catch (e) {}
if (MAP) { $('#mapPane').hidden = false; $('#gutter').hidden = false; $('#mapBtn').classList.add('on'); }

window.REVIEW = { chart, get UD() { return UD; }, get SOL() { return SOL; }, get ANSW() { return ANSW; }, selectLine, addPinAt, setPinH, northUp, mapShow, go: id => { const k = LIST.findIndex(u => u.id === id); if (k >= 0) go(k); } };
addEventListener('hashchange', async () => { let h = hashU(); if (!h && hashW()) h = (await J('/api/way/' + encodeURIComponent(hashW()))).units[0]; if (h && UD && h !== UD.unit.id) { const k = LIST.findIndex(u => u.id === h); if (k >= 0) go(k); else { $('#stSel').value = 'all'; $('#arSel').value = ''; $('#patSel').value = ''; patOptions(); buildList(); go(Math.max(0, LIST.findIndex(u => u.id === h))); } } });
boot().catch(e => { console.error(e); $('#head').innerHTML = `<p class="bad">Failed to load: ${esc(e.message)}</p>`; });
