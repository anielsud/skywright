// Online multiplayer over WebRTC data channels (PeerJS, vendor/peerjs.min.js, loaded as a classic script).
// The free PeerJS cloud broker is only used for the handshake; game data then flows peer-to-peer.
//
// No codes: every location has a few well-known sessions (peer ids skywright-v2-<location>-<n>, n = 1..ROOMS).
// Pressing FLY joins the first session at that location, or starts session 1 if nobody is flying there, so
// everyone ends up together by default. The flight screen scans ("peeks" at) each session to show who's flying.
// If the host leaves, the session lives on: the remaining pilots race to re-register the same id (lowest player
// id first); one wins and becomes host, the others join it.
//
// Star topology: every client connects to the host; the host relays each update to everyone else.
// Messages (JSON):
//   client -> host  {type:'hello', name, design, realism, id?, broken?}   (id: keep my id/colour after a host hand-off)
//                   {type:'peek'}  -> host replies {type:'info', count, max, names, cfg} and hangs up
//   host -> client  {type:'welcome', you, host, slot, cfg, players:[{id,name,design,realism,slot,broken}]}
//   host -> all     {type:'join', player} / {type:'left', id} / {type:'full'}
//   any             ['s', id, t, ...] (state, ~15 Hz, see remote.js), {type:'event', id, kind:'break', i},
//                   {type:'event', id, kind:'bldg', p, E, d, s} (a building hit: point, energy J, direction, speed),
//                   {type:'respawn', id}, {type:'ping'}, {type:'bye'}
// This is the talking only: connections, the messages' text, sessions, names. A page file: what another player says goes on to the game through the link, stamped with its
// arrival, and is judged there (kern/peers.h, kern/border/online.h), which also says when our own is to be sent. this.game (main.js: peersK.js) flies and draws the others.
import { link as pageLink } from './link.js';

export const PLAYER_COLORS = ['#ff5fa2', '#4fd1ff', '#7dff6a', '#ff8a3d', '#b48cff', '#ffffff'];
const PREFIX = 'skywright-v2-';
export const ROOMS = 4; // sessions per location
const SCAN_WAIT = 4000, joinable = (r) => !!r && r.count >= 1 && r.count < (r.max || MAX_PLAYERS); // (ms a start waits for who is about; a session with room)
export const MAX_PLAYERS = 6;
const TIMEOUT = 15000; // ms without hearing from someone before we give up on them
const LOAD_TIMEOUT = 45000; // ...or one who just joined and is still loading
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const cleanName = (s) => (String(s || '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Pilot');
const roomId = (loc, n) => `${PREFIX}${loc}-${n}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unavailableIn = (e) => /(\S+)\s*$/.exec(e?.message || '')?.[1]; // "Could not connect to peer <id>"
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : 1e300); // (what isn't a number crosses as one that's refused: the link takes numbers only)
const partList = (a) => (Array.isArray(a) ? a.filter((i) => Number.isInteger(i) && i >= 0 && i < 65536).slice(0, 200) : []);

export class Net {
  // ctx: { hud, audio, LS, design() -> our share code, partsOf(code) -> how many (throws: not one), placeName(location), getCfg(), link (tests) }
  constructor(ctx) {
    this.ctx = ctx; this.link = ctx.link || pageLink; this.game = null; this.asked = 0;
    // what the game has for the others
    this.link.on('online.own', (...s) => { if (this.role) this.send(['s', this.myId, ...s]); });
    this.link.on('online.broke', (i) => { if (this.role) { this.myBroken.push(i); this.send({ type: 'event', id: this.myId, kind: 'break', i }); } });
    this.link.on('online.bldg', (px, py, pz, E, dx, dy, dz, s) => { if (this.role) this.send({ type: 'event', id: this.myId, kind: 'bldg', p: [px, py, pz], E, d: [dx, dy, dz], s }); });
    this.name = cleanName(ctx.LS.get('mpName', 'Pilot'));
    this.rooms = {}; // location -> [{ n, count, max, names, cfg }] from the last scan; taken-but-unreachable rooms have count -1
    this.reset();
    setInterval(() => this.heartbeat(), 1000);
  }
  reset() {
    this.role = null; this.peer = null; this.conn = null; this.room = null; this.cfg = null;
    this.myId = 0; this.hostId = 0; this.mySlot = 0; this.nextId = 2; this.myBroken = []; this.hasFlown = false;
    this.players = new Map(); // id -> { id, name, design, designCode, realism, color, slot, broken, buf, remote, conn, seen }
    this.hostSeen = 0; this.tell('reset'); this.game?.roster();
  }
  // to the game (nothing before the page has its link: there's nobody to tell of then). A long wait with none of it heard (a World being built: no frames) is crossed now
  tell(what, ...a) {
    if (!this.link.way) return;
    this.asked = this.link.do(`online.${what}`, ...a); if (this.asked - this.link.P.done > 32) this.link.frame();
  }
  // ...and have it see to it now, not at the next frame
  heard() { if (this.link.way) { this.link.frame(); this.game?.take(); } }
  get active() { return !!this.role; }
  get count() { return this.players.size + (this.role ? 1 : 0); }
  realism() { return this.game?.realism() || this.ctx.getCfg().realism; }
  setName(n) { this.name = cleanName(n); this.ctx.LS.set('mpName', this.name); }

  // ---------- connection setup ----------
  // onError: errors after the peer is open (e.g. 'peer-unavailable' when connecting to an id nobody holds)
  openPeer(id, onError) {
    return new Promise((resolve, reject) => {
      const P = window.Peer;
      if (!P) { reject(new Error('Multiplayer library failed to load. Are you online?')); return; }
      // debug 0: "peer unavailable" is a normal answer for probes and joiners (and hosts see it when a peeker hangs up)
      const peer = id ? new P(id, { debug: 0 }) : new P({ debug: 0 });
      let done = false;
      const timer = setTimeout(() => { if (done) return; done = true; peer.destroy(); reject(new Error('Couldn’t reach the multiplayer server. Check the internet connection.')); }, 10000);
      peer.on('open', () => { if (done) return; done = true; clearTimeout(timer); resolve(peer); });
      peer.on('error', (e) => {
        if (!done) { done = true; clearTimeout(timer); peer.destroy(); reject(e); return; }
        onError?.(e);
      });
      peer.on('disconnected', () => { if (peer === this.peer && this.role === 'host' && !peer.destroyed) setTimeout(() => { try { peer.reconnect(); } catch { /* ignore */ } }, 2000); });
    });
  }
  sessionError(e) {
    if (e.type === 'peer-unavailable') this.joinReject?.(Object.assign(new Error('That session has ended.'), { type: 'peer-unavailable' })); // (a host also sees this when a peeker hangs up early)
    else console.warn('peer error', e.type, e.message);
  }

  // ---------- finding sessions ----------
  // Peek at every session of the given locations. onUpdate() fires as answers come in; resolves when all are known.
  scan(locs, onUpdate) {
    if (this.scanning) return this.scanning;
    const pending = new Map(); // peer id -> resolve(false) when the broker says nobody holds it
    const asked = this.sweep = { at: performance.now(), known: {}, open: {}, found: {}, wake: new Set() }; // (this scan's answers so far, per place: enough() goes by them)
    this.scanning = (async () => {
      let peer;
      try { peer = await this.openPeer(null, (e) => { if (e.type === 'peer-unavailable') pending.get(unavailableIn(e))?.(false); }); }
      catch (e) { this.scanError = e; onUpdate?.(); return false; }
      this.scanError = null;
      const found = {};
      await Promise.all(locs.flatMap((loc) => { found[loc] = []; return Array.from({ length: ROOMS }, (_, i) => this.peek(peer, loc, i + 1, pending).then((r) => {
        asked.known[loc] = (asked.known[loc] || 0) + 1; if (r === false) { for (const f of asked.wake) f(); return; }
        found[loc].push(r || { n: i + 1, count: -1 }); found[loc].sort((a, b) => a.n - b.n);
        this.rooms[loc] = found[loc]; asked.found[loc] = found[loc]; if (joinable(r)) asked.open[loc] = true; for (const f of asked.wake) f(); onUpdate?.();
      })); }));
      for (const loc of locs) this.rooms[loc] = found[loc];
      this.scanned = performance.now();
      setTimeout(() => peer.destroy(), 500);
      onUpdate?.();
      return true;
    })().finally(() => { this.scanning = null; });
    return this.scanning;
  }
  // false: nobody there; null: someone holds the id but didn't answer; else the session's info
  peek(peer, loc, n, pending) {
    const id = roomId(loc, n);
    return new Promise((resolve) => {
      let conn = null;
      const fin = (r) => { pending.delete(id); clearTimeout(timer); setTimeout(() => { try { conn?.close(); } catch { /* ignore */ } }, 50); resolve(r); };
      const timer = setTimeout(() => fin(null), 8000);
      pending.set(id, fin);
      conn = peer.connect(id, { serialization: 'json', reliable: true });
      conn.on('open', () => conn.send({ type: 'peek' }));
      conn.on('data', (m) => { if (m?.type === 'info') fin({ n, count: m.count | 0, max: m.max | 0 || MAX_PLAYERS, names: (Array.isArray(m.names) ? m.names : []).slice(0, MAX_PLAYERS).map(cleanName), cfg: m.cfg || {} }); });
      conn.on('error', () => {});
    });
  }
  // the scan that is on, as far as a start at this place needs it: a session there with room has answered, or all of them there are known, or 4 s have gone by (one whose game was killed is still
  // held by the broker and never answers: it was waited for 8 s, #884. Not joined, hostFree passes over it)
  enough(loc) {
    const a = this.sweep, all = this.scanning; if (!all) return Promise.resolve();
    return new Promise((resolve) => {
      let timer = 0; const look = (late) => { if (late !== true && !a.open[loc] && (a.known[loc] || 0) < ROOMS) return; clearTimeout(timer); a.wake.delete(look); resolve(); };
      a.wake.add(look); timer = setTimeout(() => look(true), Math.max(0, SCAN_WAIT - (performance.now() - a.at))); all.finally(() => look(true)); look();
    });
  }
  sessionsAt(loc) { return this.rooms[loc] || []; }

  // ---------- joining / hosting ----------
  // choice: { auto: true } | { join: n } | { host: true }. Resolves to flight-config overrides.
  async connect(cfg, choice = { auto: true }) {
    const loc = cfg.location;
    if (choice.auto) {
      if (!this.scanning && (!this.scanned || performance.now() - this.scanned > 20000)) this.scan([loc]);
      await this.enough(loc);
      for (const r of (this.scanning ? this.sweep.found[loc] : this.sessionsAt(loc)) || []) { // (still looking: only those that have answered this time)
        if (!joinable(r)) continue;
        try { return await this.join(loc, r.n); } catch (e) { console.warn('join failed', r.n, e); }
      }
      return this.hostFree(cfg);
    }
    if (choice.join) return this.join(loc, choice.join);
    return this.hostFree(cfg);
  }
  async hostFree(cfg) {
    const taken = new Set(this.sessionsAt(cfg.location).map((r) => r.n));
    for (const pass of [0, 1]) for (let n = 1; n <= ROOMS; n++) {
      if (!pass && taken.has(n)) continue; // first try the ones the scan says are free
      try { return await this.host(cfg, n); } catch (e) { if (e.type !== 'unavailable-id') throw e; }
    }
    throw new Error(`All ${ROOMS} sessions at ${this.ctx.placeName(cfg.location) || 'this location'} are in use.`);
  }
  async host(c, n, keep) {
    const peer = await this.openPeer(roomId(c.location, n), (e) => this.sessionError(e));
    const k = keep || { myId: 1, nextId: 2, myBroken: [], hasFlown: false };
    this.reset();
    Object.assign(this, { role: 'host', peer, room: { loc: c.location, n }, myId: k.myId, hostId: k.myId, nextId: k.nextId, myBroken: k.myBroken, hasFlown: k.hasFlown, mySlot: 0,
      cfg: { location: c.location, time: c.time, weather: c.weather, rwy: c.rwy || 0 } }); // (rwy: whoever joins starts at the same airport)
    this.myDesign = this.ctx.design();
    peer.on('connection', (conn) => this.onClientConn(conn));
    return { ...this.cfg, mpSlot: 0 };
  }

  async join(loc, n, keep, timeout = 15000) {
    const peer = await this.openPeer(null, (e) => this.sessionError(e));
    const k = keep || { myId: 0, myBroken: [], hasFlown: false };
    try {
      const welcome = await new Promise((resolve, reject) => {
        this.joinReject = reject;
        const conn = peer.connect(roomId(loc, n), { serialization: 'json', reliable: true });
        const timer = setTimeout(() => reject(new Error('No answer from that session.')), timeout);
        conn.on('open', () => conn.send({ type: 'hello', name: this.name, design: this.ctx.design(), realism: this.realism(), id: k.myId || undefined, broken: k.myBroken, riding: this.riding }));
        conn.on('data', (m) => {
          if (this.conn === conn) { this.onData(m, null); return; }
          if (m?.type === 'full') { clearTimeout(timer); reject(new Error(`That session is full (${MAX_PLAYERS} pilots max).`)); }
          if (m?.type === 'welcome') { clearTimeout(timer); this.reset(); this.conn = conn; this.peer = peer; resolve(m); }
        });
        conn.on('close', () => { if (this.conn === conn) this.hostLost(); else reject(new Error('The session closed the connection.')); });
        conn.on('error', (e) => console.warn('conn error', e));
      });
      this.joinReject = null;
      Object.assign(this, { role: 'client', room: { loc, n }, myId: welcome.you, hostId: welcome.host || 1, mySlot: welcome.slot, cfg: welcome.cfg, hostSeen: performance.now(), myBroken: k.myBroken, hasFlown: k.hasFlown });
      for (const p of welcome.players.slice(0, MAX_PLAYERS)) this.addPlayer(p);
      await sleep(700); // collect everyone's positions so we can pick a free runway
      return { ...welcome.cfg, location: loc, mpSlot: welcome.slot };
    } catch (e) { this.joinReject = null; peer.destroy(); if (this.peer === peer) this.reset(); throw e; }
  }

  // for runway starts in a session
  freeRunway(world, asked) { return this.game.freeRunway(world, asked); }

  // host: a new client connected
  onClientConn(conn) {
    let pl = null;
    conn.on('data', (m) => {
      if (pl) { pl.seen = performance.now(); this.onData(m, pl); return; }
      if (m?.type === 'peek') { // someone's flight screen asking who's here
        conn.send({ type: 'info', count: this.count, max: MAX_PLAYERS, names: [this.name, ...[...this.players.values()].map((p) => p.name)], cfg: this.cfg });
        setTimeout(() => conn.close(), 1000); return;
      }
      if (m?.type !== 'hello') return;
      if (this.count >= MAX_PLAYERS) { conn.send({ type: 'full' }); setTimeout(() => conn.close(), 500); return; }
      const used = new Set([0, ...[...this.players.values()].map((p) => p.slot)]);
      let slot = 1; while (used.has(slot)) slot++;
      let parts;
      try { parts = this.ctx.partsOf(m.design); } catch { conn.close(); return; }
      if (!parts) { conn.close(); return; }
      // after a host hand-off, pilots ask to keep their old id (and so their colour)
      const id = Number.isInteger(m.id) && m.id > 0 && m.id < 1e9 && m.id !== this.myId && !this.players.has(m.id) ? m.id : this.nextId;
      this.nextId = Math.max(this.nextId, id + 1);
      pl = this.addPlayer({ id, name: m.name, design: m.design, realism: typeof m.realism === 'string' ? m.realism : 'pilot', slot, broken: partList(m.broken), riding: m.riding });
      pl.conn = conn; pl.seen = performance.now();
      conn.send({ type: 'welcome', you: pl.id, host: this.myId, slot, cfg: this.cfg, players: [this.myInfo(), ...[...this.players.values()].filter((p) => p !== pl).map((p) => this.info(p))] });
      this.broadcast({ type: 'join', player: this.info(pl) }, pl.id);
    });
    conn.on('close', () => { if (pl && this.players.has(pl.id)) { this.removePlayer(pl.id, 'left'); this.broadcast({ type: 'left', id: pl.id }); } });
    conn.on('error', (e) => console.warn('conn error', e));
  }

  info(p) { return { id: p.id, name: p.name, design: p.designCode, riding: p.riding, realism: p.realism, slot: p.slot, broken: p.broken }; }
  myInfo() { return { id: this.myId, name: this.name, design: this.myDesign, riding: this.riding, realism: this.realism(), slot: 0, broken: this.myBroken }; }

  addPlayer(p) {
    if (!p || !Number.isSafeInteger(p.id) || p.id < 1) return null;
    if (this.players.has(p.id)) this.removePlayer(p.id, null);
    // remote: their vehicle here (game's: peersK.js). heard: a position has come from them
    const pl = { id: p.id, name: cleanName(p.name), designCode: p.design, riding: this.rideOf(p.riding), realism: p.realism, slot: p.slot, color: PLAYER_COLORS[(p.id - 1) % PLAYER_COLORS.length],
      broken: partList(p.broken), heard: false, remote: null, conn: null, seen: performance.now() };
    this.players.set(pl.id, pl);
    this.tell('join', pl.id, ...pl.broken); // (with what of theirs had broken before we knew them: no show of it)
    if (this.F) { this.game.roster(); this.ctx.hud.toast(`${pl.name} joined`, 'good'); this.ctx.audio.play('click'); }
    this.heard();
    this.renderPanel();
    return pl;
  }
  removePlayer(id, why) {
    const pl = this.players.get(id); if (!pl) return;
    this.players.delete(id);
    this.tell('left', id); this.game?.roster();
    if (why && this.F) this.ctx.hud.toast(`${pl.name} ${why === 'timeout' ? 'lost connection' : 'left'}`);
    this.renderPanel();
  }

  // the vehicle someone is in, if it isn't the one they came with (a car they took, #875): its design's code
  rideOf(code) { if (typeof code !== 'string' || !code || code.length > 4000) return undefined; try { return this.ctx.partsOf(code) ? code : undefined; } catch { return undefined; } }
  // we are in another one ('': our own again), which is whole
  rides(code) { this.riding = code || undefined; if (!this.role) return; this.myBroken = []; this.send({ type: 'ride', id: this.myId, design: code }); }
  send(m) { if (this.role === 'client') { if (this.conn?.open) this.conn.send(m); } else if (this.role === 'host') this.broadcast(m); }
  broadcast(m, exceptId) { for (const p of this.players.values()) if (p.id !== exceptId && p.conn?.open) p.conn.send(m); }

  // a message from someone. On the host, `from` is the sender's player record (never trust ids it claims). What it says of them goes to the game as it came.
  onData(m, from) {
    if (this.role === 'client') this.hostSeen = performance.now();
    if (Array.isArray(m)) {
      if (m[0] !== 's' || m.length < 19) return;
      if (from) m[1] = from.id;
      const pl = this.players.get(m[1]);
      if (pl) { pl.heard = true; this.tell('state', performance.now(), pl.id, ...m.slice(2, 19).map(num)); } // (when it came first: the game's blending goes by it)
      if (from) this.broadcast(m, from.id);
      return;
    }
    if (!m || typeof m !== 'object') return;
    const id = from ? from.id : m.id, pl = this.players.get(id);
    switch (m.type) {
      case 'event':
        if (m.kind === 'bldg') this.tell('bldg', ...[0, 1, 2].map((k) => num(m.p?.[k])), num(m.E), ...[0, 1, 2].map((k) => num(m.d?.[k]))); // (a building someone flew into)
        if (pl && m.kind === 'break' && Number.isInteger(m.i)) {
          if (!pl.broken.includes(m.i) && pl.broken.length < 200) pl.broken.push(m.i);
          this.tell('broke', pl.id, m.i);
        }
        this.heard();
        if (from) this.broadcast({ ...m, id }, id);
        break;
      case 'respawn':
        if (pl) { if (pl.riding) { pl.riding = undefined; this.game?.afresh?.(pl); } pl.broken = []; pl.heard = false; this.tell('respawn', pl.id); this.heard(); }
        if (from) this.broadcast({ type: 'respawn', id }, id);
        break;
      case 'ride':
        if (pl) { pl.riding = this.rideOf(m.design); pl.broken = []; pl.heard = false; this.game?.afresh?.(pl); this.tell('respawn', pl.id); this.heard(); }
        if (from) this.broadcast({ type: 'ride', id, design: pl?.riding || '' }, id);
        break;
      case 'join': if (!from && m.player && this.players.size < MAX_PLAYERS) this.addPlayer(m.player); break;
      case 'left': if (!from) this.removePlayer(m.id, 'left'); break;
      case 'bye':
        if (from) { this.removePlayer(from.id, 'left'); this.broadcast({ type: 'left', id: from.id }); from.conn?.close(); }
        else this.hostLost();
        break;
    }
  }

  // The host left or vanished. Keep the session going: everyone races to take over its id. The lowest player id
  // tries first; the broker only lets one of us have it, and the rest join whoever got it.
  async hostLost() {
    if (this.role !== 'client' || this.migrating) return;
    const room = this.room, cfg = this.cfg, keep = { myId: this.myId, myBroken: this.myBroken, hasFlown: this.hasFlown };
    const others = [...this.players.keys()].filter((id) => id !== this.hostId);
    const rank = others.filter((id) => id < this.myId).length;
    keep.nextId = Math.max(this.myId, ...others) + 1;
    const peer = this.peer;
    this.reset(); // before destroy(): it fires 'close' synchronously, which would land back here
    try { peer?.destroy(); } catch { /* ignore */ }
    this.renderPanel();
    if (!this.F) return; // not flying: nothing to keep
    this.migrating = true;
    this.ctx.hud.toast('The host left. Keeping the session going…');
    const F = this.F, until = performance.now() + 45000;
    // the first in line keeps trying to claim the id (the broker frees it a moment after the old host goes);
    // everyone else tries to join, and only claims it themselves if nobody has it
    await sleep(rank ? 1500 + rank * 700 : 300);
    const tryHost = async () => {
      try { await this.host(cfg, room.n, keep); if (this.F !== F) { this.leave(); return true; } this.renderPanel(); this.ctx.hud.toast('You’re hosting the session now', 'good'); return true; }
      catch (e) { if (e.type !== 'unavailable-id') console.warn(e); return false; }
    };
    try {
      while (this.F === F && performance.now() < until) {
        if (!rank && await tryHost()) return;
        try { await this.join(room.loc, room.n, keep, 8000); if (this.F !== F) { this.leave(); return; } this.ctx.hud.toast(`Back together · ${this.count} pilots`, 'good'); return; }
        catch (e) { if (this.F !== F) return; if (rank && e.type === 'peer-unavailable' && await tryHost()) return; }
        await sleep(700);
      }
      if (this.F === F) this.ctx.hud.toast('Lost the session. You’re flying solo now.', 'bad');
    } finally { this.migrating = false; this.renderPanel(); }
  }

  leave() {
    if (!this.role) return;
    try { this.send({ type: 'bye' }); } catch { /* ignore */ }
    const peer = this.peer;
    setTimeout(() => { try { peer?.destroy(); } catch { /* ignore */ } }, 300); // let the bye go out
    this.reset();
  }

  heartbeat() {
    const now = performance.now(), frozen = now - (this.beat || now) > 3000; this.beat = now;
    if (!this.role) return;
    // Our page was frozen (building a world takes seconds, longer on a busy tablet): messages that arrived meanwhile
    // are still queued, so silence says nothing about the others. Start their clocks again instead of dropping them.
    if (frozen) { this.hostSeen = now; for (const p of this.players.values()) p.seen = now; }
    this.send({ type: 'ping' });
    if (this.role === 'host') {
      // a pilot who hasn't sent a position yet is probably still building their world: give them longer
      for (const p of [...this.players.values()]) if (now - p.seen > (p.heard ? TIMEOUT : LOAD_TIMEOUT)) { p.conn?.close(); this.removePlayer(p.id, 'timeout'); this.broadcast({ type: 'left', id: p.id }); }
    } else if (now - this.hostSeen > TIMEOUT) this.hostLost();
  }

  // ---------- flight hooks (called from main.js; F is the game's, passed on to it) ----------
  attach(F) {
    if (!this.role) return;
    this.F = F;
    const fui = document.getElementById('flight-ui');
    this.panel = document.createElement('div'); this.panel.className = 'mp-panel';
    (document.querySelector('#hud .hud-tr') || fui).appendChild(this.panel);
    this.game.attach(F);
    this.riding = undefined; if (this.hasFlown) { this.myBroken = []; this.send({ type: 'respawn', id: this.myId }); }
    this.hasFlown = true;
    this.renderPanel();
    const where = `${this.ctx.placeName(this.room.loc) || ''} · Session ${this.room.n}`;
    if (this.count > 1) this.ctx.hud.toast(`Flying with ${this.count - 1} other pilot${this.count === 2 ? '' : 's'} · ${where}`, 'good');
    else this.ctx.hud.toast(`Online: ${where}. Anyone who flies here joins you.`, 'good');
  }
  detach() {
    this.game?.detach();
    this.panel?.remove();
    this.panel = this.F = null;
  }
  update(dt, f, camera) { if (this.F && f === this.F) this.game.update(dt, f, camera); }
  markers() { return this.F ? this.game.markers() : null; } // (remote planes for the minimap)
  renderPanel() {
    if (!this.panel) return;
    if (!this.role) { this.panel.style.display = this.migrating ? '' : 'none'; if (this.migrating) this.panel.innerHTML = '<div class="mp-code">Reconnecting…</div>'; return; }
    this.panel.style.display = '';
    const rows = [`<li><b style="color:#ffd400">●</b> ${esc(this.name)} <small>(you${this.role === 'host' ? ', host' : ''})</small></li>`,
      ...[...this.players.values()].map((p) => `<li><b style="color:${p.color}">●</b> ${esc(p.name)}${p.id === this.hostId ? ' <small>(host)</small>' : ''}</li>`)];
    this.panel.innerHTML = `<div class="mp-code">Session <b>${this.room?.n || ''}</b></div><ul>${rows.join('')}</ul>`;
  }
  pauseHTML() {
    if (!this.role) return '';
    return `<div class="mp-pause">Online · ${esc(this.ctx.placeName(this.room.loc) || '')} · <b>Session ${this.room.n}</b> · ${this.count} pilot${this.count === 1 ? '' : 's'}</div>`;
  }
}
