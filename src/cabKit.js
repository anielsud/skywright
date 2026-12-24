// Cab kit's materials and pictures (what is built with them: tools/models/parts/cabkit.mjs): the small furniture of enclosed cabs (the monster truck's cab, the fireboat's wheelhouse, the helicopter's
// bubble), taken from what real ones carry: instrument faces, screens, radios and switch panels, all drawn on one
// texture atlas so a whole dashboard is one material (one draw call, a little self-lit like a real backlit panel);
// gauges with bezels, toggle switches and knobs as geometry where the eye goes; a racing containment seat, harness
// webbing and foam padding for roll-cage tubes.
//
// Faces are placed with a matrix whose local +Z points out of the panel towards the viewer (faceM), so a face built in
// local XY (a PlaneGeometry, a CircleGeometry) lies flat on the panel.
import * as THREE from 'three';
import { mergeGeometries } from './shapes.js';
import { mergeVertices } from './mergeVerts.js';
import { V, ringLoft, pipe } from './partDetail.js';
import { named } from './named.js';
import { picture } from './pictures.js';
import { finish } from './materialMerge.js';

const cache = new Map();
const cached = (k, make) => { if (!cache.has(k)) cache.set(k, make()); return cache.get(k); };

// ---------- the atlas ----------
export const S = 1024;
// tile rects [x, y, w, h] in atlas pixels (canvas y down)
export const TILE = {
  gauge: [0, 0, 256, 256], tach: [256, 0, 256, 256], chart: [512, 0, 256, 256], radar: [768, 0, 256, 256],
  engine: [0, 256, 256, 256], switches: [256, 256, 512, 256], vhf: [768, 256, 256, 128], monitor: [768, 384, 256, 128],
  avionics: [0, 512, 256, 512], annun: [256, 512, 256, 64], heliSw: [256, 576, 256, 128], digi: [512, 512, 256, 128],
  ai: [768, 512, 256, 256], alt: [512, 640, 256, 256], compass: [256, 704, 256, 256], plate: [768, 768, 256, 256], placard: [512, 896, 256, 128],
};
// solid swatches (pixel offsets in the attitude tile's corners): the needles' colours, and white for vertex-tinted pieces
export const SWATCH = { white: [4, 4], orange: [22, 4], hub: [4, 22] };
export const swatchUV = (k) => { const [x, y] = TILE.ai, [u, v] = SWATCH[k]; return [(x + u + 7) / S, 1 - (y + v + 7) / S]; };
export const WHITE_UV = swatchUV('white');
export const atlasMat = named('cab.atlasMat', () => {
  const t = picture('cab', { srgb: true, anisotropy: 4 });
  return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.55, metalness: 0, roughness: 0.35 });
});

// ---------- placing things on a panel ----------
// a box, centre c (local to m), size s
export function box(bag, m, c, s, mat) { const g = new THREE.BoxGeometry(...s); g.translate(...c); if (m) g.applyMatrix4(m); bag.add(g, mat); return g; }

// ---------- materials ----------
export const blackM = named('cab.blackM', () => kind('powder', new THREE.MeshStandardMaterial({ color: 0x141518, metalness: 0.2, roughness: 0.55 })));
export const satinBlack = named('cab.satinBlack', () => kind('powder', new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.1, roughness: 0.62 })));
// powder-coated / anodised sheet aluminium (dash panels, door cards, floor plates)
export const sheetAlu = named('cab.sheetAlu', (c) => kind('brushed', new THREE.MeshStandardMaterial({ color: c, metalness: 0.85, roughness: 0.42, roughnessMap: brushed() })), 0x9aa0a8);
export const carbon = named('cab.carbon', () => { const t = carbonTex(); return kind('carbon', new THREE.MeshPhysicalMaterial({ color: 0x2a2c30, map: t, metalness: 0.2, roughness: 0.38, clearcoat: 0.9, clearcoatRoughness: 0.12 })); });
// suede / race fabric (seat inserts, harness pads)
export const suede = named('cab.suede', (c) => kind('fabric', new THREE.MeshPhysicalMaterial({ color: c, metalness: 0, roughness: 0.95, sheen: 0.6, sheenRoughness: 0.7, sheenColor: new THREE.Color(0.25, 0.25, 0.25) })), 0x202124);
export const webbing = named('cab.webbing', (c) => kind('fabric', new THREE.MeshStandardMaterial({ color: c, metalness: 0, roughness: 0.8 })));
export const foam = named('cab.foam', (c) => kind('foam', new THREE.MeshStandardMaterial({ color: c, metalness: 0, roughness: 0.98 })), 0x1a1b1d);
// diamond tread plate (a race truck's floor): a bump map of raised diamonds on brushed aluminium, box uvs (repeat set per use)
export const treadPlate = named('cab.treadPlate', () => {
  const t = picture('cab-tread', { repeat: [30, 30] });
  return kind('floor', new THREE.MeshStandardMaterial({ color: 0xb4b9c0, metalness: 0.9, roughness: 0.35, bumpMap: t, bumpScale: 3, roughnessMap: brushed() }));
});
const brushed = () => cached('ckBrushed', () => picture('cab-brushed', { repeat: [1, 1] }));
const carbonTex = () => picture('cab-carbon', { srgb: true, repeat: [6, 6] });

// ---------- seats, belts, padding ----------
// A moulded seat shell lofted along a spine (frames: { o, N, hw, f }: o a point on the occupant's surface on the
// seat's centre line, N the unit normal towards the occupant there, hw the shell's half-width, f how far its side
// walls rise above that surface). Its section, across x and along N (n), is one closed U, every corner rounded (so
// smoothed normals never fold over a sharp edge): a rolled rim on each side wall (radius t / 2), the outer face
// down the side and round under the back (n = -c - t, bowed out by `bulge` in the middle), the inner face down the
// wall to the padding's bed at n = -c. Faces wind outwards; the outer half (rim tops, sides, back) takes `outer`, the
// inner half (rims' insides, walls, bed) `inner`; flat caps close the ends (each triangle turned to face away).
export function shellLoft(bag, frames, { c, t, R = 0.05, Ri = 0.03, bulge = 0.006 }, outer, inner) {
  const rr = t / 2, c45 = Math.SQRT1_2, nb = -c - t;
  const sec = (hw, f) => {
    const L = -hw + rr, Rx = hw - rr, Rc = Math.min(R, hw * 0.45), Ic = Math.min(Ri, (hw - t) * 0.45);
    return [[L, f + rr], [L - rr * c45, f + rr * c45], [-hw, f], [-hw, nb + Rc], [-hw + Rc * (1 - c45), nb + Rc * (1 - c45)], [-hw + Rc, nb], [0, nb - bulge],
      [hw - Rc, nb], [hw - Rc * (1 - c45), nb + Rc * (1 - c45)], [hw, nb + Rc], [hw, f], [Rx + rr * c45, f + rr * c45], [Rx, f + rr], // (12: outer ends)
      [Rx - rr * c45, f + rr * c45], [hw - t, f], [hw - t, -c + Ic], [hw - t - Ic * (1 - c45), -c + Ic * (1 - c45)], [hw - t - Ic, -c], [0, -c],
      [-(hw - t - Ic), -c], [-(hw - t - Ic * (1 - c45)), -c + Ic * (1 - c45)], [-(hw - t), -c + Ic], [-hw + t, f], [L + rr * c45, f + rr * c45]];
  };
  const X = V(1, 0, 0), secs = frames.map((fr) => sec(fr.hw, fr.f)), K = secs[0].length;
  const pt = (k, i) => frames[k].o.clone().addScaledVector(X, secs[k][i][0]).addScaledVector(frames[k].N, secs[k][i][1]);
  const strip = (ids, mat) => {
    const pos = [], uv = [], idx = [], n = ids.length; let v = 0; // (uvs in metres / 0.6 along the section and the spine: the carbon weave's scale)
    for (let k = 0; k < frames.length; k++) { if (k) v += frames[k].o.distanceTo(frames[k - 1].o); let u = 0, q = null; for (const i of ids) { const p = pt(k, i); if (q) u += p.distanceTo(q); q = p; pos.push(p.x, p.y, p.z); uv.push(u / 0.6, v / 0.6); } }
    for (let k = 0; k < frames.length - 1; k++) for (let j = 0; j < n - 1; j++) { const a = k * n + j, b = a + 1, cc = b + n, d = a + n; idx.push(a, b, cc, a, cc, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); bag.add(g, mat);
  };
  strip([...Array(13).keys()], outer); strip([...Array(K - 11).keys()].map((i) => (i + 12) % K), inner); // (round to point 0 again: the inner face meets the outer on both lips)
  for (const [k, k2] of [[0, 1], [frames.length - 1, frames.length - 2]]) {
    const q = secs[k], away = frames[k].o.clone().sub(frames[k2].o), tris = THREE.ShapeUtils.triangulateShape(q.map(([x, n]) => new THREE.Vector2(x, n)), []), pos = [];
    for (const tr of tris) { const [A, B, C] = tr.map((i) => pt(k, i)), flip = B.clone().sub(A).cross(C.clone().sub(A)).dot(away) < 0; for (const p of flip ? [A, C, B] : [A, B, C]) pos.push(p.x, p.y, p.z); }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cg.computeVertexNormals(); bag.add(cg, outer);
  }
}
// the seat's own frame: x across, s up the back's line, d behind its face (as seatGeo's surfaces), at `at` raked by tilt
export const seatM = ([ax, ay, az], tilt) => new THREE.Matrix4().makeBasis(V(1, 0, 0), V(0, Math.cos(tilt), Math.sin(tilt)), V(0, -Math.sin(tilt), Math.cos(tilt))).setPosition(ax, ay, az + 0.02);
export const stitchM = named('cab.stitchM', () => new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0, roughness: 0.8 }));
// a flat belt (webbing) along points, width wd, thickness th, its flat face turned towards `n` (or flat on the way)
export function strap(bag, pts, wd, th, mat, n = V(0, 0, 1)) {
  const rings = [];
  for (let i = 0; i < pts.length; i++) {
    const t = (i < pts.length - 1 ? pts[i + 1].clone().sub(pts[i]) : pts[i].clone().sub(pts[i - 1])).normalize();
    const side = t.clone().cross(n).normalize(), nn = side.clone().cross(t).normalize(), p = pts[i];
    rings.push([p.clone().addScaledVector(side, wd / 2).addScaledVector(nn, th / 2), p.clone().addScaledVector(side, -wd / 2).addScaledVector(nn, th / 2), p.clone().addScaledVector(side, -wd / 2).addScaledVector(nn, -th / 2), p.clone().addScaledVector(side, wd / 2).addScaledVector(nn, -th / 2)]);
  }
  bag.add(ringLoft(rings, true, true), mat);
}
export { mergeGeometries, pipe };
// leather upholstery (light aircraft and helicopter seats): a soft sheen, a fine grain from the roughness
export const leather = named('cab.leather', (c) => kind('leather', new THREE.MeshPhysicalMaterial({ color: c, metalness: 0, roughness: 0.55, sheen: 0.4, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.35, 0.35, 0.35), clearcoat: 0.15, clearcoatRoughness: 0.4 })), 0x8d9096);
// An upholstered cushion: a rounded box (corner radius r) whose faces bulge out by `bulge`, with `pleats` channels sewn
// across its front (-z) face. Centred on the origin, w x h x d. (As the boats' cushions.) seg: the box's segments
// (fewer for small pads: tablet triangles).
export function cushion(w, h, d, r = 0.04, bulge = 0.015, pleats = 0, seg = [12, 10, 8]) {
  const g = new THREE.BoxGeometry(w, h, d, ...seg), p = g.attributes.position, hw = w / 2, hh = h / 2, hd = d / 2, q = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    q.fromBufferAttribute(p, i); c.set(THREE.MathUtils.clamp(q.x, -hw + r, hw - r), THREE.MathUtils.clamp(q.y, -hh + r, hh - r), THREE.MathUtils.clamp(q.z, -hd + r, hd - r));
    const n = q.clone().sub(c); const L = n.length() || 1; n.divideScalar(L); q.copy(c).addScaledVector(n, r);
    const ux = q.x / hw, uy = q.y / hh, uz = q.z / hd;
    q.addScaledVector(n, bulge * Math.max(0, 1 - ux * ux) * Math.max(0, 1 - uy * uy) * Math.max(0, 1 - uz * uz) * 4);
    if (pleats && n.z < -0.5) { const t = (q.y / h + 0.5) * (pleats + 1); q.z += 0.01 * Math.exp(-(((t - Math.round(t)) / 0.08) ** 2)) * (Math.round(t) > 0 && Math.round(t) <= pleats ? 1 : 0); }
    p.setXYZ(i, q.x, q.y, q.z);
  }
  g.deleteAttribute('normal'); g.deleteAttribute('uv'); const m = mergeVertices(g, 1e-4); m.computeVertexNormals(); return m;
}

// ---------- surfaces: grain, wear and occlusion from the cab's shape ----------
// Real cab surfaces are never flat colour: powder coat and moulded plastic have a fine orange-peel and a mottle,
// brushed aluminium streaks, fabric a weave, foam pores, leather a grain, floors scuffs where feet go. Each kit
// material carries its kind (userData.cabKind); cabFinish() gives every interior mesh of a cab a variant of its
// material that adds, from the position (no uvs needed, nothing to load): colour and roughness noise and a bump from the
// same field. The kind goes per vertex, so a cab's surfaces share their draws (matLook.js finish; High and Ultra).
export function kind(k, m) { m.userData.cabKind = k; return m; }
const KINDS = ['powder', 'brushed', 'fabric', 'foam', 'leather', 'rubber', 'gel', 'carbon', 'floor'];
// (box: the cab's inside, which shaded its corners before the cabin's own light was worked out; still asked with, by the stored parts)
export const finished = named('cab.finish', (base, kd) => { const v = base.clone(); v.userData = {}; return finish(v, KINDS.indexOf(kd)); });

// ---------- screens, glass, screws, placards ----------
export const screenGlass = named('cab.screenGlass', () => new THREE.MeshPhysicalMaterial({ color: 0x0a0c0e, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.14, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.4, depthWrite: false }));
export const screwM = named('cab.screwM', () => new THREE.MeshStandardMaterial({ color: 0x9a9fa6, metalness: 1, roughness: 0.35 }));
export const seamM = named('cab.seamM', () => new THREE.MeshStandardMaterial({ color: 0x08090a, metalness: 0, roughness: 0.9 }));
