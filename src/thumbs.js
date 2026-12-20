// Vehicle pictures for the Vehicles menu: a 3/4 front view of a design in a small photo studio (soft gradient
// backdrop, a key light with a contact shadow, room reflections), drawn offscreen with the game's renderer.
// - Stock vehicles: pre-rendered into assets/thumbs/ by tools/thumbs/build.py; assets/thumbs/index.json maps each
//   picture to the design it shows (designKey), so a stock vehicle that changed since is drawn live instead.
// - Saved vehicles: drawn when saved (or the first time the menu needs one) and kept in localStorage
//   ('skywright.thumbs', keyed by designKey, so changing a save gives it a new picture and the old one is pruned).
// Pictures are drawn one per frame from a queue; the studio (render targets, shadow map, environment) only exists
// while there is something to draw and is disposed as soon as the queue runs dry.
import * as THREE from 'three';
import { RoomEnvironment } from '../vendor/addons/RoomEnvironment.js';
import { OutputPass } from '../vendor/addons/postprocessing/OutputPass.js';
import { buildDesign, uprightStage, unpremultiply } from './hangar.js';

const STYLE = 4; // bump when the look of the pictures changes: every picture is redrawn (3: land vehicles, 4: nothing floating)
export const SAVED_SIZE = [320, 240], STOCK_SIZE = [400, 300];
const SS = 2; // drawn at twice the size and scaled down: smooth edges on thin wings and struts

// A short hash of everything that changes how a design looks (not its name or description).
export function designKey(d) {
  const s = STYLE + JSON.stringify([d.livery || null, !!d.vertical, d.parts]);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}
export const presetSlug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------- the studio ----------
const V = () => new THREE.Vector3();
class Studio {
  constructor(renderer) {
    this.r = renderer;
    const scene = this.scene = new THREE.Scene();
    // backdrop: a soft sky-to-floor gradient, the floor itself is invisible apart from the shadow on it (a seamless sweep)
    const c = document.createElement('canvas'); c.width = 2; c.height = 256;
    const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#6f9cc4'); gr.addColorStop(0.58, '#d9e3eb'); gr.addColorStop(1, '#bcc6ce');
    g.fillStyle = gr; g.fillRect(0, 0, 2, 256);
    this.bg = new THREE.CanvasTexture(c); this.bg.colorSpace = THREE.SRGBColorSpace; scene.background = this.bg;
    const pm = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment();
    this.env = pm.fromScene(room, 0.04); scene.environment = this.env.texture; scene.environmentIntensity = 0.75;
    pm.dispose(); room.dispose?.();
    scene.add(new THREE.HemisphereLight(0xdfeeff, 0x8a8478, 0.7));
    const key = this.key = new THREE.DirectionalLight(0xfff4e6, 2.4);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.radius = 3;
    scene.add(key, key.target);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: 0x1c2630, opacity: 0.32 }));
    this.ground.receiveShadow = true; scene.add(this.ground);
    this.cam = new THREE.PerspectiveCamera(28, 4 / 3, 0.1, 1000);
    this.out = new OutputPass(); // tone mapping + sRGB, as the screen gets them
    this.size = [0, 0];
  }
  targets(w, h) {
    if (this.size[0] === w && this.size[1] === h) return;
    this.hdr?.dispose(); this.ldr?.dispose();
    this.hdr = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    this.ldr = new THREE.WebGLRenderTarget(w, h);
    this.px = new Uint8Array(w * h * 4); this.size = [w, h];
  }
  // frame the box from a 3/4 front view (the nose points down -z), filling about 85% of the picture
  frame(root, box) {
    const cam = this.cam, c = box.getCenter(V()), dir = V().set(-0.8, 0.42, -0.95).normalize();
    // fit the real outline, not the box (whose corners stick out well past a plane seen at an angle): a few
    // thousand of the visible vertices
    const corners = [];
    root.traverseVisible((o) => {
      const pos = o.isMesh && o.geometry.attributes.position; if (!pos) return;
      const step = Math.max(1, Math.floor(pos.count / 400));
      for (let i = 0; i < pos.count; i += step) corners.push(V().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld));
    });
    if (!corners.length) for (let i = 0; i < 8; i++) corners.push(V().set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
    let dist = Math.max(1, box.getSize(V()).length() * 1.8);
    const right = V(), up = V(), p = V(), tanH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    for (let k = 0; k < 4; k++) {
      cam.position.copy(c).addScaledVector(dir, dist); cam.lookAt(c);
      cam.near = dist / 50; cam.far = dist * 4; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const q of corners) { p.copy(q).project(cam); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
      // re-centre on the projected box, then move in/out so it fills the frame
      right.setFromMatrixColumn(cam.matrixWorld, 0); up.setFromMatrixColumn(cam.matrixWorld, 1);
      c.addScaledVector(right, (x0 + x1) / 2 * dist * tanH * cam.aspect).addScaledVector(up, ((y0 + y1) / 2 + 0.04) * dist * tanH);
      dist *= Math.max((x1 - x0) / 2 / 0.86, (y1 - y0) / 2 / 0.8);
    }
    cam.position.copy(c).addScaledVector(dir, dist); cam.lookAt(c); cam.near = dist / 50; cam.far = dist * 4; cam.updateProjectionMatrix();
  }
  async draw(design, [w, h], quality) {
    const W = w * SS, H = h * SS, r = this.r, scene = this.scene;
    this.targets(W, H); this.cam.aspect = w / h;
    const root = new THREE.Group(); scene.add(root); let stand = null;
    try {
      buildDesign(design, root, { near: false });
      const up = uprightStage(design, root); // vertical launchers stand on a launch stand, as in the hangar
      if (up) { stand = up.stand; scene.add(stand); root.position.y = up.y; }
      root.updateMatrixWorld(true);
      let box = new THREE.Box3().setFromObject(root);
      if (box.isEmpty()) box = new THREE.Box3(V().set(-1, 0, -1), V().set(1, 1, 1));
      if (!up) { root.position.y = -box.min.y; root.updateMatrixWorld(true); box.translate(V().set(0, -box.min.y, 0)); }
      const rad = Math.max(1, box.getSize(V()).length() / 2), c = box.getCenter(V());
      this.ground.scale.setScalar(rad * 8); this.ground.position.set(c.x, 0, c.z);
      const key = this.key, sc = key.shadow.camera;
      key.target.position.copy(c); key.position.copy(c).add(V().set(-0.45, 1, -0.3).normalize().multiplyScalar(rad * 3));
      sc.left = sc.bottom = -rad * 1.3; sc.right = sc.top = rad * 1.3; sc.near = rad * 0.5; sc.far = rad * 6; sc.updateProjectionMatrix();
      this.frame(root, box);
      await r.compileAsync?.(scene, this.cam); // new shaders compile off the main thread where the browser can
      const prevRT = r.getRenderTarget(), prevAuto = r.shadowMap.autoUpdate, prevXr = r.xr.enabled;
      r.shadowMap.autoUpdate = true; r.xr.enabled = false; key.shadow.needsUpdate = true;
      try {
        r.setRenderTarget(this.hdr); r.render(scene, this.cam);
        this.out.render(r, this.ldr, this.hdr);
        r.readRenderTargetPixels(this.ldr, 0, 0, W, H, this.px);
      } finally { r.setRenderTarget(prevRT); r.shadowMap.autoUpdate = prevAuto; r.xr.enabled = prevXr; }
    } finally {
      scene.remove(root); root.traverse((o) => o.geometry?.dispose()); // materials are the shared part/livery ones
      if (stand) { scene.remove(stand); stand.traverse((o) => o.geometry?.dispose()); }
    }
    // GL rows run bottom-up: flip into a canvas, then scale down into the picture
    const big = document.createElement('canvas'); big.width = W; big.height = H;
    const img = new ImageData(W, H), row = W * 4;
    for (let y = 0; y < H; y++) img.data.set(this.px.subarray((H - 1 - y) * row, (H - y) * row), y * row);
    big.getContext('2d').putImageData(img, 0, 0);
    return encode(big, w, h, quality);
  }
  dispose() {
    this.hdr?.dispose(); this.ldr?.dispose(); this.out.dispose(); this.env.dispose(); this.bg.dispose();
    this.ground.geometry.dispose(); this.ground.material.dispose(); this.key.shadow.dispose?.(); this.key.dispose();
    this.px = null;
  }
}

// ---------- the studio in New mode (#642 H1): the render core draws the vehicle (layers/pictures.js), this page the rest ----------
// The same camera, framing and key light as Studio. The vehicle comes back from the core over a clear of nothing; the
// backdrop (the same gradient, tone mapped as Studio's OutputPass maps it) and the contact shadow (the vehicle's
// triangles projected along the key light onto the floor, blurred as the shadow map's PCF) are drawn here in 2D, under it.
const CORE_LOOK = { ambient: 0.35, shadow: 0.27, blur: 3 };
const ACES_IN = [0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777], ACES_OUT = [1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602];
const m3 = (m, v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
function toneMapped(hex, ex) { // (an sRGB colour as OutputPass shows it: decoded, ACES filmic, encoded)
  const c = new THREE.Color(hex), v = m3(ACES_IN, [c.r, c.g, c.b].map((x) => (x * ex) / 0.6)).map((x) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081));
  const o = new THREE.Color(...m3(ACES_OUT, v).map((x) => Math.min(1, Math.max(0, x)))); return '#' + o.getHexString(THREE.SRGBColorSpace);
}
class CoreStudio {
  constructor(core) { this.core = core; this.cam = new THREE.PerspectiveCamera(28, 4 / 3, 0.1, 1000); }
  frame(root, box) { return Studio.prototype.frame.call(this, root, box); }
  async draw(design, [w, h], quality) {
    const W = w * SS, H = h * SS, cam = this.cam, ex = this.core.renderer?.toneMappingExposure ?? 1;
    cam.aspect = w / h;
    const all = new THREE.Group(), root = new THREE.Group(); all.add(root); let px = null, shadow = null; const tm = (lastTiming = { t0: performance.now() });
    try {
      buildDesign(design, root, { near: false });
      const up = uprightStage(design, root);
      if (up) { all.add(up.stand); root.position.y = up.y; }
      root.updateMatrixWorld(true);
      let box = new THREE.Box3().setFromObject(root);
      if (box.isEmpty()) box = new THREE.Box3(V().set(-1, 0, -1), V().set(1, 1, 1));
      if (!up) { root.position.y = -box.min.y; root.updateMatrixWorld(true); box.translate(V().set(0, -box.min.y, 0)); }
      all.updateMatrixWorld(true);
      this.frame(root, box); cam.updateMatrixWorld(); tm.built = performance.now();
      const kd = V().set(-0.45, 1, -0.3).normalize(), kc = new THREE.Color(0xfff4e6).multiplyScalar(2.4);
      px = await this.core.picture({ root: all, camera: cam, width: W, height: H, samples: 4, sun: { dir: [kd.x, kd.y, kd.z], color: [kc.r, kc.g, kc.b] }, ambient: CORE_LOOK.ambient, exposure: ex });
      tm.core = performance.now(); shadow = contactShadow(all, cam, kd, W, H); tm.shadow = performance.now();
    } finally { all.traverse((o) => o.geometry?.dispose()); }
    if (!px) return null;
    const big = document.createElement('canvas'); big.width = W; big.height = H;
    const g = big.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, toneMapped(0x6f9cc4, ex)); gr.addColorStop(0.58, toneMapped(0xd9e3eb, ex)); gr.addColorStop(1, toneMapped(0xbcc6ce, ex));
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    if (shadow) { g.globalAlpha = CORE_LOOK.shadow; g.filter = `blur(${CORE_LOOK.blur * SS}px)`; g.imageSmoothingEnabled = true; g.drawImage(shadow, 0, 0, W, H); g.filter = 'none'; g.globalAlpha = 1; }
    const v = document.createElement('canvas'); v.width = W; v.height = H; const vg = v.getContext('2d'), img = vg.createImageData(W, H);
    unpremultiply(px.data, img.data); vg.putImageData(img, 0, 0); g.drawImage(v, 0, 0); tm.composite = performance.now();
    const url = await encode(big, w, h, quality); tm.encoded = performance.now(); return url;
  }
  dispose() {}
}
// the vehicle's shadow on the floor (y = 0) from the key light kd: its triangles (a stride over big vehicles: at most ~40k)
// projected along kd, then into the picture, filled into a mask at a quarter of its size (by hand: a canvas path of tens
// of thousands of triangles cost ~0.8 s), drawn scaled up and blurred in the shadow's colour
const SHADOW_Q = 4;
function contactShadow(root, cam, kd, W, H) {
  const w = Math.ceil(W / SHADOW_Q), h = Math.ceil(H / SHADOW_Q), mask = new Uint8Array(w * h), p = V();
  let tris = 0; root.traverseVisible((o) => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  const stride = Math.max(1, Math.ceil(tris / 40000)), sx = w / 2, sy = h / 2, X = [0, 0, 0], Y = [0, 0, 0];
  const at = (P, i, m, k) => { p.fromBufferAttribute(P, i).applyMatrix4(m); const t = p.y / kd.y; p.x -= kd.x * t; p.z -= kd.z * t; p.y = 0; p.project(cam); X[k] = (p.x + 1) * sx; Y[k] = (1 - p.y) * sy; };
  root.traverseVisible((o) => {
    if (!o.isMesh || o.material?.transparent) return;
    const P = o.geometry.attributes.position, I = o.geometry.index, n = I ? I.count : P.count, m = o.matrixWorld;
    for (let k = 0; k + 2 < n; k += 3 * stride) {
      at(P, I ? I.getX(k) : k, m, 0); at(P, I ? I.getX(k + 1) : k + 1, m, 1); at(P, I ? I.getX(k + 2) : k + 2, m, 2);
      const x0 = Math.max(0, Math.floor(Math.min(X[0], X[1], X[2]))), x1 = Math.min(w - 1, Math.ceil(Math.max(X[0], X[1], X[2]))), y0 = Math.max(0, Math.floor(Math.min(Y[0], Y[1], Y[2]))), y1 = Math.min(h - 1, Math.ceil(Math.max(Y[0], Y[1], Y[2])));
      const A = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]); if (!(Math.abs(A) > 1e-9)) continue;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5;
        const e0 = ((X[1] - X[0]) * (py - Y[0]) - (Y[1] - Y[0]) * (px - X[0])) * A, e1 = ((X[2] - X[1]) * (py - Y[1]) - (Y[2] - Y[1]) * (px - X[1])) * A, e2 = ((X[0] - X[2]) * (py - Y[2]) - (Y[0] - Y[2]) * (px - X[2])) * A;
        if (e0 >= 0 && e1 >= 0 && e2 >= 0) mask[y * w + x] = 255;
      }
    }
  });
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), img = g.createImageData(w, h);
  for (let i = 0; i < mask.length; i++) { img.data[i * 4] = 0x1c; img.data[i * 4 + 1] = 0x26; img.data[i * 4 + 2] = 0x30; img.data[i * 4 + 3] = mask[i]; }
  g.putImageData(img, 0, 0); return c;
}
// the picture at its size (drawn at SS x and scaled down), as a data URL
async function encode(big, w, h, quality) {
  const off = typeof OffscreenCanvas !== 'undefined', out = off ? new OffscreenCanvas(w, h) : document.createElement('canvas');
  if (!off) { out.width = w; out.height = h; }
  const g = out.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(big, 0, 0, w, h);
  if (off) { // encodes off the main thread
    let blob = await out.convertToBlob({ type: 'image/webp', quality });
    if (blob.type !== 'image/webp') blob = await out.convertToBlob({ type: 'image/jpeg', quality }); // no WebP encoder (Safari)
    return new Promise((resolve, reject) => { const fr = new FileReader(); fr.onload = () => resolve(fr.result); fr.onerror = reject; fr.readAsDataURL(blob); });
  }
  const url = out.toDataURL('image/webp', quality);
  return url.startsWith('data:image/webp') ? url : out.toDataURL('image/jpeg', quality);
}

// ---------- the queue ----------
let renderer = null, studio = null, queue = [], busy = false;
// (r: the game's renderer, or, in New mode (#642, gfx/mode.js), { core }: the render core draws them, CoreStudio)
export function initThumbs(r) { renderer = r; }
// A picture of the design, as a data URL (null if it couldn't be drawn). Drawn after whatever was asked for before
// it, one per frame. alive(): false once nobody wants it any more (its menu was closed): then it is skipped (null).
export function renderThumb(design, { size = SAVED_SIZE, quality = 0.8, alive = null } = {}) {
  return new Promise((resolve) => { queue.push({ design, size, quality, alive, resolve }); pump(); });
}
function pump() {
  if (busy) return;
  while (queue.length && queue[0].alive && !queue[0].alive()) queue.shift().resolve(null);
  if (!queue.length) { studio?.dispose(); studio = null; return; } // nothing stays on the GPU between batches
  busy = true;
  requestAnimationFrame(async () => {
    const job = queue.shift();
    let url = null;
    if (job && (!job.alive || job.alive())) {
      try { studio ??= renderer?.core ? new CoreStudio(renderer.core) : new Studio(renderer); url = await studio.draw(job.design, job.size, job.quality); } catch (e) { console.warn('thumbnail', e); }
    }
    job?.resolve(url);
    busy = false; pump();
  });
}

// what the last picture cost, by stage (tools: tools/gfx/hangar_shots.py pictures; New mode's studio only)
let lastTiming = null;
export const thumbTiming = () => lastTiming;

// ---------- saved pictures ----------
const KEY = 'skywright.thumbs';
export function savedThumbs() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
// Store a saved vehicle's picture; pictures of designs that are no longer saved (`keep`: their keys) are dropped.
export function storeThumb(key, url, keep) {
  const all = savedThumbs(), t = {};
  for (const k of keep) if (all[k]) t[k] = all[k];
  if (url) t[key] = url;
  try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* storage full: the picture is drawn again next time */ }
}

// ---------- stock pictures ----------
let stockIndex = null;
// assets/thumbs/index.json: { slug: designKey } of the pictures there (null if there is none)
export function stockThumbs() {
  stockIndex ??= fetch('assets/thumbs/index.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return stockIndex;
}
