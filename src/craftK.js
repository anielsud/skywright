// A vehicle in flight as it's drawn, its tree of pieces in compiled code (kern/craft.h): made once from the Object3Ds under
// ac.root and what each part says moves on it, then a call a frame moves, places and shows them all from the vehicle's own block
// of numbers (flightK.js), straight into the table of parts the renderer reads (gfx/layers/vehicle.js).
//  - what the batches draw (acBatch.js) is placed there and nowhere else: its Object3Ds stand still until something wants all of
//    them (root.updateMatrixWorld(true): a part breaking off, a cockpit's views being made), when they're told where they are
//  - what draws itself (crew, lamps, flames, discs, clipped legs, a panel's screens) and all it's on are the "awake": the
//    page places those each frame, told first where the moving ones among them are
//  - whether a piece is seen is the page's to say (o.visible), but for what a drive shows and hides (a blade, a folded leg, a link)
import * as THREE from 'three';
import { block, field, nth } from './flightK.js';
import { PARTS } from './parts.js';
import { RAMJET } from './supersonicParts.js';
import { evict } from './acBatch.js';

const SURF = 0, PROP = 1, FAN = 2, STRUT = 3, WHEEL = 4, FIXED = 5, SPIKE = 6, SLAT = 7, SPOIL = 8, DOOR = 9, WELL = 10, MOTOR = 11, FORK = 12, ARM = 13, AXLE = 14; // (kern/craft.h D_*)
const TURN_E = 1, WHOLE = 2, TURN_Z = 3, OWN = 4, ROW = 40, MAT = 16; // (OWN: seen or not is its drive's to say; a node there: ROW doubles, its place, angles, quaternion and size first, then whole numbers, its matrix from MAT)
const walk = THREE.Object3D.prototype.updateMatrixWorld, _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
const spent = new FinalizationRegistry(({ E, C, m }) => { E.craftEnd(C); E.hfree(m); });

export class CraftK {
  constructor(ac) {
    this.ac = ac; const root = (this.root = ac.root), N = (this.nodes = [root]), up = [-1], id = (this.id = new Map([[root, 0]])), crew = (this.crew = new Set()); this.grips = new Set(); /* (the bars their hands are on) */
    for (const p of ac.parts) if (p.alive) for (const r of p.obj.userData.crew || []) { crew.add(r.root); for (const h of r.bars?.grips || []) this.grips.add(h.o); }
    const add = (o, u) => { if (o.isBatchedMesh || crew.has(o)) return; const i = N.length; id.set(o, i); N.push(o); up.push(u); for (const c of o.children) add(c, i); }; for (const o of root.children) add(o, 0);
    for (const p of ac.parts) if (p.alive && p.gear?.wheelObj && !id.has(p.gear.wheelObj)) add(p.gear.wheelObj, -1); // (a bike's wheel, as the suspension moves it: on nothing, its fork or arm follows it)
    const gone = N.length; N.push(null); up.push(-1); const how = new Uint8Array(N.length), own = (this.own = new Uint8Array(N.length)), at = (o) => id.get(o) ?? gone; own[0] = own[gone] = 1;
    // what moves them, in the order the parts are asked
    const D = [], K = [], kids = [], P = [], PK = [], L = [], LK = [], drive = (kind, o, from, p, n = [], k = []) => { const i = D.length / 12; D.push(kind, at(o), from, p ? at(p.obj) : -1, ...n, ...Array(8 - n.length).fill(0)); K.push(...k, ...Array(24 - k.length).fill(0)); return i; };
    const euler = (o) => { const r = o.rotation.order; if (r !== 'XYZ' && r !== 'ZYX') throw new Error(`craft: turned ${r}`); how[at(o)] = r === 'XYZ' ? TURN_E : TURN_Z; }, list = (A) => { const k = kids.length; for (const o of A) { euler(o); kids.push(at(o)); } return [k, A.length]; }, live = ac.parts.filter((p) => p.alive), detail = root.userData.detail;
    this.discs = []; this.folds = [];
    for (const p of live) {
      for (const s of p.surfaces) if (s.ctrlObj) { euler(s.ctrlObj); drive(SURF, s.ctrlObj, field(s, 'surf', 'defl'), p); }
      const e = p.engine, g = p.gear; if (e?.prop) { const { spinner } = e.prop.userData; euler(spinner); for (const b of spinner.children) own[at(b)] = 1; this.discs.push([drive(PROP, spinner, e._o, p, list([...spinner.children]), [e.angle]), e.discMat]); }
      if (e?.fan) { euler(e.fan); drive(FAN, e.fan, e._o, p); }
      if (g?.retract && g.strut) { euler(g.strut); own[at(g.strut)] = 1; drive(STRUT, g.strut, 0, p, [g.fold.axis === 'x' ? 0 : 2], [g.fold.sign]); this.folds.push(p); }
      const w = g?.wheels[0]; if (g?.wheelObj && !w.float) { euler(g.wheelObj); drive(WHEEL, g.wheelObj, w._o, p, [...list([...g.wheelObj.children]), nth(ac, w), p.d.gear.wheels ? 0 : 1], [w.ls, p.p.mirror ? -1 : 1]); }
    }
    for (const d of detail?.doors || []) { for (const k of d.doors) drive(DOOR, k.piv, 0, null, [], [k.axis.x, k.axis.y, k.axis.z, k.sign]); own[at(d.well)] = 1; drive(WELL, d.well, 0, null); }
    for (const p of live) { const u = p.obj.userData, b = u.bike; if (!b) continue;
      const w = PARTS[p.p.id]?.gear && p.gear ? u.wheels : null, n = [w ? at(w) : -1], spin = w?.children[0] ? at(w.children[0]) : -1; euler(b.spin);
      if (u.bikeWheel === 'front') drive(FORK, b.steer, 0, p, [...n, at(b.slide), at(b.spin), spin], [...b.rakeQ.toArray(), b.Lf, b.ca, PARTS[p.p.id].gear.len]);
      else drive(ARM, b.arm, 0, p, [...n, 0, at(b.spin), spin, at(b.body), at(b.shaft), at(b.spring)], [b.len, b.py, b.La, PARTS[p.p.id].gear.len, ...b.lug.toArray(), ...b.top.toArray(), b.bL, b.sL]); }
    for (const p of live) { const u = p.obj.userData;
      if (u.wheelsFixed && u.wheels) { euler(u.wheelsFixed); euler(u.wheels); drive(FIXED, u.wheelsFixed, 0, p, [at(u.wheels)]); }
      if (u.spike) drive(SPIKE, u.spike, 0, p, [], [RAMJET.spikeTravel]);
      for (const s of u.slats || []) drive(SLAT, s.obj, 0, p, [], [s.chord, s.t || 0]);
      if (u.spoilers) { const a = p.surfaces.find((s) => s.role === 'aileron'); for (const s of u.spoilers) { euler(s.obj); drive(SPOIL, s.obj, a ? field(a, 'surf', 'defl') : -1, p); } } }
    for (const m of ac.boat?.motors || []) { const s = m.part.obj.userData.strut; if (s) { euler(s); drive(MOTOR, s, m.e._o, m.part, [], [m.part.p.mirror ? -1 : 1]); } }
    // a car's links and axles
    const pin = (a) => { if (a.lerp) { const x = pin(a.lerp[0]), y = pin(a.lerp[1]); P.push(2, 0, x, y); PK.push(0, 0, 0, a.lerp[2]); } else { P.push(a.noRot ? 1 : 0, at(a.o), 0, 0); PK.push(a.p.x, a.p.y, a.p.z, 0); } return P.length / 4 - 1; }, rig = detail?.rig;
    for (const x of rig?.axles || []) { how[at(x.obj)] = WHOLE; drive(AXLE, x.obj, 0, null, [pin(x.a), pin(x.b)], x.up.toArray()); }
    for (const m of rig?.meshes || []) { const l = m.userData.rigLink, i = at(m); how[i] = WHOLE; own[i] = 1; L.push(pin(l.a), pin(l.b), i, l.kind === 'coil' ? 1 : 0); LK.push(l.r, l.len || 0, l.kind === 'coil' ? rig.geoOf(l).userData.L0 : 1); }
    this.rows = (ac.batch?.entries || []).slice(); this.rows.forEach((e, i) => { e.row = i; }); this.links = new Set(rig?.meshes);

    const nN = N.length, d = new Float64Array(nN * 13), n = new Int32Array(nN * 4), moves = new Set([...kids, ...L.filter((_, i) => i % 4 === 2)]); for (let i = 0; i < D.length; i += 12) { moves.add(D[i + 1]); if (D[i] === FORK) moves.add(D[i + 5]).add(D[i + 6]); if (D[i] === ARM) for (const k of [6, 8, 9, 10]) moves.add(D[i + k]); } moves.delete(gone); this.moves = [...moves].sort((a, b) => a - b); this.how = how;
    N.forEach((o, i) => { const k = i * 13; n[i * 4] = up[i]; n[i * 4 + 1] = how[i]; n[i * 4 + 2] = i !== gone; n[i * 4 + 3] = i !== gone; if (!i || !o) { d[k + 9] = d[k + 10] = d[k + 11] = d[k + 12] = 1; return; }
      if (o.matrixAutoUpdate) { o.position.toArray(d, k); d[k + 3] = o.rotation.x; d[k + 4] = o.rotation.y; d[k + 5] = o.rotation.z; o.quaternion.toArray(d, k + 6); o.scale.toArray(d, k + 10); } else { o.matrix.decompose(_p, _q, _s); _p.toArray(d, k); _q.toArray(d, k + 6); _s.toArray(d, k + 10); } if (own[i] && !o.visible) n[i * 4 + 2] = 0; });
    block(ac, (E) => {
      const C = (this.C = E.craftNew(nN, D.length / 12, P.length / 4, L.length / 4, this.rows.length) >>> 0), lent = (A, f) => { const q = E.halloc(A.byteLength + 8) >>> 0; new A.constructor(E.memory.buffer, q, A.length).set(A); return f ? 0 : q; }; this.E = E;
      const given = (f, ...L) => { const q = L.map((A) => lent(A)); f(C, ...q); for (const x of q) E.hfree(x); };
      given(E.craftNodes, d, n); given(E.craftDrives, Float64Array.from(K), Int32Array.from(D)); given(E.craftPins, Float64Array.from(PK), Int32Array.from(P)); given(E.craftLinks, Float64Array.from(LK), Int32Array.from(L));
      this.m = E.halloc(48 + kids.length * 4 + nN) >>> 0; this.kids = this.m + 48; this.see = this.kids + kids.length * 4; new Int32Array(E.memory.buffer, this.kids, kids.length).set(kids);
      this.N = E.craftAt(C, 0, 0) >>> 0; this.k = this.discs.map(([i]) => E.craftAt(C, 3, i) >>> 0); spent.register(this, { E, C, m: this.m });
    });
    this.up = up.map((u) => (u < 0 ? null : N[u])); this.t = 0; this.look = 0; this.T = 0; this.changed = 0; this.listen(); root.updateMatrixWorld = (force) => (force ? this.all() : this.walk());
  }
  // its memory, as it is now (the module's can grow at any call)
  get f() { const b = this.E.memory.buffer; if (this.buf !== b) { this.buf = b; this.D = new Float64Array(b); this.I = new Int32Array(b); this.B = new Uint8Array(b); } return this.D; }

  // a frame of it: everything moved and placed, the renderer's table written, the page's own told
  step(dt) {
    const ac = this.ac, N = this.nodes, up = this.up, own = this.own; this.check(); if ((this.t++ & 7) === 0) { let n = 0; this.root.traverse(() => n++); if (n !== this.count) this.listen(); }
    block(ac, (E, p, c) => {
      const f = this.f, B = this.B, s = this.see, g = this.m >> 3; for (let i = 1; i < N.length - 1; i++) B[s + i] = own[i] ? OWN : (N[i].visible ? 1 : 0) | (N[i].parent === up[i] ? 2 : 0); B[s] = B[s + N.length - 1] = OWN;
      f[g] = dt; f[g + 1] = ac.gearT; f[g + 2] = ac.flaps; f[g + 3] = ac.mach || 0; f[g + 4] = ac.onGround && (ac.ctl.throttle || 0) < 0.1 && (ac.v?.length?.() || 0) > 6 ? 1 : 0; f[g + 5] = ac.crewSteer || 0;
      E.craftSeen(this.C, s); this.changed += E.craftStep(this.C, p, c, this.m, this.kids);
    });
    const f = this.f; this.discs.forEach(([, m], i) => { m.opacity = f[(this.k[i] >> 3) + 1]; }); for (const i of this.told) this.tell(i);
  }
  // ...and once the crew sit as they should: the page's own placed in the world
  placed() {
    this.walk(); // a leg folding into the body is cut off at the skin: what hangs below where it's fixed is kept (in the world)
    for (const { obj, gear } of this.folds) { const W = obj.matrixWorld; gear.clip.setFromNormalAndCoplanarPoint(_p.set(0, -1, 0).transformDirection(W), _s.set(0, -0.03, 0).applyMatrix4(W)); if (this.ac.gearT > 0.999) gear.clip.constant = 1e6; } // (fully down: no cut)
  }
  // node i's Object3D told where it is
  tell(i) {
    const f = this.f, o = this.nodes[i], k = (this.N >> 3) + i * ROW, h = this.how[i]; if (this.own[i]) o.visible = (this.I[(k + 13) * 2 + 2] & 1) !== 0;
    if (h === WHOLE) { const m = o.matrix.elements, a = k + MAT; for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) m[c * 4 + r] = f[a + r * 4 + c]; if (o.matrixAutoUpdate) o.matrix.decompose(o.position, o.quaternion, o.scale); return; }
    o.position.set(f[k], f[k + 1], f[k + 2]); if (h) o.rotation.set(f[k + 3], f[k + 4], f[k + 5]); else o.quaternion.set(f[k + 6], f[k + 7], f[k + 8], f[k + 9]); o.scale.set(f[k + 10], f[k + 11], f[k + 12]);
  }
  // the page's own, and every one of them (force: three's own walk)
  walk() { const r = this.root; if (r.matrixAutoUpdate) r.updateMatrix(); if (r.parent) r.matrixWorld.multiplyMatrices(r.parent.matrixWorld, r.matrix); else r.matrixWorld.copy(r.matrix);
    for (const o of this.awake) { if (o.matrixAutoUpdate) o.updateMatrix(); o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix); } for (const o of this.deep) o.updateMatrixWorld(true); }
  all() { for (const i of this.moves) this.tell(i); walk.call(this.root, true); }
  // who's awake: what no batch draws, and all it's on
  listen() {
    const on = new Set(), drawn = new Set((this.ac.batch?.entries || []).map((e) => e.o)), deep = (this.deep = []); let n = 0; const hold = (o) => { for (let q = o; q && q !== this.root && !on.has(q); q = q.parent) on.add(q); };
    const see = (o) => { n++; if (o === this.root) { o.children.forEach(see); return; } if (o.isBatchedMesh) return; if (this.crew.has(o) || o.isSkinnedMesh) { deep.push(o); hold(o.parent); o.traverse(() => n++); n--; return; } if (o.isLight || o.isCamera || o.isLOD || ((o.isMesh || o.isPoints || o.isSprite || o.isLine) && !drawn.has(o)) || !o.children.length && !o.isMesh || this.grips.has(o)) hold(o); o.children.forEach(see); };
    see(this.root); this.count = n; this.awake = []; this.root.traverse((o) => { if (on.has(o)) this.awake.push(o); }); this.told = this.moves.filter((i) => on.has(this.nodes[i]));
  }
  // a batched mesh whose material or shape was changed, or that has gone, draws itself again (every: all of them looked at now, not a quarter)
  check(every = false) {
    const B = this.ac.batch, L = B?.entries; if (!L) return; let out = false; const q = this.look++ & 3;
    for (let k = L.length - 1; k >= 0; k--) { if (!every && (k & 3) !== q) continue; const e = L[k]; if (evict(B, k)) { this.E.craftOff(this.C, e.row); out = true; } } if (out) this.listen();
  }
  // the renderer's table: slotOf(entry) its row there (-1: none), `across` rows to a line `texels` wide, `floats` of it. Then table(): it, as it is now
  slots(slotOf, across, texels, floats) {
    const n = new Int32Array(this.rows.length * 4), live = new Set(this.ac.batch.entries), E = this.E; this.rows.forEach((e, i) => { n[i * 4] = this.id.get(e.o); n[i * 4 + 1] = e.flip ? 1 : 0; n[i * 4 + 2] = slotOf(e); n[i * 4 + 3] = live.has(e) ? 1 : 0; });
    const q = E.halloc(n.byteLength + 8) >>> 0; new Int32Array(E.memory.buffer, q, n.length).set(n); this.T = E.craftRows(this.C, q, across, texels, floats) >>> 0; E.hfree(q); this.floats = floats; E.craftFill(this.C); this.changed = 1;
  }
  table() { this.changed = 0; return new Float32Array(this.E.memory.buffer, this.T, this.floats); }
  // the batches' own matrices brought up to date (a layer about to be made from them)
  settle() { this.all(); const m = new THREE.Matrix4(), v = new THREE.Matrix4().copy(this.root.matrixWorld).invert(); for (const e of this.ac.batch?.entries || []) { let on = true; for (let q = e.o; q && q !== this.root; q = q.parent) on &&= q.visible; e.batch.setVisibleAt(e.id, on); if (!on) continue; m.multiplyMatrices(v, e.o.matrixWorld); if (e.flip) for (let k = 0; k < 3; k++) m.elements[k] = -m.elements[k]; e.batch.setMatrixAt(e.id, m); } }
}
