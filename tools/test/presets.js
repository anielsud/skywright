// Every stock vehicle (Node suite, run by smoke.py too): built as a flight Aircraft with its cockpit views, then 6 s at full power the way smoke.py's flights used to drive it (throttle for planes, the gas for cars, bikes
// and boats), on flat ground (or water for a boat). It must stay finite and in one piece, a bike upright and moving, and
// its engines must have a voice the audio knows (cars, bikes and boats: their synthesized motor, motorSound.js). Every
// cockpit view cycles the way the camera button steps through them, and the button then leaves the cockpit. One more
// case flies the Kestrel through a turn at uneven frame times (a slow tablet's) and checks the chase camera follows it
// as smoothly as at a steady 60 fps (#507).
// What needs the page (the real World, the frame loop, shaders, audible sound) is smoke.py's tour: one vehicle of each
// kind flown for real.
import * as THREE from 'three';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { analyze } from '../../src/design.js';
import { MOTOR, isMotor } from '../../src/motorSound.js';
import { CameraRig } from '../../src/cameras.js';
import { FRAME_MAX, stepParts } from '../../src/pacer.js';

export const nodeSuite = { files: ['kern/made.h', 'kern/flight.h', 'src/aircraft.js', 'src/design.js', 'src/parts.js', 'src/partDetail.js', 'src/stations.js', 'src/cameras.js', 'src/pacer.js', 'src/motorSound.js', 'src/bike*.js', 'src/boat*.js', 'src/built.js', 'src/shop.js', 'kern/build/*', 'vendor/kern/works.js', 'src/rocket*.js', 'tools/test/presets.js'], headless: false };

// the engine voices audio.js plays (Audio.update: the voice kinds it starts and silences), and main.js engSound
const VOICES = new Set(['piston', 'radial', 'turboprop', 'electric', 'jet', 'fan', 'rocket', 'rotor', ...Object.keys(MOTOR)]);
const engSound = (e) => (e.type === 'rotor' ? 'rotor' : e.sound);

export function cases(ctx) { return [...ctx.presets.map((d) => ({ id: d.name })), { id: 'chase camera', key: 'Kestrel' }]; }

export async function runCase(c, ctx) {
  if (c.id === 'chase camera') return chaseCase(ctx);
  const d = JSON.parse(JSON.stringify(ctx.presets.find((p) => p.name === c.id))), st = analyze(d), out = [];
  const check = (name, ok, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: ok ? '' : why });
  const ac = new Aircraft(d, REALISM.pilot);
  const water = st.boat && !st.car && !st.heli;
  const env = { groundAt: () => ({ h: 0, n: new THREE.Vector3(0, 1, 0), type: water ? 'water' : 'runway' }), maxGround: () => 0, windAt: () => new THREE.Vector3(), night: false, groundHeightAtSpawn: 0 };
  ac.spawn(env, new THREE.Vector3(0, 0, 0), 0, st.vertical ? { pitch: Math.PI / 2 } : {});
  const n0 = ac.parts.length;
  check('built', n0 > 0 && ac.stations.length > 0, `${n0} parts, ${ac.stations.length} cockpit views`);
  // the engines' voices
  const eng = ac.parts.filter((p) => p.engine), unknown = eng.map((p) => engSound(p.engine)).filter((s) => s && !VOICES.has(s)); // (no voice of its own: a tail rotor is the rotor's)
  check('engine voices known to the audio', !unknown.length, `no voice for ${unknown.join(', ')}`);
  if ((st.car || st.boat) && !st.heli) check('has a motor voice (car, bike, boat)', eng.some((p) => isMotor(p.engine.sound)), `engines: ${eng.map((p) => p.engine.sound).join(', ') || 'none'}`);
  // full power for 6 s at 60 Hz (the starter is the game's: here the engine just runs)
  ac.engineRunning = true;
  const car = (st.car || st.boat) && !st.heli;
  let bad = null, minUp = 1;
  for (let i = 0; i < 360; i++) {
    ac.setControls(car ? { pitch: 0, roll: 0, yaw: 0, throttle: 1, rev: 0, hand: 0 } : { pitch: 0, roll: 0, yaw: 0, throttle: st.heli ? 0.6 : 1 });
    ac.brake = 0; ac.step(1 / 60, env); ac.events.length = 0;
    minUp = Math.min(minUp, ac.up.y);
    if (![ac.x.x, ac.x.y, ac.x.z, ac.v.x, ac.v.y, ac.v.z, ac.q.x, ac.q.y, ac.q.z, ac.q.w].every(Number.isFinite)) { bad = `non-finite at ${(i / 60).toFixed(2)} s`; break; }
  }
  const alive = ac.parts.filter((p) => p.alive).length, speed = ac.v.length();
  check('6 s at full power: finite', !bad, bad);
  check('6 s at full power: in one piece', !bad && alive === n0 && !ac.dead, `${alive}/${n0} parts${ac.dead ? ', wrecked' : ''}`);
  if (ac.isBike) check('bike rides off upright', minUp > 0.7 && speed > 3, `up ${minUp.toFixed(2)}, ${speed.toFixed(1)} m/s`);
  // every cockpit view, as the camera button steps through them (main.js onAction 'camera': rig.next)
  const rig = new CameraRig(new THREE.PerspectiveCamera(60, 1, 0.2, 60000), { addEventListener() {}, removeEventListener() {}, style: {} });
  rig.set('cockpit', ac);
  const names = [];
  for (let k = 0; k < ac.stations.length; k++) { const s = rig.curStation(ac); names.push(s?.name); rig.next(ac); }
  check('every cockpit view cycles, then out of the cockpit', rig.mode !== 'cockpit' && names.every(Boolean) && new Set(names).size === ac.stations.length,
    `views ${names.join(', ')}; camera now ${rig.mode}`);
  ac.end(); return out;
}

// The chase camera at uneven frame times (#507): main.js steps the vehicle by at most FRAME_MAX of game time a
// frame, in parts (pacer.js), and hands the camera both times. The camera's look direction, against the plane's flight direction, must be as
// smooth over game time as at a steady 60 fps: its high-frequency part (what's left after a local quadratic fit over
// +-0.2 s) was 0.06-0.11 deg with the camera following over the frame's real time (the tablet's judder), 0.003-0.007
// deg after. Deterministic: scripted frame times, no clocks.
function chaseCase(ctx) {
  const run = (frameDt) => {
    const d = JSON.parse(JSON.stringify(ctx.presets.find((p) => p.name === 'Kestrel'))), ac = new Aircraft(d, REALISM.pilot);
    const env = { groundAt: () => ({ h: 0, n: new THREE.Vector3(0, 1, 0), type: 'grass' }), maxGround: () => 0, windAt: () => new THREE.Vector3(), night: false, groundHeightAtSpawn: 0 };
    ac.spawn(env, new THREE.Vector3(0, 500, 0), 0, { air: true, speed: 75, alt: 500 }); ac.engineRunning = true;
    const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.2, 60000), rig = new CameraRig(cam, { addEventListener() {} });
    rig.set('chase'); rig.lastDrag = -1e9;
    const world = { heightAt: () => 0, waterLevel: -100, loc: { rwyH: 0 } }, out = [], fw = new THREE.Vector3();
    for (let t = 0, i = 0; t < 6; i++) {
      const dt = Math.min(FRAME_MAX, frameDt(i)), parts = stepParts(dt); // (main.js frame + stepFlight)
      ac.setControls({ pitch: t > 1.5 && t < 5 ? 0.35 : 0, roll: t > 1.5 && t < 2.7 ? -0.6 : 0, yaw: 0, throttle: 0.85 }); ac.brake = 0;
      for (let k = 0; k < parts; k++) ac.step(dt / parts, env); ac.events.length = 0; t += dt;
      rig.update(dt, ac, world, null, dt);
      fw.set(0, 0, -1).applyQuaternion(cam.quaternion); const v = ac.v.clone().normalize();
      if (t > 1) out.push({ t, yaw: Math.atan2(fw.x, -fw.z) - Math.atan2(v.x, -v.z), pitch: Math.asin(fw.y) - Math.asin(v.y) });
    }
    return out;
  };
  const hf = (r, k) => { // RMS of the residual from a local quadratic fit over +-0.2 s of game time, in degrees
    let sum = 0, n = 0; const m = new THREE.Matrix3(), y = new THREE.Vector3();
    for (const f of r) {
      const w = r.filter((g) => Math.abs(g.t - f.t) <= 0.2); if (w.length < 5) continue;
      const S = [0, 0, 0, 0, 0]; y.set(0, 0, 0);
      for (const g of w) { const u = g.t - f.t; for (let p = 0; p < 5; p++) S[p] += u ** p; y.x += g[k]; y.y += g[k] * u; y.z += g[k] * u * u; }
      m.set(S[0], S[1], S[2], S[1], S[2], S[3], S[2], S[3], S[4]).invert(); const a = y.applyMatrix3(m).x;
      sum += ((f[k] - a) * 180 / Math.PI) ** 2; n++;
    }
    return Math.sqrt(sum / n);
  };
  const uneven = (i) => (i % 20 === 19 ? 0.16 : i % 2 ? 0.056 : 0.022); // 22/56 ms frames and a 160 ms stall
  const steady = run(() => 1 / 60), rough = run(uneven), j0 = Math.max(hf(steady, 'yaw'), hf(steady, 'pitch')), j = Math.max(hf(rough, 'yaw'), hf(rough, 'pitch'));
  return [{ name: 'chase camera: as smooth at uneven frame times as at 60 fps', ok: j < Math.max(0.02, 3 * j0), why: `look jitter ${j.toFixed(4)} deg at 22/56/160 ms frames vs ${j0.toFixed(4)} at 60 fps (limit max(0.02, 3x))` }];
}
