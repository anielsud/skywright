// What kern/placeSites.h (the stunt sites' plan) and kern/placeSteps.h (where a place is on the globe) were ported from (suite loadk).
import * as THREE from 'three';
import { layoutOf, LINK, RT } from '../../../models/parks/plan.mjs';
import { THEMES } from '../../../models/parks/plan.mjs';
import { STUNT_SITES, JUMP_GAPS } from '../../../../src/sites.js';
import { evelFlight } from '../../../models/parks/plan.mjs';

// Where the jump goes, its flight and the ground it levels.
export function planEvel(w) {
  const g = JUMP_GAPS[w.loc.id]; if (!g) return null;
  const P = evelFlight(g), pad = (x0, x1, h) => ({ x: g.x + g.dx * (x0 + x1) / 2, z: g.z + g.dz * (x0 + x1) / 2, c: Math.cos(g.yaw), s: Math.sin(g.yaw), hx: (x1 - x0) / 2, hz: 60, blend: 50, h, fill: 12 }); // (wide and long: flat under the decks at every terrain resolution)
  return { ...P, pads: [pad(P.runStart - 10, -2, g.hA), pad(g.gap + 6, g.gap + 290, g.hB)] };
}
// Where a location's stunt sites go and the ground they level. Runs before the terrain is built (World constructor).
export function planStunts(w, cfg) {
  const t0 = performance.now(), L = layoutOf(cfg);
  const evel = cfg.evel ? planEvel(w) : null;
  if (cfg.evel && !evel) console.warn('[stunts] no gap pinned for the canyon jump (sites.js)');
  let site;
  if (evel && cfg.atJump) { // one daredevil area: the park right behind the jump's run-up, its straight 1 in line with it, so the
    // track runs on through a fork at the east turn, down a link lane, onto the run-up (the park frame turned like the jump's)
    const xe = evel.runStart - LINK - L.XS, { dx, dz } = evel;
    site = { x: evel.x + xe * dx + RT * dz, z: evel.z + xe * dz - RT * dx, yaw: evel.yaw, link: LINK, atJump: true };
  } else { const P = cfg.x != null ? cfg : STUNT_SITES[w.loc.id]; site = P && { x: P.x, z: P.z, yaw: P.yaw || 0, fixed: cfg.x != null }; } // (fixed: placed by hand, not found by tools/sites)
  if (!site) { console.warn(`[stunts] no site pinned for the stunt park at ${w.loc.id} (sites.js)`); return null; }
  const c = Math.cos(site.yaw), s = Math.sin(site.yaw);
  let sum = 0, n = 0;
  for (let x = -L.pad[0]; x <= L.pad[0]; x += 24) for (let z = -L.pad[1]; z <= L.pad[1]; z += 24) { sum += w.height(site.x + (x * c + z * s), site.z + (-x * s + z * c)); n++; }
  const pad = { x: site.x, z: site.z, c, s, hx: L.pad[0] + L.flat, hz: L.pad[1] + L.flat, blend: L.blend, h: Math.round((site.atJump ? evel.hA : sum / n) * 10) / 10, fill: L.fill }; // (at the jump: level with its launch rim, so the link lane onto the run-up is flat)
  const plan = { cfg, layout: L, theme: THEMES[cfg.theme || 'canyon'], site, park: { x: site.x, z: site.z, yaw: site.yaw, h: pad.h, link: site.link || 0, linkDy: evel && site.link ? evel.hA - pad.h : 0 }, pads: [pad] };
  if (evel) { plan.evel = evel; plan.pads.push(...evel.pads); }
  // where a real road crossing a site is closed (realworld.js network: no road mesh, no traffic there): the park's pad,
  // its link lane, and the jump's run-up and run-out
  const rect = (x, z, yaw, hx, hz) => ({ x, z, c: Math.cos(yaw), s: Math.sin(yaw), hx, hz });
  plan.cut = [rect(site.x, site.z, site.yaw, L.pad[0] + 10 + (site.link ? LINK / 2 : 0), L.pad[1] + 10)];
  if (site.link) { const k = plan.cut[0]; k.x += (LINK / 2) * k.c; k.z -= (LINK / 2) * k.s; }
  if (evel) for (const P of evel.pads) plan.cut.push(rect(P.x, P.z, evel.yaw, P.hx, 25));
  plan.ms = Math.round(performance.now() - t0);
  return plan;
}

// Latitude, longitude. Real places read theirs from their geodata (meta.json); the made-up ones get a plausible spot: the Alps, French Polynesia, northern Arizona.
const GEO = { alpine: [46.45, 8.1], islands: [-16.5, -151.75], canyon: [36.06, -112.14] };
// world directions -> Earth-centred axes. Game heading 0 (-z) points to compass bearing loc.north (see hud.js)
export function globeOf(world) {
  const m = world.real?.meta, L = world.loc, [lat, lon] = m?.lat0 != null ? [m.lat0, m.lon0] : L.lat != null ? [L.lat, L.lon] : GEO[L.id] || [46.5, 8], rad = THREE.MathUtils.degToRad, f = rad(lat), l = rad(lon), N = rad(L.north || 0);
  const eE = [-Math.sin(l), Math.cos(l), 0], nE = [-Math.sin(f) * Math.cos(l), -Math.sin(f) * Math.sin(l), Math.cos(f)], uE = [Math.cos(f) * Math.cos(l), Math.cos(f) * Math.sin(l), Math.sin(f)];
  return new THREE.Matrix3().set(eE[0], nE[0], uE[0], eE[1], nE[1], uE[1], eE[2], nE[2], uE[2]).multiply(new THREE.Matrix3().set(Math.cos(N), 0, -Math.sin(N), -Math.sin(N), 0, -Math.cos(N), 0, 1, 0));
}

