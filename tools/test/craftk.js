// Node suite: a vehicle's pieces as compiled code places them (kern/craft.h, src/craftK.js) are where the JavaScript put them (ref/craft.js): each
// stock vehicle twice, both through the same controls, wheels, engines, gear and knocks, a part broken off, a mesh given another material;
// every row the renderer draws from compared each frame, all that draws itself, and every Object3D once they're all told.
import * as THREE from 'three';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { buildDesign } from '../../src/hangar.js';
import { batchAircraft } from '../../src/acBatch.js';
import { ControlPreview } from '../../src/planeDetail.js';
import { analyze } from '../../src/design.js';
import { moveRef, clipRef, updateDetail } from './ref/craft.js';
export const nodeSuite = { files: ['src/craftK.js', 'src/aircraft.js', 'src/acBatch.js', 'src/planeDetail.js', 'src/bikeParts.js', 'src/boat.js', 'src/carRig.js', 'src/flightK.js', 'src/parts.js', 'src/hangar.js', 'tools/models/bikePose.mjs', 'kern/craft.h', 'kern/game.cpp', 'kern/flight.h', 'kern/movers.h', 'vendor/kern/game.js', 'tools/test/ref/craft.js', 'tools/test/craftk.js'] };
export const cases = ({ presets }) => presets.map((d) => ({ id: d.name, cost: 2 }));
const flat = { groundAt: () => ({ h: 0, n: new THREE.Vector3(0, 1, 0), type: 'grass' }), maxGround: () => 0, windAt: () => new THREE.Vector3(), night: false };
const every = (ac) => { const L = [], crew = new Set(ac.parts.flatMap((p) => (p.obj.userData.crew || []).map((r) => r.root))), see = (o) => { if (crew.has(o) || o.isBatchedMesh) return; L.push(o); o.children.forEach(see); }; ac.root.children.forEach(see); return L; };
const off = (a, b) => { let m = 0; for (let k = 0; k < 16; k++) { const d = Math.abs(a[k] - b[k]); if (!(d <= m)) m = d; } return m; };
// a frame of the script: what the physics would have left in the vehicle's numbers
function pose(ac, f, dt) {
  const t = f * dt, s = Math.sin; ac.time = t; ac.x.set(20 * t, 30 + s(t), -5 * t); ac.q.setFromEuler(new THREE.Euler(0.2 * s(t), t * 0.3, 0.4 * s(t * 1.3))); ac.v.set(3 * t, 0, -40); ac.airspeed = f < 150 ? 60 : 900; ac.flaps = f < 60 ? 0 : 2; ac.gearDown = f < 40 || f > 170; ac.onGround = f < 30 || f > 200;
  Object.assign(ac.ctl, { pitch: s(t), roll: s(t * 2), yaw: s(t * 3), throttle: f > 200 ? 0 : 0.7 }); ac.crewSteer = s(t * 2); ac.groundSpeed = 12;
  let i = 0; for (const p of ac.parts) { for (const q of p.surfaces) q.delta = 0.3 * s(t * 2 + i++); if (p.engine) { p.engine.rpm = f < 90 ? 900 : 1300; p.engine.spoolT = f < 90 ? 0.4 : 0.8; p.engine.swing = 0.3 * s(t + i++); } for (const w of p.gear?.wheels || []) { w.comp = Math.max(0, w.len * 0.3 * s(t * 5 + i++)); w.spin = t * 9 + i; } }
}
// the hangar's control check: all of it, one vehicle moved by the game's, the other as the JavaScript did
function check(d) {
  const L = [0, 1].map(() => { const root = new THREE.Group(), objs = buildDesign(structuredClone(d), root).parts, P = new ControlPreview(); P.attach(d, objs, analyze(d).com); return { root, objs, P }; }), [A, B] = L; A.P.batched(batchAircraft({ root: A.root, parts: A.objs.filter(Boolean).map((obj) => ({ obj })) }));
  const all = ({ root, objs }) => { const crew = new Set(objs.flatMap((o) => (o?.userData.crew || []).map((r) => r.root))), out = [], see = (o) => { if (o.isBatchedMesh || crew.has(o)) return; out.push(o); o.children.forEach(see); }; see(root); return out; }, a = all(A), b = all(B), ac = { root: B.root, gearT: 1, ctl: {}, onGround: false, v: null, parts: B.P.parts };
  A.P.playCheck(); let worst = 0, at = '', n = 0; for (; n < 400 && A.P.update(1 / 30); n++) { A.P.surfs.forEach((s, i) => { B.P.surfs[i].delta = s.delta; if (B.P.surfs[i].ctrlObj) B.P.surfs[i].ctrlObj.rotation.x = s.delta; }); const c = A.P.ac; Object.assign(ac.ctl, c.ctl); ac.flaps = c.flaps; ac.crewSteer = c.crewSteer; updateDetail(ac, 1 / 30); B.root.updateMatrixWorld(true);
    a.forEach((o, k) => { const x = off(o.matrixWorld.elements, b[k].matrixWorld.elements); if (!(x <= worst)) { worst = x; at = `frame ${n}: ${o.type} ${o.name}`; } if (o.visible !== b[k].visible) { worst = Infinity; at = `frame ${n}: ${o.type} ${o.name} ${o.visible}`; } }); }
  return { name: `${d.name}: the hangar's control check moves it as the JavaScript did`, ok: a.length === b.length && n > 150 && worst < 1e-9, why: `${n} frames, ${a.length} / ${b.length} objects, ${worst.toExponential(1)} ${at}` };
}
export async function runCase(c, { presets }) {
  const d = presets.find((q) => q.name === c.id), rnd = Math.random; Math.random = () => 0.5; try {
    const [A, B] = [0, 1].map(() => { const ac = new Aircraft(structuredClone(d), REALISM.pilot); ac.spawn(flat, new THREE.Vector3(), 0); return ac; }), out = [], dt = 1 / 30;
    pose(A, 0, dt); pose(B, 0, dt); A.toDraw(); B.toDraw(); delete B.root.updateMatrixWorld; B.craft = { step(h) { moveRef(B, h); }, placed() { B.root.updateMatrixWorld(true); clipRef(B); }, check() {} };
    const n = A.batch.entries.length; let slot = 0, worst = 0, where = '', shown = 0, solo = 0, soloAt = '', rows = 0, frames = 0, clip = 0; const E = new Map(A.batch.entries.map((e, i) => [e, [slot++, B.batch.entries[i]]])), inv = new THREE.Matrix4(), m = new THREE.Matrix4(), FLIP = new THREE.Matrix4().makeScale(-1, 1, 1), up = (e, r) => { let v = true; for (let q = e; q && q !== r; q = q.parent) v &&= q.visible; return v; };
    const across = 16, w = across * 4, floats = w * Math.ceil(n / across) * 4, objs = [every(A), every(B)], gone = new Set(); let table = null;
    const victim = A.parts.findLast((p) => p.i && (p.gear || p.surfaces.length || p.engine)) || null, painted = [...E].findIndex(([e]) => e.mat && !e.o.userData.rigLink && (!victim || !(() => { for (let q = e.o; q; q = q.parent) if (q === victim.obj) return true; return false; })()));
    for (let f = 1; f < 240; f++) {
      if (f === 120 && victim) for (const ac of [A, B]) { ac.breakPart(victim.i, 'impact'); }
      if (f === 130) { const [e, [, b]] = [...E][painted]; e.o.material = e.o.material.clone(); b.o.material = b.o.material.clone(); gone.add(e); }
      const h = f % 17 === 0 ? 0.2 : dt; pose(A, f, dt); pose(B, f, dt); A.updateVisuals(h, flat); B.updateVisuals(h, flat); if (f === 1) A.craft.slots((e) => E.get(e)[0], across, w, floats); if (A.craft.changed) { rows++; table = A.craft.table().slice(); } frames++;
      inv.copy(B.root.matrixWorld).invert(); const fast = f >= 90;
      for (const [e, [i, b]] of E) { if (gone.has(e) && f < 136) continue; const a = table.subarray(((i % across) * 4 + Math.floor(i / across) * w) * 4), on = !gone.has(e) && up(b.o, B.root) && [...function* () { for (let q = b.o; q; q = q.parent) yield q; }()].includes(B.root);
        if (!on) { if (a[15]) { shown++; where ||= `frame ${f}: ${e.o.name || e.o.parent?.name || i} is still drawn`; } continue; } if (!a[15]) { if (fast && !e.o.userData.rigLink) { let q = e.o, blade = false; for (; q; q = q.parent) blade ||= A.parts.some((p) => p.engine?.prop?.userData.spinner === q); if (blade) continue; } shown++; where ||= `frame ${f}: ${e.o.name || e.o.parent?.name || i} isn't drawn`; continue; }
        m.multiplyMatrices(inv, b.o.matrixWorld); if (e.flip) m.multiply(FLIP); const x = off(a, m.elements); if (!(x <= worst)) { worst = x; if (x > 2e-5) where = `frame ${f}: ${e.o.name || e.o.parent?.name || i} ${x.toFixed(4)} off`; } }
      for (const o of A.craft.awake) { const k = objs[0].indexOf(o); if (k < 0) continue; const b = objs[1][k], x = off(o.matrixWorld.elements, b.matrixWorld.elements); if (!(x <= solo)) { solo = x; soloAt = `frame ${f}: ${o.type} ${o.name}`; } if (o.visible !== b.visible && !fast) { shown++; where ||= `frame ${f}: ${o.type} ${o.name} ${o.visible}`; } }
      A.parts.forEach((p, k) => { const g = p.gear?.clip, b = B.parts[k].gear?.clip; if (g && p.alive) clip = Math.max(clip, g.normal.distanceTo(b.normal), Math.abs(g.constant - b.constant)); });
    }
    A.root.updateMatrixWorld(true); let all = 0, allAt = ''; objs[0].forEach((o, k) => { const x = off(o.matrixWorld.elements, objs[1][k].matrixWorld.elements); if (up(objs[1][k], null) && !(x <= all)) { all = x; allAt = `${o.type} ${o.name}`; } });
    const discs = A.parts.every((p, k) => !p.engine?.prop || p.engine.discMat.opacity === B.parts[k].engine.discMat.opacity);
    out.push({ name: `${c.id}: every piece drawn where the JavaScript had it`, ok: n > 2 && worst < 2e-5 && !shown, why: where || `${n} pieces, ${frames} frames, ${worst.toExponential(1)} off at most, sent in ${rows}` });
    out.push({ name: `${c.id}: so is all that draws itself, and everything once told`, ok: solo < 1e-9 && all < 1e-9 && clip < 1e-9 && discs, why: `${A.craft.awake.length} awake: ${solo.toExponential(1)} ${soloAt}; all: ${all.toExponential(1)} ${allAt}; cut ${clip.toExponential(1)}; discs ${discs}` });
    out.push({ name: `${c.id}: what broke off or was repainted is drawn from the table no more`, ok: A.batch.entries.length < n && A.batch.entries.every((e) => E.has(e) && !gone.has(e)), why: `${n} -> ${A.batch.entries.length}` }); out.push(check(d)); return out;
  } finally { Math.random = rnd; }
}
