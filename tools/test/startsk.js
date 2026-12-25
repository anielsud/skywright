// Where a flight starts and what kind of vehicle it is, compiled (kern/starts.h; src/startChoice.js, src/vehicleKind.js) against the JavaScript they replaced (tools/test/ref/startChoice.js, vehicleKind.js):
// every number equal. The rule over every stock vehicle and random designs' stats, shaken (a boat that is a car, a helicopter with floats: whatever the rule reads), every start choice and every answer a place
// can give; open water, the approach, the start in the air and the guessed spot at all four places over their own ground, from their runways and from made-up ones.
import * as NEW from '../../src/startChoice.js';
import * as OLD from './ref/startChoice.js';
import * as NK from '../../src/vehicleKind.js';
import * as OK from './ref/vehicleKind.js';
import { analyze } from '../../src/design.js';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { randomBuilds } from './meshcheck.js';

export const nodeSuite = { files: ['kern/starts.h', 'src/startChoice.js', 'src/vehicleKind.js', 'tools/test/startsk.js'], headless: true };
const PLACES = ['islands', 'canyon', 'lauterbrunnen', 'nyc'];
export function cases() {
  return [{ id: 'the rule: stock vehicles', cost: 3 }, { id: 'the rule: random designs', cost: 3 }, { id: 'kinds' }, { id: 'guessed spot' },
    ...PLACES.map((p) => ({ id: p, kind: 'place', loc: p, world: p, cost: p === 'nyc' ? 30 : 10 }))];
}
const rng = (seed) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
// a result, its objects by identity: the same ones, or equal numbers
const same = (a, b) => Object.is(a, b) || (a?.isVector3 && b?.isVector3 ? a.x === b.x && a.y === b.y && a.z === b.z : !!a && !!b && typeof a === 'object' && typeof b === 'object' && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => same(a[k], b[k])));
const tally = () => { let n = 0, bad = 0, first = ''; return { is(a, b, what) { n++; if (!same(a, b)) { bad++; first ||= `${what()}: new ${JSON.stringify(a)}, old ${JSON.stringify(b)}`; } }, check: (name) => ({ name, ok: !bad && n > 0, why: `${bad}/${n} differ; ${first}` }) }; };

// (the World has a land start for 'park', 'road' and 'evel' alone)
const BITS = ['helipad', 'marina', 'pad', 'wpark', 'park', 'road', 'evel', 'water', 'busy'];
function place(f) {
  const HP = { kind: 'helipad', name: 'the helipad' }, MA = { kind: 'marina', name: 'the marina', afloat: true }, W = { water: true }, A = { wpark: true }, P = { park: {}, road: {}, evel: {} };
  return { water: () => (f.water ? W : null), site: (s) => (f.helipad && s.heli ? HP : f.marina && s.boat ? MA : null), siteBusy: () => f.busy, padOK: () => f.pad, landStart: (s) => (f[s] && P[s]) || null, waterPark: () => (f.wpark ? A : null) };
}
const PLACED = Array.from({ length: 1 << BITS.length }, (_, m) => { const f = Object.fromEntries(BITS.map((b, i) => [b, !!((m >> i) & 1)])); return { f, p: place(f) }; });
function rule(t, st, more, label, every = 1) {
  let k = 0;
  for (const start of ['runway', 'air', 'water']) for (const landStart of st.car ? [...OLD.LAND_STARTS, 'runway', 'marina', 'water', undefined] : [undefined]) for (const boatStart of st.boat ? [...OLD.BOAT_STARTS, undefined] : [undefined]) for (const mode of ['free', 'rings', 'landing']) {
    const cfg = { start, landStart, boatStart, mode };
    for (let m = 0; m < PLACED.length; m += every) { const w = { ...more, ...PLACED[m].p }; t.is(NEW.chooseStart(st, cfg, w), OLD.chooseStart(st, cfg, w), () => `${label} ${JSON.stringify(cfg)} place ${m}`); k++; }
  }
  return k;
}
const facts = (d) => { const ac = new Aircraft(JSON.parse(JSON.stringify(d)), REALISM.pilot), gearOK = ac.parts.some((p) => p.gear && (!p.gear.float || p.gear.skid)), o = { gearOK, hasEngine: ac.hasEngine, ac }; return o; };
const stubs = (R) => { const st = {}; for (const k of ['car', 'boat', 'heli', 'vertical', 'bike', 'rocket']) st[k] = R() < 0.4; st.floats = R() < 0.4 ? 2 : 0; st.wingArea = [0, 0.3, 0.5, 12][(R() * 4) | 0]; return st; };

export async function runCase(c, ctx) {
  if (c.kind === 'place') return atPlace(c, ctx);
  if (c.id === 'the rule: stock vehicles') {
    const t = tally(); for (const d of ctx.presets) { const st = analyze(d), { gearOK, hasEngine } = facts(d); rule(t, st, { gearOK, hasEngine }, d.name); }
    return [t.check('every stock vehicle, every choice, every place: the same start')];
  }
  if (c.id === 'the rule: random designs') {
    const t = tally(), R = rng(11); for (const d of randomBuilds(300, 19)) { const st = analyze(d); rule(t, st, { gearOK: R() < 0.7, hasEngine: R() < 0.7 }, d.name, 37); }
    const u = tally(); for (let i = 0; i < 400; i++) { const st = stubs(R); rule(u, st, { gearOK: R() < 0.5, hasEngine: R() < 0.5 }, JSON.stringify(st), 29); }
    return [t.check('300 random designs: the same start'), u.check('400 made-up vehicles: the same start')];
  }
  if (c.id === 'kinds') {
    const t = tally(), R = rng(5);
    for (const d of [...ctx.presets, ...randomBuilds(300, 19)]) { const st = analyze(d), { ac } = facts(d); t.is(NK.vehicleKind(st), OK.vehicleKind(st), () => d.name); t.is(NK.acKind(ac), OK.acKind(ac), () => `${d.name} built`); }
    for (let i = 0; i < 3000; i++) { const st = stubs(R); t.is(NK.vehicleKind(st), OK.vehicleKind(st), () => JSON.stringify(st)); const ac = { isBoat: st.boat, isCar: st.car, isBike: st.bike, isHeli: st.heli, isRocket: st.rocket, rocketPure: st.vertical, parts: st.wingArea ? [{ d: { cat: 'wing' } }] : [] }; t.is(NK.acKind(ac), OK.acKind(ac), () => JSON.stringify(st)); }
    return [t.check('the kind of every design and vehicle')];
  }
  const t = tally(), R = rng(3);
  for (let i = 0; i < 20000; i++) {
    const st = stubs(R), cfg = { location: PLACES[(R() * 4) | 0], mode: R() < 0.3 ? 'landing' : 'free', start: ['runway', 'air', 'water'][(R() * 3) | 0] }, rwy = { x: R() * 600 - 300, len: 600 + R() * 3000 };
    t.is(NEW.guessStart(cfg, st, rwy), OLD.guessStart(cfg, st, rwy), () => JSON.stringify([cfg, st, rwy])); t.is(NEW.startKey(cfg, st), OLD.startKey(cfg, st), () => 'key');
  }
  return [t.check('the guessed spot')];
}

async function atPlace(c, ctx) {
  const { worldAt } = await import('./node/world.mjs'), { world: w } = await worldAt(c.loc), R = rng(17), out = [];
  const wt = tally(), ws0 = w.loc.waterStart, real = w.real, river0 = real?.waterStart;
  const waters = (what) => wt.is(NEW.findWater(w), OLD.findWater(w), () => what);
  try {
    waters('as it is');
    if (real) real.waterStart = () => null; waters('no river');
    for (let i = 0; i < 40; i++) { w.loc.waterStart = [R() * 8000 - 4000, R() * 8000 - 4000]; waters(`a spot ${w.loc.waterStart}`); } // (a spot on land: the search round the middle)
    w.loc.waterStart = undefined; waters('no spot, no river');
  } finally { w.loc.waterStart = ws0; if (real) real.waterStart = river0; }
  out.push(wt.check(`${c.loc}: open water`));
  const at = tally(), air = tally(), rwys = [...(w.runways?.length ? w.runways : [w.runway])];
  for (let i = 0; i < 24; i++) rwys.push({ x: R() * 6000 - 3000, len: 700 + R() * 2600, ...(i % 3 ? { h: w.loc.rwyH + R() * 40 - 10 } : {}) });
  for (const [i, r] of rwys.entries()) {
    at.is(NEW.planApproach(w, r), OLD.planApproach(w, r), () => `runway ${i} x ${r.x}`);
    for (const above of [120, 450, 20]) air.is(NEW.planAirStart(w, r, above), OLD.planAirStart(w, r, above), () => `runway ${i} above ${above}`);
  }
  out.push(at.check(`${c.loc}: the approach`), air.check(`${c.loc}: the start in the air`));
  const ct = tally(), rw = rwys[0];
  for (const d of ctx.presets) {
    const st = analyze(d), { gearOK, hasEngine } = facts(d);
    for (const [start, landStart, boatStart, mode] of [['runway', 'park', 'marina', 'free'], ['runway', 'road', 'waterpark', 'free'], ['runway', 'evel', 'water', 'free'], ['water', 'marina', 'runway', 'free'], ['air', 'water', 'marina', 'free'], ['runway', 'park', 'marina', 'landing']]) {
      const cfg = { location: c.loc, start, landStart, boatStart, mode }, asked = (water) => ({ gearOK, hasEngine, water: () => water(w), site: (s) => w.startSite(s), siteBusy: () => false, padOK: () => true, landStart: (s) => w.landStart(s), waterPark: () => w.waterParks?.start ?? null });
      ct.is(NEW.chooseStart(st, cfg, asked(NEW.findWater)), OLD.chooseStart(st, cfg, asked(OLD.findWater)), () => `${d.name} ${JSON.stringify(cfg)}`);
      ct.is(NEW.guessStart(cfg, st, rw), OLD.guessStart(cfg, st, rw), () => `${d.name} guess`);
    }
  }
  out.push(ct.check(`${c.loc}: every stock vehicle's start`));
  return out;
}
