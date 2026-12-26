// Node suite: the World's weather in C++ (kern/weather.h, src/weatherK.js) against the JavaScript it was ported from (ref/sky/weather.js), both beside one real World: every number of it,
// through the hours, the moon's ages, the kinds of weather, the frames of a flight, in the clouds, over them and up to space and back; the rain's and the snow's fall, the thermals, the
// wind at a point, how much of the sun is seen; a flight started again; the World gone while a layer still draws from it.
import { WorldK } from '../../src/worldK.js';
import * as THREE from 'three';
import { nodeWorld } from './node/world.mjs';
import { mulberry32 } from '../../src/noise.js';
import { RELIT, BOLT } from '../../src/weatherK.js';
export const nodeSuite = { files: ['kern/weather.h', 'kern/clouds.h', 'kern/air.h', 'kern/skies.h', 'kern/flight.h', 'kern/game.cpp', 'src/weatherK.js', 'src/world.js', 'src/globe.js', 'src/moon.js', 'src/placeLook.js', 'src/flightK.js', 'tools/test/ref/sky/weather.js', 'tools/test/ref/sky/cloudField.js', 'tools/test/weatherk.js'], headless: true };
export const cases = () => [['islands', 'low'], ['lauterbrunnen', 'medium'], ['canyon', 'high']].map(([place, tier]) => ({ id: `${place} ${tier}`, place, tier, cost: 5 }));
export const runCase = (c) => beside(c);

// '' or the first number that differs. Colours and lengths to a part in a thousand million; what grows with the way flown (a sum) looser
const off = (a, b) => { let w = 0; for (let i = 0; i < b.length; i++) { const d = Math.abs(a[i] - b[i]); if (d !== 0) w = Math.max(w, d === d ? d / Math.max(1e-3, Math.abs(b[i])) : Infinity); } return a.length === b.length ? w : Infinity; };
async function beside({ place, tier }) {
  const out = [], ok = (name, good, why = '') => out.push({ name: `${place} ${tier}: ${name}`, ok: !!good, why: String(why).slice(0, 500) });
  const { weather, asWas, FOG, PLANET } = await import('./ref/sky/weather.js'), { EARTH } = await import('../../src/globe.js'), { WEATHER } = await import('../../src/world.js'), { ROAD_U } = await import('../../src/roadSurface.js');
  const lazy = globalThis.SKY_LAYOUT_LAZY; let W; globalThis.SKY_LAYOUT_LAZY = false; /* (its roads' chunks, each meshed here as it's asked for, aren't the weather's) */ try { W = (await nodeWorld(place, tier)).world; } finally { if (lazy === undefined) delete globalThis.SKY_LAYOUT_LAZY; else globalThis.SKY_LAYOUT_LAZY = lazy; }
  const R = mulberry32(77), r = (a, b) => a + R() * (b - a), wx = W.wx, day0 = EARTH.day, cam = new THREE.PerspectiveCamera(), vel = new THREE.Vector3(); W.setMoonAge(12); W.fogEnd = 90000;
  W.bakeShadows = () => {}; /* (the hills' shadows: not the weather's, and slow) */ const O = weather(W, 1234), NAMES = Object.keys(asWas(O)); let worst = 0, by = '', bad = '', n = 0, frames = 0; const saw = new Set(), clock = { t: W.t };
  const read = (k) => { const q = wx.heap, i = wx.at(k, asWas.w[k]); return q.subarray(i, i + asWas.w[k]); }; asWas.w = Object.fromEntries(Object.entries(asWas(O)).map(([k, v]) => [k, v.length]));
  const same = (what) => { n++; const was = asWas(O); for (const k in was) { asWas.w[k] ??= was[k].length; const w = off(read(k), was[k]); if (w > worst) { worst = w; by = k; } if (!(w < 1e-7) && !bad) bad = `${what}: ${k} ${[...read(k)]}, not ${was[k]}`; }
    const L = O.lamps, lamp = W.roadGroup?.userData.lampMat; if (!bad && (Math.abs(ROAD_U.rLamp.value - L.lampsOn) > 1e-9 || (W.lightsMat && W.lightsMat.opacity !== L.lights) || (W.windowMats && Math.abs(W.windowMats[0].emissiveIntensity - 3.5 * L.windows) > 1e-9) || (lamp && Math.abs(lamp.opacity - Math.max(L.lampsOn, W.W.dark > 0.6 ? 1 : 0)) > 1e-9) || Math.abs(W.scene.environmentIntensity - FOG.envLiteK.value) > 1e-9)) bad = `${what}: the lamps`; };
  // the same light, whatever the last frame was: asked before the next
  const lit = (what) => { O.envDirty = true; O.updateEnv(); same(what); };
  lit('as built');
  for (let h = 0; h < 24; h += 0.37) { W.setTime(h); lit(`${h} h`); } for (const a of [0, 3, 7.4, 11, 14.8, 20, 27]) { W.setMoonAge(a); for (const h of [1, 5.7, 18.3, 22]) { W.setTime(h); lit(`moon ${a}, ${h} h`); } }
  for (const w of Object.keys(WEATHER)) for (const h of [0.5, 5.8, 6.3, 12, 17.5, 19]) { W.setWeather(w); W.setTime(h); lit(`${w}, ${h} h`); }
  // the sky's colours read back from its table
  for (let i = 0; i < 6; i++) { const h = [r(0, 1.5), r(0, 1.5), r(0, 1.5)], z = [r(0, 1), r(0, 1), r(0, 1)]; wx.set({ horizon: h, zenith: z }); O.atmo.horizon.setRGB(...h); O.atmo.zenith.setRGB(...z); W.applyLighting(); O.applyLighting(); W.setTime(r(0, 24)); lit('read back'); }
  // frames. A frame of the weather's as World.update asks for it
  const told = [], was = []; let faded = 0, unlit = '';
  const frame = (dt) => { clock.t += dt; const k = wx.frame(dt, clock.t, cam.position, vel); if (k & BOLT) told.push([read1('boltIn'), read1('boltPower')]); if (k & RELIT) W.relit(); const ev = [], lit = O.flash; O.update(dt, cam, vel, ev); const over = O.flash === -2 && lit !== -2; faded += over; if (over !== ((k & RELIT) !== 0)) unlit ||= `at ${clock.t.toFixed(2)} s`; for (const e of ev) was.push([e.delay, e.power]); frames++; };
  const read1 = (k) => wx.heap[wx.at(k, 1)];
  const fly = (what, k, dt, step) => { for (let i = 0; i < k; i++) { step?.(i); frame(dt()); same(`${what}, frame ${i}`); } }, dts = () => (R() < 0.1 ? r(0.05, 0.1) : 1 / 60), base = W.loc.cloudBase;
  for (const w of Object.keys(WEATHER)) {
    W.setWeather(w); W.setTime(r(5, 20)); cam.position.set(r(-9000, 9000), base * 0.4, r(-9000, 9000)); vel.set(r(-90, 90), 0, r(-90, 90)); fly(w, 60, dts, () => cam.position.addScaledVector(vel, 0.3)); saw.add(`${w} ${W.rain.visible ? 'rain' : ''}${W.snow.visible ? 'snow' : ''}`);
    const c = O.clouds.list[0]; fly(w + ', up through the clouds', 60, dts, (i) => cam.position.set(c?.x || 0, base * 0.7 + i * 25, c?.z || 0));
  }
  W.setWeather('storm'); cam.position.set(300, base * 0.3, 200); fly('storm, for a minute', 700, () => 0.09); W.setTime(2); fly('and at night', 60, dts);
  for (const [w, h] of [['clear', 12], ['cloudy', 18.5], ['overcast', 9], ['storm', 22]]) { W.setWeather(w); W.setTime(h); EARTH.day = null; wx.set({ earth: 0 }); fly(`${w}, up to space`, 90, () => 1 / 20, (i) => { if (i === 30) { EARTH.day = {}; wx.set({ earth: 1 }); } cam.position.set(i * 900, 3500 + i * i * 14, -i * 400); if (i === 60) W.setTime(h + 0.6); }); fly(`${w}, and down`, 40, () => 1 / 20, (i) => (cam.position.y = 90000 - i * 2500)); cam.position.y = 900; fly(`${w}, back`, 3, () => 1 / 60); }
  ok('every number as it was', !bad, bad || `${n} times ${NAMES.length} of them, ${worst.toExponential(1)} apart at most (${by})`);
  ok('a flash over, the page told to light it all again', !unlit && faded > 3, unlit || `${faded} flashes`); ok('the thunder too', told.length > 5 && told.length === was.length && told.every((e, i) => off(e, was[i]) < 1e-9), `${told.length} bolts, not ${was.length}`); ok('it rained and snowed', saw.has('rain rain') && saw.has('snow snow') && saw.has('storm rain'), [...saw].join('; '));
  // the clouds and what hangs under them, the wind, the sun
  { let bw = '', bt = '', bs = '', bc = '', up = 0, seen = 0, hid = 0, th = 0, inC = 0;
    for (const w of ['clear', 'cloudy', 'storm', 'overcast']) for (const lv of [0, 2, 0]) {
      W.setWeather(w); W.setPerfLevel(lv); W.setTime(r(6.2, 17)); cam.position.set(r(-2e4, 2e4), 600, r(-2e4, 2e4)); for (let i = 0; i < 4; i++) frame(0.05); const T = W.wx.thermals, Q = O.thermals; th += Q.length; if (T.length !== Q.length * 5) bt ||= `${T.length / 5}, not ${Q.length}`; else Q.forEach((q, i) => { if (off(T.subarray(i * 5, i * 5 + 5), [q.x, q.z, q.r, q.top, q.strength]) > 1e-9) bt ||= `${w}, no. ${i}`; });
      for (let i = 0; i < 60; i++) { const q = i % 3 && Q.length ? Q[i % Q.length] : null, x = (q ? q.x : r(-9000, 9000)) + r(-400, 400), z = (q ? q.z : r(-9000, 9000)) + r(-400, 400), p = new THREE.Vector3(x, W.sampleGrid(x, z) + r(2, i % 2 ? 60 : 1500), z), a = W.windAt(p), b = O.windAt(p); if (q && b.y > 1) up++; if (off([a.x, a.y, a.z], [b.x, b.y, b.z]) > 1e-6) bw ||= `${w} at ${p.toArray()}: ${a.toArray()}, not ${b.toArray()}`; }
      for (let i = 0; i < 40; i++) { const c = O.clouds.list[i], x = r(-8000, 8000), z = r(-8000, 8000), p = { position: i % 4 && c ? new THREE.Vector3(c.x + r(-300, 300), r(base * 0.3, base * 1.2), c.z) : new THREE.Vector3(x, W.sampleGrid(x, z) + 3, z) }; if (i % 10 === 9) { W.setTime([5.2, 6.05, 18, 17.8][i >> 3 & 3]); } const a = WorldK.of(W).E.pcClear(W.wx.p, ...p.position.toArray(), W.half), b = O.sunVisibility(p); if (b > 0) seen++; else hid++; if (Math.abs(a - b) > 1e-6) bs ||= `${w} at ${p.position.toArray()}: ${a}, not ${b}`; }
    }
    ok('the thermals', !bt && th > 20, bt || th); ok('the wind at a point', !bw && up > 20, bw || up); ok('how much of the sun is seen', !bs && seen > 20 && hid > 20, bs || `${seen}, ${hid}`); }
  // from the start again
  W.wx.E.wxReset(W.wx.p, 99); O.reset(); O.rand = mulberry32(99); clock.t = 0; bad = ''; cam.position.set(0, 500, 0); W.setWeather('storm'); W.setTime(8); fly('again', 200, () => 0.08); ok('a flight started again', !bad, bad);
  // the World gone: a layer that holds the weather still draws from it, and what the page kept of it still reads
  { wx.hold(); const sun = W.sunDir, y = sun.y, I = W.sun.intensity; W.dispose(); ok('kept for a layer that holds it', wx.p > 0 && sun.y === y); wx.let(); ok('and its last numbers after', wx.p === 0 && sun.y === y && W.sun.intensity === I && wx.thermals.length === 0, `${sun.y}, ${y}`); wx.light(); }
  EARTH.day = day0; return out;
}
