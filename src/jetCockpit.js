// The pictures of the jet cockpits (the fighter's and the tandem canopy's): panels, screens, dials and legends on one
// canvas atlas and one material, by name for the models (partModels.js). What is built with them: tools/models/parts/jet.mjs.
import * as THREE from 'three';
import { named } from './named.js';
import { picture } from './pictures.js';
import { FINISH, finish } from './materialMerge.js';

// cockpit paint (matt, a little sheen)
// Cockpit paint (consoles, panel bodies, seat frames, cushions) is a solid swatch of the atlas: the furniture shares the
// panels' material, one draw call. jetPaint(c) names a swatch; a bag wrapped by paintBag puts geometry added with it on
// the atlas at that swatch.
// Each swatch has a surface (cls): 0 painted metal / plastic (powder-coat grain), 0.5 the anti-glare coaming (a coarse
// matt texture), 1 fabric (cushions, webbing: a weave, quilting seams and stitching). The atlas material's shader
// (panelMat) draws the grain, roughness and bump from the part-space position, so nothing needs UVs.
// (0x5f6367: the F-16's tub, consoles and panel, FS 36231 dark gull grey, checked against museum photos; 0x55585c the
// same in the sidewall linings; 0x85898e it worn bright)
export const SWATCHES = [0x2c3035, 0x222428, 0x3a3e44, 0x596067, 0x141518, 0x2a2c30, 0x55594c, 0x24262a, 0x4f5440, 0x16171a, 0x5d6168, 0x2f6b34, 0xd8b21c, 0x5f6367, 0x55585c, 0x85898e];

// ---------- the atlas ----------
export const S = 1024, SH = 1152; // (wide x tall: the bottom 128 rows hold the F-16 panel's grey side wings)
export const CELLS = {
  mfdA: [0, 0, 256, 256], mfdB: [256, 0, 256, 256], ufc: [768, 0, 256, 160], warn: [768, 160, 256, 80], // (swatches in 768..1024 x 240..256)
  sr71: [0, 256, 512, 448], rso: [512, 256, 512, 384], gauges: [512, 640, 256, 192], wingL: [768, 640, 256, 192],
  ped: [512, 0, 96, 256], pedT: [512, 0, 96, 158], aux: [608, 0, 160, 112], aux2: [608, 112, 160, 112], aoa: [608, 224, 64, 32], nws: [672, 224, 64, 32], // (the F-16's centre pedestal, its knee panels, the glare shield's indexers)
  sw0: [0, 704, 256, 160], sw1: [256, 704, 256, 160], sw2: [0, 864, 256, 160], sw3: [256, 864, 256, 160], sw4: [512, 832, 256, 192], sw5: [768, 832, 256, 192],
  wingFL: [0, 1024, 171, 128], wingFR: [171, 1024, 171, 128], // (the F-16 panel's side wings: grey faces, the threat scope; the engine gauges)
};
// round instruments on the big panels, cell-normalised (u, v; r a fraction of the cell's width): drawn into the atlas,
// and their bezels built where they are
export const DIALS = {
  sr71: [{ u: 0.5, v: 0.3, r: 0.1, k: 'adi' }, { u: 0.5, v: 0.66, r: 0.095, k: 'hsi', live: 1 }, { u: 0.21, v: 0.38, r: 0.075, live: 1 }, { u: 0.21, v: 0.62, r: 0.075, live: 1 }, { u: 0.21, v: 0.85, r: 0.058 },
    { u: 0.07, v: 0.3, r: 0.045 }, { u: 0.07, v: 0.5, r: 0.045 }, { u: 0.07, v: 0.7, r: 0.045 }, { u: 0.07, v: 0.88, r: 0.04 }, { u: 0.34, v: 0.86, r: 0.045 },
    { u: 0.79, v: 0.2, r: 0.06 }, { u: 0.79, v: 0.42, r: 0.06 }, { u: 0.79, v: 0.64, r: 0.06 }, { u: 0.79, v: 0.86, r: 0.055 }, { u: 0.66, v: 0.86, r: 0.045 },
    { u: 0.93, v: 0.2, r: 0.045 }, { u: 0.93, v: 0.38, r: 0.045 }, { u: 0.93, v: 0.56, r: 0.045 }, { u: 0.93, v: 0.74, r: 0.045 }, { u: 0.66, v: 0.36, r: 0.042 }],
  rso: [{ u: 0.5, v: 0.56, r: 0.15, k: 'scope' }, { u: 0.12, v: 0.32, r: 0.055 }, { u: 0.12, v: 0.56, r: 0.055 }, { u: 0.12, v: 0.8, r: 0.055 }, { u: 0.26, v: 0.38, r: 0.05 },
    { u: 0.26, v: 0.66, r: 0.05 }, { u: 0.88, v: 0.32, r: 0.055 }, { u: 0.88, v: 0.56, r: 0.055 }, { u: 0.88, v: 0.8, r: 0.055 }, { u: 0.74, v: 0.38, r: 0.05 }, { u: 0.74, v: 0.66, r: 0.05 }],
  gauges: [{ u: 0.5, v: 0.42, r: 0.17, k: 'adi' }, { u: 0.16, v: 0.32, r: 0.12, live: 1 }, { u: 0.84, v: 0.32, r: 0.12, live: 1 }, { u: 0.16, v: 0.78, r: 0.09 }, { u: 0.84, v: 0.78, r: 0.09 }, { u: 0.5, v: 0.86, r: 0.08, k: 'hsi', live: 1 }],
  wingFL: [{ u: 0.3, v: 0.36, r: 0.19, k: 'scope' }], // (the threat warning's azimuth scope)
  wingFR: [{ u: 0.19, v: 0.3, r: 0.135 }, { u: 0.5, v: 0.3, r: 0.135 }, { u: 0.81, v: 0.3, r: 0.135 }, { u: 0.19, v: 0.73, r: 0.135 }, { u: 0.5, v: 0.73, r: 0.135 }, { u: 0.81, v: 0.73, r: 0.135 }], // (fuel flow, oil, nozzle, rpm, FTIT, hydraulics)
};
export const rnd = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
export const LEGENDS = ['NAV', 'TACAN', 'ILS', 'FUEL', 'ECM', 'IFF', 'UHF', 'VHF', 'OXY', 'ANTI ICE', 'PROBE', 'LIGHTS', 'MASTER', 'ARM', 'SAFE', 'GEN', 'BATT', 'INS', 'RADAR', 'HOOK', 'AUX', 'TRIM', 'PITOT', 'EPU', 'ENG', 'FLCS', 'AIR', 'TEMP', 'VOL', 'MODE', 'CHAFF', 'FLARE'];
// A switch panel's items (cell-normalised: u across, v down): two or three sub-panels, each a row of knobs, toggles and
// buttons with their legends. The same layout draws the picture and places the knobs and toggles on it.
function layout(name) {
  const [, , w, h] = CELLS[name], r = rnd(name.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 99991 + 1), items = [], subs = [];
  const n = h / w > 0.7 ? 3 : 2; let v0 = 0;
  for (let i = 0; i < n; i++) {
    const v1 = i === n - 1 ? 1 : v0 + (0.8 + r() * 0.4) / n, k = 2 + Math.floor(r() * 3); subs.push([v0, v1]);
    for (let j = 0; j < k; j++) {
      const t = r(), kind = t < 0.42 ? 'knob' : t < 0.8 ? 'tog' : 'btn';
      items.push({ kind, u: (j + 0.5) / k + (r() - 0.5) * 0.06, v: v0 + (v1 - v0) * 0.6, r: kind === 'knob' ? 0.045 + r() * 0.03 : 0.03, label: LEGENDS[Math.floor(r() * LEGENDS.length)], guard: kind === 'tog' && r() < 0.18 });
    }
    v0 = v1;
  }
  return { items, subs };
}
const LAYOUTS = new Map(); export const layoutOf = (name) => { if (!LAYOUTS.has(name)) LAYOUTS.set(name, layout(name)); return LAYOUTS.get(name); };

// The surface shader: the atlas picture times a grain from the part-space position (colour and roughness), the baked
// occlusion (uv1.x: darker diffuse and reflections), and a bump: fine grain on paint, a weave with quilting seams and
// stitches on fabric (uv1.y = 1), a coarse matt texture on the coaming (0.5); faded out where it would alias.
export const panelMat = named('jet.panelMat', () => {
  const m = new THREE.MeshStandardMaterial({ map: picture('jet-colour', { srgb: true, anisotropy: 4 }), emissiveMap: picture('jet-glow', { srgb: true, anisotropy: 4 }), emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 1, roughnessMap: picture('jet-rough', { anisotropy: 4 }), metalness: 0.1 });
  return finish(m, FINISH.JET);
});
// (the HUD's symbology: liveHud.js)

// the combiner: clear glass plates with the faintest green-gold cast (as the F-16's: you see the symbology, hardly the glass)
export const combinerMat = named('jet.combinerMat', () => new THREE.MeshBasicMaterial({ color: 0x3a4422, transparent: true, opacity: 0.06, depthWrite: false, side: THREE.DoubleSide, fog: false })); // (barely there: the faintest green-gold dimming, as a real combiner's coating; a lit glass material mirrored the bright sky over the whole plate, and a light tint lifted a dark sea behind it)

// ---------- small geometry ----------

// ---------- live instruments (liveDisplays.js) ----------

// ---------- the ejection seat ----------

// ---------- the fighter's cockpit ----------

// ---------- the SR-71's two stations ----------
