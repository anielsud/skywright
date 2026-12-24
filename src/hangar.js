// The hangar: assemble a plane from parts.
import * as THREE from 'three';
import { Stage } from './place.js';
import { OrbitControls } from '../vendor/addons/OrbitControls.js';
import { PARTS, CATEGORIES, PAINTS, partInfo } from './parts.js';
import { isRocketDesign, analyze, partMatrix, partScale, sizeAxes, mirroredOf, newPart, subtree, removeParts, cloneDesign, SYM_MODES, symAxis, symMakers, offAxis, sameSpot } from './design.js';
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
    this.symMode = 2; this.showBalance = true; // symmetry: 0 off, 2 mirror, 3 / 4 round the long axis (SYM_MODES)
    this.design = { name: 'My Vehicle', parts: [] };
    this.undoStack = []; this.redoStack = [];
    this.sel = -1; this.placing = null; this.ghost = null;
    this.buildEnv();
    this.designGroup = new THREE.Group(); this.scene.add(this.designGroup); this.built = null; // (where the vehicle stands, and it: built.js)
    this.markers = this.buildMarkers();
    this.selBox = boxLines(0xffd400); this.selBox.visible = false; this.scene.add(this.selBox);
    this.raycaster = new THREE.Raycaster();
    this.bindPointer();
    this.onChange = () => {}; this.onRebuilt = () => {};
    this.preview = new ControlPreview(); // control check: arrows/WASD, Q/E, F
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
  pushUndo() { this.undoStack.push(JSON.stringify(this.design)); if (this.undoStack.length > 80) this.undoStack.shift(); this.redoStack = []; }
  undo() { if (!this.undoStack.length) return; this.redoStack.push(JSON.stringify(this.design)); this.design = JSON.parse(this.undoStack.pop()); this.sel = -1; this.rebuild(); }
  redo() { if (!this.redoStack.length) return; this.undoStack.push(JSON.stringify(this.design)); this.design = JSON.parse(this.redoStack.pop()); this.sel = -1; this.rebuild(); }
  load(design, frame = true) { this.design = cloneDesign(design); this.sel = -1; this.undoStack = []; this.redoStack = []; this.rebuild(); if (frame) this.frame(); this.preview.playCheck(); }

  get symmetry() { return this.symMode > 0; }
  set symmetry(on) { this.symMode = on ? this.symMode || 2 : 0; }
  setSymmetry(n) { if (SYM_MODES.includes(n)) this.symMode = n; }
  // The symmetric set the part belongs to: [{ j, make }] for each copy j, make(edited original) = the copy's new part.
  // Tries the selected symmetry first, then the others, and takes the first whose copies are all there, so editing an
  // existing set moves all of it (a pair of wings stays a pair while 4-way is selected for some new fins); with
  // symmetry off a part is on its own. Mirror pairs are found the way they always were (partner()).
  symGroup(i) {
    const parts = this.design.parts, p = parts[i]; if (!p || !this.symMode) return [];
    const axis = symAxis(this.design), out = {};
    for (const n of [this.symMode, ...[4, 3, 2].filter((m) => m !== this.symMode)]) {
      if (n === 2) { const j = this.partner(i); out[n] = j >= 0 ? [{ j, make: (q) => mirroredOf(q) }] : []; }
      else if (offAxis(p, n, axis) < 0.12) out[n] = [];
      else out[n] = symMakers(n, axis).map((make) => ({ j: parts.findIndex((q, j) => j !== i && sameSpot(make(p), q)), make })).filter((c) => c.j >= 0);
      if (out[n].length === n - 1) return out[n];
    }
    return out[this.symMode];
  }
  partner(i) {
    // centreline-rooted pairs (wings/tailplanes mounted at x=0) count too: the mirror flag tells the twins apart
    const p = this.design.parts[i]; if (!p) return -1;
    return this.design.parts.findIndex((q, j) => j !== i && q.id === p.id && q.mirror !== p.mirror && Math.abs(q.pos[0] + p.pos[0]) < 0.02 && Math.abs(q.pos[1] - p.pos[1]) < 0.02 && Math.abs(q.pos[2] - p.pos[2]) < 0.02);
  }
  edit(fn, undo = true) {
    if (this.sel < 0) return;
    if (undo) this.pushUndo();
    const i = this.sel, parts = this.design.parts, grp = this.symGroup(i), drag = !undo || this.holding, was = drag && shapeKeys(this.design);
    fn(parts[i]);
    for (const { j, make } of grp) { const m = make(parts[i]); m.parent = parts[j].parent; m.color = parts[i].color; parts[j] = m; }
    if (was && this.moveParts(was)) return;
    this.rebuild({ drag, tap: undo });
  }
  // Fine placement. Move/rotate take absolute values so the inspector can drive them with sliders;
  // pass undo=false for follow-up steps of one slider drag or button hold.
  setPos(axis, v, undo = true) { this.edit((p) => { p.pos[axis] = +v.toFixed(3); }, undo); }
  // Line the selected part up with its parent part or the whole vehicle: axis 0 = side to side, 1 = up and down, as
  // shown (display frame: a standing rocket's up is along it). Puts the middle of the part's box on the middle of the
  // target's box; the symmetry copies follow. A mirrored / radial set moved onto the axis it is copied about becomes
  // one part (its copies would sit inside it).
  alignSel(axis, to = 'parent') {
    const i = this.sel, parts = this.design.parts, p = parts[i]; if (!p) return false;
    // a part's own shape (not the dressing the assembly adds round it) as a box in the display frame
    const R = new THREE.Matrix4().makeRotationFromQuaternion(this.displayQuat()), m = new THREE.Matrix4(), c = new THREE.Vector3();
    const boxOf = (k, box = new THREE.Box3()) => { const q = parts[k], b = partInfo(q.id).box; partMatrix(q, m).premultiply(R);
      for (let n = 0; n < 8; n++) box.expandByPoint(c.set(n & 1 ? b.max.x : b.min.x, n & 2 ? b.max.y : b.min.y, n & 4 ? b.max.z : b.min.z).applyMatrix4(m)); return box; };
    const tb = new THREE.Box3();
    if (to === 'parent' && p.parent >= 0) boxOf(p.parent, tb); else parts.forEach((_, k) => boxOf(k, tb));
    const a = boxOf(i).getCenter(new THREE.Vector3()), b = tb.getCenter(new THREE.Vector3());
    const d = new THREE.Vector3(); d.setComponent(axis, b.getComponent(axis) - a.getComponent(axis));
    if (d.length() < 0.002) return false;
    const dd = this.toDesign(d), grp = this.symGroup(i);
    this.pushUndo();
    this.edit((q) => { q.pos = q.pos.map((v, n) => +(v + dd.getComponent(n)).toFixed(3)); }, false);
    if (grp.length) { // a mirrored / radial set moved onto the axis it is copied about would sit inside itself: keep one
      const n = grp.length + 1, ax = symAxis(this.design), mid = this.toDesign(boxOf(i).getCenter(new THREE.Vector3()));
      if ((n === 2 ? Math.abs(mid.x) : Math.hypot(mid.x - ax[0], mid.y - ax[1])) < 0.05) {
        let idxs = []; for (const { j } of grp) idxs = idxs.concat(subtree(this.design.parts, j));
        const keep = this.design.parts[i]; removeParts(this.design, [...new Set(idxs)]); this.sel = this.design.parts.indexOf(keep); this.rebuild();
      }
    }
    return true;
  }
  setPosVec(pos, undo = true) { this.edit((p) => { p.pos = pos.map((v) => +v.toFixed(3)); }, undo); }
  // The way the vehicle is shown (a vertical launcher stands nose-up): the design group's rotation. The Move and Turn
  // pads work in this display frame, so Up is up on screen whatever way the vehicle stands; positions stay stored in
  // the design frame (saved designs don't change).
  displayQuat() { return this.designGroup.quaternion.clone(); }
  toDesign(v) { return v.clone().applyQuaternion(this.displayQuat().invert()); } // a display-frame direction in the design frame
  toDisplay(v) { return v.clone().applyQuaternion(this.displayQuat()); }
  // Rotation as yaw/pitch/roll Euler degrees (order YXZ: yaw about Y, then pitch about X, then roll about Z).
  euler() {
    const p = this.design.parts[this.sel]; if (!p) return [0, 0, 0];
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(...p.quat), 'YXZ');
    return [e.x, e.y, e.z].map((r) => +THREE.MathUtils.radToDeg(r).toFixed(1));
  }
  setEuler(deg, undo = true) {
    this.edit((p) => {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...deg.map((d) => THREE.MathUtils.degToRad(d)), 'YXZ'));
      p.quat = [q.x, q.y, q.z, q.w];
    }, undo);
  }
  // Turn a part about the plane's own axes (0 = pitch about X, 1 = yaw about Y, 2 = roll about Z), starting from
  // a saved quaternion so a held button can apply its running total without drift or gimbal lock.
  rotateFrom(baseQuat, axis, deg, undo = true) {
    this.edit((p) => {
      const ax = this.toDesign(new THREE.Vector3(axis === 0 ? 1 : 0, axis === 1 ? 1 : 0, axis === 2 ? 1 : 0)); // (display axes)
      const q = new THREE.Quaternion().setFromAxisAngle(ax, THREE.MathUtils.degToRad(deg)).multiply(new THREE.Quaternion(...baseQuat));
      p.quat = [q.x, q.y, q.z, q.w];
    }, undo);
  }
  resetRotation() { this.edit((p) => { p.quat = [0, 0, 0, 1]; }); }
  // Part sizing. axis is a sizeSliders() key (len/dia/span/chord/size). Pass undo=false for follow-up steps of one slider drag.
  // Engine tuning (power multiplier, rocket burn seconds); a value equal to stock is stored as absent.
  setTune(key, v, stock, undo = true) { this.edit((p) => { if (Math.abs(v - stock) < 1e-6) delete p[key]; else p[key] = +v.toFixed(2); }, undo); }
  resizePart(axis, v, undo = true) {
    if (this.sel < 0) return;
    if (undo) this.pushUndo();
    const drag = !undo || this.holding, was = drag && shapeKeys(this.design);
    for (const k of [this.sel, ...this.symGroup(this.sel).map((c) => c.j)]) this.scalePart(k, axis, v);
    if (was && this.moveParts(was)) return;
    this.rebuild({ drag, tap: undo });
  }
  scalePart(i, axis, v) {
    const parts = this.design.parts, p = parts[i];
    const oldM = partMatrix(p), s = [...partScale(p)];
    for (const k of sizeAxes(p.id, axis)) s[k] = v;
    if (s.every((x) => Math.abs(x - 1) < 1e-6)) delete p.scale; else p.scale = s;
    // attached parts ride the surface: map each direct child's origin through old->new body scale, carry its subtree along rigidly
    const toNew = partMatrix(p).multiply(oldM.invert()), a = new THREE.Vector3(), b = new THREE.Vector3();
    parts.forEach((c, ci) => {
      if (c.parent !== i || ci === i) return;
      a.fromArray(c.pos); b.copy(a).applyMatrix4(toNew).sub(a);
      for (const k of subtree(parts, ci)) if (k !== i) parts[k].pos = parts[k].pos.map((x, n) => +(x + b.getComponent(n)).toFixed(4));
    });
  }
  flip() { this.edit((p) => { p.mirror = !p.mirror; }); }
  paint(color) { this.edit((p) => { p.color = color; }); this.audio.play('paint'); }
  deleteSel() {
    if (this.sel < 0) return;
    this.pushUndo();
    let idxs = subtree(this.design.parts, this.sel);
    for (const { j } of this.symGroup(this.sel)) idxs = idxs.concat(subtree(this.design.parts, j));
    if (this.sel === 0) idxs = this.design.parts.map((_, k) => k);
    removeParts(this.design, [...new Set(idxs)]);
    this.sel = -1; this.rebuild(); this.audio.play('remove');
  }
  clear() { this.pushUndo(); this.design.parts = []; this.sel = -1; this.rebuild(); }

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

  // compute placement transform for current part at a hit
  placement(hit) {
    const id = this.placing;
    if (!hit) return newPart(id, [0, 0, 0]);
    const p = this.designGroup.worldToLocal(hit.point.clone());
    const n = hit.normal.clone().transformDirection(this.designGroup.matrixWorld.clone().invert()); // in design space (an upright rocket stands turned)
    return placePart(id, p, n);
  }
  place(hit) {
    const id = this.placing; if (!id) return;
    this.pushUndo();
    const part = this.placement(hit);
    const parentIdx = hit ? hit.part : -1;
    part.parent = this.design.parts.length ? Math.max(0, parentIdx) : -1;
    this.design.parts.push(part);
    const i = this.design.parts.length - 1;
    this.addCopies(i, this.symMode);
    this.cancelPlacing();
    this.sel = i;
    this.rebuild();
    this.audio.play('place');
    if (this.design.parts.length === 1) this.frame();
  }
  // Add the symmetry copies of part i for symmetry n (2 mirror, 3 / 4 round the long axis). Everything attached to the
  // part (its ailerons, lights, fins on a booster) is copied with it.
  addCopies(i, n) {
    const parts = this.design.parts, part = parts[i], axis = symAxis(this.design), sub = subtree(parts, i);
    let makers = [];
    // (wings and tailplanes are rooted on the centreline: their twin is told apart by the mirror flag)
    if (n === 2 && (Math.abs(part.pos[0]) > 0.12 || (PARTS[part.id]?.attach === 'wing' && this.partner(i) < 0))) makers = [(q) => mirroredOf(q)];
    else if (n > 2 && offAxis(part, n, axis) > 0.12) makers = symMakers(n, axis);
    const par = parts[part.parent];
    for (const make of makers) {
      // the copy hangs on the matching copy of the parent when there is one (a wing's twin on its mirrored pod, fins on
      // a set of boosters), else on the same parent (fins on the core)
      const pc = par && make(par), pj = pc ? parts.findIndex((q) => sameSpot(pc, q)) : n === 2 && part.parent >= 0 ? this.partner(part.parent) : -1;
      const map = new Map();
      for (const k of sub) {
        const m = make(parts[k]);
        m.parent = k === i ? (pj >= 0 ? pj : part.parent) : map.get(parts[k].parent);
        map.set(k, parts.length); parts.push(m);
      }
    }
  }
  // 3- and 4-way symmetry only make sense round a rocket; anything else falls back to the mirror.
  symAllowed(n) { return n <= 2 || isRocketDesign(this.design); }
  // Pick a symmetry. With a part selected it also changes that part's set to the new rule: its current copies (a mirror
  // twin, or 3 / 4 round the body) go and the new ones are added. The part itself stays where it is.
  applySymmetry(n) {
    if (!SYM_MODES.includes(n) || !this.symAllowed(n)) return;
    this.symMode = n;
    let i = this.sel; if (i < 0 || !this.design.parts[i]) return;
    this.pushUndo();
    const cur = this.symMode; this.symMode = 4; const grp = this.symGroup(i); this.symMode = cur; // whatever set it is in now
    const drop = new Set(); for (const { j } of grp) for (const k of subtree(this.design.parts, j)) if (k !== i) drop.add(k);
    const before = this.design.parts[i];
    removeParts(this.design, [...drop]);
    i = this.design.parts.indexOf(this.design.parts.find((p) => p.id === before.id && sameSpot(p, before)));
    if (i < 0) { this.rebuild(); return; }
    if (n) this.addCopies(i, n);
    this.sel = i;
    this.rebuild();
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
    this.job = { key: JSON.stringify(this.design), gen: Built.slowly(design, {}), t0: performance.now(), work: 0, max: 0, steps: 0, frames: 0 };
  }
  cancelSliced() { const J = this.job; if (!J) return; this.job = null; J.gen.return(); J.out?.end(); }
  stepSliced(budget = SLICE_MS) {
    const J = this.job; if (!J) return;
    if (JSON.stringify(this.design) !== J.key) { this.rebuildSliced(); return; } // (changed meanwhile: start again)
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
    this.stats = analyze(this.design); this.preview.attach(this.design, B, this.stats.com);
    if (this.stand) { this.scene.remove(this.stand); this.stand.traverse((o) => o.geometry?.dispose()); this.stand = null; }
    const up = uprightStage(this.design, this.designGroup, this.stats, { built: B });
    if (up) { this.designGroup.position.y = up.y; this.stand = up.stand; this.scene.add(this.stand); }
    else this.designGroup.position.y = B.box.isEmpty() ? 2 : -B.box.min.y + 0.02;
    this.designGroup.updateMatrixWorld(true);
    const vbox = this.bounds(); this.env.setPlaneFootprint(vbox); this.fitOrbit(vbox);
    this.placeMarkers(); this.crewLater = !quick; // (its people's lighter figures on the next frame)
    this.at = null; this.objMats = this.design.parts.map((p) => partMatrix(p)); this.tops = B.tops.map((k) => { const m = new THREE.Matrix4(); if (k >= 0) B.craft.at(k, m); return m; }); // (moveParts: what each part was built at)
    this.updateSelection(); this.needsRender = true;
    this.onChange();
    this.lastRebuild = performance.now(); this.onRebuilt(ms(), kind, J && { slice_max: Math.max(J.max, last()), frames: J.frames, steps: J.steps, wall: this.lastRebuild - J.t0 }); // (main.js hangar_perf: the whole rebuild's work; spread over frames: its longest piece, the swap included)
  }
  bounds() { const b = this.built.bounds(); if (this.stand) b.expandByObject(this.stand); return b; }
  // A held Move / Turn / Size step or a slider drag (#530): when the edit only moved, turned or sized parts (was: the
  // design's shapeKeys before it), the parts as last built are moved there,
  // and the full rebuild waits for the release, as after quick rebuilds: well under a millisecond, nothing uploaded. While
  // held, what the assembly fits round a moved part (fillets, skin blends, gear legs, interiors cut) stays as it was
  // built; the balance markers and the control check follow (analyze() is cheap). false: do a rebuild instead (the
  // edit changed something else).
  moveParts(was) {
    const parts = this.design.parts, B = this.built, M = this.objMats;
    if (!B || !M || M.length !== parts.length) return false;
    const now = shapeKeys(this.design); for (let i = 0; i < parts.length; i++) if (now[i] !== was[i]) return false;
    const t0 = performance.now(), m = new THREE.Matrix4(); let n = 0; (this.at ||= []).length = parts.length;
    for (let i = 0; i < parts.length; i++) { partMatrix(parts[i], m); if (B.tops[i] < 0 || m.equals(this.at[i] || M[i])) continue; (this.at[i] ||= new THREE.Matrix4()).copy(m); B.craft.put(B.tops[i], this.moved(i).multiply(this.tops[i])); n++; }
    this.cancelSliced(); this.fullLater();
    if (n) {
      B.craft.again(); B.place(); B.root.updateMatrixWorld(true);
      this.stats = analyze(this.design); this.preview.aim(this.design, this.stats.com); this.placeMarkers();
      // the sun's shadow (and at Low the floor's sun bake) follow a held part 4 times a second, not every frame (a
      // whole shadow pass a frame); the release redraws it (fullLater)
    }
    this.updateSelection(); this.onChange();
    this.onRebuilt(performance.now() - t0, 'move');
    return true;
  }
  // how far part i has been moved since it was built
  moved(i) { const a = this.at?.[i]; return a ? this.objMats[i].clone().invert().premultiply(a) : new THREE.Matrix4(); }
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
    if (b && !b.isEmpty()) { b.applyMatrix4(this.moved(this.sel).premultiply(this.designGroup.matrixWorld)); b.getCenter(this.selBox.position); b.getSize(this.selBox.scale); this.selBox.visible = true; this.selBox.updateMatrixWorld(true); } else this.selBox.visible = false;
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
        const part = this.placement(hit); const m = partMatrix(part, new THREE.Matrix4());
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
    if (this.crewLater) { this.crewLater = false; this.built.aboard?.crewDetail({ pose: false }); this.needsRender = true; }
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

// Each part's design entry less where it is, how it is turned and its size (moveParts): equal keys before and after an
// edit mean the edit only moved, turned or sized parts.
const MOVE_KEYS = new Set(['pos', 'quat', 'scale']);
function shapeKeys(design) { return design.parts.map((p) => JSON.stringify(Object.keys(p).filter((k) => !MOVE_KEYS.has(k)).sort().map((k) => [k, p[k]]))); }

// A part placed where a tap's ray met the vehicle: p, n (the surface point and its normal, design space). Wings and fins
// go 4 cm into the surface, gear 5 cm, anything else rests on it by its box (sunk 10 %), all snapped to 5 cm and centred
// within 15 cm of the middle. The box is the part's solid one: a jet's or rocket's exhaust flame and a prop disc count
// for nothing (with them a jet tapped onto a nose sat metres off it in mid-air). Placement only: physics reads partInfo.
const _solid = new Map();
function solidBox(id) {
  if (!_solid.has(id)) { const b = new THREE.Box3().setFromPoints(partInfo(id).hull); _solid.set(id, { center: b.getCenter(new THREE.Vector3()), size: b.getSize(new THREE.Vector3()) }); }
  return _solid.get(id);
}
export function placePart(id, p, n) {
  const att = PARTS[id].attach;
  let pos, mirror = false, rot = null;
  if (att === 'wing') {
    pos = p.clone().addScaledVector(n, -0.04);
    mirror = n.x < -0.3 || (Math.abs(n.x) <= 0.3 && p.x < -0.1);
  } else if (att === 'fin') {
    pos = p.clone().addScaledVector(n, -0.04);
    // stood square to the skin round the body, in 45° steps (top 0°, an X tail 45°, sides ±90°, underneath 180°)
    if (Math.hypot(n.x, n.y) > 0.5) { const a = Math.round(THREE.MathUtils.radToDeg(Math.atan2(-n.x, n.y)) / 45) * 45; if (a) rot = [0, 0, a]; }
  } else if (att === 'gear') {
    pos = p.clone().addScaledVector(n, -0.05);
  } else {
    const { center: c, size } = solidBox(id), h = size.clone().multiplyScalar(0.5);
    const ext = Math.abs(n.x) * h.x + Math.abs(n.y) * h.y + Math.abs(n.z) * h.z;
    pos = p.clone().addScaledVector(n, ext * 0.9).sub(c);
  }
  const snap = (v) => Math.round(v * 20) / 20;
  pos.set(Math.abs(pos.x) < 0.15 ? 0 : snap(pos.x), snap(pos.y), snap(pos.z));
  return newPart(id, pos.toArray(), { mirror, rot: rot || undefined });
}

const ringOut = (Rf) => Rf * 1.12 + 0.15, towerAt = (Rf) => { const tw = 0.6 + Rf * 0.25, off = (ringOut(Rf) + tw * 0.5 + 0.6) * Math.SQRT1_2; return { tw, tx: off, tz: -off }; };
// What the launch stand is sized by, measured from the vehicle standing nose up: its middle (c), the footprint of its lower
// third (Rf), its lowest and highest points (y0, y1), where it rests (yRest) and how far the swing arm reaches from the tower to its skin
export function standFit(built) {
  const { n, p } = built.shape(), pts = []; for (let i = 0; i < n * 9; i += 3) pts.push({ x: p[i], y: p[i + 1], z: p[i + 2] });
  if (!pts.length) return null;
  const box = new THREE.Box3(); for (const q of pts) box.expandByPoint(q); const c = box.getCenter(new THREE.Vector3()), Hv = box.max.y - box.min.y;
  const rad = (p) => Math.hypot(p.x - c.x, p.z - c.z);
  let Rf = 0.3; for (const p of pts) if (p.y < box.min.y + Hv * 0.3) Rf = Math.max(Rf, rad(p)); // footprint of the lower third
  const rIn = Rf * 0.55; let yRest = Infinity;
  for (const p of pts) if (rad(p) > rIn) yRest = Math.min(yRest, p.y);
  const { tw, tx, tz } = towerAt(Rf), yv = (box.max.y - yRest) * 0.62 + yRest, dirA = new THREE.Vector3(-tx, 0, -tz).normalize(); let reach = Math.hypot(tx, tz);
  for (const p of pts) if (Math.abs(p.y - yv) < 0.3) { const q = new THREE.Vector3(p.x - c.x - tx, 0, p.z - c.z - tz), along = q.dot(dirA); if (along > 0 && q.addScaledVector(dirA, -along).length() < tw * 0.5) reach = Math.min(reach, along - 0.04); }
  return { c, Rf, yRest, y0: box.min.y, y1: box.max.y, reach };
}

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
