// Node suite: the hangar's room, the wind tunnel's and its smoke, a mapped place's railways and river, and an explosion's flash as C++ draws them (kern/shed.h, flow.h, tracks.h,
// flash.h), through the page's own layers (src/gfx/layers/hangar.js, tunnel.js, towns.js, flash.js), beside the JavaScript they were before (ref/shedlayers/, ref/tunnelFlow.js):
// each with a renderer made of maps (node/pagecore.mjs) under the page's own. What is drawn is the same, frame by frame: with which program, every parameter, picture, state, order
// and place, the meshes bit for bit (the smoke's as near as its sums allow), the frame-wide numbers, the mirrored view. And nothing is refused, nothing sent while nothing changes,
// nothing left behind; put by and taken back; a new renderer.
import * as THREE from 'three';
import { createHash } from 'node:crypto';
import { pageCore } from './node/pagecore.mjs';
import { paramsOf } from '../../src/gfx/matNames.js';
import { layerDefs } from '../../src/gfx/layers.js';
import { core } from '../../src/gfx/mode.js';
import { Stage } from '../../src/place.js';
import { HangarEnv } from '../../src/hangarEnv.js';
import { FLOW_TIERS } from '../../src/tunnelFlow.js';
import { WindTunnel } from '../../src/windTunnel.js';
import { Effects } from '../../src/effects.js';
import { TracksK } from '../../src/tracksK.js';
import { noWorld } from '../../src/worldK.js';
import { idsFrom } from '../../src/penIds.js';
import { mulberry32 } from '../../src/noise.js';
import { TunnelFlow as FlowWas } from './ref/tunnelFlow.js';
import { DEFS as WAS } from './ref/airlayers/defs.js';
for (const f of ['hangar', 'tunnel', 'towns', 'flash']) await import(`../../src/gfx/layers/${f}.js`);
for (const f of ['hangar', 'hangarFx', 'tunnel', 'towns']) await import(`./ref/shedlayers/${f}.js`);
export const nodeSuite = { files: ['kern/shed.h', 'kern/flow.h', 'kern/tracks.h', 'kern/flash.h', 'kern/fx.h', 'kern/things.h', 'kern/pen.h', 'kern/game.cpp', 'src/shedK.js', 'src/tracksK.js', 'src/thingsK.js', 'src/tunnelFlow.js', 'src/windTunnel.js', 'src/hangarFloor.js', 'src/hangarEnv.js', 'src/effects.js', 'src/gfx/pen.js', 'src/gfx/layers/hangar.js', 'src/gfx/layers/tunnel.js', 'src/gfx/layers/towns.js', 'src/gfx/layers/flash.js', 'tools/test/shedk.js', 'tools/test/ref/shedlayers/*.js', 'tools/test/ref/tunnelFlow.js'], headless: true };
export const cases = () => [{ id: 'hangar', cost: 3 }, { id: 'tunnel low', what: 'tunnel', tier: 'low', plane: 0, cost: 2 }, { id: 'tunnel medium', what: 'tunnel', tier: 'medium', plane: 2, cost: 2 }, { id: 'tunnel ultra', what: 'tunnel', tier: 'ultra', plane: 4, cost: 4 }, { id: 'rails', cost: 1 }, { id: 'flash', world: 'islands', cost: 3 }];

const now = (id) => layerDefs().find((d) => d.id === id), hash = (b) => createHash('md5').update(b instanceof ArrayBuffer ? new Uint8Array(b) : new Uint8Array(b.buffer, b.byteOffset, b.byteLength)).digest('hex').slice(0, 12);

// ---- what a renderer shows, each thing drawn as itself: nothing in it of who made it, or in what order
const imageNo = new Map(), idOf = (o) => { if (o.copy) return `${idOf(o.copy.of)}${o.copy.turned ? ' turned' : ' copied'}`; if (!imageNo.has(o)) imageNo.set(o, imageNo.size + 1); return imageNo.get(o); };
const dug = new WeakMap(), digest = (o, f) => { const k = o.writes ?? 0, d = dug.get(o); if (d && d[0] === k) return d[1]; const v = f(o); dug.set(o, [k, v]); return v; };
const SMOKE = 'tunnel_flow_low', FLOATS = (b) => (b instanceof Float32Array ? b : new Float32Array(b.buffer || b, b.byteOffset || 0, b.byteLength / 4));
const meshSays = (M, smoke) => digest(M, () => `${M.verts} ${M.nix} ${M.prim} ${M.attrs.map((a) => `${a.slot}:${a.type}:${a.at}/${a.stride} ${smoke ? '' : hash(M.bufs[a.buf])}`).sort().join(' ')} ${hash(M.ix)}`);
const picSays = (T) => (T.usage & 4 || T.usage === 2 ? `${T.w}x${T.h} f${T.format} l${T.levels} u${T.usage}` : digest(T, () => `${T.w}x${T.h} f${T.format} l${T.levels}${T.mips ? 'm' : ''} ${T.src ? 'c' + idOf(T.src) : T.data ? hash(T.data) : 'nothing in it'}`));
// (a state never said is the material's own)
function drawn(P) {
  const C = P.C, out = []; for (const d of C.shown()) {
    if (d.set && !d.set.count) continue; const M = C.mesh.get(d.mesh), I = C.mi.get(d.mi), N = new Map(paramsOf(I.name).map(([n, k]) => [k, n])), tex = {}, par = {}, S = I.state || {}, n = d.count === 0xffffffff ? M.nix - d.from : d.count; if (!n) continue;
    for (const [k, t] of Object.entries(I.tex)) { const T = C.tex.get(t), m = N.get(+k); if (m !== 'inst') tex[m] = `${T ? picSays(T) : 'gone'} read ${I.how[k]}`; } for (const [k, v] of Object.entries(I.par)) par[N.get(+k)] = [...v];
    out.push({ mat: I.name, M, mesh: meshSays(M, I.name === SMOKE), from: d.from, count: n, order: d.order, rank: d.rank ?? 0, bits: d.bits, cull: d.cull, box: d.within ? [...d.within.box] : d.cull ? [...M.box.center, ...M.box.half] : [], m: d.m || [], state: `cull ${S.cull ?? 1} both ${S.both ?? 0} writes ${S.writes ?? (/_blend$/.test(I.name) ? 0 : 1)} tests ${S.tests ?? 1} back ${S.back || '0,0'}`, tex, par, set: d.set && { n: d.set.count, rec: d.set.rec.subarray(0, d.set.count * d.set.texels * 4) } });
  } return out;
}
const near = (a, b, tol) => a.length === b.length && !a.some((x, i) => !(Math.abs(x - b[i]) <= tol * Math.max(1, Math.abs(x)))), show = (v) => (v?.length > 12 ? `${v.length} numbers` : JSON.stringify(v && [...v].map((x) => +x.toPrecision(6))));
// the smoke: its lines as they are drawn, corner by corner (a: before; b: now). seeds: a line's own chance, of which only the whole part (whether it's a wingtip's) is alike
// (skin: a wingtip's probe a quarter round its ring starts on the wing's own skin, and which side of it, once it has stalled, was never more than a rounding)
let skin = null, onSkin = 0;
function smoke(a, b) {
  const nv = Math.max(...a.M.ix.subarray(0, a.count)) + 1; for (const [i, w] of [[0, 3], [1, 3], [2, 4]]) { const x = FLOATS(a.M.bufs[i]), y = FLOATS(b.M.bufs[i]); for (let k = 0; k < nv * w; k++) if (!(Math.abs(x[k] - y[k]) <= 2e-3 * Math.max(1, Math.abs(x[k])))) { const l = Math.floor(k / w / skin.per); if (skin.of(l)) { if (!i) onSkin++; k = (l + 1) * skin.per * w - 1; continue; } return `its line ${l}, list ${i}: ${x[k]}, now ${y[k]}`; } }
  const x = FLOATS(a.M.bufs[3]), y = FLOATS(b.M.bufs[3]); for (let k = 0; k < nv * 2; k++) if (Math.floor(x[k]) !== Math.floor(y[k])) return `its corner ${k}: ${x[k]}, now ${y[k]}`; return '';
}
function apart(a, b) {
  if (a.mat !== b.mat) return `${a.mat}, now ${b.mat}`; for (const k of ['from', 'count', 'order', 'rank', 'bits', 'cull', 'state']) if (a[k] !== b[k]) return `${a.mat}: ${k} ${a[k]}, now ${b[k]}`; const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; if (!near(a.m.length ? a.m : I, b.m.length ? b.m : I, 1e-6)) return `${a.mat}: stands at ${show(a.m.slice(12))}, now ${show(b.m.slice(12))}, or turned`;
  for (const k of new Set([...Object.keys(a.tex), ...Object.keys(b.tex)])) if (a.tex[k] !== b.tex[k]) return `${a.mat}: picture ${k} ${a.tex[k]}, now ${b.tex[k]}`; for (const k of new Set([...Object.keys(a.par), ...Object.keys(b.par)])) if (!a.par[k] || !b.par[k] || !near(a.par[k], b.par[k], 2e-6)) return `${a.mat}: ${k} ${show(a.par[k])}, now ${show(b.par[k])}`;
  if (!near(a.box, b.box, 1e-4)) return `${a.mat}: its box ${show(a.box)}, now ${show(b.box)}`; if (!a.set !== !b.set || (a.set && (a.set.n !== b.set.n || !near(a.set.rec, b.set.rec, 1e-6)))) return `${a.mat}: ${a.set?.n} of it, now ${b.set?.n}, or others`; return a.mat === SMOKE ? smoke(a, b) : '';
}
function beside(A, B) {
  const left = B.slice(); for (const a of A) { let best = -1, why = 'nothing like it now'; for (let i = 0; i < left.length; i++) { const b = left[i]; if (a.mesh !== b.mesh) continue; const w = apart(a, b); if (!w) { best = i; why = ''; break; } if (best < 0) { best = i; why = w; } } if (why) return best < 0 ? `${a.mat} (${a.count}, ${show(a.m.slice(12))}): ${why}` : why; left.splice(best, 1); }
  return left.length ? `${left.length} more now: ${left.map((b) => b.mat).slice(0, 4)}` : '';
}
const views = (C) => [...C.view.values()].map((V) => { const T = C.target.get(V.target); return { kind: V.kind, bits: V.bits, asked: V.asked, clear: V.clear, camera: V.camera, on: T && [T.colour, T.depth].map((t) => picSays(C.tex.get(t))).join(' ') }; });
// the frame-wide numbers and the mirrored view
function wide(O, N) {
  for (const [k, v] of O.C.slots || []) { const w = N.C.slots?.get(k); if (!w ? v.some((x) => x) : !near(v, w, 2e-6)) return `slot ${k}: ${show(v)}, now ${show(w)}`; } for (const [k, v] of N.C.slots || []) if (!O.C.slots?.has(k) && v.some((x) => x)) return `slot ${k}: ${show(v)} now`;
  const a = views(O.C), b = views(N.C); if (a.length !== b.length) return `${a.length} views, now ${b.length}`; for (let i = 0; i < a.length; i++) { for (const k of ['kind', 'bits', 'on']) if (a[i][k] !== b[i][k]) return `the mirrored view's ${k}: ${a[i][k]}, now ${b[i][k]}`; for (const k of ['clear', 'camera']) if (!near(a[i][k], b[i][k], 1e-9)) return `the mirrored view's ${k}: ${show(a[i][k])}, now ${show(b[i][k])}`; } return '';
}

// ---- both, over one thing
const PAGE = { width: 960, height: 540 }; let R; const pick = (L) => L[Math.floor(R() * L.length)], turn = () => new Promise((r) => setTimeout(r));
async function both(ids, was, F, o, oWas = o) {
  const N = await pageCore(), O = await pageCore(); idsFrom(N.gfx); const L = [], W = []; for (const id of was) W.push(await O.layer(WAS.get(id), F, oWas)); for (const id of ids) L.push(await N.layer(now(id), F, o)); const nowF = (f) => L.reduce((s, l) => s + f(l), 0);
  return { N, O, L, W, frame(cam) { for (const l of W) { l.def.stream?.(l.ctx, { camera: cam }); O.gfx.flush(); l.frame({ camera: cam }); } return nowF((l) => l.frame({ camera: cam })); }, again: (cam) => nowF((l) => l.frame({ camera: cam })), on(v) { for (const l of [...L, ...W]) l.ctx.on = v; }, park(v) { return nowF((l) => l.park(v)); }, apart: () => beside(drawn(O), drawn(N)) || wide(O, N), end() { for (const l of [...L, ...W]) l.end(); } };
}
// meshes nothing is drawn with
const unused = (C) => { const used = new Set([...C.draw.values()].map((d) => d.mesh)); return [...C.mesh.keys()].filter((k) => !used.has(k)).length; };
async function gone(P) { await turn(); P.gfx.flush(); return P.C.bad[0] || P.C.left().join(); }

export async function runCase(c, ctx) {
  R = mulberry32(7); const get = document.getElementById, had = core.renderer; document.getElementById = (id) => (id === 'c' ? PAGE : get.call(document, id)); core.renderer = { toneMappingExposure: 1 };
  const out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: String(why) }), add = (name, bad, why = '') => ok(name, !bad, bad || why);
  try { await CASES[c.what || c.id]({ c, ok, add, ...ctx }); } finally { document.getElementById = get; core.renderer = had; idsFrom(null); } return out;
}

// ---- the hangar, without its buttons: its room (hangarEnv.js), what is drawn over it, what stands on its floor
const picture = (w, h = w) => Object.assign(new THREE.Texture({ width: w, height: h }), { version: 1, flipY: false });
const flat = (color, o = {}) => new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95, ...o });
function shed() {
  const scene = new Stage(), canvas = { width: 960, height: 540 }, E = new HangarEnv(null, scene); E.loadTextures = (set) => { if (E.texSet !== set && E.texSet !== 'hi') { E.texSet = set; E.loading++; E.come = set; } }; E.loadProps = (n) => { if (E.propSet !== n) { E.propSet = n; E.loading++; E.stand = true; } };
  // what was asked for has come: its pictures (hangarEnv.js loadTextures), what stands about
  const arrive = () => {
    if (E.come) { for (const [name, m] of [['floor', E.floorMat], ['cladding', E.M.clad], ['door', E.M.door], ['plate', E.M.plate], ['plywood', E.M.wood], ['block', E.M.block], ['apron', E.M.apron], ['rubber', E.M.rubber]]) { for (const k of ['map', 'normalMap', 'roughnessMap']) { const t = picture(E.come === 'hi' ? 32 : 16); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = name === 'floor' ? 16 : 4; if (k === 'map') { t.colorSpace = THREE.SRGBColorSpace; t.userData.hgMean = [0.2, 0.3, 0.4]; } m[k] = t; } m.needsUpdate = true; } E.floorN = null; E.come = ''; E.loading--; E.applyTier(); }
    if (E.stand) { const G = new THREE.Group(), M = new THREE.Matrix4(); for (let i = 0; i < 4; i++) { const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1 + i, 1, 2), new THREE.MeshStandardMaterial({ color: 0x336699 * (i + 1), roughness: 0.4 + i * 0.1, metalness: i / 4, transparent: i === 3, opacity: i === 3 ? 0.5 : 1, map: i === 1 ? picture(8) : null }), i + 1); for (let k = 0; k <= i; k++) m.setMatrixAt(k, M.makeRotationY(k).setPosition(k * 4, 0.5, i * 3)); m.computeBoundingSphere(); G.add(m); } if (E.props) E.root.remove(E.props); E.props = G; E.root.add(G); E.stand = false; E.loading--; }
  };
  const markers = new THREE.Group(), ball = (c) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 14), flat(c)); m.renderOrder = 10; markers.add(m); return m; }, com = ball(0xffd400), col = ball(0x3ab0ff), ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 24), flat(0x111111, { transparent: false })); ring.renderOrder = 11; com.add(ring);
  const arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(), 3, 0xff5a36, 0.6, 0.35); arrow.traverse((o) => { if (o.material) { o.material.depthTest = false; o.renderOrder = 10; } }); markers.add(arrow); scene.add(markers);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 24 }, (_, i) => (((i / 3) | 0) >> (i % 3)) & 1 ? 0.5 : -0.5), 3)); g.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7]); const selBox = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffd400 })); selBox.visible = false; scene.add(selBox);
  const H = { env: E, scene, renderer: { domElement: canvas }, sphere: new THREE.Sphere(new THREE.Vector3(0, 2, 0), 6), markers, selBox, ghost: null, built: null, stand: null, holding: false, design: { parts: [] }, needsRender: false }, body = () => { const q = new THREE.BoxGeometry(4, 1, 9).toNonIndexed().attributes.position.array.slice(); for (let i = 1; i < q.length; i += 3) q[i] += 2; return { shape: () => ({ n: q.length / 9, p: q }) }; };
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0x66ff99, transparent: true, opacity: 0.4, depthWrite: false }), ghost = () => { const G = new THREE.Group(); G.add(new THREE.Mesh(new THREE.BoxGeometry(1, 2, 3), ghostMat), new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 2, 9), ghostMat)); G.children[1].position.set(0, 1, 0); return G; };
  return { H, E, scene, canvas, arrive, com, col, arrow, ghostMat, ghost, body };
}
const HANGAR = ['env.root', 'hangar.props'], HANGAR_WAS = ['hangar.globals', 'env.root', 'hangar.reflection', 'hangar.shafts', 'hangar.dust', 'hangar.overlay'];
const SET = 'tunnel-set', SET_WAS = ['tunnel.globals', 'tunnel-set', 'tunnel-flow'], RAIL = ['world.towns.rails', 'world.towns.river'];

const CASES = {
  // the room by day and night at every quality, its pictures and its things late, what is drawn over it changed at random, the vehicle on its floor another
  async hangar({ ok, add }) {
    const S = shed(), { H, E, scene, canvas } = S, cam = new THREE.PerspectiveCamera(50, 1.7, 0.1, 3000), seen = new Map(), set = () => { cam.updateMatrixWorld(); scene.updateMatrixWorld(true); }; E.setHour(10); E.setTier('low');
    let B = await both(HANGAR, HANGAR_WAS, H, { hangar: H }), bad = '', idle = 0, frames = 0, mirrored = 0; const settle = async () => { for (let i = 0; i < 4; i++) { B.frame(cam); await turn(); } };
    const HOURS = [10, 6.2, 12, 17.5, 18.4, 23, 2, 8], TIERS = ['low', 'medium', 'high', 'ultra', 'medium', 'ultra', 'low', 'high'];
    const one = async (i) => {
      const a = i * 0.07; cam.position.set(Math.sin(a) * 22, i % 60 > 56 ? -1 : 2 + (i % 17) * 0.5, Math.cos(a) * 22); cam.lookAt(0, 2, 0); if (i % 30 === 7) S.arrive(); if (i % 30 === 0) { E.setTier(TIERS[(i / 30) % 8]); E.setHour(HOURS[(i / 30) % 8]); set(); await settle(); } if (i % 30 === 15) { E.setHour(HOURS[(i / 30 + 3) & 7]); core.renderer.toneMappingExposure = 0.8 + R() * 0.4; } if (E.animating) E.update(0.016);
      const does = [() => { S.com.position.set(R() * 4, R() * 4, R()); S.col.position.set(R(), R(), R() * 4); }, () => { S.arrow.setLength(1 + R() * 4, 0.6, 0.35); S.arrow.setDirection(new THREE.Vector3(R(), R(), R()).normalize()); }, () => { H.markers.visible = !H.markers.visible; }, () => { H.selBox.visible = !H.selBox.visible; H.selBox.position.set(R(), R(), R()); H.selBox.scale.setScalar(1 + R()); },
        () => { if (H.ghost) scene.remove(H.ghost); H.ghost = R() > 0.3 ? S.ghost() : null; if (H.ghost) scene.add(H.ghost); }, () => { S.ghostMat.opacity = 0.35 + R() * 0.3; if (H.ghost) { H.ghost.position.set(R() * 5, R(), R()); H.ghost.visible = R() > 0.2; } }, () => { const P = H.selBox.geometry.attributes.position; P.setX(3, R()); P.needsUpdate = true; }, () => { S.col.visible = !S.col.visible; },
        () => { H.holding = !H.holding; }, () => { H.built = R() > 0.3 ? S.body() : null; H.design.parts.length = Math.floor(R() * 5); H.sphere.center.set(R(), 2 + R(), R()); }, () => { canvas.width = pick([960, 1200]); canvas.height = pick([540, 700]); }, () => { H.stand = H.stand ? null : new THREE.Mesh(new THREE.BoxGeometry(1, 3, 1), new THREE.MeshStandardMaterial()); }]; does[i % does.length](); if (i % 5 === 0) pick(does)();
      B.on(i % 53 !== 52); set(); B.frame(cam); const w = B.apart(); if (w) bad ||= `frame ${i}, ${E.tier}, ${E.hour} h: ${w}`; if (i % 4 === 0) { const n = B.again(cam); idle = Math.max(idle, E.tier === 'low' || E.tier === 'medium' || cam.position.y < 0 || !B.L[0].ctx.on ? n * 100 : n); } for (const d of drawn(B.N)) seen.set(d.mat, (seen.get(d.mat) || 0) + 1); if (views(B.N.C).some((V) => V.asked)) mirrored++; frames++;
    };
    for (let i = 0; i < 240; i++) await one(i); add('every frame, drawn as it was', bad, `${frames} frames, ${[...seen].map(([k, v]) => `${k} ${v}`).join(', ')}`);
    ok('all of it was seen', ['hangar_low', 'hangar_low_floor', 'hangar_low_blend', 'hangar_sky_low', 'hangar_flat_low', 'hangar_floor_refl', 'hangar_shaft', 'hangar_dust', 'inst_std_low', 'inst_std_low_blend'].every((k) => seen.has(k)) && mirrored > 50, [...seen.keys()].join()); const f = B.L[0].ctx.floor, g = B.W[1].ctx.floor; ok("the floor's picture made again when it was", f.makes === g.makes && f.makes > 10, `${f.makes}, before ${g.makes}`);
    const a = views(B.N.C)[0].asked, b = views(B.O.C)[0].asked; ok('the mirrored view asked for as often as it was', a > b * 0.9 && a >= b, `${a}, before ${b}`); /* (and at the frames sent twice) */ ok('no mesh kept that nothing is drawn with', unused(B.N.C) === 0, unused(B.N.C)); ok('nothing changed, nothing sent but the mirrored view', idle > 0 && idle <= 3, `${idle}`);
    E.setTier('ultra'); E.setHour(10); set(); B.on(true); await settle(); const n = B.N.C.shown().length; B.park(true); const hid = B.N.C.shown().length, had = B.N.C.left(); B.park(false); B.frame(cam); const w = B.apart(); ok('put by, nothing shows; taken back, as it was, nothing made afresh', !hid && !w && n > 25 && had.every((x) => B.N.C.left().includes(x)), `${hid} of ${n}; ${w}`);
    B.end(); add('nothing refused, nothing left', await gone(B.N)); B = await both(HANGAR, HANGAR_WAS, H, { hangar: H }); await settle(); add('a new renderer: drawn as it was', B.apart()); B.end(); add('nothing left of that either', await gone(B.N));
  },
  // the tunnel itself (windTunnel.js), driven: speed, angles, flaps, the smoke's looks, a sweep, free on its sting, fewer lines and more
  async tunnel({ c, ok, add, presets }) {
    const T = new WindTunnel({ renderer: { domElement: Object.assign(document.createElement('canvas'), { getRootNode: () => document }) }, tier: c.tier, render() {} }); await T.open(JSON.parse(JSON.stringify(presets[c.plane]))); const N = T.flow, F = new FlowWas(c.tier, { x0: -8, x1: 8, y0: 0, y1: 10, zRake: -11, zEnd: 17 }); F.setModel(T.ac, T.s, new THREE.Vector3(0, 5, 0));
    /* (what the tunnel tells its smoke, told both: whole passes) */
    const tell = (k, ...a) => { const r = Object.getPrototypeOf(N)[k].apply(N, a); F[k](...a); return r; }; N.setState = (...a) => tell('setState', ...a); N.update = (dt, V) => tell('update', dt, V, 1e9); N.setMode = (m) => tell('setMode', m); N.setActive = (k) => { tell('setActive', k); F.dirty = true; F.dirtyAt = -1; };
    F.group.updateMatrixWorld(true); const [,, tips, P] = FLOW_TIERS[c.tier], rake = N.rakeSeeds.length; skin = { per: P * 2, of: (l) => l >= rake && [0.25, 0.75].includes(((l - rake) % tips) / tips) }; onSkin = 0; const was = Object.create(T, { flow: { value: F } }), cam = T.camera; const st = T.st, seen = new Map(); let B = await both([SET], SET_WAS, T, { tunnel: T }, { tunnel: was }), bad = '', idle = 0, frames = 0, cones = 0, still = 0;
    const see = (i, dt) => { T.frame(dt); T.scene.updateMatrixWorld(true); F.group.updateMatrixWorld(true); F.group.traverse((o) => { if (o.isMesh && o.position) o.updateMatrixWorld(true); }); B.frame(cam); const w = B.apart(); if (w) bad ||= `frame ${i}, ${st.V.toFixed(0)} m/s, ${st.aoa} deg: ${w}`; const n = B.again(cam); idle += n; for (const d of drawn(B.N)) { seen.set(d.mat, (seen.get(d.mat) || 0) + 1); if (d.mat === 'tunnel_cone_low') cones++; } frames++; };
    const DO = [() => { st.V = 20 + R() * 80; }, () => { st.aoa = -10 + R() * 45; }, () => { st.beta = -20 + R() * 40; }, () => { st.elev = R() * 2 - 1; st.ail = R() * 2 - 1; }, () => { st.flaps = pick([0, 0.5, 1]); }, () => { N.setMode(1); }, () => { st.V = 380 + R() * 500; }, () => { N.setActive(0.5); }, () => { core.renderer.toneMappingExposure = 0.7 + R() * 0.6; }, () => { N.setMode(2); }, () => { st.aoa += 3; }, () => { N.setActive(1); }, () => { T.setPivot(true); }, () => { st.V = 60; }, () => { T.setPivot(false); st.aoa = 25; }, () => { T.startSweep(); }, () => { T.arrows.lift.g.visible = false; }];
    for (let i = 0; i < (c.tier === 'ultra' ? 34 : 68); i++) { if (i % 2) DO[(i >> 1) % DO.length](); B.on(i % 23 !== 22); see(i, i % 7 === 6 ? 0 : 1 / 30); } B.on(true); T.sweep = null; T.setPivot(false); see(0, 0.03); see(0, 0.03);
    add('every frame, drawn as it was', bad || (onSkin > frames / 10 ? `${onSkin} lines on the skin another way` : ''), `${frames} frames, ${N.active} lines, ${onSkin} on the skin the other side of it, ${[...seen].map(([k, v]) => `${k} ${v}`).join(', ')}`); ok('all of it was seen', ['hangar_low', 'hangar_low_blend', 'hangar_flat_low', 'tunnel_flow_low', 'tunnel_cone_low'].every((k) => seen.has(k)), [...seen.keys()].join());
    B.N.gfx.flush(); const words = B.N.C.words; for (let i = 0; i < 5; i++) { N.update(0.03, 60); B.again(cam); } still = B.N.C.words - words; ok('nothing changed, nothing sent; the wind blowing on, its clock alone', idle === 0 && still > 0 && still < 5 * 20, `${idle} idle, ${still} words in 5 frames`);
    { const P = Object.getPrototypeOf(N); st.aoa = 11; T.physics(0); P.setState.call(N, T.q.clone().multiply(new THREE.Quaternion(0.1, 0, 0, 0.995)), 0.2, T.probe, 1.2, 60); let n = 0, k = 0; while (N.dirty && n < 1000) { n++; P.update.call(N, 0.01, 60, 0); F.update(0.01, 60, 1e9); k += B.again(cam); } ok('no time to trace it all in one frame: a line a frame, till all are', n === N.active || n === N.active + 1, `${n} frames for ${N.active} lines, ${k} records`); }
    const had = B.N.C.shown().length; B.park(true); const hid = B.N.C.shown().length; B.park(false); N.setState(T.q, T.mach, T.probe, 1.2, 61); N.update(0.01, 61); B.frame(cam); const w = B.apart(); ok('put by, nothing shows; taken back, as it was', !hid && !w && had > 8, `${hid} of ${had}; ${w}`);
    B.end(); add('nothing refused, nothing left', await gone(B.N)); B = await both([SET], SET_WAS, T, { tunnel: T }, { tunnel: was }); B.frame(cam); add('a new renderer: drawn as it was', B.apart()); N.dispose(); B.frame(cam); B.end(); add('the smoke gone before its layer: nothing left', await gone(B.N));
  },
  // railways: squares coming as they are made, passed at every distance, cut by the layout's chunks; and the river
  async rails({ ok, add }) {
    const E = noWorld().E, U = { layBits: { value: new Uint32Array(8) }, layWin: { value: new THREE.Vector4(-4000, -4000, 500, 16) } }, V = { steel: 900, ballast: 6000 }, std = (color, metalness, roughness) => new THREE.MeshStandardMaterial({ color, metalness, roughness }), M = { ballast: std(0x4e463e, 0, 1), steelM: std(0x8b9097, 0.8, 0.4) };
    const rg = new THREE.PlaneGeometry(300, 3000, 4, 40); rg.rotateX(-Math.PI / 2); const rm = std(0x4a6a5a, 0, 0.3); rm.normalMap = picture(64); rm.normalMap.repeat.set(3, 8); const river = new THREE.Mesh(rg, rm); river.position.set(40, 3, 0);
    const T = { group: new THREE.Group(), railMats: M, railChunks: [], railView: V, river, rails: new TracksK(E, 'medium', 7000) }, W = { towns: T, group: new THREE.Group(), high: false, layout: { U }, disposed: false }, cam = new THREE.PerspectiveCamera(60, 1.7, 1, 1e5);
    const square = (key, i, j, k) => { const n = key === 'coarse' ? 20 : 60, pos = new Float32Array(n * 9), nor = new Float32Array(n * 9), big = k % 3 === 0, ix = big ? new Uint32Array(n * 3) : new Uint16Array(n * 3), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let v = 0; v < n * 3; v++) { const p = [i * 2000 + R() * 2000, R() * 20, j * 2000 + R() * 2000]; for (let q = 0; q < 3; q++) { pos[v * 3 + q] = p[q]; nor[v * 3 + q] = q === 1 ? 1 : 0; lo[q] = Math.min(lo[q], pos[v * 3 + q]); hi[q] = Math.max(hi[q], pos[v * 3 + q]); } ix[v] = n * 3 - 1 - v; }
      const mid = lo.map((a, q) => (a + hi[q]) / 2), r = Math.hypot(...lo.map((a, q) => (hi[q] - a) / 2)); T.rails.take({ key, attrs: [['position', pos, 3], ['normal', nor, 3]], index: ix, box: [...lo, ...hi, ...mid, r] }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos.slice(), 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor.slice(), 3)); g.setIndex(new THREE.BufferAttribute(ix.slice(), 1)); g.boundingBox = new THREE.Box3(new THREE.Vector3(...lo), new THREE.Vector3(...hi)); T.railChunks.push({ m: new THREE.Mesh(g, key === 'steel' ? M.steelM : M.ballast), x: mid[0], z: mid[2], r, steel: key === 'steel', coarse: key === 'steel' ? 0 : key === 'coarse' ? 1 : -1 }); };
    let B = await both(RAIL, RAIL, { world: W }, {}), bad = '', idle = 0, k = 0, cut = 0; const kinds = new Set(), go = (i) => { cam.updateMatrixWorld(); B.frame(cam); const w = B.apart(); if (w) bad ||= `frame ${i}: ${w}`; idle += B.again(cam); for (const d of drawn(B.N)) { kinds.add(`${d.mat} ${d.par.albedo.map((x) => x.toFixed(2))} ${d.M.nix}`); if (d.from + d.count < d.M.nix) cut++; } };
    for (let i = 0; i < 400; i++) { if (i < 160 && i % 5 === 0) { const [a, b] = [(k % 4) - 2, Math.floor(k / 4) % 4 - 2]; for (const q of ['ballast', 'coarse', 'steel']) square(q, a, b, k); k++; } cam.position.set(Math.sin(i * 0.05) * i * 28, 50, Math.cos(i * 0.031) * i * 28); if (i % 11 === 3) U.layBits.value[Math.floor(R() * 8)] ^= 1 << Math.floor(R() * 32); if (i % 60 === 59) U.layWin.value.x += 500; if (i === 300) U.layBits.value.fill(0xffffffff); if (i === 340) U.layBits.value.fill(0); W.high = i % 41 === 40; T.group.visible = i % 37 !== 36; river.visible = i % 29 !== 28; rm.normalMap.offset.y = -i * 0.01; B.on(i % 43 !== 42); go(i); }
    add('every frame, drawn as it was', bad, `400 frames, ${T.rails.count} meshes, ${[...kinds].join('; ')}`); ok('all of it was seen, and cut', kinds.size === 4 && cut > 50, `${kinds.size} kinds, ${cut} cut`); ok('nothing changed, nothing sent', idle === 0, idle);
    /* (a layer gone and made again while the World stands: its meshes stay) */
    B.on(true); W.high = false; T.group.visible = river.visible = true; cam.position.set(300, 50, 300); go(400); const many = B.N.C.shown().length, l = B.L[0], meshes = B.N.C.mesh.size; l.end(); const kept = B.N.C.mesh.size; B.L[0] = await B.N.layer(now(RAIL[0]), { world: W }, {}); go(401); add('its layer made again: drawn as it was, no mesh sent again', bad || (many < 10 ? `${many} shown` : '') || (kept !== meshes ? `${kept} meshes left of ${meshes}` : ''), `${meshes} meshes`);
    W.disposed = true; T.rails.free(); B.end(); add('nothing refused, nothing left', await gone(B.N));
  },
  // an explosion's light on the ground, over hills and water, by day and night, one on another
  async flash({ ok, add }) {
    const { worldAt } = await import('./node/world.mjs'), { world: W } = await worldAt('islands'); W.reset?.(); const X = new Effects({ world: W }), was = { boom: { x: 0, y: 0, z: 0, t: 0, d: 1.2, i: 0, on: false, flash: true } }, u = was.boom, F = { world: W, effects: X }, night = Object.getOwnPropertyDescriptor(W, 'night'); let dark = false; Object.defineProperty(W, 'night', { configurable: true, get: () => dark });
    const B = await both(['fx.flash'], [], F, {}), O = await B.O.layer(WAS.get('fx.flash'), { world: W, effects: was }, {}); B.W.push(O); const cam = new THREE.PerspectiveCamera(), wind = new THREE.Vector3(), p = new THREE.Vector3(), lit = new Set(); let bad = '', idle = 0, booms = 0;
    for (let i = 0; i < 300; i++) {
      if ([3, 20, 26, 80, 130, 131, 200].includes(i)) { p.set((R() - 0.5) * 6000, 0, (R() - 0.5) * 6000); p.y = Math.max(W.heightAt(p.x, p.z), W.waterLevel ?? 0) + [0, 30, 4][booms % 3]; const k = [1, 0.3, 2][booms++ % 3]; X.explosion(p, k); const live = u.on ? Math.max(0, 1 - u.t / u.d) : 0; Object.assign(u, { x: p.x, y: p.y + 3, z: p.z, i: Math.max(2000 * k, u.i * live), t: 0, on: true }); }
      X.update(1 / 30, wind); if (u.on && (u.t += 1 / 30) > u.d) u.on = false; dark = i > 100; B.on(i % 17 !== 16); B.frame(cam); const w = B.apart(); if (w) bad ||= `frame ${i}: ${w}`; idle += B.again(cam); for (const d of drawn(B.N)) lit.add(d.par.pts[2]);
    }
    add('every frame, drawn as it was', bad, `300 frames, ${booms} explosions, ${lit.size} strengths`); ok('it was seen', lit.size > 100, lit.size); ok('nothing changed, nothing sent', idle === 0, idle); B.end(); X.dispose(); if (night) Object.defineProperty(W, 'night', night); else delete W.night; add('nothing refused, nothing left', await gone(B.N));
  },
};
