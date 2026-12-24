// What a material is beyond three's own fields: its kind (key), the live values its look follows (U: { name: { value } },
// shared objects, read every frame) and named traits (grime, canopy, livery ...). Set where the material is made, read by
// the batcher (built.js, materialMerge.js) and by the render core's layers, which pick a program and its numbers by it.
// A material's clone() has no look of its own (three copies its own fields only): copyLook gives it one.
//
//   setLook(m, 'canopy', [FOG], { canopy: true })                 a look
//   setLook(m, 'heat|' + lookKey(base), [heatU], { heat: true }, base.look)   the same laid over another's
//
// key: a string, or a function giving one (a kind that follows a setting). U's entries: objects, or functions giving one.
// Traits read by thingsK.js harvest (and kept with a vehicle's paints, paints.js):
//   skin      the panelled paint: grime (userData.grime, 0.32 without) and uv1 in the part's metres
//   livery    a livery's layers (livData, livArt, livN, livMask)      heat    hypersonic glow (uHeat*)
//   cabin     baked cabin light (uCabin*); lamp: a deck's night lamps too
//   relief    procedural relief: the kind in uRelK, or boatK (4 non-skid, 5 vinyl, 6 carpet)
//   nav       a nav light, strobe or beacon (navTime, navNight)       tint    vertex colours tint the glow too
//   canopy, decal   premultiplied glass; registration text that reads right from both sides
// share (this look's only, never laid over): materials alike in all else with the same share are one (materialMerge.js)
const NONE = Object.freeze({ key: '', U: Object.freeze([]) });
export const lookOf = (m) => m.look || NONE;
export const lookKey = (m) => lookOf(m).key;
export function setLook(m, key, U = [], traits = {}, over = null) {
  const L = { ...(over || NONE), share: null, ...traits, U: over ? [...over.U, ...U] : U };
  if (typeof key === 'function') Object.defineProperty(L, 'key', { get: key, enumerable: true }); else L.key = key;
  m.look = L; return m;
}
export const copyLook = (to, from) => { if (from.look) to.look = from.look; else delete to.look; return to; };
// its live values, by name (a later entry over an earlier one's)
export const lookU = (m) => Object.assign({}, ...lookOf(m).U.map((u) => (typeof u === 'function' ? u() : u)));
