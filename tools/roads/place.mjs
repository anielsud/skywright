// A place's road settings for the measured-data rebuild (#603): assets/real/<place>/roads.json, read by the layout
// bake (tools/bake/layout.mjs, through fetch, so the file is in the solve's cache key: an edit re-runs the solve, and
// only the chunks whose bytes change are re-checked and re-written) and by the road tools.
//
//   {
//     "surface": { "kind": "measured2", "areas": [{ "id": "A", "box": [x0, z0, x1, z1] }], "blend": 60 },
//                               optional (#638 step 7): the measured surface inside those boxes, parseSurface below
//     "measured": false,        the per-place switch: the measured-data roads (#603 steps 2-6) on. Off: today's roads,
//                               and the harness's gates (cases, scorecard) only report. A missing file is off.
//     "corrections": [          bad source data, fixed where it is (#603 working model, 2): each entry acts only on the
//       { "id": "fdr-un-tube",  road between its two points
//         "from": [x, z], "to": [x, z],   game-frame points on ONE road's centre line (each within 15 m of it)
//         "kind": "highway",    optional: only roads of this kind (street | main | highway) are matched
//         "set": "tunnel",      tunnel | bridge | grade: the structure that stretch really is
//         "note": "...", "source": "#599 / a pin / a survey" }
//     ]
//   }
// Corrections apply only with the switch on (steps 4+ consume them); with it off they are read and checked (each must
// match a road) and change nothing.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
export const SETS = ['tunnel', 'bridge', 'grade'];
const NEAR = 15;

// the settings: { measured, corrections, errors } (errors: entries malformed; matching needs the network, matchCorrections)
export function parseRoads(text) {
  let j = {}; const errors = [];
  if (text) try { j = JSON.parse(text); } catch (e) { errors.push('not JSON: ' + e.message); }
  const corrections = Array.isArray(j.corrections) ? j.corrections : [];
  corrections.forEach((c, k) => { const at = `corrections[${k}]${c?.id ? ' ' + c.id : ''}`;
    if (!c || typeof c.id !== 'string') errors.push(`${at}: needs an id`);
    for (const p of ['from', 'to']) if (!Array.isArray(c?.[p]) || c[p].length !== 2 || !c[p].every(Number.isFinite)) errors.push(`${at}: ${p} must be [x, z]`);
    if (!SETS.includes(c?.set)) errors.push(`${at}: set must be one of ${SETS.join(', ')}`); });
  if ('measured' in j && typeof j.measured !== 'boolean') errors.push('measured must be true or false');
  const surface = parseSurface(j.surface, errors);
  return { measured: j.measured === true, corrections, surface, errors };
}
// the measured surface (#638 step 7): { kind: "measured2", areas: [{ id, box: [x0, z0, x1, z1] }], blend } or null (off).
// Inside each area's box the layout's ground roads take the 2022 pavement outlines and the 2017 LiDAR's measured top surface
// (tools/bake/surface.mjs); outside, and on every deck and tube, today's measured roads. blend: m inside the box over which
// the roads' profiles go from today's solve to the measured surface (so the box's edge meets today's roads without a step)
export const SURFACE_KINDS = ['measured2'];
function parseSurface(v, errors) {
  if (v == null || v === false) return null;
  if (typeof v !== 'object' || !SURFACE_KINDS.includes(v.kind)) { errors.push(`surface.kind must be one of ${SURFACE_KINDS.join(', ')}`); return null; }
  const areas = Array.isArray(v.areas) ? v.areas : [];
  areas.forEach((a, k) => { if (!a || typeof a.id !== 'string' || !Array.isArray(a.box) || a.box.length !== 4 || !a.box.every(Number.isFinite) || a.box[2] <= a.box[0] || a.box[3] <= a.box[1]) errors.push(`surface.areas[${k}]: needs an id and box [x0, z0, x1, z1]`); });
  if (!areas.length) errors.push('surface: no areas');
  const blend = Number.isFinite(v.blend) ? v.blend : 60;
  return { kind: v.kind, areas, blend };
}
// in a bake (fetch: the bake's cache sees it) or a tool
export async function placeRoads(id) {
  const r = await fetch(`assets/real/${id}/roads.json`), text = r.ok ? await r.text() : '';
  return parseRoads(text);
}
export const placeRoadsSync = (id) => { let t = ''; try { t = readFileSync(`${REPO}assets/real/${id}/roads.json`, 'utf8'); } catch {} return parseRoads(t); };

// each correction's road and point range on a network: [{ c, ri, a, b }] (a <= b: the road's points from..to) and errors
export function matchCorrections(roads, corrections) {
  const out = [], errors = [];
  const nearest = (rd, [x, z]) => { let best = Infinity, bi = -1; const P = rd.pts; for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)), d = Math.hypot(a.x + dx * u - x, a.z + dz * u - z); if (d < best) { best = d; bi = u < 0.5 ? i : i + 1; } } return [best, bi]; };
  for (const c of corrections) {
    const hits = [];
    roads.forEach((rd, ri) => { if (rd.kind === 'rail' || (c.kind && rd.kind !== c.kind) || rd.pts.length < 2) return; const [df, a] = nearest(rd, c.from), [dt, b] = nearest(rd, c.to); if (df <= NEAR && dt <= NEAR) hits.push({ ri, a: Math.min(a, b), b: Math.max(a, b), d: df + dt }); });
    if (!hits.length) { errors.push(`${c.id}: no one road within ${NEAR} m of both from and to`); continue; }
    hits.sort((p, q) => p.d - q.d || p.ri - q.ri); out.push({ c, ...hits[0] });
  }
  return { matched: out, errors };
}
