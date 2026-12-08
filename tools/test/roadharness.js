// Node suite: the road rebuild's regression harness (#603 step 1, tools/roads/README.md) is well-formed. Cheap, no World:
//  - each place's road settings (assets/real/<id>/roads.json: the measured-roads switch and the corrections) parse;
//  - each case list (tools/roads/cases/<id>.json): ids unique, known properties, thresholds of the right type, areas;
//  - the DEM reader (tools/bake/dem.mjs): a mosaic and a window pack read back bilinearly, null outside;
//  - viewer pins become draft cases.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseRoads } from '../roads/place.mjs';
import { PROPS, pinsToCases } from '../roads/cases.mjs';
import { demGround } from '../bake/dem.mjs';

const REPO = fileURLToPath(new URL('../../', import.meta.url)), PLACES = ['islands', 'lauterbrunnen', 'canyon', 'nyc'];
const caseFiles = () => readdirSync(REPO + 'tools/roads/cases').filter((f) => f.endsWith('.json'));
export const nodeSuite = { files: ['tools/test/roadharness.js', 'tools/roads/place.mjs', 'tools/roads/cases.mjs', 'tools/roads/metrics.mjs', 'tools/bake/dem.mjs', ...PLACES.map((p) => `assets/real/${p}/roads.json`), ...caseFiles().map((f) => 'tools/roads/cases/' + f)] };

export function cases() { return [{ id: 'road settings and case lists', cost: 1 }, { id: 'DEM reader and pins', dem: true, cost: 1 }]; }

export async function runCase(c) {
  if (c.dem) {
    const d = `${tmpdir()}/skywright-roadharness-${process.pid}/`; mkdirSync(d, { recursive: true });
    // (a 3 x 3 mosaic over lat 0..3e-5, lon 0..3e-5 with h = row*10 + col; meta at lat0 = lon0 = 0, north 0: x = east, z = -north)
    writeFileSync(d + 'm.f32', new Uint8Array(new Float32Array([0, 1, 2, 10, 11, 12, 20, 21, 22]).buffer)); writeFileSync(d + 'm.json', JSON.stringify({ w: 3, h: 3, lat0: 0, lat1: 3e-5, lon0: 0, lon1: 3e-5, file: 'm.f32' }));
    writeFileSync(d + 'p.f32', new Uint8Array(new Float32Array([5, 5, 5, 5, 7, 7, 7, 7]).buffer)); writeFileSync(d + 'p.json', JSON.stringify({ w: 2, h: 2, file: 'p.f32', tiles: [[1e-3, 1.1e-3, 1e-3, 1.1e-3], [2e-3, 2.1e-3, 2e-3, 2.1e-3]] }));
    const at = demGround([d + 'm.json', d + 'p.json'], { lat0: 0, lon0: 0, north: 0 }), m = 6371008.8 * Math.PI / 180;
    // (pixel centres: col j at lon (j + 0.5) / 3 * 3e-5; the middle pixel (row 1, col 1) = 11; half way to (row 1, col 2) = 11.5)
    const mid = at(1.5e-5 * m, -1.5e-5 * m), half = at(2e-5 * m, -1.5e-5 * m), out = at(1, 1), w2 = at(2.05e-3 * m, -2.05e-3 * m);
    const pins = pinsToCases('nyc', [{ time: '2026-12-07T10:00:00Z', loc: 'nyc', x: 1.4, z: 2.6, note: 'weird bank here' }, { time: 'x', loc: 'canyon', x: 0, z: 0, note: '' }]);
    return [{ name: 'the DEM reader reads a mosaic bilinearly and a window pack, null outside', ok: Math.abs(mid - 11) < 1e-3 && Math.abs(half - 11.5) < 1e-3 && out === null && w2 === 7, why: `mid ${mid}, half ${half}, outside ${out}, pack ${w2}` },
      { name: 'a viewer pin becomes a draft case (its place only; property from its note)', ok: pins.length === 1 && pins[0].property === 'cross_slope_max' && pins[0].x === 1 && pins[0].draft, why: JSON.stringify(pins) }];
  }
  const out = [];
  for (const id of PLACES) { const f = `${REPO}assets/real/${id}/roads.json`, r = parseRoads(existsSync(f) ? readFileSync(f, 'utf8') : '');
    out.push({ name: `${id}: road settings (roads.json) parse`, ok: !r.errors.length, why: r.errors.join('; ') || `measured ${r.measured}, ${r.corrections.length} corrections` }); }
  for (const f of caseFiles()) { const j = JSON.parse(readFileSync(REPO + 'tools/roads/cases/' + f, 'utf8')), bad = [], ids = new Set();
    for (const c of j.cases || []) { if (ids.has(c.id)) bad.push(`${c.id}: id used twice`); ids.add(c.id);
      if (!PROPS.includes(c.property)) bad.push(`${c.id}: property ${c.property}`);
      if (!Number.isFinite(c.x) || !Number.isFinite(c.z)) bad.push(`${c.id}: x, z`);
      if (c.property === 'structure' ? !['tunnel', 'bridge', 'grade'].includes(c.threshold) : c.property === 'rail_structure' ? !['tube', 'deck', 'grade'].includes(c.threshold) : !Number.isFinite(c.threshold)) bad.push(`${c.id}: threshold ${c.threshold}`);
      if (!c.note || !c.source) bad.push(`${c.id}: needs a note and a source`); }
    for (const [n, a] of Object.entries(j.areas || {})) if (!(a.ix?.length === 2 && a.iz?.length === 2 && a.ix[0] <= a.ix[1] && a.iz[0] <= a.iz[1])) bad.push(`area ${n}`);
    out.push({ name: `case list ${f}: well-formed`, ok: !bad.length, why: bad.join('; ') || `${ids.size} cases, ${Object.keys(j.areas || {}).length} areas` }); }
  return out;
}
