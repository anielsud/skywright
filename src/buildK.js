// The stream workers' compiled module (kern/build.cpp): the ground, the roads' tiles and what grows on it (groundK.js, roadWork.js,
// woodsK.js), the baked ground's pieces (layout/layoutK.js), New York's buildings (cityKern.js).
//  - In a stream worker (streamWorker.js: SHARE.on) there is one instance, so that what one job gives back the next one uses, whoever's it
//    is: a module's memory never shrinks, and four of them each kept its own largest job's. It has room for one ground and one city:
//    whoever holds one lets go of it when its World goes (a second at the same time gets an instance of its own).
//  - Anywhere else (the page, which builds little and seldom; Node) a ground or a city has an instance of its own, gone when it is.
import { WASM } from '../vendor/kern/build.js';
import { KMOD, instance, always } from './kernMod.js';

export const SHARE = { on: false };
let E = null; const HELD = { ground: null, city: null }, BIG = 96 << 20;
// this thread's, for a job that keeps nothing in it; null: no compiled code here (past BIG, off a stream worker, a new one)
export const build = () => { if (!KMOD.on) return null; if (E && !SHARE.on && E.memory.buffer.byteLength > BIG) E = null; return (E ||= instance('build', WASM)); };
// one to itself: for something big done once, let go of after
export const buildOnce = () => instance('build', WASM);
// the one `who` keeps its ground or its city in (what), till letGo (must: there's no JavaScript to do it instead)
export function hold(what, who, must = false) {
  const own = () => (must ? always : instance)('build', WASM); if (!SHARE.on || (HELD[what] && HELD[what] !== who)) return own();
  E ||= own(); if (E) HELD[what] = who; return E;
}
// true: it was in the shared one, and is to be taken out (one of its own goes by itself)
export const letGo = (what, who) => { if (HELD[what] !== who) return false; HELD[what] = null; return true; };
// where the module's next small thing would go: the same again once everything put in since has been given back (tests)
export const heapTop = (M) => { M.atrim(); const p = M.halloc(16) >>> 0; M.hfree(p); return p; };
