// Waterfalls (#566): a place's big falls (placeLook.js falls) as animated ribbons of water with a soft mist at the foot.
// Each fall is placed from its known position (lat / lon) snapped to the cliff there: the steepest ground within `r` m,
// the face walked up to its lip and down to its foot (the place's own heights, so the fall meets the wall the game draws),
// and pushed out from the wall until the whole ribbon clears it (a free fall leaves the lip and curves out).
// Two draws for all of them, whatever the number: the ribbons (one instanced strip, turned round its own vertical axis
// to face the camera, so it never goes edge-on) and the mist (camera-facing puffs). The water is all arithmetic: streaks
// of value noise scrolling down at the fall's speed, thinning into spray lower down; no textures, no branches on a
// switch, the fog as every material has it (MeshBasicMaterial's chunks). Both programs compiled at load with the World.
import * as THREE from 'three';
import { FOG } from './shaders.js';
import { toLocal } from './realworld.js';
import { placeLook } from './placeLook.js';

const SEG = 24; // (rows of a ribbon: 25 x 2 vertices, 48 triangles a fall)
const NOISE_GLSL = /* glsl */`
  float wfH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float wfN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wfH(i), wfH(i + vec2(1.0, 0.0)), f.x), mix(wfH(i + vec2(0.0, 1.0)), wfH(i + 1.0), f.x), f.y); }`;

// the lip, foot and outward direction of the cliff nearest (x, z) within r m (null: no cliff there)
export function snapFall(h, x, z, r = 200, maxDrop = 1e4, base = 3) { // (base: half the run the walks' slope is taken over, m: wider on the 2 m cliff detail, whose ledges stopped a 3 m walk part way, #597)
  const g = (px, pz) => { const e = Math.max(4, base); return [(h(px + e, pz) - h(px - e, pz)) / (2 * e), (h(px, pz + e) - h(px, pz - e)) / (2 * e)]; };
  let best = null, bs = 0;
  for (let dz = -r; dz <= r; dz += 8) for (let dx = -r; dx <= r; dx += 8) {
    if (dx * dx + dz * dz > r * r) continue;
    const [gx, gz] = g(x + dx, z + dz), s = Math.min(Math.hypot(gx, gz), 2) - Math.hypot(dx, dz) / r * 0.6; // (the nearest sheer wall: past ~63 degrees every face is as good, swissALTI3D's walls reach 10+)
    if (s > bs) { bs = s; best = [x + dx, z + dz, gx, gz]; }
  }
  if (!best || bs < 0.9) return null;
  const l = Math.hypot(best[2], best[3]), dx = -best[2] / l, dz = -best[3] / l; // (downhill)
  const slope = (px, pz) => (h(px - dx * base, pz - dz * base) - h(px + dx * base, pz + dz * base)) / (2 * base);
  let tx = best[0], tz = best[1], bx = best[0], bz = best[1];
  // (with a wider base, a bench no wider than the base ahead doesn't stop the walks (down: only on to a sheer drop): a fall in steps, as the Mürrenbach's)
  const up = (px, pz) => slope(px, pz) > 0.55 || (base > 3 && slope(px - dx * base * 2, pz - dz * base * 2) > 0.55), down = (px, pz) => slope(px, pz) > 0.3 || (base > 3 && slope(px + dx * base * 2, pz + dz * base * 2) > 0.55);
  for (let i = 0; i < 150 && up(tx, tz); i++) { tx -= dx * 3; tz -= dz * 3; } // up to the lip
  for (let i = 0; i < 300 && down(bx, bz); i++) { bx += dx * 3; bz += dz * 3; } // down to the foot
  let top = h(tx, tz); const foot = h(bx, bz);
  if (top - foot < 25) return null;
  if (top - foot > maxDrop) { // (a fall seen only at its foot, e.g. Trümmelbach's outflow from inside the rock: its lowest maxDrop m)
    for (let i = 0; i < 300 && h(tx, tz) - foot > maxDrop; i++) { tx += dx * 2; tz += dz * 2; }
    top = h(tx, tz);
  }
  return { top: [tx, top, tz], foot: [bx, foot, bz], dir: [dx, dz] };
}

export class Waterfalls {
  // w: the World; list: placeLook falls ([{ name, lat, lon, w: width at the lip m, r: search radius, max: drop shown m }])
  constructor(w, list) {
    const meta = w.real?.meta, h = w.cliffLift ? (x, z) => w.sampleToday(x, z) + w.cliffLift(x, z) : (x, z) => w.heightAt(x, z);
    this.falls = [];
    // the ribbons: one mesh for all, a strip a fall, in the wall's plane (across: the wall's level direction), its centre
    // line from the lip to the foot: falling free where the wall is sheer (the line between them clear of it), else
    // running down the face 4 m off it (the 20 m ground's walls are 55-70 degree slopes, not cliffs: a free fall there
    // floated 100 m in front of them); a few metres out from the lip, more lower down (spray)
    const P = [], A = [], I = [];
    for (const f of list) {
      const [x, z] = meta ? toLocal(meta, f.lat, f.lon) : [f.x, f.z], s = snapFall(h, x, z, f.r || 200, f.max || 1e4, w.cliffLift ? 10 : 3); if (!s) continue;
      const seed = this.falls.length * 0.37 + 0.11, drop = s.top[1] - s.foot[1], sx = -s.dir[1], sz = s.dir[0], W = f.w || 6, base = P.length / 3;
      for (let j = 0; j <= SEG; j++) {
        const t = j / SEG, o = 2 + 6 * Math.sqrt(t), cx = s.top[0] + (s.foot[0] - s.top[0]) * t + s.dir[0] * o, cz = s.top[2] + (s.foot[2] - s.top[2]) * t + s.dir[1] * o;
        const cy = Math.max(s.top[1] + (s.foot[1] - s.top[1]) * t, h(cx, cz) + 4 * Math.min(1, t * 8)) + (j === 0 ? 1 : 0);
        const wd = W * (0.6 + 1.8 * Math.pow(t, 0.8)); // (wider as it breaks up into spray)
        for (const k of [-1, 1]) { P.push(cx + sx * k * wd / 2, cy, cz + sz * k * wd / 2); A.push(k, t, seed, drop); }
        if (j < SEG) { const a = base + j * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      }
      this.falls.push({ name: f.name, top: s.top, foot: s.foot, dir: s.dir, w: W, drop });
    }
    this.group = new THREE.Group(); this.group.name = 'waterfalls'; w.group.add(this.group);
    const n = Math.max(1, this.falls.length);
    const g = new THREE.BufferGeometry(); g.setIndex(I); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aWf', new THREE.Float32BufferAttribute(A, 4));
    this.light = new THREE.Color(1, 1, 1);
    const ribbon = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true });
    ribbon.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = FOG.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aWf; varying vec4 vWf;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWf = aWf;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        uniform float uTime; varying vec4 vWf;
        ${NOISE_GLSL}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        { float x = vWf.x, t = vWf.y, y = t * vWf.w; // (metres down the fall: the streaks scroll down at a fall's speed)
          float c = x * 5.0 + vWf.z * 17.0;
          float s1 = wfN(vec2(c, y / 9.0 - uTime * 2.2)), s2 = wfN(vec2(c * 2.3 + 4.0, y / 3.5 - uTime * 4.0)), s3 = wfN(vec2(c * 0.6 + 9.0, y / 25.0 - uTime * 0.8));
          float body = 1.0 - smoothstep(0.35 + 0.25 * t, 1.0, abs(x)); // (a solid core at the lip, all spray by the foot)
          float streak = 0.45 * s1 + 0.3 * s2 + 0.25 * s3;
          float a = body * mix(smoothstep(0.25, 0.65, streak), 0.35 + 0.4 * streak, smoothstep(0.3, 0.9, t)) * smoothstep(0.0, 0.02, t) * mix(1.0, 0.65, t);
          diffuseColor.rgb *= mix(vec3(0.86, 0.9, 0.94), vec3(1.0), streak); diffuseColor.a *= a; }`);
    };
    ribbon.forceSinglePass = true; // (both faces in one draw: the water has no back to sort)
    ribbon.customProgramCacheKey = () => 'waterfall1';
    g.computeBoundingSphere(); this.ribbon = new THREE.Mesh(g, ribbon); this.ribbon.renderOrder = 2; this.group.add(this.ribbon);
    // mist: 3 puffs a fall round its foot, camera-facing quads
    const q = new THREE.InstancedBufferGeometry(); q.setIndex([0, 1, 2, 0, 2, 3]); q.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    const M = new Float32Array(n * 3 * 4);
    this.falls.forEach((f, i) => { const R = Math.min(90, 18 + f.drop * 0.12); for (let k = 0; k < 3; k++) { const a = i * 2.1 + k * 2.09, o = R * 0.35; M.set([f.foot[0] + Math.cos(a) * o + f.dir[0] * R * 0.2, f.foot[1] + R * (0.35 + 0.2 * k), f.foot[2] + Math.sin(a) * o + f.dir[1] * R * 0.2, R * (1 - 0.15 * k) + k * 0.001], (i * 3 + k) * 4); } });
    q.setAttribute('aPuff', new THREE.InstancedBufferAttribute(M, 4)); q.instanceCount = this.falls.length * 3;
    const mist = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, fog: true });
    mist.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = FOG.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aPuff; varying vec3 vMs;')
        .replace('#include <begin_vertex>', `
        vec3 toC = normalize(cameraPosition - aPuff.xyz), rx = normalize(cross(vec3(0.0, 1.0, 0.0), toC) + vec3(1e-4, 0.0, 0.0)), ry = cross(toC, rx);
        float R = aPuff.w;
        vec3 transformed = aPuff.xyz + (rx * position.x + ry * position.y) * R + toC * R * 0.3; // (drawn a little toward the camera: the ground behind cuts it less)
        vMs = vec3(position.xy, float(gl_InstanceID) * 1.7);`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        uniform float uTime; varying vec3 vMs;
        ${NOISE_GLSL}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        { float r = length(vMs.xy), n = wfN(vMs.xy * 2.5 + vec2(vMs.z, uTime * 0.25)) * 0.6 + wfN(vMs.xy * 5.0 - vec2(uTime * 0.4, vMs.z)) * 0.4;
          diffuseColor.a *= (1.0 - smoothstep(0.15, 1.0, r)) * (0.3 + 0.6 * n) * 0.7; }`);
    };
    mist.customProgramCacheKey = () => 'waterfallMist1';
    this.mist = new THREE.Mesh(q, mist); this.mist.frustumCulled = false; this.mist.renderOrder = 3; this.group.add(this.mist);
    this.ribbon.visible = this.mist.visible = this.falls.length > 0;
  }
  // the water's brightness from the light it's in (unlit materials): w's sun and sky
  update(w) {
    const s = w.sun, hm = w.hemi; if (!s || !hm) return;
    const L = 0.2126, G = 0.7152, Bl = 0.0722;
    const sky = (hm.color.r * L + hm.color.g * G + hm.color.b * Bl) * hm.intensity, sun = (s.color.r * L + s.color.g * G + s.color.b * Bl) * s.intensity * Math.max(w.sunDir?.y ?? 1, 0);
    const k = Math.min(1, Math.max(0.05, (sky * 1.5 + sun) / 4.5));
    for (const m of [this.ribbon.material, this.mist.material]) m.color.setRGB(0.88 * k, 0.92 * k, 0.96 * k);
  }
  dispose() { this.ribbon.geometry.dispose(); this.mist.geometry.dispose(); this.ribbon.material.dispose(); this.mist.material.dispose(); this.group.removeFromParent(); }
}

// the World's waterfalls for its place, or null
export function makeWaterfalls(w) { const f = placeLook(w.loc.id).falls; return f && f.length ? new Waterfalls(w, f) : null; }
