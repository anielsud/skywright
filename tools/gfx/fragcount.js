/* Shaded-fragment counter (#642 G1: why New's city costs more at street level): injected before the page loads
   (tools/gfx/fragcount.py, Page.addScriptToEvaluateOnNewDocument), never part of the game. Wraps
   WebGL2RenderingContext.prototype, so both three's context and the render core's are seen.
   Every fragment shader gets a gate: its main() renamed, a new main() that runs it (discards and depth writes as
   before) and then, when the uniform _fcOn is set, writes the uniform _fcK to its colour output instead. Off (the
   normal frame) the gate is 0 and the picture is the game's. In a counting frame, draws into the main scene target
   (the framebuffer with the most canvas-sized colour draws, found by a discovery frame) are drawn with their own depth
   state and order, but with additive blending and _fcK = (1 for every draw, 1 if the draw's key is k1, 1 if k2) / 32:
   the target then holds, per pixel, the fragments that passed the depth test (shaded on a GPU with early-z) in all,
   and of k1 and k2. A 'win' frame draws with blending off and _fcK = (1, key==k1, key==k2): the final owner of each
   pixel. Read back after the frame (readPixels on that target, its invalidates skipped while counting).
   Keys: Classic, the drawn object's top-level owner and material (set by onBeforeRender, fragcount.py wraps them);
   New, the GL program (its fragment source kept: the core's materials told apart by their parameter names). */
(() => {
  if (window.__fc) return;
  const proto = window.WebGL2RenderingContext && WebGL2RenderingContext.prototype; if (!proto) return;
  const P = (window.__fc = { mode: null, key: null, fresh: false, k1: null, k2: null, main: undefined, stats: null, err: null, fs: new Map(), progN: 0 });
  const O = {}; for (const n of Object.getOwnPropertyNames(proto)) { try { if (typeof proto[n] === 'function') O[n] = proto[n]; } catch { /* getters */ } }
  const ids = new WeakMap(), objs = new Map(); let nid = 1;
  const oid = (o) => { if (!o) return 0; let i = ids.get(o); if (!i) { i = nid++; ids.set(o, i); objs.set(i, o); } return i; };
  const st = new WeakMap();
  const S = (gl) => { let s = st.get(gl); if (!s) { s = { fb: 0, prog: null, vp: [0, 0, 0, 0], cm: [1, 1, 1, 1] }; st.set(gl, s); } return s; };
  const types = new WeakMap(), fsrc = new WeakMap(), progFs = new WeakMap(), locs = new WeakMap();
  P.pid = (p) => { if (!p) return 0; if (!p.__fcId) p.__fcId = ++P.progN; return p.__fcId; };
  proto.createShader = function (t) { const s = O.createShader.call(this, t); if (s) types.set(s, t); return s; };
  const inject = (src) => {
    const m = /layout\s*\(\s*location\s*=\s*0\s*\)\s*out\s+(?:(?:highp|mediump|lowp)\s+)?vec4\s+(\w+)\s*;/.exec(src) || /(?:^|\n)\s*out\s+(?:(?:highp|mediump|lowp)\s+)?vec4\s+(\w+)\s*;/.exec(src);
    const mm = /void\s+main\s*\(\s*(?:void)?\s*\)/;
    const out = m ? m[1] : !/#version\s+300/.test(src) && /gl_FragColor/.test(src) ? 'gl_FragColor' : null; /* (GLSL ES 1.0: gl_FragColor) */
    if (!out || !mm.test(src)) { P.unInjected = (P.unInjected || 0) + 1; return src; }
    return src.replace(mm, 'void _fc_main()') + `\nuniform highp vec4 _fcK;\nuniform highp float _fcOn;\nvoid main() { _fc_main(); if (_fcOn > 0.5) ${out} = _fcK; }\n`;
  };
  proto.shaderSource = function (s, src) { if (types.get(s) === 0x8B30) { fsrc.set(s, src); src = inject(src); } return O.shaderSource.call(this, s, src); };
  proto.attachShader = function (p, s) { if (types.get(s) === 0x8B30) progFs.set(p, fsrc.get(s)); return O.attachShader.call(this, p, s); };
  proto.useProgram = function (p) { S(this).prog = p; return O.useProgram.call(this, p); };
  proto.bindFramebuffer = function (t, f) { if (t === 0x8D40 || t === 0x8CA9) S(this).fb = oid(f); return O.bindFramebuffer.call(this, t, f); };
  proto.viewport = function (x, y, w, h) { S(this).vp = [x, y, w, h]; return O.viewport.call(this, x, y, w, h); };
  proto.colorMask = function (r, g, b, a) { S(this).cm = [r, g, b, a]; return O.colorMask.call(this, r, g, b, a); };
  const loc = (gl, p) => { let l = locs.get(p); if (!l) { l = { k: O.getUniformLocation.call(gl, p, '_fcK'), on: O.getUniformLocation.call(gl, p, '_fcOn') }; locs.set(p, l); } return l; };
  const keyOf = (s) => { let k = P.fresh && P.key != null ? P.key : P.keyFor ? P.keyFor(s.prog) : 'p' + P.pid(s.prog); P.fresh = false;
    if (P.split && P.split.test(k)) { const o = (P.stats.occ ||= {}); o[k] = (o[k] || 0) + 1; k += '#' + o[k]; } /* (split: each draw of such a key its own key, by its place in the frame) */
    return k; };
  /* one draw call on gl (call() makes it; prims: its primitives' count, vertices) */
  const doDraw = (gl, call, prims) => {
    if (!P.mode) { P.fresh = false; return call(); }
    const s = S(gl), key = keyOf(s), canvas = gl.canvas;
    if (s.prog && !P.fs.has(P.pid(s.prog))) P.fs.set(P.pid(s.prog), progFs.get(s.prog) || '');
    const T = P.stats;
    if (P.mode === 'discover') {
      const big = s.vp[2] === canvas.width && s.vp[3] === canvas.height && (s.cm[0] || s.cm[1] || s.cm[2]);
      const e = (T.fbs[s.fb] ||= { draws: 0, big: 0 }); e.draws++; if (big) e.big++;
      const k = (T.keys[key] ||= { draws: 0, prims: 0, progs: {}, first: T.n = (T.n || 0) + 1, blend: 0 }); if (O.isEnabled.call(gl, 0x0BE2)) k.blend++; if (s.fb === P.main || P.main === undefined) { k.draws++; k.prims += prims; k.progs[P.pid(s.prog)] = 1; }
      return call();
    }
    const L = s.prog ? loc(gl, s.prog) : null;
    if (s.fb !== P.main) { if (L && L.on) O.uniform1f.call(gl, L.on, 0); return call(); }
    if (!L || !L.on) { /* (no gate: its depth as drawn, its colour kept out of the counts) */
      T.ungated++; T.ungatedKeys[key] = (T.ungatedKeys[key] || 0) + 1; O.colorMask.call(gl, false, false, false, false);
      try { return call(); } finally { O.colorMask.call(gl, ...s.cm.map(Boolean)); } }
    if (!(s.cm[0] || s.cm[1] || s.cm[2])) { O.uniform1f.call(gl, L.on, 0); T.nocolor[key] = (T.nocolor[key] || 0) + 1; return call(); }
    T.draws++;
    const win = P.mode === 'win', u = win ? 1 : 1 / 32;
    O.uniform1f.call(gl, L.on, 1); O.uniform4f.call(gl, L.k, u, key === P.k1 ? u : 0, key === P.k2 ? u : 0, win ? 1 : 0);
    const bl = O.isEnabled.call(gl, 0x0BE2), bf = [0x80C9, 0x80C8, 0x80CB, 0x80CA].map((q) => O.getParameter.call(gl, q)), be = [0x8009, 0x883D].map((q) => O.getParameter.call(gl, q));
    if (win) O.disable.call(gl, 0x0BE2); else { O.enable.call(gl, 0x0BE2); O.blendFuncSeparate.call(gl, 1, 1, 1, 1); O.blendEquation.call(gl, 0x8006); }
    O.colorMask.call(gl, true, true, true, true);
    try { return call(); }
    finally {
      O.uniform1f.call(gl, L.on, 0);
      if (bl) O.enable.call(gl, 0x0BE2); else O.disable.call(gl, 0x0BE2);
      O.blendFuncSeparate.call(gl, bf[0], bf[1], bf[2], bf[3]); O.blendEquationSeparate.call(gl, be[0], be[1]);
      O.colorMask.call(gl, ...s.cm.map(Boolean));
    }
  };
  const draw = (n, cnt, inst) => { const g = O[n]; if (!g) return; proto[n] = function (...a) { return doDraw(this, () => g.apply(this, a), a[cnt] * (inst != null ? a[inst] : 1)); }; };
  draw('drawArrays', 2, null); draw('drawElements', 1, null); draw('drawArraysInstanced', 2, 3); draw('drawElementsInstanced', 1, 4); draw('drawRangeElements', 3, null);
  /* WEBGL_multi_draw (three's BatchedMesh): its calls are draws too */
  proto.getExtension = function (name) {
    const x = O.getExtension.call(this, name);
    if (x && /multi_draw/i.test(name) && !x.__fc) { x.__fc = true; const gl = this;
      for (const n of ['multiDrawArraysWEBGL', 'multiDrawElementsWEBGL', 'multiDrawArraysInstancedWEBGL', 'multiDrawElementsInstancedWEBGL', 'multiDrawArraysInstancedBaseInstanceWEBGL', 'multiDrawElementsInstancedBaseVertexBaseInstanceWEBGL']) { const g = x[n]; if (typeof g !== 'function' || !/^multiDraw/.test(n)) continue;
        x[n] = function (...a) { return doDraw(gl, () => g.apply(x, a), 0); }; } }
    return x;
  };
  /* counting frames: the main target cleared to 0, never invalidated */
  const counting = () => P.mode === 'add' || P.mode === 'win';
  proto.clear = function (m) {
    const s = S(this);
    if (counting() && s.fb === P.main && m & 0x4000) { const c = O.getParameter.call(this, 0x0C22); O.clearColor.call(this, 0, 0, 0, 0); try { return O.clear.call(this, m); } finally { O.clearColor.call(this, c[0], c[1], c[2], c[3]); } }
    return O.clear.call(this, m);
  };
  proto.clearBufferfv = function (b, i, v, off) { const s = S(this); if (counting() && s.fb === P.main && b === 0x1800) v = new Float32Array(4); return off != null ? O.clearBufferfv.call(this, b, i, v, off) : O.clearBufferfv.call(this, b, i, v); };
  proto.invalidateFramebuffer = function (...a) { if (counting()) return; return O.invalidateFramebuffer.apply(this, a); };
  proto.invalidateSubFramebuffer = function (...a) { if (counting()) return; return O.invalidateSubFramebuffer.apply(this, a); };
  /* the main target read back: per pixel, channel counts */
  P.read = (gl) => {
    const prev = O.getParameter.call(gl, 0x8CAA), obj = P.main ? objs.get(P.main) : null, w = gl.canvas.width, h = gl.canvas.height;
    O.bindFramebuffer.call(gl, 0x8CA8, obj);
    const info = { samples: O.getParameter.call(gl, 0x80A9) };
    let ct = 0x8C17; if (obj) { try { ct = O.getFramebufferAttachmentParameter.call(gl, 0x8CA8, 0x8CE0, 0x8211); } catch (e) { info.e = String(e); } }
    info.type = ct === 0x1406 ? 'float' : 'unorm';
    if (obj) { try { info.srgb = O.getFramebufferAttachmentParameter.call(gl, 0x8CA8, 0x8CE0, 0x8210) === 0x8C40; } catch { /* (no encoding) */ } }
    try { info.fmt = O.getParameter.call(gl, 0x8B9B).toString(16) + '/' + O.getParameter.call(gl, 0x8B9A).toString(16); } catch { /* (none) */ }
    const f = ct === 0x1406, px = f ? new Float32Array(w * h * 4) : new Uint8Array(w * h * 4);
    O.readPixels.call(gl, 0, 0, w, h, 0x1908, f ? 0x1406 : 0x1401, px);
    info.glErr = O.getError.call(gl);
    O.bindFramebuffer.call(gl, 0x8CA8, prev);
    return { px, f, info, w, h };
  };
  P.sum = (r, win) => {
    const { px, f } = r, n = px.length / 4, lin = (v) => { const c = v / 255; return 255 * (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)); };
    const dec = win ? (v) => (f ? (v > 0.5 ? 1 : 0) : v > 127 ? 1 : 0) : f ? (v) => Math.round(v * 32) : r.info.srgb ? (v) => Math.round(lin(v) / 7.97) : (v) => Math.round(v / 8);
    let a = 0, b = 0, c = 0; const hist = new Array(33).fill(0);
    for (let i = 0; i < n; i++) { const x = dec(px[4 * i]); a += x; b += dec(px[4 * i + 1]); c += dec(px[4 * i + 2]); if (!win) hist[Math.min(32, x)]++; }
    return { all: a, k1: b, k2: c, hist, px: n };
  };
  const raf = () => new Promise((res) => requestAnimationFrame(res));
  /* one frame in a mode; resolves after it was drawn (draws counted into the main target) */
  P.frame = async (gl, mode, k1, k2, tries = 6) => {
    for (let t = 0; t < tries; t++) {
      P.stats = { fbs: {}, keys: {}, draws: 0, ungated: 0, ungatedKeys: {}, nocolor: {} }; P.k1 = k1; P.k2 = k2; P.mode = mode;
      await raf(); P.mode = null;
      if (mode === 'discover') return P.stats;
      if (P.stats.draws > 0) { const r = P.read(gl), s = P.sum(r, mode === 'win'); s.info = r.info; s.draws = P.stats.draws; s.ungated = P.stats.ungated; s.ungatedKeys = P.stats.ungatedKeys; s.nocolor = P.stats.nocolor; return s; }
    }
    return null;
  };
  /* every program's gate off (the uniforms keep their values: a counting frame cut short) */
  P.off = (gl) => { const cur = O.getParameter.call(gl, 0x8B8D); for (const [p, l] of [...(P._progs || [])]) { try { O.useProgram.call(gl, p); if (l.on) O.uniform1f.call(gl, l.on, 0); } catch { /* deleted */ } } O.useProgram.call(gl, cur); };
})();
