// The gear, the flaps and what there is to fix, compiled (kern/acts.h; src/aircraft.js) against the JavaScript they replaced (below): over every stock vehicle and random designs, on the ground and off, hurt, scorched, dented and wrecked.
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { randomBuilds } from './meshcheck.js';

export const nodeSuite = { files: ['kern/acts.h', 'src/aircraft.js', 'src/flightK.js', 'tools/test/actsk.js'], headless: true };
export const cases = () => [{ id: 'gear, flaps and damage' }];
const OLD = {
  toggleGear(a) { if (!a.hasRetract) return; if (a.onGround && a.gearDown) { a.events.push({ type: 'msg', text: 'Can’t raise gear on the ground!' }); return; } a.gearDown = !a.gearDown; a.events.push({ type: 'gear', down: a.gearDown }); },
  cycleFlaps(a) { a.flaps = (a.flaps + 1) % 4; a.events.push({ type: 'msg', text: ['Flaps up', 'Flaps 10°', 'Flaps 20°', 'Flaps full'][a.flaps] }); },
  damaged: (a) => !a.dead && (a.parts.some((p) => !p.alive || p.dmg > 0 || p.scorched) || !!a.dented),
};
export async function runCase(c, ctx) {
  let s = 9; const R = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  let n = 0, bad = 0, first = '', folded = 0, refused = 0, hurt = 0;
  for (const d of [...ctx.presets, ...randomBuilds(60, 47)]) {
    const [a, b] = [0, 1].map(() => new Aircraft(JSON.parse(JSON.stringify(d)), REALISM.pilot));
    for (const ac of [a, b]) Object.defineProperty(ac, 'dented', { value: false, writable: true }); // (its vessel's to say, kern/vessel.h: said here)
    const is = (x, y, what) => { n++; if (JSON.stringify(x) !== JSON.stringify(y)) { bad++; first ||= `${d.name} ${what}: ${JSON.stringify(x)}, before ${JSON.stringify(y)}`; } };
    for (let i = 0; i < 200; i++) {
      const what = (R() * 8) | 0, ground = R() < 0.4;
      for (const ac of [a, b]) ac.onGround = ground;
      if (what === 0) { a.toggleGear(); OLD.toggleGear(b); }
      else if (what === 1) { a.cycleFlaps(); OLD.cycleFlaps(b); }
      else if (what < 6) { const k = (R() * a.parts.length) | 0, v = R(); for (const ac of [a, b]) { const p = ac.parts[k]; if (what === 2) p.alive = v < 0.5; else if (what === 3) p.dmg = v < 0.5 ? 0 : v * 10; else if (what === 4) p.scorched = v < 0.5; else { ac.dented = v < 0.3; if (v > 0.9) ac.dead = true; else if (v > 0.6) ac.dead = false; } } }
      else for (const ac of [a, b]) { for (const p of ac.parts) { p.alive = true; p.dmg = 0; p.scorched = false; } ac.dented = false; ac.dead = false; }
      is(a.events, b.events, 'events'); is([a.gearDown, a.flaps], [b.gearDown, b.flaps], 'gear and flaps'); is(a.damaged, OLD.damaged(b), 'damaged');
      folded += a.events.some((e) => e.type === 'gear'); refused += a.events.some((e) => e.text?.startsWith('Can')); hurt += a.damaged; a.events.length = b.events.length = 0;
    }
    a.end(); b.end();
  }
  return [{ name: 'gear, flaps and what there is to fix, as before', ok: !bad && folded > 20 && refused > 5 && hurt > 100, why: `${bad}/${n} differ (${folded} folded, ${refused} refused, ${hurt} damaged); ${first}` }];
}
