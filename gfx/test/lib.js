/* Shared helpers for the C2 feature pages (instancing.html, state.html, order.html, prims.html, dynamic.html):
   maths, a cube, material loading, pixel probes, pass/fail checks, a timed frame loop and the result protocol
   run.py reads (document.title DONE / FAILED, #out text, window.__result, window.__teardown). */
import { createGfx } from '../../src/gfx/gfx.js';

export const Q = new URLSearchParams(location.search);
export const canvas = document.getElementById('view');
const out = document.getElementById('out');

/* ---------------- maths (column-major) ---------------- */
export function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
}
export function ortho(l, r, b, t, n, f) {
  return [2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0, -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1];
}
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
export function lookAtModel(eye, target, up = [0, 1, 0]) { /* camera-to-world */
  const z = norm(sub(eye, target)), x = norm(cross(up, z)), y = cross(z, x);
  return [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, eye[0], eye[1], eye[2], 1];
}
export const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export const translate = (x, y, z, s = 1) => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, x, y, z, 1];
export const rotY = (a, x = 0, y = 0, z = 0, s = 1) => { const c = Math.cos(a) * s, si = Math.sin(a) * s; return [c, 0, -si, 0, 0, s, 0, 0, si, 0, c, 0, x, y, z, 1]; };
/* rotation about a unit axis by angle, uniform scale s, translation t, into out[o..o+15] */
export function compose(out, o, axis, ang, s, tx, ty, tz) {
  const [x, y, z] = axis, c = Math.cos(ang), si = Math.sin(ang), k = 1 - c;
  out[o] = (c + x * x * k) * s; out[o + 1] = (y * x * k + z * si) * s; out[o + 2] = (z * x * k - y * si) * s; out[o + 3] = 0;
  out[o + 4] = (x * y * k - z * si) * s; out[o + 5] = (c + y * y * k) * s; out[o + 6] = (z * y * k + x * si) * s; out[o + 7] = 0;
  out[o + 8] = (x * z * k + y * si) * s; out[o + 9] = (y * z * k - x * si) * s; out[o + 10] = (c + z * z * k) * s; out[o + 11] = 0;
  out[o + 12] = tx; out[o + 13] = ty; out[o + 14] = tz; out[o + 15] = 1;
}

/* ---------------- geometry ---------------- */
/* cube of side 1, ONE interleaved buffer: position f32x3 | normal i8x4 normalized (custom0) | uv f16x2 = 20 bytes */
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
export function half(v) {
  f32[0] = v; const x = u32[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 127 + 15, m = x & 0x7fffff;
  if (e <= 0) return s; if (e >= 31) return s | 0x7c00; return s | (e << 10) | ((m + 0x1000) >>> 13);
}
export function cubeMesh(gfx) {
  const faces = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
                 [[0, -1, 0], [0, 0, -1], [1, 0, 0]], [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]];
  const vb = new ArrayBuffer(24 * 20), dv = new DataView(vb), idx = new Uint16Array(36);
  let v = 0, i = 0;
  for (const [n, u, w] of faces) {
    const base = v;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = [n[0] + a * w[0] + b * u[0], n[1] + a * w[1] + b * u[1], n[2] + a * w[2] + b * u[2]], o = v * 20;
      dv.setFloat32(o, p[0] * 0.5, true); dv.setFloat32(o + 4, p[1] * 0.5, true); dv.setFloat32(o + 8, p[2] * 0.5, true);
      dv.setInt8(o + 12, n[0] * 127); dv.setInt8(o + 13, n[1] * 127); dv.setInt8(o + 14, n[2] * 127); dv.setInt8(o + 15, 0);
      dv.setUint16(o + 16, half((a + 1) / 2), true); dv.setUint16(o + 18, half((b + 1) / 2), true);
      v++;
    }
    idx.set([base, base + 2, base + 1, base, base + 3, base + 2], i); i += 6;
  }
  return gfx.createMesh({ vertexCount: 24, indexCount: 36, attributes: [
      { slot: 'position', buffer: 0, type: 'f32x3', offset: 0, stride: 20 },
      { slot: 'custom0', buffer: 0, type: 'i8x4', normalized: true, offset: 12, stride: 20 },
      { slot: 'uv0', buffer: 0, type: 'f16x2', offset: 16, stride: 20 }],
    buffers: [new Uint8Array(vb)], indices: idx, aabb: { center: [0, 0, 0], half: [0.5, 0.5, 0.5] } });
}
/* an axis-aligned quad in the XY plane, facing +Z (counter-clockwise seen from +Z), size w x h, at z, position only */
export function quadMesh(gfx, w = 1, h = 1, z = 0) {
  const pos = new Float32Array([-w / 2, -h / 2, z, w / 2, -h / 2, z, w / 2, h / 2, z, -w / 2, h / 2, z]);
  return gfx.createMesh({ vertexCount: 4, indexCount: 6, attributes: [{ slot: 'position', buffer: 0, type: 'f32x3' }],
    buffers: [pos], indices: new Uint16Array([0, 1, 2, 0, 2, 3]), aabb: { center: [0, 0, z], half: [w / 2, h / 2, 0.01] } });
}

/* ---------------- loading ---------------- */
export const fetchBytes = async (u) => new Uint8Array(await (await fetch(u)).arrayBuffer());
export async function start({ antialias = false } = {}) {
  const t0 = performance.now();
  const gfx = await createGfx(canvas, { antialias, preserveDrawingBuffer: true,
    ...(Q.get('core') ? { moduleUrl: new URL(Q.get('core'), location.href).href } : {}) });
  return { gfx, initMs: performance.now() - t0 };
}
export async function materials(gfx, names) {
  const bytes = await Promise.all(names.map((n) => fetchBytes(`materials/${n}.filamat`)));
  return Object.fromEntries(names.map((n, i) => [n, gfx.createMaterial(bytes[i])]));
}

/* ---------------- pixels ----------------
   Reads the default framebuffer (the page creates the context with preserveDrawingBuffer). Filament caches its GL
   bindings, so every binding touched here is restored. x, y are CSS-pixel coordinates from the top-left. */
let gl = null;
export function pixel(x, y) {
  gl = gl || canvas.getContext('webgl2');
  const fb = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), pb = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  const px = new Uint8Array(4);
  gl.readPixels(x, canvas.height - 1 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pb);
  return [px[0], px[1], px[2], px[3]];
}
export const near = (a, b, tol = 3) => a.length >= 3 && [0, 1, 2].every((i) => Math.abs(a[i] - b[i]) <= tol);
export const rgb8 = (c) => c.slice(0, 3).map((v) => Math.round(v * 255));

/* ---------------- checks and results ---------------- */
export const checks = [];
export function check(name, ok, detail = '') { checks.push({ name, ok: !!ok, detail: typeof detail === 'string' ? detail : JSON.stringify(detail) }); return !!ok; }
export const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(3); };

/* one frame that Filament actually rendered: on the next animation frame, retried while Filament skips frames
   (Renderer::beginFrame returns false while the GPU is behind; the packet's state is applied either way).
   before() runs before each attempt (reset counters there). Returns the attempts it took. */
export const raf = () => new Promise((r) => requestAnimationFrame(r));
export async function draw(gfx, before) {
  for (let i = 1; i <= 20; i++) { await raf(); if (before) before(); gfx.frame(); if (gfx.stats().rendered) return i; }
  throw new Error('no frame rendered in 20 attempts');
}

/* run `frames` frames after `warm` warm-up; build(f, t) appends the frame's records and returns nothing.
   Returns CPU ms of gfx.frame() (p50 / p90 / max), JS packet build time and the packet bytes of the last frame. */
export function loop(gfx, { frames = 120, warm = 20, build }) {
  const cpu = [], js = [], bytes = [], interval = [];
  let rendered = 0, last = 0;
  return new Promise((done) => {
    let f = 0; const t0 = performance.now();
    const tick = (now) => {
      const a = performance.now();
      build(f, (a - t0) / 1000);
      const n = gfx.packet.at;
      const b = performance.now();
      gfx.frame();
      const e = performance.now();
      if (f >= warm) { cpu.push(e - b); js.push(b - a); bytes.push(n); rendered += gfx.stats().rendered; if (last) interval.push(now - last); }
      last = now;
      if (++f >= warm + frames) {
        done({ frameCpuMs: { p50: pct(cpu, 0.5), p90: pct(cpu, 0.9), max: +Math.max(...cpu).toFixed(3) },
               packetJsMs: { p50: pct(js, 0.5), p90: pct(js, 0.9) }, packetBytes: { p50: pct(bytes, 0.5), max: Math.max(...bytes) },
               rafIntervalMs: { p50: pct(interval, 0.5), p90: pct(interval, 0.9) }, frames, rendered });
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

export function finish(gfx, title, result) {
  const failed = checks.filter((c) => !c.ok);
  const g = canvas.getContext('webgl2'), dbg = g.getExtension('WEBGL_debug_renderer_info');
  const r = { page: title, pass: failed.length === 0, checks, renderer: dbg ? g.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER),
    events: gfx.errors.slice(0, 8), ...result };
  window.__result = r;
  window.__teardown = () => {
    try { const rc = gfx.destroy(); return { rc, threw: false }; } catch (err) { return { threw: true, error: String(err && err.stack || err) }; }
  };
  out.textContent = `${r.pass ? 'PASS' : 'FAIL'} ${title} on ${r.renderer}\n` +
    checks.map((c) => `${c.ok ? 'ok  ' : 'FAIL'} ${c.name}${c.detail ? '  ' + c.detail : ''}`).join('\n') +
    (result.timing ? `\ntiming ${JSON.stringify(result.timing)}` : '');
  document.title = 'DONE';
}
export function failed(e) { out.textContent = 'FAILED ' + (e.stack || e); document.title = 'FAILED'; console.error(e); }
