/* Node suite (#642 D1): the warm-up manifest. Every render-core layer's OUTPUTS (static data next to it, src/gfx/LAYERS.md
   "Warm-up") read without running the layer, checked against what gfx/materials/materials.json bakes, and the committed
   manifest (assets/gfx/materials/warm.json) what they make today. Listed, not failed: baked outputs no layer declares
   (dead) and layer modules not converted yet (the compatibility path). A failure says: node gfx/build/warm_manifest.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildManifest, manifestText, OUT_FILE } from '../../gfx/build/warm_manifest.mjs';
import { numbersText, MATS_H, MATS_JS } from '../../gfx/build/numbers.mjs';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
export const nodeSuite = { files: ['src/gfx/layers/*.js', 'gfx/materials/materials.json', 'gfx/materials/*.mat', 'gfx/build/warm_manifest.mjs', 'gfx/build/numbers.mjs', MATS_H, MATS_JS, OUT_FILE, 'tools/test/warmmanifest.js'], headless: true };
export function cases() { return [{ id: 'warm-up manifest', cost: 1 }]; }
export async function runCase() {
  const { manifest, problems, dead, undeclared } = buildManifest();
  let now = ''; try { now = readFileSync(REPO + OUT_FILE, 'utf8'); } catch { /* none */ }
  const fresh = now === manifestText(manifest);
  const old = Object.entries(numbersText()).filter(([f, t]) => { try { return readFileSync(REPO + f, 'utf8') !== t; } catch { return true; } }).map(([f]) => f);
  return [
    { name: 'the materials\' numbers, in C++ and on the page, are what the sources make', ok: !old.length, why: old.length ? `${old.join(', ')} stale: run node gfx/build/warm_manifest.mjs, then kern/build.sh game` : `${MATS_H}, ${MATS_JS}` },
    { name: 'every layer\'s OUTPUTS is plain data, names baked outputs, and asks skinned only of outputs with a skinning variant', ok: !problems.length, why: problems.length ? problems.slice(0, 6).join('; ') : `${Object.keys(manifest.layers).length} layers, ${manifest.programs} programs` },
    { name: 'the committed warm-up manifest is what the declarations make', ok: fresh, why: fresh ? OUT_FILE : `${OUT_FILE} is stale: run node gfx/build/warm_manifest.mjs` },
    { name: 'baked outputs no layer declares (dead), listed', ok: true, why: dead.length ? `${dead.length}: ${dead.join(' ')}` : 'none' },
    { name: 'layer modules with no OUTPUTS (compatibility path), listed', ok: true, why: undeclared.length ? undeclared.join(' ') : 'none' },
  ];
}
