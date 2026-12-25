// Where a World is on the globe, and the Earth's pictures for the view from high up (kern/weather.h climb: the sky darkens to black, stars come out in daylight, the horizon
// drops and curves; kern/skies.h Dome draws the round Earth beyond the local world, textured with NASA's Blue Marble and Black Marble, at the place's real latitude and longitude).
import * as THREE from 'three';

// Latitude, longitude. Real places read theirs from their geodata (meta.json); the made-up ones get a plausible spot: the Alps, French Polynesia, northern Arizona.
const GEO = { alpine: [46.45, 8.1], islands: [-16.5, -151.75], canyon: [36.06, -112.14] };
// world directions -> Earth-centred axes. Game heading 0 (-z) points to compass bearing loc.north (see hud.js)
export function globeOf(world) {
  const m = world.real?.meta, L = world.loc, [lat, lon] = m?.lat0 != null ? [m.lat0, m.lon0] : L.lat != null ? [L.lat, L.lon] : GEO[L.id] || [46.5, 8], rad = THREE.MathUtils.degToRad, f = rad(lat), l = rad(lon), N = rad(L.north || 0);
  const eE = [-Math.sin(l), Math.cos(l), 0], nE = [-Math.sin(f) * Math.cos(l), -Math.sin(f) * Math.sin(l), Math.cos(f)], uE = [Math.cos(f) * Math.cos(l), Math.cos(f) * Math.sin(l), Math.sin(f)];
  return new THREE.Matrix3().set(eE[0], nE[0], uE[0], eE[1], nE[1], uE[1], eE[2], nE[2], uE[2]).multiply(new THREE.Matrix3().set(Math.cos(N), 0, -Math.sin(N), -Math.sin(N), 0, -Math.cos(N), 0, 1, 0));
}

// Loaded once per session on the first climb (~2 MB; cached offline by the service worker afterwards). NASA Visible Earth, public domain: Blue Marble Next Generation (land
// and oceans, no clouds) and Earth at Night 2012
export const EARTH = { day: null, lights: null }; let asked = false;
export function earthIn() {
  if (!asked) {
    asked = true; const L = new THREE.TextureLoader(), wrap = (t) => { t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
    L.load('assets/earth/earth_day.jpg', (t) => { t.colorSpace = THREE.SRGBColorSpace; EARTH.day = wrap(t); }); L.load('assets/earth/earth_lights.jpg', (t) => { EARTH.lights = wrap(t); });
  }
  return !!EARTH.day;
}
