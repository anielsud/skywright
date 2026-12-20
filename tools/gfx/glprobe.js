/* GL command-stream probe (#642 G1, suspects b, c, e): injected before the page loads (tools/gfx/glprobe.py,
   Page.addScriptToEvaluateOnNewDocument), never part of the game. Wraps WebGL2RenderingContext.prototype so every
   context (three's and the render core's) is seen. Off until window.__glp.capture(n) records the next n whole frames
   (from just after one game frame to just after the n-th next: rAF callbacks run in the order they were asked for,
   and the game asks for its next frame inside its own, before this probe's).
   Per call recorded: framebuffer binds, attachments, clears, blits, invalidates, read-backs, flush / finish, fences,
   viewports, colour / depth masks, depth test, blending, programs, every draw (count, instances, target, masks) and
   every upload (kind, bytes, target object, a hash of the bytes: unchanged re-sends are counted against the previous
   frame's upload to the same object and offset). */
(() => {
  if (window.__glp) return;
  const P = (window.__glp = { on: false, frame: 0, ctxs: [], rec: [], uniforms: 0, last: new Map() });
  const proto = window.WebGL2RenderingContext && WebGL2RenderingContext.prototype; if (!proto) return;
  const ids = new WeakMap(); let nid = 1;
  const oid = (o) => { if (!o) return 0; let i = ids.get(o); if (!i) { i = nid++; ids.set(o, i); } return i; };
  const st = new WeakMap();
  const S = (gl) => { let s = st.get(gl); if (!s) { s = { ctx: P.ctxs.push(gl) - 1, fb: 0, rfb: 0, cm: 'rgba', dm: true, dt: false, bl: false, prog: 0, buf: {}, unit: 0, tex: {} }; st.set(gl, s); } return s; };
  const CH = { 0x1908: 4, 0x1907: 3, 0x8227: 2, 0x1903: 1, 0x8D99: 4, 0x8228: 2, 0x8D94: 1, 0x1906: 1, 0x1909: 1, 0x190A: 2, 0x1902: 1, 0x84F9: 1 };
  const TY = { 0x1401: 1, 0x1400: 1, 0x1403: 2, 0x1402: 2, 0x1405: 4, 0x1404: 4, 0x1406: 4, 0x140B: 2, 0x8D61: 2, 0x8363: 2, 0x8033: 2, 0x8034: 2, 0x8368: 4, 0x84FA: 4, 0x8C3B: 4, 0x8C3E: 4, 0x8DAD: 8 };
  const texel = (f, t) => { const packed = { 0x8363: 1, 0x8033: 1, 0x8034: 1, 0x8368: 1, 0x84FA: 1, 0x8C3B: 1, 0x8C3E: 1, 0x8DAD: 1 }; return packed[t] ? TY[t] : (CH[f] || 4) * (TY[t] || 1); };
  const hash = (v, bytes) => { /* FNV-1a over 32-bit words (bytes rounded down to 4) */
    if (!v || !bytes) return 0; let u8; try { u8 = new Uint8Array(v.buffer, v.byteOffset, Math.min(bytes, v.byteLength)); } catch { return 0; }
    let h = 0x811c9dc5 | 0; const n4 = u8.byteOffset % 4 === 0 ? u8.length >> 2 : 0;
    if (n4) { const w = new Uint32Array(u8.buffer, u8.byteOffset, n4); for (let i = 0; i < n4; i++) h = Math.imul(h ^ w[i], 16777619); }
    for (let i = n4 << 2; i < u8.length; i++) h = Math.imul(h ^ u8[i], 16777619);
    return h >>> 0; };
  const view = (src, off, len, bpe) => { if (!src || typeof src === 'number' || !src.buffer) return null; const b = src.BYTES_PER_ELEMENT || 1; try { return new Uint8Array(src.buffer, src.byteOffset + (off || 0) * b, len != null ? len : src.byteLength - (off || 0) * b); } catch { return null; } };
  const rec = (gl, r) => { const s = S(gl); r.c = s.ctx; r.fr = P.frame; r.fb = s.fb; P.rec.push(r); return s; };
  const up = (gl, kind, obj, at, bytes, v, extra) => {
    const key = kind + ':' + obj + ':' + at, h = v ? hash(v, bytes) : 0, prev = P.last.get(key);
    P.last.set(key, { h, fr: P.frame });
    rec(gl, { f: 'up', kind, obj, at, bytes, h, same: !!(h && prev && prev.h === h && prev.fr === P.frame - 1), ...extra });
  };
  const wrap = (name, fn) => { const g = proto[name]; if (typeof g !== 'function') return; proto[name] = function (...a) { if (P.on) { try { fn.call(this, a); } catch (e) { P.err = String(e); } } return g.apply(this, a); }; };
  /* state, tracked always (the binds at capture start must be known) */
  const track = (name, fn) => { const g = proto[name]; if (typeof g !== 'function') return; proto[name] = function (...a) { try { fn(S(this), a); } catch { /* not counted */ } return g.apply(this, a); }; };
  track('bindFramebuffer', (s, a) => { if (a[0] === 0x8D40 || a[0] === 0x8CA9) s.fb = oid(a[1]); if (a[0] === 0x8D40 || a[0] === 0x8CA8) s.rfb = oid(a[1]); });
  track('colorMask', (s, a) => { s.cm = (a[0] ? 'r' : '') + (a[1] ? 'g' : '') + (a[2] ? 'b' : '') + (a[3] ? 'a' : ''); });
  track('depthMask', (s, a) => { s.dm = !!a[0]; });
  track('enable', (s, a) => { if (a[0] === 0x0B71) s.dt = true; if (a[0] === 0x0BE2) s.bl = true; });
  track('disable', (s, a) => { if (a[0] === 0x0B71) s.dt = false; if (a[0] === 0x0BE2) s.bl = false; });
  track('useProgram', (s, a) => { s.prog = oid(a[0]); });
  track('bindBuffer', (s, a) => { s.buf[a[0]] = oid(a[1]); });
  track('bindBufferBase', (s, a) => { s.buf[a[0]] = oid(a[2]); });
  track('bindBufferRange', (s, a) => { s.buf[a[0]] = oid(a[2]); });
  track('activeTexture', (s, a) => { s.unit = a[0] - 0x84C0; });
  track('bindTexture', (s, a) => { s.tex[s.unit + ':' + a[0]] = oid(a[1]); });
  for (const n of ['bindFramebuffer', 'bindVertexArray', 'bindTexture', 'useProgram', 'bindBuffer', 'bindBufferBase', 'bindBufferRange']) wrap(n, function () { P.counts[n] = (P.counts[n] || 0) + 1; });
  for (const n of Object.getOwnPropertyNames(proto)) if (/^uniform(Matrix)?[1-4]/.test(n)) wrap(n, function () { P.counts.uniform = (P.counts.uniform || 0) + 1; });
  wrap('bindFramebuffer', function (a) { rec(this, { f: 'bindFb', t: a[0], to: oid(a[1]) }); });
  wrap('framebufferTexture2D', function (a) { rec(this, { f: 'fbTex', att: a[1], tex: oid(a[3]), lvl: a[4] }); });
  wrap('framebufferTextureLayer', function (a) { rec(this, { f: 'fbTexLayer', att: a[1], tex: oid(a[2]), layer: a[4] }); });
  wrap('framebufferRenderbuffer', function (a) { rec(this, { f: 'fbRb', att: a[1], rb: oid(a[3]) }); });
  wrap('renderbufferStorage', function (a) { rec(this, { f: 'rbStorage', fmt: a[1], w: a[2], h: a[3] }); });
  wrap('renderbufferStorageMultisample', function (a) { rec(this, { f: 'rbStorageMS', samples: a[1], fmt: a[2], w: a[3], h: a[4] }); });
  wrap('clear', function (a) { const s = S(this); rec(this, { f: 'clear', mask: a[0], cm: s.cm, dm: s.dm }); });
  for (const n of ['clearBufferfv', 'clearBufferiv', 'clearBufferuiv', 'clearBufferfi']) wrap(n, function (a) { rec(this, { f: n, buf: a[0], i: a[1] }); });
  wrap('blitFramebuffer', function (a) { const s = S(this); rec(this, { f: 'blit', read: s.rfb, src: a.slice(0, 4), dst: a.slice(4, 8), mask: a[8], filter: a[9] }); });
  wrap('invalidateFramebuffer', function (a) { rec(this, { f: 'invalidate', t: a[0], atts: Array.from(a[1] || []) }); });
  wrap('invalidateSubFramebuffer', function (a) { rec(this, { f: 'invalidateSub', t: a[0], atts: Array.from(a[1] || []) }); });
  wrap('readPixels', function (a) { rec(this, { f: 'readPixels', w: a[2], h: a[3] }); });
  wrap('copyTexSubImage2D', function (a) { rec(this, { f: 'copyTex', w: a[6], h: a[7] }); });
  wrap('generateMipmap', function () { rec(this, { f: 'mipmap' }); });
  wrap('flush', function () { rec(this, { f: 'flush' }); });
  wrap('finish', function () { rec(this, { f: 'finish' }); });
  wrap('fenceSync', function () { rec(this, { f: 'fenceSync' }); });
  wrap('clientWaitSync', function (a) { rec(this, { f: 'clientWaitSync', flags: a[1], timeout: a[2] }); });
  wrap('getSyncParameter', function () { rec(this, { f: 'getSyncParameter' }); });
  wrap('deleteSync', function () { rec(this, { f: 'deleteSync' }); });
  wrap('viewport', function (a) { rec(this, { f: 'viewport', w: a[2], h: a[3] }); });
  wrap('drawBuffers', function (a) { rec(this, { f: 'drawBuffers', b: Array.from(a[0] || []) }); });
  wrap('beginQuery', function () { rec(this, { f: 'beginQuery' }); });
  const draw = (n, cnt, inst, mode) => wrap(n, function (a) { const s = S(this); rec(this, { f: 'draw', n: a[cnt], inst: inst != null ? a[inst] : 1, mode: a[mode], cm: s.cm, dm: s.dm, dt: s.dt, bl: s.bl, prog: s.prog }); });
  draw('drawArrays', 2, null, 0); draw('drawElements', 1, null, 0); draw('drawArraysInstanced', 2, 3, 0); draw('drawElementsInstanced', 1, 4, 0); draw('drawRangeElements', 3, null, 0);
  /* uploads */
  wrap('bufferData', function (a) { const s = S(this), v = typeof a[1] === 'number' ? null : view(a[1], a[3], a[4] != null ? a[4] * (a[1].BYTES_PER_ELEMENT || 1) : null); up(this, 'bufferData', s.buf[a[0]] || 0, 0, typeof a[1] === 'number' ? a[1] : v ? v.length : 0, v, { t: a[0] }); });
  wrap('bufferSubData', function (a) { const s = S(this), b = a[2] && a[2].BYTES_PER_ELEMENT || 1, v = view(a[2], a[3], a[4] ? a[4] * b : null); up(this, 'bufferSubData', s.buf[a[0]] || 0, a[1], v ? v.length : 0, v, { t: a[0] }); });
  const texUp = (n, wI, hI, dI, fI, tI, srcI, lvlI) => wrap(n, function (a) {
    const s = S(this), w = a[wI], h = a[hI], d = dI != null ? a[dI] : 1, src = a[srcI], bytes = w * h * d * texel(a[fI], a[tI]);
    const tgt = a[0] === 0x8513 || (a[0] >= 0x8515 && a[0] <= 0x851A) ? 0x8513 : a[0], obj = s.tex[s.unit + ':' + tgt] || 0;
    const v = src && src.buffer ? view(src, a[srcI + 1] || 0, bytes) : null;
    up(this, n, obj, n.includes('Sub') ? [a[2], a[3], dI != null && n.includes('Sub') ? a[4] : 0, a[lvlI]].join(',') : 'L' + a[lvlI], src && !src.buffer && typeof src !== 'number' ? 0 : bytes, v, { w, h, d, fmt: a[fI], type: a[tI], src: typeof src === 'number' ? 'pbo' : src && src.buffer ? 'array' : src ? 'image' : 'null' });
  });
  texUp('texImage2D', 3, 4, null, 6, 7, 8, 1); texUp('texSubImage2D', 4, 5, null, 6, 7, 8, 1);
  texUp('texImage3D', 3, 4, 5, 7, 8, 9, 1); texUp('texSubImage3D', 5, 6, 7, 8, 9, 10, 1);
  wrap('texStorage2D', function (a) { rec(this, { f: 'texStorage2D', lv: a[1], fmt: a[2], w: a[3], h: a[4] }); });
  /* capture n whole frames (see the top): resolves with the records */
  P.capture = (n = 1) => new Promise((res) => {
    let k = -1; P.rec = []; P.counts = {}; P.last = new Map();
    const f = () => { k++; if (k === 0) { P.frame = 0; P.on = true; } else P.frame = k; if (k < n) requestAnimationFrame(f); else { P.on = false; res({ rec: P.rec, counts: P.counts, err: P.err || null }); } };
    requestAnimationFrame(f);
  });
  /* fence visibility: a fence made after each of n game frames on gl; how many rAFs (and ms) until SYNC_STATUS reads
     signalled (WebGL updates sync status only between tasks) */
  P.fenceLag = (gl, n = 60) => new Promise((res) => {
    const live = [], out = []; let k = 0;
    const f = () => {
      const now = performance.now();
      for (let i = live.length - 1; i >= 0; i--) { const L = live[i]; L.r++; if (gl.getSyncParameter(L.s, gl.SYNC_STATUS) === gl.SIGNALED) { out.push({ rafs: L.r, ms: now - L.t }); gl.deleteSync(L.s); live.splice(i, 1); } }
      if (k < n) { const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); live.push({ s, r: 0, t: now }); k++; }
      if (live.length && (k < n || live.some((L) => L.r < 30))) requestAnimationFrame(f); else { for (const L of live) gl.deleteSync(L.s); res({ done: out, never: live.length }); }
    };
    requestAnimationFrame(f);
  });
})();
