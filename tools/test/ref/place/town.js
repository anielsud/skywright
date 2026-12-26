// The towns or the city of a World whose build isn't C++'s (world.js here): its place given a build of its own, no step of it taken (kern/place.h plOpen), for the towns to be made in as that needs them
// (kern/placeTowns.h, placeSkyline.h). The Making is the World's place's, and goes with it
import { WorldK } from '../../../../src/worldK.js';
import { hereOf } from '../../../../src/fieldK.js';
import { townsHow } from '../../../../src/villageK.js';
import { skyHow } from '../../../../src/realCity.js';
import { textAt } from '../../../../src/placeK.js';

const TIERS = ['low', 'medium', 'high', 'ultra'], START = 8;
export function townBegun(w) {
  const { E } = WorldK.of(w), D = w.real, q = TIERS.indexOf(w.qName), at = E.halloc(48) >>> 0, how = townsHow() | skyHow(D); new Float64Array(E.memory.buffer, at, 6).set([10, 5, 0, 7, ...(w.startAt || [0, 0])]); E.vlHow(how);
  E.plOpen(D.p, w.layout?.p || 0, at, q, w.startAt ? START : 0, w.squares ? 1 : 0); E.hereIn(hereOf(w).p); /* (its ground goes on asking its own) */
  let p = 0; const said = () => { throw new Error(textAt(E, E.plWhy())); }; if (D.city) { p = E.skNew(q, how, w.squares ? 1 : 0) >>> 0; if (!p) said(); E.skOwn = () => p; }
  return () => { if (p && E.skOpen(p, w.startAt ? at + 32 : 0, w.startHeli ? 1 : 0) < 0) said(); E.hfree(at); w.towns.city?.stands(); }; // (once the page's own of it is there)
}
