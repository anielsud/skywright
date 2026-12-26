// A route over Midtown New York for the measuring tools (tools/gfx/*.py, tools/test/drawcost.py, tools/native/replay):
// the same poses and flight every time, and when the city there has finished loading. Imported by them into the running game.
import * as THREE from 'three';
import { toLocal } from '../../src/realworld.js';

const r1 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10);
const r2 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);
const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

// Midtown, lat/lon (approximate, snapped to the road data): Sixth Avenue at 42nd and at Central Park South (59th),
// Seventh Avenue at 42nd
const LL = { a1: [40.7549, -73.9840], b1: [40.7654, -73.9764], a2: [40.7563, -73.9868] };
const V = 55, LOW = 35, HIGH = 150, INTO_PARK = 150, G = 9.81;
export function makeRoute(w) {
  const meta = w.real?.meta; if (!meta) throw new Error('no real-world data for the route');
  const P = (k) => toLocal(meta, LL[k][0], LL[k][1]);
  const a1 = P('a1'), b1 = P('b1'), a2 = P('a2'); let d = [b1[0] - a1[0], b1[1] - a1[1]]; { const l = Math.hypot(...d); d = [d[0] / l, d[1] / l]; }
  let roads = []; try { const R = w.real.roads(); for (let k = 0; k < R.ways; k++) if (R.cls[k] <= 1 && !(R.flags[k] & 2)) roads.push({ cls: R.cls[k], pts: Array.from({ length: R.count[k] }, (_, i) => [R.x[R.start[k] + i], R.z[R.start[k] + i]]) }); } catch { roads = []; }
  const snap = (p) => { let best = null;
    for (const r of roads) for (let i = 0; i + 1 < r.pts.length; i++) {
      const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1], ex = bx - ax, ez = bz - az, L = Math.hypot(ex, ez); if (L < 1) continue;
      const c = (ex * d[0] + ez * d[1]) / L; if (Math.abs(c) < Math.cos(0.2)) continue;
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * ex + (p[1] - az) * ez) / (L * L))), qx = ax + ex * t, qz = az + ez * t, dist = Math.hypot(p[0] - qx, p[1] - qz);
      if (dist < 90 && (!best || dist < best.dist)) best = { x: qx, z: qz, dist, e: c > 0 ? [ex / L, ez / L] : [-ex / L, -ez / L] };
    }
    return best; };
  const s1 = snap(a1), s2 = snap(a2);
  const e = s1 && s2 ? (() => { const x = s1.e[0] + s2.e[0], z = s1.e[1] + s2.e[1], l = Math.hypot(x, z); return [x / l, z / l]; })() : d;
  const n = [-e[1], e[0]], p1 = s1 ? [s1.x, s1.z] : a1, q2 = s2 ? [s2.x, s2.z] : a2;
  const s = (q2[0] - p1[0]) * n[0] + (q2[1] - p1[1]) * n[1], Rr = Math.abs(s) / 2;
  const U = (b1[0] - p1[0]) * e[0] + (b1[1] - p1[1]) * e[1] + INTO_PARK, Lturn = Math.PI * Rr, Ltot = 2 * U + Lturn, T = Ltot / V;
  const sg = Math.sign(s) || 1, h0 = w.heightAt(p1[0], p1[1]);
  // (u, v) along / across the avenues, the tangent (tu, tv), height above the ground, at distance l along the route
  const at = (l) => {
    if (l <= U) return { u: l, v: 0, tu: 1, tv: 0, h: LOW + (HIGH - LOW) * smooth(l / 600) };
    if (l <= U + Lturn) { const th = (l - U) / Rr; return { u: U + Rr * Math.sin(th), v: s / 2 - (s / 2) * Math.cos(th), tu: Math.cos(th), tv: sg * Math.sin(th), h: HIGH }; }
    const l2 = l - U - Lturn; return { u: U - l2, v: s, tu: -1, tv: 0, h: HIGH - (HIGH - LOW) * smooth(l2 / 500) };
  };
  const bank0 = Math.min(1.05, Math.atan((V * V) / (G * Math.max(40, Rr))));
  const where = (t) => {
    const l = Math.max(0, Math.min(Ltot, t * V)), A = at(l), x = p1[0] + A.u * e[0] + A.v * n[0], z = p1[1] + A.u * e[1] + A.v * n[1];
    const y = (w.heightAt(x, z) ?? h0) + A.h, dx = A.tu * e[0] + A.tv * n[0], dz = A.tu * e[1] + A.tv * n[1];
    const B = at(Math.min(Ltot, l + 5)), Bx = p1[0] + B.u * e[0] + B.v * n[0], Bz = p1[1] + B.u * e[1] + B.v * n[1], By = (w.heightAt(Bx, Bz) ?? h0) + B.h;
    const climb = Math.max(-0.5, Math.min(0.5, (By - y) / 5));
    const inTurn = smooth((l - U + 40) / 80) * smooth((U + Lturn + 40 - l) / 80);
    return { x, y, z, dx, dz, climb, bank: bank0 * inTurn };
  };
  // (the turn's way round: yaw rising = a left turn = the right wing up, a positive roll about the nose's -z)
  const yaw = (q) => Math.atan2(-q.dx, -q.dz), qa = where((U + Lturn / 4) / V), qb = where((U + Lturn / 2) / V);
  let dy = yaw(qb) - yaw(qa); dy -= Math.round(dy / (2 * Math.PI)) * 2 * Math.PI; const rollSign = dy > 0 ? 1 : -1;
  const info = { start: [Math.round(p1[0]), Math.round(p1[1])], dir: [r2(e[0]), r2(e[1])], spacing_m: Math.round(s), into_park_m: INTO_PARK, leg_m: Math.round(U), turn_r_m: Math.round(Rr), length_m: Math.round(Ltot), seconds: r1(T),
    snapped: [!!s1, !!s2], snap_m: [s1 ? r1(s1.dist) : null, s2 ? r1(s2.dist) : null], speed_ms: V, low_m: LOW, high_m: HIGH };
  /* (the legs, route s: up Sixth Avenue, the turn over the park, down Seventh) */
  const legs = [['up', 0, U / V], ['turn', U / V, (U + Lturn) / V], ['down', (U + Lturn) / V, T]];
  info.legs = legs.map(([k, a, b]) => [k, r1(a), r1(b)]);
  return { T, where, yaw, rollSign, info, legs };
}
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
export function pose(ac, route, t, still) {
  const q = route.where(t);
  _e.set(Math.atan(q.climb), route.yaw(q), q.bank * route.rollSign, 'YXZ');
  ac.x.set(q.x, q.y, q.z); ac.q.setFromEuler(_e);
  if (still) ac.v.set(0, 0, 0); else ac.v.set(q.dx * V, q.climb * V, q.dz * V);
  ac.w?.set?.(0, 0, 0); ac.onGround = false; ac.syncVisual?.();
}

export const A_T = 20; /* (pose A, s along the route) */
// the scene loaded: the city's tall groups all in, World.later's jobs done. Also low_q (reported, not part of loaded):
// the low tiles queued or arriving, which stream with the camera
export function cityLoaded(F) {
  const W = F?.world, c = W?.towns?.city; if (!W) return { loaded: false, tall_q: null };
  const q = (c?.tallQ?.length || 0) + (c?.tallJob ? 1 : 0) + (c?.tallArr?.length || 0), later = W.later?.length || 0;
  const low = (c?.queue?.length || 0) + (c?.lowArr?.length || 0);
  return { loaded: q === 0 && !later, tall_q: q, later, low_q: low };
}
