// Liveries: paint schemes drawn over a vehicle's panelled skin (stripes, flames, sharkmouths, checkerboards, racing
// numbers, airline titles...). A design names one with design.livery = 'id'; applyLivery() (called at the end of
// kern/build/paint.h) swaps each painted-skin material for a livery variant of it.
//
// Every layer lives in VEHICLE space (metres, forward -Z, up +Y, right +X), so it paints straight across part
// boundaries, fillets and junction skins, whatever geometry the parts end up with. Each skin vertex gets its rest
// position in vehicle space (attribute livPos); the fragment shader evaluates the layers there. A layer only paints
// the parts its `on` list names (part ids, categories, or 'body' = fuselages, cockpits, nose and tail cones), so a
// stripe along the body doesn't spill onto a wing passing through the same space.
//
// Layer types (all take `on`, `color`, optional `alpha`, `absx` (mirror across the centreline: |x|) and `box`
// {min:[x,y,z], max:[x,y,z]} to clip):
//   band    : paint where dot(P, dir) + off is in [lo, hi]; with `period` the band repeats (stripes); `wave` (amplitude)
//             and `waveLen` make the edge wavy along Z.
//   checker : checkerboard of `color`/`color2`, `cell` metres, projected 'side' (z,y), 'top' (x,z), 'front' (x,y) or
//             'around' a body of revolution (z, angle × `radius`, axis at height `axisY`).
//   flames  : hot-rod flames licking back from z0 for len metres, centred on height yc, half-height h, n tongues.
//   decal   : a drawing from the livery's `art` (its stored picture) projected 'side', 'top' or 'front'; at = plane centre
//             (side: [z, y], top: [x, z], front: [x, y]), size = [w, h] in metres; text: true reads correctly
//             from both sides; glow: k makes the drawing self-lit (k × its colour, by its alpha): stars that shine.
// `finish` rules change the paint itself: { on, kind: 'matte' | 'satin' | 'deep' | 'metal' | 'chrome' }.
// `roundels: false` hides the wings' stock roundels (a scheme with markings of its own).
import * as THREE from 'three';
import { picture } from './pictures.js';

export const LIVERIES = {};
export const liveryOf = (design) => LIVERIES[design?.livery] || null;

const MAXL = 24;
const TYPE = { band: 1, checker: 2, flames: 3, decal: 4 };
const PROJ = { side: 0, top: 1, front: 2, around: 3 };

// ---------- shader ----------


// ---------- compiling a livery: layer table (float texture) + art atlas ----------
const lin = (hex) => new THREE.Color(hex); // working (linear) colour from an sRGB hex
let blankArt = null;
export function compile(id) {
  const def = LIVERIES[id];
  if (def._c) return def._c;
  const layers = def.layers.slice(0, MAXL), n = layers.length, buf = new Float32Array(6 * 4 * Math.max(1, n));
  const art = def.art ? artPlace(def.art) : null, rect = ([x, y, w, h]) => [x / art.W, 1 - (y + h) / art.H, (x + w) / art.W, 1 - y / art.H]; // (v from the bottom)
  layers.forEach((l, i) => {
    const o = i * 24, set = (k, a) => buf.set(a, o + k * 4), c = lin(l.color ?? 0xffffff);
    const proj = PROJ[l.proj || 'side'];
    set(0, [TYPE[l.type], (l.absx ? 1 : 0) | (l.text ? 2 : 0), l.type === 'band' ? (2 * Math.PI) / (l.waveLen || 1) : proj, l.type === 'band' ? l.wave || 0 : l.type === 'decal' ? l.glow || 0 : 0]);
    set(1, [c.r, c.g, c.b, l.alpha ?? 1]);
    if (l.type === 'band') { set(2, [...(l.dir || [0, 1, 0]), l.off || 0]); set(3, [l.lo ?? -1e6, l.hi ?? 1e6, l.period || 0, l.soft || 0]); }
    if (l.type === 'checker') { const c2 = lin(l.color2 ?? 0x111111); set(2, [l.cell || 0.3, ...(l.origin || [0, 0]), l.radius || 1]); set(3, [c2.r, c2.g, c2.b, l.axisY || 0]); }
    if (l.type === 'flames') { set(2, [l.z0, l.len, l.yc || 0, l.h]); set(3, [l.n || 5, l.seed || 1, 0, 0]); }
    if (l.type === 'decal') {
      const r = art?.at[l.art]; if (!r) throw new Error(`livery ${id}: no art ${l.art}`);
      set(2, [...l.at, ...l.size]); set(3, rect(r));
    }
    set(4, l.box?.min || [-1e6, -1e6, -1e6]); set(5, l.box?.max || [1e6, 1e6, 1e6]);
  });
  const data = new THREE.DataTexture(buf, 6, Math.max(1, n), THREE.RGBAFormat, THREE.FloatType);
  data.needsUpdate = true;
  if (!art && !blankArt) { blankArt = new THREE.DataTexture(new Uint8Array(4), 1, 1); blankArt.needsUpdate = true; }
  def._c = { data, art: art ? picture('livery-' + id, { srgb: true, anisotropy: 8 }) : blankArt, n, layers };
  return def._c;
}

// art: { key: [w, h] }: where each drawing lies in the scheme's picture, assets/pictures/livery-<id>.webp (shelves, 1024 wide): { W, H, at: { key: [x, y, w, h] } }
export function artPlace(items) {
  const W = 1024, pad = 6, at = {}; let x = pad, y = pad, rowH = 0;
  for (const [k, [w, h]] of Object.entries(items)) { if (x + w + pad > W) { x = pad; y += rowH + pad * 2; rowH = 0; } at[k] = [x, y, w, h]; x += w + pad * 2; rowH = Math.max(rowH, h); }
  return { W, H: Math.min(2048, 2 ** Math.ceil(Math.log2(y + rowH + pad))), at };
}

// ---------- what a finish is ----------
export const FINISH = {
  gloss: {}, satin: { roughness: 0.5, clearcoat: 0.45 }, matte: { roughness: 0.7, clearcoat: 0.08, clearcoatRoughness: 0.5 },
  metal: { metalness: 0.95, roughness: 0.3, clearcoat: 0.3 }, chrome: { metalness: 1, roughness: 0.12, clearcoat: 0.6 },
  deep: { roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.25, envMapIntensity: 0.5 }, // soft, dark: reflections don't grey out a black paint job
};
