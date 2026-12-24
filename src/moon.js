// The Moon: today's real phase and its face. Where it is, how it is lit and how much light it gives: kern/weather.h.
//
// Phase: days since a known new moon (2000-01-06 18:14 UTC) modulo the synodic month, from the real date, so the game's
// moon matches the one outside the window. Position: it follows the Sun's daily path, lagging it by its elongation (360° over
// a synodic month, i.e. about 48 minutes a day): a full moon rises at sunset and is high at midnight, a first-quarter moon is
// high at sunset, a waning crescent rises before dawn. (Its own declination is ignored, as the game's sun ignores the seasons.)
import * as THREE from 'three';

const SYNODIC = 29.530588853; // days
const NEW_MOON_2000 = Date.UTC(2000, 0, 6, 18, 14) / 86400000;
// age in days (0 new, ~7.4 first quarter, ~14.8 full, ~22.1 last quarter) on a date
export function moonAge(date = new Date()) {
  const d = date.getTime() / 86400000 - NEW_MOON_2000;
  return ((d % SYNODIC) + SYNODIC) % SYNODIC;
}

// The near side of the Moon, face-on (assets/moon/moon_256.jpg, baked from NASA's LRO colour map; see README Credits), once it has arrived
export const MOON = { face: null }; let asked = false;
export function loadMoonTexture() {
  if (asked) return; asked = true;
  new THREE.TextureLoader().load('assets/moon/moon_256.jpg', (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; MOON.face = t; }, undefined, () => {});
}
