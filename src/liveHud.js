// A collimated head-up display (the fighter's HUD): green symbology on the combiner glass that sits at infinity, as a
// real HUD's does: each fragment of the glass looks up what is drawn in the direction from the eye through it, so the
// pitch ladder lies on the real horizon and the flight path marker on where the aircraft is going wherever the head is.
//   - in the shader, every frame, no texture upload: the horizon line and the pitch ladder (a texture of pitch lines,
//     straight rungs in the HUD's field turned by the bank and slid by the pitch, as a real HUD draws them), the
//     heading scale low in the HUD (as the F-16's in NAV: fixed in the HUD, banking with the jet, 3 degrees of heading to
//     one, slid by the heading; riding under the flight path marker with the gear down), the flight path marker (a ring with wings where the velocity points)
//   - fixed to the aircraft (a small picture, what of it changed drawn again ~10 times a second while it is watched): airspeed and altitude
//     boxes, Mach, g and the peak g, the gun cross, the heading caret, warnings
// Seen from the cockpit it is drawn last, over everything: a saturated green added to the picture as a real HUD's light is, not dimmed
// by the exposure, the tone curve or fog; thin strokes from single-channel textures (mipmapped) with a
// faint dark halo round each stroke only, so it reads over white cloud and sand. Elsewhere (the chase camera) it is drawn in the scene like any glowing glass.
// Drawn by C++ (kern/hud.h, src/gfx/layers/hud.js), which works out which way it points and what follows from that: one draw call, the glass's quad. Here: the
// glass, what the aircraft tells it, and its numbers (kern/screens.h Figures). Only the player's own is told anything (liveDisplays: seen from the cockpit).
// Angles in degrees: az right of the nose, el up from it (in the cockpit part's frame, -Z forward, +Y up).
import * as THREE from 'three';
import { REST, liveStats, dialsIn } from './liveDisplays.js';
import { noWorld } from './worldK.js';

export const HUD_LADW = 16; // the ladder texture's half-width (degrees of azimuth)
const HZ = 10; // (how often the numbers are looked at again)
const left = new FinalizationRegistry(({ E, p }) => E.hfree(p));
// the glass the player looks through from the cockpit, and when it was last told anything
const WATCHED = { glass: null, t: 0 }; export const hudWatched = (g) => WATCHED.glass === g && performance.now() - WATCHED.t <= 300;
// (see-through to stations.js' line of sight; drawn by its own layer alone)
const CLEAR = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.3 });
export class HudGlass extends THREE.Mesh {
  // boxes: the occluders' middles, then half their sizes
  constructor(geo, boxes) { super(geo, CLEAR); this.boxes = boxes; this.says = new Float64Array(4); /* [what the heading is off north by, where the velocity points: right of the nose, up from it (all degrees), 1: its wheels are down and can fold] */ this._numbers = null; }
  // its numbers, made the first time they're wanted (another player's never are): { E, p } (what of them was drawn since the renderer last took any, it keeps: Figures::news)
  get numbers() { if (this._numbers) return this._numbers; const { E } = noWorld(), own = { E, p: E.figuresNew() >>> 0 }; left.register(this, { E, p: own.p }); this._numbers = own; this.write(REST); return own; }
  write(S) { const { E, p } = this._numbers; E.areset(); const out = E.aalloc(48) >>> 0, n = E.figuresStep(p, dialsIn(E, S), out), L = new Int32Array(E.memory.buffer, out, n * 4); for (let k = 0; k < n; k++) { liveStats.bytes += L[k * 4 + 2] * L[k * 4 + 3]; liveStats.uploads++; } }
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
