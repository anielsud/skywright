// The loading bar (src/loadBar.js) and a start that is counted (the app's: kern/border/run.h load): it goes by the counts and by nothing else, never back, is full only once the start is ready, and says so where they stand still.
// By a clock of its own.
import { APP_MS, LoadBar, PHASES, TABLET_MS, expected } from '../../src/loadBar.js';

export const nodeSuite = { files: ['src/loadBar.js', 'tools/test/loadbar.js'] };
export const cases = () => [{ id: 'bar', cost: 1 }];
export async function runCase() {
  const out = [], ok = (name, v, why = '') => out.push({ name, ok: !!v, why: String(why) }), real = [performance.now, globalThis.setInterval, globalThis.clearInterval]; let now = 1000, tick = null;
  performance.now = () => now; globalThis.setInterval = (f) => { tick = f; return 1; }; globalThis.clearInterval = () => { tick = null; };
  try {
    const el = { style: {} }, label = { textContent: '' }, at = () => +/scaleX\(([\d.]+)\)/.exec(el.style.transform)[1], after = (ms) => { for (const end = now + ms; now < end;) { now += 150; tick?.(); } };
    let n = 0; const b = new LoadBar(el, label, null); b.begin(expected({}, 'nyc', 'new', APP_MS), true); b.phase('load', 'Downloading…', () => n);
    after(5000); ok('nothing counted: it stays where it is, whatever the time', at() === 0, at()); let was = 0, back = false, stood = 0; const all = [];
    for (const p of ['load', 'world', 'settle']) { b.phase(p, `${p}…`, () => n); for (n = 0; n <= 1.0001; n += 0.1) { after(300); const v = at(); if (v < was) back = true; if (v === was) stood++; was = v; } all.push(was); n = 0; }
    ok('it goes on with every count, and never back', !back && stood <= 3, `${back} ${stood}`); ok('each phase leaves it further on', all[0] < all[1] && all[1] < all[2], all); ok('not full before the start is ready', was < 1 && was > 0.95, was);
    b.done(); ok('full once it is', at() === 1, at());
    // a count that stands still
    b.begin(APP_MS, true); n = 0.3; b.phase('world', 'Building the city…', () => n); after(9000); ok('still for 9 s: the line as it was', label.textContent === 'Building the city…', label.textContent); after(1500); ok('for more than 10: it says so', label.textContent === 'Building the city (this is taking longer than usual)', label.textContent);
    b.text('Building the city… 30%'); ok('and goes on saying so when the line is told again', /longer than usual/.test(label.textContent), label.textContent); n = 0.4; after(300); ok('till it goes on', label.textContent === 'Building the city… 30%', label.textContent); ok('the longest it stood still, and where', b.stillest.phase === 'world' && b.stillest.ms > 10000 && b.stillest.ms < 11000, JSON.stringify(b.stillest));
    // one that can't be counted goes by the time (the website's)
    b.begin(expected({}, 'nyc', 'new')); b.phase('load', 'Unfolding…'); after(TABLET_MS.load / 2); const half = at(); after(60000); ok('not counted: by the time, and it stays inside its phase', half > 0 && at() > half && at() < b.parts.load[1] && !/longer/.test(label.textContent), `${half} ${at()} ${b.parts.load}`);
    ok('the app has every phase of the bar', PHASES.every((p) => Number.isFinite(APP_MS[p])));
  } finally { [performance.now, globalThis.setInterval, globalThis.clearInterval] = real; }
  return out;
}
