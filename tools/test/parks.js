// The parks for the suites that drive through them (stunts.js, waterpark.js, in Node and in the page): each as it stands in a World (src/parksK.js parkAt) with its frame (built.js parkOf) and what its builder says of it: its
// plan (tools/models/parks/plan.mjs) and its stored model (tools/models/placeModels.mjs).
import * as THREE from 'three';
import { parkOf } from './built.js';
import { parkModel } from '../models/placeModels.mjs';
import { bowlOf, layoutOf, evelFlight, COURSE } from '../models/parks/plan.mjs';
import { JUMP_GAPS, WATER_SITES } from '../../src/sites.js';

const KEPT = new WeakMap(), kept = (S, f) => { let P = S && KEPT.get(S); if (S && !P) KEPT.set(S, (P = f())); return P || null; };
const whole = (S, id) => { const model = parkModel(id); return Object.assign(Object.create(S), parkOf(S), { model, stats: { collTris: model.coll().length / 20 } }); };
export const stuntOf = (W) => kept(W.stunts?.park, () => {
  const cfg = W.loc.stunts, P = whole(W.stunts.park, `stunt.${cfg.theme || 'canyon'}`), { loop, guide, jumpAim, gapAt } = P.model, V = (i) => new THREE.Vector3(guide[i], guide[i + 1], guide[i + 2]), F = Array.from({ length: guide.length / 12 }, (_, i) => ({ p: V(i * 12), t: V(i * 12 + 3), b: V(i * 12 + 6), n: V(i * 12 + 9) }));
  const { link } = W.stuntPlan.park, L = layoutOf(cfg); return Object.assign(P, { L, XS: L.XS, lane: 3.5, bowlInfo: bowlOf(), link, jumpAim, gapAt, loopInfo: { ...loop, guide: F, frames: F.slice(loop.lead) }, site: { ...W.stuntPlan.park, atJump: !!link, fixed: cfg.x != null } });
});
export const leapOf = (W) => kept(W.stunts?.evel, () => Object.defineProperty(Object.assign(whole(W.stunts.evel, 'evel'), { P: evelFlight(JUMP_GAPS[W.loc.id]) }), 'phase', { get: () => W.stunts.K.phase, set(s) { W.stunts.K.phase = s; } }));
export const waterOf = (W) => kept(W.waterParks?.park, () => { const P = whole(W.waterParks.park, `water.${W.loc.waterPark.theme || 'tropical'}`); return Object.assign(P, P.model.course, { course: COURSE, site: WATER_SITES[W.loc.id] }); });
