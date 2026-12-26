// What a vehicle is painted with, as the compiled build has it: a paint is a number there, a record of what it is (kern/build/paint.h), made there by its name with the pictures it wears
// (kern/build/shop.h). Here: a picture's number into the picture itself, and a material of the page's own (a stand's, the airport's) as such a record.
import * as THREE from 'three';
import { put } from './worksK.js';
import { letters, PLANE_FX } from './planeMaterials.js';
import { drawnTexels, RELIEF_K } from './materialMerge.js';
import { lookKey, setLook } from './matLook.js';
import { picture, swatches } from './pictures.js';
import { flipped, howOf, layOf, mipped } from './gfx/wornPicture.js';

export const CATS = ['fuselage', 'cockpit', 'wing', 'tail', 'engine', 'rotor', 'gear', 'car', 'bike', 'boat', 'extra'];
// (the paints a step asks for by itself, by number: kern/build/shop.h KITS)
export const KIT = ['skin', 'carPaint', 'gloss', 'matte', 'steel', 'darkMetal', 'aluminum', 'chrome', 'rubber', 'black', 'propTip', 'brushed', 'anodised', 'seat', 'duct', 'bay', 'wear', 'walkway', 'soot', 'exhaust', 'windscreen', 'formation', 'light', 'tyre', 'intake', 'housing', 'linkPaint', 'leather', 'bubbleLeather', 'bubbleCarpet'];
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
  constructor(E, words) { this.E = E; this.words = words; this.pics = [null]; this.picOf = new Map(); this.kinds = new Map(); this.number('safe:skin'); this.number(lookKey(new THREE.MeshStandardMaterial())); /* (paint.h LOOK_SKIN, KIND_PLAIN) */ }
  number(what) { let k = this.kinds.get(what); if (k === undefined) this.kinds.set(what, (k = this.kinds.size + 1)); return k; }
  picture(t) { if (!t) return 0; let k = this.picOf.get(t); if (k === undefined) { this.picOf.set(t, (k = this.E.pictureNew(t.channel || 0, t.userData.neutral ? 1 : 0) >>> 0)); this.is(k, t); } return k; }
  // picture k is this one of the page's
  is(k, t) { const E = this.E; this.pics[k] = t; if (!E.pictureTold) return; E.areset(); E.pictureTold(k, howOf(t), flipped(t) ? 1 : 0, t.colorSpace === THREE.SRGBColorSpace ? 1 : 0, mipped(t) ? 1 : 0, put(E, Float64Array.from(layOf(t)))); }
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
  // after a step of the build: the pictures it wears that are new, here; a paint nobody knows is an error
  made() {
    const E = this.E, n = E.picturesMade(); for (let k = 1; k < n; k++) if (this.pics[k] === undefined) this.pics[k] = pictureOf(E, k);
    E.areset(); const q = E.paintsAsked(1) >>> 0, [bad, at] = new Uint32Array(E.memory.buffer, q, 2); if (bad) { const [, shop, name] = new Int32Array(E.memory.buffer, at, 3); throw new Error(`no paint ${['M.', 'PM.', '', 'kit '][shop]}${shop === 3 ? KIT[name] : this.words[name]}`); }
  }
}
// a picture the works' paints wear, as it says it is (shop.h Sheet), or null: one the page draws on (liveGlass.js)
const FILE = 1, TEXELS = 2, LETTERS = 3, text = (E, p) => { const b = new Uint8Array(E.memory.buffer); let e = p; while (b[e]) e++; return new TextDecoder().decode(b.slice(p, e)); };
const SAME = new Map(); /* (one a picture, whichever works asks: built.js ALIKE) */
function pictureOf(E, k) {
  const p = E.pictureSheet(k) >>> 0; if (!p) return null; const [, kind, rep, srgb, fine, dark, word] = new Int32Array(E.memory.buffer, p, 7), [sx, sy, ox, oy] = new Float64Array(E.memory.buffer, p + 48, 4), q = E.pictureTexels(k) >>> 0, [channel, , w, h, , , px] = new Int32Array(E.memory.buffer, q, 7), at = [kind, rep, srgb, fine, dark, kind === LETTERS ? text(E, E.wordAt(word) >>> 0) : kind === FILE ? text(E, p + 28) : word, sx, sy, ox, oy, channel].join(); let t = SAME.get(at); if (t) return t;
  if (kind === TEXELS) t = swatches(Array.from({ length: w * h }, (_, i) => [...new Uint8Array(E.memory.buffer, (px >>> 0) + i * 4, 3)]), !!srgb); else t = kind === LETTERS ? letters(text(E, E.wordAt(word) >>> 0), !!dark) : picture(text(E, p + 28), { srgb: !!srgb });
  if (kind === FILE) { t.anisotropy = 1 << fine; if (rep & 1) t.wrapS = THREE.RepeatWrapping; if (rep & 2) t.wrapT = THREE.RepeatWrapping; t.repeat.set(sx, sy); t.offset.set(ox, oy); } t.channel = channel; SAME.set(at, t); return t;
}
// what a record's look and its other marks were made from, as a material of the page's says them (shop.h's numbers; matLook.js, materialMerge.js)
const SHARE = [, 'skin', , 'decal', 'canopy'], KEYS = { 8: 'skin', 9: 'planeLight', 10: 'decal', 11: 'canopy', 12: 'relief-deck', 13: 'relief-vinyl', 14: 'relief-carpet', 15: 'relief2-bub', 16: 'finish' }, KINDS = ['powder', 'brushed', 'fabric', 'foam', 'leather', 'rubber', 'gel', 'carbon', 'floor'], TRAITS = { skin: 1, canopy: 2, decal: 4, finish: 8, relief: 16, tint: 32, nav: 64 };
export function saysOf(m, [look, kind, user, relief, , trait], grime) {
  if (user === 1) m.userData.grime = grime; else if (user === 2) m.userData.glassLow = true; else if (user >= 3) m.userData.cabKind = KINDS[user - 3]; if (!look) return m;
  const boat = (trait >> 8) - 1, L = Object.fromEntries(Object.entries(TRAITS).filter(([, b]) => trait & b).map(([n]) => [n, true])); if (SHARE[look]) L.share = SHARE[look]; if (boat >= 0) L.boatK = boat; if (relief >= 0) RELIEF_K.set(m, relief); return setLook(m, KEYS[kind], L.relief && relief >= 0 ? [{ uRelK: { value: relief } }] : L.nav ? [PLANE_FX] : [], L);
}
