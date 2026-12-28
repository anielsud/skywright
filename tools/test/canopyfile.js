// The far canopy's file for the suites: what is in it, read apart from the game's own reader (kern/placeTrees.h canopyOf); and a FarCanopy made of its bytes, unpacked
import * as THREE from 'three';
import { FarCanopy } from '../../src/farCanopy.js';
import { placeLook } from '../../src/placeLook.js';
import { noWorld } from '../../src/worldK.js';
import { putIn } from '../../src/kernMod.js';

export function decodeCanopy(bytes) { const hl = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true); return { bytes, hdr: JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + hl))), body: bytes.slice(8 + hl) }; }
export function farCanopy(world, { bytes }, startR) {
  const { E } = noWorld(), t = placeLook(world.loc?.id).canopy; E.areset(); const p = E.vgCanopy(putIn(E, bytes, E.aalloc), bytes.length, startR, world.real?.gain ?? 1, putIn(E, Float64Array.from(t ? [...new THREE.Color(t.tree).toArray(), t.mix, t.steep ?? 0] : [0, 0, 0, 0, 0]), E.aalloc)) >>> 0;
  if (!p) throw new Error('not a far canopy file'); return new FarCanopy(world, p, startR);
}
