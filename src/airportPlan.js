// Where the airport's buildings and stands are: for its model (tools/models/airport.mjs) and for what is put round them.
import { Builder } from './buildings.js';

export const TERMINAL = { x: 315, z: 120, len: 120, depth: 34, gf: 4.6, band: 1.2, cw: 7.6, slab: 1.6, over: 3, cant: 6, cores: [-38, 0, 38] };
export const TOWER = { x: 256, z: 218, shaft: 20, service: 6.4, cab: 3.8 }; // (after Bern-Belp's tower: Wikimedia Commons)
export const RADAR = { x: 430, z: -140, h: 12 };
export const HANGARS = [{ x: 300, z: -120, col: 0xd0d6da }, { x: 300, z: -40, col: 0xb8c8d4 }];
export const FIRE = { x: 190, z: 236 };
// the apron's stands: x, z, the parked plane's yaw (airfieldPaint.js apronTexture paints them, addParked fills them, tools/models/airport.mjs services them)
export const STANDS = [[200, -160, 1.2], [200, -80, 1.6], [190, 40, 1.4], [230, 160, 1.8], [200, 100, 1.5], [200, -20, 1.3]];
// apron floodlight masts (World.buildAirport): their lamps join the night lights, their pools are in the apron's glow
export const APRON_MASTS = [[104, -196], [104, 196], [104, 0], [326, -196], [326, 30]];

// The far stand-in (World.buildAirport): from here on every face Builder A is given that is big enough to show from there (at least
// FAR_FACE m² and on average 1.2 m across, or 15 m long) goes into the Builder this returns too; the rest (mullions,
// doors, fittings, ground equipment, signs: under a pixel from there) stays near only
const FAR_FACE = 8;
export function farToo(A) {
  const AF = new Builder(), poly = A._poly;
  A._poly = function (P, uvs, cell, col) {
    poly.call(this, P, uvs, cell, col);
    let ar = 0, me = 0; const p0 = P[0];
    for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; me = Math.max(me, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])); }
    for (let i = 1; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], ux = a[0] - p0[0], uy = a[1] - p0[1], uz = a[2] - p0[2], vx = b[0] - p0[0], vy = b[1] - p0[1], vz = b[2] - p0[2]; ar += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; }
    if ((ar < FAR_FACE - 1e-6 || ar / me < 1.2 - 1e-6) && me < 15 - 1e-6) return; /* (one just on a limit counts, whichever way it rounds) */ // (long ones stay however thin: a mast, a kerb, a railing still draws a line)
    AF.fx = this.fx; AF.fy = this.fy; AF.fz = this.fz; AF.cs = this.cs; AF.sn = this.sn; AF.seed = this.seed; AF.lyOff = this.lyOff;
    poly.call(AF, P, uvs, cell, col);
  };
  return AF;
}
