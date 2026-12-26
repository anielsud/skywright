// Readouts, the game's side (kern/readouts.h; the page: hud.js, gvision.js): what's shown is gathered from the game once a frame, and C++ writes it into the border. Here too: the
// minimap built a little more as often as it's drawn, and its sheet lent to the page or sent in pieces.
import { here } from './linkWasm.js';
import { across } from './kernMod.js';

const SLOW = 1, MID = 2, HIDDEN = 4; // (readouts.h RoState)
const MAPS = new WeakMap(); let maps = 0; // (which map a sheet is of: a number each)

export class ReadoutsK {
  // way: the link's way over (linkWasm.js), where its border and memory are
  constructor(way = here) {
    const E = (this.E = way.E); this.way = way; this.p = E.roNew(way.p) >>> 0; this.map = null;
    const s = new Uint8Array(E.memory.buffer, E.roNames() >>> 0), names = String.fromCharCode(...s.subarray(0, s.indexOf(0))).trim().split(' ');
    let at = 0; this.at = {}; for (const n of names) { const [k, len] = n.split(':'); this.at[k] = at; at += +len || 1; } this.n = at; this.in = new Float64Array(at);
    way.shelf.sheet = () => this.map?.px ?? null;
  }
  // f: the flight; o: { camera, metric (the numbers'), tagsMetric (the name tags'), land, others: net.markers(), players: net.players, look: GSight.look() }
  frame(f, { camera, metric, tagsMetric = metric, land, others, players, look }) {
    const { E, way, at: A, in: I } = this, { ac, world, mission } = f, due = E.roTick(way.p, this.p, performance.now()), c = ac.ctl;
    const put = (k, ...v) => I.set(v, A[k]), num = (k, v) => { I[A[k]] = v; }; I.fill(0);
    num('metric', +!!metric); num('tagsMetric', +!!tagsMetric); I.set(look, A.look); put('camAt', camera.position.x, camera.position.y, camera.position.z);
    put('camQ', camera.quaternion.x, camera.quaternion.y, camera.quaternion.z, camera.quaternion.w); I.set(camera.projectionMatrix.elements, A.proj);
    let n = 0; for (const p of players?.values() || []) { const r = p.remote?.ac; if (r && n < 5) I.set([p.id, +(r.root.visible && !r.dead), r.x.x, r.x.y, r.x.z, r.radius], A.tags + n++ * 6); } num('nTags', n);
    if (!(due & HIDDEN)) {
      num('isCar', +!!ac.isCar); num('isBoat', +!!ac.isBoat); num('isHeli', +!!ac.isHeli); put('v', ac.v.x, ac.v.y, ac.v.z); put('q', ac.q.x, ac.q.y, ac.q.z, ac.q.w); num('dead', +!!ac.dead);
      num('rocket', +!!(ac.isRocket && ac.rocketK > 0.5)); num('camLadder', +(camera.userData.ladder !== false)); num('inside', +!!camera.userData.cockpit);
      if (due & (SLOW | MID)) {
        num('throttle', c.throttle); num('reversing', +!!ac.reversing); num('rev', c.rev || 0); num('roll', c.roll); num('pitch', c.pitch); num('yaw', c.yaw);
        const t = mission?.target?.(); if (t) { num('hasTarget', 1); put('target', t.x, t.y, t.z); }
      }
      if (due & SLOW) this.slow(f, land, others, num, put);
    }
    new Float64Array(E.memory.buffer, E.roAt(this.p) >>> 0, this.n).set(I); E.roFrame(way.p, this.p, due);
    this.sheet(due);
  }
  slow(f, land, others, num, put) {
    const { ac, world, mission } = f, c = ac.ctl, x = ac.x, A = this.at, I = this.in;
    put('at', x.x, x.y, x.z); num('speed', ac.isCar || ac.isBoat ? ac.v.length() : ac.airspeed || 0); // (cars, bikes, boats: a speedo, over the ground; airspeed would read the wind when stopped)
    num('ground', Math.max(world.heightAt(x.x, x.z), world.waterLevel)); num('north', world.loc.north || 0); num('airFx', ac.airFx ?? 1); num('mach', ac.mach || 0); num('skin', ac.skinC ?? 15);
    num('hasRetract', +!!ac.hasRetract); num('gearDown', +!!ac.gearDown); num('gearT', ac.gearT); num('land', +!!land); num('flaps', ac.flaps); num('brake', ac.brake || 0); num('svcBrake', ac.svcBrake || 0); num('hand', c.hand || 0);
    num('hasSmoke', +!!ac.hasSmoke); num('smokeOn', +!!ac.smokeOn); num('stalled', +!!ac.stalled); num('stallLamp', +(f.stallWarn !== false)); num('g', ac.g);
    let gear = 0, abOn = 0, burning = 0, burn = Infinity; for (const p of ac.parts) { if (!p.alive) continue; if (p.gear) gear = 1; const e = p.engine; if (!e) continue; if (e.abOn) abOn = 1; if (e.burning) { burning = 1; burn = Math.min(burn, e.burn); } }
    num('gearParts', gear); num('abOn', abOn); num('burning', burning); num('burnMin', burning ? burn : 0);
    if (mission) {
      const rings = mission.rings, landing = mission.rwyName !== undefined; num('mission', rings ? 1 : landing ? 2 : 0); num('mDone', +!!mission.done);
      if (rings) { num('mTime', mission.time); num('mIdx', mission.idx); num('nRings', rings.length); rings.forEach((r, i) => I.set([r.p.x, r.p.z, +!!r.passed], A.rings + i * 3)); }
      else if (landing) { num('mScore', mission.done ? mission.score : 0); num('mVs', mission.N[2]); I.set(Array.from(String(mission.rwyName).slice(0, 8), (ch) => ch.charCodeAt(0)), A.rwy); }
    }
    let n = 0; for (const o of others || []) if (n < 5) I.set([o.x, o.z, o.hdg, parseInt(o.color.slice(1), 16)], A.others + n++ * 4); num('nOthers', n);
    this.map = world.mapTiles; this.V = this.map.update(x.x, x.z, ac.v.x, ac.v.z); // (builds a little of the map each time: maptiles.js)
  }
  // what's new of the map's sheet: lent, right as it was built; sent, a piece a frame till it's all over
  sheet(due) {
    const M = this.map, pieces = !!this.E.roPieces(this.way.p); if (!M?.p || due & HIDDEN || !(pieces || due & SLOW)) return;
    const { E, way } = this, F = M.F.E, V = this.V, news = M.news, at = E.halloc(16) >>> 0; if (!MAPS.has(M)) MAPS.set(M, ++maps);
    new Int32Array(E.memory.buffer, at, 4).set(news); if (news[2] > news[0]) M.taken();
    let px = 0; if (pieces) { E.areset(); px = across(E, F, M.at, V.n * V.n * 4); }
    E.roSheet(way.p, this.p, px, MAPS.get(M), V.n, V.x0, V.z0, V.span, at); E.hfree(at);
  }
  leave() { this.map = this.V = null; } // (a flight over: its map, and the World that has it, let go of)
  end() { if (this.p) this.E.roEnd(this.p); this.p = 0; }
}
