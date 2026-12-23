// The builders of the parts the game keeps as models: part id -> (colour, detail 0-2) => the part. They run here, not in the game: bake.mjs writes what
// they make to assets/models/parts.bin.gz, which src/partModels.js reads. What a part is (name, mass, thrust, a wing's sizes) stays in src/parts.js and
// its like; a part with no build there is one of these. After a change here, or to the helpers in src/ they use: run bake.mjs.
//   detail 0: the plain part, which the physics reads (partInfo); 1 and 2 add what is only looked at.
//   A material is asked for by name (M.steel(), PM.skin(colour)) and may be copied, not changed; userData holds data, no functions.
import { ensureUv1 } from '../../../src/parts.js';
import '../../../src/design.js'; // (every part known)
import { MODELS as bodies } from './bodies.mjs';
import { MODELS as wings } from './wings.mjs';
import { MODELS as engines } from './engines.mjs';
import { MODELS as rotors } from './rotors.mjs';
import { MODELS as extras } from './extras.mjs';
import { MODELS as fast } from './fast.mjs';

export const MODELS = Object.fromEntries(Object.entries({ ...bodies, ...wings, ...engines, ...rotors, ...extras, ...fast }).map(([id, f]) => [id, (color, detail = 0) => ensureUv1(f(color, detail))]));
