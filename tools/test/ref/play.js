// A flight's frame as it was in JavaScript (src/main.js stepFlight and what it called, before kern/play.h), word for word but for the page's own things (the walker, the crowd, the network, missions, the
// camera), for tools/test/playk.js to hold the compiled one to. new OldPlay({ audio, hud, rig, post }).step(f, c, dtReal), listen(f, dtReal, cam)
import * as THREE from 'three';
import { clamp } from '../../../src/noise.js';
import { stepParts } from '../../../src/pacer.js';
import { OldHits } from './hits.js';
export function oldPlay({ audio, hud, rig, post, showEnd, flightCam, net = { active: false } }) {
const _v = new THREE.Vector3(), bbox = { log() {} }, analytics = { capture() {} }, trackPartLost = () => {}, F = null;
function handleEvents(f) {
  const { ac, effects, world } = f;
  for (const e of ac.events) {
    switch (e.type) {
      case 'msg': hud.toast(e.text, e.bad ? 'bad' : ''); if (e.bad) audio.play('warn'); break;
      case 'strain': audio.strain(ac.x, rig.mode === 'cockpit'); break;
      case 'impact': {
        const p = Math.min(2, e.speed / 18);
        if (e.surf === 'water' || e.surf === 'slick') effects.splash(e.pos, e.speed); // (slick: a wet water-park ramp)
        else { effects.sparks(e.pos, ac.v, 12); effects.dust(e.pos, ac.v, e.surf, 4); }
        if (!f.lastImpact || f.t - f.lastImpact > 0.15) { audio.play(e.surf === 'water' ? 'splash' : 'impact', p, e.pos); f.lastImpact = f.t; }
        rig.shake(p); if (p > 0.6) post.shock(p * 0.6);
        break;
      }
      case 'touch': if (e.water || e.float) { effects.splash(e.pos, e.speed * 3); audio.play('splash', 0.4, e.pos); } else { effects.tireSmoke(e.pos, e.speed); audio.play('chirp', Math.min(1.5, e.speed / 2)); } break;
      case 'landing': {
        const vs = e.vs; F?.callouts?.landing(vs); const ok = vs < 1.0 ? 'Butter! ' : vs < 2 ? 'Nice landing! ' : vs < 3.2 ? 'Firm landing. ' : 'Ouch! ';
        hud.toast(`${ok}${vs.toFixed(1)} m/s`, vs < 2 ? 'good' : ''); break;
      }
      case 'scrape': if (e.surf !== 'water') { effects.sparks(e.pos, ac.v, 4); effects.dust(e.pos, ac.v, e.surf, 2); } f.scrapeT = 0.2; f.scrape = e.speed; break;
      case 'wall': { // a car or bike into a building (aircraft.js wallContacts): sparks, a dent, and the blow shared with the building
        const p = Math.min(2, e.speed / 18); effects.sparks(e.pos, ac.v, 6 + Math.round(p * 6)); effects.dust(e.pos, ac.v, 'rock', 3);
        if (!f.lastImpact || f.t - f.lastImpact > 0.15) { audio.play('impact', p, e.pos); f.lastImpact = f.t; }
        rig.shake(p * 0.7);
        let part = null, bd = Infinity; for (const q of ac.parts) { if (!q.alive) continue; const d = ac.worldPoint(q.center, _v).distanceTo(e.pos); if (d < bd) { bd = d; part = q; } }
        const thr = 4.5 * ac.crashMult;
        if (part && e.speed > thr * 0.6) {
          const old = OldHits.of(world), whose = old.whose(e.id), give = whose.dk ? old.impact(whose, e.pos, ac, part) : 1;
          ac.deform(part, e.pos, e.n, Math.min(0.5, (e.speed - thr * 0.4) * 0.025));
          if (e.speed > thr) { ac.cause = { why: 'wall', impact: e.speed, thr }; ac.damage(part, ((e.speed - thr) ** 2 * 22 * give) / (part.i === 0 ? 3 : 1), e.pos); ac.cause = null; }
        }
        break;
      }
      case 'spray': effects.spray(e.pos, e.speed); break;
      case 'dust': effects.dust(e.pos, ac.v, e.surf, 1); break;
      case 'skid': if (e.surf === 'runway' || e.surf === 'road') effects.tireSmoke(e.pos, e.speed); else effects.dust(e.pos, ac.v, e.surf, 2); break;
      case 'gear': audio.play('gear'); hud.toast(e.down ? 'Gear down' : 'Gear up'); break;
      case 'rocket': audio.play('rocket'); break;
      case 'debris': {
        trackPartLost(f, e);
        f.debris.push(e.debris); f.scene.add(e.debris.group);
        audio.play('crack', 1, e.pos); if (e.names.some((n) => /Canopy|Cockpit|Nose/.test(n))) audio.play('glass', 1, e.pos); rig.shake(1.2);
        effects.sparks(e.pos, ac.v, 25);
        effects.puff(e.pos, { x: 0, y: 1, z: 0 }, { color: [0.3, 0.3, 0.3], s0: 2, s1: 10, life: 3 });
        if (e.speed > 12 && f.t - f.lastSlowmo > 8) { f.slowmo = 2.2; f.lastSlowmo = f.t; }
        if (f.debris.length > 40) { f.debris.shift().drop(); }
        break;
      }
      case 'wreck': {
        post.shock(1.2);
        if (e.speed > 25 || ac.parts.some((p) => p.engine)) { effects.explosion(e.pos, Math.min(2, 0.6 + e.speed / 50)); audio.play('explosion', 1, e.pos); }
        else audio.play('impact', 2, e.pos);
        rig.shake(2); f.slowmo = 2.5; f.lastSlowmo = f.t;
        hud.center('CRASH!', 2500);
        break;
      }
    }
  }
}
const engSound = (e) => (e.type === 'rotor' ? 'rotor' : e.sound);
function drivenWheels(ac, gs, dt) {
  let n = 0, v = 0;
  for (const p of ac.parts) if (p.alive && p.gear) for (const w of p.gear.wheels) if (w.drive) {
    w.spinA = (w.spinA || 0) + ((w.contact ? w.spinX || 0 : 0) - (w.spinA || 0)) * Math.min(1, dt * 7);
    if (w.contact) { n++; v += w.locked ? 0 : Math.abs(w.vf || 0) + 14 * Math.min(1, w.spinA); }
  }
  if (!n) return null;
  v /= n; return { v, spin: Math.abs(v - gs) };
}
const engineKinds = (ac) => [...new Set(ac.parts.filter((p) => p.alive && p.engine && engSound(p.engine)).map((p) => engSound(p.engine)))];
function engineSwitch(f, ac, thr, dt) {
  const E = f.eng; if (!E || ac.dead || !ac.hasEngine) return thr;
  if (E.hold > 0) { E.hold -= dt; if (E.hold <= 0) E.on = true; else thr = 0; }
  else if (!E.on && thr > 0.02) { E.hold = audio.engineStart(engineKinds(ac)); if (E.hold > 0) thr = 0; else E.on = true; }
  else if (E.on && ac.onGround && thr < 0.02 && ac.v.length() < 0.5) { E.idleT += dt; if (E.idleT > 6) { E.on = false; E.idleT = 0; audio.engineStop(engineKinds(ac)); } }
  else E.idleT = 0;
  ac.engineRunning = E.on || E.hold > 0;
  return thr;
}

function stepVehicle(f, c, dt, real) {
  const { ac, world, effects, traffic } = f;
  ac.step(dt, f.env);
  if (f.clamp) holdDown(f, ac, world.pad);
  const s1 = world.stunts?.K.drive(ac, dt), s2 = world.waterParks?.K.drive(ac, dt), stunt = s1 && s2 ? s1.concat(s2) : s1 || s2; // boost pads, big air, loops; the water park's ramps
  if (ac.diag.deepPens !== (f.pens ?? 0)) { // pushed out from deep inside a ramp/loop this frame (aircraft.js diag): which feature, for flight_end
    f.pens = ac.diag.deepPens; const w = world.stunts?.where?.(ac), k = w?.feature || 'other', P = (f.penAt ||= {}); if (Object.keys(P).length < 12 || P[k]) P[k] = (P[k] || 0) + 1;
  }
  if (stunt) for (const m of stunt) { if (m.track) void 0; if (m.center) hud.center(m.center, 1200); if (m.toast) hud.toast(m.toast, m.good ? 'good' : ''); if (m.slowmo && f.t - f.lastSlowmo > 4) { f.slowmo = m.slowmo; f.lastSlowmo = f.t; } if (m.splash) effects.splash(m.splash, m.power || 6); }
  // trees
  const acAgl = ac.x.y - Math.max(world.heightAt(ac.x.x, ac.x.z), 0);
  if (!ac.dead && (acAgl < 30 || world.towns.tall || world.destruct.tops)) { // (a city's towers reach far higher; a toppling top falls from them)
    const trees = acAgl < 60 + ac.radius; // (the trees only looked through near the ground: none stands 60 m tall, #469)
    for (const p of ac.parts) {
      if (!p.alive) continue;
      const wp = ac.worldPoint(p.center, _v);
      const old = OldHits.of(world); let t = old.treeHit(wp, trees);
      if (t?.dk && old.passes(t, wp)) t = null; // through a hole knocked in a building
      if (t?.solid && ac.isCar) t = null; // cars and bikes meet buildings as solid walls (aircraft.js wallContacts, the 'wall' event)
      if (t && ac.v.length() > 5) {
        const give = t.dk ? old.impact(t, wp, ac, p) : 1; // a building that gives way takes some of the blow (never more than a wall would)
        if (t.solid) effects.dust(wp, { x: 0, z: 0 }, 'rock', 6); else effects.leaves(wp);
        audio.play('impact', 0.5, wp.clone()); rig.shake(0.5);
        bbox.log('hit', `${t.solid ? 'building' : 'tree'} at ${ac.v.length().toFixed(1)} m/s`); ac.cause = { why: t.solid ? 'building' : 'tree', impact: ac.v.length() }; ac.damage(p, ac.v.length() * 8 / ac.crashMult * give, wp); ac.cause = null;
        ac.v.multiplyScalar(give < 1 ? 0.95 : 0.92);
        if (!t.solid) old.flatten(t); // flatten the tree so we don't hit it forever (walls stay; a restart stands it up again)
      }
    }
  }
  // bird strikes
  if (!ac.dead) {
    const hits = traffic.birdStrikes(ac.x, ac.radius * 0.7);
    for (const h of hits) {
      effects.feathers(h); audio.play('bird', 1, h);
      let best = null, bd = 1e9; for (const p of ac.parts) { if (!p.alive) continue; const d = ac.worldPoint(p.center).distanceTo(h); if (d < bd) { bd = d; best = p; } }
      if (best) { ac.cause = { why: 'bird' }; ac.damage(best, best.engine ? best.hp * 0.35 : best.hp * 0.08, h); hud.toast(best.engine ? `Bird strike! ${best.name} damaged` : 'Bird strike!', 'bad'); ac.cause = null; }
    }
  }
}
function meetTraffic(f, dt) {
  const { ac, traffic } = f;
  const T = traffic.vehicles.contacts(dt, { ac, walker: f.onFoot ? f.walker : null, env: f.env });
  if (T.bump > 1) { audio.play('impact', Math.min(0.6, 0.1 + T.bump / 40), ac.x.clone()); if (!f.onFoot) rig.shake(Math.min(0.4, T.bump / 40)); bbox.log('hit', `traffic car at ${T.bump.toFixed(1)} m/s`); }
  if (T.knocked) { audio.play('impact', 0.3, f.walker.x.clone()); rig.shake(0.3); bbox.log('foot', 'knocked over by a car'); }
}
function holdDown(f, ac, pad) {
  let up = 0;
  if (!ac.dead && !ac.wrecked) for (const p of ac.parts) if (p.alive && p.engine) up += (p.engine.thrustNow || 0) * _v.copy(p.engine.dir).applyQuaternion(ac.q).y;
  if (ac.dead || ac.wrecked || (up > ac.mass * 9.81 && pad.armClear)) { f.clamp = null; return; }
  ac.x.copy(f.clamp.x); ac.q.copy(f.clamp.q); ac.v.set(0, 0, 0); ac.w.set(0, 0, 0); ac.wW.set(0, 0, 0); ac.syncVisual();
}
const HEIGHTS = [
  [15000, 'Above the weather, in the stratosphere!'], [20000, 'The sky is getting darker…'], [30000, 'You can see stars in the daytime!'],
  [50000, 'Halfway to space!'], [80000, 'Astronaut wings! (80 km)'], [100000, 'SPACE'],
];
function spaceMilestones(f, ac) {
  if (ac.dead) return;
  const h = ac.x.y, next = HEIGHTS[f.heightN || 0];
  if (next && h > next[0]) {
    f.heightN = (f.heightN || 0) + 1;
    if (next[1] === 'SPACE') {
      hud.center('SPACE!', 3500); hud.toast('You flew into space! Above the Kármán line, 100 km up', 'good');
      audio.mission('checkpoint', 12, 12); rig.shake(0.3); analytics.capture('space', { ...f.track, speed_kmh: Math.round(ac.v.length() * 3.6) });
    } else { hud.toast(next[1], next[0] >= 80000 ? 'good' : ''); if (next[0] >= 50000) audio.play('ring'); }
  }
  if (h > 25000 && ac.v.y < -300 && (ac.skinC ?? 0) > 400 && !f.reentry) { f.reentry = true; hud.toast('Re-entry! The air is squeezed so hard it glows', 'bad'); }
  // attitude jets: little white puffs from RCS pods while they fire
  if (ac.rcsFire > 0.08 && !ac.onGround) for (const p of ac.parts) {
    if (!p.alive || !p.d.rcs || Math.random() > ac.rcsFire) continue;
    const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    f.effects.puff(ac.worldPoint(p.center), dir.multiplyScalar(6).add(ac.v), { color: [1, 1, 1], s0: 0.15, s1: 0.9, life: 0.35, a: 0.55, drag: 0, grav: 0 });
  }
}

function flightMusic(f, ac, world) {
  if (ac.dead || ac.wrecked) return null;
  if (f.mission && !f.mission.done) return 'mission';
  const h = ac.x.y - Math.max(world.heightAt(ac.x.x, ac.x.z), world.waterLevel);
  f.musicHigh = h > (f.musicHigh ? 120 : 250); // hysteresis so it doesn't flicker around the threshold
  return f.musicHigh && !ac.onGround ? 'cruise' : null;
}
// what is touching the ground: 'skid' (helicopter skids), 'float' or 'wheel' (picks the ground-roll sound)
function contactGear(ac) {
  for (const p of ac.parts) if (p.alive && p.gear?.wheels.some((w) => w.contact)) return p.gear.skid ? 'skid' : p.gear.float ? 'float' : 'wheel';
  return 'wheel';
}
// 0..1: how close the camera is to open water (sampled in rings, refreshed twice a second)
function waterProximity(f, world, p) {
  if (f.waterT && f.t - f.waterT < 0.5) return f.waterNear;
  f.waterT = f.t;
  let best = 1e9;
  for (const r of [0, 30, 70, 130, 220, 340, 500]) {
    for (let k = 0; k < (r ? 12 : 1); k++) {
      const a = (k / 12) * Math.PI * 2;
      if (world.sampleGrid(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r) < world.waterLevel) { best = r; break; }
    }
    if (best < 1e9) break;
  }
  // height above the water also counts as distance
  const d = Math.hypot(best, Math.max(0, p.y - world.waterLevel));
  f.waterNear = best < 1e9 ? Math.max(0, 1 - d / 450) : 0;
  return f.waterNear;
}


function step(f, c, dtReal) {
  const { ac, world, effects, traffic } = f;
  f.t = (f.t || 0) + dtReal;
  if (f.slowmo > 0) { f.slowmo -= dtReal; f.timeScale = 0.3; } else f.timeScale = Math.min(1, f.timeScale + dtReal * 2);
  const dt = dtReal * f.timeScale, parts = stepParts(dt), h = dt / parts;
  { const fx = ac.q.x, fy = ac.q.y, fz = ac.q.z, fw = ac.q.w, h = Math.atan2(2 * (fx * fz + fw * fy), 1 - 2 * (fx * fx + fy * fy)); /* (heading, + left: the nose's -z, flattened) */
    if (f.tOff == null) { if (!ac.onGround && f.t > 1) { f.tOff = f.t; f.turn = 0; f.hdg = h; } } else { let d = h - f.hdg; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; f.turn += d * 57.29578; f.hdg = h; } } // (since take-off: flight_end's hitches, diag.js)
  if (f.onFoot) { // the vehicle parked, the engine let go: brakes on, nothing pressed (a boat drifts as boats do)
    engineSwitch(f, ac, 0, dtReal); f.thr = 0;
    ac.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: 0, rev: 0, hand: 1 }); ac.brake = 1;
  } else if (ac.isCar || ac.isBoat) { // pedals: the engine starts on the first press of either (it drives you backwards too)
    const want = Math.max(c.gas, c.rev), go = want > 0 ? engineSwitch(f, ac, want, dtReal) / want : (engineSwitch(f, ac, 0, dtReal), 1);
    ac.setControls({ pitch: 0, roll: c.roll, yaw: 0, throttle: c.gas * go, rev: c.rev * (go || (ac.groundSpeed > 0.6 ? 1 : 0)), hand: c.hand });
    ac.brake = want < 0.03 && ac.onGround && ac.v.length() < 1.5 ? 1 : 0; // parked: hold still (even on a slope)
  } else {
    const thr = engineSwitch(f, ac, c.throttle, dtReal); f.thr = thr;
    ac.setControls({ pitch: c.pitch, roll: c.roll, yaw: c.yaw, throttle: thr });
    ac.brake = c.brake || (thr < 0.03 && ac.onGround && ac.v.length() < 3 ? 1 : 0); // parking brake
  }
  for (let k = 1; k <= parts; k++) { stepVehicle(f, c, h, dtReal / parts); if (k < parts) meetTraffic(f, h); }
  handleEvents(f); ac.events.length = 0;
  // debris
  const burnPts = [];
  for (const d of f.debris) {
    for (let k = 0; k < parts; k++) d.step(h, f.env);
    if (d.burning > 0 && d.age < 40) burnPts.push([d.x, d.burning]);
    else if (d.smoking > 0 && d.age < 6 && Math.random() < 0.3) effects.engineSmoke(d.x, d.v, 0.25);
  }
  for (const [p, b] of burnPts) effects.burn(p, b);
  // engine smoke for damaged engines, airshow smoke, exhaust
  if (!ac.dead) for (const p of ac.parts) {
    if (!p.alive) continue;
    if (p.engine && p.dmg > p.hp * 0.3 && Math.random() < 0.6) effects.engineSmoke(ac.worldPoint(p.engine.pos), ac.v, p.dmg > p.hp * 0.6 ? 0.08 : 0.35);
    if (p.engine && p.dmg > p.hp * 0.7 && Math.random() < 0.5) effects.flame(ac.worldPoint(p.engine.pos), ac.v, 0.6);
    if (p.engine?.burning) for (let k = 0; k < 2; k++) effects.engineSmoke(ac.worldPoint(p.center.clone().add(p.engine.dir.clone().multiplyScalar(-3.5))), ac.v, 0.85);
    if (p.smoke && ac.smokeOn) { if (p.d.cannon) f.boatFx?.cannon(p, effects); else effects.trail(ac.worldPoint(p.smoke.pos), p.smoke.color, 1); } // (a fireboat's monitors squirt water)
  }
  // wingtip contrails / vortices when pulling hard in humid air
  if (!ac.dead && Math.abs(ac.g) > 4 && ac.airspeed > 60) for (const p of ac.parts) if (p.alive && p.d.wing && p.d.cat === 'wing') { const tip = p.surfaces.at(-1); if (tip && Math.random() < 0.5) effects.puff(ac.worldPoint(tip.pos), ac.v.clone().multiplyScalar(0.8), { color: [1, 1, 1], s0: 0.3, s1: 1.5, life: 0.5, a: 0.4, drag: 2 }); }
  return [dt, h, parts];
}
function listen(f, dtReal) {
  const { ac, world } = f;
  // end of flight detection
  const stopped = ac.v.length() < 0.6;
  if (!f.shownEnd && f.mission?.done !== true && !f.onFoot) { // (on foot: walked away from it; the pause menu still has restart and the hangar)
    if (ac.dead || (ac.wrecked && stopped)) { f.endT = (f.endT ?? 0) + dtReal; if (f.endT > 4) showEnd(ac.dead ? 'Kaboom! It’s in pieces.' : 'Crashed!'); }
    else if (ac.onGround && stopped && ac.stats.partsLost > 0 && ac.stats.airTime > 3) { f.endT = (f.endT ?? 0) + dtReal; if (f.endT > 4) showEnd('Crash landing!'); }
    else if (ac.x.y < world.waterLevel - 2) { f.endT = (f.endT ?? 0) + dtReal; if (f.endT > 3) showEnd('Splashdown! Glub glub.'); }
    else f.endT = null;
  }
  // audio
  const engines = {};
  if (!ac.dead) for (const p of ac.parts) {
    if (!p.alive || !p.engine || !engSound(p.engine)) continue; const e = p.engine;
    const k = engSound(e); if (!engines[k]) engines[k] = { sound: k, rpm: 0, spoolT: 0, count: 0, blades: { e_turboprop: 4, e_radial: 3, e_electric: 6, r_main4: 4 }[p.p.id] || 2, ab: false, burning: false, pos: new THREE.Vector3(), fwd: ac.forward };
    if (k === 'rotor') { engines[k].load = ac.collective ?? 0.5; engines[k].tail = ac.parts.some((q) => q.alive && q.engine?.type === 'tailrotor'); }
    const a = engines[k]; a.idleRpm = e.idleRpm; a.maxRpm = e.maxRpm; if (e.bite != null) a.bite = Math.max(a.bite ?? 0, e.bite); a.vmax = Math.max(a.vmax || 0, e.vmax || 0); a.count++; a.rpm = Math.max(a.rpm, e.rpm || 0); a.spoolT = Math.max(a.spoolT, e.spoolT || 0); a.ab = a.ab || e.abOn; a.burning = a.burning || e.burning;
    a.pos.add(ac.worldPoint(e.pos)); a.dmg = Math.max(a.dmg || 0, p.dmg / p.hp); // damage: sputter and misfire (audio.engineDamage)
  }
  // damage audio: the worst burning engine (same > 70 % rule as the flames above), and damaged parts still attached (rattle)
  const dmgAudio = { fire: null, rattle: 0 };
  if (!ac.dead) for (const p of ac.parts) {
    if (!p.alive) continue; const fr = p.dmg / p.hp;
    if (p.engine && fr > 0.7 && fr > (dmgAudio.fire?.fr ?? 0)) dmgAudio.fire = { fr, amt: 0.5 + 0.5 * Math.min(1, (fr - 0.7) / 0.3), pos: ac.worldPoint(p.engine.pos) };
    else if (!p.engine && !p.gear) dmgAudio.rattle = Math.max(dmgAudio.rattle, fr);
  }
  for (const k in engines) engines[k].pos.divideScalar(engines[k].count);
  const cockpit = rig.mode === 'cockpit' && !ac.dead && !f.onFoot;
  let doppler = 1;
  if (!cockpit) {
    const toCam = flightCam.position.clone().sub(ac.x).normalize();
    doppler = clamp((343 - rig.vel.dot(toCam)) / (343 - ac.v.dot(toCam)), 0.5, 2);
  }
  f.scrapeT = (f.scrapeT || 0) - dtReal;
  const gs = ac.v.length();
  const surf = world.groundAt(ac.x.x, ac.x.z).type;
  const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(flightCam.quaternion), camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(flightCam.quaternion);
  const agl = flightCam.position.y - Math.max(world.heightAt(flightCam.position.x, flightCam.position.z), world.waterLevel);
  const drive = ac.isCar && !ac.dead ? drivenWheels(ac, gs, dtReal) : null;
  f.heard = ({ engines: Object.values(engines), airspeed: ac.dead ? 0 : (ac.airspeed || 0), buffet: ac.dead || ac.onGround || !f.stallWarn ? 0 : Math.max(0, ac.alpha - 0.22) + (ac.stalled ? 0.15 : 0),
    onGround: ac.onGround && ac.parts.some((p) => p.alive && p.gear?.wheels.some((w) => w.contact)), groundSpeed: gs, surface: surf,
    slip: ac.isCar && !ac.dead ? Math.hypot(ac.v.dot(new THREE.Vector3(1, 0, 0).applyQuaternion(ac.q)), drive?.spin ?? 0) : null, wheelV: drive?.v ?? null,
    gear: contactGear(ac), scrape: f.scrapeT > 0 ? f.scrape : 0, stall: ac.stalled && !ac.dead && f.stallWarn, cockpit, doppler, rain: world.rain.visible ? world.W.rain : 0,
    listener: { pos: flightCam.position, fwd: camFwd, up: camUp },
    amb: { loc: world.loc.id, night: world.night, day: !world.night && world.W.rain === 0, agl, waterNear: waterProximity(f, world, flightCam.position) },
    fire: dmgAudio.fire, rattle: dmgAudio.rattle, g: ac.dead ? 0 : ac.g, acPos: ac.x, airDensity: ac.rho ?? 1.225, // (kg/m³: wind and engines could fade in thin air)
    music: flightMusic(f, ac, world) });
  spaceMilestones(f, ac);
}
return { step, listen, meet: meetTraffic };
}
