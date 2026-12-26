// Node suite: the light, haze and sky of a frame in C++ (kern/air.h, src/airK.js) against the JavaScript they were ported from
// (tools/test/ref/air.js): the slots the core has, and every number the sky's, clouds', water's and weather's materials read (AirOut), after each frame of a day's
// changes (the hour, the weather, the tier's looks, climbing into space and back) are what the JavaScript made; slots that didn't change aren't sent. What is drawn with them: airdraw.js.
import { show } from '../../src/showK.js';
import * as THREE from 'three';
import { recorder, apart } from './node/records.mjs';
export const nodeSuite = { files: ['kern/air.h', 'kern/record.h', 'kern/game.cpp', 'kern/weather.h', 'src/weatherK.js', 'src/airK.js', 'src/gfx/layers/frameGlobals.js', 'tools/test/ref/sky/weather.js', 'src/gfx/quality.js', 'tools/test/ref/air.js', 'tools/test/node/records.mjs', 'tools/test/airk.js'], headless: true };
export const cases = () => [{ id: 'frames', cost: 2 }];

export async function runCase() {
  const out = [], ok = (name, good, why = '') => out.push({ name, ok: !!good, why: String(why) });
  const { air, wbK } = await import('../../src/airK.js'), R = await import('./ref/air.js'), { SLOT } = await import('../../src/gfx/layers/frameGlobals.js');
  const { FOG, LEAN_U, PLANET, MOON_U } = await import('./ref/sky/weather.js'), { FOG_RING, LITE_SPACE } = R, { WeatherK } = await import('../../src/weatherK.js'), Q = await import('../../src/gfx/quality.js'), { mulberry32 } = await import('../../src/noise.js');
  const rnd = mulberry32(5), r = (a, b) => a + rnd() * (b - a), dye = (c, m = 1) => c.setRGB(r(0, m), r(0, m), r(0, m)), dir = (v) => v.set(r(-1, 1), r(-1, 1), r(-1, 1)).normalize();
  const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(), hemi = new THREE.HemisphereLight(), U = Object.fromEntries(['stars', 'grey', 'uTime', 'space'].map((k) => [k, { value: 0 }])); Object.assign(U, { sunDir: { value: new THREE.Vector3() }, sunDisc: { value: new THREE.Color() }, greyCol: { value: new THREE.Color() }, space: PLANET.space });
  scene.add(sun, sun.target, hemi); scene.fog = new THREE.Fog(0xffffff, -1, 1); scene.fog.isFogLite = true;
  const wx = new WeatherK(), W = { wx, sun, hemi, lightDir: new THREE.Vector3(0, 1, 0), sunDir: new THREE.Vector3(), sunElev: 0.3, crowd: { on: false, t: 0 }, sky: { u: U } }, F = { world: W }, cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 1e5), was = {};
  const keep = [Q.HDR, Q.LOOK, Q.SHADE, Q.GROUND_LOOK].map((o) => [o, { ...o }]), fog0 = Object.entries(FOG).map(([k, h]) => [h, h.value?.clone ? h.value.clone() : h.value]);
  const light = () => {
    dye(scene.fog.color); scene.fog.far = 1; FOG.fogLite.value = 1; FOG.fogSkyMix.value = rnd(); FOG.fogExt.value.set(r(0, 2), r(0, 2), r(0, 2)); FOG.fogEnd.value = r(1e4, 3e5); dye(FOG.fogSunColor.value, 2); dir(FOG.fogSunDir.value); FOG.fogFalloff.value = r(1e-4, 2e-3); FOG.fogBase.value = r(0, 200); FOG.fogLin.value = r(1e-5, 1e-3);
    for (const k in FOG_RING) dye(FOG_RING[k]); for (const k of ['a', 'b', 'k', 'p']) dye(LITE_SPACE[k]); LITE_SPACE.tau = r(0.05, 0.3); LITE_SPACE.alt = rnd() < 0.2 ? 0 : 20;
    dye(sun.color, 2); sun.intensity = r(0, 4); dir(W.lightDir); W.sunDir.copy(W.lightDir); W.sunElev = r(-0.3, 1); dye(hemi.color); dye(hemi.groundColor); hemi.intensity = r(0, 2);
    dye(FOG.envLiteHz.value); dye(FOG.envLiteZen.value); dye(FOG.envLiteGnd.value); FOG.envLiteK.value = rnd(); LEAN_U.uLeanSky.value.copy(hemi.color).multiplyScalar(hemi.intensity);
    U.sunDir.value.copy(W.sunDir); FOG.fogSunDir.value.copy(W.sunDir); dye(U.sunDisc.value, 60); U.stars.value = rnd() < 0.5 ? 0 : rnd(); U.grey.value = rnd(); dye(U.greyCol.value); dir(MOON_U.moonDir.value); dir(MOON_U.moonLit.value); for (const k of ['moonCol', 'moonGlow', 'moonSky']) dye(MOON_U[k].value);
    PLANET.cloudCov.value = rnd(); PLANET.sunLight.value.setRGB(1.06, 1.15, 1.3).multiplyScalar(2.2); PLANET.planetAmb.value.setRGB(0.12, 0.17, 0.26); /* (these two and the lean materials' share never change) */ for (let i = 0; i < 9; i++) PLANET.toEcef.value.elements[i] = r(-1, 1);
  };
  // the same put in the World's weather
  const tell = () => { const c = (q) => [q.r, q.g, q.b], v = (q) => [q.x, q.y, q.z]; wx.set({ fogNow: c(scene.fog.color), mixNow: FOG.fogSkyMix.value, ext: v(FOG.fogExt.value), fogEnd: FOG.fogEnd.value, glow: c(FOG.fogSunColor.value), sunDir: v(W.sunDir), sunElev: W.sunElev, falloff: FOG.fogFalloff.value, floor: FOG.fogBase.value, densNow: FOG.fogLin.value, up: FOG.fogSpace.value,
    sunCol: c(sun.color), sunI: sun.intensity, lightDir: v(W.lightDir), hemiCol: c(hemi.color), hemiGnd: c(hemi.groundColor), hemiI: hemi.intensity, horizon: c(FOG.envLiteHz.value), zenith: c(FOG.envLiteZen.value), envGnd: c(FOG.envLiteGnd.value), envK: FOG.envLiteK.value, discNow: c(U.sunDisc.value), starsNow: U.stars.value, grey: U.grey.value, fogC: c(U.greyCol.value), space: PLANET.space.value,
    moonDir: v(MOON_U.moonDir.value), moonLit: v(MOON_U.moonLit.value), moonNow: c(MOON_U.moonCol.value), moonGlow: c(MOON_U.moonGlow.value), moonSky: c(MOON_U.moonSky.value), cloudCov: PLANET.cloudCov.value, t: U.uTime.value, planetCam: v(PLANET.planetCam.value), planetC: PLANET.planetC.value, offX: PLANET.cloudOff.value.x, offZ: PLANET.cloudOff.value.y }); wx.globe(PLANET.toEcef.value); };
  const tier = () => { const on = rnd() > 0.4; Object.assign(Q.HDR, { on, gain: rnd(), threshold: 4 }); Object.assign(Q.LOOK, { on, env: rnd(), k: rnd(), glass: rnd(), sheen: rnd() }); Object.assign(Q.SHADE, { on, fill: rnd() }); Object.assign(Q.GROUND_LOOK, { hemi: on ? 0.4 : 1, env: on ? 0.6 : 1 }); };
  const fly = (y) => { cam.position.set(r(-1e4, 1e4), y, r(-1e4, 1e4)); cam.rotation.set(r(-1, 1), r(-3, 3), r(-1, 1)); cam.fov = r(30, 80); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); const h = y; PLANET.space.value = FOG.fogSpace.value = Math.min(1, Math.max(0, (h - 6000) / 1e4)); PLANET.planetCam.value.set(cam.position.x / 1e3, 6360 + h / 1e3, cam.position.z / 1e3); PLANET.planetC.value = h * 12; PLANET.cloudOff.value.set(rnd(), rnd()); };
  try {
    const A = air(), g = recorder(), ring = A.ins.get('ringA')[0], ring0 = Array.from(A.heap.I.subarray(ring, ring + 29)); let worst = 0, at = '', n = 0, idle = 0, ups = new Set(), first = true; const read = new Set();
    const frame = (n) => { let k = ring; for (const o of [FOG_RING, LITE_SPACE]) for (const c of Object.values(o)) if (c.isColor) { A.heap.I.set([c.r, c.g, c.b], k); k += 3; } A.heap.I.set([LITE_SPACE.tau, LITE_SPACE.alt], k); /* (as kern/skies.h SkyTable puts them) */ tell(); A.step(F, scene, cam, n); A.slots({ id: 'slots' }, first); show().frame(g, { camera: cam }); first = false; return A.line.out[0]; };
    const cmp = (what, a, b) => { const d = apart(a, b.map(Math.fround)); if (d > worst) { worst = d; at = what; } };
    for (n = 0; n < 1500; n++) {
      if (n % 5 === 0) light(); if (n % 60 === 0) tier(); fly(n % 3 ? r(0, 5000) : r(0, 120000)); U.uTime.value = FOG.uTime.value = n / 30; W.crowd.on = n % 200 > 100; W.crowd.t = n / 7; sun.position.copy(W.lightDir).multiplyScalar(600);
      const u = frame(n); ups.add(u); scene.updateMatrixWorld(); R.setLiteFog(scene.fog.color, cam.position.y);
      const S = R.frameGlobals(F, scene, { toneMappingExposure: 1 }); for (const k in SLOT) { const q = S[SLOT[k]]; if (q) cmp('slot ' + k, g.slot.get(SLOT[k]), q); } cmp('white balance', wbK, R.wbK);
      const P = (cells, name, type, v) => { if (name === 'uTime' && !(U.stars.value > 0.002)) return; const c = cells[name] || name; read.add(c); cmp(c, A.cell(c), typeof v === 'number' ? [v] : Array.from(v)); }, SKY = { fogLSF: 'skyLSF', clipFromDir: 'clip' };
      R.frame(P, SKY, U); P(SKY, 'clipFromDir', 'mat4', R.clipFromDir(cam)); if (u) R.space(P, SKY); const m = R.melt(cam, PLANET.space.value > 0.001); if (!!m !== u > 1) { worst = 9; at = 'melt'; } if (m) for (const k in m) P({ clipFromDir: 'meltClip', scale: 'meltScale' }, k, '', m[k]);
      R.setLiteFogParams({ setParam: P }, {}, scene); P({}, 'sea', '', FOG.uTime.value);
      if (n % 7 === 0) { const s = g.sends; A.n = -1; frame(n); idle += g.sends - s; }
    }
    const never = [...A.outs.keys()].filter((k) => k !== 'slots' && !read.has(k)); ok('every number is one the JavaScript made', !never.length, never.join()); ok('the core has what the JavaScript sent', worst < 2e-6, `${worst.toExponential(1)} at most (${at}), ${n} frames`); ok('from the ground, from high up, and melting into the planet', ups.size === 3, [...ups]);
    ok('nothing changed: nothing sent', idle === 0, idle);
    { light(); W.crowd.on = false; fly(500); frame(n++); const s = g.sends; cam.position.y += 1; cam.updateMatrixWorld(); frame(n++); const up = g.sends - s; cam.rotation.y += 0.1; cam.updateMatrixWorld(); const s2 = g.sends; frame(n++); ok('a camera that climbs sends the slots its height; one that turns, nothing', up === 1 && g.sends === s2, `${up}, ${g.sends - s2}`); }
    A.heap.I.set(ring0, ring); wx.let();
  } finally { for (const [o, v] of keep) Object.assign(o, v); for (const [h, v] of fog0) { if (h.value?.copy) h.value.copy(v); else h.value = v; } }
  return out;
}
