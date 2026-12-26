// The seats and where their eyes are, compiled (kern/seats.h; src/stations.js) against the JavaScript they replaced (tools/test/ref/stations.js): every view of every stock vehicle and of builds
// with glass noses, gunners' bubbles, two cockpits, cars, motorbikes and none at all: the same seats in the same order, the same names, every number equal.
import { Aircraft, REALISM, HEADLESS } from '../../src/aircraft.js';
import { newPart } from '../../src/design.js';
import { buildStations } from '../../src/stations.js';
import { buildStations as oldStations } from './ref/stations.js';
import { randomBuilds, bikeBuilds } from './meshcheck.js';

export const nodeSuite = { files: ['kern/seats.h', 'src/stations.js', 'tools/test/seatsk.js'], headless: false };

// crews of many, seats turned every way (the names go by where they sit and which way they look)
function crewed(n, seed) {
  let s = seed; const R = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296), pick = (a) => a[(R() * a.length) | 0];
  return Array.from({ length: n }, (_, k) => {
    const parts = [newPart(pick(['fus_cargo', 'fus_airliner', 'fus_light', 'fus_rocket']), [0, 0, 0])];
    for (let i = 0, m = 1 + ((R() * 5) | 0); i < m; i++) parts.push(newPart(pick(['ck_bubble', 'ck_fighter', 'ck_glassnose', 'ck_airliner', 'ck_open', 'ck_heli', 'ck_tandem']), [R() < 0.5 ? 0 : (R() - 0.5) * 3, (R() - 0.4) * 2, (R() - 0.5) * 10], { parent: 0, rot: R() < 0.5 ? [0, 0, 0] : [0, pick([0, 180, 90]), pick([0, 180])], mirror: R() < 0.2 }));
    return { name: `crew ${k}`, parts };
  });
}
const none = () => [{ name: 'no cockpit', parts: [newPart('fus_sport', [0, 0, 0]), newPart('e_piston', [0, 0, -3.5], { parent: 0 })] }, { name: 'a wing alone', parts: [newPart('w_delta', [0, 0, 0])] }];

export function cases(ctx) {
  return [...ctx.presets.map((d) => ({ id: d.name })), ...[0, 1, 2, 3].map((k) => ({ id: `crewed builds ${k + 1}`, kind: 'crewed', from: k * 15, cost: 4 })) /* (sixty in one go held 8 GB: what a vehicle was built in goes back in a pause) */, { id: 'random builds', kind: 'random', cost: 8 }, { id: 'motorbikes', kind: 'bikes', cost: 4 }, { id: 'no cockpit', kind: 'none' }];
}
const nums = (v) => (v?.toArray ? v.toArray() : v);
const KEYS = ['name', 'role', 'kind', 'bike', 'noSeat', 'eye', 'eye0', 'fwd', 'up', 'q', 's', 'near', 'clear0', 'clear', 'los', 'shut', 'buried', 'eyeRest', 'linings'];
function against(d) {
  const ac = new Aircraft(JSON.parse(JSON.stringify(d)), REALISM.pilot);
  try {
    const a = buildStations(ac), b = oldStations(ac);
    if (a.length !== b.length) return { n: 1, bad: `${a.length} seats, ${b.length} before` };
    for (let i = 0; i < a.length; i++) {
      if (a[i].part !== b[i].part || a[i].crew !== b[i].crew) return { n: 1, bad: `seat ${i} (${a[i].name}) is another seat` };
      for (const k of KEYS) if (JSON.stringify(nums(a[i][k])) !== JSON.stringify(nums(b[i][k]))) return { n: 1, bad: `seat ${i} (${b[i].name}) ${k}: ${JSON.stringify(nums(a[i][k]))}, before ${JSON.stringify(nums(b[i][k]))}` };
    }
    return { n: a.length, bad: '' };
  } finally { ac.end(); }
}
export async function runCase(c, ctx) {
  HEADLESS.on = false;
  const list = c.kind === 'crewed' ? crewed(60, 23).slice(c.from, c.from + 15) : c.kind === 'random' ? randomBuilds(40, 29) : c.kind === 'bikes' ? bikeBuilds(8) : c.kind === 'none' ? none() : [ctx.presets.find((p) => p.name === c.id)];
  let n = 0; const bad = [];
  for (const d of list) { const r = against(d); n += r.n; if (r.bad) bad.push(`${d.name}: ${r.bad}`); }
  return [{ name: `${c.id}: every seat as before`, ok: !bad.length && n > 0, why: `${bad.length}/${list.length} builds differ (${n} seats); ${bad[0] || ''}` }];
}
