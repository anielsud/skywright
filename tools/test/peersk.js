// Node suite: online play's C++ (kern/peers.h, kern/border/online.h) with src/net.js and src/peersK.js round it. The others' blended states from made-up arrivals (jitter, loss, repeats, wrong order,
// stalls, a player leaving and coming back), with the link straight and three frames late; what of ours is sent; what a hostile page can send; and whole sessions of Nets in one program over a
// stand-in for PeerJS. Nothing is connected to anything.
import { makeLink } from '../../src/link.js';
import { linkWasm } from '../../src/linkWasm.js';
import { late } from '../../src/linkLate.js';
import { Net } from '../../src/net.js';
import { PeersK as Game } from '../../src/peersK.js';
import { encodeDesign, decodeDesign } from '../../src/design.js';
import { HEADLESS } from '../../src/aircraft.js';
import { RUNWAYS, RWY } from '../../src/world.js';
import { mulberry32 } from '../../src/noise.js';
import * as THREE from 'three';
export const nodeSuite = { files: ['kern/peers.h', 'kern/border/online.h', 'kern/border.h', 'vendor/kern/game.js', 'src/net.js', 'src/peersK.js', 'src/remote.js', 'src/link.js', 'tools/test/peersk.js'], headless: true };
export const cases = () => [...[0, 3].map((n) => ({ id: `blended${n ? ', three frames late' : ''}`, seed: 1, n })), { id: 'sent', n: 0 }, { id: 'sent, three frames late', n: 3 }, { id: 'who is where' }, { id: 'hostile' }, { id: 'a session', n: 0 }, { id: 'a session, three frames late', n: 3 }].map((c) => ({ cost: 2, ...c }));

let clock = 1000;
// a state as a page sends it: who, when, where, which way it faces, how fast, its controls, flaps and switches
const round = (k) => (v) => Math.round(v * k) / k, packState = (id, ac) => ['s', id, Math.round(performance.now()), ...[ac.x.x, ac.x.y, ac.x.z].map(round(10)), ...[ac.q.x, ac.q.y, ac.q.z, ac.q.w].map(round(1000)), ...[ac.v.x, ac.v.y, ac.v.z].map(round(10)), ...[ac.ctl.throttle, ac.ctl.pitch, ac.ctl.roll, ac.ctl.yaw].map(round(100)), ac.flaps, (ac.gearDown ? 1 : 0) | (ac.smokeOn ? 2 : 0) | (ac.parts.some((p) => p.alive && p.engine?.burning) ? 4 : 0)];
// (the page's side of a frame of ours: in a flight the frame's own step says it, kern/step.h)
class PeersK extends Game {
  update(dt, f, camera) {
    const E = this.K; if (!this.F || f !== this.F || !E) return;
    if (this.net.role) {
      this.link.frame(); this.take(); if (this.shown.size < this.net.players.size) this.roster();
      if (E.prDue(this.S, dt) && !f.ac.dead) { const ac = f.ac, rocket = ac.parts.some((p) => p.alive && p.engine?.burning); this.nums(E.prMine(this.S), 16).set([ac.x.x, ac.x.y, ac.x.z, ac.q.x, ac.q.y, ac.q.z, ac.q.w, ac.v.x, ac.v.y, ac.v.z, ac.ctl.throttle, ac.ctl.pitch, ac.ctl.roll, ac.ctl.yaw, ac.flaps, (ac.gearDown ? 1 : 0) | (ac.smokeOn ? 2 : 0) | (rocket ? 4 : 0)]); this.ours((E, p) => E.prOwn(this.S, p, performance.now())); }
    }
    super.update(dt, f, camera);
  }
}
const quiet = { toast() {} }, audio = { play() {} }, LS = { get: (k, d) => d, set() {} };
// a page's Net and its game, each with a link and a game module's border of its own
async function page(n = 0, design = null, name = 'Pilot') {
  const F = linkWasm({}), link = makeLink(); await link.open(n ? late(F, n) : F);
  const toasts = [], hud = { toast: (t) => toasts.push(t) }, net = new Net({ link, hud, audio, LS: { get: () => name, set() {} }, design: () => design, partsOf: (c) => decodeDesign(c).parts.length, placeName: (l) => l, getCfg: () => ({ realism: 'pilot' }) });
  const game = (net.game = new PeersK(net, { link, hud, audio, addDebris() {} }));
  return { F, link, net, game, toasts, E: F.E, get S() { game.K; return game.S; }, sample(id) { const E = game.K; return E.prSample(game.S, id, performance.now()) ? Array.from(game.nums(E.prOut(game.S), 18)) : null; } };
}
const same = (a, b) => (a === null || b === null ? a === b : a.length === b.length && a.every((x, i) => Object.is(x, b[i])));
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

// Messages from up to four players through Net.onData, as they'd arrive: what is drawn of each is finite, among what was sent, and moves without leaping; the same twice from the same start
async function blended({ seed, n }, ok) {
  const run = async () => {
    const rnd = mulberry32(seed), P = await page(n), ids = [2, 3, 4, 5], senders = new Map(), stats = { sent: 0, lost: 0, twice: 0, left: 0, again: 0 }, seen = []; let compared = 0, bad = ''; clock = 1000; P.net.role = 'host'; P.net.myId = 1;
    const join = (id) => { senders.set(id, { off: 3000 + rnd() * 1e6, next: clock, air: [], x: id * 300 }); P.net.addPlayer({ id, name: `p${id}`, design: null, slot: id, broken: [] }); };
    for (const id of ids) join(id);
    for (let f = 0; f < 1200; f++) {
      clock += [16.7, 16.6, 33, 8.3, 100][Math.floor(rnd() * 5)] + (rnd() < 0.004 ? 900 + rnd() * 2000 : 0);
      for (const [id, s] of senders) {
        while (s.next <= clock) { s.next += 1000 / 15; if (rnd() < 0.1) { stats.lost++; continue; } s.x += 1; const m = packState(id, { ...craft(rnd), x: { x: s.x, y: 200, z: id * 10 }, v: { x: 15, y: 0, z: 0 } }); m[2] = Math.round(s.next + s.off); s.air.push([s.next + 20 + rnd() * (rnd() < 0.05 ? 700 : 120), m]); if (rnd() < 0.05) { stats.twice++; s.air.push([s.next + 300 * rnd(), m.slice()]); } }
        const here = s.air.filter((a) => a[0] <= clock).sort((a, b) => a[0] - b[0]); s.air = s.air.filter((a) => a[0] > clock);
        for (const [, m] of here) { P.net.onData(JSON.parse(JSON.stringify(m)), null); stats.sent++; }
      }
      if (rnd() < 0.006) { const id = ids[Math.floor(rnd() * 4)]; if (senders.has(id)) { stats.left++; senders.delete(id); P.net.onData({ type: 'left', id }, null); } else { stats.again++; join(id); } }
      P.link.frame(); P.game.take();
      for (const id of ids) { const q = P.sample(id); seen.push(q); if (!q) continue; compared++; const s = senders.get(id); if (s && (!q.every(Number.isFinite) || q[1] < id * 300 - 5 || q[1] > s.x + 40 || Math.abs(q[3] - id * 10) > 0.2)) bad ||= `frame ${f}, player ${id}: at ${q.slice(1, 4)}, sent ${s.x}`; }
    }
    return { seen, bad, compared, stats, refused: P.link.P.online.refused, faults: P.link.faults };
  };
  const a = await run(), b = await run();
  ok('what is drawn of each is finite and among what was sent', !a.bad, a.bad); ok('the same twice from the same start', a.seen.length === b.seen.length && a.seen.every((q, i) => same(q, b.seen[i])), a.seen.length);
  ok('it was put to the test', a.compared > 2000 && a.stats.lost > 50 && a.stats.twice > 20 && a.stats.left > 1 && a.stats.again > 0, JSON.stringify(a.stats)); ok('nothing refused', a.refused === 0 && a.faults === 0, `${a.refused} ${a.faults}`);
}

// ours, over a flight with frames of all lengths, dying and coming back: about fifteen a second while it lives, well formed, none lost when the link is late
async function sent({ n }, ok) {
  const rnd = mulberry32(17), P = await page(n), mine = [], camera = new THREE.PerspectiveCamera(), w = craft(rnd);
  P.net.role = 'host'; P.net.myId = 7; P.net.send = (m) => mine.push(m); const f = { ac: w, env: {}, world: {} }; P.net.F = P.game.F = f; let alive = 0, dead = 0;
  for (let i = 0; i < 1500; i++) {
    clock += 5 + rnd() * 90; const dt = [1 / 60, 0.022, 0.05, 0.2, 1 / 120, 0.0666666666666667][Math.floor(rnd() * 6)];
    Object.assign(w, craft(rnd)); w.dead = i % 300 > 270; (w.dead ? () => (dead += dt) : () => (alive += dt))(); const k = mine.length; P.net.update(dt, f, camera, 'metric'); if (!n && w.dead && mine.length > k) dead = NaN;
  }
  for (let i = 0; i < 12; i++) P.link.frame();
  ok('about fifteen a second while it lives, each a whole state of ours', Number.isFinite(dead) && mine.length > alive * 9 && mine.length < alive * 15.5 && mine.every((m) => m.length === 19 && m[0] === 's' && m[1] === 7 && m.slice(2).every(Number.isFinite)), `${mine.length} in ${alive.toFixed()} s`);
  P.net.role = 'client'; mine.length = 0; P.game.ours((E, p) => E.prBldg(p, 1.5, 2, -3, 5e6, 0, -1, 0, 80)); /* (kern/run.h relays) */ P.net.F = P.game.F = null; P.game.ours((E, p) => E.prBroke(p, 12)); for (let i = 0; i < 12; i++) P.link.frame();
  ok('a building hit and a broken part go out', mine.map((m) => JSON.stringify(m)).join() === '{"type":"event","id":7,"kind":"bldg","p":[1.5,2,-3],"E":5000000,"d":[0,-1,0],"s":80},{"type":"event","id":7,"kind":"break","i":12}' && P.net.myBroken.join() === '12', JSON.stringify(mine));
}

async function where(ok) {
  const rnd = mulberry32(8), P = await page(), last = new Map(); let n = 0, busy = 0, bad = '', picks = new Set();
  P.net.role = 'host'; P.net.myId = 1;
  for (let round = 0; round < 400; round++) {
    P.net.reset(); P.net.role = 'host'; last.clear(); const k = Math.floor(rnd() * 6);
    for (let id = 2; id < 2 + k; id++) { P.net.addPlayer({ id, name: 'x', broken: [] }); if (rnd() < 0.1) continue;
      const w = craft(rnd), r = RUNWAYS[Math.floor(rnd() * RUNWAYS.length)]; if (rnd() < 0.7) w.x = { x: r.x + (rnd() - 0.5) * 180, y: 10 + rnd() * 60, z: (rnd() - 0.5) * (RWY.len + 800) };
      const m = packState(id, w); P.net.onData(m, null); last.set(id, { x: { x: m[3], y: m[4], z: m[5] } }); }
    const world = { loc: { rwyH: 10 } }, count = RUNWAYS.map(() => 0); for (const s of last.values()) RUNWAYS.forEach((r, i) => { if (Math.abs(s.x.x - r.x) < 70 && Math.abs(s.x.z) < RWY.len / 2 + 300 && s.x.y < 10 + 25) count[i]++; });
    const want = count.indexOf(Math.min(...count)), got = P.net.freeRunway(world); picks.add(want); if (got !== want) bad ||= `runway ${got} not ${want}`;
    for (let q = 0; q < 10; q++) { const s = [...last.values()], t = s.length && rnd() < 0.8 ? s[Math.floor(rnd() * s.length)].x : { x: 0, y: 0, z: 0 }, x = t.x + (rnd() - 0.5) * 90, y = t.y + (rnd() - 0.5) * 120, z = t.z + (rnd() - 0.5) * 90, r = rnd() * 30;
      const site = s.some((p) => Math.hypot(p.x.x - x, p.x.z - z) < r + 10 && Math.abs(p.x.y - y) < 40), pad = s.some((p) => Math.hypot(p.x.x - x, p.x.z - z) < 30 && p.x.y < y + 40); n += 2; busy += site + pad;
      if (P.game.near(x, z, r + 10, y, 40, false) !== site) bad ||= `site ${x} ${y} ${z}`; if (P.game.near(x, z, 30, y, 40, true) !== pad) bad ||= `pad ${x} ${y} ${z}`; }
  }
  ok('the least busy runway, and whether someone is at a start site or the pad', !bad, bad); ok('of every kind', picks.size === RUNWAYS.length && busy > 500 && busy < n - 500, `${[...picks]} ${busy} of ${n}`);
}

// what a page that means harm can send: no throw, no trap; what's refused is counted; the good player beside it is untouched
async function hostile(ok) {
  const rnd = mulberry32(4), P = await page(), alone = await page(); P.net.role = alone.net.role = 'host'; P.net.myId = alone.net.myId = 1; alone.net.addPlayer({ id: 2, name: 'good', broken: [] });
  const good = P.net.addPlayer({ id: 2, name: 'good', broken: [] }), foe = P.net.addPlayer({ id: 3, name: 'foe', broken: [1, 2, 'x', -4, 1e9, 2.5, {}, 65536] });
  ok('a list of broken parts is cut to what one can be', foe.broken.join() === '1,2', foe.broken);
  const m = packState(2, craft(rnd)); P.net.onData(m.slice(), null); alone.net.onData(m.slice(), null); clock += 20;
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
  ok('nothing threw', !threw, threw); ok('and the other pilot is as if nothing had come', same(P.sample(2), (alone.link.frame(), alone.sample(2))) && good.broken.length === 0, `${P.sample(2)}`);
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
  let timers = [], tn = 0; const real = globalThis.setTimeout; globalThis.setTimeout = (f, ms = 0, ...a) => { if (/node:internal/.test(new Error().stack.split('\n')[2] || '')) return real(f, ms, ...a); /* (Node's own, a connection it keeps open for a while: by the real clock, with what it gives it) */ const t = { at: clock + ms, f: () => f(...a), n: ++tn }; timers.push(t); return t; }; const cleared = globalThis.clearTimeout; globalThis.clearTimeout = (k) => { const n = timers.length; timers = timers.filter((t) => t !== k); if (timers.length === n) cleared(k); };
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
    // one gets into a parked car (#875): the others see that instead, whoever comes later too; nonsense for a design is not taken; then their own again
    const D = await import('../../src/design.js'), { carDesign } = await import('../../src/roadCar.js'), car = D.encodeDesign(carDesign('sedan', 0x8a9099, [[0, 0, 0, 0, 0], [1, 0.7, 0.07, 1.3, 0]])), was_ = of(A, Bo).remote; ok('a street car can be read back from its code', D.decodeDesign(car).parts.length === 2);
    Bo.net.rides(car); await step(60); ok('one who takes a car is seen in it', of(A, Bo).riding === car && of(Cy, Bo).riding === car && of(A, Bo).remote !== was_ && seen(A, Bo) && seen(Cy, Bo), `${of(A, Bo).riding?.length} ${of(Cy, Bo).riding?.length}`);
    Cy.net.leave(); Cy.fly = false; Cy.net.detach(); await step(60); await go(Cy, { auto: true }); await step(90); ok('by who comes later too', of(Cy, Bo).riding === car && seen(Cy, Bo), `${of(Cy, Bo).riding?.length}`);
    for (const q of [5, {}, 'x'.repeat(1e6)]) { Bo.net.send({ type: 'ride', id: Bo.net.myId, design: q }); await step(5); } ok('what is no design is not ridden', !of(A, Bo).riding && !of(Cy, Bo).riding, typeof of(A, Bo).riding);
    Bo.net.rides(car); await step(30); const inCar = of(A, Bo).riding === car; Bo.net.rides(''); await step(60); ok('and back in their own', inCar && !of(A, Bo).riding && !of(Cy, Bo).riding && seen(A, Bo), `${inCar} ${of(A, Bo).riding}`);
    A.net.leave(); A.fly = false; A.net.detach(); await step(600); const two = [Bo, Cy];
    ok('the host leaves and the session goes on', two.every((P) => P.net.count === 2 && P.net.role) && two.filter((P) => P.net.role === 'host').length === 1 && seen(Bo, Cy) && seen(Cy, Bo), two.map((P) => `${P.net.role} ${P.net.count}`).join());
    ok('nothing refused, no faults', pages.every((P) => P.link.faults === 0 && !(P.link.P.online.refused > 0)), pages.map((P) => `${P.link.faults} ${P.link.P.online.refused}`).join());
  } finally { [window.Peer, globalThis.setTimeout, document.getElementById, document.querySelector, document.createElement] = was; globalThis.clearTimeout = cleared; }
}
