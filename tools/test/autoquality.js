// Auto quality (kern/run.h Govern): the governor's steps and the next flight's quality, on made-up frame times.
import { noWorld } from '../../src/worldK.js';
import { TIERS } from '../../src/runK.js';
import { AUTO as V, remembered } from '../../src/page/flightPage.js';

export const nodeSuite = { files: ['kern/run.h', 'src/page/flightPage.js', 'tools/test/autoquality.js'], headless: true };
export const cases = () => [{ id: 'governor and next quality', cost: 0.1 }];
// the governor, and the next flight's quality, as C++ has them
class Governor {
  constructor() { this.E = noWorld().E; this.p = this.E.rnGovernNew() >>> 0; this.d = 0; } get N() { return new Float64Array(this.E.memory.buffer, this.p, 9); } get scale() { return this.N[0]; } get level() { return this.N[1]; } frame() {}
  step(d, t, o) { return this.E.rnGovernStep(this.p, d, t, +!!o.manual, TIERS.indexOf(o.tier), +!!o.steady, 0) !== 0; } struggling(steady) { return this.E.rnGovernDown(this.p, +!!steady) !== 0; }
}
const nextTier = (f) => TIERS[noWorld().E.rnGovernNext(TIERS.indexOf(f.tier), f.active, f.bad, f.full, f.gpu ?? NaN, +!!f.steady)];
// secs of frames of ms(state) each
function run(g, secs, ms, o, t0 = 1e5) { let t = t0, steps = 0; while (t < t0 + secs * 1000) { const d = typeof ms === 'function' ? ms(g) : ms; t += d; g.frame(d); if (g.step(d, t, o)) steps++; } return { t, steps }; }
export async function runCase() {
  const out = [], ok = (c, name) => out.push({ name, ok: !!c, why: c ? '' : name });
  { const g = new Governor(); run(g, 120, 33.3, { tier: 'medium', steady: true }); ok(g.scale === 1 && g.level === 0, `a tablet held to a steady 30 keeps its resolution and effects (${g.scale}, ${g.level})`); }
  { const g = new Governor(); run(g, 120, 33.3, { tier: 'high', steady: false }); ok(g.scale < 0.6 && g.level === 3, `the same frames free-running are slow (${g.scale.toFixed(2)}, ${g.level})`); }
  { const g = new Governor(); run(g, 120, 50, { tier: 'medium', steady: true }); ok(g.scale < 0.6 && g.level === 3 && g.struggling(true), 'a tablet at 20 a second goes to the bottom and is struggling'); }
  { const g = new Governor(); const { t } = run(g, 20, 30, { tier: 'high' }); const s = g.scale; run(g, 60, 16.6, { tier: 'high' }, t); ok(s < 1 && g.scale === 1 && g.level === 0, `back up once quick (${s.toFixed(2)} to ${g.scale})`); }
  { const g = new Governor(); run(g, 60, 30, { manual: true, tier: 'ultra' }); ok(Math.abs(g.scale - 0.6) < 1e-9 && g.level === 0, 'a chosen quality loses resolution only'); }
  { // a device whose frame is quick at 0.8 of the resolution and slow above: it settles, not breathing every few seconds
    const g = new Governor(), ms = (g) => (g.scale > 0.85 ? 26 : 16.6); const a = run(g, 120, ms, { tier: 'high' }), b = run(g, 300, ms, { tier: 'high' }, a.t); ok(b.steps <= 8, `on the edge it settles (${b.steps} steps in 5 minutes)`); }
  { const g = new Governor(); let t = 1e5; for (let i = 0; i < 600; i++) { t += 16.6; g.frame(16.6); g.step(16.6, t, { tier: 'high' }); } g.frame(900); ok(!g.step(900, t + 900, { tier: 'high' }), 'one hitch is not slow'); }
  const f = { tier: 'high', active: 120, bad: 0, full: 120, gpu: 11, steady: false };
  ok(nextTier(f) === 'high', 'High at 11 ms stays High'); ok(nextTier({ ...f, gpu: 6 }) === 'ultra', 'High at 6 ms: Ultra'); ok(nextTier({ ...f, bad: 60, full: 0 }) === 'medium', 'half of the flight struggling: down one');
  ok(nextTier({ ...f, active: 20, bad: 20 }) === 'high', 'too short a flight says nothing'); ok(nextTier({ ...f, tier: 'medium', gpu: null, steady: true }) === 'medium', 'no timer: never up');
  ok(nextTier({ ...f, tier: 'low', bad: 120 }) === 'low' && nextTier({ ...f, tier: 'ultra', gpu: 2 }) === 'ultra', 'nothing under Low or over Ultra');
  { let t = 'medium'; const seen = []; for (let i = 0; i < 6; i++) { t = nextTier({ tier: t, active: 100, bad: 0, full: 100, gpu: { low: 5, medium: 7, high: 11, ultra: 17 }[t], steady: false }); seen.push(t); } ok(seen.at(-1) === seen.at(-3) && seen.at(-1) === 'high', `an M1 Pro settles on High (${seen.join(' ')})`); }
  ok(remembered({ v: V, tier: 'low' }, 'medium') === 'low' && remembered({ v: V - 1, tier: 'low' }, 'medium') === 'medium' && remembered(null, 'high') === 'high', 'what is remembered counts for this version of the qualities only');
  return out;
}
