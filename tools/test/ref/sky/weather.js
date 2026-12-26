// The World's weather as it was in JavaScript (src/world.js applyLighting, groundWB, updateEnv, update, updatePrecip, windAt; src/space.js; src/sky.js Atmosphere; src/clouds.js;
// src/shaders.js FOG; src/moon.js), which kern/weather.h was ported from. weather(W, seed): it, running beside a World of now (suites weatherk, airdraw). As it was, but for what
// isn't the weather's (the lamps and the hills' shadows: here only numbers), its chances (its own row of them, to match), its clouds (cloudField.js) and the flash by the clock.
import * as THREE from 'three';
import { waterWas } from './waterWas.js';
import { mulberry32, smoothstep, clamp } from '../../../../src/noise.js';
import { placeLook } from '../../../../src/placeLook.js';
import { moonAge } from '../../../../src/moon.js';
import { lightsDark } from '../../../../src/buildings.js';
import { WEATHER } from '../../../../src/world.js';
import { EARTH } from '../../../../src/globe.js';
import { CloudField } from './cloudField.js';

const R0 = 6360, RT = 6460, DROPS = 5000, SYNODIC = 29.530588853, _fall = new THREE.Vector3(), _c = new THREE.Color();
const BR = [5.802e-3, 13.558e-3, 33.1e-3], BME = 4.4e-3, OZ = [0.65e-3, 1.881e-3, 0.085e-3];
export const SKY_EXPOSURE = 13, PLANET_R = R0;
const _px = new THREE.DataTexture(new Uint8Array([40, 60, 90, 255]), 1, 1); _px.needsUpdate = true;
export const PLANET = {
  space: { value: 0 }, earthDay: { value: _px }, earthLights: { value: _px }, planetCam: { value: new THREE.Vector3(0, R0, 0) }, planetC: { value: 0 },
  toEcef: { value: new THREE.Matrix3() }, cloudCov: { value: 0 }, cloudOff: { value: new THREE.Vector2() }, sunLight: { value: new THREE.Color(1, 1, 1) },
  planetAmb: { value: new THREE.Color(0.05, 0.07, 0.1) },
  gmap: { value: new THREE.Vector3(0, 0, 1) }, // the coarse ground map baked beside the sky: centre x, z and half-size (km)
};
export const FOG = {
  fogSunDir: { value: new THREE.Vector3(0, 1, 0) },
  fogSunColor: { value: new THREE.Color(1, 0.9, 0.7) },
  fogBase: { value: 0 },
  fogFalloff: { value: 1 / 900 },
  fogLin: { value: 0.00008 },
  uTime: { value: 0 },
  // aerial perspective: distant things fade towards the actual sky colour in their direction (sky-view LUT),
  // with blue light scattered in sooner than red
  skyLUT: { value: null },
  fogSkyMix: { value: 0 },
  fogExt: { value: new THREE.Vector3(1, 1, 1) },
  // distance (m) by which everything has faded fully into the haze: the edge of the far terrain
  fogEnd: { value: 1e9 },
  // flying high (space.js): 0 near the ground (none of this runs), 1 from ~16 km up. Things below the camera then take the
  // real air between them and us from the sky-view table, and the edge of the world fades into the planet (its ground map).
  fogSpace: { value: 0 }, fogGMap: PLANET.gmap,
  // Low (#480: the fog was ~a fifth of a tablet's pixel time, gpu_bench no_fog -23%): 1 = the height fog worked out per
  // vertex (its colour and amount, applyHeightFog's sums without the from-space part) and interpolated, for every
  // material that takes the fog. From high up (fogSpace > 0) the pixels take the full fog again. A
  // uniform (the same branch for the whole draw), so a tier change needs no recompile. main.js sets it. 2: the per-vertex
  // sums as they were before #480 round 6 (gpuBench.js's fog_prev variant: what the cheaper ones save on the player's GPU)
  fogVtx: { value: 0 },
  // Low (#480 round 7, World with qName 'low'): the world's fog is a FogLite (a THREE.Fog with near -1), so every material
  // that takes the fog draws the cheapest height fog
  // (fogLite below): per vertex, no sky-table read, two varyings, one multiply-add per pixel. The haze's colour around the
  // horizon is a curve fitted to the sky table (kern/skies.h SkyTable.rows), mixed with the fog colour per frame (kern/air.h).
  // fogLite 1 while such a world is up (0: materials without the shared uniforms take no fog rather than garbage).
  fogLite: { value: 0 },
  // (the haze's sums a frame, FogLite's fogLiteV's: kern/air.h)
  // Low (#480 round 7): no reflection environment (scene.environment null: its cube reads were ~7% of a tablet's frame);
  // the Standard/Physical materials take a sky-and-ground stand-in instead (the core's envLite slots): the
  // horizon, zenith and ground colours the environment is drawn from (World.updateEnv), envLiteK its intensity (0: off).
  envLiteK: { value: 0 }, envLiteHz: { value: new THREE.Color() }, envLiteZen: { value: new THREE.Color() }, envLiteGnd: { value: new THREE.Color() },
};
export class FogLite extends THREE.Fog {
  constructor(color) { super(color, -1, 1); this.density = 0.00005; this.isFogLite = true; }
}
export const LEAN_U = { uLeanSky: { value: new THREE.Color(0.5, 0.62, 0.8) }, uLeanK: { value: new THREE.Vector4(2, 0.12, 0.3, 3.5) } };
export const MOON_U = {
  moonDir: { value: new THREE.Vector3(0, -1, 0) }, moonLit: { value: new THREE.Vector3(0, 1, 0) }, moonCol: { value: new THREE.Color(0, 0, 0) },
  moonGlow: { value: new THREE.Color(0, 0, 0) }, moonSky: { value: new THREE.Color(0, 0, 0) }, moonR: { value: 0.019 }, moonTex: { value: null },
};
export function moonPhase(age) {
  const E = (age / SYNODIC) * Math.PI * 2, frac = (1 - Math.cos(E)) / 2;
  return { E, frac, bright: Math.pow(frac, 2.2), age };
}
const moonLagHours = (age) => (age / SYNODIC) * 24;
export class Atmosphere {
  constructor() {
    this.sunDir = new THREE.Vector3(0, 1, 0); this.haze = 1; this.exposure = SKY_EXPOSURE; this.gen = 0; this.bakes = 0; this.at = 0.6;
    this.horizon = new THREE.Color(0.55, 0.67, 0.82); this.zenith = new THREE.Color(0.2, 0.35, 0.7); // (until the table is read back)
    this.alt = 0.6;
  }
  bake(altKm) { this.at = altKm; this.bakes++; }
  update(sunDir, haze) { this.sunDir.copy(sunDir); this.haze = haze; this.bake(0.6); this.gen++; if (this.alt !== 0.6) this.bake(this.alt); }
  setAlt(altKm) { this.alt = altKm; if (altKm !== this.at) this.bake(altKm); }
  rebake() { this.bake(this.alt); }
  // colour of direct sunlight after passing through the air (1,1,1 at noon)
  static sunTransmittance(sunDir, haze = 1, out = new THREE.Color(), altKm = 0.6) {
    const o = [0, R0 + altKm, 0], d = [sunDir.x, Math.max(sunDir.y, -0.5), sunDir.z];
    const b = o[1] * d[1], cG = o[1] ** 2 - R0 * R0, hG = b * b - cG;
    if (hG > 0 && -b - Math.sqrt(hG) > 0) return out.setRGB(0, 0, 0);
    const hT = b * b - (o[1] ** 2 - RT * RT); if (hT <= 0) return out.setRGB(1 / 0.94, 1 / 0.87, 1 / 0.77); // above the air, looking past it
    const t0 = Math.max(0, -b - Math.sqrt(hT)), L = -b + Math.sqrt(hT) - t0, n = 48, ds = L / n; let r = 0, m = 0, z = 0;
    for (let i = 0; i < n; i++) { const t = t0 + (i + 0.5) * ds, h = Math.hypot(d[0] * t, o[1] + d[1] * t, d[2] * t) - R0; r += Math.exp(-h / 8) * ds; m += Math.exp(-h / 1.2) * haze * ds; z += Math.max(0, 1 - Math.abs(h - 25) / 15) * ds; }
    const T = [0, 1, 2].map((c) => Math.exp(-(BR[c] * r + BME * m + OZ[c] * z)));
    return out.setRGB(T[0] / 0.94, T[1] / 0.87, T[2] / 0.77);
  }
}
export function skyParams({ fog = null } = {}) {
  const U = {
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunDisc: { value: new THREE.Color(0, 0, 0) },
    stars: { value: 0 }, cirrus: { value: 0 }, cirrusOff: { value: new THREE.Vector2() }, cirrusLit: { value: new THREE.Color(1, 1, 1) }, cirrusAmb: { value: new THREE.Color(0.5, 0.6, 0.7) },
    grey: { value: 0 }, greyCol: { value: new THREE.Color(0.5, 0.5, 0.5) }, uTime: { value: 0 }, ...PLANET, ...MOON_U,
  };
  if (fog) { for (const k in fog.uniforms) if (k.startsWith('fog')) U[k] = fog.uniforms[k]; U.fogColor = { value: fog.color }; }
  return U;
}
export class CloudDeck {
  constructor(y, upper) {
    this.visible = true; this.order = 1; this.x = 0; this.y = y; this.z = 0;
    this.u = {
      off: { value: new THREE.Vector2() }, below: { value: new THREE.Color(0.5, 0.52, 0.55) }, lit: { value: new THREE.Color(1, 1, 1) },
      amb: { value: new THREE.Color(0.4, 0.45, 0.55) }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, opacity: { value: 1 }, upper: { value: upper },
    };
  }
}
const GEO = { alpine: [46.45, 8.1], islands: [-16.5, -151.75], canyon: [36.06, -112.14] }, SPACE_START = 5000, SUN_K = 2.2, loadEarth = () => EARTH;
export class SpaceView {
  constructor(world) {
    this.w = world;
    const m = world.real?.meta;
    const [lat, lon] = m?.lat0 != null ? [m.lat0, m.lon0] : world.loc.lat != null ? [world.loc.lat, world.loc.lon] : GEO[world.loc.id] || [46.5, 8];
    this.lat = lat; this.lon = lon;
    // world directions -> Earth-centred axes. Game heading 0 (-z) points to compass bearing loc.north (see hud.js).
    const f = THREE.MathUtils.degToRad(lat), l = THREE.MathUtils.degToRad(lon), N = THREE.MathUtils.degToRad(world.loc.north || 0);
    const eE = [-Math.sin(l), Math.cos(l), 0], nE = [-Math.sin(f) * Math.cos(l), -Math.sin(f) * Math.sin(l), Math.cos(f)], uE = [Math.cos(f) * Math.cos(l), Math.cos(f) * Math.sin(l), Math.sin(f)];
    const E = new THREE.Matrix3().set(eE[0], nE[0], uE[0], eE[1], nE[1], uE[1], eE[2], nE[2], uE[2]);
    const Wm = new THREE.Matrix3().set(Math.cos(N), 0, -Math.sin(N), -Math.sin(N), 0, -Math.cos(N), 0, 1, 0);
    this.toEcef = E.multiply(Wm);
    this.active = false; this.k = 0; this.base = null; this.bakeT = 0;
    // the sea of cloud over the local world, seen from above (the planet carries the same pattern on beyond it)
    this.sheet = { visible: false, x: 0, y: 0, z: 0, size: 1, alpha: 0 }; // (a level square, size metres a side, and how solid: kern/skies.h CloudSea)
  }

  // world.applyLighting() just ran: remember what it set (restored when we come back down), then re-apply ours
  onLighting() {
    const w = this.w, u = w.sky.u;
    this.base = { stars: u.stars.value, cirrus: u.cirrus.value, disc: u.sunDisc.value.clone(), deck: [w.deck.u.opacity.value, w.deck2.u.opacity.value], moon: MOON_U.moonCol.value.clone() };
    this.lightKey = null;
  }

  update(camera, dt) {
    const w = this.w, h = camera.position.y;
    if (h < SPACE_START) { if (this.active) this.leave(); return; }
    if (!this.base) this.onLighting();
    this.active = true;
    const E = loadEarth(); // (globe.js's)
    if (E.day && PLANET.earthDay.value !== E.day) { PLANET.earthDay.value = E.day; }
    if (E.lights && PLANET.earthLights.value !== E.lights) { PLANET.earthLights.value = E.lights; }
    // how far into "high up" we are: the planet and the column-of-air haze fade in from 6 to 16 km
    const k = (this.k = smoothstep(6000, 16000, h));
    PLANET.space.value = E.day ? k : 0; FOG.fogSpace.value = k;
    const p = camera.position, R0 = PLANET_R;
    PLANET.planetCam.value.set(p.x / 1000, R0 + h / 1000, p.z / 1000);
    PLANET.planetC.value = (p.x * p.x + h * h + p.z * p.z) / 1e6 + 2 * R0 * h / 1000;
    PLANET.toEcef.value.copy(this.toEcef);
    const W = w.W, el = w.sunElev, sd = w.sunDir, atmo = w.atmo;
    // what the planet's surface looks like (also baked into the coarse ground map beside the sky table)
    PLANET.sunLight.value.setRGB(1.06, 1.15, 1.3).multiplyScalar(SUN_K); // top-of-atmosphere sun, matched to the local terrain by eye
    PLANET.planetAmb.value.setRGB(0.12, 0.17, 0.26);
    PLANET.cloudCov.value = W.cover ? 0.92 : (W.clouds || 0) * 0.45;
    PLANET.cloudOff.value.copy(w.deck.u.off.value);
    // the sky from up here: re-bake the table as we climb (a GPU pass, no read-back), at most ~8 times a second, and every
    // few seconds anyway (the clouds drift)
    const altKm = 0.6 + Math.max(0, h / 1000 - 0.6) * smoothstep(SPACE_START, 11000, h);
    this.sinceBake = (this.sinceBake ?? 1) + dt; // (it was baked every 3 s, too, and every 20 km, for a ground map nothing reads any more)
    if (this.sinceBake >= 0.12 && Math.abs(altKm - atmo.alt) > 0.03 + 0.015 * altKm) { atmo.alt = altKm; atmo.rebake(); this.sinceBake = 0; }
    // sky dome: stars by day from ~25 km, no cirrus once we're above it, a harder and whiter sun
    const u = w.sky.u, B = this.base;
    u.stars.value = Math.max(B.stars, 0.45 * smoothstep(22000, 45000, h));
    u.cirrus.value = B.cirrus * (1 - smoothstep(7000, 9500, h));
    const key = `${atmo.alt.toFixed(2)}|${k.toFixed(2)}|${sd.x.toFixed(3)},${sd.y.toFixed(3)}`;
    { /* (it was kept while the light, the height and the way up into it had changed by less than a hundredth) */
      this.lightKey = key;
      const dip = Math.acos(R0 / (R0 + atmo.alt)); // the horizon sinks as we climb: the sun sets later up here
      Atmosphere.sunTransmittance(sd, W.haze ?? 1, _c, atmo.alt).multiplyScalar(60 * (1 - W.dark * (1 - k)) * smoothstep(-dip - 0.03, -dip, el));
      this.disc = _c.clone();
    }
    u.sunDisc.value.copy(B.disc).lerp(this.disc, k);
    // the moon above the air: white and bright by day too (still behind the planet when it is below our horizon)
    MOON_U.moonCol.value.copy(B.moon).lerp(_c.setRGB(2.2, 2.2, 2.15).multiplyScalar(smoothstep(-0.3, -0.05, w.moonElev ?? 0)), k);
    // clouds: the 3D cumulus and the overcast deck give way to a flat sea of cloud seen from above (8-14 km)
    const fade = 1 - smoothstep(8000, 14000, h);
    w.clouds.uniforms.opacity.value = fade; w.clouds.visible = fade > 0.001;
    [w.deck, w.deck2].forEach((d, i) => { d.u.opacity.value = B.deck[i] * fade; d.visible = B.deck[i] * fade > 0.01; });
    // the sea under the world is a 300 km square: trim it to just past the far terrain, so its hazed-out corners can't show
    const ws = Math.min(1, FOG.fogEnd.value * 2.04 / 300000); w.water.scale = ws;
    const S = this.sheet, sa = smoothstep(7000, 13000, h) * (PLANET.cloudCov.value > 0.01 ? 1 : 0);
    S.alpha = sa; S.visible = sa > 0.001;
    if (S.visible) {
      const r = Math.min(FOG.fogEnd.value, 200000) * 1.3;
      S.x = p.x; S.y = w.loc.cloudBase * (W.cover ? 0.75 : 1) + (W.cover ? 450 : 700); S.z = p.z; S.size = r * 2;
    }
  }

  // back below 5 km: put everything back exactly as the world left it
  leave() {
    const w = this.w, B = this.base;
    this.active = false; this.k = 0;
    PLANET.space.value = 0; FOG.fogSpace.value = 0;
    w.atmo.setAlt(0.6); this.sinceBake = 1;
    if (B) {
      const u = w.sky.u; u.stars.value = B.stars; u.cirrus.value = B.cirrus; u.sunDisc.value.copy(B.disc); MOON_U.moonCol.value.copy(B.moon);
      [w.deck, w.deck2].forEach((d, i) => { d.u.opacity.value = B.deck[i]; d.visible = B.deck[i] > 0.01; });
    }
    w.clouds.uniforms.opacity.value = 1; w.clouds.visible = true;
    w.water.scale = 1;
    this.sheet.visible = false;
  }

  dispose() {
    if (this.active) this.leave();
  }
}

export const WAS = {
  buildSky() {
    // physically based sky: atmosphere LUT shared by the dome, the reflection map and the aerial-perspective fog
    this.atmo = new Atmosphere();
    // (Low: the height fog's cheapest form, per vertex, shaders.js FogLite, #480; New mode at every tier: its programs' fog)
    this.scene.fog = new FogLite(0xbfd1e5); FOG.fogLite.value = 1;
    // (Low: the sky's colour per vertex, sky_low.mat: a finer dome then, 3.75 degrees a step)
    /* (drawn last of the opaque things, at the far plane: it costs only the pixels nothing else covers, #463; gfx/layers/sky.js) */
    this.sky = { visible: true, u: skyParams({ fog: { uniforms: FOG, color: this.scene.fog.color } }) };
    // the light on everything: the sun's (or the moon's) from lightDir, the sky's from above and the ground's from below
    this.sun = { color: new THREE.Color(0xffffff), intensity: 3 };
    this.hemi = { color: new THREE.Color(0xbcd6ff), groundColor: new THREE.Color(0x5a5040), intensity: 0.8 };
    // overcast deck: a lumpy ceiling from below, a sunlit cloud sea from above
    const y = this.loc.cloudBase + 200; this.deck = new CloudDeck(y, 0); this.deck2 = new CloudDeck(y + 250, 1);
  },
  setTime(t) {
    this.time = ((t % 24) + 24) % 24;
    const sun = this.skyPath(this.time);
    this.sunDir = sun.dir; this.sunElev = sun.el;
    // the moon: today's real phase, trailing the sun along the same path (src/moon.js)
    this.moonAge ??= moonAge();
    const moon = this.skyPath(this.time - moonLagHours(this.moonAge));
    this.moonDir = moon.dir; this.moonElev = moon.el; this.moonPh = moonPhase(this.moonAge);
    this.applyLighting();
  },
  setMoonAge(age) { this.moonAge = age; this.setTime(this.time); },
  skyPath(hour) {
    const time = ((hour % 24) + 24) % 24;
    const dayFrac = (time - 6) / 12; // 0 at 6:00, 1 at 18:00
    const elev = Math.sin(dayFrac * Math.PI) * (dayFrac >= 0 && dayFrac <= 1 ? 62 : 25) * (dayFrac < 0 || dayFrac > 1 ? 1 : 1);
    const el = THREE.MathUtils.degToRad(dayFrac >= 0 && dayFrac <= 1 ? elev : -Math.abs(Math.sin(dayFrac * Math.PI)) * 30);
    const az = THREE.MathUtils.degToRad(90 + dayFrac * 180 - 25);
    const dir = new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).normalize();
    if (this.loc.sunLat != null) { // a real place's sun path (equinox): due east at 6:00, true south at noon, due west at 18:00
      const h = (time - 12) * Math.PI / 12, phi = THREE.MathUtils.degToRad(this.loc.sunLat), ce = Math.cos(el);
      const b = Math.PI + Math.atan2(Math.sin(h), Math.sin(phi) * Math.cos(h)) - THREE.MathUtils.degToRad(this.loc.north || 0); // bearing in the game frame
      dir.set(ce * Math.sin(b), Math.sin(el), -ce * Math.cos(b));
    } else if (this.loc.north) dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(this.loc.north)); // the world is turned: keep the sun in the true south
    return { dir, el };
  },
  setWeather(id) {
    this.weatherId = id; this.W = WEATHER[id] || WEATHER.clear;
    this.windBase.copy(this.now.windBase); /* (which way it blows: drawn by the World) */
    this.layoutClouds();
    this.applyLighting();
  },
  applyLighting() {
    if (!this.W || !this.sunDir) return;
    const W = this.W, el = this.sunElev, dark = W.dark;
    const day = smoothstep(-0.12, 0.25, el); // 0 night, 1 day
    const golden = smoothstep(0.45, 0.02, el) * smoothstep(-0.15, 0.02, el);
    this.night = day < 0.25;
    this.lightsK = lightsDark(el, dark); // (buildings.js: the windows come on one by one through the dusk, all of them by nightfall)
    this.deckNight = 1 - day; // (cabinLight: a flight deck's own lamps come up as the daylight goes)
    this.scene.userData.nightK = clamp(1 - day + dark * 0.6, 0, 1); // running lights (navLights.js): full glow after dark or in murk
    // the atmosphere decides the sky, the horizon haze and the colour of the sunlight
    const atmoKey = `${this.sunDir.x.toFixed(4)},${this.sunDir.y.toFixed(4)},${this.sunDir.z.toFixed(4)},${W.haze ?? 1}`;
    if (atmoKey !== this.atmoKey) { this.atmoKey = atmoKey; this.atmo.update(this.sunDir, W.haze ?? 1); } // (baked by the renderer and read back, src/skyK.js: only when it changes)
    const trans = Atmosphere.sunTransmittance(this.sunDir, W.haze ?? 1);
    const tm = Math.max(trans.r, trans.g, trans.b, 1e-4);
    const sunCol = new THREE.Color(trans.r / tm, trans.g / tm, trans.b / tm).lerp(new THREE.Color(1, 0.97, 0.92).lerp(new THREE.Color(1, 0.62, 0.32), golden), 0.45);
    this.sun.color.copy(sunCol);
    const look = placeLook(this.loc.id), lt = look.light || {}; // (#566: a place's own sun / sky balance and haze, uniforms only)
    this.sun.intensity = 3.2 * day * (1 - dark * 0.85) * (lt.sun ?? 1);
    // the moon: how high, how full, and the light it gives (0 new or set, 1 a high full moon)
    const mPh = this.moonPh, mUp = smoothstep(-0.02, 0.12, this.moonElev), moonK = mPh.bright * mUp * (1 - dark) * (1 - 0.75 * (W.cover || 0));
    this.moonLight = moonK;
    if (el < 0) { // night: moonlight (cool and dim, by phase), or just starlight
      this.sun.color.set(0x9fb6e6); this.sun.intensity = (0.1 + 1.3 * moonK) * (1 - dark);
    }
    const lightDir = el >= 0 ? this.sunDir : mUp > 0 ? new THREE.Vector3(this.moonDir.x, Math.max(this.moonDir.y, 0.22), this.moonDir.z).normalize() : new THREE.Vector3(0.25, 1, 0.15).normalize();
    this.lightDir = lightDir;
    const grey = (k) => new THREE.Color(0x808890).multiplyScalar(k);
    const skyC = new THREE.Color(0x9ec4ff).lerp(new THREE.Color(0xffb27a), golden * 0.5).lerp(new THREE.Color(0x0a1020), 1 - day).lerp(grey(0.3 + day * 0.7), dark * 0.85);
    this.hemi.color.copy(skyC); this.hemi.groundColor.set(0x4a4436).multiplyScalar(0.3 + day * 0.7);
    this.hemi.intensity = (0.25 + day * 0.9) * (1 + ((lt.sky ?? 1) - 1) * day) + (el < 0 ? 0.08 + 0.4 * moonK : 0);
    this.groundWB(sunCol, day);
    // fog / horizon: the sky's own horizon colour, greyed by cloud cover
    const hz = this.atmo.horizon.clone(), zen = this.atmo.zenith.clone();
    const hzMax = Math.max(hz.r, hz.g, hz.b);
    if (hzMax > 0.95) hz.multiplyScalar(0.95 / hzMax); // the low sun's glow stays in the sky, not in the flat fog colour
    const fogC = hz.clone().lerp(new THREE.Color(0x9aa1aa).multiplyScalar(0.25 + 0.75 * day), dark * 0.9);
    if (this.loc.desert) fogC.lerp(new THREE.Color(0xe8c9a6).multiplyScalar(0.2 + 0.8 * day), 0.2 * day);
    // a moonlit night: the faint blue of the moonlit sky (the dome adds the same), so far hills fade into it, not black
    const moonSky = new THREE.Color(0.006, 0.011, 0.024).multiplyScalar(moonK * (1 - day) * 1.0);
    fogC.add(moonSky.clone().multiplyScalar(1.3));
    this.scene.fog.color.copy(fogC); this.fogBase = W.fog * (this.weatherId === 'clear' ? 1.0 : 1.5) * (this.q.res < 200 ? 1.3 : 1);
    this.scene.fog.density = W.fog;
    FOG.fogLin.value = this.fogBase;
    FOG.fogBase.value = this.loc.fogBase ?? this.waterLevel;
    FOG.fogFalloff.value = this.weatherId === 'fog' ? 1 / 220 : W.cover ? 1 / 1400 : 1 / 750;
    const hz0 = look.haze; if (hz0 && this.weatherId !== 'fog') { /* (a k here made one frame's haze thicker after a flash: update() set it without) */ if (hz0.height) FOG.fogFalloff.value = 1 / hz0.height; if (hz0.base != null) FOG.fogBase.value = hz0.base; } // (placeLook haze)
    FOG.fogSunDir.value.copy(this.sunDir);
    FOG.fogSunColor.value.copy(sunCol).multiplyScalar((0.25 + golden * 0.9) * day * (1 - dark * 0.9));
    // aerial perspective: how much the haze takes the sky's colour, and how much bluer it scatters
    this.fogSkyMix = (1 - W.cover * 0.85) * (1 - smoothstep(0.2, 0.8, dark)) * (this.weatherId === 'fog' ? 0.4 : 1);
    FOG.fogSkyMix.value = this.fogSkyMix;
    const blue = (1 - dark) * day;
    const hb = 1 + ((hz0?.blue ?? 1) - 1) * (this.weatherId === 'fog' ? 0 : 1); // (placeLook haze.blue: how much bluer the far haze scatters)
    FOG.fogExt.value.set(1 - 0.28 * blue * hb, 1 - 0.06 * blue * hb, 1 + 0.32 * blue * hb);
    if (this.waterU) {
      const U = this.waterU;
      U.sunDir.value.copy(lightDir); U.sunCol.value.copy(this.sun.color).multiplyScalar(this.sun.intensity / 3.2);
      U.skyZen.value.copy(zen).multiplyScalar(1.3).lerp(skyC.clone().multiplyScalar(0.55 + 0.45 * day), 0.35 + dark * 0.6); U.skyHor.value.copy(fogC).lerp(new THREE.Color(1, 0.75, 0.5), golden * 0.3);
      U.amb.value = 0.25 + 0.75 * day; U.rough.value = W.turb * 0.5;
    }
    this.shadowDark = dark;
    this.fogColor = fogC.clone();
    this.skyDarken = dark;
    // sky dome: sun disc, stars, cirrus
    const disc = Atmosphere.sunTransmittance(this.sunDir, W.haze ?? 1).multiplyScalar(60 * (1 - dark) * smoothstep(-0.03, 0.0, el));
    const cirrus = this.q.cirrus === false || this.skyLite ? 0 : (W.cirrus ?? 0);
    const sunLit = sunCol.clone().multiplyScalar(1.1 * smoothstep(-0.1, 0.05, el) * (1 - dark * 0.7) + 0.03);
    const cirrusAmb = zen.clone().multiplyScalar(0.7).add(hz.clone().multiplyScalar(0.35));
    {
      const u = this.sky.u;
      u.sunDir.value.copy(this.sunDir); u.sunDisc.value.copy(disc); u.cirrus.value = cirrus;
      u.cirrusLit.value.copy(sunLit); u.cirrusAmb.value.copy(cirrusAmb);
      u.stars.value = (1 - smoothstep(-0.25, 0.02, el)) * (1 - dark) * (1 - 0.45 * moonK); // a bright moon washes out the faint stars
    }
    // the moon's disc and glow (src/moon.js): lit from the sun's side by its phase, reddened low down like the sun
    {
      const md = this.moonDir, sd = this.sunDir, i = Math.PI - mPh.E; // phase angle
      const perp = sd.clone().addScaledVector(md, -sd.dot(md)); if (perp.lengthSq() < 1e-6) perp.set(0, 1, 0).addScaledVector(md, -md.y);
      MOON_U.moonDir.value.copy(md);
      MOON_U.moonLit.value.copy(md).multiplyScalar(-Math.cos(i)).addScaledVector(perp.normalize(), Math.sin(i)).normalize();
      const mt = Atmosphere.sunTransmittance(md, W.haze ?? 1), mtm = Math.max(mt.r, mt.g, mt.b, 1e-4);
      const disc = (1 - dark * 0.95) * smoothstep(-0.03, 0.0, this.moonElev) * (0.6 + 1.6 * (1 - day)); // pale by day
      MOON_U.moonCol.value.setRGB(mt.r / mtm, mt.g / mtm, mt.b / mtm).lerp(new THREE.Color(1, 0.97, 0.92), 0.5).multiplyScalar(disc * Math.min(1, mtm * 1.5));
      MOON_U.moonGlow.value.copy(MOON_U.moonCol.value).multiplyScalar(0.05 * (1 - day) * mPh.frac * (0.6 + 0.4 * (W.haze ?? 1)));
      MOON_U.moonSky.value.copy(moonSky);
    }
    this.sky.u.greyCol.value.copy(fogC); this.sky.u.grey.value = this.weatherId === 'fog' ? 0.6 : 0;
    // overcast deck
    const deckOp = W.cover;
    for (const [d, k] of [[this.deck, 1], [this.deck2, 0.9]]) {
      const u = d.u;
      u.opacity.value = deckOp * k;
      u.below.value.copy(fogC).lerp(new THREE.Color(0xb5bbc2).multiplyScalar(0.15 + day * 0.85), 0.5).multiplyScalar(0.72 * (1 - dark * 0.5));
      u.lit.value.copy(sunLit); u.amb.value.copy(cirrusAmb).multiplyScalar(0.8); u.sunDir.value.copy(this.sunDir);
      d.visible = deckOp > 0.01;
    }
    this.overcastColor = fogC.clone();
    // cloud lighting
    if (this.clouds) {
      const cu = this.clouds.uniforms;
      const moon = el < 0;
      const lit = (moon ? new THREE.Color(0x8aa4d6).multiplyScalar((0.015 + 0.3 * moonK) * (1 - dark)) : sunCol.clone().multiplyScalar(1.15 * day * (1 - dark * 0.75)));
      cu.sunDir.value.copy(lightDir); cu.sunCol.value.copy(lit);
      const top = zen.clone().multiplyScalar(1.15).add(hz.clone().multiplyScalar(0.3)).lerp(grey(0.55 * (0.2 + 0.8 * day)), dark * 0.8);
      top.add(moonSky.clone().multiplyScalar(8)); // under a bright moon the clouds glow grey against the deep blue, not black
      cu.ambTop.value.copy(top);
      cu.ambBottom.value.copy(this.hemi.groundColor).multiplyScalar(0.5).add(hz.clone().multiplyScalar(0.3)).lerp(grey(0.35 * (0.2 + 0.8 * day)), dark * 0.7).add(moonSky.clone().multiplyScalar(6));
      cu.litColor.value.copy(lit).multiplyScalar(0.85).add(top); cu.shadeColor.value.copy(top).multiplyScalar(0.9);
      if (!this.cloudLitDir || this.cloudLitDir.distanceTo(lightDir) > 0.001) { this.cloudLitDir = lightDir.clone(); this.clouds.light(lightDir); }
    }
    this.lamps = { lights: this.night || dark > 0.55 ? 1 : 0, lampsOn: smoothstep(0.3, 0.55, this.lightsK), windows: smoothstep(0, 0.12, this.lightsK) };
    this.space?.onLighting();
    this.envDirty = true;
  },
  groundWB(sunCol, day) {
    const u = this.satWB;
    const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    const L = sunCol.clone().multiplyScalar(this.sun.intensity * Math.max(this.sunDir.y, 0));
    const sky = this.hemi.color.clone().multiplyScalar(this.hemi.intensity);
    L.add(sky.clone().multiplyScalar(1 + LEAN_U.uLeanK.value.w)); // (Lambert: the hemisphere light plus the lean ground's sky ambient)
    const g = placeLook(this.loc.id).grade || {}, gain = 1 + ((g.gain ?? 1) - 1) * day;
    const t = g.tint || [1, 1, 1], y = lum(L), f = (v, i) => gain * (1 + (t[i] - 1) * day) * clamp(1 + (y / Math.max(v, 1e-4) - 1) * day, 0.5, 2);
    u.value.set(f(L.r, 0), f(L.g, 1), f(L.b, 2), 1 + ((g.sat ?? 1) - 1) * day);
    this.rockSun.value.set(this.sunDir.x, this.sunDir.y, this.sunDir.z, day); // (shaders.js rockBands: walls in shade)
  },
  updateEnv() {
    if (!this.envDirty) return; this.envDirty = false;
    /* (the scene's too: the lamps and lit windows read the night from it, navLights.js, planeMaterials.js) */
    this.scene.environmentIntensity = FOG.envLiteK.value = 0.25 + 0.75 * smoothstep(-0.12, 0.25, this.sunElev); FOG.envLiteHz.value.copy(this.atmo.horizon); FOG.envLiteZen.value.copy(this.atmo.zenith); FOG.envLiteGnd.value.copy(this.hemi.groundColor).multiplyScalar(0.6);
  },
  layoutClouds() {
    if (!this.clouds) return;
    const W = this.W, r = mulberry32(this.loc.seed + this.weatherId.length * 13);
    const base = this.loc.cloudBase * (W.cover ? 0.75 : 1);
    this.clouds.layout(this.loc.seed + this.weatherId.length * 13, W, base, this.q.clouds * (this.cloudDetail ?? 1));
    this.cloudList = this.clouds.list;
    // thermals under the fair-weather cumulus
    this.thermals = [];
    if (!W.cover) for (const c of this.cloudList) if (r() < 0.7) this.thermals.push({ x: c.x, z: c.z, r: c.r * 0.66, top: c.base, strength: 2 + r() * 2.5, cloud: c });
    this.cloudLitDir = null;
    if (this.lightDir) { this.cloudLitDir = this.lightDir.clone(); this.clouds.light(this.lightDir); }
  },
  setPerfLevel(level) {
    const k = level >= 2 ? 0.6 : 1, lite = level >= 2;
    if (lite !== !!this.skyLite) { this.skyLite = lite; this.applyLighting(); }
    if ((this.cloudDetail ?? 1) === k) return;
    this.cloudDetail = k; this.layoutClouds(); if (this.cloudAnchor) this.wrapClouds(this.cloudAnchor);
  },
  sunVisibility(cam) {
    const d = this.sunDir; if (!d || d.y < -0.02) return 0;
    if (this.W.cover && cam.position.y < this.deck2.y + 50) return 0;
    const p = cam.position.clone(); let vis = 1;
    for (let i = 1; i <= 36; i++) {
      const t = i * i * 9; p.copy(cam.position).addScaledVector(d, t);
      if (Math.abs(p.x) < this.half && Math.abs(p.z) < this.half && this.sampleGrid(p.x, p.z) > p.y) return 0;
      if (i % 3 === 0) vis = Math.min(vis, 1 - this.inCloud(p) * 3);
      if (vis <= 0) return 0;
    }
    return vis * smoothstep(-0.02, 0.08, d.y);
  },
  wrapClouds(cp) {
    this.clouds.wrap(cp);
    for (const t of this.thermals || []) { t.x = t.cloud.x; t.z = t.cloud.z; }
  },
  inCloud(p) {
    let best = this.clouds ? this.clouds.inCloud(p) : 0;
    if (this.W.cover) { const dy = Math.abs(p.y - (this.deck.y + 120)); if (dy < 180) best = Math.max(best, 1 - dy / 180); }
    return best;
  },
  buildPrecip() {
    /* (the drops are kept and moved in C++, kern/skies.h Drops. Here: whether they show, how far they have moved since the last frame drawn (steps World.updates, dt s in all: a
       flake sways too), a line's far end from its near one, how many) */
    const drops = (o) => ({ visible: false, steps: 0, dt: 0, move: new THREE.Vector3(), tail: new THREE.Vector3(), count: DROPS, ...o });
    this.rain = drops({ color: new THREE.Color(0xaab4c0), opacity: 0.35 });
    this.snow = drops({ color: new THREE.Color(0xffffff), opacity: 1, size: 0.25 });
    this.flash = 0; this.nextBolt = 5;
  },
  updatePrecip(dt, cam, camVel) {
    const W = this.W;
    const below = cam.position.y < this.loc.cloudBase + 200;
    this.rain.visible = W.rain > 0 && below; this.snow.visible = W.snow > 0 && below;
    const wind = this.windBase, R = this.rain, S = this.snow;
    if (R.visible) {
      _fall.set(wind.x, -14, wind.z).sub(camVel); R.move.addScaledVector(_fall, dt); R.tail.copy(_fall).multiplyScalar(0.025 * 1.5); R.steps++; R.dt += dt;
      R.count = Math.floor(DROPS * Math.min(1, W.rain * 0.7)); R.color.copy(this.fogColor).multiplyScalar(1.15);
    }
    if (S.visible) { S.move.addScaledVector(_fall.set(wind.x, -1.5, wind.z).sub(camVel), dt); S.steps++; S.dt += dt; }
  },
  windAt(p) {
    const w = this.windBase.clone().add(this.gust);
    // stronger aloft
    const agl = p.y - this.loc.rwyH;
    w.multiplyScalar(0.6 + Math.min(1, Math.max(0, agl) / 600) * 0.6);
    // ridge lift
    const h = this.sampleGrid(p.x, p.z), hx = this.sampleGrid(p.x + 40, p.z), hz = this.sampleGrid(p.x, p.z + 40);
    const ag = p.y - h;
    if (ag < 700 && ag > 0) w.y += ((hx - h) / 40 * -this.windBase.x + (hz - h) / 40 * -this.windBase.z) * -1 * (1 - ag / 700) * 1.2;
    // thermals
    for (const t of this.thermals) {
      const d = Math.hypot(p.x - t.x, p.z - t.z);
      if (d < t.r * 1.5 && p.y < t.top) w.y += t.strength * Math.max(0, 1 - (d / t.r) ** 2) - (d > t.r ? 0.6 : 0);
    }
    return w;
  },
  update(dt, camera, camVel, events) {
    this.t += dt; const cp = camera.position;
    // gusts / turbulence
    const W = this.W;
    if (this.rand() < dt * 1.5) this.gustT.set((this.rand() - 0.5) * 2, (this.rand() - 0.5) * 1.2, (this.rand() - 0.5) * 2).multiplyScalar(W.turb * 4);
    this.gust.lerp(this.gustT, Math.min(1, dt * 2));
    // water anim
    FOG.uTime.value = this.t;
    const snap = (v, g) => Math.round(v / g) * g;
    this.water.x = snap(cp.x, 2000); this.water.z = snap(cp.z, 2000);
    if (!this.cloudAnchor || Math.hypot(cp.x - this.cloudAnchor.x, cp.z - this.cloudAnchor.z) > 3000) { this.cloudAnchor = cp.clone(); this.wrapClouds(cp); }
    for (const d of [this.deck, this.deck2]) { d.x = camera.position.x - (camera.position.x % 4000); d.z = camera.position.z - (camera.position.z % 4000); }
    // cloud layers drift with the wind
    const drift = this.windBase;
    for (const d of [this.deck, this.deck2]) d.u.off.value.addScaledVector(new THREE.Vector2(drift.x, drift.z), -dt / 9000);
    this.sky.u.cirrusOff.value.addScaledVector(new THREE.Vector2(drift.x, drift.z), -dt * 0.000012);
    this.sky.u.uTime.value = this.t;
    // in-cloud whiteout
    const ic = this.inCloud(camera.position);
    FOG.fogLin.value = this.fogBase + ic * 0.03;
    if (ic > 0) this.scene.fog.color.copy(this.fogColor).lerp(new THREE.Color(0xd8dde3).multiplyScalar(0.3 + 0.7 * smoothstep(-0.1, 0.25, this.sunElev)), ic);
    else this.scene.fog.color.copy(this.fogColor);
    // above deck: clear fog
    const aboveDeck = W.cover && camera.position.y > this.deck2.y + 50;
    if (aboveDeck) FOG.fogLin.value = 0.00003;
    FOG.fogSkyMix.value = aboveDeck ? 1 : this.fogSkyMix * (1 - ic);
    this.deck.order = this.deck2.order = aboveDeck ? 3 : 1; // over the low scud when seen from above
    this.sky.visible = !W.cover || aboveDeck;
    this.updatePrecip(dt, camera, camVel);
    // lightning
    if (W.storm) {
      this.nextBolt -= dt;
      if (this.nextBolt < 0) { this.nextBolt = 4 + this.rand() * 10; this.flash = 1; events.push({ type: 'thunder', delay: 0.5 + this.rand() * 4, power: this.rand() }); }
    }
    if (this.flash > 0) { this.flash -= dt * 4; this.hemi.intensity += Math.max(0, this.flash) * 180 * dt; /* (was * 3 a frame, however long: by the clock now, the same at 60 a second) */ }
    else if (this.flash > -1) { this.flash = -2; this.applyLighting(); }
    this.space.update(camera, dt); this.updateEnv();
  },
  reset() {
    if (this.space.active) this.space.leave();
    this.t = 0; this.gust.set(0, 0, 0); this.gustT.set(0, 0, 0); this.cloudAnchor = null;
    this.deck.u.off.value.set(0, 0); this.deck2.u.off.value.set(0, 0); this.nextBolt = 5; this.flash = 0;
  },
};

// one beside the World W (whose places, ground and quality it reads): what is set on W is told it too; update() is the test's to call after W's. seed: both rows of chances
export function weather(W, seed = 1) {
  const O = Object.create(W), own = (o) => { for (const k of Object.keys(o)) Object.defineProperty(O, k, { value: o[k], writable: true, configurable: true, enumerable: true }); };
  const V = () => new THREE.Vector3(), w = (v) => ({ value: v }), U = waterWas(W).U, waterU = { ...U, sunDir: w(V()), sunCol: w(new THREE.Color()), skyZen: w(new THREE.Color()), skyHor: w(new THREE.Color()), amb: w(1), rough: w(0.35) };
  own({ ...Object.fromEntries(Object.entries(WAS)), now: W, scene: { userData: {}, fog: null }, rand: mulberry32(seed), windBase: V(), gust: V(), gustT: V(), t: W.t, W: null, weatherId: W.weatherId, waterU, satWB: w(new THREE.Vector4(1, 1, 1, 1)), rockSun: w(new THREE.Vector4()), water: { x: 0, y: W.waterLevel, z: 0, scale: 1 }, clouds: new CloudField(W.q.clouds >= 1 ? 3200 : 1800),
    time: 0, moonAge: W.moonAge, cloudDetail: W.cloudDetail, night: false, sunElev: 0, moonElev: 0, lightsK: 0, deckNight: 0, flash: 0, nextBolt: 5, sunDir: null, moonDir: null, lightDir: null, cloudAnchor: null, atmoKey: null, cloudLitDir: null, thermals: [], cloudList: [], envDirty: true, skyLite: false, sun: null, hemi: null, atmo: null, sky: null, deck: null, deck2: null, space: null, rain: null, snow: null, fogColor: null, lamps: null, moonLight: 0 });
  FOG.fogEnd.value = W.fogEnd; FOG.fogSpace.value = PLANET.space.value = 0; O.buildSky(); O.buildPrecip(); O.space = new SpaceView(O); O.setWeather(W.weatherId); O.setTime(W.time); W.wx.E.wxReset(W.wx.p, seed);
  for (const k of ['setTime', 'setMoonAge', 'setWeather', 'setPerfLevel']) { const f = W[k]; W[k] = function (...a) { const r = f.apply(W, a); FOG.fogEnd.value = W.fogEnd; if (k !== 'setMoonAge') O[k](...a); else O.moonAge = W.moonAge; return r; }; } // (setMoonAge sets the time)
  return O;
}
// what each of the weather's numbers was called then
export const asWas = (O) => { const c = (q) => [q.r, q.g, q.b], v = (q) => [q.x, q.y, q.z], u = O.sky.u, W = O.waterU, D = O.deck.u, C = O.clouds.uniforms, up = O.space.active, one = (x) => [+x]; return {
  sunDir: v(O.sunDir), sunElev: one(O.sunElev), moonDir: v(O.moonDir), moonElev: one(O.moonElev), horizon: c(O.atmo.horizon), zenith: c(O.atmo.zenith), night: one(O.night), lightsK: one(O.lightsK), deckNight: one(O.deckNight), nightK: one(O.scene.userData.nightK), moonK: one(O.moonLight),
  lightDir: v(O.lightDir), sunCol: c(O.sun.color), sunI: one(O.sun.intensity), hemiCol: c(O.hemi.color), hemiGnd: c(O.hemi.groundColor), hemiI: one(O.hemi.intensity), wb: v(O.satWB.value), wbSat: one(O.satWB.value.w), rockSun: v(O.rockSun.value), rockDay: one(O.rockSun.value.w),
  fogC: c(O.fogColor), fogBase: one(O.fogBase), ext: v(FOG.fogExt.value), mix: one(O.fogSkyMix), falloff: one(FOG.fogFalloff.value), floor: one(FOG.fogBase.value), glow: c(FOG.fogSunColor.value), murk: one(O.scene.fog.density),
  seaSun: c(W.sunCol.value), seaZen: c(W.skyZen.value), seaHor: c(W.skyHor.value), seaAmb: one(W.amb.value), seaRough: one(W.rough.value), grey: one(u.grey.value), moonLit: v(MOON_U.moonLit.value), moonGlow: c(MOON_U.moonGlow.value), moonSky: c(MOON_U.moonSky.value),
  deckBelow: c(D.below.value), deckLit: c(D.lit.value), deckAmb: c(D.amb.value), cSun: c(C.sunCol.value), cTop: c(C.ambTop.value), cBottom: c(C.ambBottom.value), cLit: c(C.litColor.value), cShade: c(C.shadeColor.value), envK: one(FOG.envLiteK.value), envGnd: c(FOG.envLiteGnd.value),
  lights: one(O.lamps.lights), lampsOn: one(O.lamps.lampsOn), windows: one(O.lamps.windows), windBase: v(O.windBase), gust: v(O.gust), gustT: v(O.gustT), fogNow: c(O.scene.fog.color), densNow: one(FOG.fogLin.value), mixNow: one(FOG.fogSkyMix.value), domeOn: one(O.sky.visible), over: one(O.deck.order === 3),
  offX: one(D.off.value.x), offZ: one(D.off.value.y), deckX: one(O.deck.x), deckZ: one(O.deck.z), seaX: one(O.water.x), seaZ: one(O.water.z), seaScale: one(O.water.scale), flash: one(O.flash), nextBolt: one(O.nextBolt), rainOn: one(O.rain.visible), snowOn: one(O.snow.visible), aloft: one(up),
  up: one(FOG.fogSpace.value), space: one(PLANET.space.value), starsNow: one(u.stars.value), discNow: c(u.sunDisc.value), moonNow: c(MOON_U.moonCol.value), cloudK: one(C.opacity.value), alt: one(O.atmo.alt), sheetK: one(O.space.sheet.alpha),
  ...(up ? { cloudCov: one(PLANET.cloudCov.value), planetCam: v(PLANET.planetCam.value), planetC: one(PLANET.planetC.value) } : {}), ...(O.space.sheet.visible ? { sheet: v(O.space.sheet), sheetSize: one(O.space.sheet.size) } : {}) }; };
