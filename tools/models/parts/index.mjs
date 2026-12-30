// (A part made in a 3D tool stands in for its builder: ../made.mjs.)
// The builders of the parts the game keeps as models: part id -> (colour, detail 0-2) => the part. They run here, not in the game: bake.mjs writes what
// they make to assets/models/parts.bin.gz, which src/partModels.js reads. What a part is (name, mass, thrust, a wing's sizes) stays in src/parts.js and
// its like; a part with no build there is one of these. After a change here, or to the helpers in src/ they use: run bake.mjs.
//   detail 0: the plain part, which the physics reads (partInfo); 1 and 2 add what is only looked at.
//   A material is asked for by name (M.steel(), PM.skin(colour), or one of src/named.js's) and may be copied, not changed; userData holds data, no functions.
import '../../../src/threeFast.js'; // (three's per-vertex helpers, as the game has them: the stored parts were built with them)
import { ensureUv1 } from '../../../src/parts.js';
import '../../../src/design.js'; // (every part known)
import { made } from '../made.mjs';
import { MODELS as bodies } from './bodies.mjs';
import { MODELS as wings } from './wings.mjs';
import { MODELS as engines } from './engines.mjs';
import { MODELS as rotors } from './rotors.mjs';
import { MODELS as extras } from './extras.mjs';
import { MODELS as fast } from './fast.mjs';
import { MODELS as fittings } from './fittings.mjs';
import { MODELS as cars } from './cars.mjs';
import { MODELS as bikes } from './bikes.mjs';
import { MODELS as boats } from './boats.mjs';
import { MODELS as cockpits } from './cockpits.mjs';
import { MODELS as jet } from './jet.mjs';
import { MODELS as cabs } from './cabs.mjs';
import { MODELS as sportbike } from './sportbike.mjs';
import { MODELS as speedboat } from './speedboat.mjs';
import { MODELS as roadcars } from './roadcars.mjs';
import { MODELS as gears } from './gears.mjs';

export const MODELS = Object.fromEntries(Object.entries({ ...bodies, ...wings, ...engines, ...rotors, ...extras, ...fast, ...fittings, ...cars, ...bikes, ...boats, ...cockpits, ...jet, ...cabs, ...sportbike, ...speedboat, ...gears, ...roadcars }).map(([id, f]) => [id, (color, detail = 0) => ensureUv1(made(id, detail, f(color, detail), color))]));
