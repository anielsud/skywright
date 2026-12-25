// Two pages for tools/test/airdraw.js: the page's own renderer (src/gfx/gfx.js), all of it, over one made of maps (../../tapecore.js) where its compiled core is. One runs
// the layers of this folder, one the game's (C++ through the pen): what each makes comes to the same kind of place. A picture put up from a canvas is known by the canvas
// (Node draws none); a row read back from the sky's table is made up, the same for both pages when they ask for it as often.
import { show } from '../../../../src/showK.js';
import { createGfx } from '../../../../src/gfx/gfx.js';
import { TapeCore } from '../../tapecore.js';
import { paramsOf } from '../../../../src/gfx/matNames.js';
import { mulberry32 } from '../../../../src/noise.js';
import { staged } from '../../node/stage.mjs';

export default async function module() { // (what vendor/gfx/skygfx.js gives: gfx.js coreModule)
  const mem = new WebAssembly.Memory({ initial: 64 }), size = new Map(), spare = [], C = new TapeCore(); let at = 16; C.owned = []; C.named = new Map();
  const malloc = (n) => { n = (n + 15) & ~15; const i = spare.findIndex((p) => size.get(p) >= n && size.get(p) < n * 2 + 4096); if (i >= 0) return spare.splice(i, 1)[0]; const p = at; at += n; const k = at - mem.buffer.byteLength; if (k > 0) mem.grow((k + 65535) >> 16); size.set(p, n); return p; }, free = (p) => { if (size.has(p)) spare.push(p); };
  const take = (o, n) => { if (n) { const dv = new DataView(mem.buffer, o, 16); C.apply(mem.buffer, o + 16, (n - 16) / 4, dv.getUint32(12, true)); for (const p of C.owned.splice(0)) free(p); } return 0; };
  return { get HEAPU8() { return new Uint8Array(mem.buffer); }, _malloc: malloc, _free: free, lengthBytesUTF8: () => 8, stringToUTF8() {}, UTF8ToString: () => '', _sg_web_create: () => 0, _sg_web_destroy() {}, _sg_last_error: () => 0, _sg_events: () => 0, _sg_submit: take, _sg_frame: take, _sg_tape: (o, n, k) => C.apply(mem.buffer, o, n / 4, k), _sg_web_texture_gl: () => 0, C };
}
export async function page(flight, casts = false, pics = {}) {
  const gfx = await createGfx({ id: 'c', width: 960, height: 540, addEventListener() {} }, { moduleUrl: import.meta.url }), C = gfx.module.C, mats = new Map(), asked = new Map();
  gfx.uploadImage = (id, src) => { gfx.flush(); Object.assign(C.tex.get(id), { src, data: true }); }; gfx.caps.maxAnisotropy = 8;
  gfx.readback = async (target, x, y, w, h) => { gfx.flush(); if (!C.target.has(target)) C.no(`read back from ${target}, which isn't there`); const k = asked.get(y) || 0; asked.set(y, k + 1); const r = mulberry32(y * 1000 + k), tint = [r(), r(), r()], data = new Float32Array(w * h * 4); for (let i = 0; i < data.length; i += 4) { const c = 0.5 + 0.5 * Math.cos(i / data.length * 6.283 + k); for (let a = 0; a < 3; a++) data[i + a] = tint[a] * (0.4 + c * c) + r() * 0.02; data[i + 3] = 0.3 + 0.4 * r(); } return { data }; };
  const material = async (name) => { let k = mats.get(name); if (!k) { mats.set(name, (k = gfx.createMaterial(new Uint8Array(4), paramsOf(name)))); C.named.set(k, name); } return k; };
  const S = staged(gfx, C, { pics }); const layer = async (def, o = {}) => { S.view(flight.world);
    const own = { instances: [], drawable: [], mi: [], texture: [], mesh: [] }, keep = (k, f) => (d) => { const id = f(d); own[k].push(id); return id; }, ctx = { gfx, def, flight, scene: flight.scene, own, on: true, casts, caster: casts, pen: null, letGo() {}, material,
      instances: keep('instances', gfx.createInstances), mesh: keep('mesh', gfx.createMesh), texture: keep('texture', gfx.createTexture), instance: keep('mi', gfx.createInstance), drawable: keep('drawable', (d) => gfx.createDrawable({ order: def.order, layers: def.bits, ...d, cast: casts })), ...o };
    await def.create(ctx); gfx.flush(); const sent = (f) => { gfx.flush(); const n = C.records; f(); gfx.flush(); return C.records - n; };
    return { ctx, def, frame: (q) => sent(() => { def.update(ctx, q); show().frame(gfx, q); S.answer(); }), park: (on) => sent(() => { ctx.pen?.park(on); ctx.on = !on; if (ctx.pen) return; if (on) { gfx.flush(); ctx.was = own.drawable.filter((d) => C.draw.get(d).shown); } if (ctx.was.length) gfx.visibility(ctx.was, !on); }), /* (layers.js park, resume) */
      end: () => sent(() => { ctx.pen?.drop(); def.dispose?.(ctx); for (const [k, f] of [['instances', 'destroyInstances'], ['drawable', 'destroyDrawable'], ['mi', 'destroyInstance'], ['texture', 'destroyTexture'], ['mesh', 'destroyMesh']]) for (const id of own[k].splice(0)) gfx[f](id); }) };
  };
  return { gfx, C, layer };
}
