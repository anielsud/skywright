// Every park kept as a model, by name: what assets/models/places.bin.gz holds (tools/models/bake.mjs writes it).
import { StuntPark } from './stunt.mjs';
import { EvelJump } from './evel.mjs';
import { WaterPark } from './water.mjs';
import { JUMP_GAPS } from '../../../src/sites.js';

const GAP = JUMP_GAPS.canyon;
const link = () => GAP.hA - Math.round(GAP.hA * 10) / 10; // (the park's pad, to 0.1 m, up to the jump's rim)
export const PARKS = {
  'stunt.canyon': () => new StuntPark('canyon', 'compact', link()), 'stunt.urban': () => new StuntPark('urban'), 'stunt.alpine': () => new StuntPark('alpine'), 'stunt.tropical': () => new StuntPark('tropical'),
  evel: () => new EvelJump(GAP),
  'water.alpine': () => new WaterPark('alpine'), 'water.tropical': () => new WaterPark('tropical'), 'water.urban': () => new WaterPark('urban'),
};
