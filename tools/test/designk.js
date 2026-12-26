// Node suite: a design's share code (kern/share.h, src/design.js): every stock design comes back from its code as it went in,
// a code written long ago still loads, and a broken one is refused.
import { makePresets, encodeDesign, decodeDesign, POWER_RANGE } from '../../src/design.js';
import { randomBuilds } from './meshcheck.js';

export const nodeSuite = { files: ['kern/designs.cpp', 'kern/stock.h', 'kern/share.h', 'kern/decimal.h', 'src/design.js', 'tools/test/designk.js'], headless: true };
export const cases = () => [{ id: 'codes' }];

const b64 = (t) => Buffer.from(t, 'utf8').toString('base64');
const PART = '{"id":"fus_light","pos":[0,0,0],"quat":[0,0,0,1],"mirror":false,"color":15000000,"parent":-1}';
const OLD = { code: b64('{"n":"Old","p":[["fus_light",[0,0,0],[0,0,0,1],0,15000000,-1]]}'), reads: `{"name":"Old","parts":[${PART}]}` };
const BROKEN = ['', 'hello', '!!!!', b64('null'), b64('{"p":1}'), b64('{"p":[null]}'), b64('{"p":[]}x'), OLD.code.slice(0, -9)];
// (the code drops a power outside the range the hangar offers: the stock Rocket's side boosters are below it)
const coded = (d) => encodeDesign({ ...d, parts: d.parts.map((p) => (p.power < POWER_RANGE[0] ? { ...p, power: undefined } : p)) });
const sorted = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));

export async function runCase() {
  const out = [], add = (name, bad, n) => out.push({ name, ok: !bad.length && n > 0, why: bad.slice(0, 3).join('; ') || `${n}` });
  const stock = makePresets(); let bad = [];
  for (const d of stock) { const code = encodeDesign(d), back = decodeDesign(code); if (back.name !== d.name || back.parts.length !== d.parts.length || back.parts.some((p, i) => p.id !== d.parts[i].id || p.parent !== d.parts[i].parent) || encodeDesign(back) !== coded(d)) bad.push(d.name); }
  add('every stock design comes back from its code', bad, stock.length);
  bad = []; const some = randomBuilds(100, 41); some.forEach((d, i) => { const code = encodeDesign(d); if (encodeDesign(decodeDesign(code)) !== code) bad.push(`build ${i}`); });
  add('and any other design', bad, some.length);
  add('an old code still loads', sorted(decodeDesign(OLD.code)) === sorted(JSON.parse(OLD.reads)) ? [] : [JSON.stringify(decodeDesign(OLD.code))], 1);
  bad = BROKEN.filter((x) => { try { decodeDesign(x); return true; } catch { return false; } });
  add('a broken code is refused', bad.map((x) => JSON.stringify(x)), BROKEN.length);
  return out;
}
