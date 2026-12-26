// How the page described a vehicle's paints before kern/build/shop.h did (src/paints.js as it was): the suite paintk holds one beside the other.
// What a vehicle is painted with, as the compiled build has it (kern/build/paint.h): a paint is a number there, a record of what it is; here is what turns a
// paint's name into that record (the shops: materials.js, planeMaterials.js, named.js, and the kit below) and a picture's number into the picture.
import * as THREE from 'three';
import { put } from '../../../src/worksK.js';
import { M } from '../../../src/materials.js';
import { PM } from '../../../src/planeMaterials.js';
import { NAMED } from '../../../src/named.js';
import { leatherMat } from '../../../src/partMaterials.js';
import { MATS } from '../../../src/gearK.js';
import { RELIEF_K, drawnTexels } from '../../../src/materialMerge.js';
import { lookKey } from '../../../src/matLook.js';
import { FITTINGS, kitSlot } from '../../../src/partDetail.js';

export const SHOPS = [M, PM, NAMED];
export const CATS = ['fuselage', 'cockpit', 'wing', 'tail', 'engine', 'rotor', 'gear', 'car', 'bike', 'boat', 'extra'];
// (first the assembly's, in gearK.js MATS' order; each asked with a colour, or with none)
export const KIT = [...['skin', 'carPaint', 'gloss', 'matte', 'steel', 'darkMetal', 'aluminum', 'chrome', 'rubber', 'black', 'propTip', 'brushed', 'anodised', 'seat', 'duct', 'bay', 'wear', 'walkway', 'soot', 'exhaust', 'windscreen', 'formation', 'light', 'tyre', 'intake', 'housing', 'linkPaint'].map((n, i) => [n, MATS[i]]),
  ['leather', leatherMat], ['bubbleLeather', () => NAMED['bubble.leather']()], ['bubbleCarpet', () => NAMED['bubble.carpet']()]];
// words the build knows by itself: always the first ones, in this order
export const WORDS = ['', 'fus_light', 'fus_sport', 'fus_fighter', 'fus_airliner', 'fus_cargo', 'fus_pod', 'fus_boom', 'ck_bubble', 'ck_fighter', 'ck_open', 'ck_glassnose', 'ck_tandem', 'r_main', 'r_main4', 'e_piston', 'e_radial', 'e_turboprop', 'e_electric', 'e_jet_small', 'e_jet_ab', 'e_turbofan', 'e_rocket', 'e_ramjet', 'x_tank', 'x_smoke', 'x_rcs', 'x_nosecone', 'x_tailcone', 'self', 'body', 'sq', 'seat', 'CylinderGeometry', 'tub', 'mirror', 'skid', 'steel', 'ck_airliner', 'jet', 'space', 'light', 'warbird', 'racer', 'heli', 'driver', 'boat', 'airline', 'stick', 'cyclic', 'yoke', 'wheel', 'bars', 'none', 'crew', 'pilot', 'pedals', 'floor', 'near', 'head', 'torso', 'arms', 'hands', 'legs', 'feet', 'roundel', 'front'];
export const ENGINES = ['', 'prop', 'jet', 'rocket', 'rotor', 'tailrotor', 'drive'];

const TYPE = { MeshBasicMaterial: 0, MeshStandardMaterial: 1, MeshPhysicalMaterial: 2 }, MAPS = ['map', 'roughnessMap', 'metalnessMap', 'bumpMap', 'emissiveMap', 'alphaMap', 'aoMap', 'normalMap'];
export const F = { CLEAR: 1, WRITES: 2, TESTS: 4, TINTED: 8, FLAT: 16, FOG: 32, ONEPASS: 64, OFFSET: 128, TONED: 256, PALETTE: 512 };
export const NUMBERS = 24, WHOLES = 24, SIZE = NUMBERS * 8 + WHOLES * 4;
const PLAIN = ['uuid', 'id', 'name', 'version', 'type', 'userData', 'look', '_listeners', 'color', 'emissive', 'emissiveIntensity', 'roughness', 'metalness', '_clearcoat', 'clearcoatRoughness', '_sheen', 'sheenColor', 'sheenRoughness', 'opacity', 'envMapIntensity', 'bumpScale', '_alphaTest', 'polygonOffsetFactor', 'polygonOffsetUnits', 'aoMapIntensity',
  'side', 'transparent', 'depthWrite', 'depthTest', 'vertexColors', 'flatShading', 'fog', 'forceSinglePass', '_fsp', 'polygonOffset', 'toneMapped', 'blending', 'blendSrc', 'blendDst', ...MAPS];
const NEW = {};
export class Paints {
  constructor(E, words) { this.E = E; this.words = words; this.mats = []; this.pics = [null]; this.picOf = new Map(); this.kinds = new Map(); this.number('safe:skin'); this.number(lookKey(new THREE.MeshStandardMaterial())); /* (paint.h LOOK_SKIN, KIND_PLAIN) */ }
  number(what) { let k = this.kinds.get(what); if (k === undefined) this.kinds.set(what, (k = this.kinds.size + 1)); return k; }
  picture(t) { if (!t) return 0; let k = this.picOf.get(t); if (k === undefined) { this.picOf.set(t, (k = this.E.pictureNew(t.channel || 0, t.userData.neutral ? 1 : 0) >>> 0)); this.pics[k] = t; } return k; }
  // a few texels read as they are, where every triangle reads one (kern/build/paint.h)
  palette(m) {
    const E = this.E; let any = false; for (const k of ['map', 'roughnessMap', 'metalnessMap']) { const t = m[k]; if (!t) continue; if (t.minFilter !== THREE.NearestFilter || t.magFilter !== THREE.NearestFilter || t.repeat.x !== 1 || t.repeat.y !== 1 || t.offset.x || t.offset.y || t.rotation || !t.matrixAutoUpdate) return false; const im = t.image; if (!im || im.width * im.height > 64) return false;
      const d = im.data ? (im.data.length === im.width * im.height * 4 && (im.data instanceof Uint8Array || im.data instanceof Uint8ClampedArray) ? im.data : null) : drawnTexels(t); if (!d) return false; E.areset(); E.pictureSmall(this.picture(t), put(E, d), im.width, im.height, t.flipY ? 1 : 0, t.colorSpace === 'srgb' ? 1 : 0); any = true; } return any;
  }
  // a material as a record
  record(m) {
    if (!(m.type in TYPE)) throw new Error(`paint: a ${m.type}`); const D = (NEW[m.type] ||= new THREE[m.type]()); for (const k in m) if (!PLAIN.includes(k) && typeof m[k] !== 'function' && JSON.stringify(m[k]) !== JSON.stringify(D[k])) throw new Error(`paint ${m.name}: no place for ${k}`);
    const L = m.look, c = m.color, e = m.emissive, s = m.sheenColor, n = (v, d = 0) => v ?? d, maps = MAPS.map((k) => this.picture(m[k])), on = (b, f) => (b ? f : 0);
    const d = Float64Array.of(c.r, c.g, c.b, n(e?.r), n(e?.g), n(e?.b), n(m.emissiveIntensity, 1), n(m.roughness, 1), n(m.metalness), n(m.clearcoat), n(m.clearcoatRoughness), n(m.sheen), n(s?.r), n(s?.g), n(s?.b), n(m.sheenRoughness, 1), m.opacity, n(m.envMapIntensity, 1), n(m.bumpScale, 1), m.alphaTest, m.polygonOffsetFactor, m.polygonOffsetUnits, n(m.aoMapIntensity, 1), m.userData.grime ?? 0.32);
    const f = on(m.transparent, F.CLEAR) | on(m.depthWrite, F.WRITES) | on(m.depthTest, F.TESTS) | on(m.vertexColors, F.TINTED) | on(m.flatShading, F.FLAT) | on(m.fog, F.FOG) | on(m.forceSinglePass, F.ONEPASS) | on(m.polygonOffset, F.OFFSET) | on(m.toneMapped, F.TONED) | on(m.isMeshStandardMaterial && this.palette(m), F.PALETTE);
    const rel = RELIEF_K.get(m), look = !L ? 0 : rel !== undefined ? this.number(L.finish ? 'finish' : 'relief') : L.share ? this.number('safe:' + L.share) : this.number(L);
    const i = Int32Array.of(TYPE[m.type], m.side, f, m.blending, m.blendSrc, m.blendDst, ...maps, look, this.number(lookKey(m)), Object.keys(m.userData).length ? this.number(JSON.stringify(m.userData)) : 0, rel ?? -1, !L ? 0 : rel !== undefined ? 2 : L.share ? 1 : 3, L ? on(L.skin, 1) | on(L.canopy, 2) | on(L.decal, 4) | on(L.finish, 8) | on(L.relief, 16) | on(L.tint, 32) | on(L.nav, 64) | ((L.boatK ?? -1) + 1) << 8 : 0);
    return [d, i];
  }
  // every paint asked for and not described yet, described
  take() {
    const E = this.E; for (;;) { E.areset(); const q = E.paintsWanted() >>> 0, [n, at] = new Uint32Array(E.memory.buffer, q, 2); if (!n) return;
      const L = new Int32Array(E.memory.buffer, at, n * 5).slice(), made = Array.from({ length: n }, (_, k) => { const [paint, shop, name, from, args] = L.subarray(k * 5), a = new Float64Array(E.memory.buffer, args >>> 0, from * 2), A = [];
        for (let i = 0; i < from; i++) { const kind = a[i * 2], v = a[i * 2 + 1]; A.push(kind === 1 ? v : kind === 2 ? this.words[v] : kind === 4 ? this.mats[v] : kind === 5 ? !!v : kind === 6 ? JSON.parse(this.words[v]) : undefined); }
        const m = shop === 3 ? KIT[name][1](...A) : SHOPS[shop][this.words[name]](...A); this.mats[paint] = m; return [paint, m]; });
      for (const [paint, m] of made) { const [d, i] = this.record(m); E.areset(); E.paintGiven(paint, put(E, d), put(E, i)); const f = kitSlot(m); if (f >= 0) { const [, c, metal, rough] = FITTINGS[f], q = new THREE.Color(c); E.areset(); E.paintFitting(paint, put(E, Float64Array.of(q.r, q.g, q.b, rough, metal))); } } }
  }
}
