// The hangar building, its props, lighting and the view out of the door (the 3D environment of the build screen).
// The building is a model (assets/models/hangar.bin.gz: a mesh per material, colours in vertex colours, world-space UVs;
// made by tools/models/hangar.mjs); the CC0 Poly Haven props (assets/hangar/props_*.glb) are instanced; surface textures are
// CC0 Poly Haven scans baked by tools/hangar/bake.py. Lighting: the sun through the door, clerestories and skylights
// (follows the flight settings' time of day), an overhead key over the build bay, high-bay lamps whose light pools,
// plus the ambient occlusion under everything, are painted into the floor's light map; a cube map of the hangar
// itself lights and reflects off the plane. High / Ultra add a blurred planar reflection in the polished floor and
// sun shafts; Ultra adds drifting dust in them. Shadows are only redrawn when something changes (the plane, the time).
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/addons/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/addons/meshopt_decoder.module.js';
import { RoomEnvironment } from '../vendor/addons/RoomEnvironment.js';
import { simplifyGeometry } from './meshSimplify.js';
import { geometry, openModels } from './partModels.js';

// { meshes(): { a material's key in HangarEnv.M: its shape }, feet, lamps }
const MODEL = await (async () => {
  try { const q = await fetch(new URL('../assets/models/hangar.bin.gz', import.meta.url)); if (!q.ok) throw new Error(`${q.status}`); const F = await openModels(await q.arrayBuffer()), { mesh, feet, lamps } = F.H.hangar; return { tunnel: () => Object.fromEntries(Object.entries(F.H.tunnel).map(([k, S]) => [k, Object.fromEntries(Object.entries(S).map(([m, g]) => [m, geometry(F, g)]))])), meshes: () => Object.fromEntries(Object.entries(mesh).map(([k, g]) => [k, geometry(F, g)])), feet, lamps }; }
  catch (e) { console.error('the hangar model is unavailable', e); return { tunnel: () => ({ hall: {}, fan: {}, dial: {}, needle: {} }), meshes: () => ({}), feet: [], lamps: [] }; }
})();
export const tunnelModel = () => MODEL.tunnel(); // (the wind tunnel's, in the same file: tunnelScene.js)
const SUN_LAYER = 7; // (the floor's sun bake: drawn by its own camera only)
export const HW = 48, HD = 40, EAVE = 16, RIDGE = 21; // interior half width (x), half depth (z), eave and ridge heights
export const DOOR = { x0: -20, x1: 28, h: 15 };
const PROP_ERR = 0.015; // (metres: the props' simplification at Low, instanceProps)
export const FIRE_L = [-28.5, 2.0, 10.5, 22], FIRE_R = [-29, -11, 10.5, 20]; // fire points (extinguisher, sign, red hatching) along the side walls // the open part of the door wall (z = -HD)
export const roofY = (x) => EAVE + (RIDGE - EAVE) * (1 - Math.abs(x) / HW);
const BASE = 'assets/hangar/';
// the camera stays inside the shell and out of the office block
const ROOM = new THREE.Box3(new THREE.Vector3(-HW + 0.8, -60, -HD + 0.8), new THREE.Vector3(HW - 0.8, EAVE + 2, HD - 0.8));
const OBSTACLES = [new THREE.Box3(new THREE.Vector3(17.2, -1, 26.0), new THREE.Vector3(HW, 7.6, HD))];

// ---------- small helpers ----------
// A texture straight from the file's bytes as an ImageBitmap: the browser decodes it off the main thread (decoding an
// <img> into one, as decoded() does, runs on the main thread: ~1.5 s for the hangar's set on a tablet, a freeze just
// as the hangar opens). Falls back to the plain loader (then decoded()) where that isn't supported.
function loadBitmapTexture(loader, url, onLoad, onError) {
  if (typeof createImageBitmap !== 'function' || typeof fetch !== 'function') return loader.load(url, onLoad, undefined, onError);
  fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`${r.status} ${url}`))))
    .then((b) => createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none' }))
    .then((bm) => { const t = new THREE.Texture(bm); t.flipY = false; t.needsUpdate = true; onLoad(t); }, (e) => onError?.(e));
}
// swap a loaded <img> for a decoded, already flipped ImageBitmap (falls back to the <img> where that isn't supported)
const decoded = (t) => (typeof createImageBitmap !== 'function' || (typeof ImageBitmap !== 'undefined' && t.image instanceof ImageBitmap) ? Promise.resolve() : createImageBitmap(t.image, { imageOrientation: 'flipY', premultiplyAlpha: 'none' })
  .then((bm) => { t.image = bm; t.flipY = false; t.needsUpdate = true; }).catch(() => {}));
export const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
// ---------- the sign / poster atlas (one canvas, one texture) ----------
export function makeAtlas() {
  const S = 2048, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.fillStyle = '#777'; g.fillRect(0, 0, S, S);
  const R = {}; let x = 0, y = 0, rowH = 0;
  const region = (name, w, h, draw) => {
    if (x + w > S) { x = 0; y += rowH + 4; rowH = 0; }
    g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); draw(g, w, h); g.restore();
    R[name] = [x / S, 1 - (y + h) / S, w / S, h / S]; x += w + 4; rowH = Math.max(rowH, h);
  };
  const text = (t, px, cx, cy, color, font = 'bold', align = 'center') => { g.fillStyle = color; g.font = `${font} ${px}px system-ui, -apple-system, Segoe UI, Arial, sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(t, cx, cy); };
  region('logo', 1536, 256, (g, w, h) => {
    g.fillStyle = '#e9edf1'; g.fillRect(0, 0, w, h); g.fillStyle = '#16324f'; g.fillRect(0, 0, w, 26); g.fillRect(0, h - 26, w, 26);
    g.save(); g.translate(150, h / 2); g.scale(2.6, 2.6); g.fillStyle = '#f6a400';
    g.beginPath(); g.moveTo(0, -26); g.lineTo(5, -4); g.lineTo(28, 4); g.lineTo(28, 9); g.lineTo(5, 5); g.lineTo(3, 20); g.lineTo(11, 25); g.lineTo(11, 28); g.lineTo(0, 25); g.lineTo(-11, 28); g.lineTo(-11, 25); g.lineTo(-3, 20); g.lineTo(-5, 5); g.lineTo(-28, 9); g.lineTo(-28, 4); g.lineTo(-5, -4); g.closePath(); g.fill(); g.restore();
    text('SKYWRIGHT', 120, 860, h / 2 - 18, '#16324f', '900'); text('AIRCRAFT WORKS  ·  HANGAR 1', 44, 860, h / 2 + 62, '#3c5a78', '700');
  });
  const blueprint = (seed) => (g, w, h) => {
    const r = rng(seed); g.fillStyle = '#1d4f8f'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.13)'; g.lineWidth = 1; for (let i = 0; i < w; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); } for (let i = 0; i < h; i += 16) { g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
    g.strokeStyle = 'rgba(235,245,255,0.9)'; g.lineWidth = 2.5; g.strokeRect(8, 8, w - 16, h - 16);
    const cx = w * 0.42, cy = h * 0.48, L = w * 0.62, span = w * (0.55 + r() * 0.2);
    g.beginPath(); g.ellipse(cx, cy, L / 2, h * 0.045, 0, 0, Math.PI * 2); g.stroke(); // fuselage, top view
    g.beginPath(); g.moveTo(cx - L * 0.06, cy - span / 2 * 0.0); g.lineTo(cx - L * 0.02, cy - span / 2); g.lineTo(cx + L * 0.1, cy - span / 2); g.lineTo(cx + L * 0.12, cy); g.lineTo(cx + L * 0.1, cy + span / 2); g.lineTo(cx - L * 0.02, cy + span / 2); g.closePath(); g.stroke();
    g.beginPath(); g.moveTo(cx + L * 0.38, cy); g.lineTo(cx + L * 0.4, cy - h * 0.16); g.lineTo(cx + L * 0.47, cy - h * 0.16); g.lineTo(cx + L * 0.5, cy); g.lineTo(cx + L * 0.47, cy + h * 0.16); g.lineTo(cx + L * 0.4, cy + h * 0.16); g.closePath(); g.stroke();
    g.lineWidth = 1.2; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(cx - L * 0.55, cy); g.lineTo(cx + L * 0.55, cy); g.stroke(); g.setLineDash([]);
    for (let i = 0; i < 6; i++) { const yy = cy - span / 2 + (i + 0.5) * span / 6; g.beginPath(); g.moveTo(cx - L * 0.03, yy); g.lineTo(cx + L * 0.11, yy); g.stroke(); }
    g.fillStyle = 'rgba(235,245,255,0.9)'; g.fillRect(w - 150, h - 64, 136, 50); g.fillStyle = '#1d4f8f'; g.font = 'bold 14px monospace'; g.textAlign = 'left'; g.fillText('SW-' + (100 + seed), w - 142, h - 46); g.fillText('SCALE 1:20', w - 142, h - 26);
    g.fillStyle = 'rgba(235,245,255,0.85)'; g.font = '13px monospace'; g.fillText(`SPAN ${(8 + r() * 10).toFixed(1)} m`, 22, h - 26);
  };
  region('bp1', 512, 352, blueprint(1)); region('bp2', 512, 352, blueprint(7)); region('bp3', 512, 352, blueprint(4));
  const poster = (bg, fg, title, sub, icon) => (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.fillRect(0, 0, w, 70); text(title, 34, w / 2, 36, bg, '900');
    g.save(); g.translate(w / 2, h * 0.5); icon(g); g.restore(); text(sub, 22, w / 2, h - 40, fg, '700');
  };
  region('p_safety', 256, 352, poster('#fff6d6', '#1c7a32', 'SAFETY FIRST', 'WEAR YOUR GOGGLES', (g) => { g.fillStyle = '#1c7a32'; g.beginPath(); g.arc(0, 0, 70, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff6d6'; g.fillRect(-14, -48, 28, 96); g.fillRect(-48, -14, 96, 28); }));
  region('p_fod', 256, 352, poster('#ffffff', '#c62828', 'F.O.D.', 'PICK IT UP!', (g) => { g.strokeStyle = '#c62828'; g.lineWidth = 14; g.beginPath(); g.arc(0, 0, 66, 0, Math.PI * 2); g.stroke(); g.fillStyle = '#333'; for (let i = 0; i < 5; i++) { g.save(); g.rotate(i * 1.3); g.fillRect(-6 + i * 4, -20 + i * 6, 34, 10); g.restore(); } g.beginPath(); g.moveTo(-47, 47); g.lineTo(47, -47); g.stroke(); }));
  region('p_props', 256, 352, poster('#ffe9a8', '#16324f', 'STAND CLEAR', 'OF PROPELLERS', (g) => { g.fillStyle = '#16324f'; for (let i = 0; i < 3; i++) { g.save(); g.rotate(i * 2.094); g.beginPath(); g.ellipse(0, -42, 14, 44, 0, 0, Math.PI * 2); g.fill(); g.restore(); } g.beginPath(); g.arc(0, 0, 16, 0, Math.PI * 2); g.fillStyle = '#f6a400'; g.fill(); }));
  region('fire', 160, 160, (g, w, h) => { g.fillStyle = '#c8102e'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(80, 22); g.bezierCurveTo(120, 60, 120, 110, 80, 132); g.bezierCurveTo(40, 110, 38, 70, 64, 52); g.bezierCurveTo(66, 74, 76, 80, 80, 22); g.fill(); text('FIRE', 26, 80, 146, '#fff', '900'); });
  region('nosmoke', 160, 160, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#333'; g.fillRect(38, 74, 84, 14); g.strokeStyle = '#c8102e'; g.lineWidth = 14; g.beginPath(); g.arc(80, 80, 60, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.moveTo(38, 38); g.lineTo(122, 122); g.stroke(); });
  region('exit', 256, 96, (g, w, h) => { g.fillStyle = '#0a8a3a'; g.fillRect(0, 0, w, h); text('EXIT', 56, 150, 50, '#fff', '900'); g.fillStyle = '#fff'; g.fillRect(24, 22, 40, 54); g.fillStyle = '#0a8a3a'; g.fillRect(32, 30, 24, 46); });
  region('pegboard', 768, 320, (g, w, h) => {
    const r = rng(11); g.fillStyle = '#c9a57a'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(60,40,20,0.55)';
    for (let yy = 10; yy < h; yy += 20) for (let xx = 10; xx < w; xx += 20) { g.beginPath(); g.arc(xx, yy, 2.4, 0, Math.PI * 2); g.fill(); }
    const tool = (tx, ty, kind, s) => {
      g.save(); g.translate(tx, ty); g.fillStyle = 'rgba(30,30,30,0.35)'; g.fillRect(-3, -s * 0.55, 6, 6); // hook
      const metal = ['#9aa3ab', '#b9c0c6', '#7d868e'][Math.floor(r() * 3)], grip = ['#d1342f', '#1f5fbf', '#f2b01e', '#222'][Math.floor(r() * 4)];
      if (kind === 0) { g.fillStyle = metal; g.fillRect(-4, -s * 0.5, 8, s); g.fillRect(-12, -s * 0.5, 24, 12); } // wrench
      else if (kind === 1) { g.fillStyle = grip; g.fillRect(-7, -s * 0.5, 14, s * 0.45); g.fillStyle = metal; g.fillRect(-2, -s * 0.05, 4, s * 0.55); } // screwdriver
      else if (kind === 2) { g.fillStyle = '#6b4a2b'; g.fillRect(-4, -s * 0.2, 8, s * 0.7); g.fillStyle = '#555'; g.fillRect(-16, -s * 0.5, 32, 14); } // hammer
      else { g.fillStyle = grip; g.save(); g.rotate(0.15); g.fillRect(-9, -s * 0.05, 7, s * 0.55); g.restore(); g.save(); g.rotate(-0.15); g.fillRect(2, -s * 0.05, 7, s * 0.55); g.restore(); g.fillStyle = metal; g.fillRect(-6, -s * 0.5, 12, s * 0.45); } // pliers
      g.restore();
    };
    for (let i = 0; i < 26; i++) tool(30 + (i % 13) * 56 + r() * 8, 90 + Math.floor(i / 13) * 150 + r() * 10, Math.floor(r() * 4), 80 + r() * 50);
  });
  region('office', 512, 192, (g, w, h) => { // a lit office seen through the glass: blinds, a desk lamp glow, a plant
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#fff3d8'); gr.addColorStop(1, '#c9b38f'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(90,80,60,0.35)'; g.fillRect(0, h * 0.62, w, h * 0.38);
    g.fillStyle = '#6d5a43'; g.fillRect(40, h * 0.6, 180, 14); g.fillStyle = '#2c3e50'; g.fillRect(90, h * 0.38, 70, 46);
    g.fillStyle = '#3a7d3a'; g.beginPath(); g.arc(400, h * 0.5, 30, 0, Math.PI * 2); g.fill(); g.fillStyle = '#8a5a3a'; g.fillRect(388, h * 0.58, 24, 30);
    g.fillStyle = 'rgba(240,235,225,0.8)'; for (let yy = 0; yy < h * 0.32; yy += 9) g.fillRect(0, yy, w, 5);
    g.strokeStyle = '#3d4a55'; g.lineWidth = 8; g.strokeRect(0, 0, w, h); g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
  });
  region('hangar1', 512, 512, (g, w, h) => { g.fillStyle = '#9aaab8'; g.fillRect(0, 0, w, h); g.fillStyle = '#f2f4f6'; g.beginPath(); g.arc(w / 2, h / 2, 230, 0, Math.PI * 2); g.fill(); text('1', 380, w / 2, h / 2 + 20, '#16324f', '900'); });
  region('crane', 512, 96, (g, w, h) => { g.fillStyle = '#f2b01e'; g.fillRect(0, 0, w, h); text('SWL 5 t', 64, w / 2, h / 2 + 2, '#111', '900'); });
  region('jeta1', 512, 128, (g, w, h) => { g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, w, h); g.fillStyle = '#c8102e'; g.fillRect(0, h - 28, w, 28); text('JET A-1', 76, w / 2, h / 2 - 12, '#111', '900'); });
  region('bins', 256, 64, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.font = 'bold 30px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('AN960-10', w / 2, h / 2); });
  region('clock_panel', 128, 128, (g, w, h) => { g.fillStyle = '#2b3a48'; g.fillRect(0, 0, w, h); });
  region('chart', 512, 352, (g, w, h) => { // a progress board for the build in the background
    g.fillStyle = '#f7f7f2'; g.fillRect(0, 0, w, h); g.fillStyle = '#16324f'; g.fillRect(0, 0, w, 56); text('BUILD PROGRESS', 30, w / 2, 29, '#fff', '900');
    const items = ['Fuselage frames', 'Stringers', 'Wing ribs', 'Engine', 'Paint']; items.forEach((s, i) => { text(s, 22, 26, 90 + i * 52, '#222', '600', 'left'); g.fillStyle = '#ddd'; g.fillRect(240, 76 + i * 52, 240, 26); g.fillStyle = ['#2e7d32', '#2e7d32', '#f6a400', '#f6a400', '#c62828'][i]; g.fillRect(240, 76 + i * 52, 240 * [1, 0.9, 0.6, 0.35, 0.05][i], 26); });
  });
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return { tex, R };
}
// ---------- sky ----------
const SKY_FRAG = /* glsl */`
  uniform vec3 sunDir; uniform vec3 zenith; uniform vec3 horizon; uniform vec3 sunCol; uniform float night;
  varying vec3 vDir;
  float h21(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  void main() {
    vec3 d = normalize(vDir); float e = max(d.y, 0.0);
    vec3 c = mix(horizon, zenith, pow(e, 0.45));
    float s = max(dot(d, sunDir), 0.0);
    c += sunCol * (pow(s, 900.0) * 40.0 + pow(s, 12.0) * 0.25 + pow(s, 3.0) * 0.05 * (1.0 - e));
    if (night > 0.0) { vec3 q = floor(d * 420.0); float st = step(0.9975, h21(q)) * night * smoothstep(0.02, 0.2, d.y); c += vec3(st * 1.5); }
    if (d.y < 0.0) c = horizon * 0.8;
    gl_FragColor = vec4(c, 1.0);
  }`;

// ---------- the floor: tiled concrete + painted lines / stains (decal) + baked light pools and AO, and the planar reflection ----------
// SUN_BAKE (Low, #530): the sun's shadow read from the floor's baked sun texture (HangarEnv.bakeSun), one read a pixel,
// instead of the shadow map's 17-tap PCF (the floor is ~40% of the hangar's fragments)
const SUN_SHADOW = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';
function patchFloor(mat, U) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    const lights = THREE.ShaderChunk.lights_fragment_begin;
    if (!lights.includes(SUN_SHADOW)) console.warn('hangar floor: SUN_BAKE has no shadow line to replace');
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 reflMatrix; varying vec4 vReflUv; varying vec2 vSunUv;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvReflUv = reflMatrix * modelMatrix * vec4(transformed, 1.0);\n#ifdef SUN_BAKE\nvSunUv = uv1;\n#endif');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tDecal; uniform sampler2D tRefl; uniform sampler2D tSun; uniform float reflOn; uniform float reflK; varying vec4 vReflUv; varying vec2 vSunUv; vec4 decal;')
      .replace('#include <lights_fragment_begin>', lights.replace(SUN_SHADOW, `
        #ifdef SUN_BAKE
          directLight.color *= texture2D( tSun, vSunUv ).r;
        #else
          ${SUN_SHADOW}
        #endif`))
      .replace('#include <map_fragment>', '#include <map_fragment>\ndecal = texture2D(tDecal, vAoMapUv); diffuseColor.rgb = mix(diffuseColor.rgb, decal.rgb, decal.a);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * mix(1.0, 0.8, decal.a), 0.04, 1.0);')
      .replace('#include <opaque_fragment>', `
        if (reflOn > 0.5) {
          vec2 ruv = vReflUv.xy / vReflUv.w + normal.xy * 0.006;
          float lod = roughnessFactor * 2.5;
          vec3 rc = vec3(0.0); // a short vertical streak: highlights smear towards the viewer like on real polished concrete
          for (int i = -2; i <= 2; i++) rc += min(textureLod(tRefl, ruv + vec2(0.0, float(i) * 0.012 * roughnessFactor), lod).rgb, vec3(1.3));
          rc *= 0.2;
          float ndv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          float fr = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
          outgoingLight += rc * fr * reflK * (1.0 - roughnessFactor) * (1.0 - roughnessFactor) * (1.0 - 0.7 * decal.a);
        }
        #include <opaque_fragment>`);
  };
}

export class HangarEnv {
  constructor(renderer, scene) {
    this.renderer = renderer; this.scene = scene;
    this.tier = null; this.hour = -1; this.texSet = null; this.propSet = null; this.loading = 0;
    this.onChange = () => {}; // something visible changed (assets arrived): redraw, re-bake the reflections
    this.root = new THREE.Group(); scene.add(this.root);
    this.footprints = [...MODEL.feet]; // [x, z, w, d, rot, strength] for the floor's ambient occlusion
    this.lamps = MODEL.lamps; // [x, z]
    this.atlas = makeAtlas();
    this.buildMaterials();
    this.buildOutside();
    this.buildFloor();
    this.buildLights();
    this.buildSunBake();
    this.buildShafts();
    this.addModel();
  }

  // ---------- materials ----------
  buildMaterials() {
    const std = (o) => new THREE.MeshStandardMaterial(o);
    this.M = {
      paint: std({ vertexColors: true, roughness: 0.55, metalness: 0.25 }),
      metal: std({ vertexColors: true, roughness: 0.3, metalness: 0.95 }),
      clad: std({ vertexColors: true, roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide }),
      block: std({ vertexColors: true, roughness: 0.9 }),
      door: std({ vertexColors: true, roughness: 0.55, metalness: 0.2 }),
      plate: std({ vertexColors: true, roughness: 0.45, metalness: 0.85 }),
      wood: std({ vertexColors: true, roughness: 0.75 }),
      rubber: std({ vertexColors: true, roughness: 0.92 }),
      tarp: std({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }),
      sign: std({ map: this.atlas.tex, roughness: 0.55 }),
      lit: new THREE.MeshBasicMaterial({ map: this.atlas.tex }), // self-lit signs and office windows
      glow: new THREE.MeshBasicMaterial({ vertexColors: true }), // lamp lenses (HDR colours, they bloom)
      sky: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), // clerestory / skylight glazing, tinted by daylight
      ground: std({ vertexColors: true, roughness: 0.95 }),
      apron: std({ vertexColors: true, roughness: 0.85 }),
      marks: std({ vertexColors: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    };
  }
  // the building, what stands in it and the ground outside: one mesh per material (assets/models/hangar.bin.gz)
  addModel() {
    for (const [k, geo] of Object.entries(MODEL.meshes())) {
      const m = new THREE.Mesh(geo, this.M[k]), lit = !['glow', 'sky', 'lit', 'ground', 'apron', 'marks'].includes(k);
      m.castShadow = lit; m.receiveShadow = lit || k === 'ground' || k === 'apron' || k === 'marks'; m.matrixAutoUpdate = false; m.name = 'env_' + k; this.root.add(m);
    }
  }

  // ---------- outside: hills, sky (the apron, the runway and the buildings are in the model) ----------
  buildOutside() {
    // distant hills: a painted band all around
    {
      const W = 2048, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
      const ridge = (base, amp, f, color, seed) => { const rr = rng(seed); const ph = [rr() * 6, rr() * 6, rr() * 6]; g.fillStyle = color; g.beginPath(); g.moveTo(0, H); for (let i = 0; i <= W; i += 4) { const t = (i / W) * Math.PI * 2; const y = base - amp * (0.55 * Math.sin(t * f + ph[0]) + 0.3 * Math.sin(t * f * 2.7 + ph[1]) + 0.15 * Math.sin(t * f * 6.1 + ph[2])); g.lineTo(i, y); } g.lineTo(W, H); g.fill(); };
      ridge(150, 70, 3, '#9fb3c4', 1); ridge(185, 45, 5, '#7f9a84', 2);
      const rr = rng(9); g.fillStyle = '#4e6b45'; for (let i = 0; i < 900; i++) { const xx = rr() * W, yy = 200 + rr() * 30, s = 3 + rr() * 6; g.beginPath(); g.arc(xx, yy, s, 0, Math.PI * 2); g.fill(); }
      g.fillRect(0, 222, W, H);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
      this.hillsMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, fog: false, depthWrite: false });
      const h = new THREE.Mesh(new THREE.CylinderGeometry(1500, 1500, 200, 64, 1, true), this.hillsMat); h.material.side = THREE.BackSide; h.position.y = 66; h.renderOrder = -1; this.root.add(h);
    }
    // sky dome
    this.skyU = { sunDir: { value: new THREE.Vector3(0, 1, 0) }, zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() }, night: { value: 0 } };
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1900, 32, 16), new THREE.ShaderMaterial({ uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: SKY_FRAG }));
    // drawn after everything opaque, depth tested (#530, as the flight's ground, #546): it shades only where it shows
    // (the door, the skylights), not under the whole hangar first (2.2 M of the frame's ~5 M fragments at 1920x1155)
    sky.renderOrder = 5; sky.frustumCulled = false; this.root.add(sky); this.sky = sky;
  }

  // ---------- floor ----------
  buildFloor() {
    const W = 2 * HW, D = 2 * HD, g = new THREE.PlaneGeometry(W, D, 1, 1); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position, uv = new Float32Array(p.count * 2), uv1 = new Float32Array(p.count * 2), TILE = 4;
    for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / TILE; uv[i * 2 + 1] = p.getZ(i) / TILE; uv1[i * 2] = (p.getX(i) + HW) / W; uv1[i * 2 + 1] = (p.getZ(i) + HD) / D; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
    this.floorU = { tDecal: { value: null }, tRefl: { value: null }, tSun: { value: null }, reflOn: { value: 0 }, reflK: { value: 0.9 }, reflMatrix: { value: new THREE.Matrix4() } };
    const mat = new THREE.MeshStandardMaterial({ color: 0xc4c4c4, roughness: 0.5, metalness: 0.0 });
    patchFloor(mat, this.floorU);
    this.floor = new THREE.Mesh(g, mat); this.floor.receiveShadow = true; this.floor.name = 'env_floor'; this.root.add(this.floor);
    this.floorMat = mat;
    this.paintBake();
  }
  // ---------- the sun on the floor at Low (#530) ----------
  // The floor's sun shadow drawn into a texture over the floor (its uv1, 768 x 640: 12.5 cm a texel, about the
  // shadow map's own 14 cm), through three's own shadow code (a ShadowMaterial drawn in uv space), whenever the sun's shadow
  // map is redrawn. The floor (SUN_BAKE) then reads it once a pixel, filtered, instead of 17 PCF reads. The bake is a
  // mesh on a layer only its camera sees, with the sun.
  buildSunBake() {
    const m = new THREE.ShadowMaterial({ fog: false, toneMapped: false, side: THREE.DoubleSide }); // (either winding in uv space)
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 uv1;').replace('#include <fog_vertex>', '#include <fog_vertex>\ngl_Position = vec4(uv1 * 2.0 - 1.0, 0.0, 1.0);');
      const f = sh.fragmentShader.replace(/gl_FragColor = vec4\( ?color, opacity \* \( ?1\.0 - getShadowMask\(\) ?\) ?\);/, 'gl_FragColor = vec4( vec3( getShadowMask() ), 1.0 );');
      if (f === sh.fragmentShader) console.warn('hangar sun bake: no shadow mask line'); sh.fragmentShader = f;
    };
    m.customProgramCacheKey = () => 'hangarSunBake';
    const mesh = new THREE.Mesh(this.floor.geometry, m); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.layers.set(SUN_LAYER); mesh.name = 'env_sunBake';
    this.root.add(mesh); this.sunBake = mesh;
    this.sun.layers.enable(SUN_LAYER);
    this.sunCam = new THREE.OrthographicCamera(); this.sunCam.layers.set(SUN_LAYER);
  }
  // Hangar.update, before a frame that draws (drawn: it will) and so after the last one: at Low, a frame that redraws the
  // sun's shadow map (three draws it inside the frame's render, with the casters the frame's camera sees) is followed by
  // the floor's sun texture drawn from it, and another frame. The floor shows the change a frame late. true: draw again.
  bakeSun(drawn) {
    if (this.tier !== 'low' || !this.sunBake) return false;
    let again = false;
    if (this.sunStale && this.sun.visible) {
      const r = this.renderer, S = 768, H = Math.round((S * HD) / HW), sh = this.sun.shadow, nu = sh.needsUpdate;
      if (!this.sunRT) { this.sunRT = new THREE.WebGLRenderTarget(S, H, { depthBuffer: false }); this.floorU.tSun.value = this.sunRT.texture; }
      sh.needsUpdate = false; // (the map as the last frame drew it: drawn here, with the bake's camera, it would have no casters)
      const prev = r.getRenderTarget(); r.setRenderTarget(this.sunRT); r.render(this.scene, this.sunCam); r.setRenderTarget(prev);
      sh.needsUpdate = nu; this.sunStale = false; again = true;
    }
    if (drawn || again) this.sunStale = this.sunStale || this.sun.shadow.needsUpdate;
    return again;
  }
  // AO (under props, along walls) and light (lamp pools, door spill) maps for the floor
  paintBake() {
    const S = 1024, H = Math.round((S * HD) / HW), mk = () => { const c = document.createElement('canvas'); c.width = S; c.height = H; return c; };
    const toC = (g) => g.setTransform(S / (2 * HW), 0, 0, H / (2 * HD), S / 2, H / 2);
    const ao = mk(), ag = ao.getContext('2d'); ag.fillStyle = '#fff'; ag.fillRect(0, 0, S, H); toC(ag);
    // soft edges along the walls
    const edge = (x0, z0, x1, z1, gx0, gz0, gx1, gz1) => { const gr = ag.createLinearGradient(gx0, gz0, gx1, gz1); gr.addColorStop(0, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); ag.fillStyle = gr; ag.fillRect(x0, z0, x1 - x0, z1 - z0); };
    edge(-HW, -HD, -HW + 2.5, HD, -HW, 0, -HW + 2.5, 0); edge(HW - 2.5, -HD, HW, HD, HW, 0, HW - 2.5, 0); edge(-HW, HD - 2.5, HW, HD, 0, HD, 0, HD - 2.5);
    for (const [x, z, w, d, rot, k] of this.footprints) {
      ag.save(); ag.translate(x, z); ag.rotate(-rot);
      for (let i = 0; i < 6; i++) { const e = 0.15 + i * 0.25; ag.fillStyle = `rgba(0,0,0,${0.11 * k})`; ag.beginPath(); ag.roundRect(-w / 2 - e, -d / 2 - e, w + 2 * e, d + 2 * e, e); ag.fill(); }
      ag.restore();
    }
    const lm = mk(), lg = lm.getContext('2d'); lg.fillStyle = '#000'; lg.fillRect(0, 0, S, H); toC(lg);
    lg.globalCompositeOperation = 'lighter';
    for (const [x, z] of this.lamps) { const gr = lg.createRadialGradient(x, z, 0, x, z, 9); gr.addColorStop(0, 'rgba(255,236,205,0.55)'); gr.addColorStop(0.5, 'rgba(255,230,195,0.22)'); gr.addColorStop(1, 'rgba(255,230,190,0)'); lg.fillStyle = gr; lg.fillRect(x - 9, z - 9, 18, 18); }
    { const gr = lg.createRadialGradient(4, 26, 0, 4, 26, 12); gr.addColorStop(0, 'rgba(255,220,170,0.25)'); gr.addColorStop(1, 'rgba(255,220,170,0)'); lg.fillStyle = gr; lg.fillRect(-10, 14, 30, 20); }
    this.doorSpill = (() => { const c = mk(), g2 = c.getContext('2d'); toC(g2); const gr = g2.createLinearGradient(0, -HD, 0, -HD + 22); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g2.fillStyle = gr; g2.beginPath(); g2.moveTo(DOOR.x0, -HD); g2.lineTo(DOOR.x1, -HD); g2.lineTo(DOOR.x1 + 8, -HD + 22); g2.lineTo(DOOR.x0 - 8, -HD + 22); g2.fill(); return c; })();
    this.lampLight = lm;
    const at = new THREE.CanvasTexture(ao); at.channel = 1; at.flipY = false;
    const ltc = mk(); this.lightCanvas = ltc;
    const lt = new THREE.CanvasTexture(ltc); lt.channel = 1; lt.flipY = false; lt.colorSpace = THREE.SRGBColorSpace;
    this.floorMat.aoMap = at; this.floorMat.aoMapIntensity = 1; this.floorMat.lightMap = lt;
    this.aoTex = at; this.lightTex = lt;
  }
  // light map = lamp pools (scaled for day / night) + sky light spilling in through the door
  composeLight(lampK, spill) {
    const c = this.lightCanvas, g = c.getContext('2d');
    g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = Math.min(1, lampK); g.drawImage(this.lampLight, 0, 0);
    g.globalAlpha = 1; g.fillStyle = `rgb(${spill.r * 255 | 0},${spill.g * 255 | 0},${spill.b * 255 | 0})`;
    const tmp = document.createElement('canvas'); tmp.width = c.width; tmp.height = c.height; const t = tmp.getContext('2d');
    t.drawImage(this.doorSpill, 0, 0); t.globalCompositeOperation = 'source-in'; t.fillStyle = g.fillStyle; t.fillRect(0, 0, c.width, c.height);
    g.drawImage(tmp, 0, 0); g.globalCompositeOperation = 'source-over';
    this.lightTex.needsUpdate = true;
  }
  // painted lines, hatching, stains, tyre marks, joints and drains (alpha = coverage)
  paintDecal(px) {
    const W = px, H = Math.round((px * HD) / HW), c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'), r = rng(21), k = W / (2 * HW);
    g.setTransform(k, 0, 0, H / (2 * HD), W / 2, H / 2);
    const lw = (m) => { g.lineWidth = m; };
    // large-scale tonal variation, so the tiled concrete doesn't repeat visibly
    for (let i = 0; i < 260; i++) {
      const x = (r() - 0.5) * 2 * HW, z = (r() - 0.5) * 2 * HD, rad = 2 + r() * 7, dark = r() < 0.6;
      const gr = g.createRadialGradient(x, z, 0, x, z, rad); const v = dark ? '70,68,64' : '205,205,200';
      gr.addColorStop(0, `rgba(${v},${0.05 + r() * 0.07})`); gr.addColorStop(1, `rgba(${v},0)`); g.fillStyle = gr; g.fillRect(x - rad, z - rad, 2 * rad, 2 * rad);
    }
    // saw-cut expansion joints every 6 m
    g.strokeStyle = 'rgba(28,27,26,0.75)'; lw(0.035);
    for (let x = -HW + 6; x < HW; x += 6) { g.beginPath(); g.moveTo(x, -HD); g.lineTo(x, HD); g.stroke(); }
    for (let z = -HD + 6; z < HD; z += 6) { g.beginPath(); g.moveTo(-HW, z); g.lineTo(HW, z); g.stroke(); }
    // tyre marks curving in from the door
    g.strokeStyle = 'rgba(25,24,24,0.10)'; lw(0.22);
    for (let i = 0; i < 9; i++) {
      const sx = -14 + r() * 34, ex = -6 + r() * 12, ez = -8 + r() * 14, tw = 1.6 + r() * 2.2;
      for (const o of [-tw / 2, tw / 2]) { g.beginPath(); g.moveTo(sx + o, -HD); g.bezierCurveTo(sx + o, -HD + 14, ex + o + (r() - 0.5) * 8, ez - 12, ex + o, ez); g.stroke(); }
    }
    // oil stains (several overlapping blots, darker in the middle)
    const stain = (x, z, s, a = 0.45) => { for (let i = 0; i < 7; i++) { const ox = x + (r() - 0.5) * s, oz = z + (r() - 0.5) * s, rr = s * (0.25 + r() * 0.5); const gr = g.createRadialGradient(ox, oz, 0, ox, oz, rr); gr.addColorStop(0, `rgba(22,18,14,${a})`); gr.addColorStop(0.7, `rgba(30,26,20,${a * 0.5})`); gr.addColorStop(1, 'rgba(30,26,20,0)'); g.fillStyle = gr; g.fillRect(ox - rr, oz - rr, 2 * rr, 2 * rr); } };
    stain(-34, 1.5, 1.6, 0.6); stain(35, -31, 2.2, 0.5); stain(44, -8, 1.4, 0.5); stain(-3, 2.5, 1.2, 0.18); stain(6, -6, 0.9, 0.15); stain(-46, -11, 1.2, 0.4); stain(-14, -30, 1, 0.3); stain(33, 12, 1.4, 0.3);
    for (let i = 0; i < 30; i++) stain((r() - 0.5) * 2 * HW * 0.9, (r() - 0.5) * 2 * HD * 0.9, 0.3 + r() * 0.6, 0.12 + r() * 0.15);
    // hatched zones: yellow / black, or red / white for fire points
    const hatch = (x0, z0, x1, z1, a = '#f2b01e', b = '#1b1b1b', w = 0.3) => {
      g.save(); g.beginPath(); g.rect(x0, z0, x1 - x0, z1 - z0); g.clip(); g.fillStyle = b; g.globalAlpha = 0.92; g.fillRect(x0, z0, x1 - x0, z1 - z0);
      g.fillStyle = a; for (let t = x0 - (z1 - z0); t < x1; t += w * 2) { g.beginPath(); g.moveTo(t, z0); g.lineTo(t + w, z0); g.lineTo(t + w + (z1 - z0), z1); g.lineTo(t + (z1 - z0), z1); g.fill(); }
      g.restore(); g.globalAlpha = 1;
    };
    hatch(-HW, -HD, HW, -HD + 1.2); // under the door tracks
    hatch(9.4, 24.8, 17.5, 26.3); hatch(-HW + 0.2, -25, -HW + 1.4, -22); // stair foot, electrical panel
    for (const z of FIRE_L) hatch(-HW, z - 0.6, -HW + 1, z + 0.6, '#e8e8e8', '#c8102e', 0.15); for (const z of FIRE_R) hatch(HW - 1, z - 0.6, HW, z + 0.6, '#e8e8e8', '#c8102e', 0.15);
    // yellow lines: walkways along the walls, the build bay, a lead-in line from the door
    g.strokeStyle = 'rgba(242,176,30,0.95)'; lw(0.12);
    const line = (pts, w = 0.12) => { lw(w); g.beginPath(); g.moveTo(...pts[0]); for (const p of pts.slice(1)) g.lineTo(...p); g.stroke(); };
    line([[-42.6, -38.5], [-42.6, 24]]); line([[39.5, -38.5], [39.5, 24.5]]); line([[-42.6, 24], [8.5, 24]]);
    line([[-24, -22], [24, -22], [24, 22], [-24, 22], [-24, -22]], 0.15);
    g.setLineDash([1.2, 0.8]); line([[-23.4, -21.4], [23.4, -21.4], [23.4, 21.4], [-23.4, 21.4], [-23.4, -21.4]], 0.06); g.setLineDash([]);
    line([[0, -38.6], [0, -22]], 0.15);
    g.fillStyle = 'rgba(242,176,30,0.95)'; g.beginPath(); g.moveTo(0, -24); g.lineTo(-0.7, -26); g.lineTo(0.7, -26); g.fill();
    for (const [x, z] of [[-24, -22], [24, -22], [24, 22], [-24, 22]]) { g.fillRect(x - 0.6, z - 0.6, 1.2, 1.2); }
    // stencilled text
    const words = (t, x, z, size, rot = 0, color = 'rgba(242,176,30,0.92)') => { g.save(); g.translate(x, z); g.rotate(rot); g.scale(1, 1); g.fillStyle = color; g.font = `900 ${size}px system-ui, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 0, 0); g.restore(); };
    words('BUILD BAY 1', 0, 23.4, 1.6, Math.PI); words('KEEP CLEAR', -32, -37.6, 0.9, Math.PI); words('KEEP CLEAR', 34, -37.6, 0.9, Math.PI); words('MAX SPAN 46 m', 0, -20.2, 0.8, Math.PI);
    words('NO SMOKING', -30, 27, 0.7, Math.PI);
    // trench drain along the door, round floor drains
    g.fillStyle = 'rgba(20,20,22,0.95)'; g.fillRect(-HW + 1, -HD + 1.6, 2 * HW - 2, 0.3);
    g.fillStyle = 'rgba(150,150,150,0.9)'; for (let x = -HW + 1; x < HW - 1; x += 0.08) g.fillRect(x, -HD + 1.62, 0.03, 0.26);
    for (const [x, z] of [[-30, -10], [30, -10], [-30, 14], [12, 14], [-12, -14]]) {
      g.fillStyle = 'rgba(70,70,72,0.95)'; g.beginPath(); g.arc(x, z, 0.28, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(15,15,15,0.95)'; for (let i = -2; i <= 2; i++) g.fillRect(x - 0.2, z + i * 0.08 - 0.02, 0.4, 0.035);
    }
    const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; /* (three caps it to the GPU's and the tier's limit as it uploads it: aniso.js) */
    this.floorU.tDecal.value?.dispose(); this.floorU.tDecal.value = t;
  }

  // ---------- lights ----------
  buildLights() {
    const s = this.scene;
    this.hemi = new THREE.HemisphereLight(0xdfe8f2, 0x6b655d, 0.5); s.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xfff1dc, 3); sun.castShadow = true; sun.shadow.autoUpdate = false;
    const sc = sun.shadow.camera; sc.left = sc.bottom = -72; sc.right = sc.top = 72; sc.near = 10; sc.far = 320; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
    s.add(sun); s.add(sun.target); this.sun = sun;
    // the key over the build bay (a cluster of high-bay lamps): soft, wide, shadows straight down for contact
    const key = new THREE.SpotLight(0xfff4e6, 650, 0, 0.95, 1, 2); key.position.set(3, EAVE - 1.5, 5); key.target.position.set(0, 0, 0);
    key.castShadow = true; key.shadow.autoUpdate = false; key.shadow.bias = -0.0003; key.shadow.normalBias = 0.02; key.shadow.camera.near = 2; key.shadow.camera.far = 40; key.shadow.radius = 4;
    s.add(key); s.add(key.target); this.key = key;
  }
  // volumetric-looking shafts: the door opening and the skylights extruded along the sun direction
  buildShafts() {
    const mat = new THREE.ShaderMaterial({
      uniforms: { tint: { value: new THREE.Color() } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: 'attribute float fade; varying float vF; varying vec3 vW; void main(){ vF = fade; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'uniform vec3 tint; varying float vF; varying vec3 vW; void main(){ float n = 0.75 + 0.25 * sin(vW.x * 0.9 + vW.z * 0.6) * sin(vW.y * 1.3 - vW.x * 0.4); gl_FragColor = vec4(tint * vF * n, 1.0); }',
    });
    this.shaftMat = mat; this.shafts = new THREE.Mesh(new THREE.BufferGeometry(), mat); this.shafts.frustumCulled = false; this.shafts.renderOrder = 5; this.root.add(this.shafts);
    // dust motes (Ultra): positions inside the shafts, drifting in the vertex shader
    this.dustMat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, tint: { value: new THREE.Color() }, scale: { value: 600 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: `uniform float time; uniform float scale; attribute float seed; varying float vA;
        void main(){ vec3 p = position + vec3(sin(time * 0.13 + seed * 17.0), sin(time * 0.07 + seed * 5.0) * 0.6 - 0.15 * fract(time * 0.01 + seed), cos(time * 0.11 + seed * 11.0)) * 0.35;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(scale * (0.008 + 0.008 * fract(seed * 7.3)) / -mv.z, 1.0, 3.5);
          vA = 0.5 + 0.5 * sin(time * 0.5 + seed * 40.0); }`,
      fragmentShader: 'uniform vec3 tint; varying float vA; void main(){ vec2 d = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(d)); gl_FragColor = vec4(tint * a * vA, 1.0); }',
    });
    this.dust = new THREE.Points(new THREE.BufferGeometry(), this.dustMat); this.dust.frustumCulled = false; this.dust.renderOrder = 6; this.root.add(this.dust);
  }
  shaftGeometry(dir) { // dir: unit vector pointing from the scene towards the sun
    const pos = [], fade = [], dust = [], seeds = [], r = rng(5);
    const inward = dir.clone().negate(); // the way the light travels
    const prism = (corners, len, f0) => { // corners of the aperture (4, in order), extruded along 'inward' to the floor
      const far = corners.map((c) => { const t = Math.min(len, c.y / Math.max(0.05, -inward.y)); return c.clone().addScaledVector(inward, t); });
      for (let i = 0; i < 4; i++) {
        const a = corners[i], b = corners[(i + 1) % 4], c = far[(i + 1) % 4], d = far[i];
        pos.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...a.toArray(), ...c.toArray(), ...d.toArray());
        fade.push(f0, f0, 0, f0, 0, 0);
      }
      return far;
    };
    if (inward.z > 0.05 && inward.y < -0.05) { // the door faces -z: sun from the door side
      const C = [new THREE.Vector3(DOOR.x0, 0.01, -HD), new THREE.Vector3(DOOR.x1, 0.01, -HD), new THREE.Vector3(DOOR.x1, DOOR.h, -HD), new THREE.Vector3(DOOR.x0, DOOR.h, -HD)];
      prism(C, 200, 0.5);
      for (let i = 0; i < 900; i++) { const p0 = new THREE.Vector3(DOOR.x0 + r() * (DOOR.x1 - DOOR.x0), r() * DOOR.h, -HD); const t = r() * p0.y / Math.max(0.05, -inward.y); dust.push(...p0.addScaledVector(inward, t).toArray()); seeds.push(r()); }
    }
    if (inward.y < -0.2) for (const [a, b] of [[-34, -30], [-14, -10], [10, 14], [30, 34]]) {
      for (let z = -HD + 0.5; z < HD - 1; z += 10) {
        const C = [new THREE.Vector3(a, roofY(a), z), new THREE.Vector3(b, roofY(b), z), new THREE.Vector3(b, roofY(b), z + 9), new THREE.Vector3(a, roofY(a), z + 9)];
        prism(C, 200, 0.22);
        for (let i = 0; i < 25; i++) { const p0 = new THREE.Vector3(a + r() * (b - a), 0, z + r() * 9); p0.y = roofY(p0.x); const t = r() * p0.y / -inward.y; const q = p0.addScaledVector(inward, t); if (Math.abs(q.x) < HW && Math.abs(q.z) < HD) { dust.push(...q.toArray()); seeds.push(r()); } }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('fade', new THREE.Float32BufferAttribute(fade, 1));
    this.shafts.geometry.dispose(); this.shafts.geometry = g;
    const d = new THREE.BufferGeometry(); d.setAttribute('position', new THREE.Float32BufferAttribute(dust, 3)); d.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
    this.dust.geometry.dispose(); this.dust.geometry = d;
  }

  // ---------- time of day ----------
  setHour(h) {
    h = ((+h % 24) + 24) % 24; if (Math.abs(h - this.hour) < 0.01) return false; this.hour = h;
    const a = ((h - 6) / 12) * Math.PI, elev = Math.sin(a) * 0.95, day = THREE.MathUtils.smoothstep(elev, -0.08, 0.15);
    // 6 h east (+x), noon on the door side (-z), 18 h west; the door faces a little towards the sun's path all day
    const az = THREE.MathUtils.clamp(a, 0, Math.PI), e = Math.max(Math.asin(THREE.MathUtils.clamp(elev, -1, 1)), 0.03);
    const hz = new THREE.Vector2(Math.cos(az), -Math.sin(az) - 0.6).normalize();
    const dir = new THREE.Vector3(hz.x * Math.cos(e), Math.sin(e), hz.y * Math.cos(e)).normalize();
    const low = 1 - THREE.MathUtils.smoothstep(elev, 0.02, 0.35); // golden hour
    const sunCol = new THREE.Color(1, 0.97, 0.92).lerp(new THREE.Color(1, 0.62, 0.32), low);
    this.sunDir = dir;
    this.sun.position.copy(dir).multiplyScalar(160); this.sun.target.position.set(0, 0, 0);
    this.sun.color.copy(sunCol); this.sun.intensity = 3.6 * day; this.sun.visible = day > 0.01;
    if (!this.sun.visible) { this.sun.intensity = 0; }
    this.sun.shadow.needsUpdate = true; this.key.shadow.needsUpdate = true;
    // sky
    const zen = new THREE.Color(0.09, 0.26, 0.72).lerp(new THREE.Color(0.012, 0.02, 0.045), 1 - day), hor = new THREE.Color(0.42, 0.6, 0.9).lerp(new THREE.Color(0.95, 0.6, 0.38), low * day).lerp(new THREE.Color(0.03, 0.04, 0.07), 1 - day);
    this.skyU.sunDir.value.copy(dir); this.skyU.zenith.value.copy(zen).multiplyScalar(1.2); this.skyU.horizon.value.copy(hor).multiplyScalar(1.15); this.skyU.sunCol.value.copy(sunCol).multiplyScalar(day * 1.5); this.skyU.night.value = 1 - day;
    this.hillsMat.color.setScalar(0.25 + 0.75 * day).multiply(new THREE.Color(1, 1, 1).lerp(new THREE.Color(1, 0.85, 0.75), low * day));
    this.scene.fog = new THREE.Fog(hor.clone().multiplyScalar(1.15), 300, 1700);
    // interior: daylight glazing, lamps, the fill, the light map
    const glaze = new THREE.Color(0.9, 0.95, 1.05).multiplyScalar(0.4 + 2.6 * day).lerp(new THREE.Color(0.03, 0.04, 0.07), 1 - day);
    this.M.sky.color.copy(glaze);
    this.hemi.color.set(0xdfe8f2).multiplyScalar(0.6 + 0.4 * day); this.hemi.groundColor.set(0xa49d92); this.hemi.intensity = 0.55 + 0.45 * day;
    this.key.intensity = 650 + 300 * (1 - day);
    this.M.lit.color.setScalar(1.4 + 0.6 * (1 - day));
    this.composeLight(0.75 + 0.5 * (1 - day), new THREE.Color(0.55, 0.62, 0.72).multiplyScalar(day * 0.9).lerp(new THREE.Color(1, 0.75, 0.5), low * day * 0.6));
    this.floorMat.lightMapIntensity = 0.8;
    this.shaftMat.uniforms.tint.value.copy(sunCol).multiplyScalar(0.022 * day);
    this.dustMat.uniforms.tint.value.copy(sunCol).multiplyScalar(0.22 * day);
    this.shaftGeometry(dir); this.shafts.visible = this.dust.visible = false; this.applyTier();
    return true;
  }

  // ---------- quality ----------
  setTier(tier) {
    if (this.tier === tier) return; this.tier = tier;
    const hi = tier === 'high' || tier === 'ultra';
    this.paintDecal(hi ? 3072 : tier === 'medium' ? 2048 : 1536);
    const n = tier === 'ultra' ? 4096 : hi ? 2048 : 1024;
    for (const l of [this.sun, this.key]) { const m = l === this.key ? n / 2 : n; if (l.shadow.mapSize.x !== m) { l.shadow.mapSize.set(m, m); l.shadow.map?.dispose(); l.shadow.map = null; } l.shadow.needsUpdate = true; }
    this.key.castShadow = tier !== 'low';
    this.loadTextures(hi ? 'hi' : 'lo'); this.loadProps(hi ? 512 : 256);
    this.applyTier();
  }
  applyTier() {
    const hi = this.tier === 'high' || this.tier === 'ultra', sunUp = this.sun.visible && this.sunDir?.y > 0.05;
    this.reflect = hi; this.floorU.reflOn.value = hi ? 1 : 0; this.floorMat.envMapIntensity = hi ? 0.35 : 1;
    // Low (#530): the floor without its normal map (a fine bump at 0.6, ~50 instructions and a read a pixel) and with
    // the sun's shadow from its bake (SUN_BAKE)
    const low = this.tier === 'low', fm = this.floorMat;
    if (low && fm.normalMap) { this.floorN = fm.normalMap; fm.normalMap = null; fm.needsUpdate = true; }
    else if (!low && this.floorN) { fm.normalMap = this.floorN; this.floorN = null; fm.needsUpdate = true; }
    if (low !== 'SUN_BAKE' in (fm.defines || {})) { fm.defines = { ...fm.defines }; if (low) fm.defines.SUN_BAKE = ''; else delete fm.defines.SUN_BAKE; fm.needsUpdate = true; }
    this.shafts.visible = hi && sunUp; this.dust.visible = this.tier === 'ultra' && sunUp;
  }
  get animating() { return this.dust.visible; }
  update(dt) { this.dustMat.uniforms.time.value += dt; }

  loadTextures(set) {
    if (this.texSet === set || (this.texSet === 'hi' && set === 'lo')) return; // never downgrade (already in memory)
    this.texSet = set;
    const L = new THREE.TextureLoader(), aniso = 16; // (three caps it to the GPU's and the tier's limit as it uploads each one: aniso.js, 2x at Low)
    const px = (name) => ({ floor: [2048, 1024], plate: [512, 256], plywood: [512, 256], rubber: [512, 256] }[name] || [1024, 512])[set === 'hi' ? 0 : 1];
    const load = (name, mats, rep = 1) => {
      const sz = px(name), out = {};
      let left = 3; this.loading++;
      for (const [suf, key] of [['c', 'map'], ['n', 'normalMap'], ['r', 'roughnessMap']]) {
        loadBitmapTexture(L, `${BASE}${name}_${sz}_${suf}.webp`, (t) => {
          t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = name === 'floor' || name === 'apron' ? aniso : Math.min(aniso, 4); t.repeat.setScalar(rep);
          if (suf === 'c') t.colorSpace = THREE.SRGBColorSpace;
          out[key] = t;
          // keep a decoded ImageBitmap (not the <img>, whose pixels the browser may drop and decode again): the
          // hangar re-uploads its textures every time a flight ends
          decoded(t).then(() => { if (--left === 0) {
            if (name === 'floor') { this.floorN?.dispose(); this.floorN = null; } // (applyTier puts the new one away again at Low)
            for (const m of mats) { for (const k in out) { m[k]?.dispose?.(); m[k] = out[k]; } if (m.normalMap) m.normalScale.setScalar(name === 'floor' ? 0.6 : 1); if (name !== 'floor') m.roughness = 1; m.needsUpdate = true; } // the maps carry the roughness
            if (name === 'floor') this.applyTier();
            this.loading--; this.onChange('tex');
          } });
        }, () => { if (--left === 0) this.loading--; });
      }
    };
    load('floor', [this.floorMat]); load('cladding', [this.M.clad]); load('door', [this.M.door]); load('plate', [this.M.plate]);
    load('plywood', [this.M.wood]); load('block', [this.M.block]); load('apron', [this.M.apron]); load('rubber', [this.M.rubber]);
  }

  // ---------- CC0 props (instanced) ----------
  loadProps(size) {
    if (this.propSet && this.propSet >= size) return;
    this.propSet = size; this.loading++;
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    loader.load(`${BASE}props_${size}.glb`, (gltf) => {
      this.loading--;
      if (this.props) { this.root.remove(this.props); this.props.traverse((o) => { o.geometry?.dispose(); o.dispose?.(); }); }
      this.props = this.instanceProps(gltf.scene); this.root.add(this.props);
      this.onChange('props');
    }, undefined, (e) => { this.loading--; console.warn('hangar props failed to load', e); });
  }
  instanceProps(src) {
    const out = new THREE.Group(); out.name = 'env_props';
    src.updateMatrixWorld(true);
    const byId = {}; for (const c of src.children) byId[c.name] = c;
    const P = PROP_LAYOUT();
    const groups = {}; for (const p of P) (groups[p[0]] ||= []).push(p);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), T = new THREE.Vector3(), box = new THREE.Box3();
    let foot = false;
    for (const id in groups) {
      const node = byId[id]; if (!node) continue;
      const meshes = []; node.traverse((o) => { if (o.isMesh) meshes.push(o); });
      box.makeEmpty(); for (const m of meshes) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)); }
      const sz = box.getSize(new THREE.Vector3());
      // Low (#530): each prop's mesh simplified until its surface would move by up to PROP_ERR metres (meshSimplify.js;
      // UV seams kept): the props were ~140k of the hangar's ~300k triangles for about 1% of its pixels; ~87k now. Every
      // prop is still there.
      const ws = Math.max(...groups[id].map((p) => p[5] ?? 1));
      for (const m of meshes) {
        const geo = this.tier === 'low' ? simplifyGeometry(m.geometry, PROP_ERR / (ws * m.matrixWorld.getMaxScaleOnAxis())) : m.geometry;
        const im = new THREE.InstancedMesh(geo, m.material, groups[id].length);
        groups[id].forEach(([, x, y, z, ry, s = 1, rx = 0, rz = 0], i) => {
          M.compose(T.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S.setScalar(s)).multiply(m.matrixWorld); im.setMatrixAt(i, M);
        });
        im.castShadow = im.receiveShadow = true; im.computeBoundingSphere();
        // (glass as plain see-through: a transmissive material makes three draw the whole opaque scene a second time into a
        // full-size 4x multisampled half-float target, mipmapped, every frame it's in view: a 10-triangle generator window
        // or the wall clock's doubled the hangar's draws and triangles, #530)
        if (m.material.transmission > 0) Object.assign(m.material, { transmission: 0, transparent: true, opacity: Math.min(m.material.opacity, 0.35), depthWrite: false });
        m.material.envMapIntensity = 1; m.material.side = THREE.FrontSide; out.add(im); // (Poly Haven flags them double-sided: twice the raster work for nothing)
      }
      for (const [, x, y, z, ry, s = 1] of groups[id]) if (y < 0.05) { this.footprints.push([x, z, sz.x * s, sz.z * s, ry, 0.9]); foot = true; }
    }
    if (foot) { this.repaintAO(); }
    return out;
  }
  // a soft darkening on the floor under the plane (its bounding box, shrunk: wings are high, the gear is narrow)
  setPlaneFootprint(box) {
    const f = box.isEmpty() ? null : [(box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2, (box.max.x - box.min.x) * 0.45, (box.max.z - box.min.z) * 0.6, 0, 0.45];
    const old = this.planeFoot; if (!f && !old) return;
    if (f && old && f.every((v, i) => Math.abs(v - old[i]) < 0.25)) return;
    this.planeFoot = f; this.repaintAO();
  }
  repaintAO() { // footprints changed: redraw the AO canvas (keeps the light map)
    const img = this.floorMat.aoMap.image, ag = img.getContext('2d'), S = img.width, H = img.height;
    ag.setTransform(1, 0, 0, 1, 0, 0); ag.fillStyle = '#fff'; ag.fillRect(0, 0, S, H); ag.setTransform(S / (2 * HW), 0, 0, H / (2 * HD), S / 2, H / 2);
    const edge = (x0, z0, x1, z1, gx0, gz0, gx1, gz1) => { const gr = ag.createLinearGradient(gx0, gz0, gx1, gz1); gr.addColorStop(0, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); ag.fillStyle = gr; ag.fillRect(x0, z0, x1 - x0, z1 - z0); };
    edge(-HW, -HD, -HW + 2.5, HD, -HW, 0, -HW + 2.5, 0); edge(HW - 2.5, -HD, HW, HD, HW, 0, HW - 2.5, 0); edge(-HW, HD - 2.5, HW, HD, 0, HD, 0, HD - 2.5);
    for (const [x, z, w, d, rot, k] of this.planeFoot ? [...this.footprints, this.planeFoot] : this.footprints) {
      ag.save(); ag.translate(x, z); ag.rotate(-rot);
      for (let i = 0; i < 6; i++) { const e = 0.08 + i * 0.16; ag.fillStyle = `rgba(0,0,0,${0.1 * k})`; ag.beginPath(); ag.roundRect(-w / 2 - e + 0.1, -d / 2 - e + 0.1, Math.max(0.05, w + 2 * e - 0.2), Math.max(0.05, d + 2 * e - 0.2), e); ag.fill(); }
      ag.restore();
    }
    this.aoTex.needsUpdate = true;
  }

  // ---------- environment map: the hangar itself, seen from the build bay ----------
  // The bake's cube target and its first lighting (a generic room) set up; returns the cube target, so the shaders the
  // bake draws with can be compiled for it beforehand (main.js hangarReady) instead of one by one inside it.
  prepareBake() {
    const r = this.renderer;
    if (!this.cubeRT) { this.cubeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }); this.cubeCam = new THREE.CubeCamera(0.5, 6000, this.cubeRT); this.cubeCam.position.set(0, 5, 2); this.pmrem = new THREE.PMREMGenerator(r); }
    if (!this.scene.environment) { this.room = this.pmrem.fromScene(new RoomEnvironment(), 0.04); this.scene.environment = this.room.texture; this.scene.environmentIntensity = 0.5; }
    return this.cubeRT;
  }
  bakeEnvironment(hidden = []) {
    const r = this.renderer;
    this.prepareBake();
    const vis = hidden.map((o) => o.visible); hidden.forEach((o) => (o.visible = false));
    const sh = [this.shafts.visible, this.dust.visible, this.floorU.reflOn.value]; this.shafts.visible = this.dust.visible = false; this.floorU.reflOn.value = 0;
    const auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = true; // first frame: draw the shadow maps for the bake too
    for (let i = 0; i < 2; i++) { // two bounces
      this.cubeCam.update(r, this.scene);
      const env = this.pmrem.fromCubemap(this.cubeRT.texture);
      if (this.envRT) this.envRT.dispose(); this.envRT = env;
      this.scene.environment = env.texture; this.scene.environmentIntensity = 1.0;
      if (i === 0) { this.sunStale = true; this.bakeSun(false); } // (Low: the floor's sun from the map the first bounce drew, for the second)
    }
    r.shadowMap.autoUpdate = auto;
    hidden.forEach((o, i) => (o.visible = vis[i])); [this.shafts.visible, this.dust.visible, this.floorU.reflOn.value] = sh;
  }

  // ---------- planar floor reflection (High / Ultra) ----------
  setupReflection(getHidden) {
    const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.reflRT = rt; this.floorU.tRefl.value = rt.texture;
    const vc = new THREE.PerspectiveCamera(), clip = new THREE.Vector4(), q = new THREE.Vector4(), plane = new THREE.Plane(), N = new THREE.Vector3(0, 1, 0), P0 = new THREE.Vector3();
    const camPos = new THREE.Vector3(), look = new THREE.Vector3(), target = new THREE.Vector3(), rot = new THREE.Matrix4(), size = new THREE.Vector2();
    this.floor.onBeforeRender = (renderer, scene, camera) => {
      if (!this.reflect || camera !== this.viewCamera || this.floorU.reflOn.value < 0.5) return; // not for shadow / cube / its own passes
      camPos.setFromMatrixPosition(camera.matrixWorld);
      if (camPos.y <= 0.01) return;
      renderer.getDrawingBufferSize(size); const k = this.tier === 'ultra' ? 0.36 : 0.28, w = Math.max(64, Math.round(size.x * k)), h = Math.max(64, Math.round(size.y * k));
      if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
      // mirror the camera in the floor plane (y = 0)
      rot.extractRotation(camera.matrixWorld);
      look.set(0, 0, -1).applyMatrix4(rot).add(camPos);
      vc.position.set(camPos.x, -camPos.y, camPos.z);
      target.set(look.x, -look.y, look.z);
      vc.up.set(0, 1, 0).applyMatrix4(rot); vc.up.y *= -1; vc.lookAt(target);
      vc.far = camera.far; vc.near = camera.near; vc.updateMatrixWorld(); vc.projectionMatrix.copy(camera.projectionMatrix);
      this.floorU.reflMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);
      // oblique near plane = the floor, so nothing below it is drawn
      plane.setFromNormalAndCoplanarPoint(N, P0.set(0, 0, 0)).applyMatrix4(vc.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const pm = vc.projectionMatrix.elements;
      q.set((Math.sign(clip.x) + pm[8]) / pm[0], (Math.sign(clip.y) + pm[9]) / pm[5], -1, (1 + pm[10]) / pm[14]);
      clip.multiplyScalar(2 / clip.dot(q)); pm[2] = clip.x; pm[6] = clip.y; pm[10] = clip.z + 1; pm[14] = clip.w;
      // draw everything but the floor, the overlays and the small props (too small to read in a blurred reflection)
      const hidden = [this.floor, this.shafts, this.dust, this.props, ...getHidden()].filter(Boolean), vis = hidden.map((o) => o.visible);
      hidden.forEach((o) => (o.visible = false));
      const prevRT = renderer.getRenderTarget(), prevAuto = renderer.shadowMap.autoUpdate, prevXr = renderer.xr.enabled;
      renderer.shadowMap.autoUpdate = false; renderer.xr.enabled = false;
      renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, vc);
      renderer.setRenderTarget(prevRT); renderer.shadowMap.autoUpdate = prevAuto; renderer.xr.enabled = prevXr;
      hidden.forEach((o, i) => (o.visible = vis[i]));
    };
  }

  // ---------- GPU residency: nothing heavy stays on the GPU during a flight ----------
  // release() frees the textures, geometry buffers, shadow maps and render targets (their CPU-side images, canvases
  // and arrays stay, so nothing is downloaded or decoded again); restoreStep() re-uploads the textures a few per frame
  // on the way back. Compiled shader programs are kept (tiny, and recompiling them would hitch).
  heavyTextures() {
    const set = new Set(), keys = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'lightMap', 'emissiveMap'];
    const mat = (m) => { for (const k of keys) if (m?.[k]?.isTexture) set.add(m[k]); };
    for (const m of Object.values(this.M)) mat(m); mat(this.floorMat); mat(this.hillsMat);
    if (this.floorU.tDecal.value) set.add(this.floorU.tDecal.value);
    this.props?.traverse((o) => { if (o.material) [].concat(o.material).forEach(mat); });
    return [...set];
  }
  release() {
    if (this.released) return; this.released = true; this.restoreQ = null;
    for (const t of this.heavyTextures()) t.dispose();
    this.root.traverse((o) => { if (o.geometry && o !== this.sky) o.geometry.dispose(); });
    for (const l of [this.sun, this.key]) { l.shadow.map?.dispose(); l.shadow.map = null; l.shadow.needsUpdate = true; }
    this.reflRT?.dispose(); this.cubeRT?.dispose(); this.sunRT?.dispose(); // (the sun bake is drawn again with the shadow map)
  }
  get restoring() { return !!this.restoreQ; }
  beginRestore() {
    if (!this.released) return false;
    this.released = false;
    this.restoreQ = this.heavyTextures().filter((t) => t.image).sort((a, b) => (b.image.width * b.image.height) - (a.image.width * a.image.height));
    this.restoreFrames = 0;
    for (const l of [this.sun, this.key]) l.shadow.needsUpdate = true;
    return true;
  }
  // re-upload some textures this frame; true when everything is back
  restoreStep() {
    const q = this.restoreQ; if (!q) return true;
    const t0 = performance.now(); // ~30 ms of uploads per frame behind the hidden canvas (~0.3 s in all), everything after 20 frames
    do this.renderer.initTexture(q.shift()); while (q.length && (performance.now() - t0 < 30 || this.restoreFrames > 20));
    this.restoreFrames++;
    if (q.length) return false;
    this.restoreQ = null; return true;
  }

  // keep the orbit camera inside the shell and out of the office block (pull it in along the line to the target)
  clampCamera(camera, target) {
    const d = camera.position.clone().sub(target), len = d.length(); if (len < 1e-4) return false;
    const dir = d.clone().divideScalar(len), ray = new THREE.Ray(target.clone(), dir);
    let t = len;
    // leaving the room: the exit distance along the ray (target is assumed inside)
    if (ROOM.containsPoint(target)) {
      for (let a = 0; a < 3; a++) { const o = target.getComponent(a), v = dir.getComponent(a); if (Math.abs(v) < 1e-6) continue; const lim = v > 0 ? ROOM.max.getComponent(a) : ROOM.min.getComponent(a); t = Math.min(t, (lim - o) / v); }
    }
    for (const b of OBSTACLES) { if (b.containsPoint(target)) continue; const hit = ray.intersectBox(b, new THREE.Vector3()); if (hit) t = Math.min(t, hit.distanceTo(target) - 0.4); }
    if (t < len - 1e-3) { camera.position.copy(target).addScaledVector(dir, Math.max(0.5, t)); return true; }
    return false;
  }
}

// [model id, x, y, z, rotY, scale?, rotX?, rotZ?]: the Poly Haven props around the hangar
function PROP_LAYOUT() {
  const P = [], D = Math.PI / 180, add = (...a) => P.push(a), bench = 0.925;
  // workbench tops (left wall, bench centres x = -47.45)
  add('bench_vice_01', -47.15, bench, -18.9, 90 * D); add('bench_vice_01', -47.15, bench, -8.4, 90 * D);
  add('metal_toolbox', -47.55, bench, -17.3, 80 * D); add('metal_toolbox', -47.5, bench, -4.9, 95 * D);
  add('spray_paint_bottles', -47.6, bench, -14.0, 90 * D); add('spray_paint_bottles', -47.6, bench, -13.85, 70 * D);
  add('drill_press_01', -47.5, bench, -11.6, 90 * D);
  add('tire_pump', -46.6, 0, -16.2, 30 * D); add('metal_jerrycan', -47.3, 0, -15.5, 90 * D);
  add('tool_cart', -44.8, 0, -12.6, 105 * D); add('tool_cart', 27.2, 0, -8, -70 * D);
  add('metal_tool_chest', -47.4, 0, -2.0, 90 * D); add('metal_tool_chest', -47.4, 0.645, -2.0, 90 * D); add('metal_toolbox', -47.35, 1.29, -2.1, 100 * D);
  add('metal_tool_chest', -30.5, 0, 0.0, -60 * D);
  add('ladder_sectioned_01', -47.75, 0, 14.0, 90 * D, 1.4, -12 * D); add('ladder_sectioned_01', 47.75, 0, -19.5, -90 * D, 1.4, -12 * D);
  // stores corner: shelving, crates, boxes, bags
  for (let i = 0; i < 8; i++) add('steel_frame_shelves_02', -26.5 + i * 0.62, 0, 39.4, 180 * D);
  add('wooden_crate_02', -30, 0.145, 36.5, 90 * D); add('wooden_crate_02', -28.6, 0.145, 36.5, 90 * D); add('wooden_crate_01', -29.3, 0.6, 36.4, 0, 1.2);
  add('wooden_crate_01', -44.5, 0.145, 36.0, 5 * D, 1.3); add('wooden_crate_01', -44.4, 0.6, 36.1, -8 * D, 1.3); add('cardboard_box_01', -44.2, 1.05, 36.2, 20 * D, 1.4);
  add('cardboard_box_01', -38.3, 0.145, 24.8, 10 * D, 1.5); add('cardboard_box_01', -37.6, 0.145, 25.2, 60 * D, 1.5); add('cardboard_box_01', -38.0, 0.66, 25.0, 40 * D, 1.5);
  add('cement_bag', -44.2, 0.145, -33.3, 0); add('cement_bag', -44.0, 0.33, -33.2, 10 * D); add('cement_bag', -42.7, 0.145, -34.2, 90 * D);
  add('wooden_crate_02', -31.5, 0, 33.0, 0.1); add('wooden_crate_01', -31.4, 0.46, 33.0, 0.3); add('metal_toolbox', -31.3, 0.88, 33.1, 0.5);
  add('industrial_storage_cart', 12.8, 0, 30.5, 180 * D); add('hand_truck', -40.2, 0, -31.5, 140 * D);
  // compressor / welding corner (right wall)
  add('old_military_compressor', 45.8, 0, -8.5, 0); add('portable_welding_cart', 44.6, 0, -2.6, -110 * D); add('portable_generator', 45.2, 0, -14.6, -90 * D);
  add('propane_tank', 47.4, 0, -16.6, 0); add('propane_tank', 47.4, 0, -17.1, 0.4); add('propane_tank', 46.95, 0, -16.85, 1);
  // drums on a spill pallet + cans (right front)
  for (const [x, z, k] of [[46.6, -25.6, 1], [46.0, -25.6, 2], [46.6, -25.0, 2], [46.0, -25.0, 1], [46.6, -24.4, 1], [45.4, -25.4, 1]]) add(k === 1 ? 'Barrel_01' : 'Barrel_02', x, 0.15, z, x * 7);
  add('plastic_jerrycan', 45.0, 0, -23.6, 0.3); add('plastic_jerrycan', 45.25, 0, -23.3, -0.2); add('metal_jerrycan', 44.8, 0, -24.3, 1.4);
  add('Barrel_02', -33, 0, -26, 0); add('Barrel_01', -33.6, 0, -25.6, 1); add('Barrel_01', -45.8, 0, 30, 2); // a couple used as bins
  // fire extinguishers at every fire point
  for (const z of FIRE_L) add('korean_fire_extinguisher_01', -47.55, 0, z, 90 * D); for (const z of FIRE_R) add('korean_fire_extinguisher_01', 47.55, 0, z, -90 * D);
  // tyres in a rack, a wet-floor sign by the oil, the clock, a mezzanine desk, power boxes
  for (let i = 0; i < 4; i++) add('old_tyre', 44 + i * 0.2, 0, 23 - i * 0.05, 90 * D);
  add('WetFloorSign_01', 32.8, 0, -28.6, 30 * D);
  add('wall_clock', 32, 9.85, HD - 0.1, 180 * D, 2.2);
  add('metal_office_desk', 40, 4.13, 29.6, 180 * D); add('metal_office_desk', 26, 4.13, 29.6, 180 * D);
  add('power_box_01', -HW + 0.05, 1.6, -26.8, 90 * D, 1.3); add('power_box_01', HW - 0.05, 1.6, 5.5, -90 * D, 1.3);
  return P;
}
