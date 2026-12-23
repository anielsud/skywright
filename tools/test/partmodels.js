// Node suite: the parts kept as models (assets/models/parts.bin.gz, src/partModels.js) are what their builders make (tools/models/parts/): every number, name and
// material, at each detail, in a light, a dark and a bright colour. A builder or a helper of theirs changed: run tools/models/bake.mjs.
import { describe, digest, listen } from '../models/encode.mjs';
listen(); /* (hears what each material is called: before any part is built) */
const { PARTS, PAINTS } = await import('../../src/parts.js'), { MODELS } = await import('../models/parts/index.mjs'), { modelIds } = await import('../../src/partModels.js');
export const nodeSuite = { files: ['src/partModels.js', 'src/*arts.js', 'src/partDetail.js', 'src/shapes.js', 'src/tubeFast.js', 'src/planeMaterials.js', 'src/materials.js', 'src/partMaterials.js', 'src/named.js', 'src/gunzip.js', 'assets/models/parts.bin.gz', 'tools/models/*.mjs', 'tools/models/parts/*.mjs', 'tools/test/partmodels.js'], headless: true };
export function cases() { return [{ id: 'the list', cost: 1 }, ...Object.keys(MODELS).map((id) => ({ id, cost: 1 }))]; }
const COLORS = [PAINTS[0] - 1, PAINTS[1] - 1, PAINTS[8] - 1]; // (a shade off the hangar's: in just the colour of its own trim a builder would join the two in one mesh)
export async function runCase(c) {
  if (c.id === 'the list') { const a = modelIds().sort().join(), b = Object.keys(MODELS).sort().join(), no = Object.keys(PARTS).filter((id) => !PARTS[id].build); return [{ name: 'every builder has its model, every model its builder', ok: a === b && !no.length, why: a === b ? no.join() : `${a} / ${b}` }]; }
  const bad = []; let n = 0;
  for (const color of COLORS) for (const detail of [0, 1, 2]) {
    const A = describe(PARTS[c.id].build(color, { detail }), color, digest), B = describe(MODELS[c.id](color, detail), color, digest); n += A.nodes.length;
    const at = A.nodes.findIndex((d, i) => JSON.stringify(d) !== JSON.stringify(B.nodes[i])), g = A.geos.findIndex((d, i) => JSON.stringify(d) !== JSON.stringify(B.geos[i]));
    const m = A.objects.findIndex((q, i) => q !== B.objects[i] && !(A.mats[i][0] === B.mats[i]?.[0] && A.mats[i][0].endsWith(',1]'))); /* (a copy of its own: another copy of the same) */
    if (A.nodes.length !== B.nodes.length || at >= 0) bad.push(`detail ${detail}: ${A.nodes.length} / ${B.nodes.length} nodes, the first apart ${at}`); if (A.geos.length !== B.geos.length || g >= 0) bad.push(`detail ${detail}: shape ${g}`); if (A.objects.length !== B.objects.length || m >= 0) bad.push(`detail ${detail}, #${color.toString(16)}: material ${m}: ${A.mats[m]?.[0]} / ${B.mats[m]?.[0]}`);
  }
  return [{ name: `${c.id}: the model is what its builder makes`, ok: !bad.length, why: bad.slice(0, 4).join('; ') || `${n} nodes` }];
}
