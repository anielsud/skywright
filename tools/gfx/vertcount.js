/* Vertex-work counter (#642 vertex cost: what New's frame does per vertex and per triangle): injected before the page
   loads (tools/gfx/vertcount.py, Page.addScriptToEvaluateOnNewDocument), never part of the game. Wraps
   WebGL2RenderingContext.prototype, so the render core's context (and three's) is seen.
   Kept for every context, always: each program's vertex and fragment source; the element buffer each vertex array
   holds; a copy of every index buffer's bytes (bufferData / bufferSubData on ELEMENT_ARRAY_BUFFER) with a version.
   While V.on: every draw call recorded (program, framebuffer, vertex array, range, instances, cull state) with
   its triangles, its indices and its UNIQUE vertices (the vertex-shader invocations a GPU with a post-transform cache
   makes at least: index reuse counted once, per instance), cached per (buffer, version, offset, count).
   While V.tf too: each triangle draw is replayed once through a copy of its program with the vertex shader's
   gl_Position captured (transform feedback over its index range, rasterizer discard: nothing drawn), and every
   triangle classified in clip space: outside the frustum (all three corners past one plane, or behind the eye),
   degenerate (no area on screen), back-facing and culled (the draw's cull state), on screen; on-screen ones under a
   pixel's area counted too, and the unique vertices of the on-screen triangles (what a tiler's render pass shades at
   least once, before a triangle's repeats in several bins). The copy has the original's uniform blocks' bindings and
   sampler units (mirrored as the page sets them). */
(() => {
  if (window.__vc) return;
  const proto = window.WebGL2RenderingContext && WebGL2RenderingContext.prototype; if (!proto) return;
  const V = (window.__vc = { on: false, tf: false, draws: null, progN: 0, vs: new Map(), fs: new Map(), err: [], tfMs: 0 });
  const O = {}; for (const n of Object.getOwnPropertyNames(proto)) { try { if (typeof proto[n] === 'function') O[n] = proto[n]; } catch { /* getters */ } }
  const ids = new WeakMap(); let nid = 1;
  const oid = (o) => { if (!o) return 0; let i = ids.get(o); if (!i) { i = nid++; ids.set(o, i); } return i; };
  const st = new WeakMap();
  const S = (gl) => { let s = st.get(gl); if (!s) { s = { id: ++V.ctxN || (V.ctxN = 1), fb: 0, prog: null, vao: 0, vaoEl: new Map(), arr: 0, vp: [0, 0, 0, 0] }; st.set(gl, s); } return s; };
  V.ctxOf = (gl) => S(gl).id;
  const types = new WeakMap(), srcs = new WeakMap(), progSh = new WeakMap();
  V.pid = (p) => { if (!p) return 0; if (!p.__vcId) p.__vcId = ++V.progN; return p.__vcId; };
  proto.createShader = function (t) { const s = O.createShader.call(this, t); if (s) types.set(s, t); return s; };
  proto.shaderSource = function (s, src) { srcs.set(s, src); return O.shaderSource.call(this, s, src); };
  proto.attachShader = function (p, s) { const e = progSh.get(p) || {}; if (types.get(s) === 0x8B31) e.vs = srcs.get(s); else e.fs = srcs.get(s); progSh.set(p, e); return O.attachShader.call(this, p, s); };
  proto.linkProgram = function (p) { const r = O.linkProgram.call(this, p); const e = progSh.get(p) || {}, id = V.pid(p); V.vs.set(id, e.vs || ''); V.fs.set(id, e.fs || ''); return r; };
  proto.useProgram = function (p) { S(this).prog = p; return O.useProgram.call(this, p); };
  proto.bindFramebuffer = function (t, f) { if (t === 0x8D40 || t === 0x8CA9) S(this).fb = oid(f); return O.bindFramebuffer.call(this, t, f); };
  proto.viewport = function (x, y, w, h) { S(this).vp = [x, y, w, h]; return O.viewport.call(this, x, y, w, h); };
  proto.bindVertexArray = function (v) { S(this).vao = oid(v); return O.bindVertexArray.call(this, v); };
  /* mirrored program state for the replay copies: uniform block bindings and integer uniforms (sampler units) */
  const pstate = new WeakMap(), locName = new WeakMap();
  const PS = (p) => { let e = pstate.get(p); if (!e) { e = { blocks: new Map(), ints: new Map(), ver: 0 }; pstate.set(p, e); } return e; };
  proto.uniformBlockBinding = function (p, i, b) { try { const n = O.getActiveUniformBlockName.call(this, p, i); const e = PS(p); e.blocks.set(n, b); e.ver++; } catch { /* (counting never breaks a call) */ } return O.uniformBlockBinding.call(this, p, i, b); };
  proto.getUniformLocation = function (p, n) { const l = O.getUniformLocation.call(this, p, n); if (l) locName.set(l, [p, n]); return l; };
  proto.uniform1i = function (l, v) { const k = l && locName.get(l); if (k) { const e = PS(k[0]); e.ints.set(k[1], v); e.ver++; } return O.uniform1i.call(this, l, v); };
  /* index buffers: the element buffer per vertex array, and a copy of each one's bytes */
  const ibuf = new Map(); /* (buffer id -> { u8, ver }) */
  proto.bindBuffer = function (t, b) { const s = S(this); if (t === 0x8893) s.vaoEl.set(s.vao, oid(b)); else if (t === 0x8892) s.arr = oid(b); return O.bindBuffer.call(this, t, b); };
  proto.bufferData = function (t, a, u, so, len) {
    if (t === 0x8893) { try { const s = S(this), id = s.vaoEl.get(s.vao) || 0; if (id) { let u8;
      if (typeof a === 'number') u8 = new Uint8Array(a); else if (a && a.buffer) { const e = a.BYTES_PER_ELEMENT || 1, o = (so || 0) * e, n = len ? len * e : a.byteLength - o; u8 = new Uint8Array(a.buffer, a.byteOffset + o, n).slice(); } else if (a && a.byteLength != null) u8 = new Uint8Array(a).slice();
      const was = ibuf.get(id); ibuf.set(id, { u8, ver: (was?.ver || 0) + 1 }); } } catch (e) { V.err.push('bufferData ' + e); } }
    return arguments.length > 3 ? O.bufferData.call(this, t, a, u, so, len) : O.bufferData.call(this, t, a, u);
  };
  proto.bufferSubData = function (t, off, a, so, len) {
    if (t === 0x8893) { try { const s = S(this), id = s.vaoEl.get(s.vao) || 0, B = ibuf.get(id); if (B && a) { const e = a.BYTES_PER_ELEMENT || 1, o = (so || 0) * e, n = len ? len * e : (a.byteLength - o);
      const src = a.buffer ? new Uint8Array(a.buffer, a.byteOffset + o, n) : new Uint8Array(a, o, n);
      if (off + n > B.u8.length) { const g = new Uint8Array(off + n); g.set(B.u8); B.u8 = g; } B.u8.set(src, off); B.ver++; } } catch (e) { V.err.push('bufferSubData ' + e); } }
    return arguments.length > 3 ? O.bufferSubData.call(this, t, off, a, so, len) : O.bufferSubData.call(this, t, off, a);
  };
  /* unique vertices of an index range (cached) */
  let mark = new Int32Array(1 << 16), gen = 0; const ucache = new Map();
  const uniq = (id, type, off, count) => {
    const B = ibuf.get(id); if (!B) return null;
    const k = id + ':' + B.ver + ':' + type + ':' + off + ':' + count; let r = ucache.get(k); if (r) return r;
    const sz = type === 0x1405 ? 4 : type === 0x1403 ? 2 : 1, n = Math.min(count, ((B.u8.byteLength - off) / sz) | 0);
    const at = B.u8.byteOffset + off, T = sz === 4 ? Uint32Array : sz === 2 ? Uint16Array : Uint8Array;
    const a = at % sz === 0 ? new T(B.u8.buffer, at, n) : new T(B.u8.buffer.slice(at, at + n * sz));
    let mn = Infinity, mx = -1; for (let i = 0; i < n; i++) { const v = a[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
    if (mx - mn + 1 > mark.length) mark = new Int32Array(Math.max(mx - mn + 1, mark.length * 2));
    gen++; if (gen > 2e9) { mark.fill(0); gen = 1; } let u = 0;
    for (let i = 0; i < n; i++) { const j = a[i] - mn; if (mark[j] !== gen) { mark[j] = gen; u++; } }
    r = { u, mn: n ? mn : 0, mx: n ? mx : -1, n, idx: a }; ucache.set(k, r); return r;
  };
  /* the replay copy of a program: the same vertex shader, gl_Position captured */
  const copies = new WeakMap(); let tfo = null, tfb = null, tfCap = 0;
  const FS = '#version 300 es\nprecision mediump float;\nout vec4 vc_o;\nvoid main() { vc_o = vec4(0.0); }\n';
  const copyOf = (gl, p) => {
    let c = copies.get(p); const e = PS(p);
    if (c === null) return null;
    if (!c) {
      const sh = progSh.get(p); if (!sh || !sh.vs) { copies.set(p, null); return null; }
      const vs = O.createShader.call(gl, 0x8B31), fs = O.createShader.call(gl, 0x8B30);
      O.shaderSource.call(gl, vs, sh.vs); O.compileShader.call(gl, vs); O.shaderSource.call(gl, fs, FS); O.compileShader.call(gl, fs);
      const q = O.createProgram.call(gl); O.attachShader.call(gl, q, vs); O.attachShader.call(gl, q, fs);
      O.transformFeedbackVaryings.call(gl, q, ['gl_Position'], 0x8C8C); O.linkProgram.call(gl, q);
      if (!O.getProgramParameter.call(gl, q, 0x8B82)) { V.err.push('copy link p' + V.pid(p) + ': ' + String(O.getProgramInfoLog.call(gl, q)).slice(0, 200)); copies.set(p, null); return null; }
      c = { q, ver: -1 }; copies.set(p, c);
    }
    if (c.ver !== e.ver) {
      const cur = O.getParameter.call(gl, 0x8B8D); O.useProgram.call(gl, c.q);
      for (const [n, b] of e.blocks) { const i = O.getUniformBlockIndex.call(gl, c.q, n); if (i !== 0xFFFFFFFF) O.uniformBlockBinding.call(gl, c.q, i, b); }
      for (const [n, v] of e.ints) { const l = O.getUniformLocation.call(gl, c.q, n); if (l) O.uniform1i.call(gl, l, v); }
      O.useProgram.call(gl, cur); c.ver = e.ver;
    }
    return c.q;
  };
  /* clip positions of vertices [first, first + n) x inst through p's copy */
  const capture = (gl, p, first, n, inst) => {
    const q = copyOf(gl, p); if (!q) return null;
    const bytes = n * inst * 16; if (bytes > 256 * 1048576) { V.err.push('capture too big ' + bytes); return null; }
    if (!tfo) { tfo = O.createTransformFeedback.call(gl); tfb = O.createBuffer.call(gl); }
    const prevTf = O.getParameter.call(gl, 0x8E25), prevCopy = O.getParameter.call(gl, 0x8F36), prevTfBuf = O.getParameter.call(gl, 0x8C8F), rd = O.isEnabled.call(gl, 0x8C89);
    O.bindTransformFeedback.call(gl, 0x8E22, tfo);
    if (bytes > tfCap) { O.bindBuffer.call(gl, 0x8C8E, tfb); O.bufferData.call(gl, 0x8C8E, Math.max(bytes, 1 << 20), 0x88E9); tfCap = Math.max(bytes, 1 << 20); }
    O.bindBufferBase.call(gl, 0x8C8E, 0, tfb);
    O.useProgram.call(gl, q); O.enable.call(gl, 0x8C89);
    O.beginTransformFeedback.call(gl, 0); /* (POINTS) */
    if (inst > 1) O.drawArraysInstanced.call(gl, 0, first, n, inst); else O.drawArrays.call(gl, 0, first, n);
    O.endTransformFeedback.call(gl);
    if (!rd) O.disable.call(gl, 0x8C89);
    O.bindBufferBase.call(gl, 0x8C8E, 0, null);
    O.bindTransformFeedback.call(gl, 0x8E22, prevTf);
    O.bindBuffer.call(gl, 0x8C8E, prevTfBuf);
    const out = new Float32Array(n * inst * 4);
    O.bindBuffer.call(gl, 0x8F36, tfb); O.getBufferSubData.call(gl, 0x8F36, 0, out); O.bindBuffer.call(gl, 0x8F36, prevCopy);
    const s = S(gl); O.useProgram.call(gl, s.prog);
    const err = O.getError.call(gl); if (err) V.err.push('capture gl error ' + err + ' p' + V.pid(p));
    return out;
  };
  /* classify every triangle of a draw */
  let vmark = new Int32Array(1 << 16), vgen = 0;
  const classify = (gl, d, pos, tri, nTri, first, n, inst) => {
    const cull = O.isEnabled.call(gl, 0x0B44), cf = O.getParameter.call(gl, 0x0B45), ff = O.getParameter.call(gl, 0x0B46), vp = S(gl).vp;
    const hx = vp[2] / 2, hy = vp[3] / 2, ccw = ff === 0x0901;
    let out = 0, degen = 0, back = 0, on = 0, sub = 0, backKept = 0, onV = 0;
    const sz = [0, 0, 0, 0], band = [0, 0, 0, 0, 0], bandSub = [0, 0, 0, 0, 0]; /* (#642 lod-far: on-screen triangles by area < 1 / 1-4 / 4-16 / > 16 px^2, and by distance: the nearest corner's eye depth < 150 / 150-400 / 400-1000 / 1000-3000 / > 3000 m) */
    if (n * inst > vmark.length) vmark = new Int32Array(Math.max(n * inst, vmark.length * 2));
    vgen++;
    for (let k = 0; k < inst; k++) for (let t = 0; t < nTri; t++) {
      const i0 = (tri(3 * t) - first) + k * n, i1 = (tri(3 * t + 1) - first) + k * n, i2 = (tri(3 * t + 2) - first) + k * n;
      const a = 4 * i0, b = 4 * i1, c = 4 * i2;
      const xa = pos[a], ya = pos[a + 1], za = pos[a + 2], wa = pos[a + 3], xb = pos[b], yb = pos[b + 1], zb = pos[b + 2], wb = pos[b + 3], xc = pos[c], yc = pos[c + 1], zc = pos[c + 2], wc = pos[c + 3];
      if ((xa > wa && xb > wb && xc > wc) || (xa < -wa && xb < -wb && xc < -wc) || (ya > wa && yb > wb && yc > wc) || (ya < -wa && yb < -wb && yc < -wc) ||
        (za > wa && zb > wb && zc > wc) || (za < -wa && zb < -wb && zc < -wc) || (wa <= 0 && wb <= 0 && wc <= 0) || !(wa === wa && wb === wb && wc === wc)) { out++; continue; }
      if (wa > 0 && wb > 0 && wc > 0) {
        const ax = xa / wa * hx, ay = ya / wa * hy, bx = xb / wb * hx, by = yb / wb * hy, cx = xc / wc * hx, cy = yc / wc * hy;
        const area = ((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / 2; /* (positive: counter-clockwise on screen) */
        if (area === 0 || !Number.isFinite(area)) { degen++; continue; }
        const front = ccw ? area > 0 : area < 0;
        if (cull && ((cf === 0x0405 && !front) || (cf === 0x0404 && front) || cf === 0x0408)) { back++; continue; }
        if (!cull && !front) backKept++;
        const A = Math.abs(area); if (A < 1) sub++;
        sz[A < 1 ? 0 : A < 4 ? 1 : A < 16 ? 2 : 3]++;
        const w = Math.min(wa, wb, wc), bi = w < 150 ? 0 : w < 400 ? 1 : w < 1000 ? 2 : w < 3000 ? 3 : 4; band[bi]++; if (A < 1) bandSub[bi]++;
      } else { sz[3]++; band[0]++; }
      on++;
      for (const j of [i0, i1, i2]) if (vmark[j] !== vgen) { vmark[j] = vgen; onV++; }
    }
    d.out = out; d.degen = degen; d.back = back; d.on = on; d.sub = sub; d.backKept = backKept; d.onV = onV; d.sz = sz; d.band = band; d.bandSub = bandSub; d.cull = cull ? (cf === 0x0405 ? 'back' : cf === 0x0404 ? 'front' : 'both') : 'none';
  };
  const record = (gl, mode, first, count, type, off, inst, indexed) => {
    const s = S(gl), d = { ctx: s.id, p: V.pid(s.prog), fb: s.fb, vao: s.vao, mode, count, inst, off: indexed ? off : first, vp: s.vp[2] + 'x' + s.vp[3] };
    const tris = mode === 4 ? (count / 3) | 0 : mode === 5 || mode === 6 ? Math.max(0, count - 2) : 0; d.tris = tris * inst; d.idx = count * inst;
    let U = null;
    if (indexed) { const id = s.vaoEl.get(s.vao) || 0; d.el = id; U = uniq(id, type, off, count); if (U) { d.uniq = U.u * inst; d.range = (U.mx - U.mn + 1); } else d.uniq = null; }
    else { d.uniq = count * inst; d.range = count; }
    V.draws.push(d);
    if (V.tf && mode === 4 && tris) {
      const t0 = performance.now();
      try {
        const firstV = indexed ? (U ? U.mn : null) : first, n = indexed ? (U ? U.mx - U.mn + 1 : 0) : count;
        if (firstV != null && n > 0) { const pos = capture(gl, s.prog, firstV, n, inst);
          if (pos) { const tri = indexed ? (i) => U.idx[i] : (i) => first + i; classify(gl, d, pos, tri, tris, firstV, n, inst); } }
      } catch (e) { V.err.push('tf ' + String(e).slice(0, 160)); }
      V.tfMs += performance.now() - t0;
    }
  };
  const wrap = (n, f) => { const g = O[n]; if (!g) return; proto[n] = function (...a) { const r = g.apply(this, a); if (V.on) { try { f(this, a); } catch (e) { V.err.push(n + ' ' + String(e).slice(0, 120)); } } return r; }; };
  wrap('drawArrays', (gl, a) => record(gl, a[0], a[1], a[2], 0, 0, 1, false));
  wrap('drawArraysInstanced', (gl, a) => record(gl, a[0], a[1], a[2], 0, 0, a[3], false));
  wrap('drawElements', (gl, a) => record(gl, a[0], 0, a[1], a[2], a[3], 1, true));
  wrap('drawElementsInstanced', (gl, a) => record(gl, a[0], 0, a[1], a[2], a[3], a[4], true));
  wrap('drawRangeElements', (gl, a) => record(gl, a[0], 0, a[3], a[4], a[5], 1, true));
  V.begin = (tf) => { V.draws = []; V.tf = !!tf; V.tfMs = 0; V.on = true; };
  V.end = () => { V.on = false; V.tf = false; const d = V.draws; V.draws = null; return d; };
})();
