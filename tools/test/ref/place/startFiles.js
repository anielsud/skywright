// What a start fetched for itself in JavaScript, before kern/placeFiles.h asked for it and kern/placeExtra.h opened it: the buildings fitted to their streets, for the suite that wants the file as
// JavaScript has it (fits).
import { siteBytes } from '../../../../src/packs.js';
import { CityFits } from '../../../../src/cityFits.js';

// with a place's index ({ index, dir }, or null): the squares' buildings, fetched and looked at
export async function withFits(Q) {
  if (!Q?.index.n.length) return Q; const at = Q.dir + 'buildings.gz'; if (!Q.index.b) throw new Error(`${at}: the index names none (tools/bake/fits.mjs, then squares_index.mjs)`);
  let z; try { z = await siteBytes(`${at}?v=${Q.index.b}`); } catch (e) { throw new Error(`${at}: ${e?.message || e}`); } Q.fits = new CityFits(new Uint8Array(z), at).covers(Q.index); if (Q.index.far) Q.fits.far = `${Q.dir}farcity.bin.gz?v=${Q.index.far}`; return Q;
}
