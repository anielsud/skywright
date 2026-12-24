// Materials by name: named('boat.gel', (c) => new ...) is a function that makes one the first time it is asked with those arguments and gives the same
// one after. A stored part (partModels.js) says "boat.gel, in the part's colour", so a name is part of that file: rename one and run tools/models/bake.mjs.
export const NAMED = {};
let hear = null; export const onNamed = (f) => { hear = f; }; // (tools/models/encode.mjs listens: which material was asked for how)
// defaults: what arguments left out stand for (so leather() and leather(0x8d9096) are one material)
export function named(name, make, ...defaults) {
  if (NAMED[name]) throw new Error(`two materials named ${name}`); const kept = new Map();
  return (NAMED[name] = (...a) => {
    for (let i = a.length; i < defaults.length; i++) a.push(defaults[i]); const key = a.map((x) => (x?.isMaterial ? `m${x.id}` : JSON.stringify(x))).join();
    let m = kept.get(key); if (!m) kept.set(key, (m = make(...a))); hear?.(m, name, a); return m;
  });
}
