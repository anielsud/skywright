// The city worker (realCity.js lowJob, src/cityWorker.js) builds a low tile byte for byte as the page does
// (buildLowStep): the few tiles with low buildings nearest the aircraft, each built on the page and then in the worker, compared: every
// cell's mesh (its arrays as written, before the GPU upload empties them), the roof furniture's instances, the
// occluders, the collision boxes (their numbers, parts, flags, look, and which mesh's vertices they damage). Also: the
// worker is still there at the end (a throw in it puts the tiles back on the page for good, with only a warning).
// Real time (the worker's replies): a second or two.
import { hashArrays } from './bld-hash.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// streaming's own job in the worker (if any) done first, as the city's update would (one job in the worker at a time)
async function drain(city) { while (city.cwBusy && city.cwW) { const b = city.cwBusy; if (city.lowJob(b)) { const i = city.queue.indexOf(b); if (i >= 0) city.queue.splice(i, 1); } else await sleep(20); } }
const text = (s) => new TextEncoder().encode(s);

// a built tile, part by part (strings: the first that differs is the detail)
function tileParts(city, t) {
  const key = t.i + ',' + t.j, out = [];
  for (const m of t.meshes) { const g = m.geometry; out.push(`mesh@${m.position.x},${m.position.z} ` + hashArrays([...Object.keys(g.attributes).sort().map((k) => g.attributes[k].array), g.index.array])); }
  for (const f of t.furn) { const g = f.geometry; out.push(`furn ${g.attributes.fi.count} ` + hashArrays([...['fi', 'fcA', 'fcB', 'fl', 'dmg'].map((k) => g.attributes[k].array), f.instanceMatrix.array])); }
  out.push(`occluders ${t.occL.length} ` + hashArrays([text(JSON.stringify(t.occL.map((o) => [o.x, o.y, o.z, o.ux, o.uz, o.hl, o.hw, o.hh, o.dk, o.b, t.meshes.indexOf(o.m)])))]));
  const seen = new Set(), boxes = [];
  for (const a of city.grid.values()) for (const e of a) {
    if (seen.has(e) || e.tile !== key) continue; seen.add(e);
    boxes.push(JSON.stringify([[...e], e.parts || null, !!e.through, !!e.passage, !!e.below, !!e.fixed, e.dk || '', e.look || null, e.type || '', (e.rng || []).map(([h, s, n]) => [t.meshes.findIndex((m) => m.geometry === h.geo), t.furn.findIndex((f) => f.geometry === h.geo), s, n])]));
  }
  out.push(`boxes ${boxes.length} ` + hashArrays([text(boxes.sort().join('|'))]));
  return out;
}

export async function cityWorkerCheck(T, n = 3) {
  const city = T.F.world.towns?.city;
  if (!T.check('the city has its worker', !!city?.cw(), city ? 'none made (no building lines?)' : 'no city')) return;
  const ac = T.F.ac.x, d = (t) => { const [x, z] = city.tileCentre(t.i, t.j); return Math.hypot(x - ac.x, z - ac.z); };
  // (whether or not streaming has got to them: their building lines fetched now; one not built before is dropped
  // again after, so the steps after this see the city as streaming left it)
  const tiles = [...city.tiles.values()].filter((t) => t.nLow > 0).sort((a, b) => d(a) - d(b)).slice(0, n);
  if (!T.check('low tiles near the aircraft', tiles.length > 0)) return;
  await city.lines.prime(tiles);
  const got = new Map(), fin = city.lowFinish; // (the worker's tile hashed as it's finished: the next frame uploads it)
  city.lowFinish = function (t, ...a) { fin.call(this, t, ...a); if (got.has(t)) got.get(t).w = tileParts(this, t); };
  const out = [];
  try {
    for (const t of tiles) {
      const key = t.i + ',' + t.j, t0 = performance.now(), was = !!t.low;
      await drain(city);
      city.dropLow(t); while (!city.buildLowStep(t, 1e9)); got.set(t, { p: tileParts(city, t) });
      city.dropLow(t);
      city.lowJob(t);
      while (!t.low && city.cwW) { await sleep(20); if (city.cwBusy === t) city.lowJob(t); }
      const { p, w } = got.get(t), k = w ? p.findIndex((s, i) => s !== w[i]) : 0;
      T.check(`tile ${key}: the worker's == the page's`, !!w && k < 0 && p.length === w.length, !w ? 'not built in the worker' : k >= 0 ? `page ${p[k]} / worker ${w[k]}` : p.length !== w.length ? `${p.length} vs ${w.length} parts` : `${p.length} parts`);
      if (!was) city.dropLow(t);
      out.push(`${key} ${p.length} parts ${Math.round(performance.now() - t0)} ms`);
    }
  } finally { delete city.lowFinish; }
  T.check('the worker still there', !!city.cwW, city.cwW ? '' : 'it failed: its tiles are built on the page');
  return out.join('; ');
}
