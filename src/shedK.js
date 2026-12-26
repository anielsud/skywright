// The hangar's and the wind tunnel's rooms, the page's side of kern/shed.h: their meshes handed over once, and a frame: what each piece looks like now (its material's numbers, its picture,
// where it is), the lamps, the camera. The layers: gfx/layers/hangar.js, tunnel.js.
import * as THREE from 'three';
import { noWorld } from './worldK.js';
import { put } from './worksK.js';
import { floatsOf } from './threeFast.js';
import { shown } from './place.js';
import { Pen } from './gfx/pen.js';
import { core } from './gfx/mode.js';
import { samplerOf } from './gfx/layers/groundKit.js';
import { indexOf, boxOf } from './gfx/layers/threeKit.js';
import { HANGAR_LOOK } from './hangarFloor.js';
import { HW, HD, EAVE, RIDGE } from './hangarEnv.js';

export const BATCH = 0, GLASS = 1, FLOOR = 2, SKY = 3, HILLS = 4, FLAT = 5, OVER = 6; // (kern/shed.h)
const FRAME = 107, ROW = 31, SOON = 0xffffffff, L = HANGAR_LOOK, WHITE = new THREE.Color(1, 1, 1);
// a line's corners: two an edge
const edges = (o, g, n) => (o.isLineSegments ? indexOf(g) : Uint16Array.from({ length: Math.max(0, n - 1) * 2 }, (_, i) => (i >> 1) + (i & 1)));

export class RoomK {
  // M: its materials ({ name: id }, loaded)
  constructor(ctx, M, tunnel = false) {
    const E = (this.E = noWorld().E); this.ctx = ctx; this.kit = ctx.kit; this.tunnel = tunnel; this.of = []; this.late = {}; this.over = new Map(); this.n = 0; this.F = new Float32Array(64 * ROW); this.U = new Uint32Array(this.F.buffer); this.D = new Float64Array(FRAME);
    E.areset(); this.p = E.shedNew(tunnel ? 1 : 0, put(E, Float64Array.from([HW, HD, EAVE, RIDGE, ...L.fill, L.fillNight, L.floorGain, L.keyAsSun]))) >>> 0; this.t = E.halloc(FRAME * 8) >>> 0; this.pen = new Pen(ctx, E, this.p); this.pen.mats(M);
  }
  // f: hands over what it has at the start
  make(f) { this.E.penBegin(this.p); f(this); this.pen.send(); this.E.atrim(); }
  // a mesh (or lines) of three's as a piece of the room
  add(o, kind) {
    const { E } = this, g = o.geometry, A = g.attributes, m = o.material, n = A.position.count, lines = o.isLine, ix = lines ? edges(o, g, n) : indexOf(g), b = boxOf(g), f = (a, k) => (a && kind < FLAT ? put(E, floatsOf(a, k)) : 0), po = m.polygonOffset;
    const i = E.shedPiece(this.p, kind, put(E, Int32Array.of(n, ix.length, ix.BYTES_PER_ELEMENT, m.side, m.depthWrite === false ? 0 : 1, o.renderOrder | 0, lines ? 1 : 0)), put(E, floatsOf(A.position, 3)), f(A.normal, 3), f(A.uv, 2), f(A.color, 3), kind === FLOOR ? put(E, floatsOf(A.uv1, 2)) : 0, put(E, ix),
      put(E, Float32Array.of(...b.center, ...b.half, po ? m.polygonOffsetFactor : 0, po ? m.polygonOffsetUnits : 0)), put(E, Float32Array.from(o.matrixWorld.elements)));
    return (this.of[i] = { o, kind, i, n, ver: A.position.version, at: this.n });
  }
  // one that stays as it is, but for what C++ moves of it: a piece of the tunnel's (tunnelScene.js)
  still(q) {
    const { E } = this, { g, kind, col } = q, A = g.attributes, n = A.position.count, ix = indexOf(g), b = boxOf(g), f = (a, k) => (a && kind < FLAT ? put(E, floatsOf(a, k)) : 0), at = q.at.elements;
    const i = E.shedPiece(this.p, kind, put(E, Int32Array.of(n, ix.length, ix.BYTES_PER_ELEMENT, q.side, q.depth ? 1 : 0, q.order, 0)), put(E, floatsOf(A.position, 3)), f(A.normal, 3), f(A.uv, 2), f(A.color, 3), 0, put(E, ix), put(E, Float32Array.of(...b.center, ...b.half, 0, 0)), put(E, Float32Array.from(at)));
    if (q.role) E.shedRole(this.p, i, q.role); (this.stills ||= [])[i] = q; const lit = q.basic && kind < FLAT; (this.rows_ ||= [])[i] = Float32Array.of(1, ...at, ...col, q.clear, kind < FLAT && !q.basic ? q.metal : 0, lit ? 1 : 0, 0, 1, 1, 0, 0, lit && q.plain ? 1 : 0, 0, 0);
  }
  // their rows, given once, and again when the bank has moved; a picture of one's, once it's there
  stay() {
    const { E, stills, rows_ } = this, p = E.shedRows(this.p) >>> 0; if (p !== this.bank) { this.bank = p; const F = new Float32Array(E.memory.buffer, p, stills.length * ROW); rows_.forEach((r, i) => F.set(r, i * ROW)); this.late_ = stills.flatMap((q, i) => (q.map ? [i] : [])); }
    this.late_ = this.late_.filter((i) => { const t = stills[i].map, id = this.kit.tex(t) || 0; if (id) new Uint32Array(E.memory.buffer, p + (i * ROW + 29) * 4, 2).set([id, samplerOf(t, this.kit.aniso)]); return !id; });
    new Float64Array(E.memory.buffer, this.t, FRAME).set(this.D);
  }
  // what is drawn over the room now (roots: groups of three's, or null): new ones handed over, those gone dropped, their corners given again where they moved
  overlay(roots) {
    const { E } = this, take = (o) => {
      const P = (o.isMesh || o.isLine) && !Array.isArray(o.material) && o.geometry?.index?.count !== 0 && o.geometry?.attributes.position; if (!P?.count) return; let q = this.over.get(o); if (q && q.n !== P.count) { this.gone(q); q = null; }
      if (!q) this.over.set(o, (q = this.add(o, o.material.depthTest === false ? OVER : FLAT))); else if (q.ver !== P.version) { q.ver = P.version; E.shedMoved(this.p, q.i, put(E, floatsOf(P, 3))); } q.at = this.n;
    };
    for (const r of roots) r?.traverse(take); for (const q of this.over.values()) if (q.at !== this.n) this.gone(q);
  }
  gone(q) { this.E.shedGone(this.p, q.i); this.of[q.i] = null; this.over.delete(q.o); }

  // ---- a frame's numbers
  row(F, U, a, q) {
    const { o, kind } = q, m = o.material, c = m.color || WHITE, basic = !!m.isMeshBasicMaterial; F[a] = shown(o) && m.visible !== false ? 1 : 0; F.set(o.matrixWorld.elements, a + 1); F[a + 17] = c.r; F[a + 18] = c.g; F[a + 19] = c.b; F[a + 20] = m.transparent ? m.opacity ?? 1 : 1; if (kind >= FLAT || kind === SKY) return;
    F[a + 21] = basic ? 0 : m.metalness ?? 0; F[a + 22] = basic ? 1 : 0; F[a + 23] = m.fog === false ? 1 : 0; F[a + 28] = basic && m.toneMapped === false ? 1 : 0;
    const { look } = this, t = look ? look(q, F, a + 17) : m.map || null; if (t) { if (t.matrixAutoUpdate) t.updateMatrix(); const e = t.matrix.elements; F[a + 24] = e[0]; F[a + 25] = e[4]; F[a + 26] = e[6]; F[a + 27] = e[7]; } else { F[a + 24] = F[a + 25] = 1; F[a + 26] = F[a + 27] = 0; }
    const id = t ? this.kit.tex(t) || 0 : 0; U[a + 29] = id || (t ? SOON : 0); U[a + 30] = id ? samplerOf(t, this.kit.aniso) : 0; // (not here yet: not drawn till it is; the tunnel's is plain meanwhile, stay)
  }
  // (kept here and put there in one go, just before it's asked: a picture asked for meanwhile may grow the memory, and any view of it is then dead)
  rows() {
    const { of } = this, n = of.length * ROW; if (this.F.length < n) { const F = new Float32Array(n * 2); F.set(this.F); this.F = F; this.U = new Uint32Array(F.buffer); }
    for (let i = 0; i < of.length; i++) if (of[i]) this.row(this.F, this.U, i * ROW, of[i]);
  }
  there() { const { E } = this, p = E.shedRows(this.p) >>> 0, b = E.memory.buffer, n = this.of.length * ROW; new Uint32Array(b, p, n).set(this.U.subarray(0, n)); new Float64Array(b, this.t, FRAME).set(this.D); }
  // key, sun: lamps (the hangar's over the vehicle and its sun; the tunnel's fill and its sun), dome: its hemisphere light
  lamps({ key, sun, dome }, on, fog, mid) {
    const D = this.D; let k = 0; const v = (q) => { D[k++] = q.x; D[k++] = q.y; D[k++] = q.z; }, c = (q) => { D[k++] = q.r; D[k++] = q.g; D[k++] = q.b; }, beam = (l) => { v(l.position); v(l.target.position); c(l.color); D[k++] = l.visible ? l.intensity : 0; D[k++] = l.angle || 0; D[k++] = l.penumbra || 0; };
    D[k++] = on ? 1 : 0; D[k++] = core.renderer?.toneMappingExposure ?? 1; c(fog ? fog.color : WHITE); D[k++] = fog ? fog.near : -1; D[k++] = fog ? fog.far : 1; if (mid) v(mid); else k += 3; beam(key); beam(sun); v(dome.position); c(dome.color); c(dome.groundColor); D[k++] = dome.intensity;
  }
  // the hangar's own: E: its hangarEnv.js; floor: its floor's picture
  hangar(E, floor, camera, canvas) {
    const D = this.D, S = E.skyU; let k = 44; const c = (q, m = 1) => { D[k++] = (q.r ?? q.x) * m; D[k++] = (q.g ?? q.y) * m; D[k++] = (q.b ?? q.z) * m; }; c(S.zenith.value); c(S.horizon.value); c(S.sunCol.value); D[k++] = S.night.value; c(S.sunDir.value);
    const id = floor ? this.kit.tex(floor) || 0 : 0; D[k++] = id; D[k++] = id ? samplerOf(floor, this.kit.aniso) : 0; c(E.shaftMat.uniforms.tint.value); c(E.dustMat.uniforms.tint.value); D[k++] = E.dustMat.uniforms.time.value; D[k++] = shown(E.shafts) ? 1 : 0; D[k++] = shown(E.dust) ? 1 : 0;
    D[k++] = E.tier === 'high' || E.tier === 'ultra' ? 1 : 0; D[k++] = canvas.width; D[k++] = canvas.height; D.set(camera.matrixWorld.elements, k); D.set(camera.projectionMatrix.elements, k + 16); D[k + 32] = camera.near; D[k + 33] = camera.far;
  }
  // the sun's shafts (k 0) or its dust (1), when made again
  sun(k, o, own) { const g = o.geometry, P = g.attributes.position; this.rays ||= []; if (this.rays[k] === g || !shown(o)) return; this.rays[k] = g; this.E.shedSun(this.p, k, P?.count || 0, put(this.E, P?.array), put(this.E, g.attributes[own]?.array)); }
  // a frame of what stays (f: puts in its numbers)
  now(f) { const { E } = this; E.penBegin(this.p); f(this); this.stay(); E.shedFrame(this.p, this.t); this.pen.send(); }
  // f: puts in what else the frame has, once the room for it is there
  frame(roots, f) { const { E } = this; this.n++; E.penBegin(this.p); this.overlay(roots); f?.first?.(); this.rows(); f.numbers(this); this.there(); const asks = E.shedFrame(this.p, this.t); this.pen.send(); return asks; }
  // a material it would draw with, loaded when first wanted, and drawn with once it has been warm-drawn (after a quality change inside the hangar it waits its turn). again: asks for another frame
  want(name, again) {
    const { ctx, late } = this, q = (late[name] ||= {}); if (q.id) { if (!ctx.gfx.warmInfo?.()?.queued) this.pen.mats({ [name]: q.id }); again(); return; }
    q.on ||= ctx.material(name).then((id) => { q.id = id; again(); }, (e) => console.error(`render core ${name}: ${e.message || e}`));
  }
  end() { if (!this.p) return; this.E.shedFree(this.p); this.E.hfree(this.t); this.p = 0; }
}
