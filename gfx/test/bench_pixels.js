/* Per-surface pixel cost, Classic against New (#642): the "pixels" suite of bench_globals.html (its default).
   For each surface that fills the screen at street level (gfx/test/materials/tools/bench_surfaces.py: one real triangle
   of the game's vertex data per surface, from the street-level snapshot), the page draws the triangle's plane over the
   whole canvas K times a frame, depth test and write off, culling off, with
     (i)  Classic's real program: the game's final GLSL (three r170's, captured by export_slice.py), its captured
          uniform values and textures, on its own WebGL 2 canvas (raw GL, as three binds it: the same texture
          formats, filters, mips and Low's anisotropy cap of 2);
     (ii) each owned variant on the render core (gfx.js, its own canvas), fed as the game's New-mode layer feeds it.
   The corners: the view's four corner rays meet the triangle's plane; every attribute there is extrapolated linearly
   from the triangle's three corners (both renderers get the same numbers). Method as the globals suite: unpaced, a frame
   is the draw + a 1-pixel readPixels, one macrotask apart; K doubles (on Classic) until a frame at K takes 4 display
   periods; a measurement is N frames at K and N at 2K (N for about `secs` seconds each); ms per extra copy = (median at
   2K - median at K) / K; ROUNDS rounds, the variants alternating (order rotated every round); median and min-max.
   Device state: the tablet halves its speed after 90-120 s of load. Before the rows a fixed load (the baseline: Classic's
   facade program at a fixed K) runs until its frame time is stable (and at least ?warm= seconds, default 120), and the
   baseline is measured again between surfaces; every row reports the baseline next to it and its state ('cool': within
   25% of the first baseline, 'hot': slower than that).
   ?set=lean: the rows from materials/measured/pixel_<set>.json (with _replace: exactly its rows after Classic, the first the
   reference of vsRef; #642 ground lean) instead of pixel_variants.json; ?base=<surface>: the baseline load's surface (default facade).
   ?pose=vehicle&set=vehicle (#642 vehicle lean): the player's vehicle (snapshot/bench_vehicle.json: export_slice.py --vehicle Kestrel,
   then bench_surfaces.py --pose vehicle): a liveried skin, a plain part, an unliveried skin, the canopy glass, a metal part, by day
   (_d) and in the hangar's light; vehicle_low* bound as src/gfx/layers/vehicle.js binds them (OWNED.vehicle), vehicle_lean*
   (OWNED.vlean) with the paint per vertex, the bench's bake of the paint atlas (vehAtlas) and the edge slots.
   ?pose=hangar (#642 hangar pixel cost): the hangar's snapshot (snapshot/bench_hangar.json: export_slice.py --hangar, then
   bench_surfaces.py --pose hangar): its floor (hangar_floor) and wall cladding (hangar_wall), Classic's Low programs against
   hangar_low_floor / hangar_low, bound as src/gfx/layers/hangar.js binds them (OWNED.hangar); the pipeline floor row
   (?only=floor) is made from the first wall surface when the snapshot has no facade.
   ?only=facade,road_d,... ?variants=classic,building_low,... (substring) ?drop=cand_a,... (substring: leave out) ?rounds=3 ?secs=1 ?kmax=256 ?warm=120
   ?warmmax=S (the warm phase's cap, default max(200, warm + 60)) ?scale=1 */
import { createGfx, SAMPLER } from '../../src/gfx/gfx.js';

const r2 = (v) => Math.round(v * 100) / 100, r4 = (v) => Math.round(v * 1e4) / 1e4;
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };
const raf = () => new Promise((r) => requestAnimationFrame(r));
const SNAP = 'materials/snapshot/', MATS = '../../assets/gfx/materials/';
const gunzip = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); };
const TA = { Float32: Float32Array, Uint32: Uint32Array, Int32: Int32Array, Uint16: Uint16Array, Int16: Int16Array, Uint8: Uint8Array, Int8: Int8Array };

/* ---------------- small linear algebra (column-major 4x4 as three) ---------------- */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
function mm(a, b) { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; }
function inv(m) { /* (general 4x4 inverse) */
  const a = m, o = new Array(16);
  o[0] = a[5] * a[10] * a[15] - a[5] * a[11] * a[14] - a[9] * a[6] * a[15] + a[9] * a[7] * a[14] + a[13] * a[6] * a[11] - a[13] * a[7] * a[10];
  o[4] = -a[4] * a[10] * a[15] + a[4] * a[11] * a[14] + a[8] * a[6] * a[15] - a[8] * a[7] * a[14] - a[12] * a[6] * a[11] + a[12] * a[7] * a[10];
  o[8] = a[4] * a[9] * a[15] - a[4] * a[11] * a[13] - a[8] * a[5] * a[15] + a[8] * a[7] * a[13] + a[12] * a[5] * a[11] - a[12] * a[7] * a[9];
  o[12] = -a[4] * a[9] * a[14] + a[4] * a[10] * a[13] + a[8] * a[5] * a[14] - a[8] * a[6] * a[13] - a[12] * a[5] * a[10] + a[12] * a[6] * a[9];
  o[1] = -a[1] * a[10] * a[15] + a[1] * a[11] * a[14] + a[9] * a[2] * a[15] - a[9] * a[3] * a[14] - a[13] * a[2] * a[11] + a[13] * a[3] * a[10];
  o[5] = a[0] * a[10] * a[15] - a[0] * a[11] * a[14] - a[8] * a[2] * a[15] + a[8] * a[3] * a[14] + a[12] * a[2] * a[11] - a[12] * a[3] * a[10];
  o[9] = -a[0] * a[9] * a[15] + a[0] * a[11] * a[13] + a[8] * a[1] * a[15] - a[8] * a[3] * a[13] - a[12] * a[1] * a[11] + a[12] * a[3] * a[9];
  o[13] = a[0] * a[9] * a[14] - a[0] * a[10] * a[13] - a[8] * a[1] * a[14] + a[8] * a[2] * a[13] + a[12] * a[1] * a[10] - a[12] * a[2] * a[9];
  o[2] = a[1] * a[6] * a[15] - a[1] * a[7] * a[14] - a[5] * a[2] * a[15] + a[5] * a[3] * a[14] + a[13] * a[2] * a[7] - a[13] * a[3] * a[6];
  o[6] = -a[0] * a[6] * a[15] + a[0] * a[7] * a[14] + a[4] * a[2] * a[15] - a[4] * a[3] * a[14] - a[12] * a[2] * a[7] + a[12] * a[3] * a[6];
  o[10] = a[0] * a[5] * a[15] - a[0] * a[7] * a[13] - a[4] * a[1] * a[15] + a[4] * a[3] * a[13] + a[12] * a[1] * a[7] - a[12] * a[3] * a[5];
  o[14] = -a[0] * a[5] * a[14] + a[0] * a[6] * a[13] + a[4] * a[1] * a[14] - a[4] * a[2] * a[13] - a[12] * a[1] * a[6] + a[12] * a[2] * a[5];
  o[3] = -a[1] * a[6] * a[11] + a[1] * a[7] * a[10] + a[5] * a[2] * a[11] - a[5] * a[3] * a[10] - a[9] * a[2] * a[7] + a[9] * a[3] * a[6];
  o[7] = a[0] * a[6] * a[11] - a[0] * a[7] * a[10] - a[4] * a[2] * a[11] + a[4] * a[3] * a[10] + a[8] * a[2] * a[7] - a[8] * a[3] * a[6];
  o[11] = -a[0] * a[5] * a[11] + a[0] * a[7] * a[9] + a[4] * a[1] * a[11] - a[4] * a[3] * a[9] - a[8] * a[1] * a[7] + a[8] * a[3] * a[5];
  o[15] = a[0] * a[5] * a[10] - a[0] * a[6] * a[9] - a[4] * a[1] * a[10] + a[4] * a[2] * a[9] + a[8] * a[1] * a[6] - a[8] * a[2] * a[5];
  const det = a[0] * o[0] + a[1] * o[4] + a[2] * o[8] + a[3] * o[12]; return o.map((x) => x / det);
}
const xf = (m, p, w = 1) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12] * w, m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13] * w, m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14] * w, m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15] * w];
const m3of = (m) => [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]];
function m3invT(m) { /* inverse transpose of a mat3 (column-major) */
  const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  const inv3 = [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map((x) => x / det);
  return [inv3[0], inv3[3], inv3[6], inv3[1], inv3[4], inv3[7], inv3[2], inv3[5], inv3[8]];
}
const m3x = (m, v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
function lookAt(eye, fwd, up) { /* camera world matrix (camera looks down its -z) */
  const z = norm(mul(fwd, -1)), x = norm(cross(up, z)), y = cross(z, x);
  return [...x, 0, ...y, 0, ...z, 0, ...eye, 1];
}
function perspective(fovY, aspect, n, f) { const t = 1 / Math.tan((fovY * Math.PI) / 360), nf = 1 / (n - f); return [t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * nf, -1, 0, 0, 2 * f * n * nf, 0]; }

/* ---------------- the view and the screen-filling quad ---------------- */
/* camera for a surface's view; corners: the view's corner rays on the triangle's plane; bary: their (s, t) on the triangle */
/* a wide screen (the tablet's 16:10 less Chrome's bars) swings a yawed wall view's far corner past the wall: turn toward it until all four corners land */
function viewOf(S, B, W, H) {
  if (S.view.kind !== 'wall') return viewOf1(S, B, W, H);
  for (let yaw = S.view.yaw; ; yaw -= 4) {
    try { return viewOf1({ ...S, view: { ...S.view, yaw } }, B, W, H); } catch (e) { if (yaw <= 0) throw e; }
  }
}
function viewOf1(S, B, W, H) {
  const [A0, A1, A2] = S.world, c = mul(add(add(A0, A1), A2), 1 / 3);
  let n = norm(cross(sub(A1, A0), sub(A2, A0)));
  const camP = B.camera.position, fov = B.camera.fov, aspect = W / H, V = S.view;
  if (dot(n, sub(camP, c)) < 0 && S.side !== 0) n = mul(n, -1); /* (double-sided: the side the game's camera saw) */
  const thf = Math.tan((fov * Math.PI) / 360), hh = Math.atan(thf * aspect);
  let eye, fwd, up = [0, 1, 0];
  const gameFwd = (() => { const m = inv(B.camera.matrixWorldInverse); return norm([-m[8], -m[9], -m[10]]); })();
  if (V.kind === 'wall') {
    const nh = norm([n[0], 0, n[2]]), yaw = (V.yaw * Math.PI) / 180, p = (V.pitch * Math.PI) / 180;
    eye = add(c, mul(nh, V.dist)); eye[1] = c[1];
    const back = mul(nh, -1), side = norm(cross([0, 1, 0], back)), h0 = add(mul(back, Math.cos(yaw)), mul(side, Math.sin(yaw)));
    fwd = norm(add(mul(h0, Math.cos(p)), [0, Math.sin(p), 0]));
  } else if (V.kind === 'ground') {
    let along = sub(gameFwd, mul(n, dot(gameFwd, n)));
    if (V.along === 'line' && S.rec_reduced) { const L = S.rec_reduced[4]; along = [L[2], 0, L[3]]; along = sub(along, mul(n, dot(along, n))); }
    along = norm(along);
    eye = add(c, mul(n, V.eye));
    const pitch = Math.atan(V.eye / V.far) + Math.atan(thf); /* (the top edge's ray meets the ground `far` metres ahead) */
    fwd = norm(add(mul(along, Math.cos(pitch)), mul(n, -Math.sin(pitch)))); up = n;
  } else if (V.kind === 'face') { /* (#642 vehicle lean: straight at the triangle along its normal, dist metres off; a part of any slope) */
    eye = add(c, mul(n, V.dist)); fwd = mul(n, -1); up = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  } else { /* 'down': straight down on the street's centre line, the street across the screen's width (tarmac: discards past hw) */
    const ux = S.attrs.uv.values.map((v) => v[0]), g = planeGrad(S.world, ux, n), gl = Math.hypot(...g) || 1, gx = mul(g, 1 / gl);
    const uc = (ux[0] + ux[1] + ux[2]) / 3, centre = sub(c, mul(gx, uc / gl)), hw = S.attrs.rinfo.values[0][0];
    const hgt = Math.min(12, Math.max(1.5, (hw - V.margin) / Math.tan(hh))); /* (a square's tarmac has hw 10000: 12 m up) */
    eye = add(centre, mul(n, hgt)); fwd = mul(n, -1); up = cross(n, gx);
  }
  const cam = lookAt(eye, fwd, up), proj = perspective(fov, aspect, 0.1, 4000), vp = mm(proj, inv(cam)), ivp = inv(vp);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => {
    const a = xf(ivp, [x, y, -1]), b = xf(ivp, [x, y, 1]), o = mul(a.slice(0, 3), 1 / a[3]), e = mul(b.slice(0, 3), 1 / b[3]), d = norm(sub(e, o));
    const den = dot(d, n); const t = dot(sub(A0, o), n) / den;
    if (!(t > 0) || !isFinite(t) || t > 400) throw new Error(`${S.name}: a corner ray misses the plane`);
    return add(o, mul(d, t));
  });
  /* (s, t): X = A0 + s (A1 - A0) + t (A2 - A0), least squares in the plane */
  const e1 = sub(A1, A0), e2 = sub(A2, A0), a11 = dot(e1, e1), a12 = dot(e1, e2), a22 = dot(e2, e2), det = a11 * a22 - a12 * a12;
  const bary = corners.map((X) => { const r = sub(X, A0), b1 = dot(r, e1), b2 = dot(r, e2); return [(a22 * b1 - a12 * b2) / det, (a11 * b2 - a12 * b1) / det]; });
  return { cam, proj, view: inv(cam), eye, corners, bary, n };
}
function planeGrad(P, f, n) { /* gradient of a linear function f over a triangle P, in its plane */
  const e1 = sub(P[1], P[0]), e2 = sub(P[2], P[0]), a11 = dot(e1, e1), a12 = dot(e1, e2), a22 = dot(e2, e2), det = a11 * a22 - a12 * a12;
  const d1 = f[1] - f[0], d2 = f[2] - f[0], s = (a22 * d1 - a12 * d2) / det, t = (a11 * d2 - a12 * d1) / det; return add(mul(e1, s), mul(e2, t));
}
/* an attribute's values at the 4 corners (linear from the triangle's 3) */
const extra = (vals, bary) => bary.map(([s, t]) => vals[0].map((v0, i) => v0 + s * (vals[1][i] - v0) + t * (vals[2][i] - v0)));

/* ---------------- textures: decoded once, the same bytes for both renderers ---------------- */
async function loadTextures(B, log) {
  const T = {};
  for (const t of B.textures) {
    if (t.skipped) continue; log(`texture ${t.id} (${t.w}x${t.h})`);
    if (t.file.endsWith('.raw')) { const b = await gunzip(SNAP + t.file + '.gz'); t.data = new TA[t.dataType](b.buffer, b.byteOffset, b.byteLength / TA[t.dataType].BYTES_PER_ELEMENT); }
    else { const bmp = await createImageBitmap(await (await fetch(SNAP + t.file)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d'); g.drawImage(bmp, 0, 0); t.data = new Uint8Array(g.getImageData(0, 0, bmp.width, bmp.height).data.buffer); bmp.close(); t.dataType = 'Uint8'; }
    const comps = t.format === 1028 ? 1 : 4;
    if (t.flipY && t.h > 1) { const row = t.w * comps, a = t.data, o = new a.constructor(a.length); for (let y = 0; y < t.h; y++) o.set(a.subarray(y * row, (y + 1) * row), (t.h - 1 - y) * row); t.data = o; }
    t.comps = comps; t.mips = !!t.mipmaps && [1004, 1005, 1007, 1008].includes(t.minFilter);
    T[t.id] = t;
  }
  return T;
}
const ANISO_LOW = 2; /* (src/aniso.js LOW_ANISO: three clamps every texture's anisotropy to it at Low) */

/* ---------------- Classic: the game's program in raw WebGL 2, as three r170 binds it ---------------- */
function classicGL(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, depth: true, alpha: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic'); gl.getExtension('OES_texture_float_linear');
  const texs = new Map();
  const tex = (t) => {
    if (texs.has(t.id)) return texs.get(t.id);
    const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.pixelStorei(gl.UNPACK_ALIGNMENT, t.comps === 1 ? 1 : 4);
    let fmt;
    if (t.format === 1033) fmt = [gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT];
    else if (t.dataType === 'Float32' && t.type === 1016) fmt = [gl.RGBA16F, gl.RGBA, gl.FLOAT]; /* (HalfFloatType, read back as floats: the hangar's PMREM map) */
    else if (t.dataType === 'Float32') fmt = [gl.RGBA32F, gl.RGBA, gl.FLOAT];
    else if (t.format === 1028) fmt = [gl.R8, gl.RED, gl.UNSIGNED_BYTE];
    else fmt = [t.colorSpace === 'srgb' ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE];
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt[0], t.w, t.h, 0, fmt[1], fmt[2], t.data);
    const integer = t.format === 1033, F = { 1003: gl.NEAREST, 1004: gl.NEAREST_MIPMAP_NEAREST, 1005: gl.NEAREST_MIPMAP_LINEAR, 1006: gl.LINEAR, 1007: gl.LINEAR_MIPMAP_NEAREST, 1008: gl.LINEAR_MIPMAP_LINEAR };
    const WR = { 1000: gl.REPEAT, 1001: gl.CLAMP_TO_EDGE, 1002: gl.MIRRORED_REPEAT };
    if (t.mips && !integer) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, integer ? gl.NEAREST : t.mips ? F[t.minFilter] : (t.minFilter === 1003 ? gl.NEAREST : gl.LINEAR));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, integer || t.magFilter === 1003 ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, WR[t.wrapS] || gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, WR[t.wrapT] || gl.CLAMP_TO_EDGE);
    if (aniso && (t.anisotropy || 1) > 1 && !integer) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(t.anisotropy, ANISO_LOW));
    texs.set(t.id, x); return x;
  };
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Classic shader: ' + gl.getShaderInfoLog(s)); return s; };
  /* one surface: its program, uniforms, the quad; draw(K) draws K copies */
  function surface(B, S, T, VW) {
    const P = B.programs[S.prog], pr = gl.createProgram();
    gl.attachShader(pr, shader(gl.VERTEX_SHADER, P.vs)); gl.attachShader(pr, shader(gl.FRAGMENT_SHADER, P.fs)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('Classic link: ' + gl.getProgramInfoLog(pr));
    gl.useProgram(pr);
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const U = S.uniforms, M = S.instanced ? S.matrixWorld : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const M3it = m3invT(m3of(S.matrixWorld));
    /* attributes at the 4 corners; non-instanced: positions and normals in world space (model matrix identity) */
    const na = gl.getProgramParameter(pr, gl.ACTIVE_ATTRIBUTES);
    for (let i = 0; i < na; i++) {
      const a = gl.getActiveAttrib(pr, i), loc = gl.getAttribLocation(pr, a.name);
      if (a.name === 'instanceMatrix') { const im = [0, 1, 2, 3].map((c) => S.instance[`instanceMatrix#${c}`]); for (let c = 0; c < 4; c++) { gl.disableVertexAttribArray(loc + c); gl.vertexAttrib4fv(loc + c, im[c]); } continue; }
      if (S.instanced && S.instance[a.name]) { gl.disableVertexAttribArray(loc); const v = S.instance[a.name]; gl.vertexAttrib4fv(loc, [v[0] ?? 0, v[1] ?? 0, v[2] ?? 0, v.length > 3 ? v[3] : 1]); continue; }
      const A = S.attrs[a.name];
      if (!A || A.constant) { gl.disableVertexAttribArray(loc); gl.vertexAttrib4fv(loc, A ? A.values[0] : [0, 0, 0, 1]); continue; }
      let vals = extra(A.values, VW.bary);
      if (a.name === 'position' && !S.instanced) vals = VW.corners;
      if (a.name === 'normal' && !S.instanced) vals = vals.map((v) => norm(m3x(M3it, v)));
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vals.flat()), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, vals[0].length, gl.FLOAT, false, 0, 0);
    }
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
    /* uniforms: as captured, with the camera's own (built-ins, view-space light directions turned to this view) */
    const gameV = U.viewMatrix, gameVi = inv(gameV), MV = mm(VW.view, M), turn = (d) => { const w = xf(gameVi, d, 0); const v = xf(VW.view, w, 0); return norm(v.slice(0, 3)); };
    const move = (p) => xf(VW.view, xf(gameVi, p, 1), 1).slice(0, 3); /* (a spot / point light's view-space position: the hangar's key) */
    const over = { modelMatrix: M, viewMatrix: VW.view, modelViewMatrix: MV, projectionMatrix: VW.proj, normalMatrix: m3invT(m3of(MV)), cameraPosition: VW.eye, isOrthographic: false };
    const nu = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS); let unit = 0; const binds = [];
    for (let i = 0; i < nu; i++) {
      const u = gl.getActiveUniform(pr, i), loc = gl.getUniformLocation(pr, u.name), base = u.name.replace(/\[0\]$/, '');
      if (u.type === gl.SAMPLER_2D || u.type === gl.UNSIGNED_INT_SAMPLER_2D || u.type === gl.INT_SAMPLER_2D) {
        const id = S.textures[base]; const tx = id != null && T[id] ? tex(T[id]) : null;
        gl.uniform1i(loc, unit); binds.push([unit, tx]); unit++; continue;
      }
      let v = over[base] ?? U[u.name];
      if (/Lights\[\d+\]\.direction$/.test(u.name) && v) v = turn(v);
      if (/(spot|point)Lights\[\d+\]\.position$/.test(u.name) && v) v = move(v);
      if (v == null) continue;
      const f = [].concat(v).flat(Infinity).map((x) => (typeof x === 'boolean' ? +x : x));
      switch (u.type) {
        case gl.FLOAT: gl.uniform1fv(loc, f); break; case gl.FLOAT_VEC2: gl.uniform2fv(loc, f); break; case gl.FLOAT_VEC3: gl.uniform3fv(loc, f); break; case gl.FLOAT_VEC4: gl.uniform4fv(loc, f); break;
        case gl.INT: case gl.BOOL: gl.uniform1iv(loc, f); break; case gl.INT_VEC2: gl.uniform2iv(loc, f); break; case gl.INT_VEC3: gl.uniform3iv(loc, f); break; case gl.INT_VEC4: gl.uniform4iv(loc, f); break;
        case gl.UNSIGNED_INT: gl.uniform1uiv(loc, f); break; case gl.UNSIGNED_INT_VEC4: gl.uniform4uiv(loc, f); break;
        case gl.FLOAT_MAT3: gl.uniformMatrix3fv(loc, false, f); break; case gl.FLOAT_MAT4: gl.uniformMatrix4fv(loc, false, f); break;
        default: throw new Error(`Classic uniform ${u.name}: type 0x${u.type.toString(16)}`);
      }
    }
    gl.bindVertexArray(null);
    return {
      draw(K) {
        gl.useProgram(pr); gl.bindVertexArray(vao);
        if (S.material?.transparent) { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); } /* (a blended part as three draws it: NormalBlending) */
        for (const [un, tx] of binds) { gl.activeTexture(gl.TEXTURE0 + un); gl.bindTexture(gl.TEXTURE_2D, tx); }
        if (S.instanced) gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0, K); else for (let k = 0; k < K; k++) gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
        gl.bindVertexArray(null);
      },
    };
  }
  return { gl, surface, clear(c) { gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.depthMask(false); gl.clearColor(...c); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); } };
}

/* ---------------- New: the owned materials on the render core, fed as the game's layers feed them ---------------- */
/* the global slots from a draw's captured uniforms (src/gfx/layers/frameGlobals.js; CONVENTIONS.md "Global slots") */
function globalsOf(U) {
  const Vi = inv(U.viewMatrix), w = (d) => { const x = xf(Vi, d, 0); return norm(x.slice(0, 3)); }, v3 = (a, ww = 0) => [a?.[0] ?? 0, a?.[1] ?? 0, a?.[2] ?? 0, ww], g = (k, d) => U[k] ?? d;
  const SH = g('fogLSunH', [0, 1]), LF = g('fogLF', [0, 0]), LH = g('fogLH', [0, 0, 0, 0]), K = g('uLeanK', [0, 0, 0, 0]);
  return { 0: [...w(U['directionalLights[0].direction'] || [0, 1, 0]), g('toneMappingExposure', 1)], 1: v3(U['directionalLights[0].color']), 2: v3(U.ambientLightColor, g('fogLE0', 1)),
    4: [...w(U['hemisphereLights[0].direction'] || [0, 1, 0]), 0], 5: v3(U['hemisphereLights[0].skyColor']), 6: v3(U['hemisphereLights[0].groundColor']),
    10: [...v3(U.fogColor).slice(0, 3), g('fogNear', -1)], 11: [g('fogFar', 1), g('fogLite', 0), 0, 0], 12: v3(U.fogSunDir),
    13: v3(U.fogLA), 14: v3(U.fogLB), 15: v3(U.fogLC), 16: v3(U.fogLP), 17: v3(U.fogLZ), 18: v3(U.fogLExt), 19: v3(U.fogLGlow),
    20: [SH[0], SH[1], LF[0], LF[1]], 21: [LH[0], LH[1], LH[2], LH[3]], 22: [...v3(U.envLiteHz).slice(0, 3), g('envLiteK', 0)], 23: v3(U.envLiteZen), 24: v3(U.envLiteGnd),
    25: v3(U.uLeanSky), 26: [K[0], K[1], K[2], K[3]] };
}
const Z4 = [0, 0, 0, 0];
const GROUND = [['satSun', 3], ['satCliff', 4], ['satWB', 4], ['satHiR', 4], ['rockK', 4], ['rockSun', 4], ['rockRim', 4], ['rockCliff', 4], ['rockOpt', 4], ['rockShd', 4], ['rockLit', 4], ['rockVeg', 4], ['rockFace', 4]];
const fit = (v, n, d = 0) => { const a = v == null ? [] : [].concat(v); return Array.from({ length: n }, (_, i) => +(a[i] ?? d)); };
const groundParams = (U) => [...GROUND.map(([k, n]) => [k, fit(U[k] ?? (k === 'satWB' ? [1, 1, 1, 1] : k === 'rockCliff' ? [1, 0, 0, 0] : k === 'satSun' ? [0, 1, 0] : null), n)]), ['sat', [U.satGain ?? 1, U.satDeshade ?? 0, U.satDetail ?? 0, 0]]];
const TYPE = { 1: 'float', 2: 'float2', 3: 'float3', 4: 'float4', 9: 'mat3' };
/* the tangent-frame quaternion of a normal (src/gfx/layers/buildings.js quats), i16x4 normalised */
const quat = (n) => { let [x, y, z] = norm(n); if (z < -0.99999) return [32767, 0, 0, 0]; const s = Math.sqrt(2 + 2 * z); return [Math.round((-y / s) * 32767), Math.round((x / s) * 32767), 0, Math.round(((1 + z) / s) * 32767)]; };

function coreKit(gfx, T) {
  const ids = new Map(), near = SAMPLER.make({ min: 'nearest', mag: 'nearest' });
  const MIN = { 1003: 'nearest', 1004: 'nearestMipNearest', 1005: 'nearestMipLinear', 1006: 'linear', 1007: 'linearMipNearest', 1008: 'linearMipLinear' }, WR = { 1000: 'repeat', 1001: 'clamp', 1002: 'mirror' };
  const data = (w, h, format, d) => { const id = gfx.createTexture({ width: w, height: h, format }); gfx.textureData(id, d, { width: w, height: h }); return id; };
  const kit = {
    near, data,
    /* a snapshot texture as the ground kit uploads it (groundKit.js tex / samplerOf), anisotropy capped at Low's 2 */
    tex(id, { aniso = null } = {}) {
      const t = T[id]; if (!t) return [kit.one8, near];
      let r = ids.get(id);
      if (!r) {
        const fmt = t.dataType === 'Float32' ? 'rgba32f' : t.format === 1028 ? 'r8' : t.colorSpace === 'srgb' ? 'srgba8' : 'rgba8', levels = t.mips ? Math.floor(Math.log2(Math.max(t.w, t.h))) + 1 : 1;
        const x = gfx.createTexture({ width: t.w, height: t.h, format: fmt, levels }); gfx.textureData(x, t.data, { width: t.w, height: t.h }); if (levels > 1) gfx.generateMipmaps(x);
        r = x; ids.set(id, r);
      }
      const smp = SAMPLER.make({ min: t.mips ? MIN[t.minFilter] : (t.minFilter === 1003 ? 'nearest' : 'linear'), mag: t.magFilter === 1003 ? 'nearest' : 'linear', wrapS: WR[t.wrapS] || 'clamp', wrapT: WR[t.wrapT] || 'clamp', anisotropy: aniso ?? Math.min(ANISO_LOW, t.anisotropy || 1) });
      return [r, smp];
    },
  };
  kit.one8 = data(1, 1, 'rgba8', new Uint8Array(4)); kit.one = data(1, 1, 'rgba32f', new Float32Array(4));
  /* a 256 x 256 RGBA8 noise table (BLDG_NIGHT_TEX), the same bytes every run (xorshift32 from a fixed seed) */
  let nz = null; kit.noise = () => { if (!nz) { const d = new Uint8Array(256 * 256 * 4); let x = 2463534242; for (let i = 0; i < d.length; i++) { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; d[i] = x & 255; } nz = data(256, 256, 'rgba8', d); } return nz; };
  return kit;
}
/* gTables (24 x 3: tubeA, tubeB, rockBand) and layBits (8 x 1 float halves) from a draw's uniforms (groundKit.js) */
function gTables(kit, U) { const d = new Float32Array(24 * 3 * 4); ['tubeA[0]', 'tubeB[0]', 'rockBand[0]'].forEach((k, row) => (U[k] || []).forEach((v, i) => d.set(fit(v, 4), (row * 24 + i) * 4))); return kit.data(24, 3, 'rgba32f', d); }
function layBits(kit, U) { const d = new Float32Array(32), B = U['layBits[0]'] || []; for (let w = 0; w < 16; w++) { const x = (B[w] ?? 0) >>> 0; d[2 * w] = x & 0xffff; d[2 * w + 1] = x >>> 16; } return kit.data(8, 1, 'rgba32f', d); }

/* per surface: the owned material's vertex layout (from the corner values) and its instance's parameters and samplers */
const OWNED = {
  building(S, A, kit, gfx, mi, o) {
    const U = S.uniforms, inst = S.instanced, M3it = m3invT(m3of(S.matrixWorld));
    const nrm = A.normal.map((v) => (inst ? norm(v) : norm(m3x(M3it, v))));
    const attrs = inst
      ? [['position', 'f32x3', A.position.flat()], ['tangents', 'i16x4', nrm.map(quat).flat()], ['uv0', 'f32x2', A.uv.flat()], ['custom0', 'f32x4', A.fv.flat()], ['custom1', 'f32x2', A.fe.flat()], ['custom2', 'f32x4', new Array(16).fill(0)]]
      : [['position', 'f32x3', A.position.flat()], ['tangents', 'i16x4', nrm.map(quat).flat()], ['uv0', 'f32x2', A.uv.flat()], ['custom0', 'f32x4', A.color.map((c) => [c[0], c[1], c[2], 1]).flat()],
        ['custom1', 'f32x4', A.atl.flat()], ['custom2', 'f32x4', A.dmg.map((d) => [d[0], 0, 0, 0]).flat()]];
    const set = (k, v) => gfx.setParam(mi, k, TYPE[v.length], v);
    set('diffuse', fit(U.diffuse, 3)); set('emissive', fit(U.emissive, 3)); set('bld', [U.uDay ?? 1, U.uDark ?? 0, U.alphaTest ?? 0, U.opacity ?? 1]);
    set('uLit', fit(U.uLit, 4)); set('uProf', fit(U.uProf, 4)); set('mapTransform', fit(U.mapTransform, 9));
    /* anisotropy 2 (Low's cap, as buildings.js since #642 pixel cost; the cut twins had 8 before); option o.aniso: another */
    const dd = !!S.textures.tData, an = o.aniso ?? ANISO_LOW;
    gfx.setTexture(mi, 'map', ...kit.tex(S.textures.map, { aniso: an }));
    gfx.setTexture(mi, 'tData', ...(dd ? kit.tex(S.textures.tData, { aniso: an }) : [kit.one8, kit.near]));
    gfx.setTexture(mi, 'tDmg', ...(S.textures.tDmg != null ? kit.tex(S.textures.tDmg) : [kit.one, kit.near]));
    gfx.setTexture(mi, 'tAvg', kit.tex(S.textures.tAvg)[0], kit.near);
    /* tFacU: the game's RGBA32UI facade words as 16-bit halves (2 texels a row, buildings.js facHalves) */
    const F = kit.T[S.textures.tFacU], n = F.h, fh = new Float32Array(2 * n * 4);
    for (let r = 0; r < n; r++) for (let c = 0; c < 4; c++) { const x = F.data[r * F.w * 4 + c] >>> 0; fh[(r * 2) * 4 + c] = x & 0xffff; fh[(r * 2 + 1) * 4 + c] = x >>> 16; }
    gfx.setTexture(mi, 'tFacU', kit.data(2, n, 'rgba32f', fh), kit.near);
    const cd = new Float32Array(64 * 2 * 4); ['uRect[0]', 'uCP[0]'].forEach((k, row) => (U[k] || []).forEach((v, i) => cd.set(fit(v, 4), (row * 64 + i) * 4)));
    gfx.setTexture(mi, 'codes', kit.data(64, 2, 'rgba32f', cd), kit.near);
    if (o.codesU) gfx.setParam(mi, 'codesU', 'float4', cd); /* (BLDG_CODES_U candidates: the same 128 values as a uniform array) */
    gfx.setTexture(mi, 'inst', kit.one, kit.near);
    if (o.nTex) gfx.setTexture(mi, 'nTex', kit.noise(), kit.near); /* (BLDG_NIGHT_TEX candidates: the lit rooms' noise table) */
    let rec = null;
    if (inst) { const I = S.instance, im = [0, 1, 2, 3].map((c) => I[`instanceMatrix#${c}`]); rec = [...im[0], ...im[1], ...im[2], ...im[3], ...fit(I.fi, 4), ...fit(I.fcA, 3), I.fl[0], ...fit(I.fcB, 3), I.dmg[0]]; }
    return { attrs, transform: inst ? S.matrixWorld : null, instRec: rec, instTexels: 7, instSampler: 'inst' };
  },
  ground(S, A, kit, gfx, mi, o) { /* terrain_low (detail), terrain_low_rot (layout ground): groundKit.js terrainParams */
    if (o.gtablesU) { const d = new Float32Array(72 * 4); ['tubeA[0]', 'tubeB[0]', 'rockBand[0]'].forEach((k, row) => (S.uniforms[k] || []).forEach((v, i) => d.set(fit(v, 4), (row * 24 + i) * 4))); gfx.setParam(mi, 'gTablesU', 'float4', d); }
    const U = S.uniforms, M3it = m3invT(m3of(S.matrixWorld)), nrm = A.normal.map((v) => norm(m3x(M3it, v)));
    const attrs = [['position', 'f32x3', A.position.flat()], ['custom0', 'f32x3', nrm.flat()], ['custom1', 'f32x1', (A.aAng || [[0], [0], [0], [0]]).map((x) => x[0])]];
    const list = [['emissive', fit(U.emissive, 3)], ['tTile', [...fit(U.tOrig, 2), U.tSpan, U.shadowOn]], ['sTile', [...fit(U.sOrig, 2), U.sSpan, U.tubeN ?? 0]], ['skipRect', fit(U.skipRect, 4)],
      ['tubeBox', fit(U.tubeBox, 4)], ['tubeY', fit(U.tubeY, 2)], ['satFarR', fit(U.satFarR, 4)], ['coverR', fit(U.coverR, 3)], ['layWin', U.layWin ? fit(U.layWin, 4) : [0, 0, 1, 0]], ...groundParams(U)];
    for (const [k, v] of list) gfx.setParam(mi, k, TYPE[v.length], v);
    for (const s of ['albedoTex', 'normTex', 'shadowTex', 'satFar', 'coverTex', 'satHi']) gfx.setTexture(mi, s, ...kit.tex(S.textures[s]));
    gfx.setTexture(mi, 'gTables', gTables(kit, U), kit.near); gfx.setTexture(mi, 'layBits', layBits(kit, U), kit.near);
    return { attrs };
  },
  street(S, A, kit, gfx, mi) { /* street_low_walk*, street_low_tarmac: layout.js Sink.params 'walk' */
    const U = S.uniforms, M3it = m3invT(m3of(S.matrixWorld)), nrm = A.normal.map((v) => norm(m3x(M3it, v)));
    const attrs = [['position', 'f32x3', A.position.flat()], ['custom0', 'f32x3', nrm.flat()], ['uv0', 'f32x2', A.uv.flat()], ['custom1', 'f32x3', A.rinfo.flat()], ['custom2', 'f32x4', A.rjunc.flat()]];
    const list = [['emissive', fit(U.emissive, 3)], ['rA', [U.rRegion ?? 0, U.rWear ?? 0, U.rLay ?? 0, U.rLW ?? 0]], ['rB', [U.rYellow ?? 0, U.rLit ?? 0, U.rCity ?? 0, U.rLamp ?? 0]],
      ['rDash', fit(U.rDash, 4)], ['rTint', U.rTint ? fit(U.rTint, 3) : [1, 1, 1]], ['uGF', [U.uGF ?? 1]], ['layWin', U.layWin ? fit(U.layWin, 4) : [0, 0, 1, 0]], ['rough', [U.roughness ?? 1, U.metalness ?? 0]], ...groundParams(U)];
    for (const [k, v] of list) gfx.setParam(mi, k, TYPE[v.length], v);
    gfx.setTexture(mi, 'surfTex', ...kit.tex(S.textures.sD ?? S.textures.rD)); gfx.setTexture(mi, 'satHi', ...(S.textures.satHi != null ? kit.tex(S.textures.satHi) : [kit.one8, kit.near]));
    gfx.setTexture(mi, 'gTables', gTables(kit, U), kit.near); gfx.setTexture(mi, 'layBits', layBits(kit, U), kit.near);
    return { attrs };
  },
  flat(S, A, kit, gfx, mi) { gfx.setParam(mi, 'tint', 'float4', [0.5, 0.4, 0.3, 1]); return { attrs: [['position', 'f32x3', A.position.flat()]] }; },
  road(S, A, kit, gfx, mi, o) { /* road_low*: layout.js Sink.params roads; the record table: the triangle's record (form c / d: reduced) as record 0 */
    const U = S.uniforms, M3it = m3invT(m3of(S.matrixWorld)), nrm = A.normal.map((v) => norm(m3x(M3it, v)));
    const attrs = [['position', 'f32x3', A.position.flat()], ['custom0', 'f32x3', nrm.flat()], ['custom1', 'f32x1', [0, 0, 0, 0]]];
    const list = [['diffuse', fit(U.diffuse, 3)], ['emissive', fit(U.emissive, 3)], ['uYellow', [U.uYellow ?? 0]], ['uGF', [U.uGF ?? 1]], ['rough', [U.roughness ?? 1, U.metalness ?? 0]], ...groundParams(U)];
    for (const [k, v] of list) gfx.setParam(mi, k, TYPE[v.length], v);
    const rec = S[o.records === 'full' ? 'rec_full' : 'rec_reduced'];
    gfx.setTexture(mi, 'roadRec', rec ? kit.data(20, 1, 'rgba32f', new Float32Array(rec.flat())) : kit.one, kit.near);
    gfx.setTexture(mi, 'tDet', ...kit.tex(S.textures.tDet)); gfx.setTexture(mi, 'satHi', ...(S.textures.satHi != null ? kit.tex(S.textures.satHi) : [kit.one8, kit.near]));
    gfx.setTexture(mi, 'gTables', gTables(kit, U), kit.near);
    return { attrs };
  },
};
/* the hangar (#642 hangar pixel cost; gfx/materials/hangar_low.mat): src/gfx/layers/hangar.js envLayout / envParams / envMaps
   from the captured three material and lights. The values the layer takes from three's objects come from the draw's
   uniforms: the hemisphere (three's colours already x intensity), the key spot (view space -> world: keyD towards its
   target, three's direction points at the light; its colour x intensity), the sun; HANGAR_LOOK's fill and floor gain as
   that file has them, by day. Indoors (custom1.w 0) as the shell is. The floor's lmap (the layer's composite of paint and
   light, made on the CPU at the decal's size, sRGB, mipmapped) is the captured decal (tDecal, 1536 x 1280 sRGB at Low)
   bound as sRGB: the same size, format and filtering, so the same cost (cost is measured, not the picture: the floor's
   picture differs from Classic's by the composite's content) */
const HANGAR_FILL = [0.30, 0.31, 0.32], HANGAR_FLOOR_GAIN = 2.5; /* (src/gfx/layers/hangar.js HANGAR_LOOK fill, floorGain) */
OWNED.hangar = function (S, A, kit, gfx, mi) {
  const U = S.uniforms, floor = !!A.uv1, M3it = m3invT(m3of(S.matrixWorld)), nrm = A.normal.map((v) => norm(m3x(M3it, v)));
  const attrs = [['position', 'f32x3', A.position.flat()], ['custom0', 'f32x3', nrm.flat()], ['uv0', 'f32x2', A.uv.flat()],
    ['custom1', 'f32x4', (A.color || A.position).map((c) => (A.color ? [c[0], c[1], c[2], 0] : [1, 1, 1, 0])).flat()]];
  if (floor) attrs.push(['uv1', 'f32x2', A.uv1.flat()]);
  const Vi = inv(U.viewMatrix), wd = (d) => norm(xf(Vi, d, 0).slice(0, 3)), wp = (p) => xf(Vi, p, 1).slice(0, 3);
  const kp = wp(U['spotLights[0].position']), kd = mul(wd(U['spotLights[0].direction']), -1), kc = fit(U['spotLights[0].color'], 3), sd = wd(U['directionalLights[0].direction']), sc = fit(U['directionalLights[0].color'], 3);
  const sky = fit(U['hemisphereLights[0].skyColor'], 3), gnd = fit(U['hemisphereLights[0].groundColor'], 3), mt = fit(U.mapTransform, 9, 0);
  let tint = [...fit(U.diffuse, 3, 1), U.opacity ?? 1];
  if (floor) { /* (the floor tile's mean, linear, divided out: hangar.js meanOf) */
    const t = kit.T[S.textures.map], m = [0, 0, 0]; let n = 0;
    if (t) for (let i = 0; i < t.data.length; i += 4 * 97) { for (let k = 0; k < 3; k++) m[k] += s2l(t.data[i + k] / 255); n++; }
    tint = n ? [n / m[0], n / m[1], n / m[2], 1] : [1, 1, 1, 1];
  }
  const set = (k, v) => gfx.setParam(mi, k, 'float4', v);
  set('tint', tint); set('uvT', [mt[0], mt[4], mt[6], mt[7]]); set('kA', [...sky, 0]); set('kB', [...gnd, U.metalness ?? 0]);
  set('env', [...HANGAR_FILL, HANGAR_FLOOR_GAIN]); set('keyP', [...kp, U['spotLights[0].coneCos'] ?? 0.5]); set('keyD', [...kd, 0]); set('keyC', [...kc, 0]);
  set('sunD', [...sd, 0]); set('sunC', [...sc, 0]);
  gfx.setTexture(mi, 'map', ...kit.tex(S.textures.map));
  if (floor) { const id = 'lmap:' + S.textures.tDecal, d = kit.T[S.textures.tDecal]; if (d && !kit.T[id]) kit.T[id] = { ...d, id, colorSpace: 'srgb' }; gfx.setTexture(mi, 'lmap', ...kit.tex(id)); }
  else gfx.setTexture(mi, 'lmap', (kit.white ||= kit.data(1, 1, 'rgba8', new Uint8Array([255, 255, 255, 255]))), kit.near);
  return { attrs };
};
/* ---------------- the player's vehicle (#642 vehicle lean; ?pose=vehicle, serve.py --bench vehicle) ---------------- */
/* vehicle_low*: src/gfx/layers/vehicle.js makeInstance / layout from the captured three material (its uniforms and maps), the
   part table one identity row (the bench's corners are in the world already, as Classic's modelMatrix is the identity) */
const IDENT3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const vehMat = (U, k) => (U[k] ? fit(U[k], 9) : IDENT3);
const chOf = (vs, def) => (new RegExp(`#define ${def} uv1\\b`).test(vs) ? 1 : 0);
function vehParts(kit) { return (kit.vehParts ||= kit.data(4, 1, 'rgba32f', new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]))); }
const vehWhite = (kit) => (kit.white ||= kit.data(1, 1, 'rgba8', new Uint8Array([255, 255, 255, 255])));
function vehCommon(S, A) {
  const M3it = m3invT(m3of(S.matrixWorld)), nrm = A.normal.map((v) => norm(m3x(M3it, v))), z2 = A.position.map(() => [0, 0]);
  const uv0 = A.uv || A.uv1 || z2, uv1 = A.uv1 || uv0, col = A.color ? A.color.map((c) => c.slice(0, 3)) : A.position.map(() => [1, 1, 1]);
  return { nrm, uv0, uv1, col, lp: A.livPos ? A.livPos.map((p) => p.slice(0, 3)) : A.position.map(() => [0, 0, 0]) };
}
OWNED.vehicle = function (S, A, kit, gfx, mi) {
  const U = S.uniforms, tx = S.textures, B = S._bench, vs = B.programs[S.prog].vs, fs = B.programs[S.prog].fs, { nrm, uv0, uv1, col, lp } = vehCommon(S, A);
  const mask = U.livMask ?? 0, pv = A.pvRM;
  const attrs = [['position', 'f32x3', A.position.flat()], ['tangents', 'i16x4', nrm.map(quat).flat()], ['uv0', 'f32x2', uv0.flat()], ['uv1', 'f32x2', uv1.flat()],
    ['custom0', 'f32x4', col.map((c) => [...c, 0]).flat()], ['custom1', 'f32x4', A.position.map((_, i) => [pv ? pv[i][0] : -1, pv ? pv[i][1] : 0, mask, 0]).flat()],
    ['custom4', 'f32x4', lp.map((p) => [...p, 0]).flat()]]; /* (cabinLight and cabinSun, custom2 / custom3, left out: the core takes 8 buffers a mesh, and fC.y 0 reads neither) */
  const has = (k) => tx[k] != null, set = (k, t, v) => gfx.setParam(mi, k, t, v);
  set('fA', 'float4', [+has('map'), +has('aoMap'), +has('bumpMap'), +has('roughnessMap')]);
  set('fB', 'float4', [+has('emissiveMap'), +has('alphaMap'), +has('metalnessMap'), +has('livData')]);
  set('fC', 'float4', [U.uGrime ?? 0, 0, 0, U.uHeatC ? 1 : 0]);
  const canopy = /float ga = mix\(\s*diffuseColor\.a,\s*0\.9,\s*fres\s*\)/.test(fs), decal = /vMapUv\.x = 1\.0 - vMapUv\.x/.test(vs);
  set('fD', 'float4', [0, /uv1M/.test(vs) ? 1 : 0, (U.clearcoat ?? 0) > 0 ? 1 : 0, canopy ? 1 : decal ? 2 : 0]);
  set('ch', 'float4', [chOf(vs, 'MAP_UV'), chOf(vs, 'AOMAP_UV'), chOf(vs, 'BUMPMAP_UV'), chOf(vs, 'ROUGHNESSMAP_UV')]);
  set('ch2', 'float4', [chOf(vs, 'EMISSIVEMAP_UV'), chOf(vs, 'ALPHAMAP_UV'), chOf(vs, 'METALNESSMAP_UV'), 0]);
  for (const [p, k] of [['mapT', 'mapTransform'], ['aoT', 'aoMapTransform'], ['bumpT', 'bumpMapTransform'], ['roughT', 'roughnessMapTransform'], ['emisT', 'emissiveMapTransform'], ['alphaT', 'alphaMapTransform'], ['metalT', 'metalnessMapTransform']]) set(p, 'mat3', vehMat(U, k));
  set('diffuse', 'float4', [...fit(U.diffuse, 3, 1), U.opacity ?? 1]); set('emissive', 'float3', fit(U.emissive, 3));
  set('pbr', 'float4', [U.roughness ?? 1, U.metalness ?? 0, U.aoMapIntensity ?? 1, U.bumpScale ?? 1]);
  set('spec', 'float4', [...(U.specularColor ? fit(U.specularColor, 3) : [1, 1, 1]), U.ior ?? 1.5]);
  set('coat', 'float4', [U.clearcoat ?? 0, U.clearcoatRoughness ?? 0, U.specularIntensity ?? 1, 0]);
  const shc = U.sheenColor ? fit(U.sheenColor, 3) : [0, 0, 0]; set('sheen', 'float4', [...shc, Math.min(1, Math.max(0.07, U.sheenRoughness ?? 1))]);
  for (const k of ['heatA', 'heatB', 'heatC', 'cabin', 'nav']) set(k, 'float4', [0, 0, 0, 0]);
  set('liv', 'float4', [U.livN ?? 0, 0, 0, 0]); set('clipP', 'float4', [0, 0, 0, 1e6]);
  for (const k of ['map', 'aoMap', 'bumpMap', 'roughnessMap', 'emissiveMap', 'alphaMap', 'metalnessMap']) gfx.setTexture(mi, k, ...(has(k) ? kit.tex(tx[k]) : [vehWhite(kit), kit.near]));
  gfx.setTexture(mi, 'livData', ...(has('livData') ? [kit.tex(tx.livData)[0], kit.near] : [kit.one, kit.near]));
  gfx.setTexture(mi, 'livArt', ...(has('livArt') ? kit.tex(tx.livArt) : [vehWhite(kit), kit.near]));
  gfx.setTexture(mi, 'parts', vehParts(kit), kit.near);
  return { attrs };
};
/* the livery's layers on the CPU (liveries.js LIV_GLSL, px the footprint): the bench's paint bake for vehicle_lean_atlas */
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const fr1 = (x) => x - Math.floor(x), lhash = (n) => fr1(Math.sin(n * 91.345 + 7.13) * 43758.5453);
function texel(t, u, v) { /* bilinear, repeat, the texture's own rows (row 0 = v 0, as the bench uploads it) */
  const W = t.w, H = t.h, x = fr1(u) * W - 0.5, y = fr1(v) * H - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, c = t.comps, d = t.data, sc = t.dataType === 'Float32' ? 1 : 1 / 255;
  const at = (xx, yy) => { const i = ((((yy % H) + H) % H) * W + (((xx % W) + W) % W)) * c; return [d[i] * sc, d[i + 1] * sc, d[i + 2] * sc, d[i + 3] * sc]; };
  const a = at(x0, y0), b = at(x0 + 1, y0), e = at(x0, y0 + 1), f = at(x0 + 1, y0 + 1);
  return a.map((_, k) => (a[k] * (1 - fx) + b[k] * fx) * (1 - fy) + (e[k] * (1 - fx) + f[k] * fx) * fy);
}
function livCPU(L, art, i, P, N, px, col) {
  const r = (k) => [0, 1, 2, 3].map((c) => L.data[(i * 6 + k) * 4 + c]), t0 = r(0), t1 = r(1), A = r(2), B = r(3), bmin = r(4), bmax = r(5);
  const type = Math.round(t0[0]), fl = Math.round(t0[1]), proj = Math.round(t0[2]), Q = fl & 1 ? [Math.abs(P[0]), P[1], P[2]] : P;
  if (Q.some((x, k) => x < bmin[k] || x > bmax[k])) return col;
  let c = t1.slice(0, 3), a = 0, uv = proj === 0 ? [Q[2], Q[1]] : proj === 1 ? [Q[0], Q[2]] : [Q[0], Q[1]];
  if (type === 1) { const g = Math.hypot(A[0], A[1], A[2]); let v = Q[0] * A[0] + Q[1] * A[1] + Q[2] * A[2] + A[3] + t0[3] * Math.sin(Q[2] * t0[2]); const w = px * g + B[3];
    if (B[2] > 0) v -= B[2] * Math.floor(v / B[2]); a = sstep(B[0] - w, B[0] + w, v) * (1 - sstep(B[1] - w, B[1] + w, v)); }
  else if (type === 2) { if (proj === 3) uv = [Q[2], Math.atan2(Q[0], Q[1] - B[3]) * A[3]]; const s = Math.floor((uv[0] - A[1]) / A[0]) + Math.floor((uv[1] - A[2]) / A[0]); c = (((s % 2) + 2) % 2) < 0.5 ? t1.slice(0, 3) : B.slice(0, 3); a = 1; }
  else if (type === 3) { const u = (Q[2] - A[0]) / A[1], v = proj === 0 ? (Q[1] - A[2]) / A[3] : Q[0] / A[3];
    if (u > -0.02 && u < 1 && Math.abs(v) < 1.15) { const n = B[0], f = (v * 0.5 + 0.5) * n + 0.18 * Math.sin(u * 7 + v * 2) * u, k = Math.floor(f), fr = f - k - 0.5, Ln = 0.45 + 0.55 * lhash(k + B[1]), t = u / Ln;
      const wdt = 0.55 * Math.pow(Math.max(0, 1 - t), 0.65) * (0.8 + 0.4 * sstep(0, 0.25, u)) + 0.25 * (1 - sstep(0, 0.18, u)), tw = (2 * A[3]) / n, e = px / tw, d = wdt - Math.abs(fr), rim = 0.045 / tw;
      a = sstep(-e, e, d) * sstep(1.15, 1, Math.abs(v)); let hot = [0, 1, 2].map((q) => [1, 0.86, 0.12][q] + ([1, 0.42, 0.02][q] - [1, 0.86, 0.12][q]) * sstep(0.05, 0.55, t));
      hot = hot.map((h, q) => h + ([0.86, 0.06, 0.02][q] - h) * sstep(0.5, 0.95, t)); const m = sstep(rim - e, rim + e, d); c = c.map((x, q) => x + (hot[q] - x) * m); } }
  else if (type === 4 && art) { const face = Math.abs(proj === 0 ? N[0] : proj === 1 ? N[1] : N[2]), p = proj === 1 ? [Q[0], -Q[2]] : proj === 2 ? [-Q[0], Q[1]] : uv, ctr = proj === 1 ? [A[0], -A[1]] : proj === 2 ? [-A[0], A[1]] : [A[0], A[1]];
    const d = [(p[0] - ctr[0]) / A[2] + 0.5, (p[1] - ctr[1]) / A[3] + 0.5];
    if (face > 0.15 && d[0] > 0 && d[1] > 0 && d[0] < 1 && d[1] < 1) { if ((fl & 2) && (proj === 0 ? N[0] > 0 : P[0] > 0)) d[0] = 1 - d[0];
      const tu = [B[0] + d[0] * (B[2] - B[0]), B[1] + d[1] * (B[3] - B[1])], tx = texel(art, tu[0], tu[1]); c = tx.slice(0, 3).map(s2l); a = tx[3] * sstep(0.15, 0.35, face); } }
  const k = Math.min(1, Math.max(0, a * t1[3])); return col.map((x, q) => x + (c[q] - x) * k);
}
const gHj = (x, y, z) => fr1(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);
function gNj(x, y, z) { const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z); let fx = x - ix, fy = y - iy, fz = z - iz; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const h = (a, b, c) => gHj(ix + a, iy + b, iz + c), m = (a, b, t) => a + (b - a) * t;
  return m(m(m(h(0, 0, 0), h(1, 0, 0), fx), m(h(0, 1, 0), h(1, 1, 0), fx), fy), m(m(h(0, 0, 1), h(1, 0, 1), fx), m(h(0, 1, 1), h(1, 1, 1), fx), fy), fz); }
/* the paint atlas for the screen's plane (what a per-vehicle bake would hold for these texels): the skin's colour, the livery
   (the part's mask), the panel tint of the skin map, the grime; alpha the skin's height. N x N over the quad's (s, t) */
function vehAtlas(kit, gfx, S, A, N = 1024) {
  const key = 'vatlas:' + S.name; if (kit[key]) return kit[key];
  const U = S.uniforms, T = kit.T, L = S.textures.livData != null ? T[S.textures.livData] : null, art = S.textures.livArt != null ? T[S.textures.livArt] : null, sk = S.textures.aoMap != null ? T[S.textures.aoMap] : null;
  const { nrm, uv1, lp, col } = vehCommon(S, A), base = fit(U.diffuse, 3, 1), mask = U.livMask ?? 0, n = U.livN ?? 0, gk = U.uGrime ?? 0, P = A.position;
  const bil = (V, s, t) => V[0].map((_, k) => V[0][k] * (1 - s) * (1 - t) + V[1][k] * s * (1 - t) + V[2][k] * s * t + V[3][k] * (1 - s) * t);
  const pxM = Math.hypot(...sub(lp[1], lp[0])) / N, Nn = nrm[0], out = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const s = (i + 0.5) / N, t = (j + 0.5) / N, q = bil(lp, s, t), w = bil(P, s, t), u1 = bil(uv1, s, t), vc = bil(col, s, t);
    let c = base.map((x, k) => x * vc[k]);
    if (L) for (let l = 0; l < n; l++) if (mask & (1 << l)) c = livCPU(L, art, l, q, Nn, pxM, c);
    let h = 1;
    if (sk) { const st = texel(sk, u1[0], u1[1]); h = st[0]; c = c.map((x) => x * (1 + (st[0] - 1) * 0.4)); c = c.map((x, k) => x + ([0.58, 0.6, 0.62][k] - x) * st[2] * 0.55); }
    if (gk > 0) { const ny = Nn[1], streak = gNj(w[0] * 26, w[1] * 1.1, w[2] * 26) * (0.6 + 0.4 * gNj(w[0] * 7, w[1] * 7, w[2] * 7));
      let g = Math.min(1, Math.max(0, sstep(0.1, -0.8, ny) * 0.65 + sstep(0.55, 0.9, streak) * 0.3 * (1 - Math.abs(ny)) + (1 - h) * 1.6)) * gk;
      c = c.map((x, k) => x + (x * [0.62, 0.55, 0.46][k] + [0.035, 0.028, 0.02][k] - x) * g);
      const dust = sstep(0.45, 0.95, ny) * (0.35 + 0.65 * sstep(0.35, 0.8, gNj(w[0] * 45, w[1] * 45, w[2] * 45))) * gk * 0.32; c = c.map((x, k) => x + ([0.6, 0.54, 0.45][k] - x) * dust); }
    const o = (j * N + i) * 4; for (let k = 0; k < 3; k++) out[o + k] = Math.round(255 * l2s(Math.min(1, Math.max(0, c[k])))); out[o + 3] = Math.round(255 * h);
  }
  const id = gfx.createTexture({ width: N, height: N, format: 'srgba8', levels: Math.log2(N) + 1 }); gfx.textureData(id, out, { width: N, height: N }); gfx.generateMipmaps(id);
  return (kit[key] = { id, smp: SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', anisotropy: ANISO_LOW }) });
}
/* vehicle_lean*: the paint per vertex (the skin's colour x vertex colour: a triangle no livery edge crosses), the livery's
   first three mask layers as the edge slots, the screen quad's (s, t) as the atlas uv */
OWNED.vlean = function (S, A, kit, gfx, mi, o) {
  const U = S.uniforms, tx = S.textures, { nrm, col, lp } = vehCommon(S, A), aoT = vehMat(U, 'aoMapTransform'), uv1 = vehCommon(S, A).uv1.map(([u, v]) => [aoT[0] * u + aoT[3] * v + aoT[6], aoT[1] * u + aoT[4] * v + aoT[7]]), base = fit(U.diffuse, 3, 1), glass = !!o.glass;
  const mask = U.livMask ?? 0, rows = []; for (let l = 0; l < 24 && rows.length < 3; l++) if (mask & (1 << l)) rows.push(l); while (rows.length && rows.length < 3) rows.push(rows[rows.length - 1]);
  const packed = (rows.length ? rows[0] + 32 * rows[1] + 1024 * rows[2] : 0) + 128 * 32768; /* (k 1: vehicle_lean.mat CUSTOM2.w) */
  const attrs = [['position', 'f32x3', A.position.flat()], ['tangents', 'i16x4', nrm.map(quat).flat()], ['uv0', 'f32x2', [0, 0, 1, 0, 1, 1, 0, 1]], ['uv1', 'f32x2', uv1.flat()],
    ['custom0', 'f32x4', col.map((c) => [c[0] * base[0], c[1] * base[1], c[2] * base[2], 0]).flat()],
    ['custom1', 'f32x4', A.position.map(() => [U.roughness ?? 1, U.metalness ?? 0, U.clearcoat ?? 0, glass ? U.opacity ?? 1 : U.uGrime ?? 0]).flat()],
    ['custom2', 'f32x4', lp.map((p) => [...p, packed]).flat()]];
  gfx.setParam(mi, 'liv', 'float4', [U.livN ?? 0, 0, 0, 0]); gfx.setParam(mi, 'emissive', 'float3', fit(U.emissive, 3));
  gfx.setParam(mi, 'coat', 'float4', [U.clearcoatRoughness ?? 0, U.bumpScale ?? 1, U.aoMapIntensity ?? 1, 0]);
  gfx.setTexture(mi, 'parts', vehParts(kit), kit.near);
  if (o.atlas) { const P = vehAtlas(kit, gfx, S, A); gfx.setTexture(mi, 'paint', P.id, P.smp); } else gfx.setTexture(mi, 'paint', vehWhite(kit), kit.near);
  gfx.setTexture(mi, 'skin', ...(tx.aoMap != null ? kit.tex(tx.aoMap) : [vehWhite(kit), kit.near]));
  gfx.setTexture(mi, 'livData', ...(tx.livData != null ? [kit.tex(tx.livData)[0], kit.near] : [kit.one, kit.near]));
  gfx.setTexture(mi, 'livArt', ...(tx.livArt != null ? kit.tex(tx.livArt) : [vehWhite(kit), kit.near]));
  return { attrs };
};
const KIND = { test_flat_opaque: 'flat', hangar_low: 'hangar', hangar_low_floor: 'hangar', building_low: 'building', building_low_fdd: 'building', building_low_dd: 'building', building_low_cu: 'building', building_low_dd_cu: 'building', terrain_low: 'ground', terrain_low_rot: 'ground', terrain_low_layout: 'ground',
  street_low_walkfade: 'street', street_low_tarmac: 'street', street_low_tarmac_loop: 'street' };
const kindOf = (name) => KIND[name] || [['vehicle_lean', 'vlean'], ['vehicle_low', 'vehicle'], ['facade_lean', 'lean'], ['road_low', 'road'], ['terrain_low', 'ground'], ['street_low', 'street'], ['building_low', 'building']].find(([p]) => name.startsWith(p))?.[1] || null;
/* the build side's cut of a composed wall (#642 facade composed, candidate BLDG_PIECE): the screen quad cut at the
   boundaries the composed path tests (ly = gH, gH + band; tv = -0.12, 0 with a top line; the bay lines in the ground floor
   and v = 1 where it has doors), each piece written with the sub-code and tint the composed path gives it there and, in
   the ground floor, its word in atl.w (gH * 20 + 256 metric + 512 a band over it). A piece the piece program cannot draw
   exactly (shop colours or awning, a cornice or the shade under it, a tint other than the building's on a glass code)
   keeps the composed code and is drawn with opts.rest. Returns [{ A, piece }] over polygons (fans) */
function composedPieces(S, A, T, plainOnly = false) {
  const F = T[S.textures.tFacU], c = Math.round(A.atl[0][0]), word = (k) => { const x = F.data[c * F.w * 4 + k] >>> 0; return [x & 255, (x >>> 8) & 255, (x >>> 16) & 255, x >>> 24]; };
  const [f0, f1, f2, f3] = [0, 1, 2, 3].map(word), gH = f1[0] / 20, bH = f1[1] / 80, fl = f1[3], cp = S.uniforms['uCP[0]'] || [];
  const top = A.atl[0][3] > 0.5, doors = f0[2] < 255 && !(fl & 2); /* (a shop's ground floor stays composed whole: no cut for its doors) */
  const ly = (q) => q.atl[2] / 4 - 4, tv = (q) => q.uv[1] - q.atl[3];
  let polys = [[0, 1, 2, 3].map((i) => Object.fromEntries(Object.keys(A).map((k) => [k, A[k][i].slice()])))];
  const cut = (P, f, x) => { const a = [], b = []; let any = false;
    for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], dp = f(p) - x, dq = f(q) - x;
      if (dp <= 0) a.push(p); if (dp >= 0) b.push(p);
      if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) { any = true; const s = dp / (dp - dq), m = {}; for (const k in p) m[k] = p[k].map((v, j) => v + s * (q[k][j] - v)); a.push(m); b.push(m); } }
    return any ? [a, b].filter((r) => r.length >= 3) : [P]; };
  const cuts = [];
  if (gH > 0) cuts.push([ly, gH]); if (bH > 0) cuts.push([ly, gH + bH]);
  if (top) cuts.push([tv, -0.12], [tv, 0]);
  for (const [f, x] of cuts) polys = polys.flatMap((P) => cut(P, f, x));
  if (doors) { /* (bay 0's lines, u = 0 and 1, in the ground floor; doorUp: and v = 1) */
    const u = (q) => q.uv[0], vv = (q) => q.uv[1];
    polys = polys.flatMap((P) => { if (Math.min(...P.map(ly)) >= gH && !(fl & 32)) return [P]; const Q = (fl & 32) ? cut(P, vv, 1) : [P]; return Q.flatMap((R) => cut(R, u, 0)).flatMap((R) => cut(R, u, 1)); });
  }
  return polys.map((P) => {
    const m = {}; for (const k in P[0]) m[k] = P[0][k].map((_, j) => P.reduce((s, q) => s + q[k][j], 0) / P.length);
    const L = ly(m), b0 = Math.floor(m.uv[0]), md = (x, y) => x - y * Math.floor(x / y), door0 = b0 === 0 && f0[2] < 254.5, door2 = f1[2] > 0.5 && f0[3] < 254.5 && md(b0, f1[2]) < 0.5;
    let sub = f0[0], tint = null, gw = 0, ok = true;
    if ((fl & 32) && door0 && m.uv[1] < 1) sub = f0[2];
    else if (L < gH && gH > 0) { sub = door0 ? f0[2] : door2 ? f0[3] : f0[1]; gw = f1[0] + ((fl & 1) ? 256 : 0) + (bH > 0 ? 512 : 0); if (fl & 2) ok = false; else if (fl & 4) tint = f3.slice(0, 3); }
    if (bH > 0 && L >= gH && L < gH + bH) { sub = f2[3]; tint = (fl & 8) ? f2.slice(0, 3) : null; gw = 0; }
    const t = tv(m);
    if (top && t > -0.12) { if (t < 0) { if (fl & 16) ok = false; } else { sub = f3[3]; gw = 0; if (fl & 16) ok = false; if (fl & 8) tint = f2.slice(0, 3); } }
    if (tint && (cp[sub]?.[2] ?? 0) > 3.5) ok = false;
    if (!ok || (plainOnly && gw > 0)) return { P, piece: false }; /* (plainOnly: a ground-floor piece needs BLDG_PIECE) */
    return { P: P.map((q) => ({ ...q, atl: [sub, q.atl[1], q.atl[2], gw], ...(tint ? { color: tint.map((x) => x / 255) } : {}) })), piece: true, sub };
  });
}
/* ---------------- the lean facade (#642 facade lean, gfx/materials/facade_lean.mat) ---------------- */
/* the baked atlas, made from the game's atlas texels (what the layer's own atlas pass would do: New-side, after Classic's
   painter): per code, the wall's darkening (uCP w) and the -0.04 of a wall texel, a window's dark room (0.015) or, on glass
   codes, the glass (0.09); alpha as the game packs it. Two layouts of the same texels: a 2D array, one 112 x 112 layer a
   code (the padded cell's content texel for texel, without the padding: repeat wrap tiles it; NPOT mips), and the old 8 x 8 atlas (for
   facade_lean_grad). lcodes: 64 x 2, row 0 (uCP z, uCP w, tint share, window share), row 1 (the cell's mean colour, linear) */
const s2l = (x) => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)), l2s = (x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
function leanBake(rgba, cz, cw) {
  const a = rgba[3] / 255, wm = Math.min(1, Math.max(0, 1 - 2 * a)), k = (1 - 0.7 * cw * (1 - wm)) * (1 - 0.04 * (1 - wm)), selfLit = cz > 1.5 && cz < 3.5;
  const o = [0, 1, 2].map((i) => { let l = s2l(rgba[i] / 255) * k; if (!selfLit && wm > 0.01) l = 0.015; if (cz > 3.5 && wm > 0.5) l = 0.09; return Math.round(255 * l2s(Math.min(1, Math.max(0, l)))); });
  /* (a window texel's room is the game's near value, mix(0.015, d, pf (1 - winM)) at pf 0: 0.015 wherever winM > 0.01; the mips
     average it. Glass codes: the game's glass is a hard test (winM > 0.5); a pane's edge (0.01 < winM <= 0.5) is that dark rim,
     untinted, no glass) */
  const a2 = cz > 3.5 && wm > 0.01 ? (wm > 0.5 ? 0 : 128) : rgba[3];
  return [o[0], o[1], o[2], a2];
}
function leanAtlas(kit, gfx, S) {
  const key = 'lean:' + S.textures.map; if (kit[key]) return kit[key];
  const M = kit.T[S.textures.map], cp = S.uniforms['uCP[0]'] || [], src = M.data, N = 112, arr = new Uint8Array(N * N * 64 * 4), flat = new Uint8Array(src.length), lc = new Float32Array(64 * 2 * 4);
  const at = (x, y) => { const i = (y * M.w + x) * 4; return [src[i], src[i + 1], src[i + 2], src[i + 3]]; };
  for (let c = 0; c < 64; c++) {
    const cx = c % 8, cy = c >> 3, x0 = cx * 128, y0 = (7 - cy) * 128, cz = cp[c]?.[2] ?? 0, cw = cp[c]?.[3] ?? 0;
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const i = ((y0 + y) * M.w + x0 + x) * 4; flat.set(leanBake(at(x0 + x, y0 + y), cz, cw), i); }
    let tw = 0, wm = 0, n = 0; const mean = [0, 0, 0];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { /* (the cell's 112 x 112 texels of content, as they are: a layer is 112 x 112) */
      const q = at(x0 + 8 + x, y0 + 8 + y), lin = [s2l(q[0] / 255), s2l(q[1] / 255), s2l(q[2] / 255), q[3] / 255];
      arr.set(leanBake(q, cz, cw), ((c * N + y) * N + x) * 4);
      tw += Math.min(1, Math.max(0, 2 * lin[3] - 1)); wm += Math.min(1, Math.max(0, 1 - 2 * lin[3])); for (let k = 0; k < 3; k++) mean[k] += lin[k]; n++;
    }
    lc.set([cz, cw, tw / n, wm / n], c * 4); lc.set([mean[0] / n, mean[1] / n, mean[2] / n, 0], (64 + c) * 4);
  }
  const A = gfx.createTexture({ width: N, height: N, layers: 64, format: 'srgba8', levels: 7 }); gfx.textureData(A, arr, { width: N, height: N, depth: 64 }); gfx.generateMipmaps(A);
  const F = gfx.createTexture({ width: M.w, height: M.h, format: 'srgba8', levels: 11 }); gfx.textureData(F, flat, { width: M.w, height: M.h }); gfx.generateMipmaps(F);
  const r = { A, F, L: kit.data(64, 2, 'rgba32f', lc), sA: SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', wrapS: 'repeat', wrapT: 'repeat', anisotropy: ANISO_LOW }),
    sF: SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', anisotropy: ANISO_LOW }) };
  return (kit[key] = r);
}
/* the build side's cut for the lean program: every piece of a composed wall is a plain piece (its sub-code, its tint, its
   v as vertex data). Over composedPieces' choice of sub-code: the ground floor is cut at every bay line (door bays, a shop's
   three-bay groups) and at ly 0 (under it v stays 0), at the band's shade line (gH - 0.35) and the cornice's (tv -0.12);
   the shade is a vertex value (linear over the 0.35 m strip, against the game's smoothstep); a shop group's colour is the
   game's shopPal of its hash (in doubles here, so another pick than the GPU's sin); v in the ground floor = ly / gH (or
   / 3 metric). Not done: the awning, the cornice's profile (both would be baked layers of the atlas on their own pieces) */
const shopPal = (h) => (h < 0.2 ? [0.03, 0.03, 0.03] : h < 0.34 ? [0.03, 0.09, 0.05] : h < 0.46 ? [0.2, 0.02, 0.025] : h < 0.58 ? [0.02, 0.04, 0.12] : h < 0.7 ? [0.75, 0.68, 0.52] : h < 0.82 ? [0.12, 0.13, 0.14] : h < 0.91 ? [0.02, 0.14, 0.13] : [0.45, 0.04, 0.03]);
const bh1 = (x, y) => { const s = Math.fround(Math.sin(Math.fround(x * 12.9898 + y * 78.233))) * 43758.5453; return s - Math.floor(s); };
const cutP = (P, f, x) => { const a = [], b = []; let any = false;
  for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], dp = f(p) - x, dq = f(q) - x;
    if (dp <= 0) a.push(p); if (dp >= 0) b.push(p);
    if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) { any = true; const s = dp / (dp - dq), m = {}; for (const k in p) m[k] = p[k].map((v, j) => v + s * (q[k][j] - v)); a.push(m); b.push(m); } }
  return any ? [a, b].filter((r) => r.length >= 3) : [P]; };
let GRID = 0;
function leanPieces(S, A, T, whole = false) {
  const c = Math.round(A.atl[0][0]);
  let P0 = [0, 1, 2, 3].map((i) => Object.fromEntries(Object.keys(A).map((k) => [k, A[k][i].slice()])));
  if (whole) return [P0.map((q) => ({ ...q, shade: [1] }))]; /* (the gf row: the whole wall one ground-floor piece, its composed code: facade_lean_gf's upper bound) */
  /* a grid of GRID x GRID bays / floors (?leangrid=, 0: none): the per-vertex view terms (the glass's Fresnel) sampled finer */
  const grid = (polys) => { if (!(GRID > 0)) return polys; const us = A.uv.map((q) => q[0]), vs = A.uv.map((q) => q[1]);
    for (let x = Math.ceil(Math.min(...us) / GRID) * GRID; x < Math.max(...us); x += GRID) polys = polys.flatMap((P) => cutP(P, (q) => q.uv[0], x));
    for (let y = Math.ceil(Math.min(...vs) / GRID) * GRID; y < Math.max(...vs); y += GRID) polys = polys.flatMap((P) => cutP(P, (q) => q.uv[1], y));
    return polys; };
  if (c < 64) return grid([P0]).map((P) => P.map((q) => ({ ...q, shade: [1] })));
  const F = T[S.textures.tFacU], word = (k) => { const x = F.data[c * F.w * 4 + k] >>> 0; return [x & 255, (x >>> 8) & 255, (x >>> 16) & 255, x >>> 24]; };
  const [f0, f1, f2, f3] = [0, 1, 2, 3].map(word), gH = f1[0] / 20, bH = f1[1] / 80, fl = f1[3], top = A.atl[0][3] > 0.5;
  const ly = (q) => q.atl[2] / 4 - 4, tv = (q) => q.uv[1] - q.atl[3], u = (q) => q.uv[0];
  const cut = cutP;
  let polys = grid([P0]);
  const cuts = [];
  if (gH > 0) cuts.push([ly, 0], [ly, gH]); if (bH > 0) cuts.push([ly, gH + bH], [ly, gH - 0.35]);
  if (top) cuts.push([tv, -0.12], [tv, 0]);
  for (const [f, x] of cuts) polys = polys.flatMap((P) => cut(P, f, x));
  if (gH > 0) { const us = A.uv.map((q) => q[0]), lo = Math.floor(Math.min(...us)), hi = Math.ceil(Math.max(...us));
    polys = polys.flatMap((P) => { if (Math.min(...P.map(ly)) >= gH - 1e-6) return [P]; let Q = [P]; for (let x = lo; x <= hi; x++) Q = Q.flatMap((R) => cut(R, u, x)); return Q; }); }
  const md = (x, y) => x - y * Math.floor(x / y), sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return polys.map((P) => {
    const m = {}; for (const k in P[0]) m[k] = P[0][k].map((_, j) => P.reduce((s, q) => s + q[k][j], 0) / P.length);
    const L = ly(m), b0 = Math.floor(m.uv[0]), door0 = b0 === 0 && f0[2] < 254.5, door2 = f1[2] > 0.5 && f0[3] < 254.5 && md(b0, f1[2]) < 0.5;
    let sub = f0[0], tint = null, ground = false;
    if ((fl & 32) && door0 && m.uv[1] < 1) sub = f0[2];
    else if (L < gH && gH > 0) { ground = true; sub = door0 ? f0[2] : door2 ? f0[3] : f0[1];
      if (fl & 2) { const g = Math.floor((b0 + 1) / 3); tint = shopPal(bh1(A.atl[0][1] * 0.37 + c, g)); } else if (fl & 4) tint = f3.slice(0, 3).map((x) => x / 255); }
    if (bH > 0 && L >= gH && L < gH + bH) { sub = f2[3]; tint = (fl & 8) ? f2.slice(0, 3).map((x) => x / 255) : null; }
    const t = tv(m);
    if (top && t >= 0) { sub = f3[3]; if (fl & 8) tint = f2.slice(0, 3).map((x) => x / 255); }
    const gs = (fl & 1) ? 1 / 3 : 1 / Math.max(gH, 1e-3);
    return P.map((q) => { const l = ly(q); let sh = 1;
      if (ground && bH > 0) sh *= 1 - 0.4 * sm(gH - 0.35, gH, l);
      if (top && (fl & 16) && tv(q) < 0) sh *= 1 - 0.45 * sm(-0.12, 0, tv(q));
      return { ...q, atl: [sub, q.atl[1], q.atl[2], 0], uv: ground ? [q.uv[0], Math.max(l, 0) * gs] : q.uv, shade: [sh], ...(tint ? { color: tint } : {}) }; });
  });
}
OWNED.lean = function (S, A, kit, gfx, mi) {
  const U = S.uniforms, M3it = m3invT(m3of(S.matrixWorld)), nrm = A.normal.map((v) => norm(m3x(M3it, v)));
  const attrs = [['position', 'f32x3', A.position.flat()], ['tangents', 'i16x4', nrm.map(quat).flat()], ['uv0', 'f32x2', A.uv.flat()],
    ['custom0', 'f32x4', A.color.map((c, i) => [c[0], c[1], c[2], (128 + Math.round(127 * (A.shade ? A.shade[i][0] : 1))) / 255]).flat()], ['custom1', 'f32x4', A.atl.flat()]];
  const uDark = U.uDark ?? 0, nk = (U.emissive || [0])[0], sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  gfx.setParam(mi, 'lean', 'float4', [U.uDay ?? 1, uDark, nk, (fit(U.uProf, 4)[0]) * 0.1 * sm(0.3, 0.6, uDark) * nk]);
  gfx.setParam(mi, 'uLit', 'float4', fit(U.uLit, 4)); gfx.setParam(mi, 'uProf', 'float4', fit(U.uProf, 4));
  const L = leanAtlas(kit, gfx, S);
  gfx.setTexture(mi, 'atlasA', L.A, L.sA); gfx.setTexture(mi, 'atlas2', L.F, L.sF); gfx.setTexture(mi, 'lcodes', L.L, kit.near);
  { /* tFacU (facade_lean_gf: the composed code's words in the vertex stage), as building_low's: 16-bit halves */
    const F = kit.T[S.textures.tFacU], n = F.h, fh = new Float32Array(2 * n * 4);
    for (let r = 0; r < n; r++) for (let c = 0; c < 4; c++) { const x = F.data[r * F.w * 4 + c] >>> 0; fh[(r * 2) * 4 + c] = x & 0xffff; fh[(r * 2 + 1) * 4 + c] = x >>> 16; }
    gfx.setTexture(mi, 'tFacU', (kit.leanFac ||= kit.data(2, n, 'rgba32f', fh)), kit.near); }
  return { attrs };
};
/* bytes per vertex of an owned layout */
const BPV = { f32x1: 4, f32x2: 8, f32x3: 12, f32x4: 16, i16x4: 8, u8x4: 4 };

/* the variants of a surface: Classic, then each owned output (the surface's list, then the candidates of
   materials/measured/pixel_variants.json: surface name -> [{ name, output, opts, note }]) */

export async function runPixels(Q, { log, done }) {
  GRID = +(Q.get('leangrid') ?? 0);
  const ROUNDS = +Q.get('rounds') || 3, SECS = +Q.get('secs') || 1, KMAX = +Q.get('kmax') || 256, WARM = Q.get('warm') != null ? +Q.get('warm') : 120, SCALE = +Q.get('scale') || 1;
  const WARMMAX = Q.get('warmmax') != null ? +Q.get('warmmax') : Math.max(200, WARM + 60);
  const POSE = Q.get('pose') || 'eye', ONLY = Q.get('only') ? Q.get('only').split(',') : null, VSEL = Q.get('variants') ? Q.get('variants').split(',') : null, DROP = Q.get('drop') ? Q.get('drop').split(',') : [], XDROP = Q.get('xdrop') ? Q.get('xdrop').split(',') : [];
  const t0 = performance.now(), el = () => r2((performance.now() - t0) / 1000);
  const B = await (await fetch(SNAP + `bench_${POSE}.json`)).json().catch(() => { throw new Error(`gfx/test/materials/snapshot/bench_${POSE}.json missing: run gfx/test/materials/tools/bench_surfaces.py (and export_slice.py first)`); });
  const SET = Q.get('set'), BASE = Q.get('base') || 'facade';
  let cfg = {}; try { cfg = await (await fetch(`materials/measured/pixel_${SET || 'variants'}.json`)).json(); } catch { /* (no candidates) */ }
  let stat = {}; try { stat = await (await fetch('materials/measured/pixel_static.json')).json(); } catch { /* (no static counts) */ }
  /* the pipeline floor (#642): a constant colour over the same screen, a minimal GLSL program against a minimal unlit owned
     material (gfx/test/materials/test_flat_opaque.mat): what a full-screen copy costs in each renderer before any shading */
  const fac = B.surfaces.find((s) => s.name === 'facade'), fref = fac || B.surfaces.find((s) => s.view?.kind === 'wall');
  if (fref) { B.programs.floor = { vs: '#version 300 es\nprecision highp float;\nin vec3 position;\nuniform mat4 projectionMatrix, modelViewMatrix;\nvoid main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }\n',
      fs: '#version 300 es\nprecision highp float;\nout vec4 c;\nvoid main() { c = vec4(0.5, 0.4, 0.3, 1.0); }\n' };
    B.surfaces.unshift({ ...fref, name: 'floor', label: 'pipeline floor: a constant colour, full screen', family: 'floor (a minimal GLSL program)', prog: 'floor', owned: [], textures: {} });
    cfg.floor = [{ name: 'test_flat_opaque', output: 'test_flat_opaque', path: 'materials/test_flat_opaque.filamat', note: 'a minimal unlit owned material (tint only)' }, ...(cfg.floor || [])]; }
  const surfaces = B.surfaces.filter((s) => !ONLY || ONLY.includes(s.name));
  for (const s of surfaces) s._bench = B; /* (the vehicle binding reads its Classic program's text: which maps on which uv) */
  const W = Math.round(innerWidth * devicePixelRatio * SCALE), H = Math.round(innerHeight * devicePixelRatio * SCALE);
  const cvA = document.getElementById('viewA'), cvB = document.getElementById('view');
  for (const c of [cvA, cvB]) { c.width = W; c.height = H; }
  const show = (c) => { cvA.style.display = c === cvA ? 'block' : 'none'; cvB.style.display = c === cvB ? 'block' : 'none'; };
  log(`${W}x${H} (dpr ${devicePixelRatio}), pose ${POSE}: loading textures`);
  const T = await loadTextures(B, log);
  /* second samples of the facade (#642 facade cost), only when asked for by name in ?only=: facade_p, the same wall with a
     plain code (the composed facade's own base code, word 0's low byte: code 13 in the eye snapshot, a glass curtain wall),
     for the plain-code candidates; at night (#642 facade night) facade_n (the composed wall), facade_pn (the plain code)
     and facade_ddn (the cut-out twin): the game's own facade uniforms at 22 h laid over the day's (fog, sun / moon, sky,
     ambient, uDay, uDark, uLit, uProf, emissive; materials/measured/night_22h.json, tools/night_uniforms.py), or without
     that file the old stand-in (uDark 1, uDay 0, emissive 1.6, the day's fog and light). Both renderers get the same values */
  if (fac && ONLY) {
    let night = null; try { night = (await (await fetch('materials/measured/night_22h.json')).json()).uniforms; } catch { /* (the stand-in) */ }
    const nightU = (U) => (night ? { ...U, ...night } : { ...U, uDark: 1, uDay: 0, emissive: [1.6, 1.6, 1.6] });
    const nightL = night ? `the game's 22 h uniforms: uDark ${r2(night.uDark)}, uDay ${r2(night.uDay)}, emissive ${r2(night.emissive?.[0] ?? 0)}` : 'stand-in: uDark 1, uDay 0, emissive 1.6, day fog and light';
    const F = T[fac.textures.tFacU], c0 = Math.round(fac.attrs.atl.values[0][0]), base = F.data[c0 * F.w * 4] & 255;
    const plain = { ...fac.attrs, atl: { ...fac.attrs.atl, values: fac.attrs.atl.values.map((v) => [base, ...v.slice(1)]) } };
    if (ONLY.includes('facade_p')) surfaces.push({ ...fac, name: 'facade_p', label: `facade, a plain code (${base}: the composed code ${c0}'s base)`, attrs: plain });
    if (ONLY.includes('facade_n')) surfaces.push({ ...fac, name: 'facade_n', label: `facade at night (${nightL})`, uniforms: nightU(fac.uniforms) });
    if (ONLY.includes('facade_pn')) surfaces.push({ ...fac, name: 'facade_pn', label: `facade, a plain code (${base}), at night (${nightL})`, attrs: plain, uniforms: nightU(fac.uniforms) });
    const dd = B.surfaces.find((x) => x.name === 'facade_dd');
    if (dd && ONLY.includes('facade_ddn')) surfaces.push({ ...dd, name: 'facade_ddn', label: `facade, cut-out twin, at night (${nightL})`, uniforms: nightU(dd.uniforms) });
    /* composed samples (#642 facade composed): facade_g<code>, the same wall written with composed code <code> of the
       snapshot's table and moved down (atl.z) so the view's centre is 1 m under the ground floor's top: ground floor, band
       and the floors over them on screen (the facade sample itself shows the upper floors of code 85 only); facade_t<code>,
       that code with its top line (atl.w) half a floor over the view's centre: the parapet / cornice line on screen */
    if (ONLY.includes('facade_u')) surfaces.push({ ...fac, name: 'facade_u', label: `facade, composed code ${c0}: its upper floors (the facade sample, with the composed candidates)` });
    const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
    for (const nm of ONLY) {
      const g = /^facade_([gt])(\d+)$/.exec(nm); if (!g) continue;
      const code = +g[2], w1 = F.data[code * F.w * 4 + 1] >>> 0, gH = (w1 & 255) / 20, lyC = mean(fac.attrs.atl.values.map((v) => v[2])) / 4 - 4;
      const dz = g[1] === 'g' ? -4 * (lyC - (gH - 1)) : 0, top = g[1] === 't' ? mean(fac.attrs.uv.values.map((v) => v[1])) + 0.5 : 0;
      const atl = { ...fac.attrs.atl, values: fac.attrs.atl.values.map((v) => [code, v[1], v[2] + dz, g[1] === 't' ? top : v[3]]) };
      surfaces.push({ ...fac, name: nm, label: g[1] === 'g' ? `facade, composed code ${code}: its ground floor (gH ${gH} m) and band in view` : `facade, composed code ${code}: its top line in view`, attrs: { ...fac.attrs, atl } });
    }
    /* the lean facade's samples (#642 facade lean): lean_g<code> (a composed wall, its ground floor and band in view, as
       facade_g<code>), lean_p (the plain code), with n: at night. Rows: Classic, the game's output for that wall now (by day
       building_low_day / building_low_pl_day, at night building_low / building_low_pl: the reference of vsRef), then the
       lean ladder (pixel_variants.json lean_day / lean_night) */
    for (const nm of ONLY) {
      const g = /^lean_(g(\d+)|p)(n?)$/.exec(nm); if (!g) continue;
      const nite = g[3] === 'n', comp = !!g[2], code = comp ? +g[2] : base;
      let atl = { ...fac.attrs.atl, values: fac.attrs.atl.values.map((v) => [base, ...v.slice(1)]) };
      if (comp) { const w1 = F.data[code * F.w * 4 + 1] >>> 0, gH = (w1 & 255) / 20, lyC = mean(fac.attrs.atl.values.map((v) => v[2])) / 4 - 4, dz = -4 * (lyC - (gH - 1));
        atl = { ...fac.attrs.atl, values: fac.attrs.atl.values.map((v) => [code, v[1], v[2] + dz, v[3]]) }; }
      const own = comp ? (nite ? 'building_low' : 'building_low_day') : (nite ? 'building_low_pl' : 'building_low_pl_day');
      surfaces.push({ ...fac, name: nm, cfgKey: nite ? 'lean_night' : 'lean_day', owned: [own], attrs: { ...fac.attrs, atl }, ...(nite ? { uniforms: nightU(fac.uniforms) } : {}),
        label: `${comp ? `composed code ${code}, ground floor and band in view` : `plain code ${code}`}${nite ? `, at night (${nightL})` : ', by day'}` });
    }
    const order = ['floor', 'facade', 'facade_u', 'facade_p', 'facade_n', 'facade_pn', 'facade_dd', 'facade_ddn'];
    surfaces.sort((a, b) => (order.includes(a.name) ? order.indexOf(a.name) : 9) - (order.includes(b.name) ? order.indexOf(b.name) : 9));
  }
  const CL = classicGL(cvA), glA = CL.gl;
  const gfx = await createGfx(cvB, { antialias: false, onError: () => {} });
  gfx.resize(W / devicePixelRatio, H / devicePixelRatio, { dpr: devicePixelRatio }); gfx.viewport(W, H);
  try { gfx.framePolicy('always'); } catch { /* (an older core) */ }
  const glB = cvB.getContext('webgl2'), kit = coreKit(gfx, T); kit.T = T;
  const dbg = glA.getExtension('WEBGL_debug_renderer_info'), renderer = dbg ? glA.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : glA.getParameter(glA.RENDERER);
  const clear = [0.1, 0.1, 0.12, 1]; gfx.clear(clear);
  const mats = {}, mat = async (n, path) => (mats[n] ||= gfx.createMaterial(new Uint8Array(await (await fetch(path || MATS + n + '.filamat')).arrayBuffer())));

  /* ---- set up every row before any timing (compiles, uploads) ---- */
  const rows = [];
  for (const S of surfaces) {
    log(`set up ${S.name}`);
    const VW = viewOf(S, B, W, H), A = {}; for (const [k, a] of Object.entries(S.attrs)) A[k] = a.constant ? [a.values[0], a.values[0], a.values[0], a.values[0]] : extra(a.values, VW.bary);
    if (!S.instanced) A.position = VW.corners;
    const variants = [{ name: 'classic', label: `Classic (${S.family})`, renderer: 'A' }];
    const repl = cfg._replace && cfg[S.name]; if (repl) S.owned = [cfg[S.name][0].name]; /* (?set= with _replace: the set's rows only, its first the reference) */
    const owned = repl ? cfg[S.name].map((v, i) => ({ ...v, candidate: i > 0 })) : [...S.owned.map((o) => ({ name: o, output: o })), ...((cfg[S.name] || cfg[S.cfgKey] || []).map((v) => ({ ...v, candidate: true })))];
    for (const o of owned) variants.push({ ...o, label: o.name, renderer: 'B' });
    const sel = variants.filter((v) => v.renderer === 'A' || ((!VSEL || VSEL.some((x) => v.name.includes(x))) && !DROP.some((x) => v.name.includes(x)) && !XDROP.includes(v.name)));
    const row = { S, VW, variants: sel };
    for (const v of sel) {
      if (v.renderer === 'A') { v.draw = CL.surface(B, S, T, VW); v.bytesPerVertex = S.classicBytesPerVertex; continue; }
      if (v.opts?.lean) { /* (the lean facade: the build side's cut into plain pieces, one instance, a drawable per piece; a copy = every piece once) */
        const parts = leanPieces(S, A, T, !!v.opts.gf), m = await mat(v.output), mi = gfx.createInstance(m); gfx.setState(mi, { cull: 'none', depthWrite: false, depthTest: false });
        /* every piece in ONE mesh (as the layer would: more triangles, not more draws), fans of each polygon */
        const all = parts.flat(), idx = []; let o0 = 0;
        for (const P of parts) { for (let i = 1; i + 1 < P.length; i++) idx.push(o0, o0 + i, o0 + i + 1); o0 += P.length; }
        const PA = Object.fromEntries(Object.keys(all[0]).map((k) => [k, all.map((q) => q[k])])), L = OWNED.lean(S, PA, kit, gfx, mi);
        v.bytesPerVertex = L.attrs.reduce((s, a) => s + BPV[a[1]], 0);
        const mesh = gfx.createMesh({ vertexCount: all.length, indexCount: idx.length, attributes: L.attrs.map(([slot, type], i) => ({ slot, type, buffer: i, offset: 0, stride: 0, normalized: type === 'i16x4' })),
          buffers: L.attrs.map(([, type, vals]) => new Uint8Array((type === 'i16x4' ? new Int16Array(vals) : new Float32Array(vals)).buffer)), indices: new Uint16Array(idx), aabb: { center: [0, 0, 0], half: [1e4, 1e4, 1e4] } });
        v.pieces = { parts: parts.length, piece: parts.length, subs: [...new Set(parts.map((P) => P[0].atl[0]))], triangles: idx.length / 3, vertices: all.length };
        const pool = [];
        v.setK = (K) => { while (pool.length < K) pool.push(gfx.createDrawable({ mesh, mi, culling: false, hidden: true })); const on = pool.slice(0, K), off = pool.slice(K); if (off.length) gfx.visibility(off, false); if (on.length) gfx.visibility(on, true); };
        continue;
      }
      if (v.opts?.pieces) { /* (the build side's cut of the composed wall: a drawable per piece, a copy = every piece once) */
        const parts = composedPieces(S, A, T, !!v.opts.plainOnly), inst = {};
        const miOf = async (out) => (inst[out] ||= (async () => { const mi = gfx.createInstance(await mat(out)); gfx.setState(mi, { cull: 'none', depthWrite: false, depthTest: false }); return mi; })());
        const meshes = [];
        for (const { P, piece } of parts) {
          const mi = await miOf(piece ? v.output : v.opts.rest), PA = Object.fromEntries(Object.keys(P[0]).map((k) => [k, P.map((q) => q[k])]));
          const L = OWNED.building(S, PA, kit, gfx, mi, {}), n = P.length, idx = []; for (let i = 1; i + 1 < n; i++) idx.push(0, i, i + 1);
          v.bytesPerVertex = L.attrs.reduce((s, a) => s + BPV[a[1]], 0);
          meshes.push([gfx.createMesh({ vertexCount: n, indexCount: idx.length, attributes: L.attrs.map(([slot, type], i) => ({ slot, type, buffer: i, offset: 0, stride: 0, normalized: type === 'i16x4' })),
            buffers: L.attrs.map(([, type, vals]) => new Uint8Array((type === 'i16x4' ? new Int16Array(vals) : new Float32Array(vals)).buffer)), indices: new Uint16Array(idx), aabb: { center: [0, 0, 0], half: [1e4, 1e4, 1e4] } }), mi]);
        }
        v.pieces = { parts: parts.length, piece: parts.filter((p) => p.piece).length, subs: parts.map((p) => (p.piece ? p.sub : 'rest')), triangles: parts.reduce((s, p) => s + p.P.length - 2, 0) };
        const pool = [];
        v.setK = (K) => { while (pool.length < K) pool.push(meshes.map(([mesh, mi]) => gfx.createDrawable({ mesh, mi, culling: false, hidden: true }))); const on = pool.slice(0, K).flat(), off = pool.slice(K).flat(); if (off.length) gfx.visibility(off, false); if (on.length) gfx.visibility(on, true); };
        continue;
      }
      const m = await mat(v.output, v.path), mi = gfx.createInstance(m); gfx.setState(mi, { cull: 'none', depthWrite: false, depthTest: false });
      const k = kindOf(v.output); if (!k) throw new Error(`${v.output}: no binding`);
      const L = OWNED[k](S, A, kit, gfx, mi, v.opts || {});
      v.bytesPerVertex = L.attrs.reduce((s, a) => s + BPV[a[1]], 0);
      const mesh = gfx.createMesh({ vertexCount: 4, indexCount: 6, attributes: L.attrs.map(([slot, type], i) => ({ slot, type, buffer: i, offset: 0, stride: 0, normalized: type === 'i16x4' })),
        buffers: L.attrs.map(([, type, vals]) => new Uint8Array((type === 'i16x4' ? new Int16Array(vals) : new Float32Array(vals)).buffer)), indices: new Uint16Array([0, 1, 2, 0, 2, 3]), aabb: { center: [0, 0, 0], half: [1e4, 1e4, 1e4] } });
      if (L.instRec) { /* (instanced: one drawable, K identical records) */
        const d = gfx.createDrawable({ mesh, mi, culling: false, hidden: true, transform: L.transform });
        const set = gfx.createInstances({ drawable: d, mi, capacity: 2 * KMAX, texels: L.instTexels, count: 1, sampler: L.instSampler, aabb: { center: [0, 0, 0], half: [1e4, 1e4, 1e4] } });
        const recs = new Float32Array(2 * KMAX * 4 * L.instTexels); for (let i = 0; i < 2 * KMAX; i++) recs.set(L.instRec, i * 4 * L.instTexels);
        gfx.instanceData(set, 0, 2 * KMAX, L.instTexels, recs);
        v.setK = (K) => { gfx.visibility([d], K > 0); if (K > 0) gfx.instanceCount(set, K); };
      } else {
        const pool = [];
        v.setK = (K) => { while (pool.length < K) pool.push(gfx.createDrawable({ mesh, mi, culling: false, hidden: true, transform: L.transform || undefined })); const on = pool.slice(0, K), off = pool.slice(K); if (off.length) gfx.visibility(off, false); if (on.length) gfx.visibility(on, true); };
      }
    }
    rows.push(row);
  }
  gfx.globals(globalsOf(surfaces[0].uniforms));

  /* ---- the frame loops ---- */
  const chan = new MessageChannel(), tick = () => new Promise((r) => { chan.port1.onmessage = r; chan.port2.postMessage(0); });
  const pxA = new Uint8Array(4), pxB = new Uint8Array(4);
  let skipped = 0, cur = null;
  const use = (row, v) => {
    if (cur && cur.v !== v && cur.v.renderer === 'B') cur.v.setK(0);
    cur = { row, v };
    if (v.renderer === 'A') show(cvA); else { show(cvB); gfx.globals(globalsOf(row.S.uniforms)); gfx.camera(row.VW.cam, row.VW.proj, 0.1, 4000); }
  };
  const frame = async (v, K) => {
    for (let k = 0; k < 20; k++) {
      await tick();
      if (v.renderer === 'A') { const a = performance.now(); CL.clear([...clear]); v.draw.draw(K); const b = performance.now(); glA.readPixels(0, 0, 1, 1, glA.RGBA, glA.UNSIGNED_BYTE, pxA); return [performance.now() - a, b - a]; }
      const a = performance.now(); gfx.frame(); const b = performance.now(); glB.readPixels(0, 0, 1, 1, glB.RGBA, glB.UNSIGNED_BYTE, pxB); const e = performance.now();
      if (gfx.stats().rendered) return [e - a, b - a]; skipped++;
    }
    throw new Error('every frame skipped');
  };
  const timeAt = async (v, K, nf) => { if (v.renderer === 'B') v.setK(K); await frame(v, K); await frame(v, K); const t = [], c = []; for (let i = 0; i < nf; i++) { const [x, y] = await frame(v, K); t.push(x); c.push(y); } return [pct(t, 50), pct(c, 50)]; };
  const shot = async (row, v) => { use(row, v); if (v.renderer === 'B') v.setK(1); await frame(v, 1); await frame(v, 1); await tick();
    let url; if (v.renderer === 'A') { CL.clear([...clear]); v.draw.draw(1); url = cvA.toDataURL('image/png'); } else { gfx.frame(); url = cvB.toDataURL('image/png'); } return url; };
  const refresh = await (async () => { const t = []; let p = null; for (let i = 0; i < 40; i++) { const x = await raf(); if (p != null) t.push(x - p); p = x; } return pct(t.slice(5), 50); })();

  /* ---- the baseline: Classic's program of the first surface at a fixed K (frame time, ms) ---- */
  const base = rows.find((r) => r.S.name === BASE) || rows[0], bv = base.variants[0]; use(base, bv);
  let KB = 1; for (;;) { const [t] = await timeAt(bv, KB, 3); if (t > 3 * refresh || KB >= KMAX) break; KB *= 2; }
  const baseline = async () => { use(base, bv); const [t] = await timeAt(bv, KB, 3); const nf = Math.max(8, Math.ceil(2000 / t)); const [m] = await timeAt(bv, KB, nf); return r2(m); };
  const bl = []; const firstB = await baseline(); bl.push({ at: el(), ms: firstB, phase: 'warm' }); log(`baseline (K ${KB}): ${firstB} ms`);
  for (;;) { /* warm: a fixed load until the baseline is stable over 3 readings and WARM seconds have passed (or 200 s) */
    const m = await baseline(); bl.push({ at: el(), ms: m, phase: 'warm' }); log(`warm ${el()} s: baseline ${m} ms`);
    const l3 = bl.slice(-3).map((x) => x.ms), mean = l3.reduce((s, x) => s + x, 0) / l3.length, stable = l3.length === 3 && l3.every((x) => Math.abs(x - mean) / mean < 0.05);
    if ((stable && el() >= WARM) || el() > WARMMAX) break;
  }
  const warmMs = bl[bl.length - 1].ms, stateOf = (ms) => (ms > 1.25 * firstB ? 'hot' : 'cool');

  /* ---- the rows ---- */
  const out = [], shots = {}; let lastB = warmMs;
  for (const row of rows) {
    const S = row.S, V = row.variants;
    for (const v of V) shots[S.name + ':' + v.name] = await shot(row, v);
    const b0 = lastB ?? (await baseline()); if (lastB == null) bl.push({ at: el(), ms: b0, phase: 'before ' + S.name }); /* (one baseline between two surfaces: the one after the last) */
    /* K: doubled (on Classic) until a frame at K takes 4 refresh periods */
    use(row, V[0]); let K = 1, t1 = 0; const search = [];
    for (;;) { [t1] = await timeAt(V[0], K, 3); search.push([K, r2(t1)]); if (t1 > 4 * refresh || K >= KMAX) break; K *= 2; }
    const res = Object.fromEntries(V.map((v) => [v.name, []]));
    for (let q = 0; q < ROUNDS; q++) {
      const order = V.map((_, i) => V[(i + q) % V.length]);
      for (const v of order) { use(row, v);
        if (!v.nf) { const [t] = await timeAt(v, K, 2); v.nf = Math.max(3, Math.ceil((SECS * 1000) / t)); } /* (frames for about SECS at K, per variant: a variant 10x dearer than Classic takes no longer) */
        const x = await timeAt(v, K, v.nf), y = await timeAt(v, 2 * K, Math.max(3, Math.ceil(v.nf / 2)));
        res[v.name].push({ msK: r2(x[0]), ms2K: r2(y[0]), msPerCopy: r4((y[0] - x[0]) / K), cpuMsPerCopy: r4((y[1] - x[1]) / K) });
        log(`${el()} s ${S.name} ${v.name} round ${q + 1}/${ROUNDS}: K ${K} ${r2(x[0])} ms, 2K ${r2(y[0])} ms: ${r4((y[0] - x[0]) / K)} ms/copy`); }
    }
    if (cur?.v.renderer === 'B') cur.v.setK(0);
    const b1 = await baseline(); bl.push({ at: el(), ms: b1, phase: 'after ' + S.name }); lastB = b1;
    const sum = (r) => { const v = r.map((x) => x.msPerCopy); return { msPerCopy: r4(pct(v, 50)), min: r4(Math.min(...v)), max: r4(Math.max(...v)), cpuMsPerCopy: r4(pct(r.map((x) => x.cpuMsPerCopy), 50)), rounds: r }; };
    const cl = sum(res.classic);
    for (const v of V) {
      const s = sum(res[v.name]);
      out.push({ pose: POSE, label: S.name + '_' + v.name, surface: S.name, surfaceLabel: S.label, family: S.family, variant: v.name, renderer: v.renderer === 'A' ? 'Classic (three r170 program)' : 'New (render core)', output: v.output || null,
        candidate: !!v.candidate, note: v.note || null, pieces: v.pieces || null, K, framesPerMeasurement: v.nf, search, ...s, vsClassic: r4(s.msPerCopy / cl.msPerCopy), baselineBefore: b0, baselineAfter: b1,
        state: stateOf(Math.max(b0, b1)), stateNote: Math.abs(b1 - b0) / b0 > 0.1 ? 'baseline moved over the row' : '', bytesPerVertex: v.bytesPerVertex, static: stat[v.output || ('game:' + S.family)] || null });
    }
  }
  /* ---- pictures: each owned variant against Classic at K = 1 (mean absolute difference 0-255, share of pixels over 8/255); coverage ---- */
  const pixels = async (u) => { const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
  const cc = clear.map((c) => Math.round(c * 255));
  /* (willReadFrequently: a software canvas for every picture, so two equal shots halve to equal PNGs; an accelerated one filters differently) */
  const half = async (u) => { const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = im.width >> 1; c.height = im.height >> 1; c.getContext('2d', { willReadFrequently: true }).drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/png'); };
  for (const x of out) {
    const P = await pixels(shots[x.surface + ':' + x.variant]), C = await pixels(shots[x.surface + ':classic']); let d = 0, over = 0, cov = 0; const n = P.length / 4;
    for (let i = 0; i < P.length; i += 4) { const e = Math.max(Math.abs(P[i] - C[i]), Math.abs(P[i + 1] - C[i + 1]), Math.abs(P[i + 2] - C[i + 2])); d += Math.abs(P[i] - C[i]) + Math.abs(P[i + 1] - C[i + 1]) + Math.abs(P[i + 2] - C[i + 2]); if (e > 8) over++;
      if (Math.abs(P[i] - cc[0]) + Math.abs(P[i + 1] - cc[1]) + Math.abs(P[i + 2] - cc[2]) > 3) cov++; }
    x.pictureMad = r4(d / (3 * n)); x.pictureOver8 = r4(over / n); x.coverage = r4(cov / n);
    /* against the surface's reference output (its first owned variant, the game's program: building_low, building_low_dd): the
       candidates' exactness (#642 facade night): mean absolute difference, the largest, the pixels that differ at all */
    const refV = rows.find((r) => r.S.name === x.surface)?.S.owned?.[0];
    if (x.renderer !== 'Classic (three r170 program)' && refV && shots[x.surface + ':' + refV]) {
      const R = await pixels(shots[x.surface + ':' + refV]); let e = 0, mx = 0, nd = 0;
      for (let i = 0; i < P.length; i += 4) { const m = Math.max(Math.abs(P[i] - R[i]), Math.abs(P[i + 1] - R[i + 1]), Math.abs(P[i + 2] - R[i + 2])); e += Math.abs(P[i] - R[i]) + Math.abs(P[i + 1] - R[i + 1]) + Math.abs(P[i + 2] - R[i + 2]); if (m > mx) mx = m; if (m > 0) nd++; }
      x.vsRef = { output: refV, mad: r4(e / (3 * n)), max: mx, pixelsDiffer: nd };
    }
    x.screenshot = await half(shots[x.surface + ':' + x.variant]);
  }
  const env = { ua: navigator.userAgent, device: (navigator.userAgent.match(/\(([^)]+)\)/)?.[1] || 'device').split(';').slice(-1)[0].trim(), renderer, dpr: devicePixelRatio, canvas: [W, H],
    refreshMs: r2(refresh), when: new Date().toISOString(), bench: 'pixels', set: SET || null, base: base.S.name, pose: POSE, rounds: ROUNDS, secs: SECS, kmax: KMAX, warmSecs: WARM, warmMaxSecs: WARMMAX, baselineK: KB, firstBaselineMs: firstB, warmBaselineMs: warmMs, totalSecs: el(), hardwareConcurrency: navigator.hardwareConcurrency };
  const result = { env, runs: out, baselines: bl, skippedFrames: skipped, coreErrors: gfx.errors.map((e) => `${e.code} ${e.message}`) };
  let html = `<h1>DONE</h1><table><tr><th>surface</th><th>variant</th><th>K</th><th>ms/copy (min-max)</th><th>vs Classic</th><th>state (baseline before/after)</th><th>picture vs Classic: MAD, &gt;8/255</th><th>vs the game's output: MAD, max, pixels differing</th><th>coverage</th><th>frag instr / tex reads</th><th>B/vertex</th></tr>`;
  for (const x of out) html += `<tr><td>${x.surface}</td><td>${x.variant}${x.candidate ? ' (candidate)' : ''}</td><td>${x.K}</td><td>${x.msPerCopy} (${x.min}-${x.max})</td><td>${x.vsClassic}</td><td>${x.state} (${x.baselineBefore}/${x.baselineAfter})</td><td>${x.pictureMad}, ${r2(100 * x.pictureOver8)}%</td><td>${x.vsRef ? `${x.vsRef.mad}, ${x.vsRef.max}, ${x.vsRef.pixelsDiffer}` : ''}</td><td>${x.coverage}</td><td>${x.static ? x.static.spirvInstr + ' / ' + x.static.texOps : ''}</td><td>${x.bytesPerVertex}</td></tr>`;
  html += `</table><p class="note">${W}x${H}, ${renderer}, refresh ${r2(refresh)} ms, ${ROUNDS} rounds, ${SECS} s a measurement; baseline K ${KB}: first ${firstB} ms, after warming ${warmMs} ms; ${el()} s in all. ms per copy: one more full-screen copy of the surface, unpaced, slope between K and 2K. Skipped frames ${skipped}. Core errors ${result.coreErrors.length}.</p><p id="saved">saving…</p>`;
  await done(result, html);
}
