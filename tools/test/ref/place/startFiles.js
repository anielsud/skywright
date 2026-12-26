// What a start fetched for itself in JavaScript, before kern/placeFiles.h asked for it and kern/placeExtra.h opened it: the squares' index, the buildings fitted to their streets and the far city,
// for the suites that hold those against each other, or want the files as JavaScript has them.
import { layoutWanted } from '../../../../src/layout/format.js';
import { siteBytes } from '../../../../src/packs.js';
import { openWords } from '../../../../src/gunzip.js';
import { stamped } from '../../../../src/stamps.js';
import { CityFits } from '../../../../src/cityFits.js';
import { toLocal } from '../../../../src/realworld.js';
import { GROUND_MAPS } from '../../../../src/groundMap.js';

export const FORMAT = 2;
// the index checked: what is wrong with it is an error of the place's loading
export function checkIndex(ix, at = 'squares.json') { /* (p: none where a bake has no parts) */
  const bad = (why) => { throw new Error(`${at}: ${why}`); }; if (!ix || typeof ix !== 'object') bad('not an index'); if (ix.v !== FORMAT) bad(`format ${ix.v}, this game reads ${FORMAT}`); ix.p ??= []; ix.off ??= [];
  for (const k of ['n', 'f', 't', 'p']) if (!Array.isArray(ix[k]) || ix[k].length % 2 || !ix[k].every(Number.isInteger)) bad(`${k} is not a list of squares`);
  const S = (L) => { const s = new Set(); for (let i = 0; i < L.length; i += 2) s.add(L[i] + ',' + L[i + 1]); return s; }, n = S(ix.n), f = S(ix.f); if (n.size !== f.size || [...n].some((k) => !f.has(k))) bad('near and far squares are not the same ones'); for (const k of S(ix.t)) if (!n.has(k)) bad(`ways where there is no ground (${k})`); for (const k of S(ix.p)) if (!n.has(k)) bad(`parts where there is no ground (${k})`);
  if (ix.p.length && !ix.lib) bad('parts without a library'); for (const k of ['names', 'off']) if ((ix.p.length || ix[k]) && !(Array.isArray(ix[k]) && ix[k].every((s) => typeof s === 'string' && /^[\w.~*]+$/.test(s)))) bad(`${k} is not a list of parts`); if (ix.p.length && !ix.names.length) bad('parts without names'); return ix;
}

// a place's index, fetched with it (main.js, before the World is built): { index, dir }; null: a place with none. One that should be there and
// isn't fails the place's loading. (Not in realworld.js: that file is in the network bake's key, netBake.js NET_CODE)
export const PLACES = new Set(['nyc']);
export async function loadSquares(loc) {
  if (!loc?.real || !PLACES.has(loc.id) || !layoutWanted()) return null; const dir = `assets/real/${loc.id}/`, at = dir + 'squares.json', r = await fetch(at); if (!r.ok) throw new Error(`${at}: ${r.status}`);
  let ix; try { ix = await r.json(); } catch (e) { throw new Error(`${at}: ${e.message}`); } checkIndex(ix, at); return { index: ix, dir: dir + (ix.dir || 'squares/') };
}

// with a place's index (squares.js loadSquares' answer, or null): the squares' buildings, fetched and looked at
export async function withFits(Q) {
  if (!Q?.index.n.length) return Q; const at = Q.dir + 'buildings.gz'; if (!Q.index.b) throw new Error(`${at}: the index names none (tools/bake/fits.mjs, then squares_index.mjs)`);
  let z; try { z = await siteBytes(`${at}?v=${Q.index.b}`); } catch (e) { throw new Error(`${at}: ${e?.message || e}`); } Q.fits = new CityFits(new Uint8Array(z), at).covers(Q.index); if (Q.index.far) Q.fits.far = `${Q.dir}farcity.bin.gz?v=${Q.index.far}`; return Q;
}
// farcity.bin: 'SKF1', uint32 header length, JSON header, int16 words
export async function decodeFarCity(z) { const F = await openWords(z, 'SKF1'); return { hdr: F.hdr, w: F.s, need: F.need, get W() { return F.S; } }; } // (z: the file; w: its words, those in that need(a, b) asked for; W: every one in)
// a city's far city with the place's data (D.farCity), as its buildings are: those on the new streets, where there are any (cityFits.js). A file that isn't there, or isn't of this city: an error that names it
const fileOf = (loc, squares) => squares?.fits?.far || `assets/real/${loc.id}/farcity.bin.gz`;
// its bytes asked for as soon as the squares' index says which file it is (squares: a promise), beside all else a place needs; whatever goes wrong is told by withFar
export function farBytes(loc, squares) { if (!loc?.real || !loc.city) return null; const z = squares.then((s) => siteBytes(fileOf(loc, s))); z.catch(() => {}); return z; }
export async function withFar(D, loc, bytes = null) {
  if (!D?.city || D.farCity) return D; const at = fileOf(loc, D.squares);
  try { const F = await decodeFarCity(await (bytes || siteBytes(at))), n = D.city.hdr.tiles.reduce((s, t) => s + t[3] + t[4], 0); if (F.hdr.city !== n) throw new Error(`of ${F.hdr.city} buildings, this city has ${n}`); stamped(at, loc.id, 'farcity', F.hdr.key); D.farCity = F; } catch (e) { throw new Error(`${at} is missing or was not made for this game: ${e?.message || e}`); }
  return D;
}
// the map's picture (an ImageBitmap), or null (none baked here, the layout off, or it didn't come: never rejects)
export async function loadGroundMap(loc) {
  if (!loc?.real || !GROUND_MAPS.has(loc.id) || !layoutWanted() || typeof createImageBitmap === 'undefined') return null;
  try {
    const r = await fetch('assets/real/' + loc.id + '/groundmap.png'); if (!r.ok) return null;
    return await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  } catch (e) { console.warn('[groundmap]', e?.message || e); return null; }
}
// the location's hint for the street start (loc.roadStart: a named place from the map data, or a lat/lon) in world
// metres, [0, 0] without one; meta, places: the real data's (also before the World: the baked layout's chunks there
// fetched while the place loads, realworld.js loadReal)
export function roadHint(loc, meta, places) {
  const cfg = loc.roadStart || {};
  if (cfg.place && places) { const p = places.find((q) => q[0] === cfg.place); if (p) return [p[1], p[2]]; }
  else if (cfg.near?.lat != null && meta) return toLocal(meta, cfg.near.lat, cfg.near.lon);
  return [0, 0];
}
