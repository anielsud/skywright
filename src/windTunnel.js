// The wind tunnel, the game's side: the design on a sting in a glass test section, with smoke and force arrows. Reached from the hangar (runK.js, main.js openTunnel); its page: src/page/tunnelPage.js.
//
// The forces are the flight model's own (kern/tunnel.h asks the very function a flight's small step calls), so whatever the tunnel says is what
// the plane will do. Free pivot swings it in pitch and yaw about its centre of mass with those moments only (the sting holds it in place and keeps
// it from rolling). The smoke is tunnelFlow.js; the building tunnelScene.js.
// All it works out is C++ (kern/tunnelRun.h; tunnelK.js), which hears the page and tells it what to show (kern/border/tunnel.h): here are the vehicle, the room handed over, the camera, and the frame's order.
import { SOLO } from './solo.js';
import * as THREE from 'three';
import { Stage } from './place.js';
import { Aircraft, REALISM } from './aircraft.js';
import { analyze } from './design.js';
import { tunnelRoom, Y0, SECTION } from './tunnelScene.js';
import { TunnelFlow, FLOW_TIERS } from './tunnelFlow.js';
import { TunnelK } from './tunnelK.js';

const AOA = [-10, 35], BUDGET = { low: 2.5, medium: 3.5, high: 5, ultra: 6 };

export class WindTunnel {
  // opts: { way (the link's: none, and nothing is told), tier, render(scene, camera, dt), collectGpu, keepGpu() (resources not to free), settle() (its materials warmed), track: { plane, kind, design_hash } }
  constructor(opts) {
    this.o = opts; this.tier = FLOW_TIERS[opts.tier] ? opts.tier : 'medium'; this.ready = false; this.closed = false;
    const K = (this.K = new TunnelK()); this.st = K.st; this.piv = K.piv; this.perf = K.perf; this.budget = BUDGET[this.tier];
    this.F = new THREE.Vector3(); this.T = new THREE.Vector3(); this.Fw = new THREE.Vector3(); this.q = new THREE.Quaternion();
  }
  // what the sums say
  get sweep() { return this.K.n.sweeping ? {} : null; }
  set sweep(v) { this.K.n.sweeping = v ? 1 : 0; }
  get mach() { return this.K.n.mach; }
  get stalled() { return this.K.n.stalled !== 0; }
  get stallFrac() { return this.K.n.stallFrac; }
  get stallAt() { const v = this.K.n.stallAt; return Number.isNaN(v) ? null : v; }
  get liftMax() { return this.K.n.liftMax; }
  get pitchMargin() { const v = this.K.n.margin; return Number.isNaN(v) ? null : v; }
  get pitchStiff() { return this.K.n.pitchStiff; }
  get yawStiff() { return this.K.n.yawStiff; }
  get curve() { const m = new Map(); this.K.curve().forEach((L, i) => { if (!Number.isNaN(L)) m.set(i / 2 + AOA[0], L); }); return m; } // (angle: lift, kg)

  // ---------- open ----------
  // the flight model's side of opening: the design's Aircraft as the tunnel holds it, and a sensible starting state
  // (open() builds the scene round it; tools/test/tunnelcheck.js uses this alone, in Node, with no renderer)
  setup(design) {
    this.design = design; this.stats = analyze(design);
    const ac = (this.ac = new Aircraft(design, REALISM[this.st.air]));
    ac.trim = 0; ac.gearDown = true; ac.gearT = 1;
    for (const q of ac.built?.solos || []) if (q.what <= SOLO.DISC && q.what !== SOLO.BULB) q.seen = false; // (no flames, nothing spinning)
    const S = this.stats, K = this.K, n = K.n; n.car = S.car ? 1 : 0; n.heli = S.heli ? 1 : 0; n.wingArea = S.wingArea; n.finArea = S.finArea; n.stall = S.stall; n.radius = ac.radius; n.span = 0;
    K.do('SETUP'); K.do('SAY');
    return ac;
  }
  open(design) {
    const ac = this.setup(design), { K } = this; this.scaleN = K.n.scaleN; this.s = 1 / this.scaleN; // (a scale model, if that's what fits)
    this.scene = new Stage(); this.scene.background = new THREE.Color(0x0b0d10); this.scene.environmentIntensity = 0.55; // (indoors: how far the lamps are lit, navLights.js, planeMaterials.js)
    this.flow = new TunnelFlow(this.tier, { x0: SECTION.x0, x1: SECTION.x1, y0: SECTION.y0, y1: SECTION.y1, zRake: -11, zEnd: SECTION.z1 + 3 }); this.flow.setModel(ac, this.s, new THREE.Vector3(0, Y0, 0)); K.n.span = this.flow.span || 0;
    this.room = tunnelRoom(Float64Array.from(K.rake(this.flow.p)));
    ac.root.scale.setScalar(this.s); this.hang(); this.scene.add(ac.root);
    this.camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.1, 400); K.do('CAMERA', Y0); this.eye();
    this.onResize = () => this.resize(innerWidth, innerHeight); addEventListener('resize', this.onResize);
    if (this.o.way) K.open(this.o.way, JSON.stringify({ name: design.name, track: { ...this.o.track, quality: this.tier } }), ac.parts.some((p) => p.d.wing?.flaps), ac.mass);
    this.physics(0); this.flow.update(0, this.st.V, 1e9); this.ready = true;
    /* (the tunnel's own outputs are warmed as its layers are made, on these first frames: the "opening" screen stays up
       until that is done, o.settle) */
    return Promise.resolve(this.o.settle?.()).catch(() => {}).then(() => { if (!this.closed && K.way) K.E.wnReady(K.way.p); });
  }
  // the vehicle on its sting: turned about its centre of mass, which hangs where the air is worked out for
  hang() { const { root, com } = this.ac; root.quaternion.copy(this.q); root.position.copy(com).multiplyScalar(-this.s).applyQuaternion(this.q); root.position.y += Y0; }

  // by a tool's or a test's hand, as the page's buttons do
  startSweep() { this.K.press('SWEEP'); }
  setPivot(on) { this.K.press('PIVOT', on ? 1 : 0); }
  showValues() { this.K.press('FLAPS', this.st.flaps); }

  // ---------- the sums (kern/tunnelRun.h): a frame does all of this; on their own, for what has no screen (the checks) ----------
  // dt s on: a sweep's angle, then the forces at the tunnel's state
  physics(dt) { this.controlsIn(); this.K.part(this.ac, 1, dt); this.answered(); }
  // stall angle and stability at the current speed, controls and flaps: when one of them has changed
  analyse() { this.controlsIn(); this.K.part(this.ac, 0, 0, performance.now()); }
  recordCurve() { this.K.do('RECORD'); }
  controlsIn() { const c = this.ac.ctl, st = this.st; c.pitch = st.elev; c.roll = st.ail; c.yaw = st.rud; if (st.air !== this.airWas) this.ac.R = REALISM[(this.airWas = st.air)]; if (this.flow) this.K.n.span = this.flow.span || 0; }
  // what the sums moved: the forces, the model on its sting
  answered() { const n = this.K.n; this.F.fromArray(n.F); this.T.fromArray(n.T); this.Fw.fromArray(n.Fw); this.q.fromArray(n.q); if (this.scene) this.hang(); }
  eye() { const n = this.K.n; this.camera.position.fromArray(n.camPos); this.camera.quaternion.fromArray(n.camQ); }

  // ---------- per frame ----------
  frame(dt) {
    if (!this.ready || this.closed) return;
    const t0 = performance.now(), st = this.st, ac = this.ac, K = this.K, n = K.n; n.aspect = this.camera.aspect; this.controlsIn();
    K.frame(ac, this.flow.p, dt, performance.now(), this.budget); this.answered();
    // control surfaces swing to their deflections; props windmill
    for (const p of ac.parts) if (p.engine?.type === 'prop') p.engine.rpm = n.rpm;
    ac.mach = this.mach; ac.flaps = st.flaps; ac.built?.step(dt); this.eye(); this.o.render(this.scene, this.camera, dt);
    if (n.frames > 5 && dt * 1000 < 500) this.perf.cpu += performance.now() - t0;
  }
  resize(w, h) { if (!this.camera) return; this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  stats4test() { const P = this.perf; return { frames: P.n || 0, avgMs: P.n ? P.msSum / P.n : 0, worstMs: P.worst, cpuMs: P.n ? P.cpu / P.n : 0, lines: this.flow.active, compiles: window.__tunnelCompiles || 0 }; }

  // ---------- close ----------
  exit() { if (!this.closed) this.o.onExit?.(); } // (by a tool's hand)
  // Free everything the tunnel put on the GPU (geometry, textures) except what keep has.
  dispose() {
    this.closed = true; removeEventListener('resize', this.onResize); this.K.shut(); if (!this.scene) return;
    const res = this.o.collectGpu?.(this.scene) || { geo: [], tex: [] }, keep = this.o.keepGpu?.() || { geo: new Set(), tex: new Set() }; for (const kind of ['geo', 'tex']) for (const r of res[kind]) if (!keep[kind].has(r)) r.dispose();
    this.room.sign.dispose(); this.flow.dispose(); this.scene.clear(); this.scene = null; this.ac?.end();
  }
}
