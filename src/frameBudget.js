// One streaming budget per frame (#406): the page's side of kern/queue.h Budget, which works the share out and splits it (why it is what it is: there).
//  - Each streamer still does at least one unit of work a frame (its loop's own rule), so none starves.
//  - Under the test stepper (stepClock.js) a streamer gets its old fixed milliseconds, which its loop turns into fixed units of work a step: what a test streams doesn't depend on the machine
//    (or on this budget).
// Use: const ms = grant(tag, fixed) before the streamer's loop, spent(tag) after it. frameBegin / frameEnd: main.js frame().
// FB.later: the ms this frame's World.later job may take (main.js grants it; the jobs read it: the towns' buildings, the start's shadow bake). FB.used: what streaming took of this frame so
// far; FB.rest: the rest of a frame's work, averaged (null: none measured yet). FB.frame: what the last frame streamed ({ share, used, by tag }), for flight_perf (main.js) and the tests.
import { STEP } from './stepClock.js';
import { noWorld } from './worldK.js';
import { lentBuffer } from './lentK.js';

const WHO = ['layout', 'city', 'roads', 'flora', 'tiles', 'later', 'far'], N = WHO.length, SHARE = 0, REST = 1, USED = 2, LAST = 3 + N * 2; // (Budget's numbers, in its order: share, rest, used, by, from, lastShare, lastUsed, lastBy; then which had work)
let E = null, at = 0, V = null;
// (in the session's module, once there is one to be had: a page's isn't begun before the render core has lent its memory, lentK.js. Till then no frame is measured)
const on = () => { if (!at && (lentBuffer() || typeof Worker === 'undefined')) { E = noWorld().E; at = E.fbNew() >>> 0; } return at; };
const num = () => (V?.buffer === E.memory.buffer ? V : (V = new Float64Array(E.memory.buffer, at, LAST + 2 + N)));
export const FB = { later: 6, sub: {}, get used() { return at ? num()[USED] : 0; }, get share() { return at ? num()[SHARE] : 6; }, get rest() { const r = at ? num()[REST] : NaN; return r === r ? r : null; }, set rest(v) { if (on()) num()[REST] = v ?? NaN; }, frame: { share: 6, used: 0, sub: {} } };

// a frame starts: last frame's streamers with work are this frame's split
export function frameBegin() { FB.sub = {}; if (on()) E.fbFrame(at); }
// where a frame's time went, finer than the streamers' tags (diag.js: a long frame's 'sub', #469 tail): a stage of one
// streamer ('lay.arrive') or a phase of the frame ('f.world'); ms added up over the frame, not part of the budget
export function sub(tag, ms) { FB.sub[tag] = (FB.sub[tag] || 0) + ms; }
// a frame ends: js, its JavaScript ms; the share for the next frame from the rest of it
export function frameEnd(js) {
  if (!on()) return; E.fbOver(at, js); const A = num(), was = new Int32Array(E.memory.buffer, at + (LAST + 2 + N) * 8, 4)[3], by = {}; for (let k = 0; k < N; k++) if (was >> k & 1) by[WHO[k]] = A[LAST + 2 + k]; FB.frame = { share: A[LAST], used: A[LAST + 1], by, sub: FB.sub };
}
// a streamer's ms this frame (fixed: its old budget, under the test stepper and wherever no frame is measured)
export function grant(tag, fixed) { return on() ? E.fbGrant(at, WHO.indexOf(tag), performance.now(), fixed, STEP.on ? 1 : 0) : fixed; }
// where it is in the session's module, for what asks for its share there (kern/flora.h); 0: no frame is measured
export const budgetAt = () => (on() ? at : 0);
// a streamer done for this frame: the time it took counted
export function spent(tag) { if (at) E.fbSpent(at, WHO.indexOf(tag), performance.now()); }
