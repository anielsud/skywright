// Node suite: the light, haze and sky of a frame in C++ (kern/air.h, src/airK.js) against the JavaScript they were ported from
// (tools/test/ref/air.js): what the core has after each frame of a day's changes (the hour, the weather, the tier's looks, climbing
// into space and back) is what the JavaScript would have sent; a frame where nothing changed sends nothing, one where only the camera moved
// or the clock ran only what reads them.
import * as THREE from 'three';
import { recorder, apart } from './node/records.mjs';
export const nodeSuite = { files: ['kern/air.h', 'kern/record.h', 'kern/game.cpp', 'src/airK.js', 'src/gfx/layers/liteFog.js', 'src/gfx/layers/frameGlobals.js', 'src/gfx/quality.js', 'tools/test/ref/air.js', 'tools/test/node/records.mjs', 'tools/test/airk.js'], headless: true };
export const cases = () => [{ id: 'frames', cost: 2 }];

export async function runCase() {
  const out = [], ok = (name, good, why = '') => out.push({ name, ok: !!good, why: String(why) });
  const { air, wbK } = await import('../../src/airK.js'), R = await import('./ref/air.js'), { HAZE } = await import('../../src/gfx/layers/liteFog.js'), { DOME, PLANET_OF, MELT } = await import('../../src/gfx/layers/sky.js'), { SLOT } = await import('../../src/gfx/layers/frameGlobals.js');
  const { FOG, FOG_RING, LITE_SPACE, LEAN_U } = await import('../../src/shaders.js'), { PLANET } = await import('../../src/sky.js'), { MOON_U } = await import('../../src/moon.js'), Q = await import('../../src/gfx/quality.js'), { mulberry32 } = await import('../../src/noise.js');
  const rnd = mulberry32(5), r = (a, b) => a + rnd() * (b - a), dye = (c, m = 1) => c.setRGB(r(0, m), r(0, m), r(0, m)), dir = (v) => v.set(r(-1, 1), r(-1, 1), r(-1, 1)).normalize();
  const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(), hemi = new THREE.HemisphereLight(), U = Object.fromEntries(['stars', 'grey', 'uTime', 'space'].map((k) => [k, { value: 0 }])); Object.assign(U, { sunDir: { value: new THREE.Vector3() }, sunDisc: { value: new THREE.Color() }, greyCol: { value: new THREE.Color() }, space: PLANET.space });
  scene.add(sun, sun.target, hemi); scene.fog = new THREE.Fog(0xffffff, -1, 1); scene.fog.isFogLite = true;
  const W = { sun, hemi, lightDir: new THREE.Vector3(0, 1, 0), sunDir: new THREE.Vector3(), sunElev: 0.3, crowd: { on: false, t: 0 }, sky: { material: { uniforms: U } } }, F = { world: W }, cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 1e5), was = {};
  const keep = [Q.HDR, Q.LOOK, Q.SHADE, Q.GROUND_LOOK].map((o) => [o, { ...o }]), fog0 = Object.entries(FOG).map(([k, h]) => [h, h.value?.clone ? h.value.clone() : h.value]);
  const light = () => {
    dye(scene.fog.color); scene.fog.far = r(1e3, 1e5); FOG.fogLite.value = 1; FOG.fogSkyMix.value = rnd(); FOG.fogExt.value.set(r(0, 2), r(0, 2), r(0, 2)); FOG.fogEnd.value = r(1e4, 3e5); dye(FOG.fogSunColor.value, 2); dir(FOG.fogSunDir.value); FOG.fogFalloff.value = r(1e-4, 2e-3); FOG.fogBase.value = r(0, 200); FOG.fogLin.value = r(1e-5, 1e-3);
    for (const k in FOG_RING) dye(FOG_RING[k]); for (const k of ['a', 'b', 'k', 'p']) dye(LITE_SPACE[k]); LITE_SPACE.tau = r(0.05, 0.3); LITE_SPACE.alt = rnd() < 0.2 ? 0 : 20;
    dye(sun.color, 2); sun.intensity = r(0, 4); sun.visible = rnd() > 0.1; dir(W.lightDir); W.sunDir.copy(W.lightDir); W.sunElev = r(-0.3, 1); dye(hemi.color); dye(hemi.groundColor); hemi.intensity = r(0, 2);
    dye(FOG.envLiteHz.value); dye(FOG.envLiteZen.value); dye(FOG.envLiteGnd.value); FOG.envLiteK.value = rnd(); const S = LEAN_U.uLeanSky.value; if (S.isColor) dye(S); else S.set(rnd(), rnd(), rnd()); LEAN_U.uLeanK.value.set(rnd(), rnd(), rnd(), rnd());
    dir(U.sunDir.value); dye(U.sunDisc.value, 60); U.stars.value = rnd() < 0.5 ? 0 : rnd(); U.grey.value = rnd(); dye(U.greyCol.value); dir(MOON_U.moonDir.value); dir(MOON_U.moonLit.value); for (const k of ['moonCol', 'moonGlow', 'moonSky']) dye(MOON_U[k].value); MOON_U.moonR.value = r(0.001, 0.1);
    PLANET.cloudCov.value = rnd(); dye(PLANET.sunLight.value); dye(PLANET.planetAmb.value); for (let i = 0; i < 9; i++) PLANET.toEcef.value.elements[i] = r(-1, 1);
  };
  const tier = () => { const on = rnd() > 0.4; Object.assign(Q.HDR, { on, gain: rnd(), threshold: 4 }); Object.assign(Q.LOOK, { on, env: rnd(), k: rnd(), glass: rnd(), sheen: rnd() }); Object.assign(Q.SHADE, { on, fill: rnd() }); Object.assign(Q.GROUND_LOOK, { hemi: on ? 0.4 : 1, env: on ? 0.6 : 1 }); };
  const fly = (y) => { cam.position.set(r(-1e4, 1e4), y, r(-1e4, 1e4)); cam.rotation.set(r(-1, 1), r(-3, 3), r(-1, 1)); cam.fov = r(30, 80); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); const h = y; PLANET.space.value = FOG.fogSpace.value = Math.min(1, Math.max(0, (h - 6000) / 1e4)); PLANET.planetCam.value.set(cam.position.x / 1e3, 6360 + h / 1e3, cam.position.z / 1e3); PLANET.planetC.value = h * 12; PLANET.cloudOff.value.set(rnd(), rnd()); };
  try {
    const A = air(), g = recorder(), dome = A.look(g, 1, DOME), spc = A.look(g, 2, [...DOME, ...PLANET_OF]), sheet = A.look(g, 3, MELT), haze = A.look(g, 4, HAZE); let worst = 0, at = '', n = 0, idle = 0, clock = 0, ups = new Set(), first = true; const G = {};
    const frame = (n) => { const u = A.step(F, scene, cam, n); A.slots(g, first); first = false; A.send(g, u ? spc : dome); if (u > 1) A.send(g, sheet); A.send(g, haze); return u; };
    const cmp = (what, a, b) => { const d = apart(a, b.map(Math.fround)); if (d > worst) { worst = d; at = what; } };
    for (n = 0; n < 1500; n++) {
      if (n % 5 === 0) light(); if (n % 60 === 0) tier(); fly(n % 3 ? r(0, 5000) : r(0, 120000)); U.uTime.value = FOG.uTime.value = n / 30; W.crowd.on = n % 200 > 100; W.crowd.t = n / 7; sun.position.copy(W.lightDir).multiplyScalar(600);
      const u = frame(n); ups.add(u); scene.updateMatrixWorld(); R.setLiteFog(scene.fog.color, cam.position.y);
      const S = R.frameGlobals(F, scene, { toneMappingExposure: 1 }); for (const k in SLOT) { const q = S[SLOT[k]]; if (q) cmp('slot ' + k, g.slot.get(SLOT[k]), q); } cmp('white balance', wbK, R.wbK);
      const P = (mi, name, type, v) => { if (name === 'uTime' && !(U.stars.value > 0.002)) return; cmp(`${mi} ${name}`, g.of(mi, name), typeof v === 'number' ? [v] : Array.from(v)); };
      R.frame(P, u ? 2 : 1, U); P(u ? 2 : 1, 'clipFromDir', 'mat4', R.clipFromDir(cam)); if (u) R.space(P, 2); const m = R.melt(cam, PLANET.space.value > 0.001); if (!!m !== u > 1) { worst = 9; at = 'melt'; } if (m) { for (const k in m) P(3, k, '', m[k]); R.frame(P, 3, U); R.space(P, 3); }
      R.setLiteFogParams({ setParam: P }, 4, scene);
      if (n % 7 === 0) { const s = g.sends; A.n = -1; frame(n); idle += g.sends - s; }
      if (n % 11 === 0 && !u && !(U.stars.value > 0.002)) { const s = g.sends; U.uTime.value += 1; A.n = -1; frame(n); clock += g.sends - s; }
    }
    ok('the core has what the JavaScript sent', worst < 2e-6, `${worst.toExponential(1)} at most (${at}), ${n} frames`); ok('from the ground, from high up, and melting into the planet', ups.size === 3, [...ups]);
    ok('nothing changed: nothing sent', idle === 0, idle); ok('by day the running clock alone sends the dome nothing', clock === 0, clock);
    { light(); U.stars.value = 0; W.crowd.on = false; fly(500); frame(n++); const s = g.sends; cam.position.y += 1; cam.updateMatrixWorld(); frame(n++); const up = g.sends - s; cam.rotation.y += 0.1; cam.updateMatrixWorld(); const s2 = g.sends; frame(n++); ok('a camera that climbs sends its height term to the slots and to each haze; one that turns, the dome its clip matrix', up === 2 && g.sends - s2 === 1, `${up}, ${g.sends - s2}`); }
    for (const l of [dome, spc, sheet, haze]) A.free(l);
  } finally { for (const [o, v] of keep) Object.assign(o, v); for (const [h, v] of fog0) { if (h.value?.copy) h.value.copy(v); else h.value = v; } }
  return out;
}
