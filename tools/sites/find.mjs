// Where a place's marina, stunt park, canyon jump and water park could go, found from its real data: prints them beside what kern/looks.h has pinned. For a new
// place, or one whose ground was baked again: look at what it finds in the game, then pin it there.
//   node --import ./tools/test/node/setup.mjs tools/sites/find.mjs nyc
// (New York's stunt park isn't found here: its tree-canopy rule reads the photo, which Node doesn't decode)
import { worldAt } from '../test/node/world.mjs';
import { MARINAS, STUNT_SITES, JUMP_GAPS, WATER_SITES } from '../../src/sites.js';
import { layoutOf } from '../models/parks/plan.mjs';
import { findSite, findGap } from './stunt.mjs';
import { findShore, findRiver } from './marina.mjs';
import { findWaterSite } from './water.mjs';

export const gapFor = (w) => findGap(w, { run: 300, out: 230, ...w.loc.stunts.evel });
const id = process.argv[2];
if (process.argv[1]?.endsWith('find.mjs') && id) {
  const w = (await worldAt(id)).world, { stunts, marina, waterPark } = w.loc, say = (what, found, pinned) => console.log(`${what}\n  found  ${JSON.stringify(found)}\n  pinned ${JSON.stringify(pinned)}`);
  if (marina) say('marina', marina.river ? findRiver(w, marina) : findShore(w, marina), MARINAS[id]);
  if (stunts?.evel) say('canyon jump', gapFor(w), JUMP_GAPS[id]);
  if (stunts && !stunts.atJump) say('stunt park', findSite(w, stunts, layoutOf(stunts)), stunts.x != null ? { x: stunts.x, z: stunts.z, yaw: stunts.yaw } : STUNT_SITES[id]);
  if (waterPark) say('water park', findWaterSite(w, waterPark), WATER_SITES[id]);
  process.exit(0);
}
