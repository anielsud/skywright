// Node suite: a works copy (src/worksK.js) goes back to its host as the last thing that uses it does, and not before: what lies in it, a vehicle built in
// it. Left to the browser's own collecting, each flight's 100-odd MB stayed until eight flights' worth was held at once.
import { Built } from '../../src/built.js';
import { makePresets } from '../../src/design.js';
import { room, works } from '../../src/worksK.js';
export const nodeSuite = { files: ['src/worksK.js', 'src/lentK.js', 'src/built.js', 'src/shop.js', 'src/gfx/layers/vehicleShow.js', 'tools/test/worksend.js'] };
export const cases = () => [{ id: 'works given back' }];
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); // (longer than worksK.js waits: its timer was set first, so it has run)
const full = (E) => { E.hfree(E.halloc(1)); E.halloc(25 << 20); }; // (enough of it used for the next job to have another)
export async function runCase() {
  const out = [], say = (name, ok, why = '') => out.push({ name, ok, why }), live = (E) => E.halloc(16) >>> 0 > 0; /* (one given back answers 0 to all) */
  full(works()); /* (one of its own: the last suite in this process may still hold something in the one at work) */
  let E = works(); const a = room(E, Float32Array, 30, 3), b = room(E, Float32Array, 30, 3); a.array.fill(7); full(E); say('the next job has another', works() !== E); await wait(700); say('kept while something lies in it', live(E) && a.array[29] === 7);
  b.free(); await wait(700); say('kept for the other of two', live(E) && a.array[29] === 7); a.free(); say('not in the middle of a job', live(E)); await wait(700); say('given back after the last', !live(E));
  E = works(); const B = new Built(makePresets()[0], { crew: false, lit: false }); say('a vehicle is built in the one at work', B.shop.E === E); full(E); works(); await wait(700); say('kept while a vehicle stands in it', live(E) && B.shop.parts(B.V) > 0);
  B.end(); B.end(); await wait(700); say('given back after the vehicle', !live(E));
  E = works(); await wait(700); say('the one at work stays, with nothing in it', live(E) && works() === E); return out;
}
