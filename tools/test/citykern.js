// Node suite: New York's builder (kern/city.cpp, jobs.cpp) over the whole city, fed by the game's own jobs (kern/cityStream.h): every tall group and low tiles all over it are built without a refusal,
// into meshes with vertices in them and every number finite, and a city let go of gives back all the memory it had in the builder.
import { Runner, forget, GROUND, CITY, RELIEF, DONE } from '../../src/jobsK.js';
import { NCELL } from '../../src/facades.js';
import { WorldK } from '../../src/worldK.js';
import { stepping } from '../../src/stepClock.js';
import { brought, meshesOf, newCity } from './cityLook.js';

export const nodeSuite = { files: ['kern/common.h', 'kern/city.cpp', 'kern/cityNum.h', 'kern/cityMesh.h', 'kern/cityOut.h', 'kern/cityRelief.h', 'kern/cityTall.h', 'kern/cityFar.h', 'kern/cityBuild.h', 'kern/shapes.h', 'vendor/kern/build.js', 'kern/build.cpp', 'kern/jobs.cpp', 'kern/cityStream.h', 'src/buildK.js', 'src/jobsK.js', 'tools/test/cityLook.js', 'tools/test/citystream.js', 'tools/test/tapecore.js', 'tools/test/citykern.js'], headless: true };
export function cases() { return [{ id: 'nyc', world: 'nyc', cost: 10 }]; }

export async function runCase() {
  const out = [], add = (name, ok, why = '') => out.push({ name, ok: !!ok, why: String(why) }), { worldAt } = await import('./node/world.mjs'), { world: W } = await worldAt('nyc');
  // the builders that take the city's jobs, each with where its heap's next free place was before its first
  const was = new Map(), ends = new Map(), plain = Runner.prototype.run, errors = [], { error } = console;
  const top = (run) => { plain.call(run, GROUND, forget().b); const { E } = run, p = E.halloc(16) >>> 0; E.hfree(p); return p; };
  Runner.prototype.run = function (kind, b, ext) { const city = kind >= CITY && kind <= RELIEF; if (city && !was.has(this)) was.set(this, top(this)); const r = plain.call(this, kind, b, ext); if (city) ends.set(r.end, (ends.get(r.end) || 0) + 1); return r; };
  console.error = (...a) => errors.push(a.join(' '));
  let programs = 0, tallMeshes = 0, lowMeshes = 0, verts = 0, halves = 0, bad = 0, solids = 0, tallGroups = 0, lowTiles = 0, odd = [];
  try {
    const s = await newCity(W), C = s.city, T = C.city.hdr.tiles, seen = new Set();
    const look = () => { let n = 0; for (const m of meshesOf(s.tape)) { if (seen.has(m.M)) continue; seen.add(m.M); n++; verts += m.M.verts; bad += [m.x, m.y, m.z, m.s].filter((v) => !Number.isFinite(v)).length + (m.M.verts > 0 && m.I.length > 0 ? 0 : 1); for (let i = 0; i < m.uv.length; i++) if ((m.uv[i] & 0x7c00) === 0x7c00) halves++; } return n; };
    C.tallFlush(); s.draw(); tallMeshes = look(); tallGroups = new Set(T.filter((t) => t[3]).map((t) => `${t[0] >> 1},${t[1] >> 1}`)).size;
    const sample = [...T.keys()].filter((k) => T[k][4]).sort((a, b) => T[b][4] - T[a][4]).filter((_, i) => i % 6 === 0); lowTiles = sample.length;
    for (const k of sample) { await brought(C, k, stepping); s.draw({ x: 0, y: 3000, z: 0 }); lowMeshes += look(); const [L] = C.grid.values(); solids = Math.max(solids, L.length); odd = odd.concat(L.filter((e) => ![e[0], e[1], e[2], e[3], e[7], e[8]].every(Number.isFinite))); }
    for (const d of s.tape.draw.values()) if (![...d.m, ...(d.tested || [])].every(Number.isFinite)) bad++;
    if (s.tape.bad.length) errors.push(...s.tape.bad.slice(0, 3));
    programs = WorldK.of(W).E.facadeN();
    s.free();
  } finally { Runner.prototype.run = plain; console.error = error; }
  const refused = [...ends].filter(([e]) => e !== DONE);
  add('tall groups built', tallGroups > 100 && tallMeshes >= tallGroups && !refused.length && !errors.length, `${tallGroups} groups, ${tallMeshes} meshes; refused: ${JSON.stringify(refused)} ${errors.slice(0, 3).join('; ')}`);
  add('low tiles built', lowTiles > 50 && lowMeshes >= lowTiles && !refused.length && !errors.length, `${lowTiles} tiles brought in by flying to them, ${lowMeshes} meshes on the way; ${ends.get(DONE)} jobs done`);
  add('every number finite', verts > 1e6 && solids > 1000 && !bad && !halves && !odd.length, `${verts} vertices; ${bad} meshes or drawables with a number that isn't finite, ${halves} half floats past their range, ${odd.length} solid boxes not finite`);
  add('room left for the ways its walls are put together', programs > 20 && programs < 256 - NCELL - 24, `${programs} of ${256 - NCELL} facade programs`);
  const after = [...was].filter(([run]) => run.E).map(([run, at]) => [at, top(run)]);
  add('a city let go of gives back all its memory', after.length && after.every(([a, b]) => a === b), after.map(([a, b]) => `the heap's next free place: ${a} before, ${b} after`).join('; '));
  return out;
}
