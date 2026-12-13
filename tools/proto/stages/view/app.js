// Stage browser: renders whatever ../out/<AREA>/manifest.json lists (see ../SCHEMA.md). Knows nothing about the pipeline.
import * as THREE from 'three';
import { OrbitControls } from '/vendor/addons/OrbitControls.js';
import { U, fatLines, pointsObj, meshObj, imageObj, polyFill, Drape } from './gfx.js';
import { Profile } from './chart.js';
import { registerCats, catColor, hexRgb, makeRamp, summarize, fmtM, fmtN, esc } from './util.js';

const $ = s => document.querySelector(s);
const LIFT = 0.15;                // draped things sit this far above the surface
const DEF_RGB = hexRgb('#d0d4da');
const PIN_SVG = '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M9.8 1.5l4.7 4.7-1.2 1.2-.9-.3-2.6 2.6.3 2.6-1.2 1.2-2.4-2.4-3.4 3.4H2.4v-.7l3.4-3.4-2.4-2.4 1.2-1.2 2.6.3 2.6-2.6-.3-.9z"/></svg>';

// ---------------------------------------------------------------- state
const H0 = new URLSearchParams(location.hash.slice(1)), Q = new URLSearchParams(location.search);
const AREA = H0.get('area') || Q.get('area') || '_fixture';
const BASE = `../out/${encodeURIComponent(AREA)}/`;
const ST = { si: 0, vis: new Map(), pins: new Set(), road: null, cmp: false, exag: 1, ws: 1, ground: true };
let MAN, CX = 0, CZ = 0, BOX = [0, 0, 1, 1], SIZE = 600, LAYERS = new Map(), FINAL = null, DRAPE = null, DRAPE_GEOM = null, GROUND = null;
let ROADS = null, ROADS_P = null, ROAD_BY_ID = new Map(), SERIES = {}, SRC = {};

// ---------------------------------------------------------------- three
const canvas = $('#gl'), view = $('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(window.devicePixelRatio || 1); renderer.setClearColor(0x121417);
const scene = new THREE.Scene(), world = new THREE.Group(); scene.add(world);
scene.add(new THREE.HemisphereLight(0xe6ecf2, 0x3a3e44, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(-0.6, 0.8, -0.3); scene.add(sun);
const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 20000);
const controls = new OrbitControls(camera, canvas);
controls.screenSpacePanning = false; controls.maxPolarAngle = Math.PI * 0.49; controls.zoomToCursor = true;
const overlay = new THREE.Group(); world.add(overlay);   // selection highlight + chart marker
let needRender = false;
function render() { needRender = false; renderer.render(scene, camera); placeRoadLabel(); }
function req() { if (!needRender) { needRender = true; requestAnimationFrame(render); } }
const raf = () => new Promise(r => requestAnimationFrame(() => r()));
function resize() {
  const w = view.clientWidth, h = view.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
  renderer.getDrawingBufferSize(U.res.value); camDirty = true; req();
}
new ResizeObserver(resize).observe(view);
let camDirty = true;
controls.addEventListener('change', () => { camDirty = true; req(); writeHashSoon(); });

// ---------------------------------------------------------------- loading
const fetchJSON = async u => { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${r.status} ${u}`); return r.json(); };
const fetchBin = async (u, T) => { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${r.status} ${u}`); return new T(await r.arrayBuffer()); };
const rel = (file, from = '') => new URL(file, new URL(from || BASE, location.href)).href;
const toScene = (x, z) => [x - CX, z - CZ];

function meshData(L) {
  return L.meshP ??= (async () => {
    const url = rel(L.def.file), h = await fetchJSON(url);
    const [V, T, C] = await Promise.all([fetchBin(rel(h.v, url), Float32Array), fetchBin(rel(h.t, url), Uint32Array), h.tricat ? fetchBin(rel(h.tricat, url), Uint8Array) : null]);
    for (let i = 0; i < V.length; i += 3) { V[i] -= CX; V[i + 2] -= CZ; }
    return { h, V, T, C };
  })();
}
function load(L) {
  return L.loadP ??= (async () => {
    L.status = 'loading'; status();
    try {
      const t = L.def.type;
      if (t === 'mesh') L.data = await meshData(L);
      else if (t === 'image') L.data = await new THREE.TextureLoader().loadAsync(rel(L.def.file));
      else L.data = await fetchJSON(rel(L.def.file));
      build(L); L.status = 'ready';
    } catch (e) { console.error(e); L.status = 'error'; L.err = String(e.message || e); }
    status(); renderSide(); refresh(); return L;
  })();
}
function loadRoads() {
  if (!MAN.roads) return Promise.resolve(null);
  return ROADS_P ??= fetchJSON(rel(MAN.roads)).then(d => {
    ROADS = d; SERIES = d.series || {}; SRC = d.src || {};
    for (const [k, v] of Object.entries(SRC)) registerCats({ [k]: v.color });
    for (const r of d.roads || []) ROAD_BY_ID.set(String(r.id), r);
    return d;
  }).catch(e => { console.error(e); return null; });
}

// ---------------------------------------------------------------- building layer objects
const yAt = (L, x, z) => DRAPE ? DRAPE.h(x, z) + LIFT : (L.def.y0 ?? 0);

function build(L) {
  const t = L.def.type, d = L.data;
  if (t === 'lines') buildLines(L, d);
  else if (t === 'points') buildPoints(L, d);
  else if (t === 'whiskers') buildWhiskers(L, d);
  else if (t === 'polys') buildPolys(L, d);
  else if (t === 'image') { L.obj = imageObj(d, [...toScene(L.def.box[0], L.def.box[1]), ...toScene(L.def.box[2], L.def.box[3])], DRAPE_GEOM, L.def.y0 ?? 0); L.legend = imageLegend(L.def); }
  else if (t === 'mesh') buildMesh(L, d);
  else throw new Error('unknown layer type ' + t);
  L.obj.visible = false; world.add(L.obj);
}
function catLegend(used, cats, counts) {
  return [...used].map(c => `<span><i style="background:${catColor(c, cats)}"></i>${esc(c)}${counts ? `<span class="pc">${counts(c)}</span>` : ''}</span>`).join('');
}
function rampLegend(r, unit) {
  return `<div class="ramp"><div class="bar" style="background:${r.css}"></div><div class="ends"><span>${fmtM(r.lo)}</span>${r.div ? '<span>0</span>' : ''}<span>${fmtM(r.hi)} ${esc(unit || '')}</span></div></div>`;
}
function imageLegend(def) {
  if (def.legend) return def.legend.map(e => `<span><i style="background:${e.color}"></i>${esc(e.label)}</span>`).join('');
  if (def.ramp) return `<span class="mut">colour ramp ${fmtM(def.ramp.min)} → ${fmtM(def.ramp.max)} ${esc(def.ramp.unit || '')}</span>`;
  return '';
}
function vColor(it, k, ramp, cats, used) {
  if (ramp && it.val) { const v = it.val[k]; return v == null ? [0.35, 0.37, 0.4] : ramp.rgb(v); }
  const c = Array.isArray(it.cat) ? it.cat[k] : it.cat;
  if (c != null) { used.add(c); return hexRgb(catColor(c, cats)); }
  return DEF_RGB;
}

function buildLines(L, d) {
  registerCats(d.cats); const items = d.items || [], used = new Set();
  let ramp = null;
  if (items.some(it => it.val)) { const all = []; for (const it of items) if (it.val) for (const v of it.val) if (v != null) all.push(v); ramp = makeRamp(all, L.def.ramp || d.ramp); }
  const P = [], C = [], O = [], A = [], SI = [], step = DRAPE ? Math.max(1, DRAPE.cell * 2) : Infinity;
  items.forEach((it, ii) => {
    const xz = it.xz; if (!xz || xz.length < 2) return; const v0 = P.length / 3;
    for (let k = 0; k < xz.length; k++) {
      const [x, z] = toScene(xz[k][0], xz[k][1]), col = vColor(it, k, ramp, d.cats, used);
      const yk = it.y ? it.y[k] : null;
      if (yk == null && k > 0 && Number.isFinite(step)) {           // densify draped lines so they follow the surface
        const [px, pz] = toScene(xz[k - 1][0], xz[k - 1][1]), n = Math.floor(Math.hypot(x - px, z - pz) / step), pc = C.slice(-3);
        for (let j = 1; j < n; j++) { const f = j / n, xi = px + (x - px) * f, zi = pz + (z - pz) * f; P.push(xi, yAt(L, xi, zi), zi); C.push(...pc); O.push(k - 1); }
      }
      P.push(x, yk == null ? yAt(L, x, z) : yk, z); C.push(...col); O.push(k);
    }
    for (let v = v0; v < P.length / 3 - 1; v++) { A.push(v); SI.push(ii); }
  });
  const segs = new Float32Array(A.length * 6), cols = new Float32Array(A.length * 6);
  A.forEach((v, s) => { for (let q = 0; q < 6; q++) { segs[s * 6 + q] = P[v * 3 + q]; cols[s * 6 + q] = C[v * 3 + q]; } });
  L.obj = fatLines(segs, cols, { width: 2.5 }); L.segs = segs; L.cols = cols;
  L.pick = { kind: 'lines', P: Float32Array.from(P), A: Uint32Array.from(A), SI: Int32Array.from(SI), O: Int32Array.from(O), items };
  L.legend = ramp ? rampLegend(ramp, d.unit || L.def.unit) : catLegend(used, d.cats);
  L.count = `${fmtN(items.length)} lines`;
}
function buildPoints(L, d) {
  registerCats(d.cats); const xz = d.xz || [], n = xz.length, used = new Set(), P = new Float32Array(n * 3), C = new Float32Array(n * 3);
  const ramp = d.val ? makeRamp(d.val.filter(v => v != null), L.def.ramp || d.ramp) : null; const pseudo = { val: d.val, cat: d.cat };
  for (let i = 0; i < n; i++) {
    const [x, z] = toScene(xz[i][0], xz[i][1]), y = d.y && d.y[i] != null ? d.y[i] : yAt(L, x, z);
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; C.set(vColor(pseudo, i, ramp, d.cats, used), i * 3);
  }
  L.obj = pointsObj(P, C, { size: n > 400000 ? 1.5 : n < 5000 ? 6 : 2.5 });
  if (n <= 200000) L.pick = { kind: 'points', P, items: Array.from({ length: n }, (_, i) => ({ i, cat: d.cat?.[i], val: d.val?.[i], label: d.label?.[i], y: P[i * 3 + 1] })) };
  L.legend = ramp ? rampLegend(ramp, d.unit || L.def.unit) : catLegend(used, d.cats); L.count = `${fmtN(n)} points`;
}
function buildWhiskers(L, d) {
  const items = d.items || [], rules = d.rules || {}; registerCats(rules);
  const n = items.length, F = new Float32Array(n * 3), T = new Float32Array(n * 3), segs = new Float32Array(n * 6), cols = new Float32Array(n * 6), by = new Map();
  items.forEach((it, i) => {
    const [fx, fz] = toScene(it.from[0], it.from[2]), [tx, tz] = toScene(it.to[0], it.to[2]), c = hexRgb(catColor(it.rule ?? '?', rules));
    F.set([fx, it.from[1], fz], i * 3); T.set([tx, it.to[1], tz], i * 3); segs.set([fx, it.from[1], fz, tx, it.to[1], tz], i * 6); cols.set([...c, ...c], i * 6);
    const r = it.rule ?? '?'; if (!by.has(r)) by.set(r, []); by.get(r).push(Math.abs(it.d ?? Math.hypot(tx - fx, it.to[1] - it.from[1], tz - fz)));
  });
  const g = new THREE.Group(); g.add(fatLines(segs, cols, { width: 2, whisker: true, bias: 0.0008 }));
  g.add(pointsObj(F, cols.filter((_, k) => k % 6 < 3), { size: 5, p2: T, bias: 0.0009 }));
  L.obj = g;
  L.pick = { kind: 'whiskers', F, T, items };
  const all = [].concat(...by.values());
  L.stats = { all: summarize(all), rules: [...by.entries()].map(([r, ds]) => ({ rule: r, color: catColor(r, rules), ...summarize(ds) })).sort((a, b) => b.n - a.n) };
  L.legend = L.stats.rules.map(r => `<span><i style="background:${r.color}"></i>${esc(r.rule)}<span class="pc">${fmtN(r.n)}</span></span>`).join('');
  L.count = `${fmtN(n)} moves`;
}
function buildPolys(L, d) {
  registerCats(d.cats); const items = d.items || [], used = new Set(), TR = [], TC = [], segs = [], cols = [], A = [], SI = [], P = [];
  items.forEach((it, ii) => {
    if (!it.rings?.length) return; const col = it.cat != null ? (used.add(it.cat), hexRgb(catColor(it.cat, d.cats))) : DEF_RGB;
    const rings = it.rings.map(r => r.map(p => toScene(p[0], p[1])));
    const yv = (x, z) => it.y != null ? (Array.isArray(it.y) ? it.y[0] : it.y) : yAt(L, x, z);
    const outer = rings[0].map(p => new THREE.Vector2(p[0], p[1])), holes = rings.slice(1).map(r => r.map(p => new THREE.Vector2(p[0], p[1])));
    const tris = THREE.ShapeUtils.triangulateShape(outer, holes), flat = [...outer, ...holes.flat()];   // (it drops closing duplicates in place first)
    for (const tri of tris) for (const k of tri) { const p = flat[k]; TR.push(p.x, yv(p.x, p.y), p.y); TC.push(...col); }
    for (const r of rings) {
      const v0 = P.length / 3; for (const p of r) P.push(p[0], yv(p[0], p[1]), p[1]); P.push(r[0][0], yv(r[0][0], r[0][1]), r[0][1]);
      for (let v = v0; v < P.length / 3 - 1; v++) { A.push(v); SI.push(ii); for (let q = 0; q < 6; q++) segs.push(P[v * 3 + q]); cols.push(...col, ...col); }
    }
  });
  const g = new THREE.Group(); g.add(polyFill(new Float32Array(TR), new Float32Array(TC))); g.add(fatLines(new Float32Array(segs), new Float32Array(cols), { width: 1.5 }));
  L.obj = g; L.pick = { kind: 'polys', P: Float32Array.from(P), A: Uint32Array.from(A), SI: Int32Array.from(SI), items };
  L.legend = catLegend(used, d.cats, c => fmtN(items.filter(it => it.cat === c).length)); L.count = `${fmtN(items.length)} polygons`;
}
function buildMesh(L, { h, V, T, C }) {
  const cats = h.cats || {}; registerCats(Object.fromEntries(Object.entries(cats).map(([k, v]) => [v.label ?? k, v.color])));
  const rgb = new Map(), cr = k => { if (!rgb.has(k)) { const c = cats[k]; rgb.set(k, hexRgb(c?.color || catColor(c?.label ?? `cat ${k}`))); } return rgb.get(k); };
  L.obj = meshObj(V, T, C, cr);
  if (C) {
    const cnt = new Map(); for (const c of C) cnt.set(c, (cnt.get(c) || 0) + 1);
    L.legend = [...cnt.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => { const c = cats[k]; const lab = c?.label ?? `cat ${k}`;
      return `<span><i style="background:${c?.color || catColor(lab)}"></i>${esc(lab)}<span class="pc">${(100 * n / C.length).toFixed(n / C.length < 0.01 ? 1 : 0)}%</span></span>`; }).join('');
  } else L.legend = '';
  L.count = `${fmtN(T.length / 3)} triangles`;
}

// ---------------------------------------------------------------- visibility
const stage = () => MAN.stages[ST.si];
const keyOf = (s, l) => `${s.id}/${l.id}`;
function visSet(si) {
  const s = MAN.stages[si]; if (!ST.vis.has(s.id)) ST.vis.set(s.id, new Set(s.layers.filter(l => l.on).map(l => l.id))); return ST.vis.get(s.id);
}
function wanted() {
  const w = new Set(), s = stage(), v = visSet(ST.si);
  for (const l of s.layers) if (v.has(l.id)) w.add(keyOf(s, l));
  for (const k of ST.pins) if (LAYERS.has(k)) w.add(k);
  return w;
}
function ghosts() {
  const g = new Set(); if (!ST.cmp || ST.si === 0) return g; const p = MAN.stages[ST.si - 1];
  for (const l of p.layers) if (l.type === 'lines') g.add(keyOf(p, l)); return g;
}
function refresh() {
  const w = wanted(), gh = ghosts(), ps = [];
  for (const s of stage().layers) if (s.type === 'whiskers') ps.push(load(LAYERS.get(keyOf(stage(), s))));   // summary numbers need them
  for (const [k, L] of LAYERS) {
    const on = w.has(k), go = gh.has(k);
    if ((on || go) && L.status !== 'ready') ps.push(load(L));
    if (L.obj) L.obj.visible = on;
    if (go && L.obj && !L.ghost) { L.ghost = fatLines(L.segs, L.cols, { width: 1.5, opacity: 0.3, bias: 0.0002 }); world.add(L.ghost); }
    if (L.ghost) L.ghost.visible = go && !on;
  }
  if (ST.road != null) ps.push(loadRoads());
  if (GROUND) GROUND.visible = ST.ground && ![...LAYERS.values()].some(L => L.obj?.visible && (L.def.type === 'mesh' || L.def.type === 'image'));
  updateHighlight(); camDirty = true; req();
  return Promise.all(ps);
}

// ---------------------------------------------------------------- UI: rail + side
function renderRail() {
  const prev = ST.si > 0 ? MAN.stages[ST.si - 1] : null;
  $('#cmpTxt').textContent = prev ? `Overlay stage ${ST.si}` : 'Overlay previous'; $('#cmp').disabled = !prev;
  $('#cmp').parentElement.title = prev ? `Overlay the line layers of stage ${ST.si} (${prev.title || prev.id}) faintly, to compare` : 'This is the first stage';
  $('#stages').innerHTML = MAN.stages.map((s, i) => `<li data-i="${i}" class="${i === ST.si ? 'sel' : ''}">
    <span class="n">${i + 1}</span><div class="t">${esc(s.title || s.id)}</div><div class="sc">${esc(s.script || '')}</div>
    <div class="w">${esc(s.what || '')}</div><div class="lc">${s.layers.length} layer${s.layers.length === 1 ? '' : 's'}</div></li>`).join('');
  $('#stages').querySelectorAll('li').forEach(li => li.onclick = () => selectStage(+li.dataset.i));
  $('#stages li.sel')?.scrollIntoView({ block: 'nearest' });
}
function layerRow(L, inStage) {
  const on = inStage ? visSet(ST.si).has(L.def.id) : true, pinned = ST.pins.has(L.key);
  const st = L.status === 'loading' ? '<div class="st">loading…</div>' : L.status === 'error' ? `<div class="st err">could not load: ${esc(L.err)}</div>`
    : L.count ? `<div class="st">${L.count}${L.def.min != null ? ` · moves over ${fmtM(L.def.min)} m` : ''}</div>` : '';
  return `<li data-key="${esc(L.key)}" class="${on ? '' : 'off'}"><div class="row">
      <label><input type="checkbox" ${on ? 'checked' : ''}><span class="t" title="${esc(L.def.title || L.def.id)}">${esc(L.def.title || L.def.id)}</span><span class="ty">${esc(L.def.type)}</span></label>
      <button class="pin ${pinned ? 'on' : ''}" title="${pinned ? 'Unpin' : 'Pin: keep this layer visible on every stage'}">${PIN_SVG}</button></div>
    ${inStage ? '' : `<div class="from">from stage ${L.si + 1}: ${esc(L.stage.title || L.stage.id)}</div>`}
    ${st}<div class="lg">${L.legend || ''}</div></li>`;
}
function renderSide() {
  const s = stage(), Ls = s.layers.map(l => LAYERS.get(keyOf(s, l)));
  $('#layers').innerHTML = Ls.map(L => layerRow(L, true)).join('') || '<li class="st">This stage lists no layers.</li>';
  const pins = [...ST.pins].map(k => LAYERS.get(k)).filter(L => L && L.stage !== s);
  $('#pinnedSec').hidden = !pins.length; $('#pinned').innerHTML = pins.map(L => layerRow(L, false)).join('');
  for (const li of document.querySelectorAll('.layers li[data-key]')) {
    const L = LAYERS.get(li.dataset.key);
    li.querySelector('input').onchange = e => {
      if (L.stage === s) { const v = visSet(ST.si); e.target.checked ? v.add(L.def.id) : v.delete(L.def.id); }
      else if (!e.target.checked) ST.pins.delete(L.key);
      renderSide(); refresh(); writeHashSoon();
    };
    li.querySelector('.pin').onclick = () => {
      ST.pins.has(L.key) ? ST.pins.delete(L.key) : ST.pins.add(L.key);
      if (L.stage === s && ST.pins.has(L.key)) visSet(ST.si).add(L.def.id);
      renderSide(); refresh(); writeHashSoon();
    };
  }
  // "what this stage moved": every whiskers layer of the stage, with numbers by rule
  const W = Ls.filter(L => L.def.type === 'whiskers');
  $('#moved').innerHTML = W.length ? '<h3>What this stage moved</h3>' + W.map(L => {
    if (!L.stats) return `<div class="mv"><div class="h"><span class="t">${esc(L.def.title || L.def.id)}</span></div><div class="ld">${L.status === 'error' ? 'could not load' : 'counting…'}</div></div>`;
    const a = L.stats.all, rows = L.stats.rules.map(r => `<tr><td><i style="background:${r.color}"></i>${esc(r.rule)}</td><td>${fmtN(r.n)}</td><td>${fmtM(r.p50)}</td><td>${fmtM(r.p95)}</td><td>${fmtM(r.max)}</td></tr>`).join('');
    return `<div class="mv"><div class="h"><span class="t">${esc(L.def.title || L.def.id)}</span></div>${L.def.min != null ? `<div class="mn">moves over ${fmtM(L.def.min)} m · sizes are distances (|d|)</div>` : ''}
      <div class="big"><div><b>${fmtN(a.n)}</b><span>moved</span></div><div><b>${fmtM(a.p50)}</b><span>median m</span></div><div><b>${fmtM(a.p95)}</b><span>p95 m</span></div><div><b>${fmtM(a.max)}</b><span>max m</span></div></div>
      ${L.stats.rules.length ? `<table><tr><th>rule</th><th>count</th><th>median</th><th>p95</th><th>max</th></tr>${rows}</table>` : ''}</div>`;
  }).join('') : '';
}
function status() {
  const n = [...LAYERS.values()].filter(L => L.status === 'loading').length;
  $('#status').textContent = n ? `loading ${n} layer${n > 1 ? 's' : ''}…` : '';
}
function selectStage(i) {
  i = Math.max(0, Math.min(MAN.stages.length - 1, i)); if (i === ST.si && $('#stages li.sel')) return;
  ST.si = i; renderRail(); renderSide(); prof.setStage(stage().id); refresh(); writeHashSoon();
}

// ---------------------------------------------------------------- picking (screen space) + tooltip
let projCache = new Map();
function project() {
  if (!camDirty) return; camDirty = false; projCache = new Map(); world.updateMatrixWorld(); camera.updateMatrixWorld();
  const M = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(world.matrixWorld).elements;
  const w = view.clientWidth, h = view.clientHeight;
  const proj = (P) => {
    const n = P.length / 3, S = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], cw = M[3] * x + M[7] * y + M[11] * z + M[15];
      if (cw <= 0) { S[i * 2] = S[i * 2 + 1] = NaN; continue; }
      S[i * 2] = ((M[0] * x + M[4] * y + M[8] * z + M[12]) / cw * 0.5 + 0.5) * w; S[i * 2 + 1] = (0.5 - (M[1] * x + M[5] * y + M[9] * z + M[13]) / cw * 0.5) * h;
    }
    return S;
  };
  for (const [k, L] of LAYERS) {
    if (!L.obj?.visible || !L.pick) continue;
    if (L.pick.kind === 'whiskers') {
      const { F, T } = L.pick, E = new Float32Array(T.length); for (let i = 0; i < T.length; i++) E[i] = F[i] + (T[i] - F[i]) * ST.ws;
      projCache.set(k, { F: proj(F), T: proj(E) });
    } else projCache.set(k, { S: proj(L.pick.P) });
  }
}
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
function pickAt(px, py, wantRoad = false) {
  project(); let best = null, bd = 8;
  for (const [k, c] of projCache) {
    const L = LAYERS.get(k), p = L.pick;
    if (p.kind === 'whiskers') {
      if (wantRoad) continue; const { F, T } = c;
      for (let i = 0; i < p.items.length; i++) { const d = segDist(px, py, F[i * 2], F[i * 2 + 1], T[i * 2], T[i * 2 + 1]); if (d < bd) { bd = d; best = { L, i }; } }
    } else if (p.kind === 'points') {
      if (wantRoad) continue; const S = c.S;
      for (let i = 0; i < p.items.length; i++) { const d = Math.hypot(px - S[i * 2], py - S[i * 2 + 1]); if (d < bd) { bd = d; best = { L, i }; } }
    } else {
      const S = c.S;
      for (let s = 0; s < p.A.length; s++) {
        const a = p.A[s]; if (wantRoad && p.items[p.SI[s]].road == null) continue;
        const d = segDist(px, py, S[a * 2], S[a * 2 + 1], S[a * 2 + 2], S[a * 2 + 3]); if (d < bd) { bd = d; best = { L, i: p.SI[s], v: a }; }
      }
    }
  }
  return best;
}
const roadName = id => ROAD_BY_ID.get(String(id))?.name;
function tipHTML(h) {
  const L = h.L, it = L.pick.items[h.i], t = esc(L.def.title || L.def.id);
  if (L.pick.kind === 'whiskers') {
    const col = catColor(it.rule ?? '?', L.data.rules);
    return `<b><i style="background:${col}"></i>${esc(it.rule ?? 'move')}</b> moved <b>${fmtM(Math.abs(it.d))} m</b>${it.d < 0 ? ' <span class="m">(d = ' + fmtM(it.d) + ')</span>' : ''}<div class="m">${t}${it.road != null ? ` · ${esc(roadName(it.road) || 'road ' + it.road)}` : ''}</div>`;
  }
  if (L.pick.kind === 'points') return `<b>${it.label != null ? esc(it.label) : it.cat != null ? `<i style="background:${catColor(it.cat, L.data.cats)}"></i>${esc(it.cat)}` : 'point'}</b>${it.label != null && it.cat != null ? ` <span class="m">·</span> <i style="background:${catColor(it.cat, L.data.cats)}"></i>${esc(it.cat)}` : ''}${it.val != null ? ` <span class="m">·</span> ${fmtM(it.val)} ${esc(L.data.unit || '')}` : ''}
    <div class="m">${t} · height ${fmtM(it.y)} m</div>`;
  if (L.pick.kind === 'polys') return `<b><i style="background:${catColor(it.cat, L.data.cats)}"></i>${esc(it.cat ?? 'polygon')}</b> <span class="m">${esc(it.id ?? '')}</span><div class="m">${t}</div>`;
  const o = L.pick.O[h.v], cat = Array.isArray(it.cat) ? it.cat[o] : it.cat, val = it.val?.[o];
  const nm = it.name || (it.road != null ? roadName(it.road) : null) || it.id;
  return `<b>${esc(nm)}</b>${cat != null ? ` <span class="m">·</span> <i style="background:${catColor(cat, L.data.cats)}"></i>${esc(cat)}` : ''}${val != null ? ` <span class="m">·</span> ${fmtM(val)} ${esc(L.data.unit || '')}` : ''}
    <div class="m">${t}${it.road != null ? ' · click for its profile' : ''}</div>`;
}
const tip = $('#tip'); let hoverXY = null, hoverQueued = false;
function doHover() {
  hoverQueued = false; if (!hoverXY) { tip.hidden = true; return; }
  const h = pickAt(hoverXY[0], hoverXY[1]);
  if (!h) {
    const g = FINAL?.obj?.visible ? surfaceHit(hoverXY[0], hoverXY[1]) : null;
    if (!g) { tip.hidden = true; canvas.style.cursor = ''; return; }
    const k = DRAPE.cat(g.x, g.z), c = FINAL.data.h.cats?.[k], lab = c?.label ?? (k === 255 ? null : `cat ${k}`);
    tip.innerHTML = `<b>${lab ? `<i style="background:${c?.color || catColor(lab)}"></i>${esc(lab)}` : 'surface'}</b> <span class="m">·</span> ${fmtM(g.y)} m<div class="m">${esc(FINAL.def.title || FINAL.def.id)}</div>`;
    tip.hidden = false; canvas.style.cursor = '';
    const w = view.clientWidth, tw = tip.offsetWidth; tip.style.left = Math.min(w - tw - 8, hoverXY[0] + 14) + 'px'; tip.style.top = (hoverXY[1] + 14) + 'px'; return;
  }
  tip.innerHTML = tipHTML(h); tip.hidden = false; canvas.style.cursor = h.L.pick.items[h.i].road != null ? 'pointer' : '';
  const w = view.clientWidth, tw = tip.offsetWidth; tip.style.left = Math.min(w - tw - 8, hoverXY[0] + 14) + 'px'; tip.style.top = (hoverXY[1] + 14) + 'px';
}
let down = null, dragging = false;
canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; dragging = true; tip.hidden = true; });
window.addEventListener('pointerup', e => {
  dragging = false; if (!down) return; const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]); down = null;
  if (moved < 4 && e.target === canvas && e.button === 0) clickAt(e);
});
canvas.addEventListener('pointermove', e => {
  if (dragging) return; const r = canvas.getBoundingClientRect(); hoverXY = [e.clientX - r.left, e.clientY - r.top];
  if (!hoverQueued) { hoverQueued = true; requestAnimationFrame(doHover); }
});
canvas.addEventListener('pointerleave', () => { hoverXY = null; tip.hidden = true; });
// where a screen point meets the drape surface (scene coords, before height exaggeration)
function surfaceHit(px, py) {
  if (!DRAPE) return null; const w = view.clientWidth, h = view.clientHeight, ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(px / w * 2 - 1, 1 - py / h * 2), camera); world.updateMatrixWorld();
  const inv = world.matrixWorld.clone().invert(), o = ray.ray.origin.clone().applyMatrix4(inv), d = ray.ray.origin.clone().add(ray.ray.direction).applyMatrix4(inv).sub(o);
  return DRAPE.march(o, d);
}
async function clickAt(e) {
  const r = canvas.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
  const h = pickAt(px, py, true);
  if (h) return selectRoad(h.L.pick.items[h.i].road);
  // nearest road (roads.json) to where the click meets the surface
  await loadRoads(); if (!ROADS) return;
  let hit = surfaceHit(px, py);
  if (!hit) { const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(px / r.width * 2 - 1, 1 - py / r.height * 2), camera);
    const base = DRAPE ? DRAPE.base : 0; hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -base), new THREE.Vector3()); }
  if (!hit) return;
  let best = null, bd = Math.max(15, SIZE * 0.03);
  for (const rd of ROADS.roads) for (const p of rd.xz) { const d = Math.hypot(p[0] - CX - hit.x, p[1] - CZ - hit.z); if (d < bd) { bd = d; best = rd; } }
  if (best) selectRoad(best.id); else selectRoad(null);
}

// ---------------------------------------------------------------- selected road: highlight, label, profile
const prof = new Profile({ hCanvas: $('#hChart'), wCanvas: $('#wChart'), readout: $('#readout'), legend: $('#legend'), onHover: i => setMarker(i) });
const stageNum = id => { const i = MAN.stages.findIndex(s => s.id === id); return i < 0 ? null : i + 1; };
let marker = null, labelAt = null;
function roadY(rd, i) {
  for (const id of Object.keys(SERIES).reverse()) { const v = rd.y?.[id]?.[i]; if (v != null) return v; }
  const [x, z] = toScene(rd.xz[i][0], rd.xz[i][1]); return DRAPE ? DRAPE.h(x, z) : 0;
}
function setMarker(i) {
  if (marker) { overlay.remove(marker); marker.geometry.dispose(); marker = null; }
  const rd = ROAD_BY_ID.get(String(ST.road));
  if (i != null && rd) { const [x, z] = toScene(rd.xz[i][0], rd.xz[i][1]); marker = pointsObj(new Float32Array([x, roadY(rd, i) + LIFT, z]), new Float32Array(hexRgb('#ffffff')), { size: 20, overlay: true, ring: true }); overlay.add(marker); }
  req();
}
let hlObjs = [];
function updateHighlight() {
  for (const o of hlObjs) { overlay.remove(o); o.geometry.dispose(); } hlObjs = []; labelAt = null;
  if (ST.road == null) return;
  const segs = [];
  for (const L of LAYERS.values()) {
    if (!L.obj?.visible || !L.pick || L.pick.kind !== 'lines') continue; const p = L.pick;
    for (let s = 0; s < p.A.length; s++) if (String(p.items[p.SI[s]].road) === String(ST.road)) { const a = p.A[s] * 3; segs.push(...p.P.subarray(a, a + 6)); }
  }
  const rd = ROAD_BY_ID.get(String(ST.road));
  if (!segs.length && rd) for (let i = 0; i + 1 < rd.xz.length; i++) {
    const [ax, az] = toScene(rd.xz[i][0], rd.xz[i][1]), [bx, bz] = toScene(rd.xz[i + 1][0], rd.xz[i + 1][1]); segs.push(ax, roadY(rd, i) + LIFT, az, bx, roadY(rd, i + 1) + LIFT, bz);
  }
  if (!segs.length) return;
  const S = new Float32Array(segs), n = S.length / 6, dark = new Float32Array(n * 6).fill(0.04), yel = new Float32Array(n * 6);
  const y = hexRgb('#ffffff'); for (let i = 0; i < n * 2; i++) yel.set(y, i * 3);
  hlObjs = [fatLines(S, dark, { width: 9, opacity: 0.75, overlay: true }), fatLines(S, yel, { width: 3.5, overlay: true })];
  hlObjs[1].renderOrder = 22; for (const o of hlObjs) overlay.add(o);
  if (rd) { const m = Math.floor(rd.xz.length / 2), [x, z] = toScene(rd.xz[m][0], rd.xz[m][1]); labelAt = new THREE.Vector3(x, roadY(rd, m) + LIFT, z); }
  else { const m = Math.floor(n / 2) * 6; labelAt = new THREE.Vector3(S[m], S[m + 1], S[m + 2]); }
}
function placeRoadLabel() {
  const el = $('#roadLabel'); if (!labelAt || ST.road == null) { el.hidden = true; return; }
  const p = labelAt.clone().applyMatrix4(world.matrixWorld).project(camera);
  if (p.z > 1 || p.z < -1) { el.hidden = true; return; }
  el.hidden = false; el.style.left = ((p.x * 0.5 + 0.5) * view.clientWidth) + 'px'; el.style.top = ((0.5 - p.y * 0.5) * view.clientHeight) + 'px';
}
async function selectRoad(id) {
  ST.road = id == null ? null : id; writeHashSoon();
  if (ST.road == null) { $('#drawer').hidden = true; setMarker(null); updateHighlight(); $('#roadLabel').hidden = true; req(); return; }
  await loadRoads(); const rd = ROAD_BY_ID.get(String(id));
  $('#roadLabel').textContent = rd?.name || roadName(id) || `road ${id}`;
  if (rd) {
    const len = rd.s.length ? rd.s[rd.s.length - 1] - rd.s[0] : 0;
    $('#roadTitle').innerHTML = `<b>${esc(rd.name || 'road ' + rd.id)}</b><span>${esc(rd.cls || '')} · ${fmtM(len)} m · road ${esc(rd.id)}${rd.wids?.length ? ` · OSM way${rd.wids.length > 1 ? 's' : ''} ${rd.wids.slice(0, 4).join(', ')}${rd.wids.length > 4 ? '…' : ''}` : ''}</span>`;
    $('#drawer').hidden = false; resize();
    prof.set(rd, { series: SERIES, src: SRC, catColor, stageNum, stageId: stage().id });
  } else { $('#drawer').hidden = true; resize(); }
  setMarker(null); updateHighlight(); req();
}
// deep-link a chart station (mark=<m>): same as hovering the chart there
function markAt(m) {
  const rd = ROAD_BY_ID.get(String(ST.road)); if (m == null || !rd || !Number.isFinite(m)) return;
  let i = 0; rd.s.forEach((s, k) => { if (Math.abs(s - m) < Math.abs(rd.s[i] - m)) i = k; });
  prof.hover = i; prof.draw(); setMarker(i);
}
$('#closeRoad').onclick = () => selectRoad(null);

// ---------------------------------------------------------------- view controls
function defaultCam() {
  const b = DRAPE ? DRAPE.base : 0; controls.target.set(0, b, 0); const vt = Math.tan(camera.fov * Math.PI / 360), d = SIZE * 0.68 / Math.min(vt, vt * camera.aspect), el = 58 * Math.PI / 180; camera.position.set(0, b + d * Math.sin(el), d * Math.cos(el)); camera.up.set(0, 1, 0); controls.update();
}
function topDown() {
  const t = controls.target, d = Math.max(camera.position.distanceTo(t), SIZE * 0.9); camera.position.set(t.x, t.y + d, t.z + d * 1e-4); controls.update();
}
$('#topBtn').onclick = topDown; $('#resetBtn').onclick = defaultCam;
function setExag(v) {
  ST.exag = v; $('#exag').value = v; $('#exagOut').textContent = v + '×';
  const b = DRAPE ? DRAPE.base : 0; world.scale.y = v; world.position.y = b * (1 - v); camDirty = true; req();
}
$('#exag').oninput = e => { setExag(+e.target.value); writeHashSoon(); };
function setWs(v) { ST.ws = v; U.ws.value = v; document.querySelectorAll('#wsGrp button').forEach(b => b.classList.toggle('on', +b.dataset.ws === v)); camDirty = true; req(); }
document.querySelectorAll('#wsGrp button').forEach(b => b.onclick = () => { setWs(+b.dataset.ws); writeHashSoon(); });
$('#ground').onchange = e => { ST.ground = e.target.checked; refresh(); writeHashSoon(); };
$('#cmp').onchange = e => { ST.cmp = e.target.checked; refresh(); writeHashSoon(); };
window.addEventListener('keydown', e => {
  if (e.target.closest?.('input, select, textarea') && e.target.type !== 'checkbox') return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { selectStage(ST.si + 1); e.preventDefault(); }
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { selectStage(ST.si - 1); e.preventDefault(); }
  else if (e.key === 'Escape') selectRoad(null);
});
$('#prev').onclick = () => selectStage(ST.si - 1); $('#next').onclick = () => selectStage(ST.si + 1);

// ---------------------------------------------------------------- deep links
let hashT = 0, lastHash = '';
function hashNow() {
  const p = new URLSearchParams(), s = stage(), r = v => +v.toFixed(1);
  p.set('area', AREA); p.set('stage', s.id);
  const v = visSet(ST.si), def = s.layers.filter(l => l.on).map(l => l.id);
  if (v.size !== def.length || def.some(id => !v.has(id))) p.set('on', [...v].join(','));
  if (ST.pins.size) p.set('pin', [...ST.pins].join(','));
  if (ST.road != null) p.set('road', ST.road);
  if (ST.exag !== 1) p.set('exag', ST.exag); if (ST.ws !== 1) p.set('ws', ST.ws); if (ST.cmp) p.set('cmp', 1); if (!ST.ground) p.set('ground', 0);
  const c = camera.position, t = controls.target;
  p.set('cam', [c.x + CX, c.y, c.z + CZ, t.x + CX, t.y, t.z + CZ].map(r).join(','));
  return p.toString().replace(/%2F/g, '/').replace(/%2C/g, ',');
}
function writeHashSoon() { if (!MAN) return; clearTimeout(hashT); hashT = setTimeout(() => { lastHash = '#' + hashNow(); history.replaceState(null, '', lastHash); }, 250); }
function applyHash(h) {
  const si = MAN.stages.findIndex(s => s.id === h.get('stage')); ST.si = si < 0 ? 0 : si;
  if (h.has('on')) ST.vis.set(stage().id, new Set(h.get('on').split(',').filter(Boolean)));
  ST.pins = new Set((h.get('pin') || '').split(',').filter(k => LAYERS.has(k)));
  ST.cmp = h.get('cmp') === '1'; $('#cmp').checked = ST.cmp; ST.ground = h.get('ground') !== '0'; $('#ground').checked = ST.ground;
  setExag(Math.max(1, Math.min(5, +(h.get('exag') || 1)))); setWs([1, 5, 20].includes(+h.get('ws')) ? +h.get('ws') : 1);
  const cam = (h.get('cam') || '').split(',').map(Number);
  if (cam.length === 6 && cam.every(Number.isFinite)) { camera.position.set(cam[0] - CX, cam[1], cam[2] - CZ); controls.target.set(cam[3] - CX, cam[4], cam[5] - CZ); controls.update(); }
  else defaultCam();
  renderRail(); renderSide();
  const road = h.get('road');
  return { road: road == null ? null : (Number.isFinite(+road) && road !== '' ? +road : road), mark: h.has('mark') ? +h.get('mark') : null };
}
window.addEventListener('hashchange', () => { if (location.hash === lastHash) return; const { road, mark } = applyHash(new URLSearchParams(location.hash.slice(1))); settle(selectRoad(road).then(() => markAt(mark))); });

// ---------------------------------------------------------------- ready signal for shots
let readyGen = 0;
async function settle(extra) {
  const gen = ++readyGen; window.__ready = false; delete document.body.dataset.ready;
  await extra; for (let k = 0; k < 4; k++) { const p = [...LAYERS.values()].filter(L => L.loadP && L.status === 'loading').map(L => L.loadP); if (!p.length) break; await Promise.all(p); await refresh(); }
  if (gen !== readyGen) return;
  render(); await raf(); render(); await raf();
  if (gen !== readyGen) return;
  window.__ready = true; document.body.dataset.ready = '1';
}

// ---------------------------------------------------------------- areas + boot
async function areaList() {
  try {
    const html = await (await fetch('../out/', { cache: 'no-cache' })).text();
    const dirs = [...html.matchAll(/href="([^"/?]+)\/"/g)].map(m => decodeURIComponent(m[1]));
    const ok = await Promise.all(dirs.map(d => fetch(`../out/${encodeURIComponent(d)}/manifest.json`, { method: 'HEAD', cache: 'no-cache' }).then(r => r.ok, () => false)));
    return dirs.filter((_, i) => ok[i]);
  } catch { return []; }
}
async function boot() {
  const areas = await areaList(); if (!areas.includes(AREA)) areas.push(AREA);
  $('#areaSel').innerHTML = areas.sort().map(a => `<option ${a === AREA ? 'selected' : ''}>${esc(a)}</option>`).join('');
  $('#areaSel').onchange = e => { location.hash = `area=${encodeURIComponent(e.target.value)}`; location.reload(); };
  try { MAN = await fetchJSON(BASE + 'manifest.json'); }
  catch (e) {
    const el = $('#empty'); el.hidden = false; el.innerHTML = `<div>No stage dump for area <code>${esc(AREA)}</code> yet.<br>Expected <code>tools/proto/stages/out/${esc(AREA)}/manifest.json</code>.<br><br>Available: ${areas.filter(a => a !== AREA).map(a => `<a href="#area=${esc(a)}" onclick="setTimeout(()=>location.reload())" style="color:var(--acc)">${esc(a)}</a>`).join(', ') || 'none'}</div>`;
    window.__ready = true; document.body.dataset.ready = '1'; return;
  }
  document.title = `Stages · ${MAN.area ?? AREA}`;
  BOX = MAN.box || BOX; CX = (BOX[0] + BOX[2]) / 2; CZ = (BOX[1] + BOX[3]) / 2; SIZE = Math.max(BOX[2] - BOX[0], BOX[3] - BOX[1]) || 600;
  camera.near = Math.max(0.2, SIZE / 3000); camera.far = SIZE * 20; camera.updateProjectionMatrix(); controls.maxDistance = SIZE * 6;
  MAN.stages.forEach((s, si) => { s.layers ||= []; for (const l of s.layers) { const k = keyOf(s, l); LAYERS.set(k, { key: k, stage: s, si, def: l, status: 'idle' }); } });
  // the final mesh (last mesh layer in pipeline order) is the drape surface for layers without heights
  for (const L of LAYERS.values()) if (L.def.type === 'mesh') FINAL = L;
  if (FINAL) {
    $('#status').textContent = 'loading surface…';
    try {
      const { V, T } = await meshData(FINAL), sb = [BOX[0] - CX, BOX[1] - CZ, BOX[2] - CX, BOX[3] - CZ];
      DRAPE = new Drape(V, T, sb, (await meshData(FINAL)).C);
      DRAPE_GEOM = DRAPE.geometry();
      GROUND = new THREE.Mesh(DRAPE_GEOM, new THREE.MeshLambertMaterial({ color: 0x3b4046, flatShading: true, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }));
      GROUND.visible = false; world.add(GROUND);
    } catch (e) { console.error('drape mesh', e); }
  }
  resize(); const { road, mark } = applyHash(H0);
  settle(Promise.all([refresh(), road != null ? selectRoad(road).then(() => markAt(mark)) : null]));
  writeHashSoon();
}
window.__ready = false;
boot();
// console handle for debugging (not used by the page)
window.__sb = { ST, camera, controls, LAYERS, get DRAPE() { return DRAPE; }, get MAN() { return MAN; }, selectRoad, selectStage };
