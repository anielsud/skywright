// The wind tunnel's smoke, the page's side of kern/flow.h (what it is, and how it's worked out): the vehicle's shape and what the flight model says of it handed over, lines traced within a
// frame's time, and the few numbers the tunnel asks for. Drawn with the tunnel's room (kern/shed.h, gfx/layers/tunnel.js).
import * as THREE from 'three';
import { noWorld } from './worldK.js';
import { put } from './worksK.js';

// Lines per quality tier: [rake columns, rake rows, smoke probes per wingtip, points per line]
export const FLOW_TIERS = { low: [7, 4, 4, 64], medium: [9, 5, 6, 88], high: [11, 6, 8, 104], ultra: [13, 7, 10, 120] };
const F64 = (E, L) => put(E, Float64Array.from(L)), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _c = new THREE.Vector3();

// a shock: an open cone, its point at the origin, opening along +z to 1 at z = 1; v from 0 there to 1
export function shockCone() {
  const g = new THREE.CylinderGeometry(0, 1, 1, 64, 8, true); g.translate(0, -0.5, 0); g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); return g;
}

export class TunnelFlow {
  // tier: FLOW_TIERS key. box: the tunnel's test section in world space ({ x0, x1, y0, y1, zRake, zEnd }).
  constructor(tier, box) {
    const E = (this.E = noWorld().E), T = FLOW_TIERS[tier] || FLOW_TIERS.medium; E.areset(); this.p = E.flowNew(...T, F64(E, [box.x0, box.x1, box.y0, box.y1, box.zRake, box.zEnd])) >>> 0; this.busyMs = 0; this.of = new Map();
  }
  // The vehicle: an Aircraft (its strips, and every other part as a box), the model's scale s and where its middle hangs, C
  setModel(ac, s, C) {
    const { E } = this, body = [], strip = [], hull = []; this.of.clear();
    for (const p of ac.parts) {
      if (p.alive && !p.d.wing && p.d.cat !== 'gear' && p.size) { p.rot.extractBasis(_x, _y, _z); body.push(..._c.copy(p.info.center).applyMatrix4(p.m).toArray(), ..._x.toArray(), ..._y.toArray(), ..._z.toArray(), p.size.x / 2, p.size.y / 2, p.size.z / 2); }
      for (const o of p.surfaces) { this.of.set(o, { at: this.of.size * 5, part: p }); strip.push(...o.pos.toArray(), ...o.n.toArray(), ...o.f.toArray(), ...o.s.toArray(), o.area, o.chord, p.d.cat === 'wing' ? 1 : 0); } for (const h of p.hull) hull.push(h.x, h.y, h.z);
    }
    E.areset(); E.flowModel(this.p, F64(E, body), body.length / 15, F64(E, strip), strip.length / 15, F64(E, hull), hull.length / 3, F64(E, [...ac.com.toArray(), s, ...C.toArray()])); this.D = new Float64Array(7); this.S = new Float64Array(Math.max(5, strip.length / 3));
    this.span = E.flowGet(this.p, 0, 0); this.rakeSeeds = Array.from({ length: E.flowGet(this.p, 3, 0) }, (_, i) => new THREE.Vector3(E.flowGet(this.p, 4, i), E.flowGet(this.p, 5, i), E.flowGet(this.p, 6, i)));
  }
  get active() { return this.p ? this.E.flowGet(this.p, 1, 0) : 0; } // (lines drawn)
  get dirty() { return !!this.p && this.E.flowGet(this.p, 2, 0) !== 0; } // (lines still to be traced again)
  // fewer lines when the frame rate struggles: this share of them
  setActive(share) { this.E.flowFewer(this.p, share); }
  // The aerodynamic state to draw: q (body to world), mach, and the per-strip probe from Aircraft.aeroLoads. rho and V: the air. canStall: false in Arcade air (no lift loss).
  setState(q, mach, probe, rho, V, canStall = true) {
    const { E, D, S } = this; S.fill(0); for (const e of probe) { const o = this.of.get(e.s); if (!o?.part.alive) continue; const a = o.at; S[a] = 1; S[a + 1] = e.L; S[a + 2] = e.stalled ? 1 : 0; S[a + 3] = e.a; S[a + 4] = e.aEff; }
    D[0] = q.x; D[1] = q.y; D[2] = q.z; D[3] = q.w; D[4] = mach; D[5] = rho * V * V; D[6] = canStall ? 1 : 0; E.areset(); E.flowState(this.p, put(E, D), put(E, S));
  }
  // Animate, and trace lines again while the state has changed (within budgetMs this frame). Returns ms spent tracing.
  update(dt, V, budgetMs = 4) {
    const { E, p } = this; if (!E.flowTick(p, dt, V)) return (this.busyMs = 0); const t0 = performance.now(); while (E.flowMore(p) && performance.now() - t0 <= budgetMs); return (this.busyMs = performance.now() - t0);
  }
  setMode(m) { this.E.flowMode(this.p, m); }
  dispose() { if (this.p) this.E.flowEnd(this.p); this.p = 0; }
}
