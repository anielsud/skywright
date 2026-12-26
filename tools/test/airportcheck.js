// The airport's furniture (src/airportKit.js, #227): built at every place, nothing solid on a runway, taxiway or the
// apron, lamps and signs at sensible heights over the real ground, the landside gate where roads.js expects it, and
// a budget on what the airfield adds (triangles); and all of it the JavaScript's it was, number for number. Node tier: builds each place's World (node/world.mjs).
import { worldAt } from './node/world.mjs';
import { Color } from 'three';
import { LOCATIONS, STANDS, RWY } from '../../src/world.js';
import * as kitNow from '../../src/airportKit.js';
import { airport } from '../../src/sitesK.js';
import { FIELD, airportWas } from './ref/airfieldWas.js';
import * as kitThen from './ref/place/airportKit.js';
import { buildAirportGround as groundWas, infieldPaint as paintWas } from './ref/place/airportGround.js';
import { farToo } from '../../src/airportPlan.js';
import { airportModel } from '../../src/placeModels.js';
import { inAirport, KEEP_PARTS, infieldPaint } from '../../src/airportGround.js';
import { Builder } from '../../src/buildings.js';
const { airportGate } = kitNow, { buildAirfieldKit: kitWas } = kitThen;

export const nodeSuite = { files: ['kern/airport.h', 'kern/airportPlan.h', 'kern/sitesBuild.h', 'kern/placeData.h', 'vendor/kern/game.js', 'src/sitesK.js', 'src/airportKit.js', 'src/airportGround.js', 'src/airportPlan.js', 'src/placeModels.js', 'tools/models/airport.mjs', 'assets/models/places.bin.gz', 'src/world.js', 'src/launchpad.js', 'tools/test/airportcheck.js'], headless: true };
const PLACES = Object.values(LOCATIONS).filter((l) => l && !l.hidden).map((l) => l.id);
export function cases() { return PLACES.map((id) => ({ id, world: id, cost: 4 })); }

export async function runCase(c) {
  const { world: W } = await worldAt(c.id), out = [], y = W.loc.rwyH;
  const check = (name, ok, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: ok ? '' : why });
  const K = W.airfield, said = airport(W, airportModel(), RWY), now = airportWas(W, { air: said.air, airfield: said.kit, airportGround: said.ground }), [LP, LC] = now.lamps, nLamps = LP.length / 3;
  check('kit built', K && K.nSigns >= 20 && nLamps >= 100, `signs ${K?.nSigns}, lamps ${nLamps}`);
  if (!K) return out;
  // the numbers others build by (the launch complex: launchpad.js), and nothing drawn at no place at all
  const odd = ['ALS', 'LOC_Z'].filter((k) => { const a = kitThen[k], b = kitNow[k]; return typeof a === 'number' ? a !== b : Object.keys(a).some((q) => q !== 'name' && JSON.stringify(a[q]) !== JSON.stringify(b[q])); }); check('the airport plan\'s numbers as they were', !odd.length, odd.join(', '));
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
  const G = W.airportGround;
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
  const gBad = W.apronLife.filter((q) => loop(q) || onRwy(q) || (q.x < 100 && W.isPaved(q.x, q.z)));
  const sBad = STANDS.filter(([x, z]) => loop({ x: x + 2, z, hx: 16, hz: 14 })).map(([x, z]) => `(${x}, ${z})`);
  check('apron vehicle loop clear of the stands', !sBad.length, sBad.join('; '));
  check('ground equipment clear of the vehicle loop and runways', W.apronLife.length >= 30 && !gBad.length, `${W.apronLife.length} pieces; ${gBad.slice(0, 4).map((q) => `(${q.x}, ${q.z})`).join('; ')}`);
  // against the JavaScript it was (tools/test/ref/place), corner for corner: all that stands, near and far, what lies flat, the lamps, the signs, what is said of it
  const A = new Builder(), AF = farToo(A), TA = airportModel(); A.setFrame(0, y, 0, 0); AF.setFrame(0, y, 0, 0); A.append(TA.near); AF.append(TA.far); 
  const { E } = W.air, make = document.createElement, wide = (t) => { E.areset(); const b = new TextEncoder().encode(t + '\0'), q = E.aalloc(b.length) >>> 0; new Uint8Array(E.memory.buffer, q, b.length).set(b); return E.airWide(q); };
  document.createElement = (k) => { const c = make.call(document, k), get = c.getContext; if (k === 'canvas') c.getContext = (w) => { const g = get.call(c, w); return g && new Proxy(g, { get: (o, n) => (n === 'measureText' ? (t) => ({ width: wide(t) }) : o[n]), set: (o, n, v) => { o[n] = v; return true; } }); }; return c; }; /* (the signs' words as wide as the lettering they are painted with now) */
  const Gw = groundWas(Object.create(W, { detailTexture: { value: FIELD.detailTexture }, tileNoise: { value: FIELD.tileNoise } }), A, y, RWY), n1 = A.ni, Kw = kitWas(W, A, y, TA.signs); document.createElement = make; const tints = Kw.points.map((p) => new Color(p[3]).toArray()).flat();
  let n = 0, why = ''; const arr = (what, a, b) => { n += a.length; if (a.length !== b?.length) return `${what}: ${b?.length} numbers, not ${a.length}`; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return `${what}[${i}]: ${b[i]}, not ${a[i]}`; return ''; };
  const geo = (what, a, b, flat = false) => { let bad = Object.keys(a.attributes).sort().join() === Object.keys(b.attributes).sort().join() ? '' : `${what}: attributes ${Object.keys(b.attributes)}, not ${Object.keys(a.attributes)}`; for (const k in a.attributes) { let v = a.attributes[k].array; if (flat && k === 'normal') v = v.map((q) => (Math.abs(q) < 1e-15 ? 0 : q)); bad ||= arr(`${what} ${k}`, v, b.attributes[k]?.array); } return bad || (!a.index !== !b.index ? `${what}: index` : a.index ? arr(`${what} index`, a.index.array, b.index.array) : ''); };
  check('all that stands is as the JavaScript made it, near and far', !(why = geo('near', A.toGeometry(), now.near) || geo('far', AF.toGeometry(), now.far)), why);
  /* (three.js turned the flat pieces with a sine of 1 and a cosine of 6e-17: that is all their normals may differ by) */
  let bad2 = Gw.meshes.length === now.ground.meshes.length ? '' : `${now.ground.meshes.length} meshes, not ${Gw.meshes.length}`; Gw.meshes.forEach((m, i) => { const o = now.ground.meshes[i]; bad2 ||= m.name !== o.name || m.position.y !== o.position.y || m.receiveShadow !== o.receiveShadow || m.castShadow !== o.castShadow ? `${m.name}, now ${o.name}` : geo(m.name, m.geometry, o.geometry, i < 2); });
  check('what lies flat, and the fence', !bad2, bad2); check('the signs, the lamps', !(why = geo('signs', Kw.signs.geometry, now.kit.signs.geometry) || arr('lamps', Float32Array.from(Kw.points.flatMap((p) => p.slice(0, 3))), LP) || arr('lamps\' colours', Float32Array.from(tints), LC)), why);
  check('what is said of it', JSON.stringify([Gw.fenceSegs, Gw.roadPts, Gw.gate, Kw.solids, Kw.nSigns, Kw.signMat.map.image.height]) === JSON.stringify([now.ground.fenceSegs, now.ground.roadPts, now.ground.gate, now.kit.solids, now.kit.nSigns, now.kit.signMat.map.image.height]), 'the fence\'s pieces, the road\'s points, the gate, the solids or the picture');
  { const T = (f) => { const w = Object.create(W, { infieldTint: { value: null, writable: true }, loc: { value: W.loc } }); f(w, 0, 0, new Color()); return w.infieldTint.toArray(); }; check('the infield\'s colour', !(why = arr('tint', T(paintWas), T(infieldPaint))), why); }
  // budget: the furniture alone
  const tris = (A.ni - n1 + Kw.signs.geometry.attributes.position.count) / 3;
  check('kit budget', tris < 40000, `${Math.round(tris)} triangles (at most 40000)`);
  out.push({ name: `${c.id}: kit size (info)`, ok: true, why: `${Math.round(tris)} tris, ${K.nSigns} signs, ${nLamps} lamps; ${n} numbers compared` });
  return out;
}
