// A city's street trees, baked (tools/realworld/streettrees.py: assets/real/<id>/trees.bin.gz, New York's 2015 Street
// Tree Census, ~650k living trees). Flora plants them as fixed trees (flora.js: its cells' 'extra' trees, part of the
// sparse far layer too), so a cell's street trees are there at every distance its cell is made, and at Low past the
// tree candidates' reach as well (Flora STREET_R: cells with only these). The cover map (OSM) is paved everywhere but
// the parks and the photo can't see them, so without this Brooklyn, Queens and the Bronx had no trees at all.
// Format (streettrees.py): 'STR1', uint32 C; int16 ci[C], cj[C]; uint32 start[C + 1]; uint16 x[N], z[N] (cm from the
// 275 m cell's corner); uint8 dbh[N] (inches).
// Read, and made into a cell's fixed trees: kern/flora.h. Here, only fetched.
import { gunzipped } from './gunzip.js';

export const STREET_TREES = { nyc: true }; // (places with a trees.bin.gz)
export async function streetFile(id) {
  if (!STREET_TREES[id]) return null;
  try { const r = await fetch(`assets/real/${id}/trees.bin.gz`); return r.ok ? new Uint8Array(await gunzipped(r)) : null; } catch (e) { console.warn('[street trees]', e); return null; }
}
