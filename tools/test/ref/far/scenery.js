// The rivers, ripples and cables of src/realBuildings.js and fieldK.js's latticeK as they were before they went into C++ (tools/test/farportk.js).
import * as THREE from 'three';
import { mulberry32 } from '../../../../src/noise.js';
import { waveNormals } from '../../../../src/waves.js';
import { fieldOf, heightGrid } from '../../../../src/fieldK.js';

export class Was {
  constructor(w, group) { this.w = w; this.group = group; }
  buildCables(list) {
    const W = this.w, pts = [];
    for (const [kind, flat] of list) {
      for (let k = 0; k + 3 < flat.length; k += 2) {
        const ax = flat[k], az = flat[k + 1], bx = flat[k + 2], bz = flat[k + 3], L = Math.hypot(bx - ax, bz - az); if (L < 5) continue;
        const ha = W.sampleGrid(ax, az) + 12, hb = W.sampleGrid(bx, bz) + 12, segs = Math.max(4, Math.ceil(L / 40));
        for (const side of kind === 2 ? [0] : [-3, 3]) {
          const nx = -(bz - az) / L * side, nz = (bx - ax) / L * side;
          let prev = null;
          for (let s = 0; s <= segs; s++) {
            const t = s / segs, x = ax + (bx - ax) * t + nx, z = az + (bz - az) * t + nz;
            let y = ha + (hb - ha) * t - Math.sin(t * Math.PI) * L * 0.035; // the sag
            y = Math.max(y, W.sampleGrid(x, z) + 3);
            if (prev) pts.push(...prev, x, y, z);
            prev = [x, y, z];
          }
        }
      }
    }
    if (!pts.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const ls = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.8 })); ls.name = 'cableCars'; /* (named: New mode's draw side, src/gfx/layers/sites.js) */ this.group.add(ls);
  }

  buildRivers(list) {
    if (!list.length) return;
    const pos = [], uv = [], idx = [];
    for (const P of list) {
      const o = pos.length / 3; let v = 0;
      P.forEach((p, i) => {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1;
        const w = p.w + 14, nx = -dz / L * w, nz = dx / L * w; // a little wider than the bed: the edges tuck under the banks
        if (i) v += Math.hypot(p.x - P[i - 1].x, p.z - P[i - 1].z);
        pos.push(p.x - nx, p.h, p.z - nz, p.x + nx, p.h, p.z + nz); uv.push(0, v / 40, w / 20, v / 40);
        if (i) { const k = o + (i - 1) * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    g.computeVertexNormals(); g.computeBoundingSphere();
    // ripples: a tileable normal map from a few plane waves, drifting downstream (update)
    const s = 128, c = document.createElement('canvas'); c.width = c.height = s;
    const cx = c.getContext('2d'), img = cx.createImageData(s, s), rr = mulberry32(17), wv = [];
    for (let k = 0; k < 24; k++) { const f = 1 + Math.floor(rr() ** 1.5 * 12), a = (rr() - 0.5) * 2.2; wv.push([Math.round(Math.sin(a) * f) || 1, Math.round(Math.cos(a) * f * 1.6), 1 / f, rr() * 6.28]); }
    waveNormals(img.data, s, wv, 0.05);
    cx.putImageData(img, 0, 0);
    const nt = new THREE.CanvasTexture(c); nt.wrapS = nt.wrapT = THREE.RepeatWrapping;
    const mat = new THREE.MeshStandardMaterial({ color: this.w.loc.river?.color ?? 0x3a5a50, roughness: 0.3, metalness: 0, normalMap: nt, normalScale: new THREE.Vector2(0.45, 0.45), envMapIntensity: 0.5 });
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true;
    this.river = m; this.group.add(m);
  }
}

// layout/rules.js latticeHeights: the hi grid's points of a chunk's lattice, then the measured ground's residuals between them
export function latticeWas(w, grid, lat, js) {
  const F = fieldOf(w.real); if (!F) return js(w, grid, lat);
  const f = grid.f || 0, nf = f ? (lat.ni - 1) * f + 1 : 0, mf = f ? (lat.nj - 1) * f + 1 : 0, o = lat.ni * lat.nj, G = new Float32Array(o + nf * mf), R = w.real.fine;
  heightGrid(w, G.subarray(0, o), { x0: grid.x0, z0: grid.z0, sx: grid.sp, i0: lat.i0, j0: lat.j0, ni: lat.ni, nj: lat.nj, snap: true });
  if (f) { const p = F.room(nf * mf * 4), t = F.place(w); F.E.fineGrid(F.p, R.x0, R.z0, R.sp, lat.i0 * f, lat.j0 * f, nf, mf, p); F.views(); G.set(new Float32Array(F.b, p, nf * mf), o); F.E.hfree(t); F.E.hfree(p); }
  return G;
}

