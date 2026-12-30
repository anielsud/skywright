// Node suite: the border between the page and the game (kern/border.h, src/link.js): the script (borderScript.js) over each way across, straight, late, as the app's text, with frames
// skipped and repeated, the page dying in the middle and another taking over; then what must be refused: a number skipped, one doubled, wrong lengths, another version, numbers that aren't.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeLink } from '../../src/link.js';
import { linkWasm } from '../../src/linkWasm.js';
import { late } from '../../src/linkLate.js';
import { linkApp, toText, toBytes } from '../../src/linkApp.js';
import { play } from './borderScript.js';
const REPO = fileURLToPath(new URL('../../', import.meta.url)), SECTIONS = ['run', 'input', 'sound', 'readouts', 'online', 'log', 'hangar', 'try'];
export const nodeSuite = { files: ['kern/border.h', ...SECTIONS.map((s) => `kern/border/${s}.h`), 'src/link.js', 'src/linkWasm.js', 'src/linkApp.js', 'src/linkLate.js', 'tools/test/borderScript.js', 'tools/test/border.js'], headless: true };
export const cases = () => [{ id: 'straight' }, { id: 'three frames late', n: 3 }, ...[1, 2, 3, 4, 5, 6].map((seed) => ({ id: `at random ${seed}`, n: seed % 4, seed, random: true, dies: 60 + seed * 23 })), { id: "the app's text", app: true, dies: 150 }, { id: 'tampered with' }, { id: 'refused' }, { id: 'flights and rates' }, { id: 'a full queue' }, { id: 'what the page imports' }].map((c) => ({ cost: 1, ...c }));

const dice = (q) => () => (q = (q * 16807) % 2147483647) / 2147483647, turn = () => Promise.resolve();
// a game of its own, its clocks a frame at a time
const game = (o = {}) => { let t = 0; const F = linkWasm({ clock: () => t, ms: () => t * 1000, frame: () => { t += 1 / 60; o.frame?.(F); }, ...(o.E && { E: o.E }) }); return F; };
export async function runCase(c) {
  const out = [], ok = (name, v, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!v, why: String(why) });
  if (c.id === 'tampered with') await tampered(ok); else if (c.id === 'refused') await refused(ok); else if (c.id === 'flights and rates') await flights(ok); else if (c.id === 'a full queue') await full(ok); else if (c.id === 'what the page imports') imports(ok);
  else {
    const F = game(), bridge = { cross: (s) => { const p = F.cross(toBytes(s)); return p ? toText(p) : ''; } }, way = () => (c.app ? linkApp(bridge) : c.random ? late(F, c.n, dice(c.seed * 77 + 5)) : c.n ? late(F, c.n) : F), seed = c.seed || 1; let before = null;
    if (c.app) { const all = Uint8Array.from({ length: 70000 }, (_, i) => i & 255); ok('a byte is a character', toBytes(toText(all)).every((x, i) => x === all[i])); }
    if (c.dies) { const one = makeLink(); await one.open(way()); const r = await play(one, { turn, n: 400, seed: seed + 100, stop: (i) => i === c.dies }); ok('the first page', !r.bad.length && r.seen.length > 20, r.bad.join('; ') || r.seen.length); before = r.said; }
    const link = makeLink(), at = await link.open(way()), r = await play(link, { turn, n: 400, seed }); for (const [name, v, why] of r.checks) ok(name, v, why); ok('what it opened', at.version === 1 && at.names.includes('try.say') && at.state === link.P && at.how.startsWith(c.app ? 'app' : 'here'), at.how);
if (before) ok('between them the two pages were told all, none missing', r.said[0] <= before.at(-1) + 1 && r.said[0] > before[0], `the first to ${before.at(-1)}, the second from ${r.said[0]}`);
  }
  return out;
}

// what's sent is changed on its way, now and then: never taken for good, and the script still comes out whole
async function tampered(ok) {
  const REC = 32, HEAD = 40, up8 = (n) => (n + 7) & ~7; let hurt = {}, on = true; const rnd = dice(11);
  const records = (b, at) => { const L = []; while (at < b.length) { const h = new Int32Array(b.buffer, b.byteOffset + at, 6), n = REC + h[4] * 8 + up8(h[5]); L.push([at, n]); at += n; } return L; };
  const spoil = (b, first, head) => {
    b = b.slice(); const L = records(b, first), I = new Int32Array(b.buffer), w = Math.floor(rnd() * 8); if (!on || !L.length || w > 4) return b; const [at, n] = L[Math.floor(rnd() * L.length)], did = (s) => (hurt[s] = (hurt[s] || 0) + 1);
    if (w === 0) { did(`${head} skipped`); const o = new Uint8Array(b.length - n); o.set(b.subarray(0, at)); o.set(b.subarray(at + n), at); new Int32Array(o.buffer)[1] = o.length; return o; }
    if (w === 1) { did(`${head} doubled`); const o = new Uint8Array(b.length + n); o.set(b.subarray(0, at + n)); o.set(b.subarray(at), at + n); new Int32Array(o.buffer)[1] = o.length; return o.length > 65536 ? b : o; }
    if (w === 2) { did(`${head} long`); I[at / 4 + 5] = 1 << 20; return b; } if (w === 3) { did(`${head} negative`); I[at / 4 + 4] = -5; return b; } did(`${head} cut`); return b.subarray(0, b.length - 8);
  };
  let faults = 0; const F = game(), sizes = {}, way = { how: 'tampered', cross(b) { const p = F.cross(spoil(b, HEAD + up8(new Int32Array(b.buffer, b.byteOffset, 10)[8] * 4), 'over:')); const h = new Int32Array(p.buffer, p.byteOffset, 14); faults = h[10]; let at = 56 + h[9]; for (let k = 0; k < 16; k++) if ((h[8] >> k) & 1) at += sizes[k]; return spoil(p, at, 'back:'); } };
  sizes[15] = up8((5 + 100) * 4); const link = makeLink(); await link.open(way); const r = await play(link, { turn, n: 400, seed: 9 }); on = false;
  for (const [name, v, why] of r.checks) if (name !== 'no faults') ok(name, v, why); ok('each kind of harm was done, both ways', Object.keys(hurt).length === 10 && Object.values(hurt).every((n) => n > 5), JSON.stringify(hurt)); ok('and seen, both ways', faults > 50 && link.faults > 50, `${faults} ${link.faults}`);
}

// one block at a time, by hand: what the game makes of it
async function refused(ok) {
  const F = game(), M = () => F.E.memory.buffer; let no = 0;
  const block = (session, { version = 1, flags = 0, seen = 0, read = 0, given = 0, numbers = [], recs = [], bytes = null } = {}) => {
    const R = recs.map(({ no: k, kind, nums = [], n = nums.length, tail = 0, flight = 0 }) => { const r = new ArrayBuffer(32 + nums.length * 8); new Int32Array(r, 0, 6).set([k, kind, flight, 0, n, tail]); new Float64Array(r, 32).set(nums); return new Uint8Array(r); }), g = (numbers.length * 4 + 7) & ~7, b = new Uint8Array(40 + g + R.reduce((s, r) => s + r.length, 0));
    new Int32Array(b.buffer, 0, 10).set([version, bytes ?? b.length, session, flags, ++no, seen, read, 0, given, 0]); new Float32Array(b.buffer, 40, numbers.length).set(numbers); let at = 40 + g; for (const r of R) { b.set(r, at); at += r.length; } return b;
  };
  const go = (b) => { const p = F.cross(b), h = new Int32Array(p.buffer.slice(p.byteOffset, p.byteOffset + 56)); void M; return { version: h[0], bytes: h[1], session: h[2], got: h[4], done: h[5], faults: h[10], names: h[9] }; }, SAY = (15 << 8) | 1, say = (k, n) => ({ no: k, kind: SAY, nums: [n] });
  let r = go(block(5, { version: 2 })); ok('a page of another version is told only ours', r.version === 1 && r.bytes === 56 && r.session === 0 && !r.names, JSON.stringify(r)); r = go(block(5, { recs: [say(1, 1)] })); ok('nothing before it is opened', r.got === 0 && r.session === 0);
  r = go(block(5, { flags: 1 })); ok('opened', r.session === 5 && r.names > 50); r = go(block(5, { recs: [say(1, 1), say(2, 2)] })); ok('two commands', r.got === 2 && r.done === 2 && r.faults === 0, JSON.stringify(r)); let f = r.faults;
  const bad = (what, b, got = 2) => { r = go(b); ok(what, r.got === got && r.faults === f + 1, JSON.stringify(r)); f = r.faults; };
  bad('a number skipped', block(5, { recs: [say(4, 3)] })); r = go(block(5, { recs: [say(1, 1), say(2, 2)] })); ok('one had already: nothing', r.got === 2 && r.faults === f); bad('a wrong length', block(5, { recs: [say(3, 3)], bytes: 48 })); bad('a record longer than its block', block(5, { recs: [{ no: 3, kind: SAY, nums: [3], n: 400 }] })); bad('a negative one', block(5, { recs: [{ no: 3, kind: SAY, nums: [3], n: -1 }] })); bad('one that wraps round', block(5, { recs: [{ no: 3, kind: SAY, nums: [3], tail: 0x7fffffff }] }));
  bad('events read that were never told', block(5, { read: 1e6 })); bad('a tick that has not been', block(5, { seen: 1e6 })); bad('the wrong count of numbers', block(5, { given: 3, numbers: [1, 2, 3] })); bad('a number that is none', block(5, { given: 6, numbers: [1, NaN, 3, 4, 5, 6] }));
  bad('an unknown command is passed over', block(5, { recs: [{ no: 3, kind: (15 << 8) | 99 }] }), 3); bad('an unknown section', block(5, { recs: [{ no: 4, kind: 9 << 8 | 1 }] }), 4); bad('a command with a number that is none', block(5, { recs: [say(5, Infinity)] }), 5); r = go(block(5, { recs: [say(6, 3)] })); ok('and the next is heard', r.done === 6 && r.faults === f);
  r = go(block(8, { flags: 1 })); r = go(block(5, { recs: [say(7, 4)] })); ok('a page that is gone is not heard', r.session === 8 && r.got === 6); r = go(block(5, { flags: 1 })); ok('nor opens again', r.session === 8);
  const link = makeLink(); let e = null; await link.open({ how: 'other', cross: () => new Uint8Array(new Int32Array([2, 8]).buffer) }).catch((x) => (e = x)); ok('the page knows a game of another version', e?.game === 2 && e.page === 1, e);
  const L = makeLink(); await L.open(F); for (const [what, x] of [['an unknown command', () => L.do('try.nothing')], ['no number', () => L.do('try.say', NaN)], ['a text that is too long', () => L.do('try.say', 1, 'x'.repeat(70000))], ['an unknown event', () => L.on('try.nothing', () => {})]]) { let t = 0; try { x(); } catch { t = 1; } ok(`${what}: said at once`, t); }
}

async function flights(ok) {
  const F = game(); let sent = 0, frames = 0; const way = { how: 'counted', cross(b) { const p = F.cross(b); frames++; if ((new Int32Array(p.buffer, p.byteOffset, 9)[8] >> 15) & 1) sent++; return p; } }, link = makeLink(), flew = [], said = []; await link.open(way); link.on('try.flew', (e, k) => flew.push(k)); link.on('try.said', (e, k) => said.push(k));
  link.do('try.next'); link.do('try.fly', 1); link.do('try.say', 1, ''); link.frame(); ok('a command given in the flight before is dropped, one about none is not', link.P.flight === 1 && !flew.length && said.length === 1, `${link.P.flight} ${flew} ${said}`); link.do('try.fly', 2); link.frame(); ok('one in this is not', flew.join() === '2', flew);
  link.do('try.fly', 3); link.do('try.burst', 1); link.do('try.next'); link.frame(); ok('events of a flight that is over by the time they come are dropped', flew.join() === '2' && said.length === 2, `${flew} ${said}`); link.event && ok('an event has its time', link.event.at >= 0 && link.event.at <= link.P.clock, link.event.at);
  { let lose = 0; const G = game(), one = makeLink(); await one.open({ how: 'lossy', cross(b) { const p = G.cross(b); return lose-- > 0 ? null : p; } }); for (let i = 0; i < 9; i++) one.frame(); one.do('try.say', 1, ''); lose = 1; one.frame(); const was = one.P.try.last; for (let i = 0; i < 9; i++) one.frame(); ok('numbers that changed once, in a packet that was lost, come with the next', was === 0 && one.P.try.last === 1, `${was} ${one.P.try.last}`); }
  frames = sent = 0; for (let i = 0; i < 60; i++) { link.do('try.say', 2 + i, ''); link.frame(); } ok('numbers that go over every 50 ms at most', sent >= 15 && sent <= 21, `${sent} times in ${frames} frames`); sent = 0; for (let i = 0; i < 30; i++) link.frame(); ok('and not at all while they stay the same', sent <= 1, sent);
}

// a page that stops reading: what there's no room for is refused and counted, what was taken comes
async function full(ok) {
  const F = game(), link = makeLink(), got = []; await link.open(F); link.on('try.said', (e) => got.push(e)); link.do('try.burst', 20000); const s = []; link.ask('try.bulk', 200000).then((r) => s.push(r[0])); for (let i = 0; i < 40; i++) { link.frame(); await turn(); }
  ok('what was taken came, in order', got.length > 3000 && got.length < 20000 && got.every((e, i) => e === i + 1), got.length); ok('what was not is counted', link.P.lost > 0 && link.P.try.refused === 20000 - got.length, `${link.P.lost} ${link.P.try.refused}`); ok('a long answer with no room is refused whole', s[0] === -1, s); const [n, b] = await (async () => { let r; link.ask('try.bulk', 200000).then((x) => (r = x)); for (let i = 0; i < 40 && !r; i++) { link.frame(); await turn(); } return r; })(); ok('and comes when there is', n === 200000 && b.length === n && b.every((x, j) => x === ((j * 7 + (j >> 8)) & 255)));
}

// a page's file may import other page files only: no game module (*K.js), no three, nothing that draws. PAGE: add a file as it becomes one
function imports(ok) {
  const PAGE = ['link.js', 'linkApp.js', 'linkLate.js', 'controls.js', 'padMap.js', 'page/padPage.js', 'net.js', 'yard.js', 'hud.js', 'gvision.js', 'page/flightLog.js', 'page/flightPage.js', 'page/tunnelPage.js', 'page/words.js', 'loadBar.js', 'audio.js', 'motorSound.js', 'soundClips.js'], seen = new Set(), bad = []; const look = (f, by) => { if (seen.has(f)) return; seen.add(f); if (/K\.js$|^gfx\/|three/.test(f)) { bad.push(`${by}: ${f}`); return; } if (f === 'linkWasm.js' || f === 'gameHere.js' || f.startsWith('vendor/')) return; /* (the browser's way over, and the game it opens on: the one door. pagefiles.js follows the whole page) */ for (const [, , g] of readFileSync(`${REPO}src/${f}`, 'utf8').matchAll(/(from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) look(new URL(g, `file:///${f}`).pathname.slice(1), f); };
  for (const f of PAGE) look(f, '-'); ok('only page files', !bad.length && seen.size >= 4, bad.join('; ') || [...seen].join()); const h = readFileSync(`${REPO}src/link.js`, 'utf8').split('\n').findIndex((l) => !l.startsWith('//')); ok('how to add a section, at the top of link.js, in under 15 lines', h < 15, h);
}
