// Node suite: the World's weather (kern/weather.h, src/weatherK.js) as a flight has it: rain, snow and thunder when they're
// due, the lights on at night, thermals that lift, and the weather's memory given back when the World goes.
import { BOLT } from '../../src/weatherK.js';
import * as THREE from 'three';
import { nodeWorld } from './node/world.mjs';
import { readFileSync } from 'node:fs';
import { air } from '../../src/airK.js';
import { show } from '../../src/showK.js';
import { GROUND_LOOK } from '../../src/gfx/quality.js';
export const nodeSuite = { files: ['kern/weather.h', 'kern/clouds.h', 'kern/air.h', 'kern/skies.h', 'kern/game.cpp', 'src/weatherK.js', 'src/airK.js', 'src/world.js', 'gfx/materials/include/output.glsl', 'gfx/materials/include/fog_vertex.glsl', 'tools/test/weatherk.js'], headless: true };
export const cases = () => [{ id: 'islands low', place: 'islands', tier: 'low', cost: 5 }];

export async function runCase({ id, place, tier }) {
  const out = [], ok = (name, good, why = '') => out.push({ name: `${id}: ${name}`, ok: !!good, why: String(why) });
  const { world: W } = await nodeWorld(place, tier);
  W.bakeShadows = () => {};
  const cam = new THREE.PerspectiveCamera(), vel = new THREE.Vector3(40, 0, 0); cam.position.set(300, W.loc.cloudBase * 0.3, 200);
  const fly = (weather, hour, secs) => { W.setWeather(weather); W.setTime(hour); const thunder = [], X = W.wx, own = X.frame; /* (a flash is told by the frame, how loud and when it is heard is by it: kern/run.h sounds it) */ X.frame = function (...a) { const told = own.apply(this, a); if (told & BOLT) thunder.push({ delay: this.heap[this.at('boltIn', 1)], power: this.heap[this.at('boltPower', 1)] }); return told; }; try { for (let i = 0; i < secs * 10; i++) W.update(0.1, cam, vel); } finally { delete X.frame; } return { rain: !!W.rain.visible, snow: !!W.snow.visible, thunder, sun: W.sun.intensity }; };
  const clear = fly('clear', 12, 2), storm = fly('storm', 12, 90), snow = fly('snow', 12, 2), night = fly('clear', 1, 2);
  ok('clear skies: no rain, snow or thunder', !clear.rain && !clear.snow && !clear.thunder.length);
  ok('a storm rains and thunders', storm.rain && !storm.snow && storm.thunder.length > 0 && storm.thunder.every((e) => e.delay >= 0 && e.power > 0), `${storm.thunder.length} bolts in a minute and a half`);
  ok('snow snows', snow.snow && !snow.rain);
  ok('the night is darker than the day', night.sun < clear.sun * 0.5, `${night.sun.toFixed(2)} by night, ${clear.sun.toFixed(2)} by day`);
  fly('clear', 13, 1); const T = W.wx.thermals.slice(); let lift = 0; for (let i = 0; i < T.length; i += 5) { const y = (W.sampleGrid(T[i], T[i + 1]) + T[i + 3]) / 2; if (W.windAt(new THREE.Vector3(T[i], y, T[i + 1])).y > 1) lift++; }
  { const wet = (w) => { fly(w, 12, 1); return W.wx.E.wxWet(W.wx.p); }; const L = ['clear', 'rain', 'storm', 'snow', 'overcast'].map(wet); ok('the roads are wet in rain and storms only', L.join() === '0,1,1,0,0', L.join()); }
  ok('the thermals lift', T.length >= 25 && lift > T.length / 10 && [...T].every(Number.isFinite), `${lift} of ${T.length / 5}`);
  /* the film grade (#874): the materials grade their own colours (output.glsl filmGrade), the haze put over them is graded in kern/air.h: the same sums, taken from the shader's own text */
  const [, P, body] = readFileSync(new URL('../../gfx/materials/include/output.glsl', import.meta.url), 'utf8').match(/FILM_P = ([\d.]+);\s*vec3 filmGrade\(vec3 c\) \{([^}]*)\}/), [lum, tint, add] = [...body.matchAll(/vec3\(([^)]*)\)/g)].map((m) => m[1].split(',').map(Number)).filter((v) => v.length === 3);
  const grade = (c, g) => { const y = c[0] * lum[0] + c[1] * lum[1] + c[2] * lum[2]; return c.map((v, i) => { const q = v + (v - y) * g[1]; return q + (q - P) * (g[0] + g[2] * tint[i]) + g[2] * add[i]; }); };
  const cam2 = new THREE.PerspectiveCamera(), was = GROUND_LOOK.film, F = { world: W }; let frame = 1e6; const seen = (film) => { GROUND_LOOK.film = film; air().step(F, null, cam2, frame++); show().frame({ bytes() {}, tape() {} }); return ['fogLA', 'fogLB', 'fogLZ'].map((n) => [...air().cell(n)]).concat([[...air().cell('slots')].slice(8, 11)]); };
  const film = []; for (const [w, h] of [['clear', 13], ['clear', 18], ['storm', 13], ['clear', 1]]) { fly(w, h, 1); const [a0, b0, z0, g0] = seen(0), [a1, b1, z1, g] = seen(1), off = Math.max(...grade(a0, g).map((v, i) => Math.abs(v - a1[i])), ...grade(z0, g).map((v, i) => Math.abs(v - z1[i])), ...grade(a0.map((v, i) => v + b0[i]), g).map((v, i) => Math.abs(v - a1[i] - b1[i]))); film.push({ g, off, none: g0.every((v) => v === 0) }); }
  GROUND_LOOK.film = was; ok('the haze is graded as the materials grade what is under it; none without the film look', film.every((f) => f.none && f.g[0] > 0 && f.off < 1e-5), JSON.stringify(film)); ok('by day the film look is stronger than by night', film[0].g[0] > film[3].g[0] && film[0].g[2] > film[3].g[2], JSON.stringify(film));
  /* under water (#871): one colour whichever way one looks, the sky and the haze the same on the screen, no clouds; darker the deeper and by night; as before once out of it */
  { const under = (h, m) => { fly('clear', h, 1); W.wx.E.wxUnder(W.wx.p, m); W.wx.frame(0.01, W.t, cam.position, vel); seen(0); const c = (n) => [...air().cell(n)]; const o = { A: c('fogLA'), Z: c('fogLZ'), B: [...c('fogLB'), ...c('fogLC'), ...c('fogLP'), ...c('fogLGlow')], all: c('grey')[0], sky: c('greyCol'), dens: c('fogLH')[2], cloud: W.wx.heap[W.wx.at('cloudK', 1)] }; W.wx.E.wxUnder(W.wx.p, 0); return o; }, sum = (v) => v.reduce((a, b) => a + b, 0);
    const stand = W.renderer; W.renderer = { toneMappingExposure: 1, setClearColor() {} }; /* (the stand-in for a renderer has no number there) */
    const [dry, two, ten, dark] = [[13, 0], [13, 2], [13, 10], [1, 2]].map((q) => under(...q)), again = under(13, 0), why = JSON.stringify({ dry, two, ten, dark }); W.renderer = stand;
    ok('under water all is its colour, up too, and there are no clouds', two.all === 1 && two.cloud === 0 && two.A.join() === two.Z.join() && two.B.every((v) => v === 0) && two.dens > 0.05 && two.A[2] > 2 * two.A[0] && two.A.every((v, i) => v > two.sky[i]), why); ok('darker the deeper, and by night', sum(ten.A) < sum(two.A) && sum(dark.A) < sum(ten.A), why); ok('and out of it all is as it was', dry.dens < 0.01 && dry.all < 1 && dry.cloud > 0.9 && JSON.stringify(again) === JSON.stringify(dry), why); }
  /* the haze (#874): it builds with distance in clear air (fogMode w: off where the murk starts at the eye), each kind of weather thicker than the one before it, and by the sun it goes to a bright sky's colour, never past it */
  const hazeOf = (w, h) => { fly(w, h, 1); seen(0); const c = (n) => [...air().cell(n)], [A, B, C, P, G] = ['fogLA', 'fogLB', 'fogLC', 'fogLP', 'fogLGlow'].map(c), dens = c('fogLH')[2], over = c('fogMode')[3]; return { over, slot: c('slots')[47], near: dens * 200 * (200 / (200 + over)), far: dens * 10000 * (10000 / (10000 + over)), glow: G, sunward: A.map((v, i) => v + B[i] + C[i] + P[i] + G[i]) }; };
  const [noon, cumulus, grey, murk, low, dark] = [['clear', 13], ['cloudy', 13], ['overcast', 13], ['fog', 13], ['clear', 17.5], ['clear', 1]].map((q) => hazeOf(...q)), Z = JSON.stringify({ noon, cumulus, grey, murk, low, dark });
  ok('the haze builds with distance in clear air, and starts at the eye in cloud and fog; the shaders are told', noon.over > 0 && cumulus.over > 0 && grey.over === 0 && murk.over === 0 && noon.slot === noon.over && /dist \/ \(dist \+ G_FOGMODE\.w\)/.test(readFileSync(new URL('../../gfx/materials/include/fog_vertex.glsl', import.meta.url), 'utf8')), Z);
  ok('clear air is clear close by and hazy far off', noon.near < 0.01 && noon.far > 0.6, Z); ok('clearer under a clear sky than under cumulus, clearest close by; fog is the thickest', noon.far < cumulus.far && cumulus.near < grey.near && grey.near < murk.near, Z);
  ok("the glow is strongest in the low sun, none at night, and never takes the haze past white", Math.max(...low.glow) > Math.max(...noon.glow) && Math.max(...dark.glow) < 0.02 && [noon, low].every((q) => q.sunward.every((v) => v <= 1.0001)), Z);
  /* (#1063: a valley the sun had left was black under a bright sky, and so was everything at sunset) */
  { W.setWeather('clear'); const X = W.wx, one = (k) => X.heap[X.at(k, 1)], land = (t) => { W.setTime(t); const a = X.at('hemiCol', 3), c = X.heap.slice(a, a + 3); return { sky: one('hemiI') * (c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722), leaf: one('leafSky') }; }, [day, low, set, dark] = [12, 17.5, 18, 21].map(land), Z = JSON.stringify([day, low, set, dark]);
    ok('the land keeps the light of the sky while the sky has it, and is dark by night', low.sky > day.sky * 0.9 && set.sky > day.sky * 0.35 && dark.sky < day.sky * 0.05, Z); ok('leaves pass the light of the sky on when the sun is low, not by day or night', day.leaf === 0 && low.leaf > 3 && set.leaf > 3 && dark.leaf === 0, Z); }
  W.dispose(); ok("the weather's memory given back with the World", W.wx.p === 0 && Number.isFinite(W.sun.intensity) && W.wx.thermals.length === 0);
  return out;
}
