// The far forest canopy (#513): a real place's forests drawn past the reach of the trees' own pictures (flora.js), to the edge of its data square,
// from a baked file (tools/realworld/canopy.py: canopy.bin.gz). Opened here; which blocks are drawn, their meshes and their drawing are C++
// (kern/canopy.h), handed on by gfx/layers/flora.js. Settings > Whole city to the horizon (CANOPY_ON, with the far city's FAR_ON) turns it off:
// Flora's trees then reach as far as they did before.
import * as THREE from 'three';
import { Place } from './place.js';
import { placeLook } from './placeLook.js';
import { gunzipped } from './gunzip.js';
import { noWorld } from './worldK.js';
import { putIn } from './kernMod.js';

// Settings > Whole city and forests to the horizon (main.js sets it with farCity.js FAR_ON): off, none drawn, Flora's trees as far as before
export const CANOPY_ON = { on: true };

// canopy.bin: 'SKN1', uint32 header length, JSON header, then the blocks (canopy.py)
export function decodeCanopy(bytes) {
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'SKN1') throw new Error('canopy.bin: bad header');
  const hl = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true), hdr = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + hl)));
  const body = bytes.slice(8 + hl); // (own buffer: 2-byte aligned views)
  return { hdr, body };
}
export async function loadCanopy(id) {
  try {
    const r = await fetch(`assets/real/${id}/canopy.bin.gz`); if (!r.ok) return null;
    return decodeCanopy(new Uint8Array(await gunzipped(r)));
  } catch (e) { console.warn('[canopy]', e); return null; }
}

export class FarCanopy {
  // world: its group to draw in; data: decodeCanopy's; startR: the hand-off radius (m) (Flora.canopyR)
  constructor(world, data, startR) {
    const H = data.hdr, t = placeLook(world.loc?.id).canopy, tree = t ? [...new THREE.Color(t.tree).toArray(), t.mix] : [0, 0, 0, 0]; this.startR = startR; this.off = this.held = this.gone = false; // (off: this one hidden, whatever the setting: a test's A/B)
    const E = (this.E = noWorld().E), tmp = (A) => putIn(E, A, E.aalloc); this.group = new Place('canopy'); world.group.add(this.group); E.areset();
    this.p = E.cnNew(tmp(Float64Array.of(H.x0, H.z0, ...H.res, startR, world.real?.gain ?? 1, ...tree)), tmp(Int32Array.of(H.blocks.length, H.block, H.nb, H.res.length)), tmp(Int32Array.from(H.blocks.flat())), tmp(data.body), data.body.length) >>> 0;
  }
  get on() { return CANOPY_ON.on && !this.off; }
  // a layer draws it from here on, all of it made again; and lets it go (what it made dropped first: the pen's list of it is in there)
  hold() { this.held = true; this.E.cnAgain(this.p); }
  let() { this.held = false; if (this.gone) this.dispose(); }
  // the ground's white balance
  tint(x, y, z, w) { this.E.cnTint(this.p, x, y, z, w); }
  // a frame's records written: the camera; on: drawn; sink: how far into the ground (m); most: meshes made in it
  frame(x, z, on, sink, most) { this.E.cnFrame(this.p, x, z, on ? 1 : 0, sink, most); }
  dispose() { this.group.removeFromParent(); this.gone = true; if (this.p && !this.held) { this.E.cnFree(this.p); this.p = 0; } }
}
