// The flight's step as it was, in JavaScript, before kern/step.h had it: src/runK.js step, act, out, in and stunt, over the round, the camera rig and the rest as they were (roundK.js, rig.js, stepParts.js). asWas(X): a RunK (made with
// the old rig) that steps its flights so: what framek.js holds the C++ against, frame by frame.
import * as THREE from 'three';
import { RunK } from '../../../src/runK.js';
import { Walker, exitSpot } from '../../../src/walker.js';
import { gear, flaps } from '../../../src/flightK.js';
import { cabinSun } from '../../../src/cabinLight.js';
import { FB, sub } from '../../../src/frameBudget.js';
import { isLand } from '../../../src/vehicleKind.js';
import { RoundK } from './roundK.js';
import { OLD } from './stepParts.js';
export { CameraRig } from './rig.js';

const ACT = 3, SPOT = 4, OUT = 5, IN = 6, FIX = 7, PENS = 14, GEAR = 0, FLAPS = 1, CAMERA = 2, SMOKE = 3; // (kern/run.h Sortie; controls.h Act)
class Was extends RunK {
  made(F, o) {
    const { ac, sonic } = F, { rig, post, sounds, gsight, ctl, net } = this.G; F.round.end(); F.round = new RoundK(F, rig, gsight); F.round.begin = () => {}; for (const q of [F.play, F.boatFx, F.traffic, sounds, ctl, net.game]) OLD(q);
    sonic.onBoom = (pos) => { sounds.boom(1.5, pos, rig.mode === 'cockpit'); this.say('mach1', +!ac.boomed); ac.boomed = true; rig.shake(1.4); post.shock(0.45); }; sonic.onMilestone = (n) => { this.say('mach', n); sounds.play('ring'); }; F.landLamps = isLand(F.kind) || F.kind === 'boat'; F.hudMetric = this.G.settings.units === 'metric'; /* (no gear or flaps lamps; the HUD's units are those the flight began with) */ super.made(F, o);
  }
  does(what, a) {
    const { G, E, p, F } = this, { logbook } = G;
    switch (what) {
      case ACT: if (F) this.act(F, F.ac, a); break;
      case SPOT: this.spot = exitSpot(F.ac, F.env, F.world); E.rnSpot(p, performance.now(), +!!this.spot); break;
      case OUT: if (F) this.out(F); break;
      case IN: if (F) this.in(F); break;
      case FIX: F?.walker.fix(); break;
      case PENS: if (F) logbook.pens(F.world.stunts?.where?.(F.ac)?.feature || 'other'); break; // (which feature it was pushed out of, for flight_end)
      default: super.does(what, a);
    }
  }
  act(F, ac, a) {
    const { E, p } = this, { rig } = this.G;
    if (a === GEAR) E.rnActed(p, a, gear(ac)); else if (a === FLAPS) E.rnActed(p, a, flaps(ac));
    else if (a === SMOKE) { if (ac.hasSmoke) ac.smokeOn = !ac.smokeOn; E.rnActed(p, a, !ac.hasSmoke ? 0 : ac.smokeOn ? 2 : 1); }
    else if (a === CAMERA) { const t = rig.next(ac), inside = rig.mode === 'cockpit'; this.tell('station', inside ? rig.stationName(ac) : ''); if (!inside) this.put(1, t); } // cockpit: one view per seat, named
  }
  // out of the vehicle, where there was room (spot), and back in: while the screen is black (building the walker's figure, the first time, doesn't show)
  out(F) {
    const { ac } = F, { rig, ctl } = this.G, spot = this.spot, pilot = ac.built?.crew[0] || null, R = pilot?.who; // (the walker is the first aboard: the pilot or driver)
    if (!F.walker) { F.walker = new Walker({ outfit: R?.kind || 'light', colors: R ? R.outfit : null, seed: R?.seed || 0 }); F.scene.add(F.walker.root); }
    const w = F.walker; w.vehicle = ac; w.place(F.env, spot.x, spot.z, spot.heading, spot.y + 1); w.root.visible = true; F.pilot = pilot; if (pilot) ac.built.aboard.hide(pilot, true);
    F.camWas = rig.mode === 'cockpit' ? 'chase' : rig.mode; rig.onFoot(); ctl.setVehicle('walk'); this.tell('station', ''); this.E.rnFoot(this.p, 1);
  }
  in(F) {
    const { ac, walker: w } = F, { rig, ctl } = this.G; w.root.visible = false; if (F.pilot) ac.built.aboard.hide(F.pilot, false); ctl.setVehicle(F.ctlKind[0]); rig.set(F.camWas || 'chase', ac); rig.fresh(); this.E.rnFoot(this.p, 0);
  }
  // ---- a step of the flight, nothing drawn. All of it that's worked out is kern/round.h's; what came of it, kern/run.h's; here, what of the World and the vehicle is still JavaScript
  // (steer: something else flies it, and nothing breaks: the measuring tools' route and the tests': the two halves of it, with that in between)
  step(dtReal) {
    const f = this.F, { E, p, n, G } = this, { ctl, rig, cam, post, sounds, settings, net, logbook, gsight } = G; if (!E.rnStep(p, dtReal)) return; const c = ctl.take(); this.drain(); sounds.now(); /* (the mixer's clock: what this step sounds counts from now) */ const { ac, world, effects, traffic } = f, level = this.perf.level; f.dtReal = dtReal;
    const o = { foot: f.onFoot, high: world.towns.tall, arm: world.pad?.armClear, warns: f.stallWarn, led: !!f.steer, sound: sounds.on() }, deck = f.cfgStart === 'pad' ? world.pad.deckY : NaN;
    const s = { foot: f.onFoot, over: f.shownEnd, rush: !f.onFoot && (rig.mode === 'chase' || rig.mode === 'cockpit'), shows: { rate: n.tier === 0 || level >= 2 ? 0.5 : level >= 1 ? 0.75 : 1, metric: settings.units === 'metric', players: net.players } }; // (rate: the cockpit's screens are drawn less often when frames are tight)
    const [L, M] = f.steer ? f.round.fly(dtReal, c, o, cam.position, deck) : f.round.frame(dtReal, c, o, cam.position, deck, s); f.steer?.();
    ac.happened(L); const [dt] = f.play.look().out; if (f.steer) { ac.seen(dt); f.play.lie(); } ac.after(); // (dt: the game's time, slowed by slow motion)
    for (const m of (world.stunts || world.waterParks)?.K.said([...L, ...M], ac) || []) { if (m.track) this.stunt(f, m.track); if (m.center) this.put(0, m.center, 1200); if (m.toast) this.put(m.good ? 2 : 1, m.toast); } // (boost pads, big air, loops, the water park's ramps)
    { const [,,,,,, shake, shock] = f.play.look().out; if (f.steer && shake > 0) rig.shake(shake); if (shock > 0) post.shock(shock); }
    for (const e of ac.events) if (e.type === 'debris') try { logbook.partLost(f, e); } catch (err) { console.warn('part_lost', err); } // (why, where, and the vehicle's state at that moment; analytics never breaks a flight)
    net.update(dtReal, f, cam); ac.events.length = 0;
    if (ac.smokeOn && !ac.dead && f.boatFx) for (const q of ac.parts) if (q.alive && q.smoke && q.d.cannon) f.boatFx.cannon(q); // (a fireboat's monitors squirt water)
    { const t = performance.now(), u = FB.used; traffic.stream(dt, effects, cam.position); const d = performance.now() - t; this.subOut += d; sub('f.traffic', d - (FB.used - u)); } // (a long frame's phases, diag.js: own time, the streamers inside not counted)
    if (f.steer) f.round.see(dtReal, dt, { ...s, rush: s.rush && ac.rocketK > 0.5 });
    f.mission?.told([], ac); ac.setCockpitView(!f.onFoot && rig.mode === 'cockpit' ? rig.curStation(ac) : null); // (a race's rings as they are to be drawn; a capsule seat switches its cabin on: stations.js)
    { const t = performance.now(), u = FB.used; world.update(dtReal, cam, rig.vel); const d = performance.now() - t; this.subOut += d; sub('f.world', d - (FB.used - u)); }
    cabinSun(world.lightDir, world.q.shadows && level < 3, world.deckNight ?? 0); // cockpits: the sun or moon through the glass (cabinLight.js: baked when there are no shadow maps)
    OLD(sounds).frame(f.play, cam, { cockpit: rig.mode === 'cockpit' && !ac.dead && !f.onFoot, dt: dtReal, airspeed: ac.dead ? 0 : (ac.airspeed || 0), stall: ac.stalled && !ac.dead && f.stallWarn, rain: world.rain.visible ? world.W.rain : 0, loc: world.loc.id, night: world.night, day: !world.night && world.W.rain === 0,
      g: ac.dead ? 0 : ac.g, at: ac.x, fwd: ac.forward, gone: ac.dead || ac.wrecked, mission: f.mission && !f.mission.done, players: net.players?.values() }); this.heard = true;
    cam.userData.ladder = rig.mode === 'chase' || rig.mode === 'cockpit'; OLD(G.readouts()).frame(f, { camera: cam, metric: f.hudMetric, tagsMetric: settings.units === 'metric', land: f.landLamps, others: net.markers(), players: net.players, look: gsight.look() });
    if (n.debug) new Float32Array(E.memory.buffer, E.rnDebug(p) >>> 0, 10).set([ac.alpha * 57.3, ac.g, ac.airspeed || 0, ac.mass, ...ac.com.toArray(), ...ac.w.toArray()]);
  }
  // stunt-site analytics (loop_attempt), counted for flight_end
  stunt(f, t) { try { if (t.event === 'loop_attempt' && !this.G.logbook.loop(t.props.outcome === 'made')) return; this.record(t.event, { ...f.track, ...t.props, fps: Math.round(this.perf.fps) }); } catch (err) { console.warn('stunt analytics', err); } }
}
export const asWas = (X) => Object.setPrototypeOf(X, Was.prototype);
