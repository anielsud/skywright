// Auto quality as it was in JavaScript, for autoquality.js and runk.js (in C++ now: kern/run.h Govern)
// Quality that follows the device (Settings > Graphics: Auto). Two parts, both plain numbers in and out (no page, no
// renderer: tools/test/node/autoquality.mjs):
//   Governor  in a flight or the hangar: the render resolution, then the effects, stepped down while frames are slow and back
//             up once they are quick. A chosen quality keeps its content: only the resolution moves
//   nextTier  after a flight on Auto: the quality the next one starts with, by how this one ran (kept on the device)
// What is slow depends on the frame pacing: Steady 30 (touch devices' Auto) holds frames to 33 ms on purpose. Judged by 60 a
// second's 22 ms, every tablet on Auto sank to the lowest resolution and effects however well it ran.
export const TIERS = ['low', 'medium', 'high', 'ultra'];
export const limitsOf = (steady) => (steady ? { frame: 33.4, slow: 40, fast: 35 } : { frame: 16.7, slow: 22, fast: 17.5 }); /* (ms a drawn frame) */
const HOLD = 1500, SLOW_S = 1.5, FAST_S = 5, FAST_MAX = 120, REGRET = 10000; /* (ms between steps; seconds slow before a step down; seconds quick before a step up, at first and at most; a step up followed by slow frames within this many ms was a mistake) */

export class Governor {
  constructor() { this.scale = 1; this.level = 0; this.ema = 16.7; this.fps = 60; this.slowT = 0; this.fastT = 0; this.lastChange = 0; this.wait = FAST_S; this.raised = null; }
  // a drawn frame of ms: the running average, before anything else
  frame(ms) { this.ema += (Math.min(100, ms) - this.ema) * 0.05; this.fps = 1000 / this.ema; }
  // one step up or down if it's time; true: scale or level changed. o: { manual (a chosen quality), tier, steady }
  step(ms, now, { manual, tier, steady }) {
    if (ms > Math.max(250, this.ema * 4)) return false; // hitches (loading, tab switches): against the recent frame time, not a fixed 100 ms, which threw away the tablet's steady ~100 ms frames over a city (#463)
    const L = limitsOf(steady), dt = Math.min(0.1, ms / 1000);
    if (this.ema > L.slow) { this.slowT += dt; this.fastT = 0; } else if (this.ema < L.fast) { this.fastT += dt; this.slowT = 0; } else this.slowT = this.fastT = 0;
    if (now - this.lastChange < HOLD) return false;
    if (this.slowT > SLOW_S) {
      if (this.raised != null && now - this.raised < REGRET) this.wait = Math.min(FAST_MAX, this.wait * 2); // (the step up was one too many: longer before the next try, so the picture doesn't breathe)
      this.raised = null; this.slowT = 0; const s = this.scale, l = this.level;
      if (manual) { if (s > 0.6) this.scale = Math.max(0.6, s - 0.1); }
      else if (tier === 'ultra' && l === 0 && s < 0.95) this.level = 1; // Ultra: the post effects after one resolution step
      else if (s > 0.55) this.scale = Math.max(0.55, s - 0.12); else if (l < 3) this.level++;
      if (s === this.scale && l === this.level) return false;
      this.lastChange = now; return true;
    }
    if (this.fastT > this.wait && (this.scale < 1 || (!manual && this.level > 0))) {
      if (!manual && this.level > 0 && this.scale >= 0.9) this.level--; else if (this.scale < 1) this.scale = Math.min(1, this.scale + 0.08); else this.level--;
      this.fastT = 0; this.raised = this.lastChange = now; return true;
    }
    return false;
  }
  // at the bottom and still slow: this quality is too much for the device
  struggling(steady) { return this.scale <= 0.56 && this.ema > limitsOf(steady).slow; }
}

// The next flight's quality on Auto. f: { tier, active (seconds flown), bad (of them, struggling), full (of them, at full resolution
// and effects), gpu (the median ms the graphics chip took a frame, null where the browser won't say: touch devices), steady }.
// Down a step if it struggled for a quarter of the flight. Up a step only on a measured margin: the chip's time, at what the next
// quality costs more (measured on an M1 Pro over New York: Medium 7, High 11, Ultra 17 ms), still leaving a fifth of the frame
const COST = { low: 5, medium: 7, high: 11, ultra: 17 };
export function nextTier(f) {
  const i = TIERS.indexOf(f.tier); if (i < 0 || !(f.active >= 40)) return f.tier;
  if (f.bad > f.active * 0.25) return TIERS[Math.max(0, i - 1)];
  const up = TIERS[i + 1];
  if (up && f.gpu > 0 && f.full > f.active * 0.9 && f.gpu * COST[up] / COST[f.tier] < limitsOf(f.steady).frame * 0.8) return up;
  return f.tier;
}
// what the device remembers: { v, tier }. V goes up when the qualities themselves change (each device then starts afresh)
export const V = 1;
export const remembered = (r, first) => (r && r.v === V && TIERS.includes(r.tier) ? r.tier : first);
