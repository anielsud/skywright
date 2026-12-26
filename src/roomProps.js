// What stands about in the hangar (kern/props.h draws it): its shapes, once, and its pictures, small or big, fetched and decoded here (tools/hangar/props.mjs wrote both).
import { gunzip } from './gunzip.js';
import { putIn } from './kernMod.js';

const BASE = 'assets/hangar/', got = new Map(); let shapes = null;
const once = (k, f) => { let p = got.get(k); if (!p) { got.set(k, (p = f())); p.catch(() => got.delete(k)); } return p; };
const file = async (name) => { const r = await fetch(BASE + name); if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`); return r.arrayBuffer(); };
// how many, how long each is, then they themselves (webp), as they lie: their top row first
async function pictures(px) {
  const b = await file(`props_${px}.bin`), V = new DataView(b), n = V.getUint32(0, true), L = []; let at = 4 + n * 4;
  for (let i = 0; i < n; i++) { const k = V.getUint32(4 + i * 4, true); L.push(createImageBitmap(new Blob([new Uint8Array(b, at, k)], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })); at += k; } return Promise.all(L);
}
// all there is to draw them, px: how big their pictures; few: as Low has them. Kept once in: the hangar is drawn afresh each time a flight ends
export async function roomProps(px, few) { const [f, images] = await Promise.all([once('shapes', async () => gunzip(new Uint8Array(await file('props.bin.gz')))), once(px, () => pictures(px))]); shapes ||= f; return { px, few, images }; }
// the shapes in the module E, before a layer of them is made there
let there = null;
export function propsIn(E) { if (there !== E) { E.areset(); if (!E.propsNew(putIn(E, shapes, E.aalloc), shapes.length)) throw new Error('assets/hangar/props.bin.gz: not what stands in the hangar'); E.atrim(); there = E; } return E; }
