// The hangar: assemble a plane from parts.
import * as THREE from 'three';
import { Stage } from './place.js';
import { OrbitControls } from '../vendor/addons/OrbitControls.js';
import { PARTS } from './parts.js';
import { analyze, partMatrix, sizeAxes, cloneDesign } from './design.js';
import { Bench, placePart } from './bench.js';
import { Built, SOLO } from './built.js';
import { ControlPreview } from './controlCheck.js';
import { HangarEnv, HW, HD, EAVE } from './hangarEnv.js';
import { M } from './materials.js';
import { picturesIn, picturesReady } from './pictures.js';
import { Bag, bar } from './partDetail.js';
import { bikeStand } from './bikeParts.js';
import { boatTrailer } from './boatTrailer.js';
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
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 2000);
    this.camera.position.set(14, 7, 16);
    this.controls = new OrbitControls(this.camera, renderer.domElement);
    this.controls.enableDamping = true; this.controls.maxPolarAngle = Math.PI * 0.97; // can swing under the plane: the floor is one-sided, so it vanishes from below
    this.controls.minDistance = 3; this.controls.maxDistance = 150; // (fitted to the vehicle on every rebuild: fitOrbit)
    this.sphere = new THREE.Sphere(new THREE.Vector3(0, 1.5, 0), 4);
    this.controls.enabled = false;
    this.bench = new Bench(); this.showBalance = true; // (the design, what's chosen of it, its symmetry, the steps back: kern/bench.h)
    this.placing = null; this.ghost = null;
    this.buildEnv();
    this.designGroup = new THREE.Group(); this.scene.add(this.designGroup); this.built = null; // (where the vehicle stands, and it: built.js)
    this.markers = this.buildMarkers();
    this.selBox = boxLines(0xffd400); this.selBox.visible = false; this.scene.add(this.selBox);
    this.raycaster = new THREE.Raycaster();
    this.bindPointer();
    this.onChange = () => {}; this.onRebuilt = () => {};
    this.preview = new ControlPreview(this.bench); // control check: arrows/WASD, Q/E, F
  }

  // The building, props, lighting and the view outside live in hangarEnv.js; the plane is the only thing you can pick.
  buildEnv() {
    const env = new HangarEnv(this.renderer, this.scene); this.env = env;
    env.onChange = () => { this.needsRender = true; };
    this.key = env.sun;
    env.setHour(flightHour());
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
    this.controls.enabled = on; this.needsRender = true; this.preview.enabled = on;
    const cv = this.renderer.domElement;
    if (on) {
      // back from a flight: faded in from the first frame drawn (update)
      if (this.away) { this.away = false; this.fade = true; cv.style.transition = 'none'; cv.style.opacity = '0'; }
      this.env.setHour(flightHour());
      if (rebuild) this.rebuild(); // (not at start-up: load() has just built it)
    } else {
      cv.style.transition = 'none'; cv.style.opacity = ''; // the flight shares the canvas
      this.away = true;
      this.cancelSliced(); clearTimeout(this.fullT);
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
  load(design, frame = true) { this.bench.load(cloneDesign(design)); this.rebuild(); if (frame) this.frame(); this.preview.playCheck(); }
  // the set part i is in: { sym: how they're laid out, copies: which parts }
  symSet(i) { return this.bench.set(i); }
  symAllowed(n) { return this.bench.allows(n); }
  // Pick a symmetry. With a part selected its set is made over to it; the part itself stays where it is.
  applySymmetry(n) { if (this.bench.apply(n)) this.rebuild(); }
  // The chosen part edited, its copies with it (did: whether anything was). undo: a step to go back to: false for what follows the first of one slider drag or button hold.
  edited(did, undo = true) { if (!did) return; const drag = !undo || this.holding; if (drag && this.moveParts()) return; this.rebuild({ drag, tap: undo }); }
  // Fine placement. Move/rotate take absolute values so the inspector can drive them with sliders
  setPosVec(pos, undo = true) { this.edited(this.bench.move(pos, undo), undo); }
  // Turned about the vehicle's own axes as it's shown (0 = pitch about X, 1 = yaw about Y, 2 = roll about Z), starting from
  // a saved quaternion so a held button can apply its running total without drift or gimbal lock.
  rotateFrom(baseQuat, axis, deg, undo = true) { this.edited(this.bench.spin(baseQuat, axis, deg, this.displayQuat().toArray(), undo), undo); }
  resetRotation() { this.edited(this.bench.turn([0, 0, 0, 1], true)); }
  // Engine tuning (power multiplier, rocket burn seconds); a value equal to stock is stored as absent.
  setTune(key, v, stock, undo = true) { this.edited(this.bench.tune(key === 'burn', v, stock, undo), undo); }
  // Part sizing. axis is a sizeSliders() key (len/dia/span/chord/size).
  resizePart(axis, v, undo = true) { const p = this.design.parts[this.sel]; if (p) this.edited(this.bench.size(sizeAxes(p.id, axis), v, undo), undo); }
  // Line the selected part up with its parent part or the whole vehicle: axis 0 = side to side, 1 = up and down, as shown (a standing rocket's up is along it)
  alignSel(axis, to = 'parent') { const did = this.bench.align(axis, to !== 'parent', this.displayQuat().toArray()); this.edited(did, false); return did; }
  // The way the vehicle is shown (a vertical launcher stands nose-up): the design group's rotation. The Move and Turn
  // pads work in this display frame, so Up is up on screen whatever way the vehicle stands; positions stay stored in
  // the design frame (saved designs don't change).
  displayQuat() { return this.designGroup.quaternion.clone(); }
  toDesign(v) { return v.clone().applyQuaternion(this.displayQuat().invert()); } // a display-frame direction in the design frame
  toDisplay(v) { return v.clone().applyQuaternion(this.displayQuat()); }
  // the chosen part's turn as degrees about x, y and z (order YXZ: yaw about Y, then pitch about X, then roll about Z)
  euler() { return this.bench.angles(); }
  flip() { this.edited(this.bench.flip()); }
  paint(color) { this.edited(this.bench.paint(color)); this.audio.play('paint'); }
  deleteSel() { if (this.bench.cut()) { this.rebuild(); this.audio.play('remove'); } }
  clear() { this.bench.clear(); this.rebuild(); }

  startPlacing(id) {
    this.placing = id; this.sel = -1;
    if (this.ghost) { this.scene.remove(this.ghost); this.ghost = null; }
    const g = PARTS[id].build(PARTS[id].color);
    g.traverse((o) => { if (o.isMesh) { o.material = ghostMat; o.castShadow = false; } });
    g.visible = false; this.ghost = g; this.scene.add(g);
    if (!this.design.parts.length) { this.place(null); }
    this.onChange();
  }
  cancelPlacing() { this.placing = null; if (this.ghost) { this.scene.remove(this.ghost); this.ghost = null; } this.onChange(); }

  // where a pointer's ray met the vehicle, in the design's space (an upright rocket stands turned)
  met(hit) { return { p: this.designGroup.worldToLocal(hit.point.clone()), n: hit.normal.clone().transformDirection(this.designGroup.matrixWorld.clone().invert()), part: hit.part }; }
  place(hit) {
    const id = this.placing; if (!id || !this.bench.place(id, hit && this.met(hit))) return;
    this.cancelPlacing();
    this.rebuild();
    this.audio.play('place');
    if (this.design.parts.length === 1) this.frame();
  }

  // ---------- rendering the design ----------
  // Every step of a slider drag or a held Move / Turn / Size button (drag: the press too, main.js sets holding until the
  // release) and back-to-back rebuilds get a coarse skin blend, no small fittings and no crew (no posture solve); the
  // full build follows a moment after the last one. (Back-to-back is timed from the last rebuild's end.) A tap (one
  // step) leaves the light in its cabins to that later build: a run of taps works it out once.
  rebuild({ full = false, drag = false, tap = false } = {}) {
    const now = performance.now(), quick = !full && (drag || now - (this.lastRebuild || -1e9) < 140);
    this.cancelSliced(); clearTimeout(this.fullT); if (quick) this.fullLater(); else if (tap) this.fullLater(300);
    setRefit(full || drag || tap); // (a crew's posture kept where it still fits: crew.js solvePosture; not when a design is loaded)
    let B; try { B = new Built(this.design, { quick, full: !quick, crew: !quick, lit: !quick && !tap }); } finally { setRefit(false); } this.rebuildMs = performance.now() - now; this.rebuildQuick = quick;
    this.swap(B, { quick, ms: () => performance.now() - now, kind: quick ? 'quick' : 'full' });
    if (!picturesIn(this.design)) { const d = this.design; picturesReady(d).then(() => { if (this.design === d && picturesIn(d)) this.fullLater(0); }); } /* (a cockpit not shown before: its pictures arrive a moment after it, then it is built again with its panels' light) */
  }
  // the full rebuild a moment after the last held step or quick rebuild (not while a button is still held: its repeat
  // starts 400 ms after the press): spread over frames (rebuildSliced)
  fullLater(ms = 200) {
    clearTimeout(this.fullT);
    const later = () => { if (this.holding) { this.fullT = setTimeout(later, 100); return; } if (!this.controls.enabled) return; /* (a flight started) */ this.lastRebuild = -1e9; this.needsRender = true; this.rebuildSliced(); };
    this.fullT = setTimeout(later, ms);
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
    this.stats = this.bench.stats(); this.preview.attach(this.design, B);
    if (this.stand) { this.scene.remove(this.stand); this.stand.traverse((o) => o.geometry?.dispose()); this.stand = null; }
    const up = uprightStage(this.design, this.designGroup, this.stats, { built: B });
    if (up) { this.designGroup.position.y = up.y; this.stand = up.stand; this.scene.add(this.stand); }
    else this.designGroup.position.y = B.box.isEmpty() ? 2 : -B.box.min.y + 0.02;
    this.designGroup.updateMatrixWorld(true);
    const vbox = this.bounds(); this.env.setPlaneFootprint(vbox); this.fitOrbit(vbox);
    this.placeMarkers();
    this.bench.built(); this.tops = B.tops.map((k) => { const m = new THREE.Matrix4(); if (k >= 0) B.craft.at(k, m); return m; }); // (moveParts: what each part was built at)
    this.updateSelection(); this.needsRender = true;
    this.onChange();
    this.lastRebuild = performance.now(); this.onRebuilt(ms(), kind, J && { slice_max: Math.max(J.max, last()), frames: J.frames, steps: J.steps, wall: this.lastRebuild - J.t0 }); // (main.js hangar_perf: the whole rebuild's work; spread over frames: its longest piece, the swap included)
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
    this.cancelSliced(); this.fullLater();
    if (M.length) { B.craft.again(); B.place(); B.root.updateMatrixWorld(true); this.stats = this.bench.stats(); this.bench.aim(false); this.placeMarkers(); }
    this.updateSelection(); this.onChange();
    this.onRebuilt(performance.now() - t0, 'move');
    return true;
  }
  // the balance markers: centre of mass, centre of lift, thrust
  placeMarkers() {
    const show = this.showBalance && this.design.parts.length > 0;
    this.markers.visible = show;
    if (show) {
      this.comM.position.copy(this.stats.com).applyMatrix4(this.designGroup.matrixWorld);
      this.colM.position.copy(this.stats.col).applyMatrix4(this.designGroup.matrixWorld); this.colM.visible = this.stats.wingArea > 0.5;
      this.thrustArrow.setDirection(new THREE.Vector3(0, 0, -1).transformDirection(this.designGroup.matrixWorld));
      this.thrustArrow.visible = this.stats.thrust > 0;
      this.thrustArrow.position.copy(this.comM.position);
      this.thrustArrow.setLength(1.5 + Math.min(6, this.stats.tw * 4), 0.6, 0.35);
    }
  }
  updateSelection() {
    this.needsRender = true;
    const B = this.built, b = this.sel >= 0 && B ? B.shop.box(B.V, this.sel) : null;
    if (b && !b.isEmpty()) { const m = this.bench.moved(this.sel)?.[0]?.[1] || new THREE.Matrix4(); b.applyMatrix4(m.premultiply(this.designGroup.matrixWorld)); b.getCenter(this.selBox.position); b.getSize(this.selBox.scale); this.selBox.visible = true; this.selBox.updateMatrixWorld(true); } else this.selBox.visible = false;
  }
  // The orbit fits the vehicle's bounding sphere: the camera can't be zoomed in through big planes (it stops a little
  // way inside the sphere, about where the skin is), can't be zoomed out past where the whole vehicle is a small thing
  // in the middle, and the near plane follows the camera's distance to the sphere (close to it: fine detail without
  // clipping; far from it: better depth precision).
  fitOrbit(box) {
    if (box.isEmpty()) return;
    box.getBoundingSphere(this.sphere);
    const R = this.sphere.radius, c = this.controls;
    c.minDistance = Math.max(1.2, R * 0.55); c.maxDistance = Math.max(30, this.fitDistance() * 2.5);
    this.updateNear(true);
  }
  fitDistance() { // camera distance at which the bounding sphere just fills the narrower field of view
    const cam = this.camera, v = THREE.MathUtils.degToRad(cam.fov), h = 2 * Math.atan(Math.tan(v / 2) * cam.aspect);
    return this.sphere.radius / Math.sin(Math.min(v, h) / 2) * 1.04;
  }
  updateNear(force = false) {
    const cam = this.camera, d = cam.position.distanceTo(this.sphere.center), R = this.sphere.radius;
    const near = THREE.MathUtils.clamp((d - R) * 0.35, 0.05, 1.5);
    if (force || Math.abs(near - cam.near) > cam.near * 0.08) { cam.near = near; cam.updateProjectionMatrix(); return true; }
    return false;
  }
  frame() {
    const box = this.built ? this.bounds() : new THREE.Box3();
    if (box.isEmpty()) { this.controls.target.set(0, 1.5, 0); return; }
    this.fitOrbit(box);
    this.controls.target.copy(this.sphere.center);
    // the usual 3/4 view from above; a vehicle too big to fit from there inside the hangar is framed from lower down,
    // so the camera isn't pushed up into the roof trusses and lamps by the walls
    // (the box's sphere is generous, so 85 % of its fit distance still shows the whole vehicle)
    const want = Math.max(8, this.fitDistance() * 0.85), c = this.sphere.center, room = (d) => { // how far the camera can go along d
      let t = Infinity; const lim = [HW - 3, EAVE - 3, HD - 3];
      for (let k = 0; k < 3; k++) { const o = c.getComponent(k), v = d.getComponent(k); if (Math.abs(v) < 1e-6) continue; t = Math.min(t, ((v > 0 ? lim[k] : k === 1 ? 0.5 : -lim[k]) - o) / v); }
      const q = c.clone().addScaledVector(d, Math.min(t, want)); if (q.x > 15 && q.z > 24) t = Math.min(t, 0); // not in the office block
      return t; };
    let dir = null, best = -1;
    search: for (const sx of [0.75, -0.75]) for (const e of [0.45, 0.32, 0.22, 0.14]) { const d = new THREE.Vector3(sx, e, 0.85).normalize(), t = room(d); if (t >= want) { dir = d; break search; } if (t > best) { best = t; dir = d; } }
    this.camera.position.copy(c).addScaledVector(dir, Math.min(want, Math.max(room(dir), 1)));
    this.controls.update(); this.updateNear(true);
  }

  // ---------- pointer ----------
  bindPointer() {
    const el = this.renderer.domElement;
    let down = null;
    const ndc = (e) => { const r = el.getBoundingClientRect(); return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); };
    el.addEventListener('pointerdown', (e) => { if (!this.controls.enabled) return; down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    el.addEventListener('pointermove', (e) => {
      if (!this.controls.enabled || !this.placing || !this.ghost) return;
      const hit = this.pick(ndc(e));
      if (hit) {
        const { p, n } = this.met(hit), m = partMatrix(placePart(this.placing, p, n));
        m.premultiply(this.designGroup.matrixWorld); m.decompose(this.ghost.position, this.ghost.quaternion, this.ghost.scale);
        this.ghost.visible = true;
      } else this.ghost.visible = false;
      this.needsRender = true;
    });
    el.addEventListener('pointerup', (e) => {
      if (!this.controls.enabled || !down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t; down = null;
      if (moved > 8 || dt > 600) return;
      const hit = this.pick(ndc(e));
      if (this.placing) { if (hit) this.place(hit); else this.ui.hint('Tap on your vehicle to attach the part'); return; }
      this.sel = hit ? hit.part : -1;
      this.updateSelection(); this.onChange();
      if (this.sel >= 0) this.audio.play('select');
    });
  }
  // what's under the pointer: { point, normal (the world's), part }, or null
  pick(v) {
    this.raycaster.setFromCamera(v, this.camera);
    return this.built?.meets(this.raycaster.ray) || null;
  }
  // Returns true when the view changed and needs drawing (the hangar only renders on demand).
  update(dt) {
    if (this.fade) {
      this.fade = false; this.needsRender = true; const cv = this.renderer.domElement; requestAnimationFrame(() => { cv.style.transition = 'opacity 0.25s'; cv.style.opacity = ''; });
    }
    if (this.controls.update()) this.needsRender = true;
    const moving = this.preview.update(dt); if (moving) this.needsRender = true; // (the control check moves surfaces and crew)
    if (this.env.clampCamera(this.camera, this.controls.target)) this.needsRender = true; // walls, office block
    if (this.updateNear()) this.needsRender = true;
    if (this.spent?.length) this.spent = this.spent.filter((o) => (o.n++ < 2 ? (this.needsRender = true) : (o.B.end(), false))); // (the one before: drawn without since)
    if (this.job) this.stepSliced(); // (the full rebuild after an edit, a slice a frame: it redraws when swapped in)
    if (this.env.animating) { this.env.update(dt); this.needsRender = true; } // Ultra: dust in the sunbeams
    if (this.placing && this.ghost?.visible) { ghostMat.opacity = 0.35 + Math.sin(performance.now() / 200) * 0.15; this.needsRender = true; }
    const r = this.needsRender; this.needsRender = false;
    return r;
  }
  /* (the frame-rate governor calls this on every resolution step with the same tier: the lighting is re-baked only when the tier changes, #717) */
  setQuality(tier) { if (tier !== this._tier) { this._tier = tier; this.env.setTier(tier); } this.needsRender = true; }
  resize(w, h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.controls.maxDistance = Math.max(30, this.fitDistance() * 2.5); this.needsRender = true; }
}

const ringOut = (Rf) => Rf * 1.12 + 0.15, towerAt = (Rf) => { const tw = 0.6 + Rf * 0.25, off = (ringOut(Rf) + tw * 0.5 + 0.6) * Math.SQRT1_2; return { tw, tx: off, tz: -off }; };
// What the launch stand is sized by, measured from the vehicle standing nose up: its middle (c), the footprint of its lower
// third (Rf), its lowest and highest points (y0, y1), where it rests (yRest) and how far the swing arm reaches from the tower to its skin
export function standFit(built) { return built.stood(); }

// A vertical launcher (a rocket with no main wing: analyze().vertical) is shown standing on its tail, the way it
// launches, on a launch stand sized from the vehicle itself: a deck ring it rests on by its lowest points outside the
// ring's hole (fins, a skirt), with nozzles and anything narrower hanging down into the hole over a flame deflector;
// splayed, braced legs; and a lattice service tower with a swing arm beside it. root: the group it stands in, turned as it
// needs; opts.built: the vehicle there. Returns null for anything else, else { stand, y, info }: the stand (world space: add it to the scene) and the
// height to set root.position.y to. The flight's launch pad (launchpad.js) stands the same stand on its pad: opts.floor
// drops the flame deflector's foot into its flame trench, stand.userData.arm is the swing arm (a group pivoting at the
// tower, so it can swing away at ignition) and info gives the shapes it collides with (deck ring, tower).
// opts.fit: the vehicle's measurements when they're known (standFit: the pad's stock Rocket, launchpad.js), built then not looked at.
export function uprightStage(design, root, stats = analyze(design), { floor = 0, fit = null, built = null } = {}) {
  root.rotation.set(0, 0, 0); root.position.set(0, 0, 0);
  if (!stats.vertical || !design.parts.length) { root.updateMatrixWorld(true); return stats.bike ? bikeStand(design, root, built) : stats.boat ? boatTrailer(design) : null; } // a motorbike stands on a stand, a boat sits on its trailer
  root.rotation.x = Math.PI / 2; root.updateMatrixWorld(true); // nose up
  const S = fit || standFit(built); if (!S) return null;
  const { c, Rf, yRest, y0, y1, reach } = S, rIn = Rf * 0.55;
  const hang = yRest - y0, t = 0.1 + 0.03 * Rf, H = Math.max(0.7, hang + 0.35) + t, rOut = ringOut(Rf);
  const stand = new THREE.Group(), b = new Bag(), deck = M.paint(0x5d6168, 'metal'), red = M.paint(0xb8321f, 'gloss'), soot = M.paint(0x2a2622, 'matte'), steel = M.steel();
  const V3 = (x, y, z) => new THREE.Vector3(c.x + x, y, c.z + z), rl = (rIn + rOut) / 2, lw = 0.08 + Rf * 0.05;
  const ring = new THREE.LatheGeometry([new THREE.Vector2(rIn, -t), new THREE.Vector2(rOut, -t), new THREE.Vector2(rOut, 0), new THREE.Vector2(rIn, 0), new THREE.Vector2(rIn, -t)], 40);
  ring.translate(c.x, H, c.z); b.add(ring, deck);
  const rim = new THREE.TorusGeometry(rIn, 0.03 + Rf * 0.01, 6, 40); rim.rotateX(Math.PI / 2); rim.translate(c.x, H, c.z); b.add(rim, M.paint(0xf2b705, 'gloss'));
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4, ca = Math.cos(a), sa = Math.sin(a), a2 = a + Math.PI / 2;
    const top = V3(ca * rl, H - t, sa * rl), foot = V3(ca * (rl + H * 0.25), 0, sa * (rl + H * 0.25));
    b.add(bar(top, foot, lw, lw), red);
    const pad = new THREE.BoxGeometry(lw * 2.2, 0.04, lw * 2.2); pad.translate(foot.x, 0.02, foot.z); b.add(pad, steel);
    const nt = V3(Math.cos(a2) * rl, H - t, Math.sin(a2) * rl), nf = V3(Math.cos(a2) * (rl + H * 0.25), 0, Math.sin(a2) * (rl + H * 0.25));
    b.add(bar(top.clone().lerp(foot, 0.15), nf.clone().lerp(nt, 0.85), lw * 0.5, lw * 0.5, true, 6), red); // X braces between neighbouring legs
    b.add(bar(foot.clone().lerp(top, 0.15), nt.clone().lerp(nf, 0.85), lw * 0.5, lw * 0.5, true, 6), red);
    const cl = new THREE.BoxGeometry(0.12 + Rf * 0.04, 0.1 + Rf * 0.04, 0.12 + Rf * 0.04); cl.translate(c.x + ca * (rIn + 0.1), H + 0.05, c.z + sa * (rIn + 0.1)); b.add(cl, steel); // hold-down clamps
  }
  const dh = Math.min(H - t, rIn) * 0.8, defl = new THREE.ConeGeometry(rIn * 0.95, dh - floor, 24); defl.translate(c.x, (dh + floor) / 2, c.z); b.add(defl, soot); // flame deflector
  // service tower (to one side of both the hangar view and the picture view): four posts, a cross-braced lattice every
  // ~1.5 m, a swing arm out to the vehicle two thirds of the way up
  const { tw, tx, tz } = towerAt(Rf), pr = 0.035 + Rf * 0.01, top = H + (y1 - yRest) * 0.8;
  const P = (i, y) => V3(tx + (i & 1 ? tw : -tw) / 2, y, tz + (i & 2 ? tw : -tw) / 2), order = [0, 1, 3, 2];
  for (let i = 0; i < 4; i++) b.add(bar(P(i, 0), P(i, top), pr * 2, pr * 2), red);
  const lv = Math.max(2, Math.round(top / 1.5));
  for (let k = 0; k <= lv; k++) for (let s = 0; s < 4; s++) {
    const y0 = (k / lv) * top, y1 = ((k + 1) / lv) * top, i = order[s], j = order[(s + 1) % 4];
    b.add(bar(P(i, y0), P(j, y0), pr * 1.4, pr * 1.4, true, 5), red);
    if (k < lv) b.add(bar(P(i, y0), P(j, y1), pr, pr, true, 5), red);
  }
  // swing arm: from the tower towards the vehicle's axis, stopping at its skin
  const ya = H + (y1 - yRest) * 0.62, from = V3(tx, ya, tz), dirA = new THREE.Vector3(-tx, 0, -tz).normalize();
  const end = from.clone().addScaledVector(dirA, Math.max(0.2, reach)), pivot = V3(tx, 0, tz), arm = new THREE.Group(), ab = new Bag();
  ab.add(bar(from, end, tw * 0.35, tw * 0.25).translate(-pivot.x, 0, -pivot.z), red); ab.add(bar(from.clone().setY(ya + tw * 0.25), end.clone().setY(ya + tw * 0.25), pr, pr, true, 5).translate(-pivot.x, 0, -pivot.z), steel);
  arm.position.copy(pivot); ab.to(arm); stand.add(arm); stand.userData.arm = arm;
  b.to(stand); stand.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const info = { c: new THREE.Vector2(c.x, c.z), H, rIn, rOut, legR: rl + H * 0.25, tower: { x: c.x + tx, z: c.z + tz, w: tw, top } };
  return { stand, y: H - yRest, info };
}

// thumbnails of each part, rendered once
// Part pictures for the palette, drawn one at a time by the render core (layers/pictures.js; main.js draws them after the
// hangar is up, a few per frame, and keeps them per build): draw(id) answers a promise of the picture. The hangar's
// frame-wide light plus this ambient
const PART_PIC = { ambient: 0.55, exposure: 1 };
export function thumbnailDrawer(size, core) {
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 500), dir = new THREE.Vector3(3, 5, 4).normalize();
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  return {
    async draw(id) {
      await picturesReady({ parts: [{ id }] });
      const o = PARTS[id].build(PARTS[id].color, { detail: 2 }), box = new THREE.Box3().setFromObject(o), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()).length();
      cam.position.copy(c).add(new THREE.Vector3(0.9, 0.55, 0.8).normalize().multiplyScalar(s * 1.75)); cam.lookAt(c); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      let px = null;
      try { px = await core.picture({ root: o, camera: cam, width: size, height: size, samples: 4, sun: { dir: [dir.x, dir.y, dir.z], color: [2, 2, 2] }, ambient: PART_PIC.ambient, exposure: PART_PIC.exposure }); }
      finally { o.traverse((m) => m.geometry?.dispose()); }
      if (!px) return '';
      const g = cv.getContext('2d'), img = g.createImageData(size, size); unpremultiply(px.data, img.data); g.putImageData(img, 0, 0);
      const url = cv.toDataURL('image/webp', 0.9);
      return url.startsWith('data:image/webp') ? url : cv.toDataURL(); // (no WebP encoder: PNG)
    },
    dispose() {},
  };
}
// the core's pixels (premultiplied by alpha over a clear of 0) as a canvas's (straight alpha)
export function unpremultiply(src, out) {
  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3], k = a ? 255 / a : 0;
    out[i] = Math.min(255, src[i] * k); out[i + 1] = Math.min(255, src[i + 1] * k); out[i + 2] = Math.min(255, src[i + 2] * k); out[i + 3] = a;
  }
}
