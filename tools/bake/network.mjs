// A place's road network worked out from its data, for the bakes (all.mjs, net.mjs, restamp.mjs) and the tests: its roads.bin.gz, osm.json and structures.json made into roads, graded, their decks
// and tunnels fitted, and written as the game reads them (netFile.mjs, assets/real/<id>/net.bin.gz). The game never does this: a World whose place has no stored network it can use says so and stops.
// Loading this file lends a World built here the means (src/netBake.js NET): the bakes' Worlds, which the layout is baked from, and the tests' without the layout.
// Its text and that of what it calls (NET_CODE) is part of the network's stamp (stamps.mjs): change it, bake again or stamp anew. The node suite's netbake check works the network out afresh and
// compares it with the stored one, byte for byte, which catches code the stamp leaves out.
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { decodeRoadnet, way, MINOR, MINOR_KINDS } from './roadnet.mjs';
import { encodeNet, NET_V } from './netFile.mjs';
import { hashBytes } from '../../src/layout/setbacks.js';
import { idBytes } from '../../src/gunzip.js';
import { NET } from '../../src/netBake.js';
import { resample, gradeReal } from '../../src/netGrade.js';
import { inStuntCut } from '../../src/stuntPark.js';
import { inAirport, KEEP_ROAD as KEEP_M } from '../../src/airportGround.js'; /* (KEEP_M: a real place's roads keep this far outside the airport's fence and its lights' rows) */
import { decksOverRails } from '../../src/layout/rails.js';
import { twinWidths } from '../../src/layout/twins.js';
import { diveTubes } from '../../src/layout/tubes.js';
import { naturalGround } from '../../src/layout/rules.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
// what works the network out: its text is part of the stamp. (kern/airportPlan.h: where the airport lies; the ground itself is C++'s too, kern/field.cpp, left to the netbake suite)
export const NET_CODE = ['tools/bake/network.mjs', 'tools/bake/netFile.mjs', 'tools/bake/roadnet.mjs', 'src/netGrade.js', 'src/roadgrade.js', 'src/junctions.js', 'src/noise.js', 'kern/airportPlan.h',
  'src/layout/tubes.js', 'src/layout/rails.js', 'src/layout/twins.js', 'src/layout/rules.js', 'src/layout/format.js'];
// a place's roads as OpenStreetMap has them, and its mapped structures (what OSM tags each tunnel, the surveyed decks: tools/roads/structures.py), where meta.json names them
const MAPPED = new Map();
function mapped(id) {
  if (!MAPPED.has(id)) { const d = `${REPO}assets/real/${id}/`, b = gunzipSync(readFileSync(d + 'roads.bin.gz')), f = JSON.parse(readFileSync(d + 'meta.json', 'utf8')).structures; MAPPED.set(id, { roadnet: decodeRoadnet(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), structures: f ? JSON.parse(readFileSync(d + f, 'utf8')) : null }); }
  return MAPPED.get(id);
}

// ---- the stamp
// the key: the place's data (dataHash: realworld.js netData), the code's text (NET_CODE's, in order), the stunt sites
// (their cut and pads: found from the data at load, cut out of the network) and the core's size
export const netCode = (texts) => hashBytes(new TextEncoder().encode(texts.join('\u0000')));
export function netKey(dataHash, texts, w) {
  const sp = w.stuntPlan ? JSON.stringify({ cut: w.stuntPlan.cut, pads: w.stuntPlan.pads }) : '';
  return dataHash + '-' + netCode(texts) + '-' + hashBytes(new TextEncoder().encode(sp + '|' + w.half + '|' + NET_V));
}
// the data's part of the key: roads.bin and hi.bin's bytes (gzipped, as fetched; and fine.bin's, the measured ground's
// fine residuals, where meta names it: fineGround.js), meta, the OSM data the network reads (and the mapped structures,
// where meta names them: tools/roads/structures.py)
// and the place's settings (LOCATIONS': as they were when the place was first loaded, locJSON)
const LOC0 = new Map();
export const locJSON = (loc) => LOC0.get(loc.id) ?? (LOC0.set(loc.id, JSON.stringify({ ...loc, img: undefined })), LOC0.get(loc.id));
export function netData(roadsZ, hiZ, meta, osm, loc, fineZ = null, structs = null) { /* (structs: the mapped structures, where meta names them: realworld.js) */
  const t = JSON.stringify([meta, osm?.rails, osm?.bridges]) + locJSON(loc) + (structs ? JSON.stringify(structs) : '');
  return [idBytes(roadsZ), new Uint8Array(hiZ), new TextEncoder().encode(t), ...(fineZ ? [new Uint8Array(fineZ)] : [])].map(hashWide).join('');
}
// a stamp's first two parts as a place's files and today's code make them (the third, the stunt sites', takes a World); a World's whole
const texts = () => NET_CODE.map((f) => readFileSync(REPO + f, 'utf8'));
export function netToday(loc) {
  const d = `${REPO}assets/real/${loc.id}/`, rd = (f) => readFileSync(d + f), js = (f) => JSON.parse(rd(f)), meta = js('meta.json');
  return netData(rd('roads.bin.gz'), rd('hi.bin.gz'), meta, js('osm.json'), loc, meta.fine ? rd(meta.fine) : null, meta.structures ? js(meta.structures) : null) + '-' + netCode(texts());
}
export const netStamp = (w) => netKey(netToday(w.loc).split('-')[0], texts(), w);
// a hash of bytes, four of hashBytes' side by side (each of every fourth word: megabytes at each load), then of those
function hashWide(u8) {
  const n = u8.byteLength >> 4, w = (u8.byteOffset & 3) === 0 ? new Int32Array(u8.buffer, u8.byteOffset, n * 4) : new Int32Array(u8.slice(0, n * 16).buffer), P = 0x01000193; let a = 0x811c9dc5 | 0, b = a ^ 1, c = a ^ 2, d = a ^ 3;
  for (let i = 0; i < n * 4; i += 4) { a = Math.imul(a ^ w[i], P); b = Math.imul(b ^ w[i + 1], P); c = Math.imul(c ^ w[i + 2], P); d = Math.imul(d ^ w[i + 3], P); a ^= a >>> 15; b ^= b >>> 15; c ^= c >>> 15; d ^= d >>> 15; }
  return hashBytes(u8.subarray(n * 16), hashBytes32(Int32Array.of(a, b, c, d, u8.byteLength)));
}
const hashBytes32 = (A) => parseInt(hashBytes(new Uint8Array(A.buffer)), 16);

// Road network for the World: every mapped road inside the core map (roads.bin, roadnet.js), so the road meshes,
// terrain carving, painting and car traffic all work on them. Each road keeps its junctions as exact points
// (rd.jn: [point index, node id] pairs: the ways meeting there share the node id), so grading meets them at one
// height and traffic can turn from one road onto the next. Resampled to loc.roads.step metres between junctions.
// Tunnels too (rd.tunnel: graded under the ground, roads.js; drawn as tubes). No fields, no rail line.
function network(w) {
  const { loc, osm } = w.real, { roadnet: R, structures } = mapped(loc.id);
  const MINOR_STEP = Math.max(12, (loc.roads || {}).step || 8);
  const lim = w.half + 300, roads = [], kinds = ['highway', 'main', 'main', 'street'];
  const spans = (osm.bridges || []).map((b) => ({ ax: b.a[0], az: b.a[1], dx: b.b[0] - b.a[0], dz: b.b[1] - b.a[1] }));
  const step = (loc.roads || {}).step || 8;
  const ok = (x, z) => Math.abs(x) < lim && Math.abs(z) < lim && !inAirport(x, z, KEEP_M) && !inStuntCut(w.stuntPlan, x, z); // (inside the core, off the game's airport, not across a stunt site)
  /* (the measured roads (#603 step 4c): a one-way highway (a motorway's or trunk's ramp) with 1 or 2 lanes and no OSM width is as wide as its lanes, not its
     class: a 1-lane motorway_link was drawn 10.5 m wide (bake.py HWIDTH), metres over the carriageways beside it at a diverge, so the
     strip they share stood on two levels (Bruckner Expwy, -7,-9). A way with no lanes tag takes them from the one-way way of its class
     it runs on from, end to end (OSM splits a ramp at its bridge)) */
  const laneOf = structures ? lanesFromChains(R, way) : null;
  for (let k = 0; k < R.ways; k++) {
    const W = way(R, k);
    const minor = W.cls >= MINOR, kind = minor ? MINOR_KINDS[W.cls - MINOR] : kinds[W.cls]; let width = Math.min(W.width, W.cls === 0 ? 12 : 9);
    const nl = laneOf ? laneOf[k] : 0; if (nl && !minor && W.cls === 0 && W.oneway && nl <= LANES_NARROW && Math.abs(W.width - CLASS_W[W.cls]) < 0.13) width = Math.min(width, nl * LANE_W[W.cls] + LANE_EDGE);
    /* (with the mapped structures (the measured roads' switch on, #603 step 4): a tunnel only where OSM tags one (tunnel=yes, culvert); a
       building passage, or a way on a negative layer with no tunnel tag (a road in a trench, under an overpass), is at grade) */
    const tunnel = W.tunnel && (!structures || /^(yes|culvert)$/.test(structures.tunnels[k]?.[0] ?? 'yes'));
    const props = { kind, width, real: true, oneway: W.oneway, lanes: W.lanes, roundabout: W.roundabout, layer: W.layer, cls: W.cls, ...(tunnel ? { tunnel: true } : {}), ...(minor ? { minor: true, surf: W.surf } : {}) }; // (minor: off the street network, roads.js)
    if (W.ys) { // a bridge over water with baked deck heights (bake.py bridge_profiles): keep them, no pillars under the suspended spans
      const pts = []; for (let i = 0; i < W.n; i++) pts.push(new THREE.Vector3(R.x[W.s + i], W.ys[i], R.z[W.s + i]));
      const rp = resample(pts, step), span = rp.map((p) => spans.some((b) => { const L2 = b.dx * b.dx + b.dz * b.dz, t = ((p.x - b.ax) * b.dx + (p.z - b.az) * b.dz) / L2; return t > 0.02 && t < 0.98 && Math.abs((p.x - b.ax) * b.dz - (p.z - b.az) * b.dx) / Math.sqrt(L2) < 30; }));
      const jn = []; if (R.node[W.s] >= 0) jn.push([0, R.node[W.s]]); if (R.node[W.s + W.n - 1] >= 0) jn.push([rp.length - 1, R.node[W.s + W.n - 1]]);
      const dMb = structures?.decks?.[k], deckMb = dMb ? deckStations(R, W, dMb) : null; /* (the survey's heights on a landmark's span too, tubes.js smoothDecks) */
      roads.push({ pts: rp, ...props, bridge: rp.map(() => true), span, baked: true, jn, ...(structures ? { mapped: true } : {}), ...(deckMb ? { deckM: deckMb } : {}) });
      continue;
    }
    // runs inside the core (a road can leave and come back: split it), resampled between its junctions
    let cur = null; const runs = [];
    // the way's shape: its junctions and ends, and the points between them that bend it by more than 0.5 m (OSM
    // traces a street every few metres: kept whole, NYC's roads had 770k points, twice the triangles)
    const keep = new Uint8Array(W.n); keep[0] = keep[W.n - 1] = 1; for (let i = 0; i < W.n; i++) if (R.node[W.s + i] >= 0) keep[i] = 1;
    const dp = (a, b) => { if (b - a < 2) return; let m = -1, md = 0.5; const ax = R.x[W.s + a], az = R.z[W.s + a], dx = R.x[W.s + b] - ax, dz = R.z[W.s + b] - az, L = Math.hypot(dx, dz) || 1;
      for (let i = a + 1; i < b; i++) { const d = Math.abs((R.x[W.s + i] - ax) * dz - (R.z[W.s + i] - az) * dx) / L; if (d > md) { md = d; m = i; } }
      if (m >= 0) { keep[m] = 1; dp(a, m); dp(m, b); } };
    { let a = 0; for (let i = 1; i < W.n; i++) if (keep[i]) { dp(a, i); a = i; } }
    for (let i = 0; i < W.n; i++) {
      if (!keep[i]) continue;
      const x = R.x[W.s + i], z = R.z[W.s + i], nd = R.node[W.s + i];
      /* (and the way from the last point to this one through the airport's fence, both ends outside it: a highway across the
         fence's corner between two points tens of metres apart stood on it, NYC, #358) */
      const across = cur && cur.pts.length && (() => { const q = cur.pts[cur.pts.length - 1], m = Math.ceil(Math.hypot(x - q.x, z - q.z) / 4); for (let t = 1; t < m; t++) if (inAirport(q.x + (x - q.x) * t / m, q.z + (z - q.z) * t / m, KEEP_M)) return true; return false; })();
      if (across) { cur.cut[1] = true; runs.push(cur); cur = null; }
      if (!ok(x, z)) { if (cur) { cur.cut[1] = true; runs.push(cur); cur = null; } continue; }
      if (!cur) cur = { pts: [], jn: [], cut: [i > 0, false] }; // (cut: whether the airport or a stunt site cut the way at this run's start, its end)
      const p = new THREE.Vector3(x, 0, z);
      if (cur.pts.length) { // fill to the step from the last point (shape points are kept too: a bend stays a bend)
        const a = cur.pts.at(-1), m = Math.ceil(Math.hypot(x - a.x, z - a.z) / (minor ? MINOR_STEP : step)); // (a way off the street network: every MINOR_STEP m, a gentle lane or track)
        for (let j = 1; j < m; j++) cur.pts.push(a.clone().lerp(p, j / m));
      }
      if (nd >= 0) cur.jn.push([cur.pts.length, nd]);
      cur.pts.push(p);
    }
    if (cur) runs.push(cur);
    for (const { pts: rp, jn, cut } of runs) {
      if (rp.length < 2 || (rp.length < 3 && !jn.length)) continue;
      let hs = rp.map((p) => w.rawHeight(p.x, p.z));
      if (W.bridge) { const a = hs[0], b = hs.at(-1); hs = hs.map((_, i) => a + (b - a) * (i / Math.max(1, hs.length - 1)) + 0.6); }
      else { const n = hs.length; for (let it = 0; it < 3; it++) hs = hs.map((h, i) => (hs[Math.max(0, i - 1)] + h * 2 + hs[Math.min(n - 1, i + 1)]) / 4); }
      rp.forEach((p, i) => (p.y = Math.max(hs[i], w.waterLevel + 0.6)));
      // (a tunnel cut where it's still underground: that end comes up to the ground (roads.js: not under there), so the
      // road ramps down to a portal instead of starting at the bottom of a hole, #358)
      const pY = tunnel && structures?.tunnels[k]; // (a mapped portal's measured height, at the way's own end: structures.py)
      const dM = W.bridge && structures?.decks?.[k]; // (its deck's measured heights, every dM[0] m along the way from its first point: tools/roads/dsm_decks.py, #603 step 4c; tubes.js smoothDecks)
      const deckM = dM ? deckStations(R, W, dM) : null;
      roads.push({ pts: rp, ...props, bridge: rp.map(() => W.bridge), jn, ...(tunnel && (cut[0] || cut[1]) ? { cutEnds: cut } : {}), ...(pY?.[3] != null && !cut[0] ? { portalA: pY[3] } : {}), ...(pY?.[4] != null && !cut[1] ? { portalB: pY[4] } : {}), ...(W.bridge && structures ? { mapped: true } : {}), ...(deckM ? { deckM } : {}) }); /* (mapped: a bridge OSM maps, not a deck the network adds: the mapped structures' decks, tubes.js deckEnvelope) */
    }
  }
  // longest first: roads[0] is what the World calls "the road"; the ways off the street network after every street
  // (their rank: where one overlaps a street, RoadSurface holds the street's surface)
  roads.sort((a, b) => (a.minor ? 1 : 0) - (b.minor ? 1 : 0) || b.pts.length - a.pts.length);
  return { roads, towns: [], fields: [], rail: null, areas: w.real.plazaList(w) };
}

// (the measured roads: each way's lanes, a one-way highway's or main road's with no lanes tag taken from the one-way way of its class it
// runs on from end to end (one only, either way), passed along a chain of them; 0 where none says)
const CLASS_W = [10.5, 7.5, 6.5, 5], LANE_W = [3.5, 3.3, 3.3, 3], LANE_EDGE = 1, LANES_NARROW = 2; /* (CLASS_W: bake.py HWIDTH, the class's width with no width tag) */
function lanesFromChains(R, way) { const out = new Uint8Array(R.ways), W = [], ends = new Map(), add = (nd, k) => { if (nd < 0) return; (ends.get(nd) || ends.set(nd, []).get(nd)).push(k); };
  for (let k = 0; k < R.ways; k++) { const w = way(R, k); W.push(w); out[k] = w.lanes || 0; if (w.cls >= MINOR || w.cls > 2 || !w.oneway) continue; add(R.node[w.s], k); add(R.node[w.s + w.n - 1], k); }
  for (let pass = 0; pass < 8; pass++) { let any = false;
    for (let k = 0; k < R.ways; k++) { const w = W[k]; if (out[k] || w.cls >= MINOR || w.cls > 2 || !w.oneway) continue; const a = R.node[w.s], b = R.node[w.s + w.n - 1];
      const prev = (ends.get(a) || []).filter((j) => j !== k && W[j].cls === w.cls && R.node[W[j].s + W[j].n - 1] === a), next = (ends.get(b) || []).filter((j) => j !== k && W[j].cls === w.cls && R.node[W[j].s] === b);
      const L = [prev.length === 1 ? out[prev[0]] : 0, next.length === 1 ? out[next[0]] : 0].filter(Boolean); if (L.length) { out[k] = Math.min(...L); any = true; } }
    if (!any) break; }
  return out; }
// (a way's deck stations from structures.json "decks" ([step, cm, ...] from its first point): [x, z, y (m, NaN unmeasured), ...])
function deckStations(R, W, dM) { const out = [], st = dM[0]; let s = 0, q = 1; for (let i = 0; i + 1 < W.n && q < dM.length; i++) { const ax = R.x[W.s + i], az = R.z[W.s + i], l = Math.hypot(R.x[W.s + i + 1] - ax, R.z[W.s + i + 1] - az); while (q < dM.length && (q - 1) * st <= s + l + 1e-6) { const f = l > 0 ? ((q - 1) * st - s) / l : 0; out.push(ax + (R.x[W.s + i + 1] - ax) * f, az + (R.z[W.s + i + 1] - az) * f, dM[q] == null ? NaN : dM[q] / 100); q++; } s += l; } return out; }

// The network worked out (World.layoutNet, when no bake matches): twin carriageways each narrowed to fit beside the other
// (twins.js); every road graded on the layout's natural ground (rules.js naturalGround); a road's deck carried over a
// railway's bed beside it (rails.js); tunnels dived under the natural ground and the streets over them (tubes.js).
// -> { bytes (encodeNet's, keyed `key`), areas }
export function workOutNet(w, key) {
  const net = network(w), twins = twinWidths(net.roads), ng = naturalGround(w);
  gradeReal(w, net, ng, false);
  net.roads = decksOverRails(net.roads, w.real.osm?.rails, ng, !!w.real?.structures); /* (the mapped structures: a deck carried on over the bed across its way's end, its height then fitted over the tracks (tubes.js smoothDecks), #603 step 4c) */
  const dive = diveTubes(net.roads, ng, !!w.loc.city, w.loc.shore ? w.waterLevel : -Infinity, !!w.real?.structures, w.real?.structures ? w.real.osm?.rails : null); /* (the mapped structures: the measured roads' tunnels, #603 step 4; their decks fitted over the railways too, step 4c) */
  for (const rd of net.roads) delete rd.deckM; /* (the LiDAR's deck heights, read: not the network bake's, netBake.js stores plain values) */
  return { bytes: encodeNet(net.roads, key, { twins, dive }), areas: net.areas };
}

// what a World built here is lent: the layout's roads, stamped for today, and those without the layout
NET.make = (w) => { const { bytes, areas } = workOutNet(w, netStamp(w)); return { bytes, packed: new Uint8Array(gzipSync(bytes, { level: 1 })), areas }; };
NET.today = (w) => { const net = network(w); gradeReal(w, net); return net; };
