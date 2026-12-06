// One draw per person (#474). crew.js builds each figure as a skinned mesh per material slot over one skeleton:
// fabric, skin, paint, rubber, hair, metal and glass. Each is a draw of its own (the player's plane in the chase view:
// 6 crew draws on 3 programs, every frame). Here, after the figure is built, the opaque slots that differ only by the
// numbers of their material (roughness, metalness, sheen, clearcoat, specular and reflection strength, and which
// procedural bump crew.js picks by its uCrewK uniform) become one skinned mesh over the same skeleton, those numbers
// per vertex (constant over each piece: flat varyings), drawn with the fabric's program: crew.js's own shader with its
// uniforms read from the vertex instead. Glass (iridescent visors) and the transparent slots stay as they were.
// Kept apart from crew.js: that file's hash versions the solved postures (deploy.yml SOLVER) and nothing here changes a
// pose. The merged geometry is new (freed with the flight: main.js collectGpu); the pieces' are crew.js's shared cache.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/addons/BufferGeometryUtils.js';
import { crewLodGeos, crewLodSet } from './crewLod.js';

const KINDS = new Set(['crew_fabric', 'crew_skin', 'crew_paint', 'crew_rubber', 'crew_hair', 'crew_metal']);
const NONE = 99; // (a kind no bump branch takes: metal)
// the uCrewK a material's own hook would set (its kind's bump), found by running the hook chain on an empty shader
function kindOf(m) {
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <normal_fragment_maps>\n#include <color_fragment>\n#include <emissivemap_fragment>\n#include <lights_physical_fragment>' };
  try { m.onBeforeCompile(sh, null); } catch { return NONE; }
  return sh.uniforms.uCrewK ? sh.uniforms.uCrewK.value : NONE;
}
// per-vertex material: A (roughness, metalness, specular intensity, reflection strength), S (sheen colour x sheen,
// sheen roughness), C (clearcoat, clearcoat roughness, kind)
function fields(m) {
  const sheen = m.sheen > 0 ? m.sheen : 0, sc = m.sheenColor || new THREE.Color(0, 0, 0);
  return { A: [m.roughness, m.metalness, m.specularIntensity ?? 1, m.envMapIntensity ?? 1], S: [sc.r * sheen, sc.g * sheen, sc.b * sheen, m.sheenRoughness ?? 1], C: [m.clearcoat || 0, m.clearcoatRoughness ?? 0, kindOf(m), 0] };
}
const VS_HEAD = 'attribute vec4 crewA; attribute vec4 crewS; attribute vec4 crewC; flat varying vec4 vCrewA; flat varying vec4 vCrewS; flat varying vec4 vCrewC;';
const FS_HEAD = 'flat varying vec4 vCrewA; flat varying vec4 vCrewS; flat varying vec4 vCrewC;';
// the merged material: the fabric's (with every wrapper the plane gave it: heat, cabin light) reading its numbers per vertex
const made = new WeakMap();
function mergedMaterial(base) {
  let m = made.get(base); if (m) return m;
  m = base.clone(); m.name = 'crew_merged';
  m.envMapIntensity = 1; m.sheen = Math.max(base.sheen, 1e-4); m.clearcoat = Math.max(base.clearcoat, 1e-4); // (both on: the per-vertex numbers say how much)
  const prev = base.onBeforeCompile, key = base.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VS_HEAD)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCrewA = crewA; vCrewS = crewS; vCrewC = crewC;');
    let fs = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FS_HEAD);
    fs = fs.replace(/uniform\s+float\s+uCrewK\s*;/, '#define uCrewK vCrewC.z'); // (crew.js's bump and skin tint pick by kind: now the vertex's)
    fs = fs.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vCrewA.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vCrewA.y;')
      .replace('#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment.replace(/\benvMapIntensity\b/g, '(envMapIntensity * vCrewA.w)'))
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef IOR
          material.specularF90 = mix(vCrewA.z, 1.0, metalnessFactor);
          material.specularColor = mix(min(pow2((material.ior - 1.0) / (material.ior + 1.0)), 1.0) * vec3(vCrewA.z), diffuseColor.rgb, metalnessFactor);
        #endif
        #ifdef USE_SHEEN
          material.sheenColor = vCrewS.rgb; material.sheenRoughness = clamp(vCrewS.a, 0.07, 1.0);
        #endif
        #ifdef USE_CLEARCOAT
          material.clearcoat = vCrewC.x; material.clearcoatRoughness = vCrewC.y;
        #endif`);
    sh.fragmentShader = fs;
  };
  m.customProgramCacheKey = () => key + '|crewpv';
  made.set(base, m); return m;
}
const sig = (g) => Object.keys(g.attributes).sort().map((k) => { const a = g.attributes[k]; return k + a.itemSize + a.array.constructor.name + (a.normalized ? 'n' : ''); }).join(',') + (g.index ? '|i' : '|-');
// Every figure under root: its mergeable slots into one skinned mesh. lod: the vehicle's DetailLOD (planeDetail.js),
// whose near items get the merged mesh in the pieces' place. Before crewDetail (its levels are made of the merged mesh).
// Returns the draws saved.
export function mergeCrew(root, lod) {
  const figs = []; root.traverse((o) => { if (o.userData.crewRig) figs.push(o); });
  let saved = 0;
  for (const f of figs) {
    const ps = f.children.filter((m) => m.isSkinnedMesh && m.userData.crew && !Array.isArray(m.material) && KINDS.has(m.material.name) && !m.material.transparent && m.renderOrder === 0 && m.geometry.index);
    if (ps.length < 2) continue;
    const s0 = sig(ps[0].geometry), sk = ps[0].skeleton, base = ps.find((m) => m.material.name === 'crew_fabric')?.material;
    if (!base || ps.some((m) => sig(m.geometry) !== s0 || m.skeleton !== sk || !m.bindMatrix.equals(ps[0].bindMatrix) || m.material.vertexColors !== base.vertexColors || m.material.side !== base.side)) continue;
    const geos = ps.map((m) => {
      const g = m.geometry.clone(), n = g.attributes.position.count, F = fields(m.material);
      for (const [k, v] of [['crewA', F.A], ['crewS', F.S], ['crewC', F.C]]) { const a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set(v, i * 4); g.setAttribute(k, new THREE.BufferAttribute(a, 4)); }
      return g;
    });
    const g = mergeGeometries(geos); for (const x of geos) x.dispose();
    if (!g) continue;
    const m = new THREE.SkinnedMesh(g, mergedMaterial(base));
    for (const k of ['near', 'crew', 'cosmetic', 'cabinLit']) if (k in ps[0].userData) m.userData[k] = ps[0].userData[k]; m.castShadow = ps.some((p) => p.castShadow); m.receiveShadow = true; m.frustumCulled = false; m.visible = ps[0].visible;
    f.add(m); m.bind(sk, ps[0].bindMatrix);
    m.userData.crewParts = ps; // (the pieces it replaced: a same-frame A/B puts them back)
    // (its detail levels: each piece's own, crewLod.js, side by side over the merged vertices)
    const L = ps.map((p) => crewLodGeos(p)), lv = [g];
    for (let k = 1; k < L[0].length; k++) {
      let n = 0; for (const l of L) n += l[k].index.count;
      const ix = new Uint32Array(n); let o = 0, base = 0;
      L.forEach((l, i) => { const a = l[k].index.array; for (let q = 0; q < a.length; q++) ix[o + q] = a[q] + base; o += a.length; base += ps[i].geometry.attributes.position.count; });
      const lg = new THREE.BufferGeometry(); for (const a of Object.keys(g.attributes)) lg.setAttribute(a, g.attributes[a]);
      lg.setIndex(new THREE.BufferAttribute(g.attributes.position.count > 65535 ? ix : Uint16Array.from(ix), 1)); lv.push(lg);
    }
    crewLodSet(m, lv);
    for (const p of ps) p.removeFromParent();
    if (lod) { lod.items = lod.items.filter((x) => !ps.includes(x)); lod.items.push(m); }
    saved += ps.length - 1;
  }
  return saved;
}
