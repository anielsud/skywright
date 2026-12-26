// Node suite: a vehicle as the renderer ends up with it (kern/build/show.h, src/gfx/layers/vehicleShow.js, tapecore.js), against what its lists and its paints say:
//   drawn      all of its triangles, once each, where they are: standing, flying, broken; the chase view's fewer, as close as it says; its loose pieces where they are
//   painted    each paint on the program it should be, with the numbers, the pictures and the depth it should have (as gfx/layers/vehicle.js gives one of three's materials)
//   built      the builder's: all there at once, all there after; and then on the programs a picture has at once
//   kept       nothing the renderer would refuse, nothing left behind
import { PLANE_FX } from '../../src/planeMaterials.js';
import * as THREE from 'three';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { Built } from '../../src/built.js';
import { again, dent, foldsOf, knocked, mend, scorch, tableOf } from './knocks.js';
import { uprightStage } from '../../src/launchStand.js';
import { BUILDER, FLIGHT, PICTURE, Shown, looseIn } from '../../src/gfx/layers/vehicleShow.js';
import { setup, makeInstance, leanOther, leanKind, frameParams } from './ref/airlayers/vehicle.js';
import { MATS, paramsOf } from '../../src/gfx/matNames.js';
import { CABIN } from '../../src/cabinLight.js';
import { LIVERIES, compile } from '../../src/liveries.js';
import { IDS } from '../../src/penIds.js';
import { SOLO } from '../../src/solo.js';
import { ODD } from './oddbuilds.js';
import { TapeCore } from './tapecore.js';

export const nodeSuite = { files: ['kern/build/*', 'kern/pen.h', 'kern/vehicle.cpp', 'kern/simplify.cpp', 'src/gfx/layers/vehicleShow.js', 'src/gfx/pen.js', 'src/paints.js', 'src/gfx/wornPicture.js', 'src/built.js', 'src/vesselK.js', 'kern/vessel.h', 'src/worksK.js', 'vendor/kern/works.js', 'tools/test/tapecore.js', 'tools/test/showk.js'] };
export const cases = ({ presets }) => [...presets, ...ODD].map((p, k) => ({ id: p.name, k, cost: 4 }));

const flat = { groundAt: () => ({ h: 0, n: new THREE.Vector3(0, 1, 0), type: 'grass' }), maxGround: () => 0, windAt: () => new THREE.Vector3(), night: false };
const NAMES = MATS.slice(1).filter((n) => /^vehicle_(low|lean|lamp)/.test(n)), IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
// a layer's context over a renderer of maps
function layer() {
  const C = new TapeCore(), c = C.ctx(undefined, true), tex = (o) => C.give('tex', IDS.take(1, 1), o); C.pics = new Map();
  Object.assign(c, { caster: true, scene: {}, own: { texture: [] }, texture: (d) => { const id = tex({ ...d }); c.own.texture.push(id); return id; } }); Object.assign(c.gfx, { core: C, flush() {}, uploadImage() {}, generateMipmaps() {}, textureData(id, d) { C.tex.get(id).data = d; }, destroyTexture(id) { C.given.delete('tex' + id); C.drop('tex', id); } }); return { C, c };
}
// ---- triangles as sums: how much of them, and where: their area, its middle, how it is spread. One cut up says the same
class Sum { constructor() { this.s = new Float64Array(10); this.n = 0; }
  tri(a, b, c) { const u = [0, 1, 2].map((k) => b[k] - a[k]), v = [0, 1, 2].map((k) => c[k] - a[k]), A = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2, S = this.s; this.n++; S[0] += A; const m = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3); for (let k = 0; k < 3; k++) S[1 + k] += A * m[k]; let i = 4; for (let p = 0; p < 3; p++) for (let q = p; q < 3; q++) S[i++] += (A * (9 * m[p] * m[q] + a[p] * a[q] + b[p] * b[q] + c[p] * c[q])) / 12; }
  add(o) { for (let k = 0; k < 10; k++) this.s[k] += o.s[k]; this.n += o.n; return this; } }
const at = (M, x, y, z) => [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]];
const apart = (A, B, tol) => { const R = Math.max(1, ...A.s.slice(1).map(Math.abs), ...B.s.slice(1).map(Math.abs)); if (Math.abs(A.s[0] - B.s[0]) > tol * Math.max(1, A.s[0])) return `${A.s[0].toFixed(4)} m² drawn, not ${B.s[0].toFixed(4)}`; for (let k = 1; k < 10; k++) if (Math.abs(A.s[k] - B.s[k]) > tol * R) return `spread ${k}: ${A.s[k]}, not ${B.s[k]}`; return ''; };
// what the renderer draws of it, in the vehicle's own space (inv: of the world); lean: how much of it on the lean programs
function drawn(C, inv, pick = () => true) {
  const S = new Sum(); S.lean = 0; for (const d of C.shown()) {
    if (/lamp|heat/.test(d.name) || !pick(d)) continue; const M = C.mesh.get(d.mesh), T = parts(C, d), pos = new Float32Array(M.bufs[0]), A = M.attrs.find((a) => a.slot === 8), cu = new Float32Array(M.bufs[A.buf]), w = A.stride / 4, m = new THREE.Matrix4().multiplyMatrices(inv, new THREE.Matrix4().fromArray(d.m)).elements, P = (i) => { const r = Math.round(cu[i * w + A.at / 4 + 3]) * 16; return at(m, ...at(T.subarray(r, r + 16), pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])); };
    if (d.from + d.count > M.nix) return `a drawable's corners to ${d.from + d.count} of ${M.nix}`; const was = S.s[0]; for (let k = d.from; k < d.from + d.count; k += 3) S.tri(P(M.ix[k]), P(M.ix[k + 1]), P(M.ix[k + 2])); if (d.name.startsWith('vehicle_lean')) S.lean += S.s[0] - was; }
  return S;
}
const parts = (C, d) => { const m = C.mi.get(d.mi), p = paramsOf(m.name).find(([n]) => n === 'parts'); return new Float32Array(C.tex.get(m.tex[p[1]]).data); };
// what its lists say there is, posed by its table; and its loose pieces
function listed(B, table) { const S = new Sum(); for (const b of [...B.batch.batches, ...knocked(B).flatMap((k) => B.hurtLots(k))]) { const P = b.geometry.attributes.position.array.slice(), ix = b.geometry.index.array.slice(); for (const r of b.ranges()) { const m = table.subarray(r.id * 16, r.id * 16 + 16); if (!m[15]) continue; const p = (k) => at(m, P[ix[k] * 3], P[ix[k] * 3 + 1], P[ix[k] * 3 + 2]); for (let k = r.is; k < r.is + r.ic; k += 3) S.tri(p(k), p(k + 1), p(k + 2)); } } return S; }
function loose(B) { const S = new Sum(), G = B.solidOf(); for (const q of B.solos) { if (q.what === SOLO.HUD || !q.visible) continue; const { P, ix, n } = G(q.node), p = (k) => { const i = ix ? ix[k] : k; return at(q.matrix.elements, P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); }; for (let k = 0; k < n; k += 3) S.tri(p(k), p(k + 1), p(k + 2)); } return S; }

// ---- its paints: what each program was given, as words (a picture: what it's of)
const NOT = new Set(['parts', 'heatA', 'heatB', 'heatC', 'clipP', 'nav']), num = (v) => +Math.fround(v).toPrecision(5), few = (A) => [...A].map(num).join(' ');
function worn(C, pics) { const by = new Map([...pics].map(([t, e]) => [e.id, t])), L = new Set(); for (const m of C.mi.values()) if (!/lamp|heat/.test(m.name)) { const P = paramsOf(m.name).filter(([n]) => !NOT.has(n)), s = m.state; L.add([m.name, ...P.map(([n, k]) => `${n}=${m.tex[k] !== undefined ? picOf(by.get(m.tex[k])) : m.par[k] ? few(m.par[k]) : '-'}`), `cull ${s.cull} ${s.writes} ${s.tests} ${s.both} ${s.back ? s.back.join('/') : ''}`].join('\n')); } return L; }
// the pictures there, as the page has them: { picture: { id } }. The texels and the scheme's numbers C++ put in itself: they must be the page's own
function held(C, S, B) {
  const by = new Map(), P = B.shop.paints.pics, eq = (t, id) => { const T = C.tex.get(id), d = t.image.data, a = new Uint8Array(d.buffer, d.byteOffset, d.byteLength), b = T?.data && new Uint8Array(T.data); return !!b && T.w === t.image.width && T.h === t.image.height && a.length === b.length && a.every((v, i) => v === b[i]); };
  for (const A of S.pics.L.values()) P.forEach((t, k) => { const id = t && A.E === B.shop.E ? A.E.albumHas(A.p, k) >>> 0 : 0; if (!id) return; if (t.image.data && !t.userData.rects && !eq(t, id)) C.no(`picture ${k}: other texels`); by.set(t, { id }); });
  if (LIVERIES[B.design.livery]) { const t = compile(B.design.livery).data, id = [...C.tex.keys()].find((i) => eq(t, i)); if (id) by.set(t, { id }); } return by;
}
const names = new WeakMap(); let nPic = 0; const picOf = (t) => { if (!t || !(t.image?.width > 0) || (t.image.width === 1 && t.image.height === 1)) return 'none'; if (!names.has(t)) names.set(t, ++nPic); return 'picture ' + names.get(t); };
// (as the page's own way of drawing one of three's materials says it: B's paints, whether it flies, and how its cabins are done)
async function wanted(B, { fine, room }) {
  const I = new Map(), T = new Map(), L = new Set(); let id = 0; const g = { flush() {}, uploadImage() {}, generateMipmaps() {}, textureData() {}, drawOrder() {}, destroyTexture() {}, setTexture: (m, n, t) => { I.get(m).p[n] = T.has(t) ? picOf(T.get(t)) : 'none'; }, setParam: (m, n, _, v) => { I.get(m).p[n] = few(typeof v === 'number' ? [v] : v); }, setState: (m, s) => { I.get(m).s = `cull ${{ none: 0, back: 1, front: 2 }[s.cull]} ${+s.depthWrite} ${+s.depthTest} ${+s.doubleSided} ${s.polygonOffset ? s.polygonOffset.join('/') : ''}`; } };
  const c = { gfx: g, material: async (n) => n, texture: () => ++id, instance: (name) => { I.set(++id, { name, p: {} }); return id; }, mesh: () => ++id, drawable: () => ++id }; await setup(c, true, false, fine); const own = new Set(), say = (m, name) => { const q = I.get(m); for (const [t, e] of c.veh.tex) T.set(e.id, t); return [name || q.name, ...paramsOf(q.name).filter(([n]) => !NOT.has(n)).map(([n]) => `${n}=${q.p[n] ?? '-'}`), q.s].join('\n'); };
  const set0 = g.setTexture; g.setTexture = (m, n, t, s) => { for (const [x, e] of c.veh.tex) T.set(e.id, x); set0(m, n, t, s); }; const nLiv = Math.max(0, ...B.batch.batches.map((b) => { const u = b.material.look?.livery && !b.material.transparent ? b.material.look.U.map((x) => (typeof x === 'function' ? x() : x)).find((x) => x.livN) : null; return u ? u.livN.value : 0; }));
  for (const b of B.batch.batches) { const m = b.material, f = fine && !room && ((m.look?.finish || m.look?.lamp) && !m.look.livery && !m.look.relief && !m.transparent), R = b.fold || f ? null : leanOther(c, own, m, b.geometry, b.ranges(), { livM: b.ranges().map((r) => [...b.at.subarray(r.id * 16, r.id * 16 + 16)]) }), whole = (mode) => { const q = makeInstance(c, m, own, mode, nLiv, f && !b.fold); frameParams(c, q); return say(q.mi); };
    if (R) for (const x of R.L.Is) L.add(say(x.mi)); if (!R || R.fall) L.add(whole(b.fold ? 'clip' : 'b')); }
  return L;
}
const lessBy = (A, B) => [...A].filter((x) => !B.has(x)), first = (x) => x.split('\n'), nearest = (x, L) => { const a = first(x); let best = null, n = 1e9; for (const y of L) { const b = first(y); if (b[0] !== a[0]) continue; const d = a.filter((v, i) => v !== b[i]).length; if (d < n) { n = d; best = b; } } return best ? `${a[0]}: ${a.filter((v, i) => v !== best[i]).slice(0, 3).join(', ')} for ${best.filter((v, i) => v !== a[i]).slice(0, 3).join(', ')}` : `${a[0]}, none like it`; };

export async function runCase(c, { presets }) {
  const d = [...presets, ...ODD][c.k], out = [], ok = (name, why, said) => out.push({ name: `${c.id}: ${name}`, ok: !why, why: String(why || said || '') }), M = TapeCore.mats(NAMES), cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 1e5), page = document.getElementById; document.getElementById = (k) => (k === 'c' ? { height: 900 } : page.call(document, k));
  const near = (B, far) => { cam.position.setFromMatrixPosition(B.root.matrixWorld).add(new THREE.Vector3(0, 0, far)); cam.updateMatrixWorld(true); }, inv = (B) => new THREE.Matrix4().copy(B.root.matrixWorld).invert(); let all = 0;
  try {
    CABIN.uCabinSunDir.value.set(0.2, 0.9, 0.3); CABIN.uCabinSunBake.value = 1; CABIN.uCabinNight.value = 0.4;
    { // ---- flying
      const ac = new Aircraft(structuredClone(d), REALISM.pilot), B = ac.built, fine = c.k % 2 === 1; ac.spawn(flat, new THREE.Vector3(3, 40, 9), 0.4); const { C, c: ctx } = layer(), S = new Shown(ctx, M, { room: FLIGHT, fine }), step = (far) => { ac.seen(1 / 30); near(B, far); S.is(B, () => ({ built: B })); S.frame(true, cam); };
      const same = (what, tol = 1e-4) => { const T = tableOf(B), a = drawn(C, inv(B)); if (typeof a === 'string') return ok(what, a); const w = listed(B, T).add(loose(B)); ok(what, apart(a, w, tol), `${a.n} triangles, ${a.s[0].toFixed(1)} m², ${Math.round((100 * a.lean) / Math.max(1e-9, a.s[0]))}% lean`); all = a; };
      step(3); same('all of it is drawn'); const full = all?.n;
      { const W = await wanted(B, { fine, room: FLIGHT }), solos = B.solos.length, L = new Set([...worn(C, held(C, S, B))]), miss = lessBy(W, L), more = solos ? [] : lessBy(L, W); ok('each paint has its program, its numbers and its pictures', miss.length ? `${miss.length} of ${W.size}: ${nearest(miss[0], L)}` : more.length ? `${more.length} not asked for: ${nearest(more[0], W)}` : '', `${W.size} paints`); }
      step(3); { const lit = [...C.mi.values()].filter((m) => { const p = paramsOf(m.name).find(([n]) => n === 'fD'); return p && m.par[p[1]]?.[0] === 1; }), now = Math.fround(PLANE_FX.navTime.value), late = lit.filter((m) => Math.fround(m.par[paramsOf(m.name).find(([n]) => n === 'nav')[1]]?.[0]) !== now); if (lit.length) ok('its lamps flash by the clock', late.length ? `${late.length} of ${lit.length} do not` : '', `${lit.length}`); }
      ac.gearT = 0.5; ac.gearDown = false; ac.flaps = 2; for (const p of ac.parts) if (p.engine) p.engine.rpm = 900; for (let k = 0; k < 20; k++) step(3); same('flying, its legs half way');
      { const bad = []; for (const [part, x, y, z, w] of foldsOf(B)) { if (![...C.mi.values()].some((m) => { const p = paramsOf(m.name).find(([n]) => n === 'clipP'), v = p && m.par[p[1]]; return v && [x, y, z, w].every((q, i) => Math.abs(q - v[i]) < 1e-3 * Math.max(1, Math.abs(q))); })) bad.push(part); } if (foldsOf(B).length) ok('its legs are cut off at the skin', bad.length ? `not part ${bad}` : foldsOf(B).every((f) => f[4] > 1e5) ? 'none is' : '', `${foldsOf(B).length} legs`); }
      for (const g of [ac.root]) g.updateMatrixWorld(true); step(400); { const a = drawn(C, inv(B)), w = listed(B, tableOf(B)).add(loose(B)); ok('from the chase view, fewer triangles, as near as makes no odds', a.n > full * 0.999 && full > 2000 ? `${a.n} of ${full} triangles` : apart(a, w, 0.05), `${a.n} of ${full}`);
        const { C: C1, c: c1 } = layer(), T1 = new Shown(c1, M, { room: FLIGHT, fine }); T1.is(B, () => ({ built: B })); T1.frame(true, cam); const b = drawn(C1, inv(B)); ok('one made out there is drawn as one that went', b.n === a.n ? '' : `${b.n} triangles, not ${a.n}`); c1.pen.drop(); T1.end();
        /* (0.006 m is half a pixel at 9.4 m here: over at a tenth past it, back at a tenth short) */
        if (full > 2000) { const at_ = 0.006 / ((0.5 * 2 * Math.tan(Math.PI / 6)) / 900), few = (k) => { step(at_ * k); return drawn(C, inv(B)).n < full * 0.999; }; step(3); const g = [1.07, 1.13, 0.94, 0.88].map(few); ok('it turns to its chase view, and back, where half a pixel is', String(g) === 'false,true,true,false' ? '' : String(g)); } }
      step(3); same('close to again');
      if (ac.parts.length > 1) { const q = ac.parts[ac.parts.length >> 1], lost = ac.parts.at(-1); for (const p of [q, ac.parts[0]]) if (dent(B, p.i, p.center.clone().add(new THREE.Vector3(0, 0.3, 0)), new THREE.Vector3(0, -1, 0), 0.3)) scorch(B, p.i); again(B, 9); step(3); same('knocked about'); B.show(lost.i, false); step(3); same('a part gone'); dent(B, q.i, q.center.clone(), new THREE.Vector3(0, -1, 0), 0.3); again(B, 9); step(3); same('and knocked again'); for (const p of ac.parts) mend(B, p.i); B.show(lost.i, true); step(3); same('mended'); }
      if (B.heat) { B.vessel.air[9] = 900; step(3); const L = [...C.shown()].filter((x) => x.name === 'vehicle_lean_heat'), H = [...C.mi.values()].filter((m) => m.name === 'vehicle_lean_heat'), p = paramsOf('vehicle_lean_heat').find(([n]) => n === 'heatB')[1]; ok('hot, it glows', H.length && !L.length ? 'nothing glows' : L.some((x) => Math.abs(C.mi.get(x.mi).par[p][3] - 900) > 1) ? 'not as hot as it is' : L.some((x) => C.mi.get(x.mi).state.writes) ? 'it hides what is behind' : '', `${L.length} of it`); B.vessel.air[9] = 15; step(3); ok('and cool, it does not', C.shown().some((x) => x.name === 'vehicle_lean_heat') ? 'it still glows' : ''); }
      S.frame(false, cam); ok('not to be seen, nothing is drawn', C.shown().length ? `${C.shown().length} are` : ''); const n = C.words; step(3); step(3); const w1 = C.words; step(3); ok('a frame is little', C.words - w1 > 1500 + tableOf(B).length ? `${C.words - w1} words, ${C.shown().length} drawables, ${B.solos.length} loose` : '', `${C.words - w1} words, ${C.shown().length} drawables`);
      S.is(null); S.frame(true, cam); ctx.pen?.drop(); for (const [, id] of [...C.tex].filter(([i]) => !C.given.has('tex' + i))) C.no(`texture ${id} left`); ok('nothing refused, nothing left', C.bad.join('; ') || C.left().join() || (S.pics.of.size ? `${S.pics.of.size} pictures left` : '')); ac.end();
    }
    { // ---- in the builder, and its picture: with a light laid into its paint
      const B = new Built(structuredClone(d), { crew: false }), { C, c: ctx } = layer(), S = new Shown(ctx, M, { room: BUILDER }), KEY = [3, 9, 4, -0.3, -0.85, -0.43, 0.6, 0.8, 900, 0.09, 0.35, 1.2]; near(B, 8); const go = () => { S.is(B, () => ({ built: B, key: KEY })); S.frame(true, cam); };
      const same = (what, tol = 1e-4) => { const a = drawn(C, inv(B)); if (typeof a === 'string') return ok(what, a); ok(what, apart(a, listed(B, tableOf(B)).add(loose(B)), tol), `${a.n} triangles, ${Math.round((100 * a.lean) / Math.max(1e-9, a.s[0]))}% lean`); return a.lean; };
      go(); const l0 = same('built, all there at once'); let n = 0; while (S.stats.left && n++ < 300) go(); const l1 = same('and once its paint is baked'); ok('its paint is baked a few lots a frame', S.stats.left ? `${S.stats.left} never` : l1 < l0 ? 'less of it is' : '', `${n} frames`);
      const { C: C2, c: c2 } = layer(), P = new Shown(c2, M, { room: PICTURE }); P.is(B, () => ({ built: B, key: KEY })); P.frame(true, cam); const kinds = (X, s) => [...worn(X, held(X, s, B))].sort().join('\n\n'); ok('a picture of it has at once what the builder ends with', kinds(C, S) !== kinds(C2, P) ? 'other paints' : apart(drawn(C2, inv(B)), drawn(C, inv(B)), 1e-6));
      const root = new THREE.Group(); root.add(B.root); const up = uprightStage(d, root, undefined, { built: B }); if (up) { up.stand.updateMatrixWorld(true); const L = looseIn(up.stand), Q = new Shown(layer().c, M, { room: PICTURE }), X = Q.ctx, W = new Sum(); Q.is(up.stand, () => ({ root: up.stand, loose: L })); Q.frame(true, cam);
        for (const o of L) { const A = o.geometry.attributes.position, ix = o.geometry.index?.array, m = o.matrixWorld.elements, p = (k) => { const i = ix ? ix[k] : k; return at(m, A.getX(i), A.getY(i), A.getZ(i)); }; for (let k = 0; k < (ix ? ix.length : A.count); k += 3) W.tri(p(k), p(k + 1), p(k + 2)); } const CX = X.gfx.core; const a = drawn(CX, new THREE.Matrix4()); ok('its stand is drawn', typeof a === 'string' ? a : apart(a, W, 1e-4), `${a.n} triangles`); Q.is(null); Q.frame(false, cam); ok('and gone', CX.bad.join('; ') || CX.left().join()); }
      for (const [s, x, C_] of [[S, ctx, C], [P, c2, C2]]) { x.pen.drop(); s.end(); ok(s === S ? 'the builder leaves nothing' : 'the picture leaves nothing', C_.bad.join('; ') || C_.left().join()); } B.end();
    }
  } finally { document.getElementById = page; }
  return out;
}
