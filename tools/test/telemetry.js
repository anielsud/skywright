// Telemetry rules (Node suite): which pages may send analytics (analytics.js sendable, #503: test pages, the deploy's
// start-up bake and agents' scripted runs stay out of the players' numbers), and how a long frame is classed for
// flight_end's flight_long / flight_hitch_cls (diag.js longClass, #469: what held the frame). Plain logic, counts only.
import { sendable } from '../../src/analytics.js';
import { longClass } from '../../src/diag.js';

export const nodeSuite = { files: ['src/analytics.js', 'src/diag.js', 'src/frameBudget.js', 'tools/test/telemetry.js'] };

export function cases() { return [{ id: 'analytics sendable' }, { id: 'long frame classes' }]; }

export async function runCase(c) {
  const out = [], check = (name, ok, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: ok ? '' : why });
  if (c.id === 'analytics sendable') {
    const site = 'anielsud.github.io';
    check('the live site sends', sendable('9a67a7d', site, false));
    check('a local checkout does not', !sendable('dev', site, false));
    for (const h of ['127.0.0.1', '127.0.1.5', 'localhost', 'LOCALHOST', 'game.localhost', '[::1]', '::1', '0.0.0.0', ''])
      check(`stamped build on ${h || '(no host)'} does not`, !sendable('9a67a7d', h, false));
    check('an automated browser does not', !sendable('9a67a7d', site, true));
    check('the app shell sends (its fallback page on localhost)', sendable('9a67a7d', 'localhost', false, true));
    check('the app shell driven by automation does not', !sendable('9a67a7d', 'localhost', true, true));
  } else {
    const L = (o) => ({ js: 10, rd: 8, top: null, sb: {}, ...o });
    const cl = [
      ['main thread idle: wait', longClass(67, 2, L({}), 0), 'wait'],
      ['a shader first use', longClass(240, 2, L({ js: 230 }), 200), 'shader'],
      ['a streamer', longClass(290, 2, L({ js: 270, top: ['layout', 155] }), 0), 'layout'],
      ['inside the drawing', longClass(120, 2, L({ js: 100, rd: 90 }), 0), 'render'],
      ['World.update less streamers', longClass(200, 2, L({ js: 190, top: ['city', 20], used: 20, sb: { 'f.step': 10, 'f.world': 140 } }), 0), 'js.world'],
      ['the step', longClass(200, 2, L({ js: 190, sb: { 'f.step': 140, 'f.world': 10 } }), 0), 'js.step'],
      ['js, no phase stands out', longClass(200, 2, L({ js: 190, sb: { 'f.step': 20, 'f.world': 10, 'f.prep': 20, 'f.traffic': 20 } }), 0), 'js'],
      ['before our frame', longClass(200, 150, L({}), 0), 'pre'],
      ['a worker reply handled before it', longClass(233, 176, L({ js: 136, top: ['city', 34], sb: { 'f.traffic': 27 } }), 0, 171), 'rep'],
      ['the biggest wins, not the first', longClass(300, 2, L({ js: 280, rd: 100, top: ['layout', 120], sb: { 'f.world': 140 } }), 0), 'js.world'],
    ];
    for (const [n, got, want] of cl) check(n, got === want, `got ${got}, want ${want}`);
  }
  return out;
}
