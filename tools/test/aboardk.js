// Node suite: a vehicle's people at the controls in C++ (kern/aboard.h, src/aboard.js) against the JavaScript they were ported from (ref/aboard.js): every stock vehicle flown hard, stood still, dropped,
// stopped short and broken up piece by piece, its people posed by both, two of the same vehicle on one flight's numbers: the g they feel, whether they were posed at all, every bone, in every frame; from
// near, from afar, out of sight and from their own seats, at Low and above. Which of all that came about is counted, so that none of it is missing unseen.
import * as THREE from 'three';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { Built } from '../../src/built.js';
import { Built as Was } from './ref/vessel/built.js';
import { setCrewView as nowView } from '../../src/aboard.js';
import { mulberry32 } from '../../src/noise.js';
import * as WAS from './ref/aboard.js';
export const nodeSuite = { files: ['kern/aboard.h', 'kern/sitter.h', 'kern/folk.cpp', 'kern/folk/rig.h', 'kern/craft.h', 'kern/flight.h', 'src/aboard.js', 'src/crew.js', 'src/built.js', 'src/vesselK.js', 'kern/vessel.h', 'src/aircraft.js', 'tools/test/ref/aboard.js', 'tools/test/aboardk.js'], headless: false };
export const cases = ({ presets }) => presets.map((d) => ({ id: d.name, key: 'crew:' + d.name, cost: 3 }));
const setCrewView = (h, q) => { nowView(h, q); WAS.setCrewView(h, q); }, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), flat = { groundAt: () => ({ h: 0, n: V(0, 1, 0), type: 'runway' }), maxGround: () => 0, windAt: () => V(), night: false, groundHeightAtSpawn: 0 };
const KINDS = ['rolling', 'in the air', 'a hard stop'], VIEWS = ['near', 'middling', 'far', 'gone', 'behind', 'in its seat', 'zoomed'];
export function runCase(c, { presets }) {
  const was = Math.random, d = presets.find((p) => p.name === c.id), out = [], saw = Object.fromEntries([...KINDS, ...VIEWS, 'posed', 'left be', 'coarse', 'hands off', 'gone out', 'a part off'].map((k) => [k, 0])); let bad = '', n = 0; Math.random = mulberry32(3); setCrewView(900, 'low');
  const num = (w, a, b, e = 1e-9) => { n++; if (!(Math.abs(a - b) <= e * (1 + Math.abs(a)))) bad ||= `${w}: ${b}, not ${a}`; }, same = (w, a, b) => { n++; if (a !== b) bad ||= `${w}: ${b}, not ${a}`; };
  try {
    for (const [q, kind] of KINDS.entries()) {
      const ac = new Aircraft(structuredClone(d), REALISM.pilot); if (!ac.built.crew.length) { ac.end(); return [{ name: `${c.id}: nobody aboard`, ok: true, why: '' }]; }
      const B = ac.built, A = new Was(ac.design, { ac, lit: false }), mine = A.aboard, old = (A.aboard = new WAS.Aboard(A, A.radius)), here = new THREE.Group(), cam = new THREE.PerspectiveCamera(60, 1.6, 0.2, 60000), dt0 = [1 / 60, 1 / 60, 0.022, 0.05, 0.1, 1 / 120, 0.3], own = q === 0; A.radius === B.radius || same('as big', A.radius, B.radius);
      ac.spawn(flat, V(), 0.4, q === 1 ? { air: true, alt: 400, speed: ac.vStall ? ac.vStall * 2.2 : 25, pitch: 0.1 } : q === 2 ? { speed: 18 } : {}); for (const x of [old, B.aboard]) x.crewDetail({ pose: true, own }); let moved, told; const pose = B.aboard.pose.bind(B.aboard); B.aboard.pose = () => false; /* (posed below, once the pieces lie where they are) */ saw[kind]++;
      const breaks = ac.parts.filter((p) => p.i).map((p) => p.i).sort((a, b) => (/fork|cockpit|seat/.test(ac.parts[b].p.id) - /fork|cockpit|seat/.test(ac.parts[a].p.id)) || a - b).slice(...(q === 1 ? [-3] : [0, 6]));
      for (let f = 0; f < 420 && !bad; f++) {
        const t = f / 60, dt = dt0[(f * 5 + (f >> 4)) % 7], w = VIEWS[(f >> 4) % 7], hard = q === 2 && f > 30; ac.setControls({ pitch: Math.sin(t * 2.1), roll: Math.sin(t * 1.3), yaw: Math.sin(t * 0.7) * 0.6, throttle: hard ? 0 : 0.6 + 0.4 * Math.sin(t), rev: hard && ac.groundSpeed > 0.3 ? 1 : 0, hand: hard && f > 200 ? 1 : 0 });
        if (f === 340) setCrewView(900, 'high'); if (f > (q === 1 ? 300 : 110) && f % 30 === 0 && breaks.length) { ac.breakPart(breaks.shift(), 'impact'); saw['a part off']++; } if (f === 60) { B.aboard.hide(B.crew[0], true); A.crew[0].hidden = true; saw['gone out']++; } if (f === 90) { B.aboard.hide(B.crew[0], false); A.crew[0].hidden = false; }
        const w0 = B.crew.map((r) => r.who.evals); ac.step(dt, flat); ac.events.length = 0; ac.vessel.E.vsLie(ac.vessel.p); B.follow(); B.tops.forEach((n, k) => { if (!ac.vessel.off(k)) return; const m = new THREE.Matrix4(); B.at(n, m); A.off.set(k, { g: here, m: m.premultiply(ac.root.matrixWorld) }); });
        if (ac.dead) break; A.root.position.copy(ac.root.position); A.root.quaternion.copy(ac.root.quaternion); const v0 = A.crew.map((r) => r.who.evals); A.step(dt); A.lie(); moved = WAS.pose(A, ac, dt); told = pose(ac, dt); same(`${kind} at ${f}: still moving`, moved, told);
        const F = B.aboard.felt; if (ac._crewG) for (const k of 'xyz') num(`${kind} at ${f}: g ${k}`, ac._crewG.f[k], F[k]);
        A.crew.forEach((r, i) => { const T = WAS.TOLD.get(r.who); if (T) { const U = new Float64Array(B.aboard.E.memory.buffer, B.aboard.E.abAt(B.aboard.p, 3 + i) - 200, 25); T.forEach((v, k) => num(`${kind} at ${f}, ${w}: ${i} told number ${k}`, v, U[k], 1e-9)); } const x = r.who.bones, y = B.crew[i].who.bones; for (let k = 0; k < x.length; k++) num(`${kind} at ${f}, ${w}: ${i}'s bone number ${k}`, x[k], y[k], 1e-7); const did = B.aboard.view(3 + i, 1)[0]; same(`${kind} at ${f}: ${i} shown`, r.root.visible, B.crew[i].root.visible); num(`${kind} at ${f}: ${i}'s work`, r.who.evals - v0[i], B.crew[i].who.evals - w0[i]); if (did & 2) saw.posed++; else saw['left be']++; if (r.who.evals === v0[i] && did & 2) saw.coarse++; if (r.ctl === 'bars' && r.who.hits().held.some((h) => h < 1)) saw['hands off']++; });
        // the camera of the frame drawn: where the next one's posing looks from
        const R = B.radius, off = { near: 3, middling: 40, far: 34, gone: 400, behind: 12, 'in its seat': 0.3, zoomed: 60 }[w]; cam.zoom = w === 'zoomed' ? 5 : 1; cam.fov = w === 'far' ? 100 : 60; cam.position.copy(ac.x).add(V(0.3, 0.2, 1).normalize().multiplyScalar(R + off)); if (w === 'in its seat') cam.position.copy(ac.x); cam.lookAt(w === 'behind' ? cam.position.clone().multiplyScalar(2).sub(ac.x) : w === 'in its seat' ? cam.position.clone().add(ac.forward) : ac.x); cam.userData.cockpit = w === 'in its seat'; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); saw[w]++;
        old.update(cam); B.aboard.update(cam); same(`${kind} at ${f}, ${w}: near enough`, old.on, B.aboard.on);
      }
      A.aboard = mine; A.end(); ac.end();
    }
  } finally { Math.random = was; setCrewView(800, ''); }
  out.push({ name: `${c.id}: its people as they were`, ok: !bad, why: bad || `${n} numbers` }); const miss = Object.entries(saw).filter(([k, v]) => !v && k !== 'coarse' && !(k === 'hands off' && !d.parts.some((p) => /^b_fork/.test(p.id))));
  out.push({ name: `${c.id}: every kind of frame seen`, ok: !miss.length, why: JSON.stringify(saw) }); return out;
}
