// What a flight does to a built vehicle (kern/vessel.h), one thing at a time, for the tests that look at what it's drawn from. B: built.js Built
import * as THREE from 'three';
import { seen } from '../../src/flightK.js';
import { noWorld } from '../../src/worldK.js';
const six = (E, at, way) => { E.areset(); const p = E.aalloc(56) >>> 0; new Float64Array(E.memory.buffer, p, 6).set([at.x, at.y, at.z, way.x, way.y, way.z]); return p; };
// a knock at a point, which way, in the vehicle's own space -> whether it reached anything of the part's
export const dent = (B, part, at, way, amount) => { const S = B.vessel, E = B.shop.E, r = E.vesselDo(B.V, 0, part, six(E, at, way), amount, (Math.random() * 4294967296) >>> 0) > 0; if (r) S.E.vsSore(S.p, part); return r; };
export const scorch = (B, part) => { const S = B.vessel; B.shop.E.vesselDo(B.V, 1, part, 0, 0, 0); S.E.vsSore(S.p, part); };
export const again = (B, most) => { const S = B.vessel; S.E.vsLists(S.p, most); };
export const mend = (B, part) => { const S = B.vessel; S.E.vsMend(S.p, part); };
export const knocked = (B) => B.tops.map((_, k) => k).filter((k) => B.vessel.hurt(k));
// its table of places, as it is now; where its folding legs are cut off: [part, a plane in the world] each
export const tableOf = (B) => { const S = B.vessel; return new Float32Array(noWorld().E.memory.buffer, S.E.vsAt(S.p, 5) >>> 0, S.floats).slice(); };
export const foldsOf = (B) => { const S = B.vessel, n = S.E.vsMany(S.p, 3), f = new Float64Array(S.E.memory.buffer, S.E.vsAt(S.p, 6) >>> 0, n * 5); return Array.from({ length: n }, (_, k) => [...f.subarray(k * 5, k * 5 + 5)]); };
// a frame of an Aircraft's seen, its people left as they are
export const shownNow = (ac, dt) => { const S = ac.vessel; seen(ac, noWorld(), (d, n) => S.E.vsSeen(S.p, d, n, dt)); ac.after(); };
// a piece of it (aircraft.js Debris) flown on by hand, and its parts with it
export const fling = (deb, dt) => { const S = deb.vessel, { E } = S; deb.x.addScaledVector(deb.v, dt); E.areset(); const p = E.aalloc(64) >>> 0; new Float64Array(E.memory.buffer, p, 7).set([...deb.x.toArray(), ...deb.q.toArray()]); E.vsMoved(S.p, deb.id, p); S.built?.follow(); };
// part k off, lying on piece `piece` at x, q
export const laid = (B, k, piece, x, q) => { const S = B.vessel, { E } = S; E.areset(); const p = E.aalloc(64) >>> 0; new Float64Array(E.memory.buffer, p, 7).set([...x.toArray(), ...q.toArray()]); E.vsLaid(S.p, k, piece, p); };
// how the air is about it, as sonic.js heatOf has it
export const heatIn = (ac) => { const a = ac.vessel.air, v = (i) => ({ value: new THREE.Vector3(a[i], a[i + 1], a[i + 2]) }); return { fwd: v(0), axis: v(3), nose: v(6), len: { value: ac.vessel.len }, c: { value: a[9] }, amb: { value: a[10] } }; };
// what a mesh hung on it shows: [whether, how clear], in the order they came
export const hungOf = (B, k) => { const S = B.vessel, o = (S.nSolo + k) * 21; return [S.say[o + 16] !== 0, S.say[o + 20]]; };
// chance as the module has it for a vehicle's flames (kern/vessel.h toss), from the start
export const tosses = (d = 1) => () => { d ^= d << 13; d >>>= 0; d ^= d >>> 17; d ^= d << 5; d >>>= 0; return d / 4294967296; };
// how long a flame is drawn, of its shape's own length
export const lenOf = (B, q) => { const S = B.vessel; return S.look().f[(S.at[7] + q.k * 32 + 24) >> 3]; };
