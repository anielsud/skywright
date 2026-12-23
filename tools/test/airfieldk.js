// Node suite: the airfield's moving things in C++ (kern/airfield.h, src/airfieldK.js) against the JavaScript they were ported from
// (tools/test/ref/airfield.js): the radar and the windsock turned the same, the beacon, the PAPI and the rabbit lit the same, the same
// forms of the terminal area drawn, along flights round, over and away from the field; and nothing sent while nothing changes.
import * as THREE from 'three';
import { AirfieldK, NEAR, PARKED, MID, FAR, NEVER } from '../../src/airfieldK.js';
import { ALS } from '../../src/airportKit.js';
import { FieldRef } from './ref/airfield.js';
import { recorder, apart } from './node/records.mjs';
export const nodeSuite = { files: ['kern/airfield.h', 'kern/record.h', 'kern/game.cpp', 'src/airfieldK.js', 'src/farLod.js', 'tools/test/ref/airfield.js', 'tools/test/node/records.mjs', 'tools/test/airfieldk.js'], headless: true };
export const cases = () => [{ id: 'one runway', across: 1, cost: 1 }, { id: 'two runways', across: 2, cost: 1 }];

export async function runCase(c) {
  const out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: String(why) }), V = (...a) => new THREE.Vector3(...a);
  const at = { radar: V(320, 34, -60), sock: V(-45, 12, 600), papi: V(-47.5, 4, 600), area: V(270, 14, 0), areaDist: 2500, park: V(180, 5, 20), parkDist: 800, across: c.across };
  const W = { t: 0, radar: { position: at.radar }, sock: { position: at.sock }, papiAt: at.papi, airportLOD: { centre: at.area, dist: at.areaDist }, rabbit: { geometry: { attributes: { position: { count: ALS.rows * c.across } } } }, windBase: V(4, 0, 3), gust: V() };
  const g = recorder(), K = AirfieldK.of(W), R = new FieldRef(at), cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 1e5), bad = [], forms = new Set(), whites = new Set(), rows = new Set(); let worst = 0, dark = 0, far = 0, idle = 0;
  K.park({ centre: at.park, dist: at.parkDist }); [[21, NEAR], [22, PARKED], [23, MID], [24, FAR], [25, NEVER]].forEach(([d, f]) => K.add(d, f)); const pid = g.paramIds(5, ['diffuse'])[0];
  for (const [d, o] of [[1, R.radar], [2, R.sock]]) { o.updateMatrix(); g.xform.set(d, o.matrix.elements.slice()); } /* (as the layer makes them) */
  const frame = (on = true, again = false) => { K.area(g, cam, on, again); K.radar(g, 1, cam); K.sock(g, 2, cam); K.beacon(g, 5, pid); K.papi(g, 3, cam); K.rabbit(g, 4, on, again); }, at_ = (f) => Math.abs(((f % 2000) - 1000) / 1000);
  for (let f = 0; f < 6000; f++) {
    W.t = R.t = f / 30; W.gust.set(Math.sin(f / 40) * 6, 0, Math.cos(f / 25) * 9); if (f % 500 < 20) { W.gust.set(-4, 0, -3); } R.wind.copy(W.windBase).add(W.gust); const far_ = at_(f) * (f < 3000 ? 4200 : 9000), a = f / 300;
    cam.position.set(270 + Math.sin(a) * far_, 6 + far_ * (0.02 + 0.05 * (1 + Math.sin(f / 170))), 600 + Math.cos(a) * far_); cam.fov = f % 900 > 600 ? 30 : 60; R.update(cam); frame();
    const p = cam.position, k = cam.fov / 60; for (const [d, o, w] of [[1, R.radar, at.radar], [2, R.sock, at.sock]]) if (p.distanceTo(w) * k < 5999) { o.updateMatrix(); const e = apart(g.xform.get(d), o.matrix.elements); if (e > worst) worst = e; } else far++;
    const n = (g.range.get(3)[0] / 4) | 0; whites.add(n); if (R.white.join() !== [0, 1, 2, 3].map((i) => +(i < n)).join()) bad.push(`PAPI at ${f}: ${R.white}, now ${n} white`);
    if (apart(g.of(5, 'diffuse'), [...R.beacon.toArray(), 1]) > 1e-6) bad.push(`beacon at ${f}`);
    /* (the points of the row drawn: row s of each runway, as airport.js orders their index) */
    const lit = new Set(); if (g.shown.get(4)) { const [s, m] = g.range.get(4); rows.add(s / c.across); for (let i = 0; i < m; i++) lit.add(i * ALS.rows + s / c.across); } else dark++; if (R.rabbit.some((v, i) => (v > 0) !== lit.has(i))) bad.push(`rabbit at ${f}`);
    const form = R.area.isFar ? FAR : NEAR | (R.park.isFar ? MID : PARKED); forms.add(form); [[21, NEAR], [22, PARKED], [23, MID], [24, FAR], [25, NEVER]].forEach(([d, b]) => { if (g.shown.get(d) !== !!(form & b)) bad.push(`form ${b} at ${f}`); });
    if (f % 9 === 0) { const s = g.sends; frame(); idle += g.sends - s; }
  }
  ok('the radar and the windsock turned the same', worst < 2e-6 && far > 100, `${worst.toExponential(1)}, ${far} times too far off to see it`); ok('the beacon, the PAPI, the rabbit and the forms the same', !bad.length && whites.size === 5 && rows.size === ALS.rows && dark > 100 && forms.size === 3, bad[0] || `${whites.size} counts of white, ${rows.size} rows, ${forms.size} forms`); ok('nothing changed: nothing sent', idle === 0, idle);
  { frame(false); ok('hidden: every form and the rabbit', [21, 22, 23, 24, 4].every((d) => !g.shown.get(d))); for (const d of [21, 22, 23, 24, 25, 4]) g.shown.set(d, true); frame(true, true); const n = [21, 22, 23, 24, 25].filter((d) => g.shown.get(d)).length; ok('shown again: only what is drawn', n === 1 || n === 2, n); }
  K.release(); return out;
}
