// The hangar's room and the vehicle in it, as they're drawn: the page's game side. What is built, what's chosen of it, the camera, the pointer, the marks, when to build and when to draw: the session,
// in compiled code (kern/yard.h, hangarK.js), which the page works through the link (yard.js). Here it's shown, and what the session asks of the vehicle is done: built, moved, met by a ray (asked).
import * as THREE from 'three';
import { Stage } from './place.js';
import { PARTS } from './parts.js';
import { partOver, names, number } from './benchWords.js';
import { HangarK, BUILD, MOVE, RAY, BOX, BOUNDS, DRAW, WHOLE, FOOT, QUICK, LIT, REFIT, box6 } from './hangarK.js';
import { ASK } from './worldK.js';
import { Built, SOLO } from './built.js';
import { ControlPreview } from './controlCheck.js';
import { HangarEnv } from './hangarEnv.js';
import { picturesIn, picturesReady } from './pictures.js';
import { uprightStage } from './launchStand.js';
import { setRefit } from './crew.js';

const SLICE_MS = 6; // the spread rebuild's work a frame (it runs whole stages: a longer one is one frame's)
const ghostMat = new THREE.MeshBasicMaterial({ color: 0x4fc3ff, transparent: true, opacity: 0.45, depthWrite: false });

// a box's twelve edges, a metre a side: moved and stretched to where it's wanted
function boxLines(color) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 24 }, (_, i) => ((i / 3 | 0) >> (i % 3)) & 1 ? 0.5 : -0.5), 3)); g.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7]); return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, toneMapped: false })); }

export class Hangar {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new Stage();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 2000); // (where it is: kern/hangar.h)
    this.sphere = new THREE.Sphere(new THREE.Vector3(0, 1.5, 0), 4); // (round the vehicle)
    this.ghost = null; this.ghostOf = -1; this.wide = 1;
    this.buildEnv();
    this.designGroup = new THREE.Group(); this.scene.add(this.designGroup); this.built = null; // (where the vehicle stands, and it: built.js)
    this.markers = this.buildMarkers();
    this.selBox = boxLines(0xffd400); this.selBox.visible = false; this.scene.add(this.selBox);
    this.onRebuilt = () => {};
    this.preview = new ControlPreview(() => this.K); // (the control check, shown)
  }
  // the session, once the link's open (way: link.way): there's a memory for it to live in only then (main.js boot)
  open(way) { this.K = new HangarK(way); ASK.yard = (what, at) => this.asked(what, at); this.K.aspect(this.wide); }

  // ---- what the session asks (kern/yard.h Ask). One that fails is said, and the session goes on without
  asked(what, at) {
    const K = this.K; try {
      if (what === BUILD) { this.build(at); return 1; } if (what === MOVE) { this.moveParts(at); return 1; } const B = this.built; if (!B) return 0;
      if (what === RAY) { const h = B.meets(new THREE.Ray(K.to('ray', new THREE.Vector3()), K.to('along', new THREE.Vector3()))); return h ? K.give(at, [h.part, ...h.point.toArray(), ...h.normal.toArray()]) : 0; }
      if (what === BOX) return K.give(at, box6(B.shop.box(B.V, new Float64Array(K.mem.buffer, at, 1)[0]))); if (what === BOUNDS) return K.give(at, box6(this.bounds()));
    } catch (e) { globalThis.reportError ? reportError(e) : console.error(e); } return 0;
  }

  // The building, props, lighting and the view outside live in hangarEnv.js; the plane is the only thing you can pick.
  buildEnv() {
    const env = new HangarEnv(this.renderer, this.scene); this.env = env;
    env.onChange = () => { this.needsRender = true; };
  }

  buildMarkers() {
    const g = new THREE.Group();
    const mk = (color) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 14), new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95 })); m.renderOrder = 10; g.add(m); return m; };
    this.comM = mk(0xffd400); this.colM = mk(0x3ab0ff);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 24), new THREE.MeshBasicMaterial({ color: 0x111111, depthTest: false })); ring.renderOrder = 11; this.comM.add(ring);
    this.thrustArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(), 3, 0xff5a36, 0.6, 0.35);
    this.thrustArrow.traverse((o) => { if (o.material) { o.material.depthTest = false; o.renderOrder = 10; } });
    g.add(this.thrustArrow);
    this.scene.add(g);
    return g;
  }

  activate(on, { rebuild = true } = {}) {
    this.K.open(on); this.needsRender = true;
    const cv = this.renderer.domElement;
    if (on) {
      // back from a flight: faded in from the first frame drawn (update)
      if (this.away) { this.away = false; this.fade = true; cv.style.transition = 'none'; cv.style.opacity = '0'; }
      this.env.setHour(this.K.hour());
      if (rebuild) this.rebuild(); // (not at start-up: the page's load has just built it)
    } else {
      cv.style.transition = 'none'; cv.style.opacity = ''; // the flight shares the canvas
      this.away = true;
      this.cancelSliced();
    }
  }

  // ---------- the session, for main.js and the tools (window.__sky.hangar): as it is, and what the page does done from here ----------
  // the design (read anew once it has changed: not to be written), and what it amounts to
  get design() { const S = this.K.state(), k = `${S.ver} ${S.loads} ${S.names}`; if (this._of !== k) { this._of = k; this._design = this.K.design(S); this._stats = null; } return this._design; }
  get stats() { this.design; return (this._stats ||= this.K.stats()); }
  get sel() { return this.K.state().sel; }
  set sel(i) { this.K.do('choose', [i ?? -1]); }
  get placing() { return names[this.K.state().placing] ?? null; }
  get holding() { return !!this.K?.told('holding'); }
  set holding(v) { this.K.do('hold', [v ? 1 : 0]); }
  set lastRebuild(t) { this.K.last(t); }
  load(d) { this.K.do('load', [d.parts.length, d.vertical ? 1 : 0, ...d.parts.flatMap(partOver)], JSON.stringify({ ...d, parts: [] })); }
  undo() { this.K.do('undo'); }
  setPosVec(pos, first = true) { this.K.do('move', [...pos, first ? 1 : 0]); }
  paint(color) { this.K.do('paint', [color]); }
  deleteSel() { this.K.do('cut'); }
  startPlacing(id) { this.K.do('put', [number(id)]); }
  cancelPlacing() { this.K.do('put', [-1]); }
  rebuild({ full = false } = {}) { this.K.do('build', [full ? 1 : 0]); }

  // ---------- the vehicle built ----------
  // how (kern/hangar.h build): quick: a step of a slider drag or a held button, or one hard on another: a coarse skin blend, no small fittings and no crew (no posture solve); the full build follows a
  // moment after the last one. A tap leaves the light in its cabins to that later build: a run of taps works it out once
  build(how) {
    const now = performance.now(), quick = (how & QUICK) !== 0, design = this.design; this.cancelSliced();
    setRefit((how & REFIT) !== 0); // (a crew's posture kept where it still fits: crew.js solvePosture; not when a design is loaded)
    let B; try { B = new Built(design, { quick, full: !quick, crew: !quick, lit: (how & LIT) !== 0 }); } finally { setRefit(false); }
    this.swap(B, { ms: () => performance.now() - now, kind: quick ? 'quick' : 'full' });
    if (!picturesIn(design)) { const n = this.K.state().loads; picturesReady(design).then(() => { if (this.K.state().loads === n && picturesIn(this.design)) this.K.later(performance.now()); }); } /* (a cockpit not shown before: its pictures arrive a moment after it, then it is built again with its panels' light) */
  }
  // The full rebuild after an edit, a stage or so a frame (update -> stepSliced), while the vehicle as it was stays on screen;
  // then swapped in. Any other edit or rebuild meanwhile drops it (cancelSliced) and starts again.
  rebuildSliced() {
    this.cancelSliced();
    this.job = { ver: this.K.state().ver, gen: Built.slowly(this.design, {}), t0: performance.now(), work: 0, max: 0, steps: 0, frames: 0 };
  }
  cancelSliced() { const J = this.job; if (!J) return; this.job = null; J.gen.return(); J.out?.end(); }
  stepSliced(budget = SLICE_MS) {
    const J = this.job; if (!J) return;
    if (this.K.state().ver !== J.ver) { this.rebuildSliced(); return; } // (changed meanwhile: start again)
    if (J.out) { const t = performance.now(); this.job = null; this.swap(J.out, { kind: 'sliced', ms: () => J.work + performance.now() - t, last: () => performance.now() - t, J }); return; }
    const t = performance.now(); J.frames++; setRefit(true);
    try {
      do { const s = performance.now(), r = J.gen.next(), d = performance.now() - s; J.work += d; J.max = Math.max(J.max, d); J.steps++; if (r.done) { J.out = r.value; break; } } while (performance.now() - t < budget); // (swapped in on the next frame: a frame of its own)
    } catch (e) { console.warn('hangar sliced rebuild', e); this.job = null; this.rebuild({ full: true }); } finally { setRefit(false); }
  }
  // built vehicle B in the old one's place, which goes once B has been drawn (update)
  swap(B, { ms, kind, last = null, J = null }) {
    (this.spent ||= []).push(...(this.built ? [{ B: this.built, n: 0 }] : [])); this.designGroup.clear(); this.designGroup.position.set(0, 0, 0); this.designGroup.rotation.set(0, 0, 0); this.designGroup.updateMatrixWorld(true); this.built = B; this.designGroup.add(B.root);
    for (const q of B.solos) if (q.what === SOLO.DISC) q.seen = false; // (nothing turns here)
    // rest on the floor: lowest point at y=0 (gear touching); a vertical launcher stands on its tail on a launch stand
    const design = this.design; this.preview.attach(design, B);
    if (this.stand) { this.scene.remove(this.stand); this.stand.traverse((o) => o.geometry?.dispose()); this.stand = null; }
    const up = uprightStage(design, this.designGroup, this.stats, { built: B });
    if (up) { this.stand = up.stand; this.scene.add(this.stand); }
    this.designGroup.updateMatrixWorld(true); const K = this.K;
    const did = K.built(B.box, B.bounds(), this.stand && new THREE.Box3().expandByObject(this.stand), up?.y, this.designGroup.rotation.x !== 0); this.designGroup.position.y = K.one('y'); this.designGroup.updateMatrixWorld(true);
    if (did & FOOT) this.env.setPlaneFootprint(K.one('stands') ? [...K.all('foot')] : null);
    this.tops = B.tops.map((k) => { const m = new THREE.Matrix4(); if (k >= 0) B.craft.at(k, m); return m; }); // (moveParts: what each part was built at)
    this.needsRender = true; const end = performance.now(); this.onRebuilt(ms(), kind, J && { slice_max: Math.max(J.max, last()), frames: J.frames, steps: J.steps, wall: end - J.t0 }); // (main.js hangar_perf: the whole rebuild's work; spread over frames: its longest piece, the swap included)
  }
  bounds() { const b = this.built.bounds(); if (this.stand) b.expandByObject(this.stand); return b; }
  // A held Move / Turn / Size step or a slider drag (#530): when parts were only moved, turned or sized since the vehicle was
  // built, they are moved there as they were built, and the full rebuild waits for the release, as after quick rebuilds: well
  // under a millisecond, nothing uploaded. While held, what the assembly fits round a moved part (fillets, skin blends, gear
  // legs, interiors cut) stays as it was built. at: the session's list (kern/bench.h benchMoved): how many, then each: which part, how it has moved since it was built (three rows of four)
  moveParts(at) {
    const B = this.built, t0 = performance.now(), D = new Float64Array(this.K.mem.buffer, at), L = Array.from({ length: D[0] }, (_, i) => [D[1 + i * 13], new THREE.Matrix4().set(...D.subarray(i * 13 + 2, i * 13 + 14), 0, 0, 0, 1)]);
    const M = L.filter(([i]) => B.tops[i] >= 0); for (const [i, m] of M) B.craft.put(B.tops[i], m.multiply(this.tops[i]));
    this.cancelSliced(); if (M.length) { B.craft.again(); B.place(); B.root.updateMatrixWorld(true); }
    this.onRebuilt(performance.now() - t0, 'move');
  }

  // ---------- what's worked out, shown ----------
  show() { this.placeCamera(); this.K.to('core', this.sphere.center); this.sphere.radius = this.K.one('R'); this.placeMarkers(); this.placeGhost(); this.placeBox(); }
  placeCamera() { const K = this.K, c = this.camera, near = K.one('near'), aspect = K.one('aspect'); K.to('at', c.position); K.to('q', c.quaternion); if (c.near !== near || c.aspect !== aspect) { c.near = near; c.aspect = aspect; c.updateProjectionMatrix(); } }
  // the balance markers: centre of mass, centre of lift, thrust
  placeMarkers() {
    const K = this.K; if (!(this.markers.visible = K.one('dots') !== 0)) return;
    K.to('com', this.comM.position); K.to('col', this.colM.position); this.colM.visible = K.one('lifts') !== 0;
    const a = this.thrustArrow; a.visible = K.one('pushes') !== 0; a.position.copy(this.comM.position); K.to('push', a.quaternion); a.setLength(K.one('length'), 0.6, 0.35);
  }
  // what's being put on, see-through where the pointer has it
  placeGhost() {
    const K = this.K, id = K.one('placing'); if (id !== this.ghostOf) { this.ghostOf = id; if (this.ghost) { this.scene.remove(this.ghost); this.ghost = null; } if (id >= 0) { const P = PARTS[names[id]], g = (this.ghost = P.build(P.color)); g.traverse((o) => { if (o.isMesh) { o.material = ghostMat; o.castShadow = false; } }); this.scene.add(g); } }
    const g = this.ghost; if (!g) return; g.visible = K.one('ghost') !== 0; if (g.visible) { K.to('gAt', g.position); K.to('gQ', g.quaternion); g.scale.set(K.one('flip'), 1, 1); ghostMat.opacity = K.one('clear'); }
  }
  // the box round the chosen part
  placeBox() { const K = this.K, o = this.selBox; o.visible = K.one('box') !== 0; if (o.visible) { K.to('bMid', o.position); K.to('bSize', o.scale); o.updateMatrixWorld(true); } }
  // looked at from there (tools: tools/gfx/hangar_shots.py)
  look(at, mid = this.K.all('mid')) { this.K.from(at, mid); this.placeCamera(); }

  // Returns true when the view changed and needs drawing (the hangar only renders on demand).
  update(dt) {
    if (this.fade) {
      this.fade = false; this.needsRender = true; const cv = this.renderer.domElement; requestAnimationFrame(() => { cv.style.transition = 'opacity 0.25s'; cv.style.opacity = ''; });
    }
    const K = this.K, P = this.preview; K.tell('flies', P.flies); const did = K.step(dt); if (did & DRAW) this.needsRender = true; this.show();
    if (P.flies && P.show(dt)) { K.tell('posed', 1); this.needsRender = true; } // (the control check moves surfaces and crew)
    if (did & WHOLE) this.rebuildSliced();
    if (this.spent?.length) this.spent = this.spent.filter((o) => (o.n++ < 2 ? (this.needsRender = true) : (o.B.end(), false))); // (the one before: drawn without since)
    if (this.job) { this.stepSliced(); this.show(); } // (the full rebuild after an edit, a slice a frame: it redraws when swapped in)
    if (this.env.animating) { this.env.update(dt); this.needsRender = true; } // Ultra: dust in the sunbeams
    const r = this.needsRender; this.needsRender = false;
    return r;
  }
  /* (the frame-rate governor calls this on every resolution step with the same tier: the lighting is re-baked only when the tier changes, #717) */
  setQuality(tier) { if (!this._tier) this.env.setHour(this.K.hour()); if (tier !== this._tier) { this._tier = tier; this.env.setTier(tier); } this.needsRender = true; }
  resize(w, h) { this.wide = w / h; this.K?.aspect(this.wide); this.needsRender = true; }
}
