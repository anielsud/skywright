// Farmland's look for the terrain shader (fieldGLSL: crisp parcels, furrows, mowing stripes, hedgerows), drawn where
// the baked normal map's alpha marks farmland. The procedural places' land cover that marked it (and its JS twins of
// these hashes) went with them: at the real places nothing is marked (World.bakeMaps writes 0), so the branch is idle.
import * as THREE from 'three';


// Crop palettes (sRGB hex), by location: [weight, colour A, colour B, kind] kind: 0 plain, 1 ploughed furrows, 2 mown stripes, 3 crop rows
const CROPS = {
  alpine: [[0.26, 0x5d7f35, 0x557a30, 0], [0.22, 0x7f9444, 0x6f883c, 2], [0.13, 0x4f7a2a, 0x46702a, 3], [0.12, 0xb59a52, 0xa48a48, 3], [0.12, 0x6a5038, 0x5a4430, 1], [0.04, 0xc9b43a, 0xbba636, 3], [0.11, 0x8a8a52, 0x7c7c4a, 2]],
  islands: [[0.35, 0x5f9636, 0x558a30, 3], [0.2, 0x4e7f2e, 0x46762a, 0], [0.2, 0x2f6a2a, 0x2a6026, 3], [0.15, 0x7a4a30, 0x6a4028, 1], [0.1, 0x8aa048, 0x7a9040, 2]],
  canyon: [[0.45, 0x6a8a36, 0x5e7e30, 3], [0.25, 0x8a6040, 0x7a5436, 1], [0.15, 0xa08a58, 0x92804f, 2], [0.15, 0x7f9a40, 0x728c3a, 3]],
};
export const cropsFor = (id) => CROPS[id] || CROPS.alpine;


// GLSL twin of hash3 / parcel, plus the shading of one field (crisp edges, furrows, mowing stripes, hedgerows)
export function fieldGLSL(id) {
  const crops = cropsFor(id), tot = crops.reduce((s, c) => s + c[0], 0);
  // the bake writes Color(hex) values as bytes that the GPU then decodes as sRGB: do the same here so both agree
  const lin = (hex) => { const c = new THREE.Color(hex).convertSRGBToLinear(); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
  let acc = 0, pick = '';
  crops.forEach(([w, A, B, kind], i) => {
    acc += w / tot;
    pick += `${i ? 'else ' : ''}if (t < ${i === crops.length - 1 ? '2.0' : acc.toFixed(4)}) { ca = ${lin(A)}; cb = ${lin(B)}; kind = ${kind}; }\n`;
  });
  return /* glsl */`
  float hash3(int i, int j, int k) {
    uint h = (uint(i) * 0x27d4eb2du) ^ (uint(j) * 0x165667b1u) ^ (uint(k) * 0x9e3779b1u);
    h = (h ^ (h >> 15u)) * 0x85ebca6bu; h = (h ^ (h >> 13u)) * 0xc2b2ae35u; h ^= h >> 16u;
    return float(h) / 4294967296.0;
  }
  // returns field hash, crop hash, edge distance, u, v in f, hedge hash in g
  void parcel(vec2 p, out vec4 f, out vec2 g) {
    float wx = p.x + 70.0 * sin(p.y / 530.0), wz = p.y + 70.0 * sin(p.x / 470.0);
    int rx = int(floor(wx / 1200.0)), rz = int(floor(wz / 1200.0));
    float a = hash3(rx, rz, 1) * 3.14159265, ca = cos(a), sa = sin(a);
    float u = wx * ca + wz * sa, v = -wx * sa + wz * ca;
    float W = 60.0 + hash3(rx, rz, 2) * 90.0; int si = int(floor(u / W));
    float L = 110.0 + hash3(si, rx * 7 + rz, 3) * 280.0, off = hash3(si, rz, 4) * L; int li = int(floor((v + off) / L));
    float du = min(u - float(si) * W, float(si + 1) * W - u), dv = min(v + off - float(li) * L, float(li + 1) * L - v - off);
    float er = min(min(wx - float(rx) * 1200.0, float(rx + 1) * 1200.0 - wx), min(wz - float(rz) * 1200.0, float(rz + 1) * 1200.0 - wz));
    f = vec4(hash3(si, li, rx * 131 + rz * 17), hash3(li, si, 77 + rx - rz * 3), min(min(du, dv), er), u);
    g = vec2(v, hash3(si, li, 5));
  }
  // farm: farmland mask (0..1), base: the baked albedo (linear). Returns the field colour, or base outside fields.
  vec3 fieldShade(vec2 p, float farm, vec3 base, float dist, out float isField) {
    isField = 0.0;
    if (farm < 0.02 || dist > 9000.0) return base;
    vec4 f; vec2 g; parcel(p, f, g);
    if (f.x > farm * 1.25 - 0.1) return base; // fields drop out one by one towards the edge of the farmland
    float t = f.y; vec3 ca = vec3(0.0), cb = vec3(0.0); int kind = 0;
    ${pick}
    vec3 c = mix(mix(ca, cb, fract(f.x * 7.31)), base, 0.2); // a little of the local ground tone
    float px = max(fwidth(f.w), fwidth(g.x)); // metres per pixel
    if (kind == 1) c *= 1.0 + 0.16 * sin(f.w * 2.6) * (1.0 - smoothstep(0.4, 1.2, px)); // furrows
    else if (kind == 2) c *= 1.0 + 0.09 * sign(sin(f.w * 0.27)) * (1.0 - smoothstep(4.0, 9.0, px)); // mowing stripes
    else if (kind == 3) c *= 1.0 + 0.07 * sin(f.w * 7.0) * (1.0 - smoothstep(0.2, 0.5, px)); // crop rows
    // field edges: hedgerow (dark), grass margin or farm track (pale)
    float e = f.z, hedge = g.y;
    vec3 edgeCol = hedge < 0.45 ? base * vec3(0.55, 0.7, 0.5) : hedge < 0.8 ? base * 1.05 : vec3(0.36, 0.31, 0.24);
    float ew = hedge < 0.45 ? 3.5 : hedge < 0.8 ? 1.5 : 2.5;
    float k = 1.0 - smoothstep(ew - px * 0.7, ew + px * 0.7, e);
    c = mix(c, edgeCol, k * (1.0 - smoothstep(6.0, 14.0, px) * 0.6));
    isField = 1.0;
    return mix(c, base, smoothstep(0.02, 0.0, farm));
  }`;
}

