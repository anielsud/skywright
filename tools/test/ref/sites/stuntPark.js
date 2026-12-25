// The JavaScript as it was before kern/sitesBuild.h built it (src/stuntPark.js (its pad and where())), for tools/test/sitesk.js.
import * as THREE from 'three';
import { smoothstep, mulberry32 } from '../../../../src/noise.js';
import { V, col } from '../../../../src/stuntKit.js';
import { RT } from '../../../../src/stuntPark.js';

export class StuntPark {
  // ---- the pad ----
  // a cleared lot (packed dirt, concrete, meadow or sand) with a ragged edge (a rounded rectangle, its rim
  // wobbled by noise), patchy, with darker worn ground along the track and the real ground's colour creeping in at the rim
  pad(T) {
    const XS = this.XS, [PX, PZ] = this.L.pad, dirt = col(T.pad[0]), dirtD = col(T.pad[1]), r = mulberry32(911), nz2 = this.w.noise, real = this.w.real, cc = new THREE.Color(), c = new THREE.Color();
    const step = 6, nx = Math.round((PX * 2) / step) + 1, nz = Math.round((PZ * 2) / step) + 1, n = nx * nz, at = new Int32Array(n).fill(-1), inn = new Uint8Array(n);
    const rim = (x, z) => (Math.abs(x) / PX) ** 5 + (Math.abs(z) / PZ) ** 5 - 0.12 * nz2.fbm(x / 40 + 3, z / 40, 3); // < 1 inside
    const pos = [], color = [], uv = [], idx = [];
    for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
      const x = -PX + i * step, z = -PZ + j * step, q = rim(x, z), grit = r(); if (q >= 1) continue; /* (none of its triangles is drawn) */
      const f = nz2.fbm(x / 70, z / 70 + 11, 4), worn = Math.max(1 - Math.abs(Math.abs(z) - RT) / 16, 0) * (Math.abs(x) < XS + 10 ? 1 : 0);
      if (real) { const p = this.W(V(x, 0, z)); real.color(p.x, p.z, cc); cc.convertSRGBToLinear(); } else cc.copy(dirtD);
      c.copy(dirt).multiplyScalar(0.9 + 0.22 * f + 0.05 * grit).lerp(dirtD, 0.35 * worn); cc.lerp(c, smoothstep(1, 0.55, q));
      inn[k] = 1; at[k] = pos.length / 3; pos.push(x, 0.03, z); color.push(cc.r, cc.g, cc.b); uv.push(x * 0.11, z * 0.11);
    }
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1; if (!inn[a] || !inn[e]) continue;
      if (inn[b]) idx.push(at[a], at[e], at[b]); if (inn[d]) idx.push(at[a], at[d], at[e]);
    }
    const g = new THREE.BufferGeometry(), nrm = new Float32Array(pos.length); for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    return g;
  }

  // ---- per frame ----
  // A car in the park: boost pads push it to their speed; tells about big air and loops. Returns messages for the HUD.
  where(ac) {
    if (!this.inside(ac.x.x, ac.x.z, 20)) return null;
    const lp = this.Lp(ac.x), L = this.loopInfo, at = { x: Math.round(lp.x), z: Math.round(lp.z), site: 'park' };
    let bi = -1, bd = 64; for (let i = 0; i < L.guide.length; i++) { const p = L.guide[i].p, d = (p.x - lp.x) ** 2 + (p.y - lp.y) ** 2 + (p.z - lp.z) ** 2; if (d < bd) { bd = d; bi = i; } }
    if (bi >= L.lead) return { ...at, feature: 'loop', loop_progress: +((bi - L.lead) / (L.guide.length - 1 - L.lead)).toFixed(2) };
    if (bi >= 0) return { ...at, feature: 'loop_entry' };
    const J = this.jumpAim; if (J && lp.x <= J.x0 + 10 && lp.x >= J.x1 - 10 && Math.abs(lp.z + RT) < 14) return { ...at, feature: 'mesa_jump' };
    const bx = lp.x + this.XS, r = Math.hypot(bx, lp.z); if (bx < 0 && r > RT - 2 && r < RT + 18) return { ...at, feature: 'bowl' };
    return { ...at, feature: lp.y > 0.6 ? 'ramp' : 'track' };
  }

}
