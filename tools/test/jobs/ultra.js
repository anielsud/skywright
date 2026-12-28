// Job: a real place at Ultra, on its squares and with none of its old roads (kern/roadside.h). Run by tools/test/jobs.py; see harness.js for T.
// Whatever --quality the job is run at (CI: low), this one builds Lauterbrunnen at Ultra: the tier with the most
// materials and shadow maps, so an output the warm-up misses or the core refuses shows up here.
//   lauterbrunnen at ultra: build + Kestrel (runway); the whole scene drawn; the core's own checks (harness.js coreChecks)
import { sceneDrawn, phaseChecks } from '../shadercheck.js';
import { floraWorkerCheck } from './floraworker.js';

export async function run(T) {
  const S = T.S;
  await T.step('lauterbrunnen at ultra: build + Kestrel', async () => {
    S.settings.quality = 'ultra'; S.applyQuality();
    const s = await T.start('Kestrel', 'lauterbrunnen');
    T.check('built at Ultra', T.F.world.qName === 'ultra', T.F.world.qName);
    { const w = T.F.world, y = w.squares?.height(T.F.ac.x.x, T.F.ac.x.z); T.check('on its squares, without its old roads', w.aside && !w.layout && Number.isFinite(y), `${w.aside}, ${!!w.layout}, ${y}`); }
    return `${s.how} in ${(s.ms / 1000).toFixed(1)} s, start ${s.start}`;
  });
  await T.step('lauterbrunnen at ultra: scene drawn', async () => {
    const r = await sceneDrawn();
    T.checks(phaseChecks('ultra scene', r));
    return `${r.objects} hidden/culled things shown`;
  });  // (flora's cells and grass in the stream pool, #404 step 5: grass only grows at Medium and up, so CI's Low runs check it here)
  await T.step('lauterbrunnen at ultra: flora worker: cells and grass as the page makes them', () => floraWorkerCheck(T));
}
