// The ground a stream pool worker holds once for every handler on it (#404: pool.js groundTo posts it once a worker
// a World, then the baked layout's chunks as they go active or are dropped, in order with the jobs; streamWorker.js
// routes those here). The city's, the roads' and flora's handlers read WG.G when they weren't given a ground of their own
// (in place, InlineWorker, and the tests' own workers: their 'ground' messages, as before). WG.v: bumped with each.
import { Ground, sampleTile } from './ground.js';
import { GroundK } from './groundK.js';
import { putIn } from './kernMod.js';

// Past the core: the outer tiles' heights (tiles.js, copies: 'tile' as each is built, 'untile' as it's dropped), read as
// Tiles.sample reads them (ground.js sampleTile); where none is built, NaN (the page would read World.height there:
// the job goes back to it).
export const WG = { G: null, v: 0, T: 0, tiles: new Map() };
const tkey = (i, j) => (i + 32768) * 65536 + (j + 32768);
const outside = (x, z) => { const t = WG.tiles.get(tkey(Math.floor(x / WG.T), Math.floor(z / WG.T))); return t ? sampleTile(t, x, z) : NaN; };
export const tileUnder = (x, z) => WG.tiles.get(tkey(Math.floor(x / WG.T), Math.floor(z / WG.T))) || null; // (the outer tile there, if there is one)
/* the new ground's squares (squares.js), in the module the worker's ground is in, which asks them first */
const put = (E, b) => { const p = putIn(E, b) >>> 0; if (!E.squarePut(p)) E.hfree(p); };
function squaresIn(G, S) { const E = (G.sq = GroundK.of(G).E), I = S.index, p = putIn(E, I.is); E.squareIndex(I.a0, I.c0, I.na, I.nc, p); E.hfree(p); for (const b of S.blocks) put(E, b); }
export function groundMsg(m) {
  if (m.type === 'ground') { WG.G?.kern?.free(); WG.G = new Ground(m.data, outside); for (const c of m.chunks) WG.G.addChunk(c); WG.v++; WG.T = m.T || 0; WG.tiles.clear(); for (const t of m.tiles || []) WG.tiles.set(tkey(t.i, t.j), t); if (m.squares) squaresIn(WG.G, m.squares); }
  else if (m.type === 'square') { if (WG.G?.sq) { put(WG.G.sq, m.b); WG.v++; } }
  else if (m.type === 'unsquare') WG.G?.sq?.squareOut(m.a, m.c, m.far);
  else if (m.type === 'tile') WG.tiles.set(tkey(m.t.i, m.t.j), m.t);
  else if (m.type === 'untile') WG.tiles.delete(tkey(m.i, m.j));
  else if (m.type === 'chunk') WG.G?.addChunk(m.c);
  else if (m.type === 'drop') WG.G?.dropChunk(m.ix, m.iz);
  else if (m.type === 'forget') { WG.G?.kern?.free(); WG.G = null; WG.v++; WG.T = 0; WG.tiles.clear(); } /* (its World gone: pool.js forget) */
}
