// Parts made (or remade) in a 3D tool. tools/models/made/ID.1.glb stands in for what the builder of part ID makes at detail 1, ID.2.glb at detail 2 (close up), ID.0.glb at
// detail 0, the plain shape (the physics reads that one too). A detail without a file is the builder's. How: tools/models/made/README.md.
//   The file changes what is seen: shapes, places, materials. What the game knows of the part (seats, hinges, obstacles: userData) and its live
//   instruments stay the builder's, hung on the pieces by the number their names start with ("12 wheel").
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { FACTORY } from '../../src/partModels.js';
import { LivePanel } from '../../src/liveDisplays.js';
import { NAMED } from '../../src/named.js';
import { namesOf } from './encode.mjs';
import { readGlb, writeGlb } from './glb.mjs';

export const madeFile = (id, detail) => fileURLToPath(new URL(`./made/${id}.${detail}.glb`, import.meta.url));
const isLive = (o) => o.userData.live instanceof LivePanel, listOf = (root) => { const L = []; root.traverse((o) => L.push(o)); return L; };

// ---------- materials by name ----------
// M.steel(), PM.skin($c), N.boat.gel(16777215): what a material is asked for with, $c the part's colour. 3D tools keep 63 letters: a longer one is cut, and ends in a number of its own
const say = ([f, k, a]) => `${f}.${k}(${a.map((x) => (x === '$c' ? '$c' : x?.m ? say(x.m) : JSON.stringify(x))).join(',')})`;
const labelOf = (m, color) => { const s = say(JSON.parse(namesOf(m, color)[0])); return s.length <= 58 ? s : `${s.slice(0, 48)}#${createHash('sha1').update(s).digest('hex').slice(0, 8)}`; };
function materialOf(name, paint, known, color) {
  const n = name.replace(/\.\d{3}$/, ''); if (known.has(n)) return known.get(n); /* (.001: a 3D tool's second of a name) */
  const q = /^(M|PM|N)\.([\w.]+?)(?:\((.*)\))?$/.exec(n); if (q) { const make = FACTORY[q[1]][q[2]]; if (!make) throw new Error(`no material named ${n} in the game`); return make(...JSON.parse(`[${(q[3] || '').replaceAll('$c', String(color))}]`)); }
  const [r, g, b, a] = paint.color, c = Math.round; return NAMED['made.paint'](new THREE.Color().setRGB(r, g, b).getHex(), c(paint.metalness * 100) / 100, c(paint.roughness * 100) / 100, c(a * 100) / 100, !!paint.double);
}

const placeOf = (o) => new THREE.Matrix4().compose(o.position, o.quaternion, o.scale);

// ---------- out ----------
export function toGlb(root, color) {
  const L = listOf(root), at = new Map(), nodes = [], paints = {};
  L.forEach((o, i) => {
    if (isLive(o)) return; at.set(o, nodes.length); const d = { name: `${i} ${o.name || (o.isMesh ? 'piece' : 'group')}`, parent: at.get(o.parent) ?? -1, matrix: placeOf(o).toArray() };
    if (o.isMesh) { const M = [].concat(o.material); d.mesh = { geometry: o.geometry, many: Array.isArray(o.material), materials: M.map((m) => { const n = labelOf(m, color); paints[n] = { color: [...(m.color || new THREE.Color(1, 1, 1)).toArray(), m.transparent ? m.opacity : 1], metalness: m.metalness ?? 0, roughness: m.roughness ?? 1, double: m.side === THREE.DoubleSide }; return n; }) }; }
    nodes.push(d);
  });
  return writeGlb(nodes, paints);
}

// ---------- in ----------
const close = (a, b, e) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= e * Math.max(1, Math.abs(x)));
const sameShape = (g, h, many) => { const K = Object.keys(g.attributes); return !!g.index === !!h.index && (!g.index || close(g.index.array, h.index.array, 0)) && K.every((k) => h.attributes[k] && close(g.attributes[k].array, h.attributes[k].array, 1e-6)) && (!many || close(g.groups.flatMap((q) => [q.start, q.count]), h.groups.flatMap((q) => [q.start, q.count]), 0)); }; /* (many: a material for each of its groups; else they say nothing) */
// the builder's part with its pieces as the file has them (a piece the file left as it was stays the builder's own)
export function fromGlb(root, bytes, color) {
  const { nodes, paints } = readGlb(bytes), L = listOf(root), known = new Map(), kept = new Set(), obj = [], shape = new Map();
  for (const o of L) if (o.isMesh && !isLive(o)) for (const m of [].concat(o.material)) known.set(labelOf(m, color), m);
  for (const n of nodes) {
    const i = /^(\d+)\b/.exec(n.name), was = i && L[+i[1]] && !isLive(L[+i[1]]) && !kept.has(+i[1]) ? L[+i[1]] : null; if (was) kept.add(+i[1]);
    let o = was; if (!o || o.isMesh !== !!n.mesh && (o.isMesh || n.mesh)) { if (was) throw new Error(`"${n.name}" was ${was.isMesh ? 'a shape' : 'a group'}, and is not any more`); o = n.mesh ? new THREE.Mesh() : new THREE.Group(); o.name = n.name; if (n.mesh) { o.castShadow = o.receiveShadow = true; } }
    if (n.mesh) {
      const { geometry: g, materials: M } = n.mesh; if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); if (!shape.has(g)) shape.set(g, was && sameShape(was.geometry, g, Array.isArray(was.material)) ? was.geometry : g);
      o.geometry = shape.get(g); const mine = was ? [].concat(was.material) : [], ms = M.map((q, k) => (mine[k] && labelOf(mine[k], color) === q.replace(/\.\d{3}$/, '') ? mine[k] : materialOf(q, paints[q], known, color))); o.material = was && Array.isArray(was.material) || ms.length > 1 ? ms : ms[0];
    }
    if (!close(placeOf(o).elements, n.matrix, 1e-6)) { new THREE.Matrix4().fromArray(n.matrix).decompose(o.position, o.quaternion, o.scale); o.updateMatrix(); }
    const on = n.parent < 0 ? null : obj[n.parent]; if (on && o.parent !== on) on.add(o); else if (!on && o !== root) { if (o.parent === null) root.add(o); } obj.push(o);
  }
  if (!kept.has(0)) throw new Error('the piece whose name starts with 0, the part itself, is gone');
  const held = new Set(); const hold = (v, seen) => { if (!v || typeof v !== 'object' || seen.has(v)) return; seen.add(v); if (v.isObject3D) return held.add(v); if (v.isMaterial || v.isBufferGeometry || ArrayBuffer.isView(v)) return; for (const x of Object.values(v)) hold(x, seen); }; for (const o of L) for (const [k, v] of Object.entries(o.userData)) if (k !== 'live') hold(v, new Set());
  L.forEach((o, i) => { if (kept.has(i) || isLive(o)) return; if (held.has(o) || o.children.some((c) => isLive(c))) throw new Error(`"${i} ${o.name}" is gone, and the game moves it or hangs something on it`); o.removeFromParent(); });
  return root;
}
export function made(id, detail, root, color) { const f = madeFile(id, detail); if (!existsSync(f)) return root; try { return fromGlb(root, readFileSync(f), color); } catch (e) { e.message = `tools/models/made/${id}.${detail}.glb: ${e.message}`; throw e; } }
