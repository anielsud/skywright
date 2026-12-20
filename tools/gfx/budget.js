/* Triangle and upload counter (#642 G1: where New's extra triangles and uploads come from): injected before the page
   loads (tools/gfx/budget.py, Page.addScriptToEvaluateOnNewDocument), never part of the game. Wraps
   WebGL2RenderingContext.prototype, so three's context and the render core's are both seen; counts only while on.
   Draws: per context, per framebuffer and per key (Classic: the drawn object's top-level owner and material, set by
   budget.py's onBeforeRender wrappers in B.key; New: the GL program, its fragment source kept for its name), the draw
   calls and the triangles they submit (what the GPU's vertex stage is given: after every renderer's own culling).
   Uploads: per context, per call (bufferData, bufferSubData, texImage*, texSubImage*, compressed*), target and object,
   the calls and bytes as src/diag.js counts them, and how many re-sent the very bytes that object last got at that
   offset (an FNV hash of the data). */
(() => {
  if (window.__bg) return;
  const proto = window.WebGL2RenderingContext && WebGL2RenderingContext.prototype; if (!proto) return;
  const B = (window.__bg = { draws: false, ups: false, key: null, fresh: false, fs: new Map(), progN: 0, ctxN: 0, d: null, u: null });
  const O = {}; for (const n of Object.getOwnPropertyNames(proto)) { try { if (typeof proto[n] === 'function') O[n] = proto[n]; } catch { /* getters */ } }
  const ids = new WeakMap(); let nid = 1;
  const oid = (o) => { if (!o) return 0; let i = ids.get(o); if (!i) { i = nid++; ids.set(o, i); } return i; };
  const st = new WeakMap();
  const S = (gl) => { let s = st.get(gl); if (!s) { s = { id: ++B.ctxN, fb: 0, prog: null, buf: {}, unit: 0, tex: {}, last: new Map() }; st.set(gl, s); } return s; };
  B.ctxOf = (gl) => S(gl).id;
  const types = new WeakMap(), fsrc = new WeakMap(), progFs = new WeakMap();
  B.pid = (p) => { if (!p) return 0; if (!p.__bgId) p.__bgId = ++B.progN; return p.__bgId; };
  proto.createShader = function (t) { const s = O.createShader.call(this, t); if (s) types.set(s, t); return s; };
  proto.shaderSource = function (s, src) { if (types.get(s) === 0x8B30) fsrc.set(s, src); return O.shaderSource.call(this, s, src); };
  proto.attachShader = function (p, s) { if (types.get(s) === 0x8B30) progFs.set(p, fsrc.get(s)); return O.attachShader.call(this, p, s); };
  proto.useProgram = function (p) { S(this).prog = p; return O.useProgram.call(this, p); };
  proto.bindFramebuffer = function (t, f) { if (t === 0x8D40 || t === 0x8CA9) S(this).fb = oid(f); return O.bindFramebuffer.call(this, t, f); };
  proto.bindBuffer = function (t, b) { S(this).buf[t] = oid(b); return O.bindBuffer.call(this, t, b); };
  proto.bindBufferBase = function (t, i, b) { S(this).buf[t] = oid(b); return O.bindBufferBase.call(this, t, i, b); };
  proto.bindBufferRange = function (t, i, b, o, n) { S(this).buf[t] = oid(b); return O.bindBufferRange.call(this, t, i, b, o, n); };
  proto.activeTexture = function (u) { S(this).unit = u; return O.activeTexture.call(this, u); };
  proto.bindTexture = function (t, x) { const s = S(this); s.tex[s.unit + ':' + t] = oid(x); return O.bindTexture.call(this, t, x); };
  proto.bindVertexArray = function (v) { const s = S(this); s.vao = oid(v); return O.bindVertexArray.call(this, v); };
  /* (a draw: its triangles from its mode and count) */
  const tris = (mode, n) => (mode === 4 ? (n / 3) | 0 : mode === 5 || mode === 6 ? Math.max(0, n - 2) : 0);
  const keyOf = (s) => { const k = B.fresh && B.key != null ? B.key : 'p' + B.pid(s.prog); B.fresh = false; return k; };
  const doDraw = (gl, mode, n, inst) => {
    if (!B.draws) { B.fresh = false; return; }
    const s = S(gl), key = keyOf(s), t = tris(mode, n) * inst;
    if (s.prog && !B.fs.has(B.pid(s.prog))) B.fs.set(B.pid(s.prog), progFs.get(s.prog) || '');
    const c = (B.d[s.id] ||= {}), f = (c[s.fb] ||= { draws: 0, tris: 0, keys: {} }), k = (f.keys[key] ||= { draws: 0, tris: 0, progs: {} });
    f.draws++; f.tris += t; k.draws++; k.tris += t; k.progs[B.pid(s.prog)] = 1;
  };
  const wrapDraw = (n, a) => { const g = O[n]; if (!g) return; proto[n] = function (...x) { doDraw(this, x[0], x[a.n], a.i != null ? x[a.i] : 1); return g.apply(this, x); }; };
  /* WEBGL_multi_draw (three's BatchedMesh): each sub-draw's triangles (counts list from its offset, drawcount long;
     instanced: times its instance count) */
  proto.getExtension = function (name) {
    const x = O.getExtension.call(this, name);
    if (x && /multi_draw/i.test(name) && !x.__bg) { x.__bg = true; const gl = this;
      const M = { multiDrawArraysWEBGL: [3, 4, null, 5], multiDrawElementsWEBGL: [1, 2, null, 6], multiDrawArraysInstancedWEBGL: [3, 4, 5, 7], multiDrawElementsInstancedWEBGL: [1, 2, 6, 8] };
      for (const [n, [cl, co, il, dc]] of Object.entries(M)) { const g = x[n]; if (typeof g !== 'function') continue;
        x[n] = function (...a) { if (B.draws) { const C = a[cl], N = a[dc]; let t = 0; for (let i = 0; i < N; i++) t += tris(a[0], C[a[co] + i]) * (il != null ? a[il][a[il + 1] + i] : 1); doDraw(gl, 4, t * 3, 1); } else B.fresh = false; return g.apply(x, a); }; } }
    return x;
  };
  wrapDraw('drawArrays', { n: 2 }); wrapDraw('drawElements', { n: 1 }); wrapDraw('drawArraysInstanced', { n: 2, i: 3 }); wrapDraw('drawElementsInstanced', { n: 1, i: 4 }); wrapDraw('drawRangeElements', { n: 3 });
  /* uploads (src/diag.js wrapUploads' sizes) */
  const fnv = (d, off, len) => { /* (bytes off..off+len of a view: FNV-1a over 32-bit words, the tail bytes too) */
    if (!d || !d.buffer) return null; const b0 = d.byteOffset + off, n = Math.max(0, Math.min(len, d.byteLength - off)); let h = 0x811c9dc5 ^ n;
    const w = (b0 & 3) === 0 ? new Uint32Array(d.buffer, b0, n >> 2) : null, u8 = new Uint8Array(d.buffer, b0, n);
    if (w) for (let i = 0; i < w.length; i++) h = Math.imul(h ^ w[i], 16777619); else for (let i = 0; i < n; i++) h = Math.imul(h ^ u8[i], 16777619);
    for (let i = w ? w.length * 4 : n; i < n; i++) h = Math.imul(h ^ u8[i], 16777619);
    return h >>> 0; };
  const el = (d) => (d && d.BYTES_PER_ELEMENT) || 1;
  const view = (d, off, n) => { if (typeof d === 'number' || !d) return [null, 0, typeof d === 'number' ? d : 0]; const e = el(d), o = off * e, len = n ? n * e : d.byteLength - o; return [d, o, len]; };
  const up = (gl, fn, target, obj, slot, d, o, len) => {
    if (!B.ups) return; const s = S(gl), key = fn + ':' + target.toString(16) + ':' + obj;
    const c = (B.u[s.id] ||= {}), e = (c[key] ||= { n: 0, b: 0, same: 0, sameB: 0, sizes: {} });
    e.n++; e.b += len; const sz = len < 1024 ? '<1K' : len < 65536 ? '<64K' : len < 1048576 ? '<1M' : '>=1M'; e.sizes[sz] = (e.sizes[sz] || 0) + 1;
    const h = fnv(d, o, len); if (h == null) return; const lk = obj + '@' + slot + ':' + len, was = s.last.get(lk);
    if (was === h) { e.same++; e.sameB += len; } s.last.set(lk, h);
  };
  const bufObj = (gl, t) => S(gl).buf[t] || 0, texObj = (gl, t) => { const s = S(gl); return s.tex[s.unit + ':' + (t >= 0x8515 && t <= 0x851A ? 0x8513 : t)] || 0; };
  const W = (n, f) => { const g = O[n]; if (!g) return; proto[n] = function (...a) { try { f(this, a); } catch { /* counting never breaks a call */ } return g.apply(this, a); }; };
  W('bufferData', (gl, a) => { const [d, o, len] = view(a[1], a[3] || 0, a[4] || 0); up(gl, 'bufferData', a[0], bufObj(gl, a[0]), 0, d, o, len); });
  W('bufferSubData', (gl, a) => { const [d, o, len] = view(a[2], a[3] || 0, a[4] || 0); up(gl, 'bufferSubData', a[0], bufObj(gl, a[0]), a[1], d, o, len); });
  const px = (x) => (x ? (x.videoWidth || x.naturalWidth || x.displayWidth || x.width || 0) * (x.videoHeight || x.naturalHeight || x.displayHeight || x.height || 0) * 4 : 0);
  W('texImage2D', (gl, a) => { const big = a.length >= 9, d = big && a[8] && a[8].buffer ? a[8] : null; up(gl, 'texImage2D', a[0], texObj(gl, a[0]), a[1], d, 0, big ? a[3] * a[4] * 4 : px(a[5])); });
  W('texSubImage2D', (gl, a) => { const big = a.length >= 9, d = big && a[8] && a[8].buffer ? a[8] : null; up(gl, 'texSubImage2D', a[0], texObj(gl, a[0]), a[1] + ',' + a[2] + ',' + a[3], d, d ? (a[9] || 0) * el(d) : 0, big ? (d ? Math.min(d.byteLength, a[4] * a[5] * 4) : a[4] * a[5] * 4) : px(a[6])); });
  W('texImage3D', (gl, a) => { up(gl, 'texImage3D', a[0], texObj(gl, a[0]), a[1], null, 0, a[3] * a[4] * a[5] * 4); });
  W('texSubImage3D', (gl, a) => { const d = a[10] && a[10].buffer ? a[10] : null; up(gl, 'texSubImage3D', a[0], texObj(gl, a[0]), a[1] + ',' + a[2] + ',' + a[3] + ',' + a[4], d, 0, a[5] * a[6] * a[7] * 4); });
  W('compressedTexImage2D', (gl, a) => { const [d, o, len] = view(a[6]); up(gl, 'compressedTexImage2D', a[0], texObj(gl, a[0]), a[1], d, o, len); });
  W('compressedTexSubImage2D', (gl, a) => { const [d, o, len] = view(a[7]); up(gl, 'compressedTexSubImage2D', a[0], texObj(gl, a[0]), a[1] + ',' + a[2] + ',' + a[3], d, o, len); });
  B.reset = () => { B.d = {}; B.u = {}; };
  B.reset();
})();
