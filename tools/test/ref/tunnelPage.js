// The wind tunnel as one file: its page, three's objects and the running of it, before src/page/tunnelPage.js and kern/border/tunnel.h. For tunnelrunk.js (the page) and shedk.js (the room as it was drawn).
// Wind tunnel: test the current design on a sting in a glass test section, with smoke, force arrows, gauges, a lift
// chart and tips. Reached from the hangar (main.js openTunnel); main.js hands over the renderer while it is open.
//
// The forces are the flight model's own (kern/tunnel.h asks the very function a flight's small step calls), so whatever the tunnel says is what
// the plane will do. Free pivot swings it in pitch and yaw about its centre of mass with those moments only (the sting holds it in place and keeps
// it from rolling). The smoke is tunnelFlow.js; the building tunnelScene.js.
// All it works out is C++ (kern/tunnelRun.h; tunnelK.js): here are the sliders and buttons, the words for its codes, the chart's canvas, the drags on the view, and three's objects set from its numbers.
import { SOLO } from '../../../src/solo.js';
import * as THREE from 'three';
import { Stage } from '../../../src/place.js';
import { Aircraft, REALISM } from '../../../src/aircraft.js';
import { analyze } from '../../../src/design.js';
import { buildTunnelSet, Y0, SECTION } from './tunnelScene.js';
import { TunnelFlow, FLOW_TIERS } from '../../../src/tunnelFlow.js';
import { TunnelK, AIR } from '../../../src/tunnelK.js';
const EVENT = { SLIDE: 1, SWEPT: 2, SHOW: 4, VALUES: 8 }, SLIDERS = ['V', 'aoa', 'beta', 'elev', 'ail', 'rud'];

const AOA = [-10, 35], BETA = [-25, 25];
const fmt = (n, d = 0) => (Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d }) : '—');
const kg = (n) => `${fmt(Math.abs(n) >= 100 ? Math.round(n / 10) * 10 : n)} kg`;
const BUDGET = { low: 2.5, medium: 3.5, high: 5, ultra: 6 };
// ---- the words for its codes (kern/tunnelRun.h)
const SPEED = ['🚀 supersonic!', '🔊 sound barrier', '🍃 breeze', '🚗 car', '🛩️ small plane', '✈️ airliner', '⚡ fast jet'], LOOKS = ['good', 'warn', 'bad'], LD = ['', 'glider-slick!', 'nice and slippery', 'OK', 'draggy', 'no lift'];
const PITCH = [['warn', 'Magic', 'Arcade air keeps it steady'], ['warn', 'Very stable', 'nose-heavy: hard to pull up'], ['good', 'Stable ✓', 'swings back to the wind'], ['warn', 'Wobbly', 'only just stable'], ['warn', 'Wobbly', 'hardly any pull back'], ['bad', 'Will flip! ✗', 'unstable']];
const YAW = [PITCH[0], ['good', 'Stable ✓', 'points into the wind'], PITCH[4], ['bad', 'Will spin! ✗', 'unstable']];
const TIPS = [ // (in T_*'s order)
  ['bad', 'STALL! The wing is tipped up so far that the air can’t follow its top any more: it tumbles off and the lift drops. Lower the nose!'],
  ['warn', 'Supersonic! The air can’t get out of the way in time, so it piles up into shock waves: the cone-shaped lines.'],
  ['warn', 'Near the speed of sound the drag shoots up: this is the sound barrier.'],
  ['bad', (L, W) => `In a real flight this much lift (${fmt(L / W, 0)} times the plane’s weight) would snap the wings off!`],
  ['bad', 'Your tail is too small, the plane wants to flip! Try a bigger tail, move it further back, or move the wings back a bit.'],
  ['bad', 'It wants to flip! Add a tail at the back.'],
  ['warn', 'Only just stable in pitch: it will bob up and down. A bigger tail would help.'],
  ['warn', 'Very nose-heavy: it will be hard to lift the nose. Move the wings forward a little.'],
  ['bad', 'No tail fin! The plane wants to spin round. Add a fin at the back.'],
  ['bad', 'Not enough tail fin: the plane wants to spin round! Add a bigger fin at the back.'],
  ['warn', 'The wing points down, so the lift pushes DOWN. Tip the nose up!'],
  ['info', (L, W) => `Not enough lift to fly at this speed yet: ${kg(L)} of lift for ${kg(W)} of plane. Go faster, tip the nose up a little, or use flaps.`],
  ['good', (L, W) => `Lift ${kg(L)} holds up ${kg(W)} of plane: enough to fly!`],
  ['info', 'Flaps bend the back of the wing down: more lift for slow flying, but more drag too.'],
  ['info', 'Elevator up: the tail pushes down, so the nose wants to go up.'],
  ['info', 'Elevator down: the tail lifts, so the nose wants to go down.'],
  ['info', 'Ailerons: one goes up and one goes down, so one wing lifts more and the plane rolls.'],
  ['info', 'Rudder: the fin pushes the tail sideways, so the nose swings the other way.'],
  ['good', 'Super slippery: lots of lift for very little drag, like a glider.'],
  ['good', 'Free pivot: it keeps swinging back to point into the wind. That’s a stable design!'],
  ['info', 'Try Smoke: Speed. The air over the top of a lifting wing goes faster than under it.'],
  ['info', 'Slide the angle up until the wing stalls, or try the free pivot to see if your design is stable.'],
];

const CSS = `
#tunnel-ui { position: fixed; inset: 0; pointer-events: none; z-index: 5; font-size: 14px; }
#tunnel-ui > * { pointer-events: auto; }
#tunnel-ui .wt-top { position: absolute; top: 0; left: 0; right: 0; min-height: 56px; display: flex; align-items: center; gap: 10px; padding: 6px 12px; padding-top: max(6px, env(safe-area-inset-top));
  background: linear-gradient(180deg, rgba(10, 12, 16, .92), rgba(10, 12, 16, .6)); border-bottom: 1px solid var(--line); flex-wrap: wrap; }
#tunnel-ui .wt-title { font-weight: 800; letter-spacing: .14em; color: var(--accent); display: flex; flex-direction: column; line-height: 1.1; }
#tunnel-ui .wt-title small { letter-spacing: .02em; font-weight: 500; }
#tunnel-ui .wt-chips { display: flex; gap: 4px; align-items: center; color: var(--dim); font-size: 12px; }
#tunnel-ui .wt-chips button { padding: 7px 10px; font-size: 13px; }
#tunnel-ui .wt-exit { margin-left: auto; padding: 10px 18px; }
#tunnel-ui aside { position: absolute; top: 66px; bottom: 10px; width: 290px; background: var(--panel); border: 1px solid var(--line); border-radius: var(--r); overflow-y: auto; padding: 10px 12px; touch-action: pan-y; scrollbar-width: thin; }
#tunnel-ui .wt-left { left: 8px; } #tunnel-ui .wt-right { right: 8px; width: 300px; }
#tunnel-ui .wt-ctl { margin: 0 0 2px; }
#tunnel-ui .wt-ctl label { display: flex; justify-content: space-between; align-items: baseline; font-size: 13px; color: var(--dim); }
#tunnel-ui .wt-ctl label b { color: var(--text); font-size: 15px; }
#tunnel-ui .wt-row { display: flex; gap: 6px; align-items: center; }
#tunnel-ui .wt-row button { min-width: 44px; height: 40px; padding: 0 8px; }
#tunnel-ui input.wt-big { -webkit-appearance: none; appearance: none; width: 100%; height: 42px; background: transparent; margin: 0; touch-action: none; }
#tunnel-ui input.wt-big::-webkit-slider-runnable-track { height: 10px; border-radius: 5px; background: linear-gradient(90deg, rgba(58,176,255,.35), rgba(255,176,32,.45)); }
#tunnel-ui input.wt-big::-moz-range-track { height: 10px; border-radius: 5px; background: linear-gradient(90deg, rgba(58,176,255,.35), rgba(255,176,32,.45)); }
#tunnel-ui input.wt-big::-webkit-slider-thumb { -webkit-appearance: none; width: 34px; height: 34px; margin-top: -12px; border-radius: 50%; background: var(--accent); border: 3px solid #fff3; box-shadow: 0 2px 6px #0008; }
#tunnel-ui input.wt-big::-moz-range-thumb { width: 30px; height: 30px; border-radius: 50%; background: var(--accent); border: 3px solid #fff3; }
#tunnel-ui input.wt-big.zero::-webkit-slider-runnable-track { background: linear-gradient(90deg, rgba(255,90,79,.4), rgba(255,255,255,.12) 50%, rgba(76,212,134,.4)); }
#tunnel-ui h4 { margin: 8px 0 2px; font-size: 12px; letter-spacing: .1em; text-transform: uppercase; color: var(--dim); }
#tunnel-ui .wt-flaps { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
#tunnel-ui .wt-flaps button { height: 40px; padding: 0; }
#tunnel-ui .wt-pivot { display: grid; grid-template-columns: 1fr auto; gap: 6px; margin: 0 0 8px; }
#tunnel-ui .wt-pivot button { height: 48px; font-size: 15px; }
#tunnel-ui .wt-gauges { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
#tunnel-ui .wt-g { background: rgba(0,0,0,.25); border: 1px solid var(--line); border-radius: 10px; padding: 6px 8px; min-height: 58px; }
#tunnel-ui .wt-g label { display: block; font-size: 11px; color: var(--dim); text-transform: uppercase; letter-spacing: .06em; }
#tunnel-ui .wt-g b { font-size: 19px; display: block; }
#tunnel-ui .wt-g small { font-size: 11px; display: block; line-height: 1.2; }
#tunnel-ui .wt-g .bar { height: 5px; border-radius: 3px; background: rgba(255,255,255,.1); margin-top: 4px; overflow: hidden; }
#tunnel-ui .wt-g .bar i { display: block; height: 100%; background: var(--good); width: 0; transition: width .15s; }
#tunnel-ui .wt-g.good b { color: var(--good); } #tunnel-ui .wt-g.warn b { color: var(--warn); } #tunnel-ui .wt-g.bad b { color: var(--bad); }
#tunnel-ui canvas.wt-chart { width: 100%; height: 170px; display: block; background: rgba(0,0,0,.3); border-radius: 10px; border: 1px solid var(--line); margin-top: 4px; }
#tunnel-ui ul.wt-tips { list-style: none; margin: 6px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
#tunnel-ui ul.wt-tips li { padding: 8px 10px; border-radius: 9px; background: rgba(58,176,255,.12); border-left: 4px solid var(--accent2); line-height: 1.3; font-size: 13.5px; }
#tunnel-ui ul.wt-tips li.bad { background: rgba(255,90,79,.13); border-color: var(--bad); }
#tunnel-ui ul.wt-tips li.warn { background: rgba(255,207,74,.12); border-color: var(--warn); }
#tunnel-ui ul.wt-tips li.good { background: rgba(76,212,134,.12); border-color: var(--good); }
#tunnel-ui .wt-stall { position: absolute; left: 50%; top: 84px; transform: translateX(-50%); font-size: 54px; font-weight: 900; letter-spacing: .08em; color: #fff; background: var(--bad);
  padding: 4px 26px; border-radius: 14px; box-shadow: 0 0 40px rgba(255,60,40,.7); pointer-events: none; display: none; animation: wtPulse .5s ease-in-out infinite alternate; }
#tunnel-ui .wt-boom { position: absolute; left: 50%; top: 84px; transform: translateX(-50%); font-size: 26px; font-weight: 900; color: #001a2b; background: var(--accent2); padding: 4px 18px; border-radius: 12px; pointer-events: none; display: none; }
@keyframes wtPulse { from { transform: translateX(-50%) scale(1); } to { transform: translateX(-50%) scale(1.08); } }
#tunnel-ui .wt-lab { position: absolute; pointer-events: none; padding: 3px 8px; border-radius: 8px; font-size: 13px; font-weight: 700; white-space: nowrap; background: rgba(10,12,16,.75); border: 1px solid; transform: translate(-50%, -50%); }
#tunnel-ui .wt-legend { position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%); display: none; align-items: center; gap: 8px; font-size: 12px; background: rgba(10,12,16,.7); padding: 6px 12px; border-radius: 10px; pointer-events: none; }
#tunnel-ui .wt-legend i { width: 160px; height: 10px; border-radius: 5px; background: linear-gradient(90deg, #1f59ff, #33e6ff, #f2f7ff, #ffd933, #ff3820); }
#tunnel-ui .wt-load { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 20px; background: var(--bg); }
@media (max-width: 900px) { #tunnel-ui aside { width: 240px; } #tunnel-ui .wt-right { width: 250px; } #tunnel-ui .wt-stall { font-size: 38px; } }
`;

export class WindTunnel {
  // opts: { renderer, tier, render(scene, camera, dt), target() (the render target the frame is drawn into), audio,
  //   settings, analytics, collectGpu, keepGpu() (resources not to free), onExit(), track: { plane, kind, design } }
  constructor(opts) {
    this.o = opts; this.renderer = opts.renderer; this.tier = FLOW_TIERS[opts.tier] ? opts.tier : 'medium';
    this.ready = false; this.closed = false;
    const K = (this.K = new TunnelK()); this.st = K.st; this.piv = K.piv; this.perf = K.perf; this.budget = BUDGET[this.tier];
    this.F = new THREE.Vector3(); this.T = new THREE.Vector3(); this.Fw = new THREE.Vector3(); this.q = new THREE.Quaternion();
    this.log = { t0: performance.now(), modes: new Set([0]), air: new Set(['sim']) };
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
    const r = this.renderer, ac = this.setup(design);
    this.scaleN = this.K.n.scaleN; this.s = 1 / this.scaleN; // (a scale model, if that's what fits)
    this.scene = new Stage(); this.scene.background = new THREE.Color(0x0b0d10);
    this.set = buildTunnelSet({ shadows: this.tier !== 'low' });
    this.scene.add(this.set.root);
    this.model = new THREE.Group(); this.model.position.set(0, Y0, 0); this.model.scale.setScalar(this.s);
    ac.root.position.copy(ac.com).negate(); ac.root.quaternion.identity(); this.model.add(ac.root);
    this.scene.add(this.model);
    { const ball = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 12), new THREE.MeshStandardMaterial({ color: 0xcfd5db, metalness: 1, roughness: 0.2 })); ball.position.set(0, Y0 - 0.18, 0); this.scene.add(ball); }
    this.scene.environmentIntensity = 0.55; // (indoors: how far the lamps are lit, navLights.js, planeMaterials.js)
    // smoke
    this.flow = new TunnelFlow(this.tier, { x0: SECTION.x0, x1: SECTION.x1, y0: SECTION.y0, y1: SECTION.y1, zRake: -11, zEnd: SECTION.z1 + 3 });
    this.flow.setModel(ac, this.s, new THREE.Vector3(0, Y0, 0));
    this.buildRake();
    this.buildArrows();
    // camera
    const cam = (this.camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.1, 400));
    this.K.do('CAMERA', Y0); this.eye();
    this.drags = drags(r.domElement, this.K);
    const st = this.st;
    this.buildUI();
    this.onResize = () => this.resize(innerWidth, innerHeight); addEventListener('resize', this.onResize);
    this.onKey = (e) => { if (e.key === 'Escape') this.exit(); }; addEventListener('keydown', this.onKey);
    this.physics(0); this.flow.update(0, st.V, 1e9);
    this.ready = true; this.resize(innerWidth, innerHeight);
    /* (the tunnel's own outputs are warmed as its layers are made, on these first frames: the "opening" screen stays up
       until that is done, o.settle) */
    return Promise.resolve(this.o.settle?.()).catch(() => {}).then(() => { if (this.closed) return; this.ui.querySelector('.wt-load')?.remove(); this.audioOn = true; });
  }

  // the smoke rake: one nozzle per streamline seed, on vertical feed pipes from a manifold on the floor
  buildRake() {
    const g = new THREE.Group(), seeds = this.flow.rakeSeeds, m = new THREE.MeshStandardMaterial({ color: 0x9aa3ac, metalness: 0.9, roughness: 0.3 });
    const geos = [], nz = new THREE.CylinderGeometry(0.035, 0.05, 0.4, 8); nz.rotateX(Math.PI / 2);
    const cols = new Map(); for (const p of seeds) { const k = p.x.toFixed(2); cols.set(k, Math.max(cols.get(k) || 0, p.y)); }
    for (const p of seeds) geos.push(nz.clone().translate(p.x, p.y, p.z - 0.2));
    for (const [x, top] of cols) { const t = new THREE.CylinderGeometry(0.045, 0.045, top + 0.05, 8); t.translate(+x, (top + 0.05) / 2, seeds[0].z - 0.4); geos.push(t);
      for (const p of seeds) if (p.x.toFixed(2) === x) { const h = new THREE.CylinderGeometry(0.03, 0.03, 0.22, 6); h.rotateX(Math.PI / 2); h.translate(p.x, p.y, p.z - 0.5); geos.push(h); } }
    const xs = [...cols.keys()].map(Number), man = new THREE.BoxGeometry(Math.max(...xs) - Math.min(...xs) + 0.6, 0.18, 0.3); man.translate((Math.max(...xs) + Math.min(...xs)) / 2, 0.09, seeds[0].z - 0.4); geos.push(man);
    for (const k of geos) { for (const a of Object.keys(k.attributes)) if (a !== 'position' && a !== 'normal') k.deleteAttribute(a); }
    const merged = mergeAll(geos); nz.dispose(); geos.forEach((k) => k.dispose());
    const mesh = new THREE.Mesh(merged, m); mesh.castShadow = this.tier !== 'low'; g.add(mesh);
    this.scene.add(g);
  }

  buildArrows() {
    const shaft = new THREE.CylinderGeometry(0.055, 0.055, 1, 10); shaft.translate(0, 0.5, 0);
    const head = new THREE.ConeGeometry(0.16, 0.34, 14); head.translate(0, 0.17, 0);
    this.arrowGeo = { shaft, head };
    const mk = (color) => {
      const m = new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true, opacity: 0.92, toneMapped: false });
      const g = new THREE.Group(), s = new THREE.Mesh(shaft, m), h = new THREE.Mesh(head, m); s.renderOrder = h.renderOrder = 30;
      g.add(s, h); g.position.set(0, Y0, 0); this.scene.add(g); return { g, s, h };
    };
    this.arrows = { lift: mk(0x4cd486), drag: mk(0xff5a4f), side: mk(0xc58cff), weight: mk(0xffd400) };
  }
  // ---------- UI ----------
  buildUI() {
    if (!document.getElementById('tunnel-css')) { const s = document.createElement('style'); s.id = 'tunnel-css'; s.textContent = CSS; document.head.appendChild(s); }
    const st = this.st, ui = (this.ui = document.createElement('div')); ui.id = 'tunnel-ui';
    const ctl = (k, name, lo, hi, step, v, cls = '') => `<div class="wt-ctl"><label>${name} <b data-v="${k}"></b></label>
      <div class="wt-row"><input class="wt-big ${cls}" type="range" data-k="${k}" min="${lo}" max="${hi}" step="${step}" value="${v}">${cls ? `<button data-zero="${k}" aria-label="Centre">0</button>` : ''}</div></div>`;
    const flaps = this.ac.parts.some((p) => p.d.wing?.flaps);
    ui.innerHTML = `
      <header class="wt-top">
        <div class="wt-title">🌬️ WIND TUNNEL<small>${esc(this.design.name || 'My Vehicle')} · ${this.scaleN > 1 ? `1:${this.scaleN} scale model` : 'full size'}</small></div>
        <div class="wt-chips">Air <button data-air="sim" title="The real thing (Simulator)">Real</button><button data-air="pilot">Pilot</button><button data-air="arcade">Arcade</button></div>
        <div class="wt-chips">Smoke <button data-mode="0">White</button><button data-mode="1">Speed</button><button data-mode="2">Pressure</button></div>
        <button class="primary wt-exit" data-exit>✕ Back to hangar</button>
      </header>
      <aside class="wt-left">
        ${ctl('V', 'Wind speed', 0, 1000, 1, this.K.n.sliderV)}
        ${ctl('aoa', 'Angle of attack', AOA[0], AOA[1], 0.5, st.aoa)}
        <div class="wt-row" style="margin:-4px 0 6px"><button data-sweep style="flex:1">▶ Sweep the angle</button><button data-clear title="Clear the chart">⟲</button></div>
        <div class="wt-pivot"><button data-pivot title="Let the model turn on its pivot: a stable plane swings back into the wind, an unstable one flips round">🔓 Free pivot</button><button data-nudge disabled>👉 Nudge</button></div>
        ${ctl('beta', 'Sideslip (yaw)', BETA[0], BETA[1], 0.5, 0, 'zero')}
        <h4>Controls</h4>
        ${ctl('elev', 'Elevator', -1, 1, 0.05, 0, 'zero')}
        ${ctl('ail', 'Ailerons', -1, 1, 0.05, 0, 'zero')}
        ${ctl('rud', 'Rudder', -1, 1, 0.05, 0, 'zero')}
        ${flaps ? `<h4>Flaps</h4><div class="wt-flaps">${['Up', '10°', '20°', 'Full'].map((t, i) => `<button data-flaps="${i}">${t}</button>`).join('')}</div>` : ''}
      </aside>
      <aside class="wt-right">
        <div class="wt-gauges">
          <div class="wt-g" data-g="lift"><label>Lift</label><b>—</b><small></small><div class="bar"><i></i></div></div>
          <div class="wt-g" data-g="drag"><label>Drag</label><b>—</b><small></small></div>
          <div class="wt-g" data-g="ld"><label>Lift ÷ drag</label><b>—</b><small></small></div>
          <div class="wt-g" data-g="stall"><label>Stalls at</label><b>—</b><small></small></div>
          <div class="wt-g" data-g="pitch"><label>Pitch</label><b>—</b><small></small></div>
          <div class="wt-g" data-g="yaw"><label>Yaw</label><b>—</b><small></small></div>
        </div>
        <h4>Lift vs angle</h4>
        <canvas class="wt-chart"></canvas>
        <h4>Tips</h4>
        <ul class="wt-tips"></ul>
      </aside>
      <div class="wt-stall">STALL!</div>
      <div class="wt-boom">SUPERSONIC! 💥</div>
      <div class="wt-lab" data-lab="lift" style="color:#4cd486;border-color:#4cd48688"></div>
      <div class="wt-lab" data-lab="drag" style="color:#ff7a70;border-color:#ff5a4f88"></div>
      <div class="wt-lab" data-lab="side" style="color:#d6a8ff;border-color:#c58cff88"></div>
      <div class="wt-lab" data-lab="weight" style="color:#ffd400;border-color:#ffd40088"></div>
      <div class="wt-legend"><span data-leg0>slow</span><i></i><span data-leg1>fast</span></div>
      <div class="wt-load">Opening the wind tunnel…</div>`;
    document.body.appendChild(ui);
    const $ = (s) => ui.querySelector(s), all = (s) => ui.querySelectorAll(s);
    this.el = { lab: {}, g: {} };
    for (const k of ['lift', 'drag', 'side', 'weight']) this.el.lab[k] = $(`[data-lab="${k}"]`);
    for (const k of ['lift', 'drag', 'ld', 'stall', 'pitch', 'yaw']) { const g = $(`[data-g="${k}"]`); this.el.g[k] = { box: g, b: g.querySelector('b'), small: g.querySelector('small'), bar: g.querySelector('.bar i') }; }
    this.el.stall = $('.wt-stall'); this.el.boom = $('.wt-boom'); this.el.tips = $('.wt-tips'); this.el.chart = $('.wt-chart'); this.el.legend = $('.wt-legend');
    this.el.pivot = $('[data-pivot]'); this.el.nudge = $('[data-nudge]'); this.el.sweep = $('[data-sweep]');
    // sliders
    all('input[data-k]').forEach((inp) => {
      const k = inp.dataset.k;
      const set = () => {
        const v = +inp.value;
        this.K.do('SLIDE', SLIDERS.indexOf(k), v);
        this.o.audio?.tick?.('slide', (v - inp.min) / (inp.max - inp.min));
        this.showValues();
      };
      inp.addEventListener('input', set);
      inp.addEventListener('pointerdown', () => { if (k === 'aoa' || k === 'beta') this.piv.held = true; });
      for (const t of ['pointerup', 'pointercancel', 'change']) inp.addEventListener(t, () => { this.piv.held = false; });
    });
    all('[data-zero]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.zero, inp = $(`input[data-k="${k}"]`); inp.value = 0; this.K.do('ZERO', SLIDERS.indexOf(k)); this.showValues(); }));
    all('[data-flaps]').forEach((b) => b.addEventListener('click', () => { this.K.do('FLAPS', +b.dataset.flaps); this.o.audio?.play?.('select'); this.showValues(); }));
    all('[data-air]').forEach((b) => b.addEventListener('click', () => { this.K.do('AIR', AIR.indexOf(b.dataset.air)); this.ac.R = REALISM[st.air]; this.log.air.add(st.air); this.showValues(); }));
    all('[data-mode]').forEach((b) => b.addEventListener('click', () => { this.K.do('MODE', +b.dataset.mode); this.flow.setMode(st.mode); this.log.modes.add(st.mode); this.showValues(); }));
    this.el.sweep.addEventListener('click', () => this.startSweep());
    $('[data-clear]').addEventListener('click', () => { this.K.do('CLEAR'); this.drawChart(); });
    this.el.pivot.addEventListener('click', () => this.setPivot(!st.pivot));
    this.el.nudge.addEventListener('click', () => { this.K.do('NUDGE', Math.random(), Math.random()); this.o.audio?.play?.('select'); });
    $('[data-exit]').addEventListener('click', () => this.exit());
    this.showValues();
  }
  startSweep() {
    if (this.st.pivot) this.setPivot(false);
    this.K.do('SWEEP');
    this.slider('aoa', this.st.aoa); this.showValues();
  }
  slider(k, v) { this.ui.querySelector(`input[data-k="${k}"]`).value = v; }
  setPivot(on) {
    const st = this.st; this.K.do('PIVOT', on ? 1 : 0);
    if (!on) { this.slider('aoa', st.aoa); this.slider('beta', st.beta); }
    this.el.pivot.textContent = on ? '🔒 Lock the sting' : '🔓 Free pivot'; this.el.pivot.classList.toggle('on', on); this.el.nudge.disabled = !on;
    this.showValues();
  }
  showValues() {
    const st = this.st, ui = this.ui, metric = this.o.settings?.units === 'metric', n = this.K.n; this.K.do('SAY');
    const sp = metric ? `${fmt(st.V * 3.6)} km/h` : `${fmt(st.V * 2.237)} mph`, M = n.saidM;
    const what = SPEED[n.said];
    const v = (k, t) => { const e = ui.querySelector(`[data-v="${k}"]`); if (e) e.textContent = t; };
    v('V', `${sp} · Mach ${M.toFixed(2)} ${what}`);
    const ang = (x) => `${x > 0 ? '+' : ''}${fmt(x, 1)}°`, pc = (x, neg, pos) => (Math.abs(x) < 0.025 ? 'centre' : `${Math.round(Math.abs(x) * 100)}% ${x > 0 ? pos : neg}`);
    v('aoa', `${ang(n.saidAoa)}${st.pivot ? ' (free)' : ''}`); v('beta', `${ang(n.saidBeta)}${st.pivot ? ' (free)' : ''}`);
    v('elev', pc(st.elev, 'nose down', 'nose up')); v('ail', pc(st.ail, 'roll left', 'roll right')); v('rud', pc(st.rud, 'nose left', 'nose right'));
    ui.querySelectorAll('[data-air]').forEach((b) => b.classList.toggle('on', b.dataset.air === st.air));
    ui.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', +b.dataset.mode === st.mode));
    ui.querySelectorAll('[data-flaps]').forEach((b) => b.classList.toggle('on', +b.dataset.flaps === st.flaps));
    this.el.sweep.classList.toggle('on', !!this.sweep);
    this.el.legend.style.display = st.mode ? 'flex' : 'none';
    ui.querySelector('[data-leg0]').textContent = st.mode === 2 ? 'low pressure (suction)' : 'slower air';
    ui.querySelector('[data-leg1]').textContent = st.mode === 2 ? 'high pressure' : 'faster air';
  }

  // ---------- the sums (kern/tunnelRun.h): a frame does all of this; on their own, for what has no screen (the checks) ----------
  // dt s on: a sweep's angle, then the forces at the tunnel's state
  physics(dt) { this.K.n.span = this.flow?.span || 0; this.controlsIn(); this.K.part(this.ac, 1, dt); this.answered(); }
  // stall angle and stability at the current speed, controls and flaps: when one of them has changed
  analyse() { this.K.n.span = this.flow?.span || 0; this.controlsIn(); this.K.part(this.ac, 0, 0, performance.now()); }
  recordCurve() { this.K.do('RECORD'); }
  controlsIn() { const c = this.ac.ctl, st = this.st; c.pitch = st.elev; c.roll = st.ail; c.yaw = st.rud; }
  // what the sums moved: the forces, the model on its sting, a sweep's slider
  answered() {
    const n = this.K.n, e = n.events; this.F.fromArray(n.F); this.T.fromArray(n.T); this.Fw.fromArray(n.Fw); this.q.fromArray(n.q); this.model.quaternion.copy(this.q);
    if (e & EVENT.SLIDE) this.slider('aoa', this.st.aoa);
    if (e & EVENT.SWEPT) this.showValues();
    return e;
  }

  // ---------- readouts ----------
  verdicts() { const n = this.K.n; return n.studied ? { pitch: PITCH[n.pitchSays], yaw: YAW[n.yawSays] } : { pitch: [null, null], yaw: [null, null] }; }
  readouts() {
    const n = this.K.n, { L, D, W } = n, g = this.el.g;
    g.lift.b.textContent = kg(L);
    g.lift.small.textContent = [`pushing DOWN!`, 'enough to fly! ✓', `needs ${kg(W - L)} more`][n.liftSays];
    g.lift.box.className = `wt-g ${LOOKS[n.liftLooks]}`;
    g.lift.bar.style.width = `${n.liftBar}%`;
    g.drag.b.textContent = kg(D); g.drag.small.textContent = n.dragOver ? 'more than it weighs!' : 'pushing back';
    g.ld.b.textContent = Number.isNaN(n.ld) ? '—' : fmt(n.ld, 1);
    g.ld.small.textContent = LD[n.ldSays];
    g.ld.box.className = `wt-g ${['', 'good', 'warn'][n.ldLooks]}`;
    g.stall.b.textContent = this.stallAt === null ? (n.stallSharp > 0 ? '—' : 'never') : `${fmt(this.stallAt, 1)}°`;
    g.stall.small.textContent = this.stallAt === null ? (n.stallSharp > 0 ? 'no stall in range' : 'Arcade wings never stall') : `max lift ${kg(this.liftMax / 9.81)}`;
    const v = this.verdicts();
    for (const k of ['pitch', 'yaw']) { g[k].b.textContent = v[k][1]; g[k].small.textContent = v[k][2]; g[k].box.className = `wt-g ${v[k][0]}`; }
    this.el.stall.style.display = this.stalled ? 'block' : 'none';
    this.el.boom.style.display = n.boom ? 'block' : 'none';
    // tips
    const html = Array.from(n.tips.subarray(0, n.ntips), (i) => { const [k, t] = TIPS[i]; return `<li class="${k}">${typeof t === 'function' ? t(L, W) : t}</li>`; }).join('');
    if (html !== this.tipsHTML) { this.tipsHTML = html; this.el.tips.innerHTML = html; }
    n.dial.forEach((a, i) => { this.set.dials[i].rotation.z = a; }); // (the desk's: lift, drag, speed)
  }
  // chart: lift (kg) against angle, drawn as the angle is swept, with the weight line and the stall
  drawChart() {
    const c = this.el.chart, dpr = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const P = this.K.chart(this.ac.mass, w, h), [y0, yW] = [P[5], P[6]], pl = 34, pr = 8, pt = 8, pb = 18;
    g.font = '10px system-ui, sans-serif'; g.fillStyle = '#95a1ad'; g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 1;
    for (let i = 0; i < 5; i++) { const x = P[i]; g.beginPath(); g.moveTo(x, pt); g.lineTo(x, h - pb); g.stroke(); g.fillText(`${-10 + i * 10}°`, x - 8, h - 5); }
    g.beginPath(); g.moveTo(pl, y0); g.lineTo(w - pr, y0); g.strokeStyle = 'rgba(255,255,255,.3)'; g.stroke();
    g.setLineDash([5, 4]); g.strokeStyle = '#ffd400'; g.beginPath(); g.moveTo(pl, yW); g.lineTo(w - pr, yW); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#ffd400'; g.fillText('weight', pl + 2, yW - 3);
    g.save(); g.translate(10, h / 2); g.rotate(-Math.PI / 2); g.fillStyle = '#95a1ad'; g.fillText('lift', -8, 0); g.restore();
    const n = P[14];
    if (n > 1) {
      g.strokeStyle = '#4cd486'; g.lineWidth = 2.5; g.beginPath();
      for (let i = 0; i < n; i++) g[i ? 'lineTo' : 'moveTo'](P[15 + i * 2], P[16 + i * 2]); g.stroke();
      if (P[10]) { const [x, y, a] = [P[11], P[12], P[13]]; g.fillStyle = '#ff5a4f'; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); g.font = 'bold 11px system-ui, sans-serif'; g.fillText(`stall ${fmt(a, 1)}°`, Math.min(x + 6, w - 62), y + 4); }
    }
    if (P[7]) { g.fillStyle = '#fff'; g.beginPath(); g.arc(P[8], P[9], 4, 0, 7); g.fill(); }
  }
  // the arrows at the CoM and their labels
  arrowsAndLabels() {
    const n = this.K.n, A = n.arrow, B = n.label, W = n.W, L = n.L, el = this.el.lab, Fw = this.Fw;
    const text = { lift: `Lift: ${kg(L)}${['', ' — enough to fly!', ' — pushing down!'][n.labelSays]}`, drag: `Drag: ${kg(n.D)}`, side: `Side push: ${kg(Math.abs(Fw.x / 9.81))}`, weight: `Weight: ${kg(W)}` };
    ['lift', 'drag', 'side', 'weight'].forEach((k, i) => {
      const a = this.arrows[k], o = A.subarray(i * 12, i * 12 + 12), e = el[k]; a.g.visible = !!o[0]; a.g.position.x = o[8];
      if (o[0]) { a.g.quaternion.set(o[1], o[2], o[3], o[4]); a.s.scale.set(1, o[5], 1); a.h.position.y = o[6]; a.h.scale.setScalar(o[7]); }
      if (!B[i * 3]) { e.style.display = 'none'; return; }
      e.style.display = ''; e.textContent = text[k]; e.style.left = `${B[i * 3 + 1]}px`; e.style.top = `${B[i * 3 + 2]}px`;
    });
  }
  eye() { const n = this.K.n; this.camera.position.fromArray(n.camPos); this.camera.quaternion.fromArray(n.camQ); }

  // ---------- per frame ----------
  frame(dt) {
    if (!this.ready || this.closed) return;
    const t0 = performance.now(), st = this.st, ac = this.ac, K = this.K, n = K.n, d = this.renderer.domElement;
    n.span = this.flow.span || 0; n.aspect = this.camera.aspect; n.wpx = d.clientWidth; n.hpx = d.clientHeight; this.controlsIn();
    K.frame(ac, this.flow.p, dt, performance.now(), this.budget);
    const e = this.answered();
    // control surfaces swing to their deflections; props windmill
    for (const p of ac.parts) if (p.engine?.type === 'prop') p.engine.rpm = n.rpm;
    ac.mach = this.mach; ac.flaps = st.flaps; ac.built?.step(dt);
    this.set.fan.rotation.z -= n.fan;
    this.arrowsAndLabels();
    if (e & EVENT.SHOW) { this.readouts(); this.drawChart(); if (e & EVENT.VALUES) this.showValues(); }
    if (this.audioOn) this.sound();
    this.eye();
    this.o.render(this.scene, this.camera, dt);
    if (n.frames > 5 && dt * 1000 < 500) this.perf.cpu += performance.now() - t0;
  }
  sound() {
    const a = this.o.audio; if (!a?.ctx || !a.bedGain) return;
    a.bedGain('wind_ext', a.airBus, this.K.n.gain, 0.25, this.K.n.rate);
  }
  resize(w, h) { if (!this.camera) return; this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.drawChart(); }
  stats4test() { const P = this.perf; return { frames: P.n || 0, avgMs: P.n ? P.msSum / P.n : 0, worstMs: P.worst, cpuMs: P.n ? P.cpu / P.n : 0, lines: this.flow.active, compiles: window.__tunnelCompiles || 0 }; }

  // ---------- close ----------
  exit(reason = 'hangar') { if (this.closed) return; this.track(reason); this.o.onExit?.(); }
  track(exit) {
    if (this.tracked || !this.o.analytics) return; this.tracked = true;
    const L = this.log, n = this.K.n, t = this.o.track || {};
    this.o.analytics.capture('wind_tunnel', {
      ...t, exit, seconds: Math.round((performance.now() - L.t0) / 1000), max_speed_kmh: Math.round(n.maxV * 3.6), max_mach: +n.maxMach.toFixed(2),
      aoa_min: n.aoaMin < 99 ? Math.round(n.aoaMin) : null, aoa_max: n.aoaMax > -99 ? Math.round(n.aoaMax) : null, stalled: !!n.logStalled, free_pivot: !!n.logPivot, sweeps: n.sweeps,
      used_controls: !!n.logControls, used_flaps: !!n.logFlaps, smoke_modes: [...L.modes].map((m) => ['white', 'speed', 'pressure'][m]), air: [...L.air],
      pitch: this.verdicts().pitch[1], yaw: this.verdicts().yaw[1], stall_deg: this.stallAt ?? null, scale: this.scaleN, quality: this.tier, lines: this.flow?.active ?? null,
      fps_avg: this.perf.n ? Math.round(1000 / (this.perf.msSum / this.perf.n)) : null,
    });
  }
  // Free everything the tunnel put on the GPU (geometry, textures, the environment and shadow maps) except what keep has.
  dispose() {
    this.closed = true;
    removeEventListener('resize', this.onResize); removeEventListener('keydown', this.onKey);
    this.drags?.(); this.ui?.remove();
    const a = this.o.audio; if (a?.ctx && a.bedGain) a.bedGain('wind_ext', a.airBus, 0, 0.2);
    if (!this.scene) return;
    const res = this.o.collectGpu(this.scene), keep = this.o.keepGpu?.() || { geo: new Set(), tex: new Set() };
    for (const kind of ['geo', 'tex']) for (const r of res[kind]) if (!keep[kind].has(r)) r.dispose();
    this.flow.dispose(); this.arrowGeo.shaft.dispose(); this.arrowGeo.head.dispose();
    this.scene.clear(); this.scene = null; this.ac?.end();
  }
}

function esc(t) { return String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
// merge position/normal-only geometries (indexed or not) into one
function mergeAll(geos) {
  let n = 0; const parts = geos.map((g) => { const ng = g.index ? g.toNonIndexed() : g; n += ng.attributes.position.count; return ng; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
  for (const g of parts) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; if (!geos.includes(g)) g.dispose(); }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); return out;
}
// drags on the view turn the camera round the model, shift it and bring it closer: the mouse, the wheel, one finger and two (as three's orbit controls) -> how to stop listening
function drags(el, K) {
  const P = new Map(), doc = el.getRootNode(); let how = '', x = 0, y = 0, gap = 0, ctrl = false;
  const near = (d) => 0.95 ** Math.abs(d * 0.01), h = () => el.clientHeight, two = () => { const [a, b] = [...P.values()]; return [(a.pageX + b.pageX) / 2, (a.pageY + b.pageY) / 2, Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY)]; };
  const touch = () => { if (P.size === 1) { const [a] = [...P.values()]; how = 'rotate'; x = a.pageX; y = a.pageY; } else if (P.size === 2) { how = 'two'; [x, y, gap] = two(); } else how = ''; };
  const down = (e) => {
    if (!P.size) { el.setPointerCapture(e.pointerId); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); }
    if (P.has(e.pointerId)) return; P.set(e.pointerId, { pageX: e.pageX, pageY: e.pageY, touch: e.pointerType === 'touch' });
    if (e.pointerType === 'touch') return touch();
    const held = e.ctrlKey || e.metaKey || e.shiftKey; how = e.button === 0 ? (held ? 'pan' : 'rotate') : e.button === 1 ? 'dolly' : e.button === 2 ? (held ? 'rotate' : 'pan') : ''; x = e.clientX; y = e.clientY;
  };
  const move = (e) => {
    const p = P.get(e.pointerId); if (e.pointerType === 'touch') { if (!p) return; p.pageX = e.pageX; p.pageY = e.pageY; }
    const t = e.pointerType === 'touch';
    if (how === 'two') { const [mx, my, g] = two(); K.do('DOLLY', gap / g, 1); K.do('PAN', mx - x, my - y, h()); x = mx; y = my; gap = g; return; }
    const nx = t ? e.pageX : e.clientX, ny = t ? e.pageY : e.clientY, dx = nx - x, dy = ny - y;
    if (how === 'rotate') K.do('ROTATE', dx, dy, h()); else if (how === 'pan') K.do('PAN', dx, dy, h()); else if (how === 'dolly' && dy) K.do('DOLLY', dy > 0 ? 1 / near(dy) : near(dy)); else if (how !== 'dolly') return;
    x = nx; y = ny;
  };
  const up = (e) => {
    P.delete(e.pointerId);
    if (!P.size) { el.releasePointerCapture(e.pointerId); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); how = ''; }
    else if (P.size === 1 && [...P.values()][0].touch) touch();
  };
  const wheel = (e) => {
    e.preventDefault(); if (how) return; let d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1); if (e.ctrlKey && !ctrl) d *= 10;
    if (d) K.do('DOLLY', d < 0 ? near(d) : 1 / near(d));
  };
  const menu = (e) => e.preventDefault(), key = (e) => { if (e.key === 'Control') { ctrl = true; doc.addEventListener('keyup', unkey, { passive: true, capture: true }); } }, unkey = (e) => { if (e.key === 'Control') { ctrl = false; doc.removeEventListener('keyup', unkey, { capture: true }); } };
  el.addEventListener('pointerdown', down); el.addEventListener('pointercancel', up); el.addEventListener('contextmenu', menu); el.addEventListener('wheel', wheel, { passive: false }); doc.addEventListener('keydown', key, { passive: true, capture: true }); el.style.touchAction = 'none';
  return () => {
    for (const [t, f] of [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['contextmenu', menu], ['wheel', wheel]]) el.removeEventListener(t, f);
    doc.removeEventListener('keydown', key, { capture: true }); doc.removeEventListener('keyup', unkey, { capture: true }); el.style.touchAction = 'auto';
  };
}

