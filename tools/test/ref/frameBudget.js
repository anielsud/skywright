// One streaming budget per frame (#406). Before it each streamer had its own fixed milliseconds (the layout 6, the
// terrain tiles 4, the roads 4, flora 2-7, the city 3-5 and its tall groups 4, the towns 6, the far terrain 1.5-3):
// the same on a tablet as on a Mac, and summing to ~30 ms on a busy Low frame.
//  - The share, from the rest of the frame's JavaScript (averaged over recent frames; not the whole frame, or streaming's
//    own time would grow its share): a third of it (so streaming is ~25% of the main thread on a slow machine), or, on a
//    fast one, 60% of the room left before a 60 fps frame (TARGET) if that's more; between MIN and MAX ms.
//  - Split by weight among the streamers with work: W below; a streamer idle last frame leaves its part to the others.
//    Each streamer still does at least one unit of work a frame (its loop's own rule), so none starves.
//  - Under the test stepper (stepClock.js) a streamer gets its old fixed milliseconds, which its loop turns into fixed
//    units of work a step: what a test streams doesn't depend on the machine (or on this budget).
// Use: const ms = grant(tag) before the streamer's loop, spent(tag) after it. frameBegin / frameEnd: main.js frame().
// FB.later: the ms this frame's World.later job may take (main.js grants it; the jobs read it: the towns' buildings,
// the start's shadow bake). FB.frame: what the last frame streamed ({ share, used, by tag }), for flight_perf (main.js) and the tests.
import { STEP } from '../../../src/stepClock.js';

const W = { layout: 3, city: 3, roads: 2, flora: 2, tiles: 2, later: 1, far: 1 };
const FRAC = 1 / 3, ROOM = 0.6, TARGET = 1000 / 60, MIN = 2, MAX = 12, FIRST = 6; // (FIRST: before any frame's been measured)

export const FB = { later: 6, share: FIRST, rest: null, busy: new Set(), was: new Set(), t0: {}, by: {}, sub: {}, used: 0, frame: { share: FIRST, used: 0, sub: {} } };

// a frame starts: last frame's streamers with work are this frame's split
export function frameBegin() {
  FB.was = FB.busy; FB.busy = new Set(); FB.by = {}; FB.sub = {}; FB.used = 0; FB.t0 = {};
}
// where a frame's time went, finer than the streamers' tags (diag.js: a long frame's 'sub', #469 tail): a stage of one
// streamer ('lay.arrive') or a phase of the frame ('f.world'); ms added up over the frame, not part of the budget
export function sub(tag, ms) { FB.sub[tag] = (FB.sub[tag] || 0) + ms; }
// a frame ends: js, its JavaScript ms; the share for the next frame from the rest of it
export function frameEnd(js) {
  const rest = Math.max(0, js - FB.used);
  FB.rest = FB.rest == null ? rest : FB.rest + (rest - FB.rest) * 0.1;
  FB.frame = { share: FB.share, used: FB.used, by: FB.by, sub: FB.sub };
  FB.share = Math.min(MAX, Math.max(MIN, FB.rest * FRAC, (TARGET - FB.rest) * ROOM));
}
// a streamer's ms this frame (fixed: its old budget, under the test stepper and wherever no frame is measured)
export function grant(tag, fixed) {
  FB.busy.add(tag); FB.t0[tag] = performance.now();
  if (STEP.on || FB.rest == null) return fixed;
  let sum = W[tag]; for (const t of FB.was) if (t !== tag) sum += W[t] || 0;
  return FB.share * W[tag] / sum;
}
// a streamer done for this frame: the time it took counted
export function spent(tag) {
  const t0 = FB.t0[tag]; if (t0 == null) return;
  const ms = performance.now() - t0; FB.t0[tag] = null;
  FB.used += ms; FB.by[tag] = (FB.by[tag] || 0) + ms;
}
