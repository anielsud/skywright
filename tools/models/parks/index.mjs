// Every park kept as a model, by name: what assets/models/places.bin.gz holds (tools/models/bake.mjs writes it).
import { StuntPark } from './stunt.mjs';
import { EvelJump } from './evel.mjs';
import { WaterPark } from './water.mjs';

// The Grand Canyon's gap, as the game finds it in the real ground (src/evelJump.js planEvel; tools/test/stunts.js checks it still does).
export const GAP = { gap: 330, hA: 2113.4550604715546, hB: 2129.8599467390154 };
const link = () => GAP.hA - Math.round(GAP.hA * 10) / 10; // (the park's pad, to 0.1 m, up to the jump's rim)
export const PARKS = {
  'stunt.canyon': () => new StuntPark('canyon', 'compact', link()), 'stunt.urban': () => new StuntPark('urban'), 'stunt.alpine': () => new StuntPark('alpine'), 'stunt.tropical': () => new StuntPark('tropical'),
  evel: () => new EvelJump(GAP),
  'water.alpine': () => new WaterPark('alpine'), 'water.tropical': () => new WaterPark('tropical'), 'water.urban': () => new WaterPark('urban'),
};
