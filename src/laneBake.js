// Traffic's lanes baked (#603 step 5): every lane's heights worked out once, by the bake (tools/bake/lanes.mjs), from the
// finished road surface its cars drive on: the layout's fine mesh (what physics stands on, layout/mesh.js physAt) where
// a chunk is baked, today's roads (World.groundAt) in a chunk that keeps them (a fallback). Decks and tubes keep the
// road's own heights (the network's, roads.js draws them from those), as before. The game then reads each lane's heights
// as they are: no lane point is lifted onto the layout when its chunk arrives (laneGraph.js onSurf, relevel) and no car
// asks the surface for its height each frame (vehicles.js pathPoint).
//
// assets/real/<id>/lanes.bin.gz (only for a place whose measured roads are on: tools/roads/place.mjs), little-endian:
//   uint32 header length, JSON header { v, key (the network's: World.netKey), lay (the layout's: its chunk files and mesh
//   code key, layKey), code (LANE_CODE's: laneCodeKey), n (lanes), P (lane points), S (lane segments), E (added points), N (= n) }, padded to 4;
//   then, each padded to 4 bytes:
//   dy int16 x P   per lane point (LaneGraph.lanes' order, each lane's points as LaneGraph.ensure makes them): its height
//                  minus the network's there (cm); 0 where not baked (a deck's, a tube's)
//   sg uint8 x S   per segment between two of a lane's points: how many points the bake added inside it; NONE: not baked
//                  (a deck's, a tube's, or one end on one: the road's own heights, a straight line, as before)
//   et uint16 x E  per added point: where along its segment (/ 65535)
//   ey int16 x E   and its height minus the straight line between its segment's ends' (as stored) there (cm)
//   nd int16 x N   per lane (N = n), at the junction it ends at: the surface's height at the junction's point minus its own
//                  road's height there (cm), NODE_NONE if none (a dead end, not baked): a turn from it through the junction
//                  (laneGraph.js turn) is the curve with that height in its middle
// The lanes are the network's (LaneGraph over World.net): the file is used only where its key is the World's network's
// and lay the layout's it loaded, and the counts are the graph's; else the game samples the surface as before.
export const LANES_V = 1, NONE = 255, NODE_NONE = -32768;
// what makes the lanes (their points: laneGraph.js) and this format: their text's hash is the header's code
// (tools/test/bakekeys.js checks it; the game checks the counts: LaneGraph.useBaked)
export const LANE_CODE = ['src/laneGraph.js', 'src/laneBake.js'];
export function laneCodeKey(texts) { let h = 0x811c9dc5; const s = texts.join('\u0000') + '|' + LANES_V; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(16).padStart(8, '0'); }
// sampling along a segment (m) and the most a stored lane may be off the surface between its points (m)
export const SAMPLE = 1, TOL = 0.02;
// the layout's part of the key: its chunk files (named by their bytes' hash) and the mesh code's key (index.mk)
export function layKey(index) {
  let h = 0x811c9dc5; const s = (index.v ?? '') + '|' + (index.mk ?? '') + '|' + (index.chunks || []).map((c) => c.file).join(',') + (index.ground ? '|' + JSON.stringify(index.ground) : '');
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}
const pad4 = (n) => (4 - (n % 4)) % 4;
const SPEC = (H) => [['dy', Int16Array, H.P], ['sg', Uint8Array, H.S], ['et', Uint16Array, H.E], ['ey', Int16Array, H.E], ['nd', Int16Array, H.N]];
// { key, lay, n, dy, sg, et, ey, nd } -> Uint8Array
export function encodeLanes(o) {
  const H = { v: LANES_V, key: o.key, lay: o.lay, code: o.code, n: o.n, P: o.dy.length, S: o.sg.length, E: o.et.length, N: o.nd.length };
  const hdr = new TextEncoder().encode(JSON.stringify(H)), hl = hdr.length + pad4(hdr.length + 4), specs = SPEC(H);
  let total = 4 + hl; for (const [, T, k] of specs) total += k * T.BYTES_PER_ELEMENT + pad4(k * T.BYTES_PER_ELEMENT);
  const out = new Uint8Array(total); new DataView(out.buffer).setUint32(0, hl, true); out.set(hdr, 4); out.fill(32, 4 + hdr.length, 4 + hl);
  let at = 4 + hl; for (const [name, T, k] of specs) { new T(out.buffer, at, k).set(o[name]); at += k * T.BYTES_PER_ELEMENT + pad4(k * T.BYTES_PER_ELEMENT); }
  return out;
}
export function lanesHeader(u8) { const hl = new DataView(u8.buffer, u8.byteOffset).getUint32(0, true); return JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + hl)).trim()); }
// Uint8Array -> { ...header, dy, sg, et, ey, nd } (the arrays copied out: their own buffers)
export function decodeLanes(u8) {
  const hl = new DataView(u8.buffer, u8.byteOffset).getUint32(0, true), H = lanesHeader(u8), o = { ...H }; let at = u8.byteOffset + 4 + hl;
  if (H.v !== LANES_V) throw new Error(`lanes v${H.v}, want ${LANES_V}`);
  for (const [name, T, k] of SPEC(H)) { o[name] = new T(u8.buffer.slice(at, at + k * T.BYTES_PER_ELEMENT)); at += k * T.BYTES_PER_ELEMENT + pad4(k * T.BYTES_PER_ELEMENT); }
  return o;
}
