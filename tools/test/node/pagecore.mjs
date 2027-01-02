// The page's own renderer (src/gfx/gfx.js), all of it, with a renderer made of maps (../tapecore.js) where its compiled core is: what a layer in JavaScript makes and what one in
// C++ makes come to the same place. pageCore() -> { gfx, C: its TapeCore, sent(): the packet so far, taken in }. What was drawn on a canvas is known by the canvas (Node draws nothing).
import { createGfx } from '../../../src/gfx/gfx.js';
import { TapeCore } from '../tapecore.js';
import { show } from '../../../src/showK.js';
import { noWorld } from '../../../src/worldK.js';
import { paramsOf } from '../../../src/gfx/matNames.js';
import { staged } from './stage.mjs';
import { stageOf } from '../../../src/gfx/stageK.js';
import { castersOf, shadowCfg } from '../../../src/gfx/quality.js';

export default async function module() { // (what vendor/gfx/skygfx.js gives: gfx.js coreModule)
  const mem = new WebAssembly.Memory({ initial: 64 }), size = new Map(), spare = [], C = new TapeCore(); let at = 16; C.owned = []; C.named = new Map();
  const malloc = (n) => { n = (n + 15) & ~15; const i = spare.findIndex((p) => size.get(p) >= n && size.get(p) < n * 2 + 4096); if (i >= 0) return spare.splice(i, 1)[0]; const p = at; at += n; const k = at - mem.buffer.byteLength; if (k > 0) mem.grow((k + 65535) >> 16); size.set(p, n); return p; }, free = (p) => { if (size.has(p)) spare.push(p); };
  const take = (o, n) => { if (n) { const dv = new DataView(mem.buffer, o, 16); C.apply(mem.buffer, o + 16, (n - 16) / 4, dv.getUint32(12, true)); for (const p of C.owned.splice(0)) free(p); } return 0; };
  return { get HEAPU8() { return new Uint8Array(mem.buffer); }, _malloc: malloc, _free: free, lengthBytesUTF8: () => 8, stringToUTF8() {}, UTF8ToString: () => '', _sg_web_create: () => 0, _sg_web_destroy() {}, _sg_last_error: () => 0, _sg_events: () => 0, _sg_submit: take, _sg_frame: take, _sg_tape: (o, n, k) => C.apply(mem.buffer, o, n / 4, k), _sg_web_texture_gl: () => 0, _sg_stats: () => 0, _sg_picture_format: () => 0, C };
}
export async function pageCore(pics = {}, plain = true) {
  const gfx = await createGfx({ id: 'c', width: 960, height: 540, addEventListener() {} }, { moduleUrl: import.meta.url }), C = gfx.module.C, mats = new Map(); gfx.uploadImage = (id, src) => { gfx.flush(); Object.assign(C.tex.get(id), { src, data: true }); }; gfx.caps.maxAnisotropy = 8; gfx.warmInfo = () => null; /* (nothing waits to be warmed) */
  const material = async (name) => { let k = mats.get(name); if (!k) { mats.set(name, (k = gfx.createMaterial(new Uint8Array(4), paramsOf(name)))); C.named.set(k, name); } return k; };
  // a layer by its definition, for a flight (more: what else its ctx has: hangar, tunnel): { ctx, frame(what the camera sees) -> how many records it sent, end() }
  const S = staged(gfx, C, { pics, plain }); const layer = async (def, flight, { caster = false, ...more } = {}) => {
    const K = S.view(flight), no = K.N.layers.get(def.id); if (no && K.E.layerKind(no) >= 0) caster = castersOf(shadowCfg(flight?.world?.qName) ? flight.world.qName : null).has(def.id); /* (one set up in C++ says itself what casts at this quality, kern/setup.h: so the one before it is told the same) */ const own = { instances: [], drawable: [], mi: [], texture: [], mesh: [] }, keep = (k, f) => (d) => { const id = f(d); own[k].push(id); return id; }, ctx = { gfx: Object.create(gfx, { createDrawable: { value: (d) => gfx.createDrawable({ ...d, cast: d.cast ?? caster }) } }), def, /* (layers.js: a caster's all cast) */ flight, own, on: true, casts: caster, caster, pen: null, letGo() {}, material, ...more,
      instances: keep('instances', gfx.createInstances), mesh: keep('mesh', gfx.createMesh), texture: keep('texture', gfx.createTexture), instance: keep('mi', gfx.createInstance), drawable: keep('drawable', (d) => gfx.createDrawable({ order: def.order, layers: def.bits, ...d, cast: caster })) };
    await def.create(ctx); gfx.flush(); const sent = (f) => { gfx.flush(); const n = C.records; f(); gfx.flush(); return C.records - n; };
    return { ctx, def, frame: (o) => sent(() => { def.update(ctx, o); show().frame(gfx, o); S.answer(); }), park: (on) => sent(() => { ctx.pen?.park(on); ctx.on = !on; }), end: () => sent(() => { ctx.pen?.drop(); def.dispose?.(ctx); for (const [k, f] of [['instances', 'destroyInstances'], ['drawable', 'destroyDrawable'], ['mi', 'destroyInstance'], ['texture', 'destroyTexture'], ['mesh', 'destroyMesh']]) for (const id of own[k].splice(0)) gfx[f](id); }) };
  };
  return { gfx, C, layer };
}
// how much of the session's heap is in use, block by block (kern/here.h worldUse)
export const inUse = () => { const { E } = noWorld(); E.areset(); E.atrim(); return `${new Float64Array(E.memory.buffer, E.worldUse(0) >>> 0, 4)[2]} blocks`; };
