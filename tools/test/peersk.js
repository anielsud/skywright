// Node suite: online play's C++ (kern/peers.h, kern/border/online.h) with src/net.js and src/peersK.js round it. The others' blended states and what of ours is sent, against the
// JavaScript they stand in for (ref/peers.js), every number, on made-up arrivals (jitter, loss, repeats, wrong order, stalls, a player leaving and coming back), with the link
// straight and three frames late; then what a hostile page can send; then whole sessions of Nets in one program over a stand-in for PeerJS. Nothing is connected to anything.
import { makeLink } from '../../src/link.js';
import { linkWasm } from '../../src/linkWasm.js';
import { late } from '../../src/linkLate.js';
import { Net } from '../../src/net.js';
import { PeersK } from '../../src/peersK.js';
import { encodeDesign, decodeDesign } from '../../src/design.js';
import { HEADLESS } from '../../src/aircraft.js';
import { RUNWAYS, RWY } from '../../src/world.js';
import { SnapBuffer, Sender, packState, unpackState } from './ref/peers.js';
import { mulberry32 } from '../../src/noise.js';
import * as THREE from 'three';
export const nodeSuite = { files: ['kern/peers.h', 'kern/border/online.h', 'kern/border.h', 'vendor/kern/game.js', 'src/net.js', 'src/peersK.js', 'src/remote.js', 'src/link.js', 'tools/test/ref/peers.js', 'tools/test/peersk.js'], headless: true };
export const cases = () => [...[0, 3].flatMap((n) => [1, 2, 3].map((seed) => ({ id: `blended ${seed}${n ? ', three frames late' : ''}`, seed, n }))), { id: 'sent', n: 0 }, { id: 'sent, three frames late', n: 3 }, { id: 'who is where' }, { id: 'hostile' }, { id: 'a session', n: 0 }, { id: 'a session, three frames late', n: 3 }].map((c) => ({ cost: 2, ...c }));

let clock = 1000;
const quiet = { toast() {} }, audio = { play() {} }, LS = { get: (k, d) => d, set() {} };
// a page's Net and its game, each with a link and a game module's border of its own
async function page(n = 0, design = null, name = 'Pilot') {
  const F = linkWasm({}), link = makeLink(); await link.open(n ? late(F, n) : F);
  const toasts = [], hud = { toast: (t) => toasts.push(t) }, net = new Net({ link, hud, audio, LS: { get: () => name, set() {} }, design: () => design, partsOf: (c) => decodeDesign(c).parts.length, placeName: (l) => l, getCfg: () => ({ realism: 'pilot' }) });
  const game = (net.game = new PeersK(net, { link, hud, audio, addDebris() {} }));
  return { F, link, net, game, toasts, E: F.E, get S() { game.K; return game.S; }, sample(id) { const E = game.K; return E.prSample(game.S, id, performance.now()) ? Array.from(game.nums(E.prOut(game.S), 18)) : null; } };
}
const flat = (s) => (s ? [1, s.x.x, s.x.y, s.x.z, s.q.x, s.q.y, s.q.z, s.q.w, s.v.x, s.v.y, s.v.z, s.throttle, s.pitch, s.roll, s.yaw, s.flaps, s.flags, 0] : null);
// (every number bit for bit, but the four of the turn: three.js's slerp takes the browser's own sine and arc, which round the last bit otherwise than C++'s fdlibm ones, kern/fmath.h)
const close = (i) => i >= 4 && i <= 7, same = (a, b) => (a === null || b === null ? a === b : a.length === b.length && a.every((x, i) => (close(i) ? Math.abs(x - b[i]) < 1e-14 : Object.is(x, b[i]))));
const fresh = () => ({ x: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3() });
// a made-up vehicle of someone's, somewhere
const craft = (rnd) => { const u = (a) => (rnd() - 0.5) * 2 * a, q = new THREE.Quaternion(u(1), u(1), u(1), u(1)).normalize(); return { x: { x: u(3000), y: rnd() * 800, z: u(3000) }, q, v: { x: u(200), y: u(50), z: u(200) }, ctl: { throttle: rnd(), pitch: u(1), roll: u(1), yaw: u(1) }, flaps: Math.floor(rnd() * 3), gearDown: rnd() < 0.5, smokeOn: rnd() < 0.3, parts: [{ alive: true, engine: { burning: rnd() < 0.2 } }], dead: false }; };

export async function runCase(c) {
  const out = [], ok = (name, v, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!v, why: String(why) }), was = [performance.now, Math.random, HEADLESS.on, globalThis.setInterval];
  performance.now = () => clock; clock = 1000; Math.random = mulberry32(3); HEADLESS.on = false; globalThis.setInterval = () => 0; // (no heartbeats of their own)
  try {
    if (c.id.startsWith('blended')) await blended(c, ok); else if (c.id.startsWith('sent')) await sent(c, ok); else if (c.id === 'who is where') await where(ok); else if (c.id === 'hostile') await hostile(ok); else await session(c, ok);
  } finally { [performance.now, Math.random, HEADLESS.on, globalThis.setInterval] = was; }
  return out;
}

// Messages from up to four players through Net.onData, as they'd arrive; each frame every player's blend, ours and the old one's. Late, the old is fed what the C++ can have
// heard by now: the same operations in the same order, as far as makes the two agree, never going back, and none left over at the end.
async function blended({ seed, n }, ok) {
  const rnd = mulberry32(seed), P = await page(n), ids = [2, 3, 4, 5], senders = new Map(), old = new Map(), waiting = [], stats = { sent: 0, lost: 0, twice: 0, back: 0, left: 0, again: 0 }; let frames = 0, compared = 0, coasted = 0, between = 0, bad = '', worst = 0;
  P.net.role = 'host'; P.net.myId = 1;
  const op = (f) => (n ? waiting.push({ at: frames, f }) : f()), feed = () => { const { f } = waiting.shift(); f(); };
  const join = (id) => { const late0 = 3000 + rnd() * 1e6; senders.set(id, { off: late0, next: clock, air: [] }); P.net.addPlayer({ id, name: `p${id}`, design: null, slot: id, broken: [] }); op(() => old.set(id, new SnapBuffer())); };
  for (const id of ids) join(id);
  for (; frames < 2400; frames++) {
    clock += [16.7, 16.6, 33, 8.3, 100][Math.floor(rnd() * 5)] + (rnd() < 0.004 ? 900 + rnd() * 2000 : 0);
    for (const [id, s] of senders) {
      while (s.next <= clock) { s.next += 1000 / 15; if (rnd() < 0.1) { stats.lost++; continue; } const m = packState(id, craft(rnd)); m[2] = Math.round(s.next + s.off); s.air.push([s.next + 20 + rnd() * (rnd() < 0.05 ? 700 : 120), m]); if (rnd() < 0.05) { stats.twice++; s.air.push([s.next + 300 * rnd(), m.slice()]); } }
      const here = s.air.filter((a) => a[0] <= clock).sort((a, b) => a[0] - b[0]); s.air = s.air.filter((a) => a[0] > clock);
      for (const [at, m] of here) {
        const real = clock, came = Math.min(real, Math.max(at, real - 5)); clock = came; const wire = JSON.parse(JSON.stringify(m)); if (s.lastT > m[2]) stats.back++; s.lastT = m[2]; P.net.onData(wire, null); stats.sent++; clock = real;
        op(() => { const t = clock; clock = came; old.get(id)?.push(unpackState(wire)); clock = t; });
      }
    }
    if (rnd() < 0.004) { const id = ids[Math.floor(rnd() * 4)]; if (senders.has(id)) { stats.left++; senders.delete(id); P.net.onData({ type: 'left', id }, null); op(() => old.delete(id)); } else { stats.again++; join(id); } }
    if (rnd() < 0.003) { const id = ids[Math.floor(rnd() * 4)]; if (senders.has(id)) { P.net.onData({ type: 'respawn', id }, null); op(() => old.get(id)?.clear()); } }
    P.link.frame(); P.game.take();
    const ours = ids.map((id) => P.sample(id));
    for (;;) {
      const theirs = ids.map((id) => (old.get(id) ? flat(old.get(id).sample(fresh())) : null)), j = ids.findIndex((id, i) => !same(ours[i], theirs[i]));
      if (j < 0) break;
      if (!n || !waiting.length) { bad ||= `frame ${frames}, player ${ids[j]}, at ${ours[j]?.findIndex((x, i) => (close(i) ? !(Math.abs(x - theirs[j]?.[i]) < 1e-14) : !Object.is(x, theirs[j]?.[i])))}: ${ours[j]} not ${theirs[j]}`; break; }
      feed();
    }
    if (n) { while (waiting.length && frames - waiting[0].at > 20) feed(); if (waiting.length) worst = Math.max(worst, frames - waiting[0].at); }
    if (bad) break;
    for (let i = 0; i < 4; i++) if (ours[i]) { compared++; const b = old.get(ids[i]), rt = clock - b.off - 120, last = b.snaps.at(-1); if (rt > last.t) coasted++; else if (rt > b.snaps[0].t) between++; }
    // (without this the straight run would compare against an old buffer that was never fed)
  }
  ok('every number of every blend the same', !bad, bad);
  if (n) { for (let i = 0; i < 12; i++) P.link.frame(); while (waiting.length) feed(); ok('and the same once all have come: nothing lost or doubled', ids.every((id) => same(P.sample(id), old.get(id) ? flat(old.get(id).sample(fresh())) : null))); }
  ok('it was put to the test', compared > 3000 && between > (n ? 400 : 2000) && coasted > 50 && /* (late: the newest aren't there yet, so more are coasted) */ stats.lost > 100 && stats.twice > 50 && stats.back > 50 && stats.left > 1 && stats.again > 0, JSON.stringify({ compared, between, coasted, ...stats }));
  ok('nothing refused', P.link.P.online.refused === 0 && P.link.faults === 0, `${P.link.P.online.refused} ${P.link.faults}`);
}

// ours, over a flight with frames of all lengths, dying and coming back: the same messages at the same frames (late: the same, later)
async function sent({ n }, ok) {
  const rnd = mulberry32(17), P = await page(n), mine = [], theirs = [], old = new Sender(), camera = new THREE.PerspectiveCamera(), w = craft(rnd);
  P.net.role = 'host'; P.net.myId = 7; P.net.send = (m) => mine.push(JSON.stringify(m)); const f = { ac: w, env: {}, world: {} }; P.net.F = P.game.F = f; let atOnce = true;
  for (let i = 0; i < 1500; i++) {
    clock += 5 + rnd() * 90; const dt = [1 / 60, 0.022, 0.05, 0.2, 1 / 120, 0.0666666666666667][Math.floor(rnd() * 6)];
    Object.assign(w, craft(rnd)); if (i % 97 === 0) { w.x = { x: -0.04, y: -0.05, z: 0.05 }; w.v = { x: -0.25, y: 2.5, z: 1e5 }; } w.dead = i % 300 > 270;
    old.update(dt, 7, w, (m) => theirs.push(JSON.stringify(m))); P.net.update(dt, f, camera, 'metric'); if (!n && mine.length !== theirs.length) atOnce = false;
  }
  for (let i = 0; i < 12; i++) P.link.frame();
  const j = theirs.findIndex((m, i) => m !== mine[i]); ok('the same messages', mine.length === theirs.length && j < 0 && mine.length > 500, `${mine.length} ${theirs.length} ${mine[j]} ${theirs[j]}`); if (!n) ok('each in the very frame', atOnce);
  P.net.role = 'client'; mine.length = 0; P.net.building({ p: [1.5, 2, -3], E: 5e6, d: [0, -1, 0], s: 80 }); P.net.F = P.game.F = null; P.net.building({ p: [1, 2, 3], E: 1, d: [1, 0, 0], s: 1 }); P.game.ours((E, p) => E.prBroke(p, 12)); for (let i = 0; i < 12; i++) P.link.frame();
  ok('a building hit and a broken part go out as before', mine.join() === '{"type":"event","id":7,"kind":"bldg","p":[1.5,2,-3],"E":5000000,"d":[0,-1,0],"s":80},{"type":"event","id":7,"kind":"break","i":12}' && P.net.myBroken.join() === '12', mine.join());
}

async function where(ok) {
  const rnd = mulberry32(8), P = await page(), old = new Map(); let n = 0, busy = 0, bad = '', picks = new Set();
  P.net.role = 'host'; P.net.myId = 1;
  for (let round = 0; round < 400; round++) {
    P.net.reset(); P.net.role = 'host'; old.clear(); const k = Math.floor(rnd() * 6);
    for (let id = 2; id < 2 + k; id++) { P.net.addPlayer({ id, name: 'x', broken: [] }); const b = new SnapBuffer(); old.set(id, b); if (rnd() < 0.1) continue;
      const w = craft(rnd), r = RUNWAYS[Math.floor(rnd() * RUNWAYS.length)]; if (rnd() < 0.7) w.x = { x: r.x + (rnd() - 0.5) * 180, y: 10 + rnd() * 60, z: (rnd() - 0.5) * (RWY.len + 800) };
      const m = packState(id, w); P.net.onData(m, null); b.push(unpackState(m)); }
    const world = { loc: { rwyH: 10 } }, count = RUNWAYS.map(() => 0); for (const b of old.values()) { const s = b.snaps.at(-1); if (s) RUNWAYS.forEach((r, i) => { if (Math.abs(s.x.x - r.x) < 70 && Math.abs(s.x.z) < RWY.len / 2 + 300 && s.x.y < 10 + 25) count[i]++; }); }
    const want = count.indexOf(Math.min(...count)), got = P.net.freeRunway(world); picks.add(want); if (got !== want) bad ||= `runway ${got} not ${want}`;
    for (let q = 0; q < 10; q++) { const s = [...old.values()].map((b) => b.snaps.at(-1)).filter(Boolean), t = s.length && rnd() < 0.8 ? s[Math.floor(rnd() * s.length)].x : { x: 0, y: 0, z: 0 }, x = t.x + (rnd() - 0.5) * 90, y = t.y + (rnd() - 0.5) * 120, z = t.z + (rnd() - 0.5) * 90, r = rnd() * 30;
      const site = s.some((p) => Math.hypot(p.x.x - x, p.x.z - z) < r + 10 && Math.abs(p.x.y - y) < 40), pad = s.some((p) => Math.hypot(p.x.x - x, p.x.z - z) < 30 && p.x.y < y + 40); n += 2; busy += site + pad;
      if (P.game.near(x, z, r + 10, y, 40, false) !== site) bad ||= `site ${x} ${y} ${z}`; if (P.game.near(x, z, 30, y, 40, true) !== pad) bad ||= `pad ${x} ${y} ${z}`; }
  }
  ok('the runway, the start sites and the pad as before', !bad, bad); ok('of every kind', picks.size === RUNWAYS.length && busy > 500 && busy < n - 500, `${[...picks]} ${busy} of ${n}`);
}

// what a page that means harm can send: no throw, no trap; what's refused is counted; the good player beside it is untouched
async function hostile(ok) {
  const rnd = mulberry32(4), P = await page(), ref = new SnapBuffer(); P.net.role = 'host'; P.net.myId = 1;
  const good = P.net.addPlayer({ id: 2, name: 'good', broken: [] }), foe = P.net.addPlayer({ id: 3, name: 'foe', broken: [1, 2, 'x', -4, 1e9, 2.5, {}, 65536] });
  ok('a list of broken parts is cut to what one can be', foe.broken.join() === '1,2', foe.broken);
  const m = packState(2, craft(rnd)); P.net.onData(m.slice(), null); ref.push(unpackState(m)); clock += 20;
  const refused = () => (P.link.frame(), P.link.P.online.refused), base = packState(3, craft(rnd)), junk = [NaN, Infinity, -Infinity, 1e999, 1e300, -1e14, 'x', '5', null, undefined, {}, [], true, 2 ** 40];
  let r0 = refused(), tried = 0, threw = '';
  const send = (msg, from = null) => { try { P.net.onData(msg, from); } catch (e) { threw ||= `${JSON.stringify(msg)}: ${e.message}`; } };
  for (let at = 2; at < 19; at++) for (const j of junk) { const b = base.slice(); b[2] = base[2] + ++tried; b[at] = j; send(b); }
  const r1 = refused(); ok('a state with a number out of place or out of range is refused', r1 - r0 >= tried - 40 && r1 - r0 <= tried, `${r1 - r0} of ${tried}`);
  for (const j of junk) { const b = base.slice(); b[3] = j; if (typeof j !== 'number' || !(Math.abs(j) <= 1e7)) { const k = refused(); send(b); if (refused() !== k + 1) threw ||= `taken: ${String(j)}`; } }
  r0 = refused(); for (const id of [0, -1, 9, 1e9, 2.5, '__proto__', 'constructor', null, undefined, {}]) { const b = base.slice(); b[1] = id; send(b); } ok('one of an unknown pilot is nobody\'s', refused() === r0);
  for (const msg of [null, 0, 'x', [], ['s'], ['t', 2], base.slice(0, 18), {}, { type: 'nope' }, { type: 'event' }, { type: 'event', kind: 'break' }, { type: 'event', id: 3, kind: 'break', i: 1.5 }, { type: 'event', id: 99, kind: 'break', i: 1 }, { type: 'event', id: '__proto__', kind: 'break', i: 1 },
    { type: 'event', id: 3, kind: 'bldg' }, { type: 'event', id: 3, kind: 'bldg', p: 'abc', d: 5, E: 'x' }, { type: 'event', id: 3, kind: 'bldg', p: [1, 2, 3], d: [0, 0, 1], E: -1 }, { type: 'event', id: 3, kind: 'bldg', p: [1, 2, 1e9], d: [0, 0, 1], E: 5 }, { type: 'respawn' }, { type: 'respawn', id: {} }, { type: 'join' }, { type: 'join', player: 5 }, { type: 'join', player: { id: -3 } }, { type: 'join', player: { id: 'a' } }, { type: 'left' }, { type: 'left', id: 'a' }]) send(msg);
  for (let i = 0; i < 700; i++) send({ type: 'event', id: 3, kind: 'break', i: i * 101 });
  ok('a flood of broken parts is held to 200', (P.link.frame(), P.E.prBroken(P.S, 3)) === 200 && foe.broken.length === 200, `${P.E.prBroken(P.S, 3)} ${foe.broken.length}`);
  for (let i = 0; i < 50; i++) send({ type: 'join', player: { id: 100 + i, name: 'n', broken: 5 } }); ok('a flood of pilots is held to a session\'s', P.net.players.size === 6, P.net.players.size);
  for (let i = 0; i < 3000; i++) send(Array.from({ length: 19 + Math.floor(rnd() * 3) }, (_, k) => (k === 0 ? 's' : k === 1 ? 3 : junk[Math.floor(rnd() * junk.length)])));
  for (let i = 0; i < 3000; i++) { const b = base.slice(); b[2] = Math.floor(rnd() * 1e7); for (let k = 3; k < 19; k++) b[k] = (rnd() - 0.5) * 2 * [1e7, 1e5, 10, 100][Math.floor(rnd() * 4)]; send(b); }
  send(['s', 3, 1e13, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]); const s = P.sample(3);
  ok('whatever came, what is to be drawn is finite', s && s.every(Number.isFinite), s); P.game.take();
  ok('nothing threw', !threw, threw); ok('and the other pilot is as if nothing had come', same(P.sample(2), flat(ref.sample(fresh()))) && good.broken.length === 0, `${P.sample(2)}`);
  // the game's side asked for what isn't there
  const E = P.E, S = P.S; ok('asked for one that is not there: nothing', !E.prSample(S, 0, 0) && !E.prSample(S, NaN, 0) && !E.prSample(S, 555, 0) && E.prBrokenAt(S, 3, 1e6) === -1 && E.prBrokenAt(S, 3, -1) === -1 && !E.prDue(S, NaN) && !E.prDue(S, 1e300));
  const before = P.link.faults; P.link.do('online.state'); P.link.do('online.state', 1, 2); P.link.do('online.join'); P.link.do('online.join', -5); P.link.do('online.broke', 3); P.link.do('online.respawn', 1234); P.link.do('online.bldg', 1); ok('short commands are refused', refused() > 0 && P.link.faults === before);
}

// ---- a stand-in for PeerJS: peers by id in this program, their messages as JSON text, delivered when the test says
function broker() {
  const peers = new Map(), mail = []; let n = 0;
  const emitter = () => { const h = {}; return { on: (e, f) => (h[e] ||= []).push(f), emit: (e, ...a) => { for (const f of h[e] || []) f(...a); } }; };
  const conn = () => { const c = Object.assign(emitter(), { open: false, other: null, send(m) { if (!c.open) return; const s = JSON.stringify(m); mail.push(() => c.other.open && c.other.emit('data', JSON.parse(s))); }, close() { if (!c.open) return; c.open = c.other.open = false; const o = c.other; mail.push(() => { c.emit('close'); o.emit('close'); }); } }); return c; };
  class Peer {
    constructor(id) {
      const me = Object.assign(this, emitter()); me.id = typeof id === 'string' ? id : `anon-${++n}`; me.conns = []; me.destroyed = false;
      mail.push(() => { if (peers.has(me.id)) me.emit('error', Object.assign(Error('taken'), { type: 'unavailable-id' })); else { peers.set(me.id, me); me.emit('open'); } });
    }
    connect(to) {
      const a = conn(), b = conn(); a.other = b; b.other = a; this.conns.push(a);
      mail.push(() => { const p = peers.get(to); if (!p) { this.emit('error', Object.assign(Error(`Could not connect to peer ${to}`), { type: 'peer-unavailable' })); return; } p.conns.push(b); p.emit('connection', b); a.open = b.open = true; a.emit('open'); b.emit('open'); });
      return a;
    }
    destroy() { if (this.destroyed) return; this.destroyed = true; if (peers.get(this.id) === this) peers.delete(this.id); for (const c of this.conns) c.close(); }
    reconnect() {}
  }
  return { Peer, deliver: () => { for (let k = 0; mail.length && k < 1000; k++) mail.shift()(); } };
}

async function session({ n }, ok) {
  const B = broker(), made = []; for (const name of ['Ann', 'Bo', 'Cy']) made.push(await page(n, encodeDesign((await import('../../src/design.js')).makePresets()[0]), name));
  const was = [window.Peer, globalThis.setTimeout, document.getElementById, document.querySelector, document.createElement]; window.Peer = B.Peer;
  const el = () => ({ style: {}, appendChild() {}, remove() {}, setAttribute() {} }); document.getElementById = el; document.querySelector = () => null; document.createElement = el;
  // (its waits run by the test's clock)
  let timers = [], tn = 0; globalThis.setTimeout = (f, ms = 0) => { timers.push({ at: clock + ms, f, n: ++tn }); return tn; }; const cleared = globalThis.clearTimeout; globalThis.clearTimeout = (k) => { timers = timers.filter((t) => t.n !== k); };
  try {
    const rnd = mulberry32(21), pages = [], camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 1e5); camera.position.set(0, 50, 0);
    const world = { loc: { rwyH: 10 } }, flight = (P) => { const ac = Object.assign(craft(rnd), { x: new THREE.Vector3(rnd() * 100, 100, rnd() * 100) }), scene = new THREE.Scene(); ac.v = { x: 0, y: 0, z: 0 }; P.F = { ac, scene, env: { surfRay: null }, world, effects: { trail() {}, sparks() {}, puff() {}, explosion() {} }, cfg: { realism: 'pilot' } }; };
    const step = async (frames) => { for (let i = 0; i < frames; i++) { clock += 1000 / 60; const due = timers.filter((t) => t.at <= clock); timers = timers.filter((t) => t.at > clock); for (const t of due) t.f(); B.deliver(); await null; for (const P of pages) if (P.F) { if (P.fly) P.net.update(1 / 60, P.F, camera, 'metric'); } await new Promise((r) => setImmediate(r)); } };
    const wait = async (p, frames = 600) => { let done = false, v, e = null; p.then((x) => { v = x; done = true; }, (x) => { e = x; done = true; }); for (let i = 0; i < frames && !done; i++) await step(1); if (e) throw e; if (!done) throw Error('never done'); return v; };
    pages.push(...made);
    // (what a remote vehicle is made of isn't this suite's: a stand-in that takes what remote.js would)
    const [A, Bo, Cy] = pages, cfg = { location: 'islands', time: 10, weather: 'clear' };
    for (const P of pages) P.game.spawn = function (pl) { const broke = []; this.link.frame(); const E = this.K; for (let k = 0; k < E.prBroken(this.S, pl.id); k++) broke.push(E.prBrokenAt(this.S, pl.id, k)); const r = { broke: broke.slice(), struck: [], last: null, sonic: { update() {} }, ac: { events: [], v: {}, root: { visible: false }, dead: false, breakPart: (i) => r.struck.push(i) }, update: (dt, env, o) => { r.last = Array.from(o); }, effects() {}, updateLabel() {}, dispose: () => { pl.gone = (pl.gone || 0) + 1; } }; pl.remote = r; };
    const go = async (P, choice) => { const o = await wait(P.net.connect(cfg, choice)); flight(P); P.net.attach(P.F); P.fly = true; return o; };
    await go(A, { auto: true }); ok('the first hosts', A.net.role === 'host' && A.net.room.n === 1, A.net.role);
    await go(Bo, { auto: true }); await go(Cy, { auto: true }); await step(90);
    ok('the next join it', Bo.net.role === 'client' && Cy.net.role === 'client' && A.net.count === 3 && Bo.net.count === 3 && Cy.net.count === 3, `${A.net.count} ${Bo.net.count} ${Cy.net.count}`);
    const of = (P, Q) => P.net.players.get(Q.net.myId), seen = (P, Q) => { const s = of(P, Q)?.remote?.last, a = Q.F.ac; return s && Math.abs(s[1] - a.x.x) < 0.06 && Math.abs(s[2] - a.x.y) < 0.06 + Math.abs(a.v.y) * 0.4 + 120; };
    await step(90);
    ok('each sees the others where they are', pages.every((P) => pages.every((Q) => P === Q || seen(P, Q))), pages.map((P) => [...P.net.players.values()].map((p) => p.remote?.last?.slice(1, 4))).join(' | '));
    Bo.F.ac.onBreak(3); await step(30); ok('a part that breaks is seen to', of(A, Bo).remote.struck.join() === '3' && of(Cy, Bo).remote.struck.join() === '3' && Bo.net.myBroken.join() === '3', `${of(A, Bo).remote.struck} ${of(Cy, Bo).remote.struck}`);
    // one more comes: told of the broken part without its happening again
    Cy.net.leave(); Cy.fly = false; Cy.net.detach(); await step(60); ok('who leaves is gone', A.net.count === 2 && Bo.net.count === 2, `${A.net.count} ${Bo.net.count}`);
    await go(Cy, { auto: true }); await step(90); ok('and comes back, seeing what was broken before', A.net.count === 3 && of(Cy, Bo).remote.broke.join() === '3' && !of(Cy, Bo).remote.struck.length && seen(Cy, A) && seen(A, Cy), `${A.net.count} ${of(Cy, Bo)?.remote?.broke} struck ${of(Cy, Bo)?.remote?.struck}`);
    const first = of(A, Bo).remote; Bo.net.detach(); flight(Bo); Bo.net.attach(Bo.F); await step(90); ok('a respawn is a whole vehicle again', of(A, Bo).remote !== first && !of(A, Bo).remote.broke.length && of(A, Bo).broken.length === 0 && seen(A, Bo), `${of(A, Bo).remote.broke}`);
    A.net.leave(); A.fly = false; A.net.detach(); await step(600); const two = [Bo, Cy];
    ok('the host leaves and the session goes on', two.every((P) => P.net.count === 2 && P.net.role) && two.filter((P) => P.net.role === 'host').length === 1 && seen(Bo, Cy) && seen(Cy, Bo), two.map((P) => `${P.net.role} ${P.net.count}`).join());
    ok('nothing refused, no faults', pages.every((P) => P.link.faults === 0 && !(P.link.P.online.refused > 0)), pages.map((P) => `${P.link.faults} ${P.link.P.online.refused}`).join());
  } finally { [window.Peer, globalThis.setTimeout, document.getElementById, document.querySelector, document.createElement] = was; globalThis.clearTimeout = cleared; }
}
