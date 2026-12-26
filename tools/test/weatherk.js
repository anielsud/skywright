// Node suite: the World's weather (kern/weather.h, src/weatherK.js) as a flight has it: rain, snow and thunder when they're
// due, the lights on at night, thermals that lift, and the weather's memory given back when the World goes.
import { BOLT } from '../../src/weatherK.js';
import * as THREE from 'three';
import { nodeWorld } from './node/world.mjs';
export const nodeSuite = { files: ['kern/weather.h', 'kern/clouds.h', 'kern/air.h', 'kern/skies.h', 'kern/game.cpp', 'src/weatherK.js', 'src/world.js', 'tools/test/weatherk.js'], headless: true };
export const cases = () => [{ id: 'islands low', place: 'islands', tier: 'low', cost: 5 }];

export async function runCase({ id, place, tier }) {
  const out = [], ok = (name, good, why = '') => out.push({ name: `${id}: ${name}`, ok: !!good, why: String(why) });
  const lazy = globalThis.SKY_LAYOUT_LAZY; let W; globalThis.SKY_LAYOUT_LAZY = false; try { W = (await nodeWorld(place, tier)).world; } finally { if (lazy === undefined) delete globalThis.SKY_LAYOUT_LAZY; else globalThis.SKY_LAYOUT_LAZY = lazy; }
  W.bakeShadows = () => {};
  const cam = new THREE.PerspectiveCamera(), vel = new THREE.Vector3(40, 0, 0); cam.position.set(300, W.loc.cloudBase * 0.3, 200);
  const fly = (weather, hour, secs) => { W.setWeather(weather); W.setTime(hour); const thunder = [], X = W.wx, own = X.frame; /* (a flash is told by the frame, how loud and when it is heard is by it: kern/run.h sounds it) */ X.frame = function (...a) { const told = own.apply(this, a); if (told & BOLT) thunder.push({ delay: this.heap[this.at('boltIn', 1)], power: this.heap[this.at('boltPower', 1)] }); return told; }; try { for (let i = 0; i < secs * 10; i++) W.update(0.1, cam, vel); } finally { delete X.frame; } return { rain: !!W.rain.visible, snow: !!W.snow.visible, thunder, sun: W.sun.intensity }; };
  const clear = fly('clear', 12, 2), storm = fly('storm', 12, 90), snow = fly('snow', 12, 2), night = fly('clear', 1, 2);
  ok('clear skies: no rain, snow or thunder', !clear.rain && !clear.snow && !clear.thunder.length);
  ok('a storm rains and thunders', storm.rain && !storm.snow && storm.thunder.length > 0 && storm.thunder.every((e) => e.delay >= 0 && e.power > 0), `${storm.thunder.length} bolts in a minute and a half`);
  ok('snow snows', snow.snow && !snow.rain);
  ok('the night is darker than the day', night.sun < clear.sun * 0.5, `${night.sun.toFixed(2)} by night, ${clear.sun.toFixed(2)} by day`);
  fly('clear', 13, 1); const T = W.wx.thermals.slice(); let lift = 0; for (let i = 0; i < T.length; i += 5) { const y = (W.sampleGrid(T[i], T[i + 1]) + T[i + 3]) / 2; if (W.windAt(new THREE.Vector3(T[i], y, T[i + 1])).y > 1) lift++; }
  ok('the thermals lift', T.length >= 25 && lift > T.length / 10 && [...T].every(Number.isFinite), `${lift} of ${T.length / 5}`);
  W.dispose(); ok("the weather's memory given back with the World", W.wx.p === 0 && Number.isFinite(W.sun.intensity) && W.wx.thermals.length === 0);
  return out;
}
