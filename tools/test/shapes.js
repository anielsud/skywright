// Node suite: src/shapes.js and src/tubeFast.js (the vehicles' cuts, caps, walls, lofts and tubes over typed arrays) make the
// geometry of the list versions they replaced (kept here) and of three's TubeGeometry: every value, every index.
import * as THREE from 'three';
import '../../src/threeFast.js';
import * as N from '../../src/shapes.js';
import { tubeOf } from '../../src/tubeFast.js';
import { mergeGeometries as three } from '../../vendor/addons/BufferGeometryUtils.js';
import { PARTS } from '../../src/parts.js';
export const nodeSuite = { files: ['src/shapes.js', 'src/tubeFast.js', 'src/threeFast.js', 'src/partDetail.js', 'tools/test/shapes.js'] };
export const cases = () => [{ id: 'tubes' }, { id: 'lofts' }, { id: 'parts', cost: 3 }];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const OLD = (() => {
  function fixNormals(g) {
    const n = g.attributes.normal, p = g.attributes.position; if (!n) return g;
    let c = null;
    for (let i = 0; i < n.count; i++) {
      const x = n.getX(i), y = n.getY(i), z = n.getZ(i), l = Math.hypot(x, y, z);
      if (l > 1e-6 && Number.isFinite(l)) continue;
      if (!c) { g.computeBoundingBox(); c = g.boundingBox.getCenter(new THREE.Vector3()); }
      const d = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)).sub(c); if (d.lengthSq() < 1e-12) d.set(0, 1, 0); d.normalize();
      n.setXYZ(i, d.x, d.y, d.z);
    }
    n.needsUpdate = true; return g;
  }
  function pipe(pts, r, segs = 6, steps = 0) {
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), steps || pts.length * 5, r, segs, false), T = g.parameters.tubularSegments, R = segs, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    const pos = Array.from(P.array), nrm = Array.from(N.array), uv = Array.from(U.array), idx = Array.from(g.index.array), c = g.parameters.path;
    for (const [ring, t, flip] of [[0, 0, false], [T, 1, true]]) {
      const p = c.getPointAt(t), d = c.getTangentAt(t).multiplyScalar(flip ? 1 : -1), ci = pos.length / 3; pos.push(p.x, p.y, p.z); nrm.push(d.x, d.y, d.z); uv.push(t, 0.5);
      for (let i = 1; i <= R; i++) { const a = ring * (R + 1) + i - 1, b = a + 1; if (flip) idx.push(b, a, ci); else idx.push(a, b, ci); }
    }
    const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); o.setIndex(idx);
    return o;
  }
  function ringLoft(rings, capStart = false, capEnd = false) {
    const n = rings[0].length, pos = [], idx = [];
    for (const r of rings) for (const p of r) pos.push(p.x, p.y, p.z);
    const ctr = (r) => r.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / r.length);
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < n; i++) {
      const a = k * n + i, b = k * n + ((i + 1) % n), c = (k + 1) * n + ((i + 1) % n), d = (k + 1) * n + i;
      idx.push(a, b, c, a, c, d);
    }
    const k = Math.floor((rings.length - 1) / 2), A = rings[k][0], B = rings[k][1], C = rings[k + 1][1];
    if (B.clone().sub(A).cross(C.clone().sub(A)).dot(A.clone().sub(ctr(rings[k]))) < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    const cap = (k, k2) => {
      const c = ctr(rings[k]), away = c.clone().sub(ctr(rings[k2])), ci = pos.length / 3; pos.push(c.x, c.y, c.z);
      const a = rings[k][0], b = rings[k][1], flip = b.clone().sub(c).cross(a.clone().sub(c)).dot(away) < 0;
      for (let i = 0; i < n; i++) { const a = k * n + i, b = k * n + ((i + 1) % n); flip ? idx.push(ci, a, b) : idx.push(ci, b, a); }
    };
    if (capStart) cap(0, 1);
    if (capEnd) cap(rings.length - 1, rings.length - 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  function clipGeometry(geo, val) {
    const idx = geo.index ? geo.index.array : [...Array(geo.attributes.position.count).keys()];
    const names = Object.keys(geo.attributes), src = names.map((k) => geo.attributes[k]), arr = src.map((a) => Array.from(a.array));
    let count = geo.attributes.position.count; const cache = new Map(), out = [];
    let any = false; for (let i = 0; i < val.length; i++) if (val[i] < 0) { any = true; break; }
    if (!any) return null;
    const cut = (a, b) => {
      const key = a < b ? a * 1e7 + b : b * 1e7 + a; if (cache.has(key)) return cache.get(key);
      const t = val[a] / (val[a] - val[b]), n = count++;
      src.forEach((A, k) => { const s = A.itemSize, d = arr[k]; for (let c = 0; c < s; c++) d.push(d[a * s + c] + (d[b * s + c] - d[a * s + c]) * t); if (names[k] === 'normal') { const o = n * 3, l = Math.hypot(d[o], d[o + 1], d[o + 2]) || 1; d[o] /= l; d[o + 1] /= l; d[o + 2] /= l; } });
      cache.set(key, n); return n;
    };
    for (let i = 0; i < idx.length; i += 3) {
      const tri = [idx[i], idx[i + 1], idx[i + 2]], ins = tri.map((v) => val[v] < 0), nIn = ins.filter(Boolean).length;
      if (!nIn) { out.push(...tri); continue; }
      if (nIn === 3) continue;
      const poly = [];
      for (let e = 0; e < 3; e++) { const a = tri[e], b = tri[(e + 1) % 3]; if (!ins[e]) poly.push(a); if (ins[e] !== ins[(e + 1) % 3]) poly.push(cut(a, b)); }
      for (let k = 1; k < poly.length - 1; k++) out.push(poly[0], poly[k], poly[k + 1]);
    }
    const g = new THREE.BufferGeometry();
    names.forEach((k, j) => g.setAttribute(k, new THREE.Float32BufferAttribute(arr[j], src[j].itemSize)));
    g.setIndex(out); return g;
  }
  const posKey = (x, y, z) => { const a = Math.round(x * 4e3) + 65536, b = Math.round(y * 4e3) + 65536, c = Math.round(z * 4e3) + 65536; return a >= 0 && a < 131072 && b >= 0 && b < 131072 && c >= 0 && c < 131072 ? a + b * 131072 + c * 17179869184 : `${a},${b},${c}`; };
  function openEdges(geo) {
    const P = geo.attributes.position, n = P.count, key = new Map(), weld = new Int32Array(n);
    for (let i = 0; i < n; i++) { const k = posKey(P.getX(i), P.getY(i), P.getZ(i)); let j = key.get(k); if (j === undefined) { j = key.size; key.set(k, j); } weld[i] = j; }
    const tri = geo.index ? Array.from(geo.index.array) : [...Array(n).keys()], dir = new Map();
    for (let t = 0; t < tri.length; t += 3) for (let e = 0; e < 3; e++) { const a = tri[t + e], b = tri[t + (e + 1) % 3]; if (weld[a] !== weld[b]) dir.set(weld[a] * 1e7 + weld[b], [a, b]); }
    const edges = [];
    for (const [k, ab] of dir) { const wa = Math.floor(k / 1e7), wb = k % 1e7; if (!dir.has(wb * 1e7 + wa)) edges.push(ab); }
    return { tri, weld, edges, nw: key.size };
  }
  function capHoles(geo) {
    const { tri, weld, edges, nw } = openEdges(geo); if (!edges.length) return geo;
    const par = new Int32Array(nw).map((_, i) => i), find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    for (const [a, b] of edges) par[find(weld[a])] = find(weld[b]);
    const loops = new Map(); for (const e of edges) { const r = find(weld[e[0]]); if (!loops.has(r)) loops.set(r, []); loops.get(r).push(e); }
    const names = Object.keys(geo.attributes).filter((k) => k !== 'normal'), arr = names.map((k) => Array.from(geo.attributes[k].array)), P = geo.attributes.position;
    let count = P.count; const out = tri.slice();
    for (const es of loops.values()) {
      const c = count++;
      names.forEach((k, j) => { const s = geo.attributes[k].itemSize, d = arr[j]; for (let q = 0; q < s; q++) { let m = 0; for (const [a] of es) m += d[a * s + q]; d.push(m / es.length); } });
      for (const [a, b] of es) out.push(b, a, c);
    }
    const g = new THREE.BufferGeometry(); names.forEach((k, j) => g.setAttribute(k, new THREE.Float32BufferAttribute(arr[j], geo.attributes[k].itemSize)));
    g.setIndex(out); g.computeVertexNormals(); return g;
  }
  function shell(geo, t, innerMat = null) {
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const { tri, weld, edges, nw } = openEdges(geo), P = geo.attributes.position, N = geo.attributes.normal, n = P.count;
    const wn = new Float32Array(nw * 3); for (let i = 0; i < n; i++) { const w = weld[i] * 3; wn[w] += N.getX(i); wn[w + 1] += N.getY(i); wn[w + 2] += N.getZ(i); }
    const names = Object.keys(geo.attributes), arr = names.map((k) => Array.from(geo.attributes[k].array));
    names.forEach((k, j) => {
      const s = geo.attributes[k].itemSize, d = arr[j];
      for (let i = 0; i < n; i++) {
        const w = weld[i] * 3, l = Math.hypot(wn[w], wn[w + 1], wn[w + 2]) || 1;
        for (let q = 0; q < s; q++) {
          let v = d[i * s + q];
          if (k === 'position') v -= (wn[w + q] / l) * t; else if (k === 'normal') v = -wn[w + q] / l;
          d.push(v);
        }
      }
    });
    const out = tri.slice(), inner = [];
    for (let i = 0; i < tri.length; i += 3) inner.push(tri[i] + n, tri[i + 2] + n, tri[i + 1] + n);
    const rim = []; for (const [a, b] of edges) rim.push(b, a, a + n, b, a + n, b + n);
    const g = new THREE.BufferGeometry(); names.forEach((k, j) => g.setAttribute(k, new THREE.Float32BufferAttribute(arr[j], geo.attributes[k].itemSize)));
    if (innerMat) { g.setIndex([...out, ...rim, ...inner]); g.addGroup(0, out.length + rim.length, 0); g.addGroup(out.length + rim.length, inner.length, 1); }
    else g.setIndex([...out, ...rim, ...inner]);
    return g;
  }
  return { fixNormals, pipe, ringLoft, clipGeometry, capHoles, shell };
})();
const same = (a, b) => a.length === b.length && a.constructor === b.constructor && a.every((v, i) => Object.is(v, b[i]));
// what differs between two geometries, or ''
function diff(a, b) {
  if (!a || !b) return a === b ? '' : 'one is null'; if (Object.keys(a.attributes).join() !== Object.keys(b.attributes).join()) return 'names';
  for (const k in a.attributes) if (!same(a.attributes[k].array, b.attributes[k].array)) return k; if (!!a.index !== !!b.index || (a.index && !same(a.index.array, b.index.array))) return 'index';
  return JSON.stringify(a.groups) === JSON.stringify(b.groups) ? '' : 'groups';
}
export function runCase(c) {
  let s = 7, n = 0; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1, bad = new Map(), eq = (what, a, b) => { n++; const d = diff(a, b); if (d) bad.set(what + ' ' + d, (bad.get(what + ' ' + d) || 0) + 1); };
  if (c.id === 'tubes') for (let i = 0; i < 120; i++) {
    const m = 2 + (i % 7), flat = i % 3 === 0, pts = Array.from({ length: m }, () => V(R(), flat ? 0 : R(), flat && i % 2 ? 0 : R())); if (i % 11 === 0) pts.splice(1, 0, pts[0].clone()); if (i % 13 === 0) pts.forEach((p, k) => p.set(0, 0, k));
    const segs = 3 + (i % 9), steps = 1 + ((i * 7) % 40), old = (cl) => new THREE.CatmullRomCurve3(pts, cl);
    eq('pipe', OLD.pipe(pts, 0.03, segs, steps), tubeOf(old(false), steps, 0.03, segs, false, true));
    for (const cl of [false, true]) for (const loop of [false, true]) if (!cl || pts.length > 2) { const T = new THREE.TubeGeometry(old(cl), steps, 0.1, segs, loop), g = tubeOf(old(cl), steps, 0.1, segs, loop); eq('tube' + (cl ? ' closed' : '') + (loop ? ' loop' : ''), T, g); if (g.type !== T.type || g.parameters.tubularSegments !== steps) bad.set('tube parameters', 1); }
    eq('chordal', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'chordal'), steps, 0.1, segs), tubeOf(new THREE.CatmullRomCurve3(pts, false, 'chordal'), steps, 0.1, segs));
  } else if (c.id === 'lofts') for (let i = 0; i < 200; i++) {
    const nr = 2 + (i % 6), m = 3 + (i % 9), inv = i % 2 ? -1 : 1, rings = Array.from({ length: nr }, (_, j) => { const r = i % 17 === 0 && j === nr - 1 ? 0 : 1 + R() * 0.3; return Array.from({ length: m }, (_, k) => V(Math.cos(k / m * 6.283 * inv) * r + R() * 0.05, Math.sin(k / m * 6.283 * inv) * r, j + R() * 0.1)); });
    const a = OLD.ringLoft(rings, !!(i & 1), !!(i & 2)), b = N.loft(rings, !!(i & 1), !!(i & 2)); eq('loft', a, b); eq('caps', OLD.capHoles(a), N.cap(b)); eq('wall', OLD.shell(a, 0.02), N.thicken(b, 0.02, false)); eq('wall in two', OLD.shell(a, 0.02, true), N.thicken(b, 0.02, true));
  } else { const kin = new Map(); Object.keys(PARTS).filter((_, i) => i % 5 === 0).forEach((id) => PARTS[id].build(PARTS[id].color, { detail: 2 }).traverse((o) => {
    const g = o.geometry; if (!o.isMesh || o.isSkinnedMesh || !g.attributes.position?.count || g.attributes.position.count > 6000 || !(g.attributes.position.array instanceof Float32Array)) return;
    const P = g.attributes.position, d = V(R(), R(), R()).normalize(); g.computeBoundingBox(); const m = g.boundingBox.getCenter(V()).dot(d), v = Float32Array.from({ length: P.count }, (_, i) => P.getX(i) * d.x + P.getY(i) * d.y + P.getZ(i) * d.z - m);
    eq('cut', OLD.clipGeometry(g, v), N.clip(g, v)); eq('uncut', OLD.clipGeometry(g, v.map(() => 1)), N.clip(g, v.map(() => 1))); eq('caps', OLD.capHoles(g), N.cap(g)); eq('wall', OLD.shell(g, 0.01, true), N.thicken(g, 0.01, true));
    const x = g.clone(), y = g.clone(), A = x.attributes.normal; if (A) { for (let i = 0; i < A.count; i += 7) { A.setXYZ(i, 0, i % 2 ? NaN : 0, 0); y.attributes.normal.setXYZ(i, 0, i % 2 ? NaN : 0, 0); } eq('normals mended', OLD.fixNormals(x), N.fixNormals(y)); }
    const k = Object.keys(g.attributes).join() + !!g.index; if (!kin.has(k)) kin.set(k, []); kin.get(k).push(g);
  })); for (const L of kin.values()) eq('joined', three(L), N.mergeGeometries(L)); const big = new THREE.PlaneGeometry(1, 1, 199, 199); eq('joined past 65535', three([big, big]), N.mergeGeometries([big, big])); eq('joined in groups', three([big, big], true), N.mergeGeometries([big, big], true)); }
  return [{ name: `${c.id}: the vehicles' shape makers give the list versions' geometry`, ok: n > 0 && !bad.size, why: bad.size ? [...bad].map(([k, v]) => `${k}: ${v}`).join(', ') : `${n} compared` }];
}
