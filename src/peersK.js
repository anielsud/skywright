// The other players' vehicles in a flight (kern/peers.h keeps what they've said and blends it; net.js does the talking). The game's side, in JavaScript for as long as the
// vehicles are flown and drawn here (remote.js): what the page passed on is read from the game's memory, and what of ours is to be sent is handed to the page as events.
import { RemotePlane } from './remote.js';
import { decodeDesign } from './design.js';
import { RUNWAYS, RWY } from './world.js';
import { link as pageLink } from './link.js';

const OUT = 18, BREAK = 1, AGAIN = 2, BLDG = 3; // (kern/peers.h PR_OUT, Inbox.what)

export class PeersK {
  // ctx: { hud, audio, addDebris(flight, piece), link (tests) }
  constructor(net, ctx) { this.net = net; this.ctx = ctx; this.link = ctx.link || pageLink; this.F = null; this.shown = new Map(); /* id -> the player's record, while theirs is here */ }
  // the game's module and what kern/peers.h keeps in it (made again if the page's link is)
  get K() { const W = this.link.way; if (!W) return null; if (this.way !== W) { this.way = W; this.E = W.E; this.S = this.E.prOf(W.p) >>> 0; } return this.E; }
  nums(at, n) { return new Float64Array(this.K.memory.buffer, at >>> 0, n); }
  realism() { return this.F?.cfg?.realism; }

  attach(F) {
    this.F = F;
    const fui = document.getElementById('flight-ui');
    this.labels = document.createElement('div'); this.labels.id = 'mp-labels'; fui.appendChild(this.labels);
    // tell everyone when one of our parts breaks off
    const ac = F.ac; ac.onBreak = (i) => { if (this.net.role && this.F?.ac === ac) this.ours((E, p) => E.prBroke(p, i)); };
    this.link.frame(); this.take(); this.roster();
  }
  detach() {
    for (const p of this.shown.values()) this.drop(p);
    this.shown.clear(); this.labels?.remove(); this.labels = this.F = null;
  }
  // something of ours for the others: in, and across to the page at once
  ours(say) { const E = this.K; if (!E) return; say(E, this.way.p); this.link.frame(); }
  building(m) { this.ours((E, p) => E.prBldg(p, ...m.p, m.E, ...m.d, m.s)); }

  // a vehicle for each of the session's pilots, and none for anyone gone
  roster() {
    for (const [id, p] of this.shown) if (this.net.players.get(id) !== p) { this.drop(p); this.shown.delete(id); }
    if (!this.F || !this.K) return; this.link.frame(); // (what has been passed on of them is heard first: who they are, the parts they've lost)
    for (const p of this.net.players.values()) if (this.shown.get(p.id) !== p && this.E.prBroken(this.S, p.id) >= 0) { this.shown.set(p.id, p); this.spawn(p); } // (one the game hasn't heard of yet: next time)
  }
  drop(p) { p.remote?.dispose(); p.remote = null; }
  spawn(pl) {
    let design; try { design = decodeDesign(pl.designCode); } catch { return; }
    if (!design.parts.length) return;
    const E = this.K, broken = Array.from({ length: E.prBroken(this.S, pl.id) }, (_, k) => E.prBrokenAt(this.S, pl.id, k));
    try { pl.remote = new RemotePlane({ design, realism: pl.realism, name: pl.name, color: pl.color, broken }, this.F.scene, this.labels, this.F.effects); } catch (e) { console.warn('remote plane failed', e); return; }
    // someone else broke the sound barrier: the boom reaches us at the speed of sound
    pl.remote.sonic.onBoom = (pos) => {
      const d = this.lastCam ? this.lastCam.distanceTo(pos) : 0;
      if (d > 12000) return;
      setTimeout(() => { if (this.F) this.ctx.audio.play('sonicboom', Math.max(0.3, 1.5 - d / 6000), pos); }, Math.min(20, d / 340) * 1000);
      this.ctx.hud.toast(`${pl.name} broke the sound barrier!`, 'good');
    };
  }

  // what has happened to the others since (with no flight it's only cleared away: it is kept in kern/peers.h for the next)
  take() {
    const E = this.K; if (!E) return;
    for (let what; (what = E.prTake(this.S));) {
      const [, id, ...v] = this.nums(E.prTaken(this.S), 9); if (!this.F) continue;
      if (what === BLDG) { this.F.world.destruct?.remote({ p: v.slice(0, 3), E: v[3], d: v.slice(4, 7) }); continue; }
      const pl = this.net.players.get(id); if (!pl) continue;
      if (what === AGAIN && pl.remote) { this.drop(pl); this.spawn(pl); }
      else if (what === BREAK && pl.remote) { pl.remote.ac.breakPart(v[0], 'impact'); this.remoteEvents(pl); }
    }
  }

  // debris, sparks and sounds for a remote plane's broken parts, like main.js handleEvents does for ours
  remoteEvents(pl) {
    const f = this.F, ac = pl.remote.ac, { effects } = f, { audio, hud } = this.ctx;
    for (const e of ac.events) {
      if (e.type === 'debris') {
        this.ctx.addDebris(f, e.debris);
        audio.play('crack', 1, e.pos);
        effects.sparks(e.pos, ac.v, 25);
        effects.puff(e.pos, { x: 0, y: 1, z: 0 }, { color: [0.3, 0.3, 0.3], s0: 2, s1: 10, life: 3 });
      } else if (e.type === 'wreck') {
        effects.explosion(e.pos, Math.min(2, 0.6 + e.speed / 50)); audio.play('explosion', 1, e.pos);
        hud.toast(`${pl.name} crashed!`, 'bad');
      } else if (e.type === 'msg') hud.toast(`${pl.name}: ${e.text}`);
    }
    ac.events.length = 0;
  }

  // once a frame of the flight's: the others where they are now, and ours sent when it's time
  update(dt, f, camera, units) {
    const E = this.K; if (!this.F || f !== this.F || !E) return;
    if (this.net.role) {
      this.link.frame(); this.take(); // (what has come since the last frame)
      if (this.shown.size < this.net.players.size) this.roster();
      if (E.prDue(this.S, dt) && !f.ac.dead) {
        const ac = f.ac, rocket = ac.parts.some((p) => p.alive && p.engine?.burning);
        this.nums(E.prMine(this.S), 16).set([ac.x.x, ac.x.y, ac.x.z, ac.q.x, ac.q.y, ac.q.z, ac.q.w, ac.v.x, ac.v.y, ac.v.z, ac.ctl.throttle, ac.ctl.pitch, ac.ctl.roll, ac.ctl.yaw, ac.flaps, (ac.gearDown ? 1 : 0) | (ac.smokeOn ? 2 : 0) | (rocket ? 4 : 0)]);
        this.ours((E, p) => E.prOwn(this.S, p, performance.now()));
      }
    }
    this.lastCam = camera.position.clone();
    const now = performance.now();
    for (const p of this.net.players.values()) {
      const r = p.remote; if (!r) continue;
      if (E.prSample(this.S, p.id, now)) r.update(dt, f.env, this.nums(E.prOut(this.S), OUT));
      r.effects(f.effects); r.updateLabel(camera, units);
      r.sonic.update(dt, { world: f.world });
    }
  }
  // remote planes for the minimap
  markers() {
    const out = [];
    for (const p of this.net.players.values()) { const ac = p.remote?.ac; if (ac && ac.root.visible && !ac.dead) { const fw = ac.forward; out.push({ x: ac.x.x, z: ac.x.z, hdg: Math.atan2(fw.x, -fw.z), color: p.color }); } }
    return out;
  }
  // ---- who is where, by the newest each has said (the start of a flight asks, before there is one here)
  // anyone within `within` of x, z, and at height y: less than `band` from it, or (below) anywhere under y + band
  near(x, z, within, y, band, below) { const E = this.K; if (!E) return false; this.link.frame(); return !!E.prNear(this.S, x, z, within, y, band, +below); }
  // the runway with the fewest pilots on it (on or just above the ground)
  freeRunway(world) {
    const E = this.K; if (!E) return 0; this.link.frame();
    this.nums(E.prRwy(this.S), RUNWAYS.length).set(RUNWAYS.map((r) => r.x));
    return E.prRunway(this.S, RUNWAYS.length, RWY.len / 2 + 300, world.loc.rwyH + 25);
  }
}
