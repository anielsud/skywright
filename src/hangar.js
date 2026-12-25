// The hangar: assemble a plane from parts. Here: what is drawn, the built vehicle, and what the page's buttons and pointer do; the camera, picking, placing, the marks, when to build and when to
// draw are worked out in compiled code (kern/hangar.h, hangarK.js), the design itself too (kern/bench.h, bench.js).
import * as THREE from 'three';
import { Stage } from './place.js';
import { PARTS } from './parts.js';
import { sizeAxes, cloneDesign } from './design.js';
import { Bench, partNumber } from './bench.js';
import { HangarK, DOWN, MOVE, UP, LOST, DRAW, RAY, CATCH, PLACE, MISS, CHOSE, WHOLE, FOOT, QUICK, LIT, REFIT } from './hangarK.js';
import { Built, SOLO } from './built.js';
import { ControlPreview } from './controlCheck.js';
import { HangarEnv } from './hangarEnv.js';
import { picturesIn, picturesReady } from './pictures.js';
import { uprightStage } from './launchStand.js';
import { setRefit } from './crew.js';

// the hour the flight settings will fly at: the hangar's daylight follows it
const flightHour = () => { try { const t = JSON.parse(localStorage.getItem('skywright.flight'))?.time; return Number.isFinite(t) ? t : 10; } catch { return 10; } };

const SLICE_MS = 6; // the spread rebuild's work a frame (it runs whole stages: a longer one is one frame's)
const ghostMat = new THREE.MeshBasicMaterial({ color: 0x4fc3ff, transparent: true, opacity: 0.45, depthWrite: false });

// a box's twelve edges, a metre a side: moved and stretched to where it's wanted
function boxLines(color) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 24 }, (_, i) => ((i / 3 | 0) >> (i % 3)) & 1 ? 0.5 : -0.5), 3)); g.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7]); return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, toneMapped: false })); }

export class Hangar {
  constructor(renderer, ui, audio) {
    this.renderer = renderer; this.ui = ui; this.audio = audio;
    this.scene = new Stage();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 2000); // (where it is: kern/hangar.h)
    this.sphere = new THREE.Sphere(new THREE.Vector3(0, 1.5, 0), 4); // (round the vehicle)
    this.bench = new Bench(); this.showBalance = true; this.holding = false; // (the design, what's chosen of it, its symmetry, the steps back: kern/bench.h)
    this.placing = null; this.ghost = null; this.wide = 1;
    this.buildEnv();
    this.designGroup = new THREE.Group(); this.scene.add(this.designGroup); this.built = null; // (where the vehicle stands, and it: built.js)
    this.markers = this.buildMarkers();
    this.selBox = boxLines(0xffd400); this.selBox.visible = false; this.scene.add(this.selBox);
    this.bindPointer();
    this.onChange = () => {}; this.onRebuilt = () => {};
    this.preview = new ControlPreview(() => this.K); // control check: arrows/WASD, Q/E, F
  }

  // its compiled side, begun when it's first wanted: the page makes its hangar before there's a memory for that to live in (main.js boot)
  get K() { if (!this._k) { this._k = new HangarK(this.bench); this._k.aspect(this.wide); this.env.setHour(flightHour()); } return this._k; }
  set lastRebuild(t) { this.K.last(t); }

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
    this.K.open(on); this.needsRender = true; this.preview.enabled = on;
    const cv = this.renderer.domElement;
    if (on) {
      // back from a flight: faded in from the first frame drawn (update)
      if (this.away) { this.away = false; this.fade = true; cv.style.transition = 'none'; cv.style.opacity = '0'; }
      this.env.setHour(flightHour());
      if (rebuild) this.rebuild(); // (not at start-up: load() has just built it)
    } else {
      cv.style.transition = 'none'; cv.style.opacity = ''; // the flight shares the canvas
      this.away = true;
      this.cancelSliced();
    }
  }

  // ---------- design editing ----------
  get design() { return this.bench.design; }
  get sel() { return this.bench.sel; }
  set sel(i) { this.bench.sel = i; }
  // symmetry: 0 off, 2 mirrored, 3 / 4 round the long axis (those two for a rocket only: symAllowed)
  get symMode() { return this.bench.sym; }
  set symMode(n) { this.bench.sym = n; }
  get canUndo() { return this.bench.back > 0; }
  get canRedo() { return this.bench.fwd > 0; }
  undo() { if (this.bench.undo()) this.rebuild(); }
  redo() { if (this.bench.redo()) this.rebuild(); }
  load(design, frame = true) { this.bench.load(cloneDesign(design)); this.rebuild(); if (frame) this.frame(); this.K.play(); }
  // the set part i is in: { sym: how they're laid out, copies: which parts }
  symSet(i) { return this.bench.set(i); }
  symAllowed(n) { return this.bench.allows(n); }
  // Pick a symmetry. With a part selected its set is made over to it; the part itself stays where it is.
  applySymmetry(n) { if (this.bench.apply(n)) this.rebuild(); }
  // The chosen part edited, its copies with it (did: whether anything was). undo: a step to go back to: false for what follows the first of one slider drag or button hold.
  edited(did, undo = true) { if (!did) return; const drag = !undo || this.holding; if (drag && this.moveParts()) return; this.rebuild({ drag, tap: undo }); }
  // Fine placement. Move/rotate take absolute values so the inspector can drive them with sliders
  setPosVec(pos, undo = true) { this.edited(this.bench.move(pos, undo), undo); }
  // A Move or Turn button (kern/hangar.h nudge): dir along or about an axis as the vehicle's shown (0 = side to side / nose up, 1 = up / turn, 2 = back / roll); held: seconds since it began to repeat,
  // ticks: 60 ms each since the last. Added up as they come; nudged() moves the part, at most once a frame
  nudge(move, axis, dir, first, held, ticks) { this.K.nudge(move, axis, dir, first, held, ticks); }
  nudged(first) { this.edited(this.bench.do((E) => E.hgNudged(this.K.p, first)), first); }
  resetRotation() { this.edited(this.bench.turn([0, 0, 0, 1], true)); }
  // Engine tuning (power multiplier, rocket burn seconds); a value equal to stock is stored as absent.
  setTune(key, v, stock, undo = true) { this.edited(this.bench.tune(key === 'burn', v, stock, undo), undo); }
  // Part sizing. axis is a sizeSliders() key (len/dia/span/chord/size).
  resizePart(axis, v, undo = true) { const p = this.design.parts[this.sel]; if (p) this.edited(this.bench.size(sizeAxes(p.id, axis), v, undo), undo); }
  // Line the selected part up with its parent part or the whole vehicle: axis 0 = side to side, 1 = up and down, as shown (a standing rocket's up is along it)
  alignSel(axis, to = 'parent') { const did = this.bench.align(axis, to !== 'parent', this.designGroup.quaternion.toArray()); this.edited(did, false); return did; }
  // where the chosen part is and how it's turned, as the vehicle's shown (a standing rocket's up is along it): [side, up, back, then degrees: nose, turn, roll]
  reading() { return this.K.read(); }
  flip() { this.edited(this.bench.flip()); }
  paint(color) { this.edited(this.bench.paint(color)); this.audio.play('paint'); }
  deleteSel() { if (this.bench.cut()) { this.rebuild(); this.audio.play('remove'); } }
  clear() { this.bench.clear(); this.rebuild(); }

  startPlacing(id) {
    this.placing = id; this.K.put(partNumber(id)); this.bench.chose(-1);
    if (this.ghost) { this.scene.remove(this.ghost); this.ghost = null; }
    const g = PARTS[id].build(PARTS[id].color);
    g.traverse((o) => { if (o.isMesh) { o.material = ghostMat; o.castShadow = false; } });
    g.visible = false; this.ghost = g; this.scene.add(g);
    if (!this.design.parts.length) { this.place(); }
    this.onChange();
  }
  cancelPlacing() { this.placing = null; this.K.put(-1); if (this.ghost) { this.scene.remove(this.ghost); this.ghost = null; } this.onChange(); }

  // the part being put on, where a tap met the vehicle (there), or the first one
  place(there = false) {
    if (!this.placing || !this.bench.do((E) => E.hgPlace(this.K.p, there))) return;
    this.cancelPlacing();
    this.rebuild();
    this.audio.play('place');
    if (this.design.parts.length === 1) this.frame();
  }

  // ---------- rendering the design ----------
  // Every step of a slider drag or a held Move / Turn / Size button (drag: the press too, main.js sets holding until the
  // release) and back-to-back rebuilds get a coarse skin blend, no small fittings and no crew (no posture solve); the
  // full build follows a moment after the last one. A tap (one step) leaves the light in its cabins to that later build:
  // a run of taps works it out once. (Which it is, and when the later one's due: kern/hangar.h build, step)
  rebuild({ full = false, drag = false, tap = false } = {}) {
    const now = performance.now(), how = this.K.build(full, drag, tap, now), quick = (how & QUICK) !== 0; this.cancelSliced();
    setRefit((how & REFIT) !== 0); // (a crew's posture kept where it still fits: crew.js solvePosture; not when a design is loaded)
    let B; try { B = new Built(this.design, { quick, full: !quick, crew: !quick, lit: (how & LIT) !== 0 }); } finally { setRefit(false); } this.rebuildMs = performance.now() - now; this.rebuildQuick = quick;
    this.swap(B, { quick, ms: () => performance.now() - now, kind: quick ? 'quick' : 'full' });
    if (!picturesIn(this.design)) { const d = this.design; picturesReady(d).then(() => { if (this.design === d && picturesIn(d)) this.K.later(performance.now()); }); } /* (a cockpit not shown before: its pictures arrive a moment after it, then it is built again with its panels' light) */
  }
  // The full rebuild after an edit, a stage or so a frame (update -> stepSliced), while the vehicle as it was stays on screen;
  // then swapped in. Any other edit or rebuild meanwhile drops it (cancelSliced) and starts again.
  rebuildSliced() {
    this.cancelSliced(); const design = cloneDesign(this.design);
    this.job = { ver: this.bench.ver, gen: Built.slowly(design, {}), t0: performance.now(), work: 0, max: 0, steps: 0, frames: 0 };
  }
  cancelSliced() { const J = this.job; if (!J) return; this.job = null; J.gen.return(); J.out?.end(); }
  stepSliced(budget = SLICE_MS) {
    const J = this.job; if (!J) return;
    if (this.bench.ver !== J.ver) { this.rebuildSliced(); return; } // (changed meanwhile: start again)
    if (J.out) { const t = performance.now(); this.job = null; this.rebuildMs = J.work; this.rebuildQuick = false; this.swap(J.out, { quick: false, kind: 'sliced', ms: () => J.work + performance.now() - t, last: () => performance.now() - t, J }); return; }
    const t = performance.now(); J.frames++; setRefit(true);
    try {
      do { const s = performance.now(), r = J.gen.next(), d = performance.now() - s; J.work += d; J.max = Math.max(J.max, d); J.steps++; if (r.done) { J.out = r.value; break; } } while (performance.now() - t < budget); // (swapped in on the next frame: a frame of its own)
    } catch (e) { console.warn('hangar sliced rebuild', e); this.job = null; this.rebuild({ full: true }); } finally { setRefit(false); }
  }
  // built vehicle B in the old one's place, which goes once B has been drawn (update)
  swap(B, { quick, ms, kind, last = null, J = null }) {
    (this.spent ||= []).push(...(this.built ? [{ B: this.built, n: 0 }] : [])); this.designGroup.clear(); this.designGroup.position.set(0, 0, 0); this.designGroup.rotation.set(0, 0, 0); this.designGroup.updateMatrixWorld(true); this.built = B; this.designGroup.add(B.root);
    for (const q of B.solos) if (q.what === SOLO.DISC) q.seen = false; // (nothing turns here)
    // rest on the floor: lowest point at y=0 (gear touching); a vertical launcher stands on its tail on a launch stand
    this.stats = this.bench.stats(); this.preview.attach(this.design, B, this.bench);
    if (this.stand) { this.scene.remove(this.stand); this.stand.traverse((o) => o.geometry?.dispose()); this.stand = null; }
    const up = uprightStage(this.design, this.designGroup, this.stats, { built: B });
    if (up) { this.stand = up.stand; this.scene.add(this.stand); }
    this.designGroup.updateMatrixWorld(true); const K = this.K; this.told();
    const did = K.built(B.box, B.bounds(), this.stand && new THREE.Box3().expandByObject(this.stand), up?.y, this.designGroup.rotation.x !== 0); this.designGroup.position.y = K.one('y'); this.designGroup.updateMatrixWorld(true);
    if (did & FOOT) this.env.setPlaneFootprint(K.one('stands') ? [...K.all('foot')] : null); this.fitted(); this.placeMarkers();
    this.tops = B.tops.map((k) => { const m = new THREE.Matrix4(); if (k >= 0) B.craft.at(k, m); return m; }); // (moveParts: what each part was built at)
    this.updateSelection(); this.needsRender = true;
    this.onChange();
    const end = performance.now(); this.K.last(end); this.onRebuilt(ms(), kind, J && { slice_max: Math.max(J.max, last()), frames: J.frames, steps: J.steps, wall: end - J.t0 }); // (main.js hangar_perf: the whole rebuild's work; spread over frames: its longest piece, the swap included)
  }
  bounds() { const b = this.built.bounds(); if (this.stand) b.expandByObject(this.stand); return b; }
  // A held Move / Turn / Size step or a slider drag (#530): when parts were only moved, turned or sized since the vehicle was
  // built, they are moved there as they were built, and the full rebuild waits for the release, as after quick rebuilds: well
  // under a millisecond, nothing uploaded. While held, what the assembly fits round a moved part (fillets, skin blends, gear
  // legs, interiors cut) stays as it was built; the balance markers and the control check follow. false: do a rebuild instead
  // (the edit changed something else).
  moveParts() {
    const B = this.built, t0 = performance.now(), L = B && this.bench.moved(); if (!L) return false;
    const M = L.filter(([i]) => B.tops[i] >= 0); for (const [i, m] of M) B.craft.put(B.tops[i], m.multiply(this.tops[i]));
    this.cancelSliced(); if (M.length) { B.craft.again(); B.place(); B.root.updateMatrixWorld(true); }
    this.stats = this.bench.stats(); this.told(); this.K.shifted(performance.now()); this.placeMarkers();
    this.updateSelection(); this.onChange();
    this.onRebuilt(performance.now() - t0, 'move');
    return true;
  }

  // ---------- what's worked out, shown ----------
  told() { const K = this.K; K.tell('dots', this.showBalance); K.tell('holding', this.holding); }
  placeCamera() { const K = this.K, c = this.camera, near = K.one('near'), aspect = K.one('aspect'); K.to('at', c.position); K.to('q', c.quaternion); if (c.near !== near || c.aspect !== aspect) { c.near = near; c.aspect = aspect; c.updateProjectionMatrix(); } }
  // the balance markers: centre of mass, centre of lift, thrust
  placeMarkers() {
    const K = this.K; if (!(this.markers.visible = K.one('dots') !== 0)) return;
    K.to('com', this.comM.position); K.to('col', this.colM.position); this.colM.visible = K.one('lifts') !== 0;
    const a = this.thrustArrow; a.visible = K.one('pushes') !== 0; a.position.copy(this.comM.position); K.to('push', a.quaternion); a.setLength(K.one('length'), 0.6, 0.35);
  }
  placeGhost() { const K = this.K, g = this.ghost; if (!g) return; g.visible = K.one('ghost') !== 0; if (g.visible) { K.to('gAt', g.position); K.to('gQ', g.quaternion); g.scale.set(K.one('flip'), 1, 1); } }
  // the box round the chosen part
  updateSelection() {
    const K = this.K, B = this.built, o = this.selBox; K.box(this.sel >= 0 && B ? B.shop.box(B.V, this.sel) : null); o.visible = K.one('box') !== 0; if (o.visible) { K.to('bMid', o.position); K.to('bSize', o.scale); o.updateMatrixWorld(true); }
  }
  // the whole vehicle in view
  frame() { this.K.show(this.built ? this.bounds() : null); this.fitted(); }
  // looked at from there (tools: tools/gfx/hangar_shots.py)
  look(at, mid = this.K.all('mid')) { this.K.from(at, mid); this.placeCamera(); }
  fitted() { const K = this.K; K.to('core', this.sphere.center); this.sphere.radius = K.one('R'); this.placeCamera(); }

  // ---------- pointer ----------
  bindPointer() {
    const el = this.renderer.domElement, on = (k, what) => el.addEventListener(k, (e) => { if (this._k) this.pointer(what, e); }); let ctrl = false; // (ctrl: the key itself is down: a pinch on a touchpad comes as a wheel with Ctrl and no key)
    on('pointerdown', DOWN); on('pointermove', MOVE); on('pointerup', UP); on('pointercancel', LOST); el.style.touchAction = 'none';
    el.addEventListener('contextmenu', (e) => { if (this.preview.enabled) e.preventDefault(); });
    el.addEventListener('wheel', (e) => { if (this._k?.wheel(e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1) * (e.ctrlKey && !ctrl ? 10 : 1))) e.preventDefault(); }, { passive: false });
    for (const k of ['keydown', 'keyup']) document.addEventListener(k, (e) => { if (e.key === 'Control') ctrl = k === 'keydown'; }, { passive: true, capture: true });
  }
  pointer(what, e) {
    const K = this.K, el = this.renderer.domElement, r = el.getBoundingClientRect(), k = K.point(what, e.pointerId, e.clientX - r.left, e.clientY - r.top, r.width, r.height, e.pointerType === 'touch' ? -1 : e.button, e.ctrlKey || e.metaKey || e.shiftKey, performance.now());
    if (k & CATCH) el.setPointerCapture(e.pointerId); if (!(k & RAY)) return;
    const did = K.met(this.built?.meets(new THREE.Ray(K.to('ray', new THREE.Vector3()), K.to('along', new THREE.Vector3())))); this.placeGhost();
    if (did & PLACE) this.place(true); else if (did & MISS) this.ui.hint('Tap on your vehicle to attach the part');
    else if (did & CHOSE) { this.bench.chose(K.one('chosen')); this.updateSelection(); this.onChange(); if (this.sel >= 0) this.audio.play('select'); }
  }
  // Returns true when the view changed and needs drawing (the hangar only renders on demand).
  update(dt) {
    if (this.fade) {
      this.fade = false; this.needsRender = true; const cv = this.renderer.domElement; requestAnimationFrame(() => { cv.style.transition = 'opacity 0.25s'; cv.style.opacity = ''; });
    }
    const K = this.K, P = this.preview; this.told(); K.tell('flies', P.flies); const did = K.step(dt, performance.now()); if (did & DRAW) this.needsRender = true;
    this.placeCamera(); if (this.ghost?.visible) ghostMat.opacity = K.one('clear');
    if (P.flies && P.show(dt)) { K.tell('posed', 1); this.needsRender = true; } // (the control check moves surfaces and crew)
    if (did & WHOLE) this.rebuildSliced();
    if (this.spent?.length) this.spent = this.spent.filter((o) => (o.n++ < 2 ? (this.needsRender = true) : (o.B.end(), false))); // (the one before: drawn without since)
    if (this.job) this.stepSliced(); // (the full rebuild after an edit, a slice a frame: it redraws when swapped in)
    if (this.env.animating) { this.env.update(dt); this.needsRender = true; } // Ultra: dust in the sunbeams
    const r = this.needsRender; this.needsRender = false;
    return r;
  }
  /* (the frame-rate governor calls this on every resolution step with the same tier: the lighting is re-baked only when the tier changes, #717) */
  setQuality(tier) { this.K; /* (its light first) */ if (tier !== this._tier) { this._tier = tier; this.env.setTier(tier); } this.needsRender = true; }
  resize(w, h) { this.wide = w / h; this._k?.aspect(this.wide); this.needsRender = true; }
}
