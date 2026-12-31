// Node suite: the sky, clouds, water and weather drawn by C++ (kern/skies.h, kern/waters.h; src/gfx/layers/sky.js, clouds.js, space.js, precip.js, flare.js, water.js, falls.js) over one
// real World and a renderer made of maps (node/pagecore.mjs): through the day, the weathers, in the clouds, over them and up in space everything meant to be seen is shown, every number finite,
// a frame where nothing changed sends nothing, nothing is refused, a parked layer shows nothing, and nothing is left once dropped.
import * as THREE from 'three';
import { nodeWorld } from './node/world.mjs';
import { pageCore } from './node/pagecore.mjs';
import { paramsOf } from '../../src/gfx/matNames.js';
import { mulberry32 } from '../../src/noise.js';
export const nodeSuite = { files: ['kern/spill.h', 'src/waterways.js', 'kern/skies.h', 'kern/waters.h', 'kern/air.h', 'kern/pen.h', 'kern/record.h', 'kern/stage.h', 'kern/setup.h', 'kern/skypics.h', 'kern/outputs.h', 'src/airK.js', 'src/gfx/stageK.js', 'src/gfx/layers.js', 'tools/test/node/stage.mjs', 'tools/test/node/pagecore.mjs', 'src/globe.js', 'src/weatherK.js', 'kern/weather.h', 'kern/clouds.h', 'src/world.js', 'src/shaders.js', 'src/gfx/pen.js', ...['sky', 'clouds', 'space', 'precip', 'flare', 'water', 'falls', 'groundKit'].map((k) => `src/gfx/layers/${k}.js`), 'tools/test/tapecore.js', 'tools/test/airdraw.js'], headless: true };
export const cases = () => [{ id: 'islands high', place: 'islands', tier: 'high', cost: 6 }, { id: 'lauterbrunnen low', place: 'lauterbrunnen', tier: 'low', cost: 6 }];

const LAYERS = ['world.sky', 'world.water', 'world.streams.group', 'world.rain', 'world.snow', 'world.clouds.mesh', 'world.deck', 'world.space.sheet', 'world.falls.group', 'post.flare'];
// (the sky's table read back: made up, the same for the same question)
function readback(gfx, C) {
  const asked = new Map();
  gfx.readback = async (target, x, y, w, h) => { gfx.flush(); if (!C.target.has(target)) C.no(`read back from ${target}, which isn't there`); const k = asked.get(y) || 0; asked.set(y, k + 1); const r = mulberry32(y * 1000 + k), tint = [r(), r(), r()], data = new Float32Array(w * h * 4); for (let i = 0; i < data.length; i += 4) { const c = 0.5 + 0.5 * Math.cos((i / data.length) * 6.283 + k); for (let a = 0; a < 3; a++) data[i + a] = tint[a] * (0.4 + c * c) + r() * 0.02; data[i + 3] = 0.3 + 0.4 * r(); } return { data }; };
}

export async function runCase({ place, tier }) {
  const out = [], ok = (name, good, why = '') => out.push({ name: `${place} ${tier}: ${name}`, ok: !!good, why: String(why).slice(0, 600) });
  const Q = await import('../../src/gfx/quality.js'), { MOON } = await import('../../src/moon.js'), { EARTH } = await import('../../src/globe.js'), { layerDefs } = await import('../../src/gfx/layers.js');
  for (const m of ['sky', 'water', 'falls', 'precip', 'clouds', 'space', 'flare']) await import(`../../src/gfx/layers/${m}.js`);
  const rnd = Math.random, moon0 = MOON.face, earth0 = [EARTH.day, EARTH.lights]; MOON.face = EARTH.day = EARTH.lights = null; Math.random = mulberry32(3);
  const { world: W } = await nodeWorld(place, tier);
  try {
    W.renderer = { domElement: { width: 1280, height: 720 }, getDrawingBufferSize: (v) => v.set(1280, 720), setClearColor() {} }; W.snow.map = { image: { key: 'glow', width: 64, height: 64 } };
    const P = await pageCore({ 'pictures/glow.webp': { key: 'glow', width: 64, height: 64 } }); readback(P.gfx, P.C);
    const C = P.C, cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 4e5), vel = new THREE.Vector3(), layers = [], seen = new Set(); W.setWeather('clear');
    const now = new Map(layerDefs().map((d) => [d.id, d]));
    for (const id of LAYERS) layers.push(await P.layer(now.get(id), { world: W, scene: W.scene }));
    const look = { grade: { uniforms: { sunUV: { value: new THREE.Vector2(0.4, 0.6) }, sunVis: { value: 0.7 }, sunTint: { value: new THREE.Color(1, 0.8, 0.5) }, aspect: { value: 1.78 }, film: { value: 0.2 } } } };
    let n = 0, idle = '', odd = '';
    const draw = async () => { n++; cam.updateMatrixWorld(); const q = { camera: cam, n, globals: { look } }; let sent = 0; for (const l of layers) sent += l.frame(q); await new Promise((r) => setImmediate(r)); return sent; };
    const shown = () => C.shown().filter((d) => !(d.bits & 192));
    const scene = async (name) => {
      for (let i = 0; i < 3; i++) { W.update(1 / 30, cam, vel, []); await draw(); await draw(); }
      await draw(); if (await draw()) idle ||= name; /* (the World standing still) */
      for (const d of shown()) { seen.add(d.name); const I = C.mi.get(d.mi), bad = [...d.m].some((v) => !Number.isFinite(v)) || paramsOf(d.name).some(([, id]) => [...(I.par[id] || [])].some((v) => !Number.isFinite(v))); if (bad) odd ||= `${name}: ${d.name}`; }
    };
    const at = (x, y, z, pitch = 0, yaw = 0) => { cam.position.set(x, y, z); cam.rotation.set(pitch, yaw, 0, 'YXZ'); };
    const base = W.loc.cloudBase;
    at(100, W.waterLevel + 60, 200); W.update(1 / 30, cam, vel, []); for (let i = 0; i < 20; i++) await draw(); /* (the waves are worked out a few moments a frame: swell.h) */ await scene('noon by the water');
    W.setTime(19.2); vel.set(40, 2, -30); at(2500, 900, -3100, -0.2, 1.2); await scene('dusk'); W.setTime(23.5); await scene('night');
    for (const [w, t] of [['overcast', 10], ['rain', 16], ['snow', 9]]) { W.setWeather(w); W.setTime(t); at(300 + t * 50, base - 700, -500, 0, t); await scene(w); at(400, base + 60, -700, -0.1, 1); await scene(w + ' in the cloud'); at(500, base + 1500, 900, -0.5, 2); await scene(w + ' from above'); }
    for (const [k, key, side] of [['day', 'day', 256], ['lights', 'lights', 128]]) { const t = new THREE.Texture({ key, complete: true, width: side, height: side, naturalWidth: side, naturalHeight: side }); t.version = 1; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; if (k === 'day') t.colorSpace = THREE.SRGBColorSpace; EARTH[k] = t; } /* (the Earth's pictures, as globe.js has them) */
    W.setWeather('cloudy'); W.setTime(11); at(800, 40000, -900, -0.7, 0.4); await scene('in space');
    W.setWeather('clear'); W.setTime(12); at(0, 700, 0); await scene('down again');
    const need = ['sky_low', 'sky_low_space', 'cloud_low', 'deck_low', 'cloudsea_low', 'precip_low_rain', 'precip_low_snow', ...(Q.postCfg(tier) ? ['flare_low'] : []), ...(W.streams ? ['stream_low'] : []), ...(W.falls ? ['fall_low', 'fall_low_mist'] : [])].filter((k) => !seen.has(k));
    ok('all of it was seen', !need.length, `${need.join()} not among ${[...seen].join()}`);
    ok('every number it is drawn with finite', !odd, odd); ok('nothing changed: nothing sent', !idle, idle);
    W.setWeather('rain'); await scene('rain, before a break'); for (const l of layers) l.park(true); ok('parked: nothing shown', !shown().length, shown().length); await draw(); ok('nor drawn while parked', !shown().length, shown().length); for (const l of layers) l.park(false); await scene('back from a break'); ok('shown again after it', shown().length > 3, shown().length);
    { /* (#955: it stayed white: a rainy night's sky was nearly white over a black city) */
      const id = paramsOf('deck_low').find(([k]) => k === 'fogColor')[1], wx = W.wx; let off = 0, n = 0; const tops = [];
      for (const t of [12, 23]) { W.setTime(t); at(900, base - 700, 0); await scene('rain at ' + t); const own = [0, 1, 2].map((k) => wx.heap[wx.at('fogNow', 3) + k]); tops.push(Math.max(...own)); for (const d of shown()) if (d.name === 'deck_low') { n++; [...C.mi.get(d.mi).par[id]].forEach((v, k) => { off = Math.max(off, Math.abs(v - own[k])); }); } }
      ok('the overcast fades into the hour\u2019s own haze', n >= 2 && off < 1e-5 && tops[1] < tops[0], `${n} decks, ${off} off, noon ${tops[0]}, night ${tops[1]}`);
    }
    ok('nothing refused', !C.bad.length, C.bad.join('; '));
    for (const l of layers) l.end(); await new Promise((r) => setTimeout(r, 5)); P.gfx.flush(); ok('dropped: nothing left', !C.left().filter((k) => k !== 'view 0').length && !C.bad.length, C.left().slice(0, 9).join() + ' ' + C.bad.join('; '));
    W.dispose();
  } finally { Math.random = rnd; MOON.face = moon0; [EARTH.day, EARTH.lights] = earth0; }
  return out;
}
