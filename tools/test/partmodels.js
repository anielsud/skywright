// Node suite: the parts kept as models (assets/models/parts.bin.gz, src/partModels.js) are what their builders make (tools/models/parts/): every number (to a millionth: a
// sine's last bit is not the same on every machine), name and material, at each detail, in a light, a dark and a bright colour. A builder or a helper of theirs changed: run tools/models/bake.mjs.
import * as THREE from 'three';
import { describe, listen } from '../models/encode.mjs';
listen(); /* (hears what each material is called: before any part is built) */
const { PARTS, PAINTS } = await import('../../src/parts.js'), { MODELS } = await import('../models/parts/index.mjs'), { modelIds } = await import('../../src/partModels.js');
export const nodeSuite = { files: ['src/partModels.js', 'src/*arts.js', 'src/partDetail.js', 'src/shapes.js', 'src/tubeFast.js', 'src/planeMaterials.js', 'src/materials.js', 'src/partMaterials.js', 'src/named.js', 'src/gunzip.js', 'assets/models/parts.bin.gz', 'tools/models/*.mjs', 'tools/models/parts/*.mjs', 'tools/test/partmodels.js'], headless: true };
export function cases() { return [{ id: 'the list', cost: 1 }, ...Object.keys(MODELS).map((id) => ({ id, cost: 1 }))]; }
const COLORS = [PAINTS[0] - 1, PAINTS[1] - 1, PAINTS[8] - 1]; // (a shade off the hangar's: in just the colour of its own trim a builder would join the two in one mesh)
// two descriptions, the same but for rounding: where they part, or ''
function apart(a, b, at = '') {
  if (typeof a === 'number' && typeof b === 'number') return a === b || Math.abs(a - b) <= 3e-6 * Math.max(1, Math.abs(a)) ? '' : `${at} ${a} / ${b}`;
  if (ArrayBuffer.isView(a) && a.constructor === b?.constructor && a.length === b.length) { const whole = a instanceof Uint16Array || a instanceof Uint32Array; for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && (whole || !(Math.abs(a[i] - b[i]) <= 3e-6 * Math.max(1, Math.abs(a[i]))))) return `${at}[${i}] ${a[i]} / ${b[i]}`; return ''; }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object' || ArrayBuffer.isView(a) || ArrayBuffer.isView(b)) return a === b ? '' : `${at} ${JSON.stringify(a)?.slice(0, 80)} / ${JSON.stringify(b)?.slice(0, 80)}`;
  const K = Object.keys(a), L = Object.keys(b); if (K.length !== L.length) return `${at} ${K} / ${L}`; for (const k of K) { const w = apart(a[k], b[k], `${at}.${k}`); if (w) return w; } return '';
}
// (how a node is turned as a quaternion: which of the two the file says can hang on that last bit)
const turned = (N) => N.map(({ r, ...d }) => { if (r) { const o = new THREE.Object3D(); o.rotation.set(...r); d.q = o.quaternion.toArray(); } return d; });
export async function runCase(c) {
  if (c.id === 'the list') { const a = modelIds().sort().join(), b = Object.keys(MODELS).sort().join(), no = Object.keys(PARTS).filter((id) => !PARTS[id].build); return [{ name: 'every builder has its model, every model its builder', ok: a === b && !no.length, why: a === b ? no.join() : `${a} / ${b}` }]; }
  const bad = []; let n = 0;
  for (const color of COLORS) for (const detail of [0, 1, 2]) {
    const A = describe(PARTS[c.id].build(color, { detail }), color, (v) => v), B = describe(MODELS[c.id](color, detail), color, (v) => v), w = apart(turned(A.nodes), turned(B.nodes), 'node') || apart(A.geos, B.geos, 'shape'); n += A.nodes.length;
    const m = A.objects.findIndex((q, i) => q !== B.objects[i] && !(A.mats[i][0] === B.mats[i]?.[0] && A.mats[i][0].endsWith(',1]'))); /* (a copy of its own: another copy of the same) */
    if (w) bad.push(`detail ${detail}: ${w}`); if (A.objects.length !== B.objects.length || m >= 0) bad.push(`detail ${detail}, #${color.toString(16)}: material ${m}: ${A.mats[m]?.[0]} / ${B.mats[m]?.[0]}`);
  }
  return [{ name: `${c.id}: the model is what its builder makes`, ok: !bad.length, why: bad.slice(0, 4).join('; ') || `${n} nodes` }];
}
