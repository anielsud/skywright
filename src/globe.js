// The Earth's pictures for the view from high up (kern/weather.h climb: the sky darkens to black, stars come out in daylight, the horizon
// drops and curves; kern/skies.h Dome draws the round Earth beyond the local world, textured with NASA's Blue Marble and Black Marble, at the place's real latitude and longitude).
import * as THREE from 'three';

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
