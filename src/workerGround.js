// The ground a stream pool worker holds once for every handler on it (#404: pool.js groundTo posts it once a worker
// a World, then the baked layout's chunks as they go active or are dropped, in order with the jobs; streamWorker.js
// routes those here). The city's, the roads' and flora's handlers read WG.G when they weren't given a ground of their own
// (in place, InlineWorker, and the tests' own workers: their 'ground' messages, as before). WG.v: bumped with each.
import { Ground } from './ground.js';

export const WG = { G: null, v: 0 };
export function groundMsg(m) {
  if (m.type === 'ground') { WG.G = new Ground(m.data); for (const c of m.chunks) WG.G.addChunk(c); WG.v++; }
  else if (m.type === 'chunk') WG.G?.addChunk(m.c);
  else if (m.type === 'drop') WG.G?.dropChunk(m.ix, m.iz);
}
