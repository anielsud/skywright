// Finds where a place's marina could go, for src/marina.js PINNED: run it for a new place (its loc.marina in realworld.js says where to look), look
// at what it found, and pin it there.
//   node --import ./tools/test/node/setup.mjs tools/models/marinaSite.mjs nyc
import * as THREE from 'three';
import { fileURLToPath } from 'node:url';
import { naturalGround } from '../../src/layout/rules.js';

// ---------- finding a site ----------
// A shore with deep water in front, low land behind, nothing built in the way. Returns { x, z (the shore point), s (unit
// vector out over the water), side (which side of the pier the boathouse goes), len (pier length), channel, wl }.
export function findShore(world, cfg) {
  /* (with a baked layout, its natural ground too, the same on every tier (layout/rules.js naturalGround): on Low the World's
     coarse grid smoothed a pier 10 m across under the water, right ahead of the start, NYC #358) */
  const nat = world.layout ? naturalGround(world) : null, wl = world.waterLevel, H = nat ? (x, z) => Math.max(world.heightAt(x, z), nat(x, z)) : (x, z) => world.heightAt(x, z), [hx, hz] = cfg.at, R = cfg.r ?? 2500, step = 40, half = world.half ?? 11000;
  const deck = (x, z) => world.roadSurf?.q(x, z, true); // a bridge deck over the water
  const P = new THREE.Vector3();
  const building = (x, z, h) => !!world.towns?.hit?.(P.set(x, h + 2, z)) || !!world.towns?.hit?.(P.set(x, h + 6, z));
  const airport = (x, z) => x > -500 && x < 800 && Math.abs(z) < 1900;
  let best = null;
  for (let gx = -R; gx <= R; gx += step) for (let gz = -R; gz <= R; gz += step) {
    if (gx * gx + gz * gz > R * R) continue;
    const x = hx + gx, z = hz + gz; if (Math.abs(x) > half - 400 || Math.abs(z) > half - 400) continue;
    if (H(x, z) > wl - 3) continue;
    // land within ~90 m? (8 directions first, then the nearest shore in 32)
    let near = false; for (let k = 0; k < 8 && !near; k++) { const a = (k / 8) * Math.PI * 2; for (const d of [45, 90]) if (H(x + Math.cos(a) * d, z + Math.sin(a) * d) >= wl) { near = true; break; } }
    if (!near) continue;
    let dmin = Infinity, ang = 0;
    for (let k = 0; k < 32; k++) { const a = (k / 32) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); for (let d = 6; d <= 96 && d < dmin; d += 3) if (H(x + c * d, z + s * d) >= wl) { dmin = d; ang = a; break; } }
    if (dmin < 30 || dmin > 96) continue;
    const n = new THREE.Vector2(Math.cos(ang), Math.sin(ang)), t = new THREE.Vector2(-n.y, n.x), sx = x + n.x * dmin, sz = z + n.y * dmin; // n: towards the land
    const at = (u, v) => [sx + t.x * u - n.x * v, sz + t.y * u - n.y * v]; // u along the shore, v out over the water
    if (airport(sx, sz)) continue;
    // the marina's water: deep enough under the docks, clear of bridges
    let ok = true, depthMin = Infinity;
    for (let v = 10; v <= 76 && ok; v += 6) for (const u of [-16, -8, 0, 8, 16]) { const [px, pz] = at(u, v), h = H(px, pz); if (h > wl - (v < 18 ? 0.8 : 2.4) || deck(px, pz)) { ok = false; break; } depthMin = Math.min(depthMin, wl - h); }
    if (!ok) continue;
    // a channel out: open water 450 m straight out, 50 m wide
    let channel = 450;
    for (let v = 80; v <= 450 && ok; v += 10) for (const u of [-25, 0, 25]) { const [px, pz] = at(u, v); if (H(px, pz) > wl - 2 || deck(px, pz)) { if (v < 270) ok = false; else channel = Math.min(channel, v - 10); break; } } /* (from 80 m, every 10 m: the docks' water is looked at out to 76; at 30 m apart from 90, a pier 10 m across lay unseen 30 m ahead of the start, NYC #358) */
    if (!ok) continue;
    // (and room to turn either side of the channel, where a boat out from the start swings round: NYC's shore is piers, and
    // a boat's first turn ran it up onto one, #358)
    for (let v = 150; v <= 280 && ok; v += 10) for (const u of [-80, -60, -40, 40, 60, 80]) { const [px, pz] = at(u, v); if (H(px, pz) > wl - 1 || deck(px, pz)) { ok = false; break; } }
    if (!ok) continue;
    // the land behind: low and not steep where the boathouse and the pier root go, no buildings on it (either side)
    let side = 0, sideScore = Infinity, landPen = 0;
    for (const sd of [-1, 1]) {
      let pen = 0, lo = Infinity, hi = -Infinity, bad = false;
      for (let v = -4; v >= -20 && !bad; v -= 4) for (let u = 10; u <= 22; u += 4) { const [px, pz] = at(sd * u, v), h = H(px, pz); if (h < wl + 0.2 || h > wl + 9 || building(px, pz, h)) { bad = true; break; } lo = Math.min(lo, h); hi = Math.max(hi, h); if (world.flora?.hit?.(P.set(px, h + 2, pz))) pen += 2; }
      if (bad) continue;
      pen += (hi - lo) * 4; if (pen < sideScore) { sideScore = pen; side = sd; }
    }
    if (!side) continue;
    for (let v = -2; v >= -16; v -= 4) { const [px, pz] = at(0, v), h = H(px, pz); if (building(px, pz, h)) { ok = false; break; } if (h > wl + 6) landPen += 20; }
    if (!ok) continue;
    // a straight shore: the land the same distance away a little to either side
    let wig = 0; for (const u of [-30, 30]) { let d = 0; for (; d < 80; d += 4) { const [px, pz] = at(u, -d + 30); if (H(px, pz) >= wl) break; } wig += Math.abs(d - 30); }
    const score = Math.hypot(sx - hx, sz - hz) * 0.05 + sideScore + landPen + wig * 0.5 + Math.max(0, 6 - depthMin) * 8 + (450 - channel) * 0.1;
    if (!best || score < best.score) best = { score, x: sx, z: sz, s: new THREE.Vector3(-n.x, 0, -n.y), side, len: 58, channel, wl, depth: depthMin };
  }
  return best;
}

// A flat, wide reach of a real river (real.rivers) with a low bank. { x, z (the bank), s (out over the river), w, wl, down }
export function findRiver(world, cfg) {
  const real = world.real; if (!real?.rivers?.length) return null;
  const [hx, hz] = cfg.at, R = cfg.r ?? 3000, H = (x, z) => world.heightAt(x, z);
  let best = null;
  for (const P of real.rivers) for (let i = 8; i < P.length - 8; i += 2) {
    const p = P[i]; if (Math.hypot(p.x - hx, p.z - hz) > R || p.w < 24) continue;
    const a = P[i - 6], b = P[i + 6]; if (Math.abs(a.h - b.h) > 0.8) continue; // flat water (no rapids)
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz); if (L < 1) continue;
    const t = new THREE.Vector2(dx / L, dz / L);
    // straight: the reach either side lines up
    const c = P[i - 3], e = P[i + 3]; const bend = Math.abs((c.x - p.x) * t.y - (c.z - p.z) * t.x) + Math.abs((e.x - p.x) * t.y - (e.z - p.z) * t.x);
    const depth = p.h - H(p.x, p.z); if (depth < 1.4) continue;
    for (const sd of [-1, 1]) {
      const n = new THREE.Vector2(-t.y * sd, t.x * sd), bx = p.x + n.x * (p.w + 2), bz = p.z + n.y * (p.w + 2); // n: towards this bank
      let lo = Infinity, hi = -Infinity, wet = false;
      for (let v = 0; v <= 22; v += 5) for (const u of [-25, -10, 0, 10, 25, 40]) { const h = H(bx + n.x * v + t.x * u, bz + n.y * v + t.y * u); lo = Math.min(lo, h); hi = Math.max(hi, h); if (real.waterAt(bx + n.x * v + t.x * u, bz + n.y * v + t.y * u) != null && v > 4) wet = true; }
      if (wet || lo < p.h - 0.5) continue;
      const steep = hi - lo, score = steep * 3 + bend * 0.5 + Math.hypot(p.x - hx, p.z - hz) * 0.004 + Math.abs(a.h - b.h) * 10;
      if (steep > 14) continue;
      if (!best || score < best.score) {
        const s = new THREE.Vector3(-n.x, 0, -n.y), along = new THREE.Vector3(t.x, 0, t.y); // downstream: water falls along the list?
        const downDir = (P[Math.min(P.length - 1, i + 20)].h < P[Math.max(0, i - 20)].h) ? 1 : -1;
        // the start heading in local terms: local x runs along (s.z, -s.x); face downstream along the bank
        const lxDir = new THREE.Vector3(s.z, 0, -s.x), dot = along.dot(lxDir) * downDir;
        best = { score, x: bx, z: bz, s, w: p.w, wl: p.h, down: dot > 0 ? Math.PI / 2 : -Math.PI / 2, side: -1 };
      }
    }
  }
  return best;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { worldAt } = await import('../test/node/world.mjs'), w = (await worldAt(process.argv[2])).world, cfg = w.loc.marina;
  console.log(JSON.stringify(cfg.river ? findRiver(w, cfg) : findShore(w, cfg))); process.exit(0);
}
