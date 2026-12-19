/* Shared helpers for the C2 test pages (skin.html, prewarm.html, frame.html, lifecycle.html): maths, a WebGL call
   counter, pixel reads that do not touch the core's GL state, and the PASS/FAIL report the runner prints.
   (index.html predates this file and keeps its own copies.) */

/* ---------------- maths (column-major) ---------------- */
export function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
export function lookAtModel(eye, target, up = [0, 1, 0]) { /* camera-to-world */
  const z = norm(sub(eye, target)), x = norm(cross(up, z)), y = cross(z, x);
  return [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, eye[0], eye[1], eye[2], 1];
}
export const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function mul(a, b) { /* a * b, column-major */
  const r = new Array(16);
  for (let c = 0; c < 4; c++) for (let rr = 0; rr < 4; rr++) {
    let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + rr] * b[c * 4 + k]; r[c * 4 + rr] = s;
  }
  return r;
}
export const translate = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
export const rotZ = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
export const rotY = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; };
export const rotX = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; };
export const pct = (a, p) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
export const r3 = (v) => +(+v).toFixed(3);
export const fetchBytes = async (u) => new Uint8Array(await (await fetch(u)).arrayBuffer());
export const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

/* ---------------- WebGL call counter (wraps the prototype: sees the core's context too) ---------------- */
export const GLC = { n: {}, ms: {}, tris: 0, reset() { this.n = {}; this.ms = {}; this.tris = 0; } };
export function wrapGL(names = ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements',
  'linkProgram', 'compileShader', 'getProgramParameter', 'getShaderParameter', 'useProgram', 'bufferSubData', 'bufferData',
  'texSubImage2D', 'texImage2D', 'texStorage2D', 'fenceSync', 'clientWaitSync', 'getSyncParameter', 'deleteSync', 'bindBufferRange',
  'createBuffer', 'deleteBuffer', 'createTexture', 'deleteTexture', 'createProgram', 'deleteProgram', 'beginQuery', 'endQuery', 'getQueryParameter']) {
  const P = WebGL2RenderingContext.prototype;
  for (const k of names) {
    const f = P[k]; if (!f) continue;
    P[k] = function (...args) {
      const t = performance.now();
      try { return f.apply(this, args); } finally {
        GLC.n[k] = (GLC.n[k] || 0) + 1; GLC.ms[k] = (GLC.ms[k] || 0) + performance.now() - t;
        if (k.startsWith('draw') && args[0] === 4) {
          const count = k === 'drawRangeElements' ? args[3] : k.startsWith('drawArrays') ? args[2] : args[1];
          const inst = k === 'drawElementsInstanced' ? args[4] : k === 'drawArraysInstanced' ? args[3] : 1;
          GLC.tris += (count / 3) * inst;
        }
      }
    };
  }
}
export const draws = () => ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements'].reduce((s, k) => s + (GLC.n[k] || 0), 0);

/* ---------------- pixels: copy the WebGL canvas through a 2D canvas (same task as the frame, before it is
   presented), so the page never binds anything on the core's GL context ---------------- */
let pix2d = null;
export function grab(canvas) {
  if (!pix2d || pix2d.canvas.width !== canvas.width) pix2d = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d', { willReadFrequently: true });
  pix2d.clearRect(0, 0, canvas.width, canvas.height); pix2d.drawImage(canvas, 0, 0);
  return pix2d.getImageData(0, 0, canvas.width, canvas.height);
}
export const px = (img, x, y) => { const o = (y * img.width + x) * 4; return [img.data[o], img.data[o + 1], img.data[o + 2]]; };
/* mean absolute difference per channel (0..255) over the whole image, and the fraction of pixels differing by > t */
export function diff(a, b, t = 24) {
  let s = 0, n = 0; const d = a.data, e = b.data;
  for (let i = 0; i < d.length; i += 4) { const m = Math.abs(d[i] - e[i]) + Math.abs(d[i + 1] - e[i + 1]) + Math.abs(d[i + 2] - e[i + 2]); s += m; if (m > t) n++; }
  return { mean: s / (d.length / 4) / 3, frac: n / (d.length / 4) };
}
/* fraction of pixels not equal to the clear colour, inside x0..x1 */
export function coverage(img, x0, x1, bg, t = 20) {
  let n = 0, all = 0;
  for (let y = 0; y < img.height; y += 2) for (let x = x0; x < x1; x += 2) { const p = px(img, x, y); all++; if (Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]) > t) n++; }
  return n / all;
}

/* ---------------- report ---------------- */
export function report(title) {
  const out = document.getElementById('out'), checks = [], lines = [];
  const R = {
    checks, data: {},
    check(name, ok, detail = '') { checks.push({ name, ok: !!ok, detail }); lines.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); out.textContent = lines.join('\n'); return ok; },
    line(s) { lines.push(s); out.textContent = lines.join('\n'); },
    done() {
      const failed = checks.filter((c) => !c.ok).length;
      lines.unshift(`${title}: ${checks.length - failed}/${checks.length} checks passed`); out.textContent = lines.join('\n');
      window.__result = { title, pass: failed === 0, failed, checks, ...R.data };
      document.title = 'DONE';
    },
    fail(e) { out.textContent = lines.join('\n') + '\nFAILED ' + (e.stack || e); document.title = 'FAILED'; console.error(e); },
  };
  return R;
}
