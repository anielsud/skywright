// The sky light's colour above Low (#642 ultra ground; quality.js GROUND_LOOK hemi, env): World's hemisphere light is
// a strong blue (noon 0.39 0.63 1.15) and the only light in shade, so shaded walls and ground were blue where a
// street's shade is a cool grey: there the blue sky is mixed with the light that sunlit walls and pavement throw back,
// which no term here stands for. tone() takes a share of the colour out at the same luminance. frameGlobals.js applies
// it to the slots; the ground photo's white balance (World.groundWB: the game's own light divided back out of the photo)
// must divide by the same light, so wbK is what groundKit.js and flora.js multiply satWB by. Both 1: nothing changes.
import { LEAN_U } from '../../shaders.js';
import { GROUND_LOOK } from '../quality.js';

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
export function tone(v, k) { if (k === 1) return v; const y = lum(v[0], v[1], v[2]); return [y + (v[0] - y) * k, y + (v[1] - y) * k, y + (v[2] - y) * k, v[3]]; }

export const wbK = [1, 1, 1];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
/* once a frame, from World's lights: World.groundWB's own formula with the toned sky over the same with World's */
export function toneWB(W) {
  const k = GROUND_LOOK.hemi; wbK[0] = wbK[1] = wbK[2] = 1; if (k === 1 || !W?.sun || !W.hemi) return;
  const t = clamp((W.sunElev + 0.12) / 0.37, 0, 1), day = t * t * (3 - 2 * t), s = W.sun.intensity * Math.max(W.sunDir.y, 0), h = W.hemi.intensity * (2 + LEAN_U.uLeanK.value.w), S = W.sun.color, H = W.hemi.color;
  const sky = [H.r * h, H.g * h, H.b * h], to = tone(sky, k), sun = [S.r * s, S.g * s, S.b * s];
  const f = (q) => { const L = sun.map((x, i) => x + q[i]), y = lum(...L); return L.map((x) => clamp(1 + (y / Math.max(x, 1e-4) - 1) * day, 0.5, 2)); }, a = f(sky), b = f(to);
  for (let i = 0; i < 3; i++) wbK[i] = b[i] / a[i];
}
