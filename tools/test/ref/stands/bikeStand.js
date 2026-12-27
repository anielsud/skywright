// the bike stand as the page made it, before kern/stands.h (tools/test/standk.js)
import * as THREE from 'three';
import { PARTS } from '../../../../src/parts.js';
import { measuresOf } from '../../../../src/partModels.js';
import { M } from '../../../../src/materials.js';
import { V, bar, Bag } from '../../../../src/partDetail.js';
import { anod, rubber } from '../../../../src/partMaterials.js';
const xCyl = (r, x0, x1, y = 0, z = 0, segs = 16) => { const g = new THREE.CylinderGeometry(r, r, Math.abs(x1 - x0), segs); g.rotateZ(Math.PI / 2); g.translate((x0 + x1) / 2, y, z); return g; };
const box = (sx, sy, sz, x, y, z) => { const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(x, y, z); return g; };
// ---------- hangar: a stand to show the bike on ----------
// Dirt frames (and any other bike) sit on a motocross box stand under the frame, the wheels just off the floor; a frame
// that asks for paddock stands (sport) gets one under each axle's ends. Sized from the built bike. Returns
// { stand (world space: add it to the scene), y (for root.position.y) } like launchStand.js uprightStage.
export function bikeStand(design, root, built) {
  root.updateMatrixWorld(true);
  const wheels = [];
  design.parts.forEach((p, i) => {
    const d = PARTS[p.id]; if (!d?.gear || d.gear.float) return;
    const W = new THREE.Matrix4(); built.at(built.tops[i], W); W.premultiply(root.matrixWorld);
    const s = Math.cbrt(Math.abs(W.determinant())), top = V().setFromMatrixPosition(W), across = measuresOf(p.id).axleHalf;
    const hub = top.clone().add(V(0, -d.gear.len * s, 0)), half = across ? across * s : built.shop.box(built.V, i).getSize(V()).x / 2;
    wheels.push({ hub, r: d.gear.r * s, half, i });
  });
  if (wheels.length < 2) return null;
  const lift = 0.04, low = Math.min(...wheels.map((w) => w.hub.y - w.r)), y = -low + lift;
  const style = design.parts.map((p) => PARTS[p.id]?.stand).find(Boolean) || 'box';
  const st = new THREE.Group(), b = new Bag(), red = M.paint(0xc8102e, 'gloss'), steel = M.steel(), rub = rubber(), dark = anod(0x2b2d31);
  wheels.sort((a, c) => a.hub.z - c.hub.z);
  if (style === 'paddock') {
    for (const w of wheels) {
      const yA = w.hub.y + y - 0.012, z = w.hub.z, back = w === wheels[0] ? -1 : 1, zb = z + back * 0.3, x = Math.max(w.half, w.r * 0.5);
      for (const sx of [-1, 1]) {
        b.add(bar(V(sx * x, 0.04, z), V(sx * x, yA - 0.04, z), 0.035, 0.035), red); // upright under the axle end
        b.add(bar(V(sx * x, yA - 0.045, z), V(sx * x, yA + 0.002, z), 0.045, 0.06, true, 10), rub); // cup it sits in
        b.add(bar(V(sx * x, 0.045, z + back * 0.02), V(sx * x, 0.045, zb), 0.035, 0.035), red); // base rail
        b.add(xCyl(0.045, sx * x - 0.022, sx * x + 0.022, 0.045, zb, 14), rub); // roller
        b.add(bar(V(sx * x, 0.06, z + back * 0.01), V(sx * x, Math.min(yA * 0.5, 0.25), zb * 0.5 + z * 0.5), 0.022, 0.022), red); // brace
      }
      b.add(xCyl(0.02, -x, x, 0.045, zb), red); b.add(xCyl(0.018, -x, x, 0.045, z), red);
      b.add(bar(V(0, 0.045, zb), V(0, 0.5, zb + back * 0.45), 0.03, 0.03, true, 10), red); // handle
      b.add(bar(V(0, 0.5, zb + back * 0.45), V(0, 0.52, zb + back * 0.5), 0.045, 0.045, true, 10), rub);
    }
  } else { // box stand under the lowest point of the bike between its wheels
    const pts = [], z0 = wheels[0].hub.z + wheels[0].r * 0.6, z1 = wheels.at(-1).hub.z - wheels.at(-1).r * 0.6, { n, p: P, part } = built.shape();
    for (let t = 0; t < n; t++) { if (wheels.some((w) => w.i === part[t])) continue; for (let q = t * 9; q < t * 9 + 9; q += 3) if (Math.abs(P[q]) < 0.12 && P[q + 2] > z0 && P[q + 2] < z1) pts.push(V(P[q], P[q + 1], P[q + 2])); }
    if (!pts.length) return { stand: st, y };
    const lowP = pts.reduce((a, c) => (c.y < a.y ? c : a)), H = lowP.y + y, zc = lowP.z, w = 0.3, d = 0.26;
    b.add(box(w + 0.04, 0.022, d + 0.04, 0, 0.011, zc), dark); // base
    b.add(box(w, 0.03, d, 0, H - 0.015, zc), red); // top
    b.add(box(w * 0.9, 0.012, d * 0.9, 0, H - 0.006 + 0.006, zc), rub); // rubber pad
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(bar(V(sx * w * 0.45, 0.02, zc + sz * d * 0.45), V(sx * w * 0.42, H - 0.03, zc + sz * d * 0.42), 0.03, 0.03), red);
    for (const sx of [-1, 1]) b.add(bar(V(sx * w * 0.45, 0.04, zc - d * 0.45), V(sx * w * 0.42, H - 0.04, zc + d * 0.42), 0.018, 0.018, true, 6), steel);
  }
  b.to(st); st.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { stand: st, y };
}
