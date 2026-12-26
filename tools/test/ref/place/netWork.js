// The network bake's work-out (netBake.js, #371): what a World runs to work its road network out when no bake matches,
// and what tools/bake/all.mjs runs to write net.bin.gz. Moved out of world.js (#405) with the natural ground it reads
// (rawHeight, shoreSnap), so world.js's drawing and streaming can change without staling every place's bake. This file
// is in NET_CODE (the bake's key): change it, re-bake. The node suite's netbake check works the network out afresh and
// compares it with the bake, byte for byte, which catches code the key leaves out.
import { smoothstep, lerp } from '../../../../src/noise.js';
import { gateLevel, levelOut, LEVEL_BOX } from './airportGround.js';
import { padsHeight } from '../../../../src/stuntPark.js';
import { gradeReal } from '../../../../src/netGrade.js';
import { decksOverRails } from '../../../../src/layout/rails.js';
import { twinWidths } from '../../../../src/layout/twins.js';
import { diveTubes } from '../../../../src/layout/tubes.js';
import { naturalGround } from '../../../../src/layout/rules.js';
import { encodeNet } from './netBake.js';

export const SHORE_UNDER = 0.5, SHORE_OVER = 0.3; // metres: see World.shoreSnap
// (World.shoreSnap: the height as everything uses it, at least SHORE_UNDER under the water or SHORE_OVER over it)
export const shoreSnap = (wl, h) => (h < wl ? Math.min(h, wl - SHORE_UNDER) : Math.max(h, wl + SHORE_OVER));
// World.rawHeight: the place's height with the airport, its landside road and the stunt sites levelled
export function rawHeight(w, x, z) {
  const h = w.height(x, z);
  // flatten airport
  const d = Math.abs(x) < LEVEL_BOX + (w.loc.padBlend || 700) && Math.abs(z) < LEVEL_BOX + (w.loc.padBlend || 700) ? levelOut(x, z) : Infinity; // (its footprint less the south-east corner, airportGround.js; past the blend from it, none of it: #371, 0.5 s of New York's load)
  const t = smoothstep(0, w.loc.padBlend || 700, d); // padBlend: a tighter apron, e.g. an airport on a narrow reef islet
  const a = gateLevel(w.gate, w.loc.rwyH, x, z, lerp(w.loc.rwyH, h, t)); // (and along the landside road out to the gate: airportGround.js)
  return w.stuntPlan ? padsHeight(w.stuntPlan.pads, x, z, a) : a; // the stunt sites' levelled ground (after the airport's: a park can sit near it)
}
// The network worked out (World.layoutNet, when no bake matches): twin carriageways each narrowed to fit beside the other
// (twins.js); every road graded on the layout's natural ground (rules.js naturalGround); a road's deck carried over a
// railway's bed beside it (rails.js); tunnels dived under the natural ground and the streets over them (tubes.js).
// -> { bytes (encodeNet's, keyed `key`), areas }
export function workOutNet(w, key) {
  const net = w.real.network(w), twins = twinWidths(net.roads), ng = naturalGround(w);
  gradeReal(w, net, ng, false);
  net.roads = decksOverRails(net.roads, w.real.osm?.rails, ng, !!w.real?.structures); /* (the mapped structures: a deck carried on over the bed across its way's end, its height then fitted over the tracks (tubes.js smoothDecks), #603 step 4c) */
  const dive = diveTubes(net.roads, ng, !!w.loc.city, w.loc.shore ? w.waterLevel : -Infinity, !!w.real?.structures, w.real?.structures ? w.real.osm?.rails : null); /* (the mapped structures: the measured roads' tunnels, #603 step 4; their decks fitted over the railways too, step 4c) */
  for (const rd of net.roads) delete rd.deckM; /* (the LiDAR's deck heights, read: not the network bake's, netBake.js stores plain values) */
  return { bytes: encodeNet(net.roads, key, { twins, dive }), areas: net.areas };
}
