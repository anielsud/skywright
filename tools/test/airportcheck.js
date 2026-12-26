// The airport's furniture (kern/airport.h, #227): built at every place, nothing solid on a runway, taxiway or the
// apron, lamps and signs at sensible heights over the real ground, the landside gate where roads.js expects it, and
// a budget on what the airfield adds (triangles). Node tier: builds each place's World (node/world.mjs).
import { worldAt } from './node/world.mjs';
import { LOCATIONS, STANDS, RWY } from '../../src/world.js';
import { airportGate } from '../../src/airportKit.js';
import { airportOf } from './built.js';
import { airportWas } from './ref/airfieldWas.js';
import { airportModel } from '../models/placeModels.mjs';
import { inAirport, KEEP_PARTS } from '../../src/airportGround.js';

export const nodeSuite = { files: ['kern/airport.h', 'kern/airportPlan.h', 'kern/sitesBuild.h', 'kern/placeData.h', 'vendor/kern/game.js', 'kern/placeBuilt.h', 'tools/test/built.js', 'src/airportKit.js', 'src/airportGround.js', 'src/airportPlan.js', 'src/placeModels.js', 'tools/models/airport.mjs', 'assets/models/places.bin.gz', 'src/world.js', 'src/launchpad.js', 'tools/test/airportcheck.js'], headless: true };
const PLACES = Object.values(LOCATIONS).filter((l) => l && !l.hidden).map((l) => l.id);
export function cases() { return PLACES.map((id) => ({ id, world: id, cost: 4 })); }

export async function runCase(c) {
  const { world: W } = await worldAt(c.id), out = [], y = W.loc.rwyH;
  const check = (name, ok, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: ok ? '' : why });
  const K = airportOf(W), TA = airportModel(), { apronLife } = TA, now = airportWas(W), [LP, LC] = now.lamps, nLamps = LP.length / 3;
  check('kit built', K && K.nSigns >= 20 && nLamps >= 100, `signs ${K?.nSigns}, lamps ${nLamps}`);
  if (!K) return out;
  // nothing drawn at no place at all
  const lost = []; W.group.traverse((m) => { const P = m.geometry?.attributes?.position?.array; if (P?.length && P.some((v) => v !== v)) lost.push(`${m.name || m.type}: ${P.length / 3} corners`); }); check('nothing drawn at NaN', !lost.length, lost.join('; '));
  // nothing solid on pavement: sample each solid's footprint (a ring at its radius and its centre)
  const bad = [];
  for (const s of K.solids) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const x = s.x + Math.max(0, s.hx - 0.15) * i / 2, z = s.z + Math.max(0, s.hz - 0.15) * j / 2; /* (0.15: the hold signs, as wide as their words, reach 0.1 m over the 4 m of shoulder that counts as a connector beside its 22 m of tarmac) */
    if (W.isPaved(x, z) || W.groundAt(x, z).type === 'runway') { bad.push(`(${Math.round(s.x)}, ${Math.round(s.z)}) ${s.hx.toFixed(1)} x ${s.hz.toFixed(1)}`); i = j = 9; }
  }
  check('nothing solid on runways, taxiways or apron', !bad.length, bad.slice(0, 6).join('; '));
  // everything inside the box real places' buildings and the road network keep clear of (realBuildings.js, roads.js)
  const out_ = K.solids.filter((s) => [[-1, -1], [-1, 1], [1, -1], [1, 1]].some(([a, b]) => !inAirport(s.x + a * s.hx, s.z + b * s.hz))).map((s) => `(${Math.round(s.x)}, ${Math.round(s.z)})`);
  check('inside the airport no-go box', !out_.length, out_.slice(0, 6).join('; '));
  // lamps: above the ground under them, and not on stilts
  const lamps = [];
  for (let i = 0; i < LP.length; i += 3) { const [x, ly, z] = LP.subarray(i, i + 3), red = LC[i + 1] < 0.5, g = Math.max(W.heightAt(x, z), W.waterLevel); if (ly < g + 0.2 || ly > Math.max(g, y) + (red ? 20 : 9)) lamps.push(`(${Math.round(x)}, ${Math.round(z)}) ${(ly - g).toFixed(1)} m`); }
  check('lamps 0.2-9 m over the ground (masts 20)', !lamps.length, lamps.slice(0, 6).join('; '));
  // landside gate: outside roads.js's airport no-go box edge, at runway height (none on Bora Bora's islet)
  const gate = airportGate(W.loc);
  check('landside gate', c.id === 'islands' ? gate === null : gate && gate.x === KEEP_PARTS[1][1] && gate.h === y, JSON.stringify(gate));
  // the ground (airportGround.js): fence clear of pavement and the approach lights, the road out to the gate on level
  // ground at runway height, an infield tint that is plant- or earth-coloured (not sea or concrete)
  const G = K;
  const fenceBad = G.fenceSegs.filter(([x0, z0, x1, z1]) => [[x0, z0], [x1, z1]].some(([x, z]) => W.isPaved(x, z) || W.groundAt(x, z).type === 'runway'));
  check('fence built, off pavement', G.fenceSegs.length > 300 && !fenceBad.length, `${G.fenceSegs.length} segments, ${fenceBad.length} on pavement`);
  if (gate) {
    const off = G.roadPts.map(([x, z]) => [x, Math.abs(W.heightAt(x, z) - y)]).filter(([, d]) => d > 0.6);
    check('landside road level to the gate', !off.length, off.slice(0, 4).map(([x, d]) => `x ${x}: ${d.toFixed(1)} m`).join('; '));
  }
  const t = W.infieldTint;
  check('infield tint is ground, not sea or concrete', t.g >= t.b * 1.05 && t.r >= t.b, t.getHexString());
  // ground equipment: off the runways and taxiways, clear of the apron vehicles' loop (vehicles.js: x 120 / 250, z +-128)
  const loop = (q) => (Math.abs(q.z) < 128 + q.hz && (Math.abs(q.x - 120) < q.hx + 2.5 || Math.abs(q.x - 250) < q.hx + 2.5)) || (q.x > 120 - q.hx && q.x < 250 + q.hx && Math.abs(Math.abs(q.z) - 128) < q.hz + 2.5);
  const onRwy = (q) => Math.abs(q.z) < W.runways[0].len / 2 + 30 && W.runways.some((r) => Math.abs(q.x - r.x) < r.width / 2 + 2 + q.hx); // (groundAt calls every hard surface 'runway', the apron too)
  const gBad = apronLife.filter((q) => loop(q) || onRwy(q) || (q.x < 100 && W.isPaved(q.x, q.z)));
  const sBad = STANDS.filter(([x, z]) => loop({ x: x + 2, z, hx: 16, hz: 14 })).map(([x, z]) => `(${x}, ${z})`);
  check('apron vehicle loop clear of the stands', !sBad.length, sBad.join('; '));
  check('ground equipment clear of the vehicle loop and runways', apronLife.length >= 30 && !gBad.length, `${apronLife.length} pieces; ${gBad.slice(0, 4).map((q) => `(${q.x}, ${q.z})`).join('; ')}`);
  // the far stand-in: the stored one and what is built round it, no corner of it nowhere
  check('near and far', [now.near, now.far].every((g) => g.index.count > 300 && Object.values(g.attributes).every((a) => a.array.every((v) => v === v))), `${now.near.index.count}, ${now.far.index.count} corners`);
  // budget: the furniture alone
  const tris = (now.near.index.count - TA.near.idx.length + now.kit.signs.geometry.attributes.position.count) / 3;
  check('kit budget', tris < 40000, `${Math.round(tris)} triangles (at most 40000)`);
  out.push({ name: `${c.id}: kit size (info)`, ok: true, why: `${Math.round(tris)} tris, ${K.nSigns} signs, ${nLamps} lamps` });
  return out;
}
