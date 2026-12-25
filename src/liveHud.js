// A collimated head-up display (the fighter's HUD): green symbology on the combiner glass that sits at infinity, as a
// real HUD's does: each fragment of the glass looks up what is drawn in the direction from the eye through it, so the
// pitch ladder lies on the real horizon and the flight path marker on where the aircraft is going wherever the head is.
//   - in the shader, every frame, no texture upload: the horizon line and the pitch ladder (a texture of pitch lines,
//     straight rungs in the HUD's field turned by the bank and slid by the pitch, as a real HUD draws them), the
//     heading scale low in the HUD (as the F-16's in NAV: fixed in the HUD, banking with the jet, 3 degrees of heading to
//     one, slid by the heading; riding under the flight path marker with the gear down), the flight path marker (a ring with wings where the velocity points)
//   - fixed to the aircraft (a small canvas redrawn ~10 times a second while it is watched): airspeed and altitude
//     boxes, Mach, g and the peak g, the gun cross, the heading caret, warnings
// Seen from the cockpit it is drawn last, over everything: a saturated green added to the picture as a real HUD's light is, not dimmed
// by the exposure, the tone curve or fog; thin strokes from single-channel textures (mipmapped) with a
// faint dark halo round each stroke only, so it reads over white cloud and sand. Elsewhere (the chase camera) it is drawn in the scene like any glowing glass.
// Drawn by C++ (kern/hud.h, src/gfx/layers/hud.js), which works out which way it points and what follows from that: one draw call, the glass's quad. Here: the
// glass, what the aircraft tells it, and its canvas of numbers, whose letters only the page can draw. Only the player's own is told anything (liveDisplays: seen from the cockpit).
// Angles in degrees: az right of the nose, el up from it (in the cockpit part's frame, -Z forward, +Y up).
import * as THREE from 'three';
import { REST, liveStats } from './liveDisplays.js';
import { pictureImage } from './pictures.js';

const AZ = 8, EL0 = 0, EL = 8; // the canvas' half-width and its centre's elevation and half-height
export const HUD_LADW = 16; // the ladder texture's half-width (degrees of azimuth)
const PX = 512, HZ = 10; // (the canvas, and how often it is drawn again)
// the pitch ladder (its horizon line, a rung every 5 degrees: by elevation, -90 at the bottom .. 90 at the top, and azimuth, -HUD_LADW .. HUD_LADW) and the heading tape (0..360 degrees across): stored
// pictures (tools/bake/pictures/hud.js), their red alone, a byte each, bottom row first: { w, h, d }. Nothing till they're in
const reds = new Map(); export const hudPicture = (name) => { let r = reds.get(name); if (!r && (r = red(name))) reds.set(name, r); return r || { w: 1, h: 1, d: new Uint8Array(1) }; };
function red(name) {
  const im = pictureImage(name); if (!im) return null; const { width: w, height: h } = im, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); const src = g.getImageData(0, 0, w, h).data, d = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { const row = (h - 1 - y) * w * 4, o = y * w; for (let x = 0; x < w; x++) d[o + x] = src[row + x * 4]; } return { w, h, d };
}

// the glass the player looks through from the cockpit, and when it was last told anything
const WATCHED = { glass: null, t: 0 }; export const hudWatched = (g) => WATCHED.glass === g && performance.now() - WATCHED.t <= 300;
// (see-through to stations.js' line of sight; drawn by its own layer alone)
const CLEAR = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.3 });
export class HudGlass extends THREE.Mesh {
  // boxes: the occluders' middles, then half their sizes
  constructor(geo, boxes) { super(geo, CLEAR); this.boxes = boxes; this.says = new Float64Array(4); /* [what the heading is off north by, where the velocity points: right of the nose, up from it (all degrees), 1: its wheels are down and can fold] */ this._numbers = null; }
  // its canvas, as a texture, made the first time it is wanted (another player's never is)
  get numbers() { if (this._numbers) return this._numbers; const c = document.createElement('canvas'); c.width = c.height = PX; const t = (this._numbers = new THREE.CanvasTexture(c)); t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; t.flipY = false; t.userData.rects = []; this.write = hudFields(c.getContext('2d'), t, PX); this.write(REST); return t; }
}
// the HUD on a quad (geo, in the part's own coordinates) for a LivePanel lp
// occluders: up to three boxes [cx, cy, cz, hx, hy, hz] (part coordinates) that hide the glass's foot from the eye (the HUD's body, things beside it)
export function collimatedHud(lp, parent, geo, opts = {}) {
  const B = [0, 1, 2].map((i) => opts.occluders?.[i] || [0, -100, 0, 0, 0, 0]), glass = new HudGlass(geo, Float32Array.from([...B.flatMap((b) => b.slice(0, 3)), ...B.flatMap((b) => b.slice(3, 6))]));
  glass.userData.live = lp; glass.userData.near = true; glass.userData.keepShape = true; glass.castShadow = false; glass.renderOrder = 2; let t = 1e9;
  lp.hook((S, dt) => {
    const q = glass.says; q[0] = S.north || 0; q[1] = S.fpmAz; q[2] = S.fpmEl; q[3] = S.gearDown && S.gearMove === 0 && S.hasRetract ? 1 : 0; WATCHED.glass = glass; WATCHED.t = performance.now();
    if ((t += dt) >= 1 / HZ) { t = 0; if (glass.numbers) glass.write(S); }
  });
  parent.add(glass); lp.hud = { mesh: glass, opts }; return glass;
}
// what is drawn fixed to the aircraft (white on black: the shader takes red as the symbology's brightness), 32 texels a
// degree: strokes about a tenth of a degree, a real HUD's thin lines. In fields, each redrawn and uploaded (its own
// rectangle of the canvas) only when what it shows changed: a number ticking over sends a few kilobytes, not the canvas.
// Sizes: over a degree for the numbers, larger than an F-16's so they read on a screen with a 90 degree view.
const FIELDS = [ // [what, az, el (the rectangle's centre), width, height (degrees), key, draw]
  ['kt', -5.2, -0.6, 3.6, 2.0, (S) => Math.round(S.kt), (f, S) => { f.box(-5.2, -0.6, 3.2, 1.6); f.T(String(Math.round(S.kt)), -5.2, -0.6); }],
  ['alt', 4.85, -0.6, 5.0, 2.0, (S) => Math.round(S.alt / 10), (f, S) => { const ft = Math.max(0, Math.round(S.alt / 10) * 10); f.box(4.85, -0.6, 4.6, 1.6); f.T(ft >= 1000 ? `${Math.floor(ft / 1000)},${String(ft % 1000).padStart(3, '0')}` : String(ft), 4.85, -0.6, 1.15); }],
  ['g', -5.6, 1.5, 3.0, 1.5, (S) => (S.g || 0).toFixed(1), (f, S) => f.T((S.g || 0).toFixed(1), -6.8, 1.5, 1.05, 'left')],
  ['mach', -5.6, -2.6, 3.0, 1.4, (S) => (S.mach || 0).toFixed(2), (f, S) => f.T(`${(S.mach || 0).toFixed(2)}`, -6.8, -2.6, 1.0, 'left')],
  ['gmax', -5.6, -4.0, 3.0, 1.4, (S) => (S.gMax || 1).toFixed(1), (f, S) => f.T((S.gMax || 1).toFixed(1), -6.8, -4.0, 1.0, 'left')],
  ['vs', 5.4, -2.6, 3.6, 1.4, (S) => Math.round(S.vs / 10), (f, S) => f.T(`${S.vs >= 0 ? '' : '-'}${Math.abs(Math.round(S.vs / 10) * 10)}`, 7.1, -2.6, 1.0, 'right')], // (vertical speed, ft/min)
  ['gun', 0, 0.2, 1.4, 1.4, () => 1, (f) => { const { c, X, Y, k } = f, gx = X(0), gy = Y(0.2), L = k * 0.55; c.beginPath(); c.moveTo(gx - L, gy); c.lineTo(gx - L * 0.3, gy); c.moveTo(gx + L * 0.3, gy); c.lineTo(gx + L, gy); c.moveTo(gx, gy - L); c.lineTo(gx, gy - L * 0.3); c.moveTo(gx, gy + L * 0.3); c.lineTo(gx, gy + L); c.stroke(); }], // (the gun cross on the boresight)
  ['warn', 0, 3.7, 7.0, 2.8, (S) => `${S.stall}${S.ab}${(S.g || 1) > 7.5}`, (f, S) => { if (S.stall) f.T('STALL', 0, 3.0, 1.2); else if (S.ab) f.T('AB', 0, 3.0, 1.05); if ((S.g || 1) > 7.5) f.T('OVER G', 0, 4.4, 1.2); }],
];
// (the fields sent together: the left column, the right, the middle)
const GROUP = { kt: 0, g: 0, mach: 0, gmax: 0, alt: 1, vs: 1, gun: 2, warn: 2 };
// the canvas and its texture (not flipped: a field's rows go up as they are); returns update(S): redraws the
// fields that changed, and says where they are (the texture's userData.rects, read by vehicleShow.js Pictures)
function hudFields(c, tex, W) {
  const X = (az) => ((az + AZ) / (2 * AZ)) * W, Y = (el) => (1 - (el - (EL0 - EL)) / (2 * EL)) * W, k = W / (2 * AZ); // (px per degree)
  const f = { c, X, Y, k,
    T: (s, az, el, deg = 1.2, al = 'center') => { c.font = `600 ${Math.round(k * deg)}px Helvetica, Arial, sans-serif`; c.textAlign = al; c.textBaseline = 'middle'; c.fillText(s, X(az), Y(el)); },
    box: (az, el, w, h) => c.strokeRect(Math.round(X(az - w / 2)) + 0.5, Math.round(Y(el + h / 2)) + 0.5, Math.round(w * k), Math.round(h * k)) };
  const rects = FIELDS.map(([, az, el, w, h]) => { const x0 = Math.max(0, Math.floor(X(az - w / 2))), y0 = Math.max(0, Math.floor(Y(el + h / 2))); return [x0, y0, Math.min(W, Math.ceil(X(az + w / 2))) - x0, Math.min(W, Math.ceil(Y(el - h / 2))) - y0]; });
  const last = FIELDS.map(() => null);
  c.fillStyle = '#000'; c.fillRect(0, 0, W, W);
  return (S) => {
    const up = [];
    FIELDS.forEach(([name, , , , , key, draw], i) => {
      const kk = key(S); if (kk === last[i]) return; last[i] = kk;
      const [x0, y0, w, h] = rects[i]; c.save(); c.fillStyle = '#000'; c.fillRect(x0, y0, w, h); c.beginPath(); c.rect(x0, y0, w, h); c.clip();
      c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = Math.max(1.5, k * 0.11); c.lineJoin = 'miter'; draw(f, S); c.restore();
      const g = up[GROUP[name]] ||= [W, W, 0, 0]; g[0] = Math.min(g[0], x0); g[1] = Math.min(g[1], y0); g[2] = Math.max(g[2], x0 + w); g[3] = Math.max(g[3], y0 + h);
    });
    let any = false; for (const g of up) if (g) { any = true; tex.userData.rects.push([g[0], g[1], g[2] - g[0], g[3] - g[1]]); liveStats.bytes += (g[2] - g[0]) * (g[3] - g[1]) * 4; liveStats.uploads++; } if (!any) return; tex.needsUpdate = true; const R = tex.userData.rects; if (R.length > 9) R.splice(0, R.length, [0, 0, W, W]); // (none of them sent for a while: all of it)
  };
}
