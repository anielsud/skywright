// Aircraft-only materials: panelled paint skins, canopy glass, decals, nav/strobe lights, tyres.
// Panel detail lives on uv1, which revolve()/loft() fill in real metres (u = part-local Z, v = around/span);
// the skin shader rescales uv1 by the mesh's own scale so panel lines stay the same size when a part is resized.
import * as THREE from 'three';
import { picture, swatches } from './pictures.js';
import { FOG } from './shaders.js';
import { setLook } from './matLook.js';

const cache = new Map();
function cached(key, make) { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); }

// The skin's detail (R: seams' and rivets' height and shade, G: roughness, B: wear): a tile of SKIN_TILE metres
export const SKIN_TILE = 2.4;
const skinDetailTexture = () => cached('skinTex', () => {
  const t = picture('skin', { repeat: [1 / SKIN_TILE, 1 / SKIN_TILE], anisotropy: 4 }); t.channel = 1;
  t.offset.set(0.45 / SKIN_TILE, 0.9 / SKIN_TILE); // uv1 = (0,0) (small primitives) lands on clean panel, away from seams
  return t;
});

// The panelled skin (matLook.js): uv1 is in metres of the unscaled part, scaled by the mesh's world scale along part Z (u)
// and X (v). Weathering (userData.grime 0..1, 0.32 without): dirt on surfaces facing down and in the panel seams, rain and
// oil streaks down the sides (world space: they follow gravity whatever the part's orientation), less gloss.
const SKIN = { skin: true, share: 'skin' };

// Cabin windows for airliner tubes: channel-0 lathe UVs (u along the body 0..1, v around: 0 top, 0.25 right, 0.75 left).
export const windowTexture = (count) => cached('win' + count, () => picture(`windows-${count}`, { srgb: true, anisotropy: 4 })); // (a new count: add it to pictures.js and tools/bake/pictures/plane.js)

// ---- lights: one shared clock / night factor for every nav light, strobe and beacon ----
export const PLANE_FX = { navTime: { value: 0 }, navNight: { value: 0 } };
// Night is read from the scene the light is drawn in: the world dims environmentIntensity after sunset (0.25 at night),
// the hangar sits at 0.85, so no flight code has to drive it.
export function tickFx(renderer, scene) {
  PLANE_FX.navTime.value = performance.now() / 1000;
  const e = scene?.environmentIntensity ?? 1;
  PLANE_FX.navNight.value = 1 - THREE.MathUtils.smoothstep(e, 0.32, 0.6);
}
// One material for every plane light; the kind comes from the geometry (uv.x = 0 wingtip, 1 beacon, 2 landing lens),
// so all lights on a plane share one material (and one merged mesh on parked planes).
export function lightGeometry(geo, mode) {
  const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, mode, 0);
  return geo;
}
function lightMat() {
  return cached('light', () => {
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true, transparent: true }); // transparent: drawn after the skin and never a shadow caster
    setLook(m, 'planeLight', [FOG, PLANE_FX], { nav: true });
    m.onBeforeRender = tickFx;
    return m;
  });
}


function regTexture(text, dark) {
  return cached('regTex' + text + dark, () => {
    const w = 1024, h = 256, c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.font = 'bold 200px "Arial Narrow", Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const tw = g.measureText(text).width, k = Math.min(1, (w * 0.94) / tw);
    g.save(); g.translate(w / 2, h / 2 + 8); g.scale(k, 1);
    g.fillStyle = dark ? '#1c2129' : '#f4f4f0'; g.fillText(text, 0, 0); g.restore();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  });
}
const roundelTexture = () => cached('roundelTex', () => picture('roundel', { srgb: true, anisotropy: 4 }));
const decalMat = (key, map) => cached(key, () => {
  const m = new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.35, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  setLook(m, 'decal', [FOG], { decal: true, share: 'decal' }); 
  return m;
});

const lum = (hex) => { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };

// TorusGeometry: u runs around the wheel, v around the tube (v = 0/1 is the tread). R = bump, G = roughness.
const tyreTexture = () => cached('tyreTex', () => picture('tyre'));

export const PM = {
  // Painted, panelled skin for bodies, wings, tails, cowlings and nacelles (meshes from revolve()/loft() only).
  skin(color, windows = 0) {
    return cached('skin' + color + 'w' + windows, () => {
      const t = skinDetailTexture();
      const m = new THREE.MeshPhysicalMaterial({
        color, metalness: 0.0, roughness: 0.42, clearcoat: 0.85, clearcoatRoughness: 0.1,
        bumpMap: t, bumpScale: 2.2, roughnessMap: t, aoMap: t, aoMapIntensity: 1,
      });
      if (windows) m.map = windowTexture(windows);
      setLook(m, 'skin', [FOG], SKIN);
      return m;
    });
  },
  // Car paint: the same skin program (so liveries paint it) over a clean, seamless texture: no aircraft panel grid or
  // rivet rows on a buggy tub or a pickup body (their shut lines are modelled), deeper gloss.
  carPaint(color, finish = 'gloss') {
    return cached('carPaint' + color + finish, () => {
      const t = cached('carTex', () => {
        const tx = swatches([[255, 190, 0]]); tx.channel = 1; return tx;
      });
      const satin = finish === 'satin', m = new THREE.MeshPhysicalMaterial({ color, metalness: satin ? 0 : 0.1, roughness: satin ? 0.52 : 0.38, clearcoat: satin ? 0.2 : 1, clearcoatRoughness: satin ? 0.45 : 0.05, sheen: satin ? 0.3 : 0, sheenRoughness: 0.6, bumpMap: t, bumpScale: 0, roughnessMap: t, aoMap: t, aoMapIntensity: 1 });
      setLook(m, 'skin', [FOG], SKIN); m.userData.grime = 0.75; // ground vehicles live in the dust
      return m;
    });
  },
  // Canopy glass: faint tint where you look straight through, mirror-like at grazing angles (premultiplied
  // blending, so environment reflections add on top instead of being faded by the low opacity).
  canopy: (tint = 0x2c3c4a) => cached('canopy' + tint, () => {
    const m = new THREE.MeshPhysicalMaterial({ color: tint, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.16, clearcoat: 1, clearcoatRoughness: 0.02,
      envMapIntensity: 1.4, side: THREE.DoubleSide, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, userData: { glassLow: true } }); // (one pass at Low in flight: materials.js GLASS)
    setLook(m, 'canopy', [FOG], { canopy: true, share: 'canopy' });
    return m;
  }),
  // Airliner windscreen / dark glazing: opaque, glossy, reflective.
  windscreen: () => cached('wscreen', () => new THREE.MeshPhysicalMaterial({ color: 0x0c1218, metalness: 0.2, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.5 })),
  tyre: () => cached('tyre', () => { const t = tyreTexture(); return new THREE.MeshStandardMaterial({ color: 0x1b1b1c, metalness: 0, roughness: 0.92, roughnessMap: t, bumpMap: t, bumpScale: 2 }); }),
  seat: () => cached('seat', () => new THREE.MeshStandardMaterial({ color: 0x24262a, metalness: 0, roughness: 0.85 })),
  // registration letters (dark on light paint, light on dark paint) and wing roundels
  reg: (text, paint) => { const dark = lum(paint) > 0.35; return decalMat('reg' + text + dark, regTexture(text, dark)); },
  roundel: () => decalMat('roundel', roundelTexture()),
  // wingtip position lights (green right / red left, from the mirror sign, with strobe), fin beacon, landing-light lens; see lightGeometry()
  light: lightMat,
  // bare and treated metals for fittings, lips, nozzles and blades
  metal: (kind = 'brushed') => cached('metal' + kind, () => {
    const o = { brushed: [0xb9bdc3, 0.9, 0.38], polished: [0xd8dbe0, 1, 0.12], hot: [0x5a4a3e, 0.85, 0.42], titanium: [0x7d828a, 0.9, 0.45], anodised: [0x9c8c4e, 0.75, 0.35] }[kind];
    return new THREE.MeshStandardMaterial({ color: o[0], metalness: o[1], roughness: o[2], roughnessMap: brushedTexture() });
  }),
  // propeller blades: matt black with yellow tips from a two-texel map (blade uv.x = 0.25, tip 0.75)
  blade: () => cached('blade', () => {
    const t = swatches([[0x22, 0x23, 0x26], [0xf2, 0xc3, 0]], true);
    return new THREE.MeshStandardMaterial({ map: t, metalness: 0.35, roughness: 0.5 });
  }),
  // inside walls of ducts and liners, seen from either side (intake liners, nozzle sleeves, afterburner petals): metal, lit
  // correctly from the inside (three flips the normal on back faces)
  duct: (c = 0x8e9399, kind = 'matte') => cached('duct' + c + kind, () => new THREE.MeshStandardMaterial({ color: c, metalness: kind === 'hot' ? 0.85 : 0.55, roughness: kind === 'hot' ? 0.42 : 0.6, side: THREE.DoubleSide, ...(kind === 'hot' ? { roughnessMap: brushedTexture() } : {}) })),
  // inside of exhaust pipes and stacks: sooty, dull
  exhaust: () => cached('exhaust', () => new THREE.MeshStandardMaterial({ color: 0x0d0c0b, metalness: 0, roughness: 1 })),
  // instrument faces (planar UVs 0..1)
  dial: () => cached('dial', () => new THREE.MeshBasicMaterial({ map: dialTexture() })),
  // decals draped on the skin (0..1 UVs): soot streaks behind exhausts, walkways, worn leading edges, wheel wells
  soot: () => cached('soot', () => decalish({ color: 0x15120f, roughness: 1, alphaMap: sootTexture() })),
  walkway: () => cached('walk', () => decalish({ map: walkwayTexture(), roughness: 0.9 })),
  wear: () => cached('wear', () => decalish({ color: 0xb4b8be, metalness: 0.85, roughness: 0.35, alphaMap: wearTexture() })),
  formation: () => cached('formation', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 0.5, 0.26) })),
  bay: () => cached('bay', () => decalish({ color: 0x0b0c0d, roughness: 1, transparent: false })),
};

function decalish(o) {
  return new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, ...o });
}
// Brushed-metal roughness streaks (G channel), planar or cylinder UVs.
const brushedTexture = () => cached('brushedTex', () => picture('brushed', { repeat: [1, 1] }));
const dialTexture = () => cached('dialTex', () => picture('dial', { srgb: true })); // (the needle is geometry: partDetail.openCockpitBuild, liveDisplays.js)
// u = along the streak (0 at the exhaust), v = across (0..1). alphaMap reads G.
const sootTexture = () => cached('sootTex', () => picture('soot'));
const walkwayTexture = () => cached('walkTex', () => picture('walkway', { srgb: true, anisotropy: 4 }));
// Leading-edge erosion: solid along the edge (u = 0.5), breaking up into chips towards both borders.
const wearTexture = () => cached('wearTex', () => { const t = picture('wear'); t.wrapS = THREE.RepeatWrapping; return t; });
