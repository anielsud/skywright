// The pictures that never change (instrument panels, labels, tyre treads, plane skin, soot...), painted once by tools/bake/pictures.py (the painters: tools/bake/pictures/)
// and stored without loss, assets/pictures/<name>.webp. picture(name) is the texture. picturesReady(design) has a vehicle's in: awaited before the first vehicle is made
// (main.js boot) and before a flight; one asked for sooner, or whose download failed, shows once it is in (its version goes up).
import * as THREE from 'three';
import { carNames, isCar, paintCar } from './roadCar.js';

// registrations, by the body that wears each (tools/models/parts/bodies.mjs reg)
export const REGS = { fus_light: 'N172SW', fus_sport: 'N360SW', fus_fighter: '04-217', fus_airliner: 'N747SW', fus_cargo: 'N130SW', fus_pod: 'N10SW', fus_glider: 'D-KITE' }, regPicture = (text, dark) => `reg-${text}-${dark ? 'dark' : 'light'}`;
const SCHEMES = ['kestrel', 'viper', 'tempest', 'twinpod', 'albatross', 'airline', 'centipede', 'firecracker', 'rescue', 'buggy', 'stardust', 'chomper', 'racer', 'rocket', 'dirtbike', 'sportbike', 'blackbird']; /* (those with something drawn: stockLiveries.js) */
export const PICTURES = ['cab', 'cab-tread', 'cab-brushed', 'cab-carbon', 'jet-colour', 'jet-glow', 'jet-rough', 'bubble-colour', 'bubble-glow', 'bubble-rough', 'deck-colour', 'deck-glow', 'deck-rough',
  'capsule-quilt', 'capsule-screen0', 'capsule-screen1', 'capsule-screen2', 'skin', 'windows-46', 'roundel', 'tyre', 'brushed', 'dial', 'soot', 'walkway', 'wear', 'grime', 'panels', 'puff', 'glow',
  'jet-ladder', 'jet-tape', 'hangar-signs', 'hangar-hills', 'stunt-dirt', 'stunt-classic', 'stunt-graffiti', 'stunt-alpine', 'stunt-tropical', 'stunt-water-alpine', 'stunt-water-tropical', 'stunt-water-graffiti', 'signs', 'signs-text', 'tunnel-sign',
  ...SCHEMES.map((id) => 'livery-' + id), ...Object.values(REGS).flatMap((t) => [regPicture(t, true), regPicture(t, false)])];
const got = new Map(), coming = new Map(), waiting = new Map(); /* (waiting: name -> the textures made without their image) */
const have = (name, b) => { got.set(name, b); for (const t of waiting.get(name) || []) { t.image = b; t.needsUpdate = true; } waiting.delete(name); return b; };
const load = (name) => { let p = coming.get(name); if (!p) coming.set(name, (p = (isCar(name) ? paintCar(name) : fetch1(name)).then((b) => have(name, b)).catch((e) => { coming.delete(name); throw e; }))); return p; };
async function fetch1(name, flip = false) {
  const url = new URL(`../assets/pictures/${name}.webp`, import.meta.url);
  for (let k = 0; ; k++) { /* (a download that fails: asked for again, past any cache) */
    try { const r = await fetch(url, k ? { cache: 'reload' } : undefined); if (!r.ok) throw new Error(`${r.status}`); const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: flip ? 'flipY' : 'from-image' }); return b; }
    catch (e) { if (k >= 2) throw new Error(`picture ${name}: ${e?.message || e}`); await new Promise((f) => setTimeout(f, 300 + k * 1200)); }
  }
}
// the big cockpits' own: in memory only once a vehicle has that cockpit; and what only a place or a room shows (stunt parks, city signs, the hangar, the wind tunnel): once it asks; a registration with the body that wears it, a paint scheme's drawings with the scheme
const OWN = { bubble: ['ck_bubble'], jet: ['ck_fighter', 'ck_tandem'], deck: ['ck_airliner'], stunt: [], signs: [], hangar: [], tunnel: [], ...Object.fromEntries(Object.entries(REGS).map(([id, t]) => ['reg-' + t, [id]])) }, ownOf = (n) => OWN[n.startsWith('reg-') ? n.replace(/-\w+$/, '') : n.split('-')[0]];
export const picturesOf = (design) => [...carNames(design), ...PICTURES].filter((n) => { if (design && n.startsWith('livery-')) return n === 'livery-' + design.livery; const o = design && !isCar(n) && ownOf(n); return !o || design.parts.some((p) => o.includes(p.id)); });
export const picturesIn = (design) => picturesOf(design).every((n) => got.has(n));
// what a vehicle of `design` shows, in (no design: every one). Never rejects: a picture short is a plain surface
export const picturesReady = (design) => Promise.all(picturesOf(design).map((n) => load(n).catch((e) => console.warn(e.message))));
// a texture of picture `name`, new each time (what it is drawn with is its asker's), its image shared
export function picture(name, { srgb = false, repeat = null, anisotropy = 1 } = {}) {
  if (!PICTURES.includes(name) && !isCar(name)) throw new Error(`no picture ${name} (tools/bake/pictures.py)`);
  const t = new THREE.Texture(got.get(name) || null); t.userData.picture = name; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  if (t.image) t.needsUpdate = true; else { if (!waiting.has(name)) waiting.set(name, new Set()); waiting.get(name).add(t); load(name).catch((e) => console.warn(e.message)); }
  return t;
}
// its image, or null while it isn't in
export const pictureImage = (name) => { if (!PICTURES.includes(name)) throw new Error(`no picture ${name}`); const b = got.get(name); if (!b) load(name).catch((e) => console.warn(e.message)); return b || null; };
// its image, once it is in
export const pictureIn = (name) => (got.has(name) ? Promise.resolve(got.get(name)) : load(name));
// the image for one use, not kept (its asker's to close); flip: bottom row first
export const pictureOnce = (name, { flip = false } = {}) => fetch1(name, flip);
// are some on their way? (world.js waitingOn: a flight starts with them in)
export const picturesComing = () => coming.size > got.size;
// a row of plain colours ([r, g, b] of 0-255 each), read without blending: a palette
export function swatches(L, srgb = false) {
  const t = new THREE.DataTexture(Uint8Array.from(L.flatMap((c) => [...c, 255])), L.length, 1, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.NearestFilter; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
