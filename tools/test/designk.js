// The stock designs as data and the share code, compiled (kern/stock.h, kern/share.h, kern/decimal.h; src/design.js) against the JavaScript they replaced (tools/test/ref/design.js): the stock ones to
// the last number and the order of their keys; codes written byte for byte; codes read to the same design, the old short ones, odd ones and broken ones too; numbers written and read as JSON has them.
import * as N from '../../src/design.js';
import * as O from './ref/design.js';
import { randomBuilds } from './meshcheck.js';

export const nodeSuite = { files: ['kern/designs.cpp', 'kern/stock.h', 'kern/share.h', 'kern/decimal.h', 'src/design.js', 'tools/test/designk.js'], headless: true };
export const cases = () => [{ id: 'the stock ones' }, { id: 'codes of designs', cost: 4 }, { id: 'codes of odd designs', cost: 4 }, { id: 'odd codes', cost: 2 }, { id: 'numbers', cost: 4 }];

const rng = (seed) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const same = (a, b) => Object.is(a, b) || (!!a && !!b && typeof a === 'object' && typeof b === 'object' && Object.keys(a).join() === Object.keys(b).join() && Object.keys(a).every((k) => same(a[k], b[k])));
const tally = () => { let n = 0, bad = 0, first = ''; return { is(ok, what) { n++; if (!ok) { bad++; first ||= what(); } }, check: (name) => ({ name, ok: !bad && n > 0, why: `${bad}/${n} differ; ${first}` }) }; };
const tried = (f) => { try { return { ok: f() }; } catch { return { no: true }; } };
const show = (v) => JSON.stringify(v)?.slice(0, 300);
function reads(t, code, what) { const a = tried(() => N.decodeDesign(code)), b = tried(() => O.decodeDesign(code)); t.is(same(a, b), () => `${what} ${show(code)}: ${show(a)}, before ${show(b)}`); }
function writes(t, d, what) { const a = tried(() => N.encodeDesign(d)), b = tried(() => O.encodeDesign(d)); t.is(same(a, b), () => `${what}: ${a.ok ? Buffer.from(a.ok, 'base64').toString() : show(a)}, before ${b.ok ? Buffer.from(b.ok, 'base64').toString() : show(b)}`); return b.ok; }
const b64 = (t) => Buffer.from(t, 'utf8').toString('base64');

const NAMES = ['Kestrel', '', 'Zoë’s “plane” ✈️ 🚀', 'a\\b"c\n\t\u0001\u007f\u2028', 'lone \ud800 and \udc00 halves', '名前', '  spaced  '];
// a design shaken: numbers of every size, halves to be rounded, power and burn there, null or not, odd paint and parents
function shaken(d, R) {
  const num = () => { const k = (R() * 8) | 0; return k === 0 ? ((R() * 20000 - 10000) | 0) / 2000 : k === 1 ? ((R() * 2000 - 1000) | 0) / 20000 : k === 2 ? R() * 10 - 5 : k === 3 ? -R() * 1e-4 : k === 4 ? [0, -0, 1, 0.1, 1e-7, 1.0005, 2.5e-3, NaN, Infinity][(R() * 9) | 0] : k === 5 ? (R() - 0.5) * 10 ** ((R() * 30) | 0) : k === 6 ? (R() * 100 | 0) / 8 : R(); };
  const c = O.cloneDesign(d); c.name = NAMES[(R() * NAMES.length) | 0]; if (R() < 0.3) c.vertical = R() < 0.5; if (R() < 0.2) c.livery = R() < 0.5 ? 'nothing such' : '';
  for (const p of c.parts) {
    if (R() < 0.6) p.pos = [num(), num(), num()]; if (R() < 0.4) p.quat = [num(), num(), num(), num()]; if (R() < 0.3) p.scale = [num(), 1 + R(), num()];
    if (R() < 0.3) p.power = [R() * 2.75 + 0.25, 1.2000000000000002, null, 9, num()][(R() * 5) | 0]; if (R() < 0.3) p.burn = [5 + R() * 115, null, 20, num()][(R() * 4) | 0];
    if (R() < 0.1) p.color = R() < 0.5 ? null : undefined; if (R() < 0.1) p.parent = R() < 0.5 ? undefined : num();
  }
  return c;
}

export async function runCase(c, ctx) {
  const t = tally(), R = rng(c.id.length * 7);
  if (c.id === 'the stock ones') {
    const a = N.makePresets(), b = O.makePresets();
    t.is(a.length === b.length, () => `${a.length} designs, ${b.length} before`); b.forEach((d, i) => t.is(same(a[i], d), () => `${d.name}: ${show(a[i])}, before ${show(d)}`));
    t.is(same(N.makePresets(), a) && N.makePresets()[0] !== a[0], () => 'made again');
    return [t.check('every stock design, every number and key')];
  }
  if (c.id === 'codes of designs') {
    for (const d of [...O.makePresets(), ...randomBuilds(400, 41), { name: 'My Vehicle', parts: [] }]) { const code = writes(t, d, d.name); reads(t, code, d.name); t.is(tried(() => N.encodeDesign(N.decodeDesign(code))).ok === O.encodeDesign(O.decodeDesign(code)), () => `${d.name} round again`); }
    return [t.check('stock and 400 random designs: the same code, read back the same')];
  }
  if (c.id === 'codes of odd designs') {
    const all = [...O.makePresets(), ...randomBuilds(60, 43)];
    for (let i = 0; i < 1500; i++) { const d = shaken(all[(R() * all.length) | 0], R), code = writes(t, d, d.name); if (code) reads(t, code, d.name); }
    return [t.check('1500 shaken designs: the same code, read back the same')];
  }
  if (c.id === 'odd codes') {
    const P = '["fus_light",[0,0,0],[0,0,0,1],0,15000000,-1]';
    const texts = [`{"n":"Old","p":[${P}]}`, `{"p":[${P}]}`, `{"n":"","p":[]}`, `{"n":"x","l":"kestrel","v":1,"p":[${P}]}`, `{"l":"__none","v":0,"p":[["nothing",[0,0,0]],${P}]}`, ` {\n "p" : [ ${P} ] , "n" : "sp\\u00e9\\n\\"q\\/" } `,
      `{"p":[["e_jet_ab",[1e0,-0,2.5E+1],[0,0,0,1],1,0,0,[1,2,3]]]}`, `{"p":[["e_jet_ab",[1,2,3],[0,0,0,1],true,null,null,0,{"w":2,"b":300}]]}`, `{"p":[["e_rocket",[1,2,3],[0,0,0,1],"",5,0,[1,0,1],{"w":0.25,"b":5}]]}`,
      `{"p":[["e_rocket",[1,2],[0,0,0,1],{},5,0,[1,1],{"w":"2"}]]}`, `{"p":[["e_rocket"]]}`, `{"p":[[],["zz"],"abc",5,true]}`, `{"p":[null]}`, `{"p":1}`, `{}`, `[]`, `null`, `{"p":[]}x`, `{"p":[01]}`, `{"p":[1.]}`, `{"p":[+1]}`, `{"p":[.5]}`, `{"p":[],}`, `{'p':[]}`, `{"p":[NaN]}`, `{"p":["\\x"]}`, `{"p":[] "n":1}`, '', `{"n":"a","n":"b","p":[]}`, `{"p":[["fus_light",[123456789012345678901234567890,1e400,-1e-400],[4.9e-324,2.2250738585072014e-308,1.7976931348623157e308,0.1000000000000000055511151231257827],0,1,2]]}`];
    for (const x of texts) reads(t, b64(x), 'text');
    const code = O.encodeDesign(O.makePresets()[3]);
    for (const x of [code, `  ${code}\n`, code.replace(/(.{40})/g, '$1\n'), code.replace(/=+$/, ''), `${code}=`, `${code}x`, code.slice(1), code.slice(0, -3), 'hello', '!!!!', 'a', '', '====', btoa('\xff\xfe{}'), btoa('{"n":"\xc0\x80","p":[]}'), btoa('{"n":"\xed\xa0\x80","p":[]}'), '✈']) reads(t, x, 'code');
    for (let i = 0; i < 1500; i++) { const k = (R() * code.length) | 0; reads(t, code.slice(0, k) + 'ABab09+/= '[(R() * 11) | 0] + code.slice(k + 1), 'a letter changed'); }
    return [t.check('old, odd and broken codes: the same design, or refused as before')];
  }
  // numbers: written as a parent (as it is) and read back; read from decimals of every length
  const bits = new DataView(new ArrayBuffer(8)), any = () => { bits.setUint32(0, (R() * 4294967296) >>> 0); bits.setUint32(4, (R() * 4294967296) >>> 0); return bits.getFloat64(0); };
  const values = [0, -0, 1, -1, 0.1, 1 / 3, 1e21, 1e-7, 1e-6, 123e19, 5e-324, 2 ** -1022, Number.MAX_VALUE, 2 ** 53 + 2, 100, 1.2000000000000002];
  for (let e = -1074; e <= 1023; e += 7) values.push(2 ** e, 2 ** e * (1 + Number.EPSILON));
  while (values.length < 4000) values.push(values.length % 2 ? any() : (R() - 0.5) * 10 ** ((R() * 40 - 20) | 0));
  for (let i = 0; i < values.length; i += 100) {
    const d = { name: 'n', parts: values.slice(i, i + 100).map((v) => ({ id: 'fus_light', pos: [v, 0, 0], quat: [v, 0, 0, 1], mirror: false, color: v, parent: v })) };
    const code = writes(t, d, 'numbers'); reads(t, code, 'numbers');
  }
  for (let i = 0; i < 400; i++) {
    let s = ''; for (let j = 0, n = 1 + ((R() * (i % 10 ? 25 : 900)) | 0); j < n; j++) s += (R() * 10) | 0; s = s.replace(/^0+/, '') || '0';
    const x = `${R() < 0.5 ? '-' : ''}${s}${R() < 0.7 ? `.${(R() * 1e9) | 0}` : ''}${R() < 0.6 ? `e${(R() * 700 - 350) | 0}` : ''}`;
    reads(t, b64(`{"p":[["fus_light",[${x}],[0],0,${x},0]]}`), 'decimal');
  }
  for (const x of ['1.00000000000000011102230246251565404236316680908203125', '1.00000000000000011102230246251565404236316680908203124', '1.00000000000000011102230246251565404236316680908203126', '9007199254740993', '2.47032822920623272e-324', '1.7976931348623159e308']) reads(t, b64(`{"p":[["fus_light",[${x}],[0],0,0,0]]}`), x);
  return [t.check('numbers written and read as JSON has them')];
}
