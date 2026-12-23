/* Owned-material check (#642 S1), copied from the Filament trial page (spikes/filament/app.js, #640).
   The exported NYC Low slice (export_slice.py -> snapshot/) drawn with the same geometry, camera and canvas by:
   A = the game's own programs (the final GLSL three.js r170 built, replayed with RawShaderMaterial and the
       uniform values each draw had in the game);
   B = Filament 1.82.0 with the OWNED materials (gfx/materials -> assets/gfx/materials, bound by bind.js);
   T = Filament 1.82.0 with the trial's machine-translated materials (trial/*.filamat + trial/report.json, built
       by the trial's build_materials.py from this same snapshot), for the before/after comparison.
   Roads are left out of every run (not owned yet; R0 decides their shape). ?families=<regex> limits all runs to
   those programs. Default: one pose after the other, A, B, T, 3 frames each (parity, not timing); screenshots and
   B-vs-A / T-vs-A differences POSTed to ./result (serve.py). ?pose=street&runs=A,B&frames=480 for timing. */
import * as THREE from 'https://unpkg.com/three@0.170.0/build/three.module.min.js'; /* (whole: the game's own copy has no renderer, tools/three.mjs) */
import { OWNED, ROAD_FORMS, ROAD_RECORDS } from './bind.js';

const Q = new URLSearchParams(location.search);
const W = 1280, H = 800, FRAMES = +Q.get('frames') || 3, WARM = Math.min(30, FRAMES - 1), SHOT_FRAME = 0;
const RUNS = (Q.get('runs') || 'A,B,T').split(',');
const FAMILIES = new RegExp(Q.get('families') || '.');
/* ?near=<m>: draw every run with this near plane instead of the game's (a depth-precision experiment: surfaces
   closer than the depth buffer resolves z-fight, and the two renderers then pick different winners) */
const projOf = (r) => { if (!Q.get('near')) return r.camera.projection; const c = r.camera, n = +Q.get('near'), f = c.far, t = n * Math.tan(c.fov * Math.PI / 360), m = new THREE.Matrix4();
  m.makePerspective(-t * c.aspect, t * c.aspect, t, -t, n, f); return m.elements; };
/* roads (#642): ?roads=<form> draws the layoutRoad programs too, B with the owned road_low materials, the markings in
   form a|b|d (road_low.mat MARKS_FORM; d is the game's remainder, a and b candidates) on records made from the snapshot's own
   aM0..aM9 (tools/road_records.py -> snapshot/roads_<pose>.*). ?layer=roads: only the road draws (both renderers).
   ?bench=roads: the cost mode (benchRoads below): road layer only, top-down so it fills most of the canvas, K copies a
   frame, unpaced; ?forms=A,n,d,b,a (A: the game's programs; n: no markings, the floor; x:<path> any .filamat under
   assets/gfx/materials/ relative), ?views=name:h:dx:dy,..., ?kmax, ?rounds, ?n. One link on the tablet:
   http://<this Mac>:8990/gfx/test/materials/?bench=roads (serve.py --bind 0.0.0.0 --port 8990): DONE + results POSTed. */
const BENCH = Q.get('bench') === 'roads';
let FORM = Q.get('roads') || 'd';
const ROADS = !!Q.get('roads') || BENCH, ONLY_ROADS = Q.get('layer') === 'roads' || BENCH;
const isRoad = (d) => /^layoutRoad/.test(d.family);
/* the draws every run draws: roads only with ?roads; optionally only some families */
const drawsOf = (r) => r.draws.filter((d) => (ROADS || !isRoad(d)) && (!ONLY_ROADS || isRoad(d)) && FAMILIES.test(d.family) && (!BENCH || benchVisible(r, d)));
/* (bench: only the draws whose bounding sphere is in the bench camera's view, the same set for both renderers: three
   culls by that sphere, Filament by a looser box) */
function benchVisible(r, d) {
  const bs = r.meshes[d.mesh].bsphere; if (!bs) return true;
  const cam = benchCam(r), proj = new THREE.Matrix4().fromArray(r.camera.projection), f = new THREE.Frustum().setFromProjectionMatrix(proj.multiply(cam.clone().invert()));
  return f.intersectsSphere(new THREE.Sphere(new THREE.Vector3(bs[0], bs[1], bs[2]), bs[3]).applyMatrix4(new THREE.Matrix4().fromArray(r.meshes[d.mesh].matrixWorld)));
}
const $ = (s) => document.querySelector(s), stage = $('#stage');
const log = (s) => { $('#status').textContent = s; console.log(s); };
const raf = () => new Promise((r) => requestAnimationFrame(r));
const SPEED = { street: 0.15, cruise: 0.6 }; /* metres per frame along the view's level heading (translation only: the
   view's rotation, so every view-space light direction the programs were given, stays exact) */

/* ---------------- the snapshot ---------------- */
const gunzip = async (url) => new Uint8Array(await new Response((await fetch(url)).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
const TA = { Float32: Float32Array, Uint32: Uint32Array, Int32: Int32Array, Uint16: Uint16Array, Int16: Int16Array, Uint8: Uint8Array, Int8: Int8Array };
async function loadSnapshot() {
  const idx = await (await fetch('snapshot/index.json')).json();
  let report = null; try { report = await (await fetch('trial/report.json')).json(); } catch { /* (no trial build: T runs fail) */ }
  const poses = {}, bufs = {}, texs = {}, bins = {};
  for (const name of idx.poses) {
    log(`loading ${name}…`);
    const r = await (await fetch(`snapshot/${name}.json`)).json(); poses[name] = r;
    bins[r.bin] = await gunzip(`snapshot/${r.bin}.gz`);
    for (const t of r.textures) texs[t.id] = t;
    for (const b of r.buffers) bufs[b.id] = b;
    if (ROADS) { try { r.roads = await (await fetch(`snapshot/roads_${name}.json`)).json(); r.roads.bin = await gunzip(`snapshot/roads_${name}.bin.gz`); }
      catch (e) { throw new Error(`snapshot/roads_${name}.*: run python3 gfx/test/materials/tools/road_records.py (${e.message})`); } }
  }
  /* GPU buffers as the game had them (read back at export): bytes, 4-byte aligned in the bin */
  for (const b of Object.values(bufs)) b.data = new Uint8Array(bins[b.bin].buffer, bins[b.bin].byteOffset + b.off, b.bytes);
  /* textures: every one as plain pixels (both renderers upload the same bytes) */
  for (const t of Object.values(texs)) {
    if (t.skipped) continue; log(`decoding texture ${t.id} (${t.w}x${t.h})…`);
    if (t.file.endsWith('.raw')) { const b = await gunzip(`snapshot/${t.file}.gz`); t.data = new TA[t.dataType](b.buffer, b.byteOffset, b.byteLength / TA[t.dataType].BYTES_PER_ELEMENT); continue; }
    const bmp = await createImageBitmap(await (await fetch(`snapshot/${t.file}`)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
    t.data = new Uint8Array(g.getImageData(0, 0, bmp.width, bmp.height).data.buffer); t.fromImage = true; bmp.close();
  }
  return { idx, report, poses, bufs, texs };
}

/* ---------------- vertex bindings (as captured from the game's VAO: buffer, size, GL type, stride, offset, divisor) ---------------- */
const GLTA = { 5126: Float32Array, 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5124: Int32Array, 5125: Uint32Array, 5131: Uint16Array };
const bpe = (b) => GLTA[b.type].BYTES_PER_ELEMENT;
const stride = (b) => b.stride || b.size * bpe(b);
const vcount = (S, b) => (b.constant ? Infinity : Math.floor((S.bufs[b.buf].bytes - b.offset - b.size * bpe(b)) / stride(b)) + 1);
const half = (h) => { const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023; return e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * 2 ** (e - 15); };
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
/* element i of a binding, as the shader would see it (floats; normalized, half floats decoded) */
function readElem(S, b, i, out = []) {
  if (b.constant) { for (let c = 0; c < 4; c++) out[c] = b.constant[c]; return out; }
  const d = S.bufs[b.buf].data, dv = new DataView(d.buffer, d.byteOffset, d.byteLength), at = b.offset + i * stride(b), n = bpe(b);
  for (let c = 0; c < b.size; c++) {
    const p = at + c * n; let v;
    switch (b.type) { case 5126: v = dv.getFloat32(p, true); break; case 5131: v = half(dv.getUint16(p, true)); break; case 5120: v = dv.getInt8(p); break; case 5121: v = dv.getUint8(p); break;
      case 5122: v = dv.getInt16(p, true); break; case 5123: v = dv.getUint16(p, true); break; case 5124: v = dv.getInt32(p, true); break; default: v = dv.getUint32(p, true); }
    out[c] = b.normalized && NORM[b.type] ? Math.max(-1, v / NORM[b.type]) : v;
  }
  return out;
}
/* the binding's elements packed tight (count elements), each padded to a multiple of 4 bytes if asked */
function tight(S, b, count, pad4) {
  const n = b.size * bpe(b), ps = pad4 ? Math.ceil(n / 4) * 4 : n, src = S.bufs[b.buf].data, out = new Uint8Array(ps * count), st = stride(b);
  if (st === ps && !b.offset) out.set(src.subarray(0, ps * count)); else for (let v = 0; v < count; v++) out.set(src.subarray(b.offset + v * st, b.offset + v * st + n), v * ps);
  return { bytes: out, stride: ps };
}
const indexArray = (S, d) => { const T = d.indexType === 5125 ? Uint32Array : d.indexType === 5123 ? Uint16Array : Uint8Array, b = S.bufs[d.elem].data; return new T(b.buffer, b.byteOffset, Math.floor(b.byteLength / T.BYTES_PER_ELEMENT)); };

/* ---------------- the camera path ---------------- */
function camAt(r, f) {
  if (BENCH) return benchCam(r);
  const c = r.camera, q = new THREE.Quaternion().fromArray(c.quaternion), fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q); fwd.y = 0; fwd.normalize();
  const p = new THREE.Vector3().fromArray(c.position).addScaledVector(fwd, (SPEED[r.pose.name] ?? 0.3) * f);
  return new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1));
}

/* the bench's views (?views=name:h:dx:dy,...): straight down from h metres over the pose's look point moved dx metres
   right and dy up the screen, the view's level heading up the screen. Defaults, for the junction pose: "junction" (the
   middle of Sixth Avenue / W 43rd St: mostly inside the junction's circle, where nothing is painted) and "avenue" (the
   avenue south of it: lane lines, the zebra, the junction's edge; the carriageway fills the canvas) */
const VIEWS = (Q.get('views') || 'junction:12:10.3:-5,avenue:6:12:-20').split(',').map((v) => { const [name, h, dx, dy] = v.split(':'); return { name, h: +h, dx: +dx, dy: +dy }; });
let VIEW = VIEWS[0];
function benchCam(r) {
  const c = r.camera, q = new THREE.Quaternion().fromArray(c.quaternion), fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q); fwd.y = 0; fwd.normalize();
  const t = new THREE.Vector3().fromArray(c.lookAtWorld || c.position), p = t.clone().add(new THREE.Vector3(0, VIEW.h, 0));
  const m = new THREE.Matrix4().lookAt(p, t, fwd), dx = VIEW.dx, dy = VIEW.dy;
  p.add(new THREE.Vector3().setFromMatrixColumn(m, 0).multiplyScalar(dx)).add(new THREE.Vector3().setFromMatrixColumn(m, 1).multiplyScalar(dy));
  return m.setPosition(p);
}

/* ---------------- the cost bench (?bench=roads) ----------------
   Unpaced: no requestAnimationFrame. A frame = render() then a 1-pixel readPixels, which waits for the GPU. K copies of
   the road layer are drawn with depth test and depth write off, so every copy shades every pixel it covers. K starts at
   1 and doubles until a frame takes more than 2 display refresh periods (or K = KMAX); then ROUNDS rounds alternate K and
   2K, N frames each, and the cost of one more copy is (median frame at 2K - median frame at K) / K: the fixed costs (the
   readback, the frame's own overhead, the clear) cancel. cpuMsPerRep is the same slope of the time inside render() alone
   (the JS + GL submission): when it is near msPerRep the run is CPU-bound and says little about the GPU. */
let REFRESH = 16.7;
const KMAX = +Q.get('kmax') || 1024, ROUNDS = +Q.get('rounds') || 3, NB = +Q.get('n') || 5;
async function benchLoop(label, render, setReps, gl, canvas) {
  const px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  /* (between frames a macrotask: WebGL sync objects only change state between tasks, and Filament skips a frame while
     its last frame's fence looks unsignalled. A frame that issued no draw call was skipped: not counted, drawn again) */
  const I = gl.__ins, chan = new MessageChannel(), tick = () => new Promise((q) => { chan.port1.onmessage = q; chan.port2.postMessage(0); });
  let skipped = 0;
  const one = async () => { for (let k = 0; k < 20; k++) { await tick(); I.draws = 0; const a = performance.now(); render(); const b = performance.now(); sync(); const e = performance.now(); if (I.draws > 0) return [e - a, b - a, I.draws]; skipped++; } throw new Error(`${label}: every frame skipped`); };
  const time = async (K, n) => { setReps(K); await one(); await one(); const t = [], c = []; let dr = 0; for (let i = 0; i < n; i++) { const [x, y, z] = await one(); t.push(x); c.push(y); dr = z; } return [pct(t, 50), pct(c, 50), dr]; };
  setReps(1); await one(); await tick(); I.draws = 0; render(); const shot = canvas.toDataURL('image/png'), draws1 = I.draws; sync();
  let K = 1, t1 = 0; const search = [];
  for (;;) { [t1] = await time(K, 3); search.push([K, r2(t1)]); log(`bench ${label}: K ${K}: ${r2(t1)} ms`); if (t1 > 2 * REFRESH || K >= KMAX) break; K *= 2; }
  const rounds = [];
  let drK = 0, dr2K = 0;
  for (let q = 0; q < ROUNDS; q++) { const a = await time(K, NB), b = await time(2 * K, NB); drK = a[2]; dr2K = b[2]; rounds.push([r2(a[0]), r2(b[0]), r2(a[1]), r2(b[1])]); log(`bench ${label}: round ${q + 1}/${ROUNDS}: K ${K} ${r2(a[0])} ms, 2K ${r2(b[0])} ms`); }
  const m = (i) => pct(rounds.map((x) => x[i]), 50);
  return { K, frameMsAtK: r2(m(0)), frameMsAt2K: r2(m(1)), msPerRep: Math.round(((m(1) - m(0)) / K) * 1e4) / 1e4, cpuMsPerRep: Math.round(((m(3) - m(2)) / K) * 1e4) / 1e4, rounds, search, glDrawsAtK1: draws1, glDrawsAtK: drK, glDrawsAt2K: dr2K, skippedFrames: skipped, screenshot: shot };
}
async function refreshPeriod() { const t = []; let p = null; for (let i = 0; i < 40; i++) { const x = await raf(); if (p != null) t.push(x - p); p = x; } return pct(t.slice(5), 50); }
async function benchRoads(S) {
  const pose = Q.get('pose') || 'junction', r = S.poses[pose], forms = (Q.get('forms') || 'A,n,d,b,a').split(','), runs = [];
  REFRESH = await refreshPeriod();
  const env = { ua: navigator.userAgent, device: (navigator.userAgent.match(/\(([^)]+)\)/)?.[1] || 'device').split(';').slice(-1)[0].trim(), dpr: devicePixelRatio, screen: [screen.width, screen.height], canvas: [W, H],
    refreshMs: r2(REFRESH), when: new Date().toISOString(), bench: 'roads', views: VIEWS, forms, kmax: KMAX, rounds: ROUNDS, n: NB, hardwareConcurrency: navigator.hardwareConcurrency };
  for (const v of VIEWS) for (const f of forms) {
    VIEW = v; log(`bench ${v.name} ${f}: setting up…`); await raf(); await raf();
    const res = f === 'A' ? await runThree(S, r, 'A') : (FORM = f, await runFilament(S, r, 'B'));
    runs.push({ pose, view: v.name, form: f, label: v.name + '-' + f.replace(/.*\//, 'x_'), renderer: f === 'A' ? 'three r170 (game programs)' : `Filament 1.82.0, ${ROAD_FORMS[f] || f} (form ${f})`, ...res });
    await new Promise((t) => setTimeout(t, 300));
  }
  /* how much of the canvas the road layer covers (pixels not the clear colour), per run */
  const cc = r.clear.color.map((c) => Math.round(255 * srgbOETF(c)));
  for (const x of runs) { const p = await pixels(x.screenshot); let n = 0; for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - cc[0]) + Math.abs(p[i + 1] - cc[1]) + Math.abs(p[i + 2] - cc[2]) > 6) n++; x.coverage = r2(n / (p.length / 4)); }
  for (const x of runs) { const A = runs.find((y) => y.view === x.view && y.form === 'A'); if (A && x !== A) x.vsA = await diff(x.screenshot, A.screenshot); }
  const result = { env, runs };
  let h = `<table><tr><th>view-form</th><th>renderer</th><th>K</th><th>frame at K</th><th>frame at 2K</th><th>ms per copy</th><th>CPU ms per copy</th><th>coverage</th><th>vs A (K=1, top-down)</th></tr>`;
  for (const x of runs) h += `<tr><td>${x.label}</td><td>${x.renderer}</td><td>${x.K}</td><td>${x.frameMsAtK}</td><td>${x.frameMsAt2K}</td><td>${x.msPerRep}</td><td>${x.cpuMsPerRep}</td><td>${x.coverage}</td><td>${JSON.stringify(x.vsA || '')}</td></tr>`;
  h += `</table><p class="note">${W}x${H}, refresh ${r2(REFRESH)} ms, ${runs[0]?.webgl?.renderer}. ms per copy: GPU+CPU cost of drawing the road layer once more, unpaced (render + 1-pixel readPixels), slope between K and 2K.</p><div class="shots">` +
    runs.map((x) => `<figure><img src="${x.screenshot}"><figcaption>${x.label}: ${x.renderer}</figcaption></figure>`).join('') + '</div>';
  $('#out').innerHTML = h;
  try { const resp = await fetch('result', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(result) }); result.saved = resp.ok ? (await resp.json()).file : `POST ${resp.status}`; }
  catch (e) { result.saved = 'POST failed: ' + e.message; }
  $('#stage').style.display = 'none'; $('#done').textContent = `DONE${result.saved && !/fail|POST/.test(result.saved) ? '' : ' (results not saved: ' + result.saved + ')'}`; $('#done').style.display = 'block';
  window.__result = result; document.title = 'DONE'; log('done');
}

/* ---------------- A: three.js, the game's programs ---------------- */
const BUILTIN = new Set(['modelMatrix', 'modelViewMatrix', 'projectionMatrix', 'viewMatrix', 'normalMatrix', 'cameraPosition', 'isOrthographic']);
function threeUniforms(d, texOf) {
  const u = {};
  for (const [name, v] of Object.entries(d.uniforms)) {
    const m = name.match(/^(\w+)(?:\[(\d+)\])?(?:\.(\w+))?$/); if (!m) continue;
    const [, base, i, field] = m; if (BUILTIN.has(base)) continue;
    if (v && typeof v === 'object' && !Array.isArray(v) && 'unit' in v) { u[base] = { value: texOf(d.textures[base]) }; continue; }
    if (field) { const arr = (u[base] ||= { value: [] }).value; (arr[+i] ||= {})[field] = v; continue; }
    if (i != null && Array.isArray(v)) { u[base] = { value: v.flat() }; continue; } /* (an array: flat, as three uploads it) */
    u[base] = { value: v };
  }
  return u;
}
const THREE_FILTER = (f) => f;
function threeTexture(t) {
  const tx = new THREE.DataTexture(t.data, t.w, t.h, t.format, t.type);
  Object.assign(tx, { colorSpace: t.colorSpace || THREE.NoColorSpace, wrapS: t.wrapS, wrapT: t.wrapT, minFilter: THREE_FILTER(t.minFilter), magFilter: t.magFilter,
    generateMipmaps: !!t.mipmaps, flipY: !!t.flipY, anisotropy: t.anisotropy || 1, unpackAlignment: t.unpackAlignment || 4, premultiplyAlpha: !!t.premultiplyAlpha });
  if (t.type === THREE.UnsignedIntType && t.format === THREE.RGBAIntegerFormat) tx.internalFormat = 'RGBA32UI';
  tx.needsUpdate = true; return tx;
}
async function runThree(S, r, label) {
  const t0 = performance.now(), canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; stage.prepend(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: r.canvas.antialias, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  renderer.setClearColor(new THREE.Color().fromArray(r.clear.color), r.clear.alpha);
  const gl = instrument(renderer.getContext()), scene = new THREE.Scene(), texCache = new Map(), matCache = new Map(), geoCache = new Map();
  const texOf = (id) => { if (id == null || !S.texs[id]?.data) return null; if (!texCache.has(id)) texCache.set(id, threeTexture(S.texs[id])); return texCache.get(id); };
  /* the game's GPU buffers rebuilt as three attributes: one three buffer per game buffer (interleaved views where
     the binding has a stride or offset), so the GL buffers and their layout are the game's */
  const ibufs = new Map(), attrCache = new Map(), idxCache = new Map();
  const attrOf = (b, nm) => {
    const key = JSON.stringify(b); if (attrCache.has(key)) return attrCache.get(key);
    const T = GLTA[b.type], n = T.BYTES_PER_ELEMENT, st = stride(b), d = S.bufs[b.buf].data, inst = b.divisor > 0;
    let a;
    if (st === b.size * n && b.offset === 0 && (d.byteLength / n) % b.size === 0) {
      const arr = new T(d.buffer, d.byteOffset, d.byteLength / n);
      a = b.type === 5131 ? new THREE.Float16BufferAttribute(arr, b.size, b.normalized) : inst ? new THREE.InstancedBufferAttribute(arr, b.size, b.normalized) : new THREE.BufferAttribute(arr, b.size, b.normalized);
      if (inst) a.meshPerAttribute = b.divisor;
    } else {
      const k = b.buf + '|' + b.type + '|' + st + '|' + inst;
      if (!ibufs.has(k)) { const arr = new T(d.buffer, d.byteOffset, Math.floor(d.byteLength / n)); ibufs.set(k, inst ? new THREE.InstancedInterleavedBuffer(arr, st / n, b.divisor) : new THREE.InterleavedBuffer(arr, st / n)); }
      a = new THREE.InterleavedBufferAttribute(ibufs.get(k), b.size, b.offset / n, b.normalized);
    }
    if (b.integer) a.gpuType = THREE.IntType;
    attrCache.set(key, a); return a;
  };
  const geoOf = (d, mesh) => {
    const g = new THREE.BufferGeometry();
    for (const [nm, b] of Object.entries(d.vao)) { if (b.constant || nm.includes('#')) continue; g.setAttribute(nm, attrOf(b, nm)); }
    if (d.elem != null) { if (!idxCache.has(d.elem + '|' + d.indexType)) idxCache.set(d.elem + '|' + d.indexType, new THREE.BufferAttribute(indexArray(S, d), 1)); g.setIndex(idxCache.get(d.elem + '|' + d.indexType)); }
    const bs = mesh.bsphere; if (bs) g.boundingSphere = new THREE.Sphere(new THREE.Vector3(bs[0], bs[1], bs[2]), bs[3]);
    return g;
  };
  let tris = 0;
  for (const d of drawsOf(r)) {
    const P = r.programs[d.prog], mesh = r.meshes[d.mesh];
    const key = d.prog + '|' + JSON.stringify(d.uniforms) + JSON.stringify(d.textures) + d.material.side + JSON.stringify(d.material.polygonOffset);
    let mat = matCache.get(key);
    if (!mat) {
      /* (the captured text minus what RawShaderMaterial adds itself: #version, SHADER_TYPE, SHADER_NAME) */
      const raw = (s) => s.replace(/^#version[^\n]*\n/, '').replace(/^#define SHADER_(TYPE|NAME)[^\n]*\n/gm, '');
      mat = new THREE.RawShaderMaterial({ vertexShader: raw(P.vs), fragmentShader: raw(P.fs), glslVersion: THREE.GLSL3,
        uniforms: threeUniforms(d, texOf), side: d.material.side, depthWrite: BENCH ? false : d.material.depthWrite, depthTest: BENCH ? false : d.material.depthTest }); /* (bench: every copy shades every pixel it covers) */
      if (d.material.polygonOffset) Object.assign(mat, { polygonOffset: true, polygonOffsetFactor: d.material.polygonOffset[0], polygonOffsetUnits: d.material.polygonOffset[1] });
      matCache.set(key, mat);
    }
    const g = geoOf(d, mesh);
    const per = d.indexType === 5125 ? 4 : d.indexType === 5123 ? 2 : d.indexType === 5121 ? 1 : 0;
    g.setDrawRange(per ? d.offset / per : d.offset, d.count);
    const o = mesh.instanced ? new THREE.InstancedMesh(g, mat, d.inst) : new THREE.Mesh(g, mat);
    if (mesh.instanced) {
      const b = d.vao['instanceMatrix#0'], src = S.bufs[b.buf].data;
      o.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(src.buffer, src.byteOffset + b.offset, d.inst * 16), 16);
      if (d.vao.instanceColor && !d.vao.instanceColor.constant) { const c = d.vao.instanceColor, s2 = S.bufs[c.buf].data; o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(s2.buffer, s2.byteOffset + c.offset, d.inst * 3), 3); }
      o.frustumCulled = false; /* (as in B, whose instanced renderables are not culled: the game drew all of these) */
    }
    o.matrixAutoUpdate = false; o.matrix.fromArray(mesh.matrixWorld); o.matrixWorld.copy(o.matrix); o.renderOrder = mesh.renderOrder || 0;
    scene.add(o); tris += d.count / 3 * Math.max(1, d.inst);
  }
  scene.matrixWorldAutoUpdate = false; /* (every matrix set above, none animated) */
  const cam = new THREE.PerspectiveCamera(r.camera.fov, W / H, r.camera.near, r.camera.far);
  cam.matrixAutoUpdate = false; cam.projectionMatrix.fromArray(projOf(r)); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  const place = (f) => { cam.matrixWorld.copy(camAt(r, f)); cam.matrixWorldInverse.copy(cam.matrixWorld).invert(); };
  place(0);
  const tSetup = performance.now();
  const tc = performance.now(); renderer.compile(scene, cam); const compileCall = performance.now() - tc;
  if (BENCH) { /* K copies of every road mesh (sharing geometry and material), shown K at a time */
    const orig = [...scene.children], copies = orig.map((o) => [o]);
    const setReps = (K) => { for (const c of copies) { while (c.length < K) { const o = c[0], x = new THREE.Mesh(o.geometry, o.material); x.matrixAutoUpdate = false; x.matrix.copy(o.matrix); x.matrixWorld.copy(o.matrixWorld); x.renderOrder = o.renderOrder; scene.add(x); c.push(x); } c.forEach((x, i) => (x.visible = i < K)); } };
    const res = await benchLoop(label, () => renderer.render(scene, cam), setReps, gl, canvas);
    res.webgl = glInfo(gl); renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); return res;
  }
  const res = await frameLoop(label, r, () => renderer.render(scene, cam), place, canvas, () => ({ draws: renderer.info.render.calls, triangles: renderer.info.render.triangles }), t0);
  res.compileMs = compileCall + res.firstRenderMs; res.compileNote = 'renderer.compile() + the first render() (which waits for the links)';
  res.setupMs = tSetup - t0; res.programs = renderer.info.programs.length; res.programsLinked = gl.__ins.links; res.materials = new Set(drawsOf(r).map((d) => d.prog)).size; res.materialInstances = matCache.size; res.submittedTriangles = Math.round(tris);
  res.webgl = glInfo(gl); res.antialias = gl.getContextAttributes().antialias; res.samples = gl.getParameter(gl.SAMPLES);
  renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
  return res;
}

/* ---------------- B: Filament ---------------- */
let FIL = null, filInitMs = 0, STEP = '';
async function filamentReady() {
  if (FIL) return FIL;
  if (typeof Filament === 'undefined') throw new Error('gfx/.cache/web/filament.js missing: run sh gfx/build/fetch_filament.sh');
  const t = performance.now(); await new Promise((r) => Filament.init([], r)); filInitMs = performance.now() - t; FIL = window.Filament; return FIL;
}
const srgbOETF = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
async function runFilament(S, r, label) {
  const OWN = label === 'B'; /* B: owned materials; T: the trial's machine translation */
  const F = await filamentReady();
  const t0 = performance.now(), canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; stage.prepend(canvas);
  const engine = F.Engine.create(canvas, { antialias: r.canvas.antialias, alpha: false, depth: true, powerPreference: 'high-performance' });
  const gl = instrument(canvas.getContext('webgl2'));
  const scene = engine.createScene(), swap = engine.createSwapChain(), renderer = engine.createRenderer(), view = engine.createView();
  const camE = F.EntityManager.get().create(), camera = engine.createCamera(camE);
  view.setCamera(camera); view.setScene(scene); view.setViewport([0, 0, W, H]);
  /* nothing the game's Low frame doesn't have: no post-processing (so no tone mapping, colour grading, dithering,
     FXAA, bloom: the programs encode their own output as three does), no shadows; MSAA is the canvas's own, as A's */
  view.setPostProcessingEnabled(false); view.setShadowingEnabled(false); view.setAntiAliasing(F.View$AntiAliasing.NONE); view.setDithering(F.View$Dithering.NONE);
  const cc = r.clear.color.map(srgbOETF); /* (three converts its clear colour from linear to sRGB for gl.clearColor; Filament here writes it as given) */
  renderer.setClearOptions({ clearColor: [cc[0], cc[1], cc[2], r.clear.alpha], clear: true });
  const proj = new THREE.Matrix4().fromArray(projOf(r)), projInv = proj.clone().invert();
  STEP = 'projection'; camera.setCustomProjection(Array.from(proj.elements), +Q.get('near') || r.camera.near, r.camera.far);
  const rm = engine.getRenderableManager(), tm = engine.getTransformManager();
  /* materials */
  STEP = 'materials'; const tm0 = performance.now(), mats = {};
  const matName = (d) => (OWN ? (OWNED[d.family]?.roads ? (FORM.startsWith("x:") ? FORM.slice(2) : ROAD_FORMS[FORM]) : OWNED[d.family]?.output) : S.report.poses[r.pose.name][String(d.prog)]);
  for (const d of drawsOf(r)) if (!matName(d)) throw new Error(`no ${OWN ? 'owned' : 'trial'} material for ${d.family}`);
  const names = new Set(drawsOf(r).map(matName));
  for (const n of names) mats[n] = engine.createMaterial(new Uint8Array(await (await fetch(OWN ? `../../../assets/gfx/materials/${n}.filamat` : `trial/${n}.filamat`)).arrayBuffer()));
  const materialLoadMs = performance.now() - tm0; /* (includes the .filamat fetches: from the HTTP cache after the first run) */
  /* textures */
  const T = new Map(), USAGE = 0x8 | 0x10 | 0x200; /* UPLOADABLE | SAMPLEABLE | GEN_MIPMAPPABLE */
  const MINF = { 1003: 'NEAREST', 1004: 'NEAREST_MIPMAP_NEAREST', 1005: 'NEAREST_MIPMAP_LINEAR', 1006: 'LINEAR', 1007: 'LINEAR_MIPMAP_NEAREST', 1008: 'LINEAR_MIPMAP_LINEAR' };
  const WRAP = { 1000: 'REPEAT', 1001: 'CLAMP_TO_EDGE', 1002: 'MIRRORED_REPEAT' };
  const fmtOf = (t) => {
    if (t.format === 1033 && t.dataType === 'Uint32') return ['RGBA32UI', 'RGBA_INTEGER', 'UINT', 4];
    if (t.format === 1023 && t.dataType === 'Float32') return ['RGBA32F', 'RGBA', 'FLOAT', 4];
    if (t.format === 1028) return ['R8', 'R', 'UBYTE', 1];
    if (t.format === 1023) return [t.colorSpace === 'srgb' ? 'SRGB8_A8' : 'RGBA8', 'RGBA', 'UBYTE', 4];
    throw new Error(`texture ${t.id}: format ${t.format} ${t.dataType}`);
  };
  const flipRows = (a, w, h, comps) => { const row = w * comps, out = new a.constructor(a.length); for (let y = 0; y < h; y++) out.set(a.subarray(y * row, (y + 1) * row), (h - 1 - y) * row); return out; };
  const mkTex = (w, h, ifmt, pfmt, ptype, data, mips) => {
    const levels = mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1;
    const tx = F.Texture.Builder().width(w).height(h).levels(levels).sampler(F.Texture$Sampler.SAMPLER_2D).format(F.Texture$InternalFormat[ifmt]).usage(mips ? USAGE : 0x18).build(engine);
    tx.setImage(engine, 0, F.PixelBuffer(data, F.PixelDataFormat[pfmt], F.PixelDataType[ptype])); if (mips) tx.generateMipmaps(engine); return tx;
  };
  const texOf = (id) => {
    if (T.has(id)) return T.get(id);
    const t = S.texs[id], [ifmt, pfmt, ptype, comps] = fmtOf(t), integer = ifmt.endsWith('UI');
    const mips = !integer && !!t.mipmaps && t.minFilter >= 1004 && t.minFilter !== 1006;
    const data = t.flipY ? flipRows(t.data, t.w, t.h, comps) : t.data;
    const tx = mkTex(t.w, t.h, ifmt, pfmt, ptype, data, mips);
    const smp = new F.TextureSampler(F.MinFilter[integer ? 'NEAREST' : (MINF[t.minFilter] || 'LINEAR')], F.MagFilter[integer || t.magFilter === 1003 ? 'NEAREST' : 'LINEAR'], F.WrapMode[WRAP[t.wrapS] || 'CLAMP_TO_EDGE']);
    if ((t.anisotropy || 1) > 1) smp.setAnisotropy(t.anisotropy);
    const e = { tx, smp, wrapNote: t.wrapS !== t.wrapT ? 'wrapS != wrapT: one wrap mode (wrapS) for both' : null }; T.set(id, e); return e;
  };
  STEP = 'dummy textures'; const dummyF = { tx: mkTex(1, 1, 'RGBA8', 'RGBA', 'UBYTE', new Uint8Array([0, 0, 0, 0]), false), smp: new F.TextureSampler(F.MinFilter.NEAREST, F.MagFilter.NEAREST, F.WrapMode.CLAMP_TO_EDGE) };
  const dummyU = { tx: mkTex(1, 1, 'RGBA32UI', 'RGBA_INTEGER', 'UINT', new Uint32Array(4), false), smp: dummyF.smp };
  /* geometry: one VertexBuffer per draw's vertex bindings, one buffer per attribute in the slot the material gave
     it, the game's own bytes (read back from its GPU buffers). Filament wants every attribute 4-byte aligned per
     vertex: BYTE3/UBYTE/SHORT3... are copied out padded (three binds the game's buffers as they are). */
  const ATYPE = { 5126: 'FLOAT', 5121: 'UBYTE', 5120: 'BYTE', 5123: 'USHORT', 5122: 'SHORT', 5131: 'HALF', 5124: 'INT', 5125: 'UINT' };
  const vbs = new Map(), ibs = new Map(), PADDED = new Set(), EXPANDED = new Set();
  const vbFor = (d, meta) => {
    const slots = Object.entries(meta.attributes).filter(([, s]) => s !== 'zero' && s !== 'instance');
    const key = slots.map(([nm, sl]) => sl + '=' + JSON.stringify(d.vao[nm] || null)).join(','); let vb = vbs.get(key);
    if (!vb) {
    const n = Math.min(...slots.map(([nm]) => d.vao[nm]).filter((b) => b && !b.constant && !b.divisor).map((b) => vcount(S, b)));
    const b = F.VertexBuffer.Builder().vertexCount(n).bufferCount(slots.length), datas = [];
    slots.forEach(([nm, slot], i) => {
      const bd = d.vao[nm], VA = F.VertexAttribute[slot.toUpperCase()];
      if (!bd || bd.constant) { /* (a disabled array in the game: its constant value, as every vertex's) */
        const c = bd?.constant || [0, 0, 0, 1], data = new Float32Array(n * 4); for (let v = 0; v < n; v++) data.set(c, v * 4);
        b.attribute(VA, i, F.VertexBuffer$AttributeType.FLOAT4, 0, 16); datas.push(data); EXPANDED.add(nm); return;
      }
      const t = tight(S, bd, n, true); if (t.stride !== bd.size * bpe(bd) || bd.stride && bd.stride !== t.stride) PADDED.add(nm);
      b.attribute(VA, i, F.VertexBuffer$AttributeType[ATYPE[bd.type] + (bd.size > 1 ? bd.size : '')], 0, t.stride); if (bd.normalized) b.normalized(VA);
      datas.push(t.bytes);
    });
    vb = b.build(engine); datas.forEach((x, i) => vb.setBufferAt(engine, i, x)); vbs.set(key, vb);
    } /* (the vertex buffer shared by every draw on the same bindings, as the game shares it; the index buffer per draw) */
    let ib = null;
    if (d.elem != null) {
      const k = d.elem + '|' + d.indexType;
      if (!ibs.has(k)) {
        const ix = indexArray(S, d), u32 = ix instanceof Uint32Array, data = u32 || ix instanceof Uint16Array ? ix : Uint16Array.from(ix);
        const x = F.IndexBuffer.Builder().indexCount(data.length).bufferType(u32 ? F.IndexBuffer$IndexType.UINT : F.IndexBuffer$IndexType.USHORT).build(engine); x.setBuffer(engine, data); ibs.set(k, x);
      }
      ib = ibs.get(k);
    }
    return { vb, ib };
  };
  /* material instances: one per distinct set of values (as A shares a material) */
  const mis = new Map(); let nTexArrays = 0;
  const miFor = (d, name, meta, mesh) => {
    const key = name + '|' + JSON.stringify(d.uniforms) + JSON.stringify(d.textures) + d.material.side + (mesh.instanced ? '|i' + mesh.id : '');
    if (mis.has(key)) return mis.get(key);
    const mi = mats[name].createInstance(), U = d.uniforms;
    for (const [nm, t] of meta.params) {
      let v;
      if (nm === 'projectionMatrix') v = Array.from(proj.elements); else if (nm === 'projectionMatrixInverse') v = Array.from(projInv.elements);
      else { const sm = nm.match(/^(\w+)_(\d+)_(\w+)$/); v = sm && meta.structs[sm[1]] ? U[`${sm[1]}[${sm[2]}].${sm[3]}`] : U[nm]; }
      if (v == null) continue;
      if (t === 'float') mi.setFloatParameter(nm, typeof v === 'boolean' ? +v : v);
      else if (t === 'bool') mi.setBoolParameter(nm, !!v);
      else if (t === 'float2') mi.setFloat2Parameter(nm, v); else if (t === 'float3') mi.setFloat3Parameter(nm, v); else if (t === 'float4') mi.setFloat4Parameter(nm, v);
      else if (t === 'mat3') mi.setMat3Parameter(nm, v); else if (t === 'mat4') mi.setMat4Parameter(nm, v);
    }
    /* uniform arrays: data textures, a row each */
    for (const tex of ['arrF', 'arrU']) {
      const rows = Object.entries(meta.arrays).filter(([, a]) => a[3] === tex); if (!rows.length) continue;
      const w = Math.max(...rows.map(([, a]) => a[1])), h = Math.max(...rows.map(([, a]) => a[2])) + 1, buf = tex === 'arrU' ? new Uint32Array(w * h * 4) : new Float32Array(w * h * 4);
      for (const [nm, [typ, sz, row]] of rows) {
        const v = U[nm + '[0]']; if (!v) continue;
        for (let i = 0; i < sz; i++) { const e = [].concat(v[i] ?? 0); for (let c = 0; c < e.length && c < 4; c++) buf[(row * w + i) * 4 + c] = +e[c]; }
      }
      const tx = mkTex(w, h, tex === 'arrU' ? 'RGBA32UI' : 'RGBA32F', tex === 'arrU' ? 'RGBA_INTEGER' : 'RGBA', tex === 'arrU' ? 'UINT' : 'FLOAT', buf, false); nTexArrays++;
      mi.setTextureParameter(tex, tx, dummyF.smp);
    }
    /* instances: a row each, instanceMatrix columns then each instanced attribute */
    if (meta.instCols && mesh.instanced) {
      const cols = meta.instCols.reduce((sum, a) => sum + (a === 'instanceMatrix' ? 4 : 1), 0), buf = new Float32Array(cols * d.inst * 4), e4 = [];
      for (let i = 0; i < d.inst; i++) {
        let k = 0;
        for (const a of meta.instCols) {
          for (let c = 0; c < (a === 'instanceMatrix' ? 4 : 1); c++, k++) {
            const bd = d.vao[a === 'instanceMatrix' ? `instanceMatrix#${c}` : a]; if (!bd) continue;
            const v = readElem(S, bd, bd.divisor ? Math.floor(i / bd.divisor) : 0, e4); for (let q = 0; q < (bd.constant ? 4 : bd.size); q++) buf[(i * cols + k) * 4 + q] = v[q];
          }
        }
      }
      mi.setTextureParameter('instData', mkTex(cols, d.inst, 'RGBA32F', 'RGBA', 'FLOAT', buf, false), dummyF.smp);
    }
    for (const [nm, st] of Object.entries(meta.samplers)) {
      if (nm === 'arrF' || nm === 'arrU' || nm === 'instData') continue;
      const id = d.textures[nm], e = id != null && S.texs[id]?.data ? texOf(id) : st === 'usampler2D' ? dummyU : dummyF;
      mi.setTextureParameter(nm, e.tx, e.smp);
    }
    mi.setCullingMode(d.material.side === 0 ? F.CullingMode.BACK : d.material.side === 1 ? F.CullingMode.FRONT : F.CullingMode.NONE);
    if (d.material.polygonOffset) mi.setPolygonOffset(d.material.polygonOffset[0], d.material.polygonOffset[1]);
    mis.set(key, mi); return mi;
  };
  /* ---- owned materials (bind.js): the attribute slots and data tables each owned material declares ---- */
  const ibOf = (d) => {
    if (d.elem == null) return null;
    const k = d.elem + '|' + d.indexType;
    if (!ibs.has(k)) {
      const ix = indexArray(S, d), u32 = ix instanceof Uint32Array, data = u32 || ix instanceof Uint16Array ? ix : Uint16Array.from(ix);
      const x = F.IndexBuffer.Builder().indexCount(data.length).bufferType(u32 ? F.IndexBuffer$IndexType.UINT : F.IndexBuffer$IndexType.USHORT).build(engine); x.setBuffer(engine, data); ibs.set(k, x);
    }
    return ibs.get(k);
  };
  /* the road markings' converted geometry (tools/road_records.py): position, normal, record id per vertex, uint32
     indices, and the record table; full records for forms a, b, reduced for c, d */
  const roadOf = (d) => { const R = r.roads, e = R.draws[String(r.draws.indexOf(d))]; if (!e) throw new Error(`no road records for draw ${r.draws.indexOf(d)}`); return e[ROAD_RECORDS[FORM] || "reduced"]; };
  const roadArr = (T, at, n) => new T(r.roads.bin.buffer, r.roads.bin.byteOffset + at, n).slice(); /* (a copy: the bindings take whole arrays) */
  const vbRoad = (d) => {
    const key = 'road|' + FORM + '|' + r.draws.indexOf(d); let x = vbs.get(key);
    if (!x) {
      const e = roadOf(d), n = e.verts, b = F.VertexBuffer.Builder().vertexCount(n).bufferCount(3);
      b.attribute(F.VertexAttribute.POSITION, 0, F.VertexBuffer$AttributeType.FLOAT3, 0, 12);
      b.attribute(F.VertexAttribute.CUSTOM0, 1, F.VertexBuffer$AttributeType.FLOAT3, 0, 12);
      b.attribute(F.VertexAttribute.CUSTOM1, 2, F.VertexBuffer$AttributeType.FLOAT, 0, 4);
      const vb = b.build(engine); vb.setBufferAt(engine, 0, roadArr(Uint8Array, e.position, n * 12)); vb.setBufferAt(engine, 1, roadArr(Uint8Array, e.normal, n * 12)); vb.setBufferAt(engine, 2, roadArr(Uint8Array, e.rid, n * 4));
      const ib = F.IndexBuffer.Builder().indexCount(e.indexCount).bufferType(F.IndexBuffer$IndexType.UINT).build(engine); ib.setBuffer(engine, roadArr(Uint8Array, e.index, e.indexCount * 4));
      const [w, h] = e.tex, rec = mkTex(w, h, 'RGBA32F', 'RGBA', 'FLOAT', roadArr(Float32Array, e.table, w * h * 4), false);
      x = { vb, ib, rec, count: e.indexCount }; vbs.set(key, x);
    }
    return x;
  };
  const vbOwned = (d, B) => {
    if (B.roads) return vbRoad(d);
    const key = 'own|' + B.attrs.map(([slot, src]) => slot + '=' + JSON.stringify(d.vao[src.a] || null)).join(',');
    let vb = vbs.get(key);
    if (!vb) {
      const n = Math.min(...B.attrs.map(([, src]) => d.vao[src.a]).filter((b) => b && !b.constant && !b.divisor).map((b) => vcount(S, b)));
      const b = F.VertexBuffer.Builder().vertexCount(n).bufferCount(B.attrs.length), datas = [];
      B.attrs.forEach(([slot, src], i) => {
        const bd = d.vao[src.a], VA = F.VertexAttribute[slot];
        if (src.quat) { /* the game's normal -> Filament's tangent-frame quaternion (shortest arc from +Z) */
          const q = new Float32Array(n * 4), e = [];
          for (let v = 0; v < n; v++) {
            readElem(S, bd, v, e); let [x, y, z] = e; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
            if (z < -0.99999) q.set([1, 0, 0, 0], v * 4); else { const s = Math.sqrt(2 + 2 * z); q.set([-y / s, x / s, 0, (1 + z) / s], v * 4); }
          }
          b.attribute(VA, i, F.VertexBuffer$AttributeType.FLOAT4, 0, 16); datas.push(q); return;
        }
        if (!bd || bd.constant) { const c = bd?.constant || [0, 0, 0, 1], data = new Float32Array(n * 4); for (let v = 0; v < n; v++) data.set(c, v * 4); b.attribute(VA, i, F.VertexBuffer$AttributeType.FLOAT4, 0, 16); datas.push(data); EXPANDED.add(src.a); return; }
        const t = tight(S, bd, n, true); if (t.stride !== bd.size * bpe(bd)) PADDED.add(src.a);
        b.attribute(VA, i, F.VertexBuffer$AttributeType[ATYPE[bd.type] + (bd.size > 1 ? bd.size : '')], 0, t.stride); if (bd.normalized) b.normalized(VA);
        datas.push(t.bytes);
      });
      vb = b.build(engine); datas.forEach((x, i) => vb.setBufferAt(engine, i, x)); vbs.set(key, vb);
    }
    return { vb, ib: ibOf(d) };
  };
  const SET = { 1: 'setFloatParameter', 2: 'setFloat2Parameter', 3: 'setFloat3Parameter', 4: 'setFloat4Parameter', 9: 'setMat3Parameter', 16: 'setMat4Parameter' };
  const miOwned = (d, name, B, mesh) => {
    const key = name + '|' + JSON.stringify(d.uniforms) + JSON.stringify(d.textures) + d.material.side + (mesh.instanced ? '|i' + mesh.id : '') + (B.roads ? '|r' + r.draws.indexOf(d) : '');
    if (mis.has(key)) return mis.get(key);
    const mi = mats[name].createInstance(), U = d.uniforms;
    for (const [nm, v] of Object.entries(B.params(U))) {
      if (v == null) throw new Error(`${name}: parameter ${nm} has no value`);
      const a = [].concat(v); mi[SET[a.length]](nm, a.length === 1 ? a[0] : a);
    }
    for (const T of B.tables || []) { const buf = new (T.uint ? Uint32Array : Float32Array)(T.w * T.h * 4); T.fill(U, buf); mi.setTextureParameter(T.name, mkTex(T.w, T.h, T.uint ? 'RGBA32UI' : 'RGBA32F', T.uint ? 'RGBA_INTEGER' : 'RGBA', T.uint ? 'UINT' : 'FLOAT', buf, false), dummyF.smp); nTexArrays++; }
    const IT = B.instanceTable;
    if (IT) { /* per-instance records (datatex.glsl: 256 per row, IT.instances texels each) */
      const N = mesh.instanced ? d.inst : 1, per = 256, w = Math.min(N, per) * IT.instances, h = Math.ceil(N / per), buf = new Float32Array(w * h * 4), e4 = [];
      for (let i = 0; i < N; i++) IT.fields.forEach((fs, c) => {
        const at = ((Math.floor(i / per) * w) + (i % per) * IT.instances + c) * 4; let k = 0;
        for (const f of fs) { const bd = d.vao[f]; if (!bd) { k++; continue; } const v = readElem(S, bd, bd.divisor ? Math.floor(i / bd.divisor) : 0, e4), m = bd.constant ? 4 : bd.size; for (let q = 0; q < m && k < 4; q++, k++) buf[at + k] = v[q]; }
      });
      mi.setTextureParameter(IT.name, mkTex(w, h, 'RGBA32F', 'RGBA', 'FLOAT', buf, false), dummyF.smp);
    }
    for (const sm of B.samplers) { /* (name, or [name, the game's sampler name]) */
      const [nm, src] = [].concat(sm), id = d.textures[src || nm], e = id != null && S.texs[id]?.data ? texOf(id) : nm === 'tFacU' ? dummyU : dummyF;
      mi.setTextureParameter(nm, e.tx, e.smp);
    }
    if (B.roads) mi.setTextureParameter('roadRec', vbRoad(d).rec, dummyF.smp);
    if (BENCH) { mi.setDepthCulling(false); mi.setDepthWrite(false); } /* (bench: every copy shades every pixel it covers) */
    mi.setCullingMode(d.material.side === 0 ? F.CullingMode.BACK : d.material.side === 1 ? F.CullingMode.FRONT : F.CullingMode.NONE);
    if (d.material.polygonOffset) mi.setPolygonOffset(d.material.polygonOffset[0], d.material.polygonOffset[1]);
    mis.set(key, mi); return mi;
  };
  let tris = 0; const ents = [], made = [];
  for (const d of drawsOf(r)) {
    const name = matName(d), mesh = r.meshes[d.mesh], meta = OWN ? null : S.report.programs[name].meta;
    STEP = `draw ${d.prog} vb`; const { vb, ib } = OWN ? vbOwned(d, OWNED[d.family]) : vbFor(d, meta); STEP = `draw ${d.prog} mi`; const mi = OWN ? miOwned(d, name, OWNED[d.family], mesh) : miFor(d, name, meta, mesh); STEP = `draw ${d.prog} renderable (offset ${d.offset} count ${d.count} type ${d.indexType} elem ${d.elem} bsphere ${JSON.stringify(mesh.bsphere)})`;
    const bs = mesh.bsphere || [0, 0, 0, 1e6];
    const per = d.indexType === 5125 ? 4 : d.indexType === 5123 ? 2 : 1;
    const e = F.EntityManager.get().create();
    const roadG = OWN && OWNED[d.family]?.roads ? vbRoad(d) : null;
    let B = F.RenderableManager.Builder(1).material(0, mi); STEP += ' geometry'; B = roadG ? B.geometryOffset(0, F.RenderableManager$PrimitiveType.TRIANGLES, vb, ib, 0, roadG.count) : B.geometryOffset(0, F.RenderableManager$PrimitiveType.TRIANGLES, vb, ib, d.offset / per, d.count); STEP += ' box';
    B = B.boundingBox({ center: bs.slice(0, 3), halfExtent: [bs[3], bs[3], bs[3]] }).castShadows(false).receiveShadows(false).culling(!mesh.instanced);
    if (mesh.instanced) B = B.instances(d.inst); /* (culling off for these: the box would have to hold every instance) */
    STEP += " build"; B.build(engine, e);
    if (!tm.hasComponent(e)) tm.create(e);
    tm.setTransform(tm.getInstance(e), Array.from(mesh.matrixWorld));
    scene.addEntity(e); ents.push(e); tris += d.count / 3 * Math.max(1, d.inst);
    made.push({ mi, vb, ib, roadG, d, per, bs, mesh });
  }
  STEP = 'frames'; const place = (f) => camera.setModelMatrix(Array.from(camAt(r, f).elements));
  place(0);
  const tSetup = performance.now();
  if (BENCH) { /* K renderables per road draw (same buffers and material instance), K in the scene at a time */
    const copies = made.map((m, i) => Object.assign([ents[i]], { shown: 1 }));
    const setReps = (K) => copies.forEach((c, i) => {
      const m = made[i];
      while (c.length < K) { const e = F.EntityManager.get().create();
        let B = F.RenderableManager.Builder(1).material(0, m.mi); B = m.roadG ? B.geometryOffset(0, F.RenderableManager$PrimitiveType.TRIANGLES, m.vb, m.ib, 0, m.roadG.count) : B.geometryOffset(0, F.RenderableManager$PrimitiveType.TRIANGLES, m.vb, m.ib, m.d.offset / m.per, m.d.count);
        B.boundingBox({ center: m.bs.slice(0, 3), halfExtent: [m.bs[3], m.bs[3], m.bs[3]] }).castShadows(false).receiveShadows(false).culling(true).build(engine, e);
        if (!tm.hasComponent(e)) tm.create(e); tm.setTransform(tm.getInstance(e), Array.from(m.mesh.matrixWorld)); c.push(e); }
      const shown = c.shown; for (let k = shown; k < K; k++) scene.addEntity(c[k]); for (let k = K; k < shown; k++) scene.remove(c[k]); c.shown = K; });
    const res = await benchLoop(label, () => renderer.render(swap, view), setReps, gl, canvas);
    res.webgl = glInfo(gl); try { F.Engine.destroy(engine); } catch { /* (teardown only) */ } gl.getExtension('WEBGL_lose_context')?.loseContext(); canvas.remove(); return res;
  }
  const res = await frameLoop(label, r, () => renderer.render(swap, view), place, canvas, () => ({ draws: null, triangles: null }), t0);
  res.compileMs = materialLoadMs + res.firstRenderMs; res.compileNote = 'engine.createMaterial() for each .filamat (incl. fetch) + the first render() (Filament compiles each program the first time it is drawn; the JS API has no Material.compile())';
  res.materialLoadMs = materialLoadMs; res.setupMs = tSetup - t0; res.filamentInitMs = filInitMs; res.materials = names.size; res.materialInstances = mis.size; res.arrayTextures = nTexArrays;
  res.renderables = ents.length; res.paddedAttributes = [...PADDED]; res.expandedConstantAttributes = [...EXPANDED]; res.submittedTriangles = Math.round(tris); res.webgl = glInfo(gl); res.antialias = gl.getContextAttributes().antialias; res.samples = gl.getParameter(gl.SAMPLES);
  res.programsLinked = gl.__ins.links;
  STEP = 'teardown'; try { F.Engine.destroy(engine); } catch (e) { res.teardownError = String(e); } /* (teardown only: the run is measured already) */ gl.getExtension('WEBGL_lose_context')?.loseContext(); canvas.remove();
  return res;
}
/* the same counters on both contexts, wrapped as soon as each exists: programs linked, and the draw calls and
   triangles of a frame (frameLoop resets them per frame) */
function instrument(gl) {
  if (gl.__ins) return gl; const I = (gl.__ins = { links: 0, draws: 0, tris: 0 }), w = (n, f) => { const o = gl[n].bind(gl); gl[n] = (...a) => { f(...a); return o(...a); }; };
  w('linkProgram', () => I.links++);
  w('drawElements', (m, c) => { I.draws++; I.tris += c / 3; }); w('drawArrays', (m, f0, c) => { I.draws++; I.tris += c / 3; });
  w('drawElementsInstanced', (m, c, t, o, n) => { I.draws++; I.tris += c / 3 * n; }); w('drawArraysInstanced', (m, f0, c, n) => { I.draws++; I.tris += c / 3 * n; });
  return gl;
}

/* ---------------- the measured loop, the same for both ---------------- */
function glInfo(gl) { const x = gl.getExtension('WEBGL_debug_renderer_info'); return { renderer: x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), vendor: x ? gl.getParameter(x.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR), version: gl.getParameter(gl.VERSION) }; }
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))] : null; };
const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
async function frameLoop(label, r, render, place, canvas, info, t0) {
  const gl = canvas.getContext('webgl2'), I = gl.__ins;
  const iv = [], rc = []; let shot = null, first = null, firstRender = null, prev = null, stats = null;
  for (let f = 0; f < FRAMES; f++) {
    const ts = await raf();
    if (prev != null) iv.push(ts - prev); prev = ts;
    if (f === 1) first = performance.now() - t0; /* (frame 0 drawn in the previous callback, presented by now) */
    place(f);
    I.draws = 0; I.tris = 0;
    const a = performance.now(); render(); const ms = performance.now() - a;
    if (f === 0) { firstRender = ms; stats = { ...info(), glDraws: I.draws, glTriangles: Math.round(I.tris) }; }
    else if (f >= WARM) rc.push(ms);
    if (f === SHOT_FRAME) shot = canvas.toDataURL('image/png');
    if (f % 30 === 0) log(`${r.pose.name} ${label}: frame ${f}/${FRAMES}`);
  }
  const ivs = iv.slice(WARM);
  return { firstFrameMs: r2(first), firstRenderMs: r2(firstRender), frames: FRAMES, warmupFrames: WARM, interval: { p50: r2(pct(ivs, 50)), p90: r2(pct(ivs, 90)), max: r2(Math.max(...ivs)), mean: r2(ivs.reduce((s, x) => s + x, 0) / ivs.length) },
    renderCall: { p50: r2(pct(rc, 50)), p90: r2(pct(rc, 90)), max: r2(Math.max(...rc)) }, draws: stats.glDraws, triangles: stats.glTriangles, threeInfo: stats.draws != null ? { calls: stats.draws, triangles: stats.triangles } : null, screenshot: shot };
}

/* ---------------- image comparison (mean absolute difference, share of pixels off by more than 8/255) ---------------- */
async function pixels(url) { const b = await createImageBitmap(await (await fetch(url)).blob()); const c = new OffscreenCanvas(b.width, b.height), g = c.getContext('2d'); g.drawImage(b, 0, 0); return g.getImageData(0, 0, b.width, b.height).data; }
async function diff(u1, u2) {
  const [a, b] = await Promise.all([pixels(u1), pixels(u2)]); if (a.length !== b.length) return null;
  let s = 0, n8 = 0; const N = a.length / 4;
  for (let i = 0; i < a.length; i += 4) { const d = (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3; s += d; if (d > 8) n8++; }
  return { meanAbs: r2(s / N), pctOver8: r2(100 * n8 / N) };
}

/* ---------------- the run ---------------- */
async function main() {
  const S = await loadSnapshot(); if (BENCH) return benchRoads(S);
  const runs = [], env = {
    ua: navigator.userAgent, device: (navigator.userAgent.match(/\(([^)]+)\)/)?.[1] || 'device').split(';').slice(-1)[0].trim(), dpr: devicePixelRatio,
    screen: [screen.width, screen.height], canvas: [W, H], frames: FRAMES, warmup: WARM, plan: RUNS, when: new Date().toISOString(), hardwareConcurrency: navigator.hardwareConcurrency, deviceMemory: navigator.deviceMemory ?? null };
  const poses = (Q.get('pose') || S.idx.poses.join(',')).split(',');
  for (const pose of poses) {
    const r = S.poses[pose];
    for (const [k, label] of RUNS.entries()) {
      log(`${pose} ${label}${k ? ` (${k + 1}/${RUNS.length})` : ''}: setting up…`);
      await raf(); await raf();
      const res = label === 'A' ? await runThree(S, r, label) : await runFilament(S, r, label);
      runs.push({ pose, label: `${label}${RUNS.slice(0, k).filter((x) => x === label).length + 1}`, renderer: label === 'A' ? 'three r170 (game programs)' : label === 'B' ? 'Filament 1.82.0, owned materials' : 'Filament 1.82.0, trial machine translation', ...res });
      await new Promise((t) => setTimeout(t, 300));
    }
  }
  /* look: A against the game's own frame, B against A */
  for (const pose of poses) {
    /* (the game's own frame has the roads and every other layer: only A against B and T is like for like) */
    const A = runs.find((x) => x.pose === pose && x.label === 'A1');
    for (const L of ['B1', 'T1']) { const X = runs.find((x) => x.pose === pose && x.label === L); if (A && X) X.vsA = await diff(X.screenshot, A.screenshot); }
  }
  const misfits = Object.fromEntries(Object.entries(S.report?.programs || {}).map(([n, p]) => [n, { family: p.family, expressible: p.expressible, misfits: p.misfits }]));
  const sizes = {}; for (const f of ['../../.cache/web/filament.js', '../../.cache/web/filament.wasm']) { try { sizes[f] = (await (await fetch(f)).arrayBuffer()).byteLength; } catch { /* (no copy) */ } }
  const result = { env, snapshot: Object.fromEntries(poses.map((p) => [p, S.poses[p].stats])), runs, misfits, filamentFiles: sizes };
  show(result, S);
  try { const resp = await fetch('result', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(result) }); result.saved = resp.ok ? (await resp.json()).file : `POST ${resp.status}`; }
  catch (e) { result.saved = 'POST failed: ' + e.message; }
  $('#stage').style.display = 'none'; $('#done').textContent = `DONE${result.saved && !/fail|POST/.test(result.saved) ? '' : ' (results not saved: ' + result.saved + ')'}`; $('#done').style.display = 'block';
  window.__result = result; document.title = 'DONE'; log('done');
}

function show(R, S) {
  const cols = ['pose', 'label', 'firstFrameMs', 'compileMs', 'interval.p50', 'interval.p90', 'interval.max', 'renderCall.p50', 'renderCall.p90', 'draws', 'triangles', 'programsLinked', 'materials', 'materialInstances', 'setupMs'];
  const get = (o, k) => k.split('.').reduce((x, y) => x?.[y], o);
  let h = '<table><tr>' + cols.map((c) => `<th>${c}</th>`).join('') + '</tr>';
  for (const r of R.runs) h += '<tr>' + cols.map((c) => `<td>${get(r, c) ?? ''}</td>`).join('') + '</tr>';
  h += '</table>';
  h += `<p class="note">canvas ${W}x${H}, devicePixelRatio ${R.env.dpr}, WebGL: ${R.runs[0]?.webgl?.renderer}; antialias ${R.runs.map((r) => r.label + ':' + r.antialias + '/' + r.samples).join(' ')}. ` +
    `Times in ms. interval = rAF to rAF after ${WARM} warm-up frames; renderCall = the CPU time inside render(). draws/triangles: GL draw calls and triangles of frame 0, counted on each context (the same wrapper for both). programsLinked: linkProgram calls on the context. setupMs: context, buffers, textures, materials before the first frame. Filament wasm init ${r2(filInitMs)} ms (once per page, not in any run).</p>`;
  for (const pose of new Set(R.runs.map((r) => r.pose))) {
    const B = R.runs.find((x) => x.pose === pose && x.label === 'B1'), T = R.runs.find((x) => x.pose === pose && x.label === 'T1');
    h += `<h3>${pose}</h3><p class="note">owned (B) vs A: ${JSON.stringify(B?.vsA)}; trial translation (T) vs A: ${JSON.stringify(T?.vsA)}</p><div class="shots">` +
      `<figure><img src="snapshot/${S.poses[pose].gameShot}"><figcaption>the game (only these layers)</figcaption></figure>` +
      R.runs.filter((r) => r.pose === pose && /1$/.test(r.label)).map((r) => `<figure><img src="${r.screenshot}"><figcaption>${r.label}: ${r.renderer}</figcaption></figure>`).join('') + '</div>';
  }
  $('#out').innerHTML = h;
}

/* a C++ exception from the wasm arrives as a pointer: the readable strings near it (the precondition's message) */
function cxxMessage(ptr) {
  const H = window.Filament?.HEAPU8; if (!H) return '';
  const deref = (p) => new DataView(H.buffer).getUint32(p, true), out = new Set();
  const scan = (a, b) => { let run = ''; for (let i = Math.max(0, a); i < Math.min(H.length, b); i++) { const c = H[i]; if (c >= 32 && c < 127) run += String.fromCharCode(c); else { if (run.length > 12) out.add(run); run = ''; } } };
  scan(ptr - 64, ptr + 512); for (let k = 0; k < 64; k += 4) { const q = deref(ptr + k); if (q > 0 && q < H.length) scan(q, q + 300); }
  return [...out].slice(0, 12).join(' | ');
}
main().catch((e) => { if (typeof e === 'number') e = new Error(`Filament threw (C++ exception ${e}) at step: ${STEP}: ${cxxMessage(e)}`); console.error(e); log('FAILED: ' + (e.stack || e)); $('#done').textContent = 'FAILED: ' + e.message; $('#done').className = 'fail'; $('#done').style.display = 'block'; document.title = 'FAILED';
  fetch('result', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ env: { ua: navigator.userAgent, device: 'failed' }, error: String(e.stack || e), runs: [] }) }).catch(() => {}); });
