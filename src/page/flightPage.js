// The page over a flight, from the loading screen to the end screen: what the game says of its run (kern/border/run.h) is shown here, and what the player chooses goes back as commands.
// The states: the hangar's page, the loading screen, a flight's with its menus. All the words are here. draw(), once a frame after the crossing, sets what follows the numbers; the events do the rest.
import { words, startMessage, lapTime, KINDS } from './words.js';
import { $, esc, ui } from './ui.js';
import { LOCATIONS } from './lists.js';
import { APP_MS } from '../loadBar.js';

const HANGAR = 0, LOADING = 1, FLIGHT = 2, MENU = 1; // (kern/run.h Sortie)
const PHASES = ['load', 'world', 'setup', 'compile', 'frame', 'effects', 'settle'], TIERS = ['low', 'medium', 'high', 'ultra'];
const BUILDING = { nyc: 'Building the city…', lauterbrunnen: 'Raising the mountains…', canyon: 'Carving the canyon…', islands: 'Growing the islands…' };
// what the loading screen's last wait is for: the planes parked, the layout, the ground under the start, the roads, trees, rocks, textures, the cars, the paint, else the world (runK.js WAITS)
const SETTLING = ['', 'Parking the planes…', 'Laying out the streets…', 'Laying out the streets…', 'Paving the roads…', 'Planting the trees…', 'Placing the rocks…', 'Rolling out the ground…', 'Parking the cars…', 'Getting the paint ready…', 'Finishing the world…'];
const HEIGHTS = ['Above the weather, in the stratosphere!', 'The sky is getting darker…', 'You can see stars in the daytime!', 'Halfway to space!', 'Astronaut wings! (80 km)'];
const LANDED = ['Butter! ', 'Nice landing! ', 'Firm landing. ', 'Ouch! '];

// o: link, LS, settings, analytics, audio, hud, controls, net, loadBar, expected (loadBar.js), touch() (whether the touch controls are wanted), placeName(id), report() -> the black box, upd (updates.js), settingsModal, helpModal, featsModal, canvas, shot, reported(what) -> whether the app has sent it itself (the copy to try), counts (whether the game counts all of a start: the app), read(code) -> the design a share code has, onOver, onBegan(flight, touch)
export function flightPage({ link, LS, settings, analytics, audio, hud, controls, net, loadBar, expected, touch, placeName, report, upd, settingsModal, helpModal, featsModal, canvas, shot, reported, counts = false, read = () => Promise.reject(), onOver = () => {}, onBegan = () => {} }) {
  let flight = null, went = null, hudOn = true, onFoot = false, sky = 0, dark = false, menu = null, course = ''; const S = () => link.P.run, touchOn = () => document.body.classList.contains('touch-on'), padOn = () => document.body.classList.contains('pad-on');
  // what is told to do something, for the hands it is told to: fingers, a keyboard, or a controller by its own buttons' names
  const by = (fingers, keys, pad) => (touchOn() ? fingers : padOn() ? pad((k) => controls.padName(k)) : keys);
  const say = (what, ...a) => link.do(`run.${what}`, ...a), now = (what, ...a) => { say(what, ...a); link.frame(); }; // (now: across at once, not with the next frame)
  // what is written over the picture is kept in the black box too
  hud.onMessage = (kind, text) => { if (link.P.run) say('note', kind === 'center' ? 1 : 0, String(text).slice(0, 400)); };

  // ---- the loading screen
  const app = counts, mb = (R) => `${Math.max(0, R.all - R.left)} of ${R.all} MB`; // (app: it counts all of its start: loadBar.js)
  const COUNTS = { 11: (R) => `Downloading ${placeName(flight?.place) ?? 'the world'}… ${mb(R)}`, 12: (R) => `${BUILDING[flight?.place] ?? 'Building the world…'} ${Math.round(R.load * 100)}%`, 13: (R) => (R.all ? `Preparing the graphics… ${R.all} done` : SETTLING[9]), 14: () => `Unfolding the map of ${placeName(flight?.place) ?? 'the world'}…` }; // (kern/border/run.h wait)
  link.on('run.loading', (kept, b, c, place) => {
    $('#loading').classList.add('show'); flight = { place }; loadBar.begin(expected(LS.get('startMs', {}), place, kept ? 'kept' : 'new', app ? APP_MS : undefined), app);
    loadBar.phase('load', `Unfolding the map of ${placeName(place) ?? 'the world'}…`, () => (S().state === LOADING ? S().load * (app ? 1 : 0.5) : 0.5)); // (the files are in well before they're unpacked: half the phase by count, the rest on time)
  });
  link.on('run.phase', (from, to, painted) => {
    if (!painted) { loadBar.phase(PHASES[from], null, () => S().load); return; } /* (the layout's chunks round the start; the textures and cars after it on time) */
    loadBar.glide(PHASES[from], PHASES[to], from === 1 ? BUILDING[flight?.place] ?? 'Building the world…' : 'Drawing the first picture…'); loadBar.armed().then(() => now('painted', from)); // (a block that holds the page: the bar glides across it on the compositor, painted first)
  });
  const loaded = () => { loadBar.done(); $('#loading').classList.remove('show'); };
  link.on('run.ready', loaded); link.on('run.failed', (why) => { flight = null; loaded(); ui.hint('Something went wrong: ' + why, 12000); });

  // ---- a flight's begun, its loading screen still up; and it's over
  link.on('run.began', (a, b, c, text) => {
    flight = { place: flight?.place, ...JSON.parse(text) }; flight.own = { kind: flight.kind, vehicle: flight.vehicle }; const on = touch() && !padOn(), metric = settings.units === 'metric'; onBegan(flight, on);
    hud.center(startMessage(flight.kind, flight.start, { loc: placeName(flight.place), rwy: flight.rwy, site: flight.site, touch: on, pad: padOn() && controls.padName('more'), stall: `${Math.round((flight.stall ?? Infinity) * (metric ? 3.6 : 1.944))} ${metric ? 'km/h' : 'kt'}` }), 3500); // (what to do first)
    audio.newFlight(flight.running, flight.no); audio.music(false); controls.setVehicle(...flight.vehicle); onFoot = false; hudOn = true; driven = went?.name || flight.kind; tellLaps();
    $('#flight-ui').style.display = ''; $('#hangar-ui').style.display = 'none'; controls.showTouch(on); controls.enabled = true; document.body.classList.toggle('touch-on', on); hud.show(true); hud.setTouch(on);
  });
  // the controller taken up, or put down for a finger or a key: the touch controls make way for it, and come back
  const hands = () => { if (!flight || !controls.enabled) return; const on = touch() && !padOn(); if (on === touchOn()) return; document.body.classList.toggle('touch-on', on); controls.showTouch(hudOn && on); hud.setTouch(on); };
  // in another vehicle: a car that was parked, or your own again (#875)
  link.on('run.ride', (kind, own, c, code) => { if (!flight) return; Object.assign(flight, own ? flight.own : { kind: KINDS[kind], vehicle: [['car', 'bike', 'boat'].includes(KINDS[kind]) ? 'car' : KINDS[kind] === 'rocket' ? 'rocket' : 'plane', { bike: false }] }); if (!onFoot) controls.setVehicle(...flight.vehicle); net.rides(code); if (own) { driven = went?.name || ''; tellLaps(); } else read(code).then((d) => { driven = d.name; tellLaps(); }, () => {}); });
  link.on('run.over', (again) => {
    if (upd.updatePending) { if (upd.isoOnly) location.reload(); else upd.reloadFresh(); return; } // (isoOnly: for cross-origin isolation, the caches kept: isoCheck)
    if (upd.settingsRestart && upd.restartWanted()) { location.reload(); return; } // (Settings > Smooth edges / Background threads: fixed for the session)
    flight = null; close(); loaded(); audio.endFlight(); document.body.classList.remove('onfoot', 'insky'); controls.setExit(null); controls.setSky(0); controls.setRepair(false); $('#blink')?.classList.remove('on'); $('#debug').style.display = 'none'; onFoot = dark = false; sky = 0;
    $('#flight-ui').style.display = 'none'; $('#hangar-ui').style.display = ''; controls.enabled = false; controls.showTouch(false); audio.music(true); audio.setSpace('hangar'); onOver(!!again);
  });

  // ---- what's written over the picture: said by name, or whole
  const mine = () => ({ plane: 'PLANE', heli: 'HELI', rocket: 'ROCKET', car: 'CAR', bike: 'BIKE', boat: 'BOAT' })[flight?.own.kind] || 'RIDE', bringIt = () => `BRING MY ${mine()}`;
  const HINTS = {
    'hint.bike': () => [by('Bike: GAS to go, BRAKE to stop, stick to lean into turns. Full GAS for a wheelie! Hold SKID and steer to slide the back wheel.', 'Bike: W go · S brake · A D lean and turn · full W for a wheelie, hard S for a stoppie · Space + steer to skid', (k) => `Bike: ${k('more')} to go, ${k('less')} to stop, left stick to lean into turns. Full ${k('more')} for a wheelie! Hold ${k('stop')} and steer to slide the back wheel.`), 6000],
    'hint.boat': () => [by('Boat: GAS to go, BRAKE to slow down (keep holding it to reverse), stick to steer.', 'Boat: W go · S slow down, hold to reverse · A D steer', (k) => `Boat: ${k('more')} to go, ${k('less')} to slow down (keep holding it to reverse), left stick to steer.`), 6000],
    'hint.car': (real) => [by('Car: GAS to go, BRAKE to stop (keep holding it to reverse), stick to steer', 'Car: W go · S brake, hold to reverse · A D steer · Space handbrake', (k) => `Car: ${k('more')} to go, ${k('less')} to stop (keep holding it to reverse), left stick to steer · ${k('stop')} handbrake`)
      + (real === 1 ? by(' · HANDBRAKE + steer to drift!', ' · Space + steer to drift!', (k) => ` · ${k('stop')} + steer to drift!`) : ''), 6000],
    'hint.rocket': () => [by('Rocket: full throttle to launch · the stick points the nose left/right/up/down on screen · the slider rolls', 'Rocket: full throttle to launch · arrows / WASD point the nose left/right/up/down on screen · Q E roll', (k) => `Rocket: hold ${k('more')} for full throttle · the left stick points the nose left/right/up/down on screen · ${k('yawLeft')} ${k('yawRight')} roll`), 6000],
    'hint.plane': () => [by('Plane: push the throttle all the way up, wait till it goes fast, then pull the stick back to take off!', 'Plane: hold Shift for full throttle, wait till it goes fast, then hold S to take off!', (k) => `Plane: hold ${k('more')} for full throttle, wait till it goes fast, then pull the left stick back to take off!`), 6000],
    'hint.heli': (real) => [real === 2 ? 'Helicopter: throttle is the collective. Good luck!' : 'Helicopter: throttle to the middle to hover, more to climb'],
    onFoot: () => [by('On foot! Stick to walk, push it all the way to run, JUMP to jump. GET IN next to your vehicle.', 'On foot! W A S D to walk, Shift to run, Space to jump, X next to your vehicle to get back in.', (k) => `On foot! Left stick to walk, ${k('run')} to run, ${k('jump')} to jump. ${k('exit')} next to your vehicle to get back in.`), 6000],
    falling: () => [by('You jumped! Stick forward to dive, sideways to turn. Tap PARACHUTE any time: it opens by itself near the ground.', 'You jumped! W dives, A D turn. Space opens your parachute: it opens by itself near the ground.', (k) => `You jumped! Left stick forward to dive, sideways to turn. ${k('jump')} opens your parachute: it opens by itself near the ground.`), 6000],
    chute: () => [by('Stick sideways to steer, forward to go down faster. Pull back just before you land!', 'A D steer, W goes down faster. Hold S just before you land!', () => 'Left stick sideways to steer, forward to go down faster. Pull back just before you land!'), 5000],
    splashed: () => [by(`Splash! Tap ${bringIt()} to fly again, or swim to the shore.`, 'Splash! Press X to get your vehicle back, or swim to the shore with W A D.', (k) => `Splash! Press ${k('exit')} to get your vehicle back, or swim to the shore.`), 6000],
    boarded: () => [by('All aboard! Drag to look around, the camera button for other views. GET OUT at any stop. Or push the stick up to DRIVE it!', 'All aboard! Drag to look around, C for other views, X to get out at any stop. Or hold W to DRIVE it!', (k) => `All aboard! Right stick to look around, ${k('camera')} for other views, ${k('exit')} to get out at any stop. Or push the left stick up to DRIVE it!`), 6000],
    youDrive: () => [by('You are the driver! Stick up to go, down to brake. HORN to blow the horn. Stop at the stations!', 'You are the driver! W to go, S to brake, Space for the horn. Stop at the stations!', (k) => `You are the driver! Left stick up to go, down to brake, ${k('jump')} for the horn. Stop at the stations!`), 6000],
    canGetOut: () => [by('Tap GET OUT to climb out and walk around!', 'Press X to climb out and walk around!', (k) => `Press ${k('exit')} to climb out and walk around!`), 4500],
    canMend: () => [by('Your vehicle is damaged: tap REPAIR to fix it!', 'Your vehicle is damaged: press R to fix it!', (k) => `Your vehicle is damaged: press ${k('repair')} to fix it!`), 4500],
  };
  const toast = (t, kind = '') => hud.toast(t, kind), bad = (t) => toast(t, 'bad'), good = (t) => toast(t, 'good');
  // (a, b: its numbers; of: the part it's about)
  const SAID = {
    gearStays: () => toast('Can’t raise gear on the ground!'), gearDown: () => toast('Gear down'), gearUp: () => toast('Gear up'), flaps: (n) => toast(['Flaps up', 'Flaps 10°', 'Flaps 20°', 'Flaps full'][n]),
    smokeNone: () => toast('Add a Smoke Generator in the hangar for airshow smoke'), smokeOn: () => toast('Smoke on!'), smokeOff: () => toast('Smoke off'),
    stopFirst: () => toast('Stop first to get out'), landFirst: () => toast('Land first to get out!'), waitForStop: () => toast('Wait for the next stop!'), atStop: (m) => (m <= 2 ? good('PERFECT STOP!') : m <= 12 ? good(`Good stop! ${m} m from the mark`) : toast(`Stopped ${m} m from the mark`)), redSignal: () => toast('Red signal: a train ahead'), stopSoon: (m) => toast(`Station in ${m} m: time to brake`), lastStop: () => good('Last stop! Everybody out'), lineEnds: () => good('End of the line! You are back where you got on'), noRoom: () => bad('No room to get out here'), walkUp: () => toast('Walk up to it to get in'),
    landed: () => good(by(`Down safely! ${bringIt()} brings it to you`, 'Down safely! Press X to get your vehicle back', (k) => `Down safely! Press ${k('exit')} to get your vehicle back`)), roughLanding: () => bad('Ouch! Rough landing'), brought: () => good('Good as new!'),
    faceIt: () => toast('Walk up to it and face it to repair'), nothingToFix: () => toast('Nothing to fix!'),
    fixed: (n) => { const h = $('#hint'); if (/REPAIR|to fix it!/.test(h?.textContent || '')) h.classList.remove('show'); /* (the repair hint, done with) */ good(n ? `All fixed! ${n} part${n > 1 ? 's' : ''} back on` : 'All fixed!'); },
    birdHurt: (a, b, of) => bad(`Bird strike! ${of} damaged`), bird: () => bad('Bird strike!'), reentry: () => bad('Re-entry! The air is squeezed so hard it glows'),
    height: (k) => { if (k < 5) { toast(HEIGHTS[k], k === 4 ? 'good' : ''); return; } hud.center('SPACE!', 3500); good('You flew into space! Above the Kármán line, 100 km up'); },
    landing: (tenths, how) => toast(`${LANDED[how]}${(tenths / 10).toFixed(1)} m/s`, how < 2 ? 'good' : ''),
    collapse: (a, b, of) => bad(`Hard landing! ${of} collapsed`), ignition: () => toast('Rocket ignition!'), burnout: () => toast('Rocket burnt out'), flameout: () => bad('Flameout! The air is too thin for jet engines'), strain: (a, b, of) => bad(`${of} is straining! Ease off!`),
    overg: (a, b, of) => bad(`Over-G! ${of} snapped!`), scorch: (a, b, of) => bad(`${of} damaged!`), off: (gear, b, of) => bad(`${of} ${gear ? 'snapped' : 'broke'} off!`), wreck: () => hud.center('CRASH!', 2500), upright: () => toast('Back on your wheels!'), afloat: () => toast('Back the right way up!'), drowned: () => bad('Glub glub! The engine is under water. Get out and swim!'),
    rocketSteer: () => toast('Rocket steering: stick points the nose'), planeSteer: () => toast('Plane steering: stick banks'),
    mach1: (first) => { hud.center('MACH 1!', 2200); if (first) good('You broke the sound barrier!'); }, mach: (n) => hud.center(`MACH ${n}!`, 1800), glider: () => toast('Glider: look for rising air under clouds and over sunny ridges.'),
    lapFirst: (s) => { hud.center(lapTime(s * 1000), 3500); good('Your first time! Now beat it!'); }, lapBest: (s, by_) => { hud.center(lapTime(s * 1000), 3500); good(`New best lap! ${Math.abs(by_).toFixed(2)} s faster`); }, lapDone: (s, by_) => { hud.center(lapTime(s * 1000), 3000); toast(`${by_.toFixed(2)} s slower than your best`); },
    lapEarly: () => toast('Too early! Wait for the red lights to go out'), lapBackwards: () => bad('Wrong way!'), lapDropped: () => toast('You left the track, so that lap doesn’t count'),
    count: (n) => hud.center(n ? `${n}` : 'GO!', 800), ring: (n, of) => hud.center(`${n} / ${of}`, 900), credit: () => { const c = LOCATIONS[flight?.place]?.credit; if (c) toast(c); }, park: () => { if (flight?.park) hud.center(flight.park, 3500); }, // (real places: data attribution)
  };
  link.on('run.say', (a, b, c, text) => { const [what, of] = text.split('\t'), h = HINTS[what]; if (h) ui.hint(...h(a)); else SAID[what](a, b, of); });
  link.on('run.put', (how, ms, c, text) => { if (how === 0) hud.center(text, ms || undefined); else if (how === 4) ui.hint(text, ms || undefined); else toast(text, ['', '', 'good', 'bad'][how]); });
  link.on('run.station', (a, b, c, name) => hud.station(name));

  // ---- paused, and the end
  const close = () => { const m = menu; menu = null; if (m?.el.isConnected !== false) m?.close(); }; // (the pause menu or the end screen, if it's up)
  function statsHTML(kind, t) { // (t: as kern/run.h stats sends them)
    const W = words(KINDS[kind]), [time, maxSpeed, maxAlt, maxG, landings, best, distance, lost, mach] = t, wheels = kind === 3 || kind === 4 || kind === 5, U = settings.units === 'metric' ? { s: 3.6, su: 'km/h', a: 1, au: 'm' } : wheels ? { s: 2.237, su: 'mph', a: 3.28, au: 'ft' } : { s: 1.944, su: 'kt', a: 3.28, au: 'ft' };
    return `<div class="stat-grid">
    <div><label>${W.time}</label><b>${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}</b></div>
    <div><label>Top speed</label><b>${Math.round(maxSpeed * U.s)} ${U.su}</b></div>
    <div><label>Highest</label><b>${Math.round(maxAlt * U.a).toLocaleString()} ${U.au}</b></div>
    <div><label>Max G</label><b>${maxG.toFixed(1)}</b></div>
    <div><label>${W.landings}</label><b>${landings}</b></div>
    <div><label>Softest landing</label><b>${Number.isNaN(best) ? '—' : best.toFixed(1) + ' m/s'}</b></div>
    <div><label>Distance</label><b>${(distance / 1000).toFixed(1)} km</b></div>
    <div><label>Parts lost</label><b>${lost}</b></div>${mach >= 0.8 ? `
      <div><label>Top Mach</label><b>${mach.toFixed(2)}</b></div>` : ''}</div>`;
  }
  link.on('run.menu', (kind, b, c, ...t) => {
    audio.silence(); const m = menu = ui.modal(`<h2>Paused</h2>${net.pauseHTML()}
      <div class="pause-stats">${statsHTML(kind, t)}</div>
      <div class="col-buttons"><button class="primary big" data-a="resume">Resume</button><button data-a="restart">${net.active ? 'Respawn' : words(KINDS[kind]).restart}</button><button data-a="calib" ${settings.controlMode !== 'tilt' ? 'hidden' : ''}>Re-centre tilt</button><button data-a="settings">Settings</button><button data-a="feats">🏆 Achievements</button><button data-a="help">Controls help</button><button data-a="hangar" class="danger">Back to hangar${net.active ? ' (leave game)' : ''}</button></div>`, 'sticky');
    m.el.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
      const a = b.dataset.a; m.close(); if (a === 'calib') controls.calibrate(); if (a === 'resume' || a === 'calib') now('pause', 0); if (a === 'restart') now('restart'); if (a === 'hangar') now('end');
      const back = () => { if (flight && S().state === FLIGHT && !$('#modal-root').children.length) now('pause', 0); }; if (a === 'settings') settingsModal(back); if (a === 'help') helpModal(back); if (a === 'feats') featsModal(back); // (closing Settings or Help flies on)
    }));
  });
  link.on('run.unmenu', close);
  link.on('run.ended', (kind, pb, best, ...rest) => {
    const title = rest.pop(), t = rest.slice(0, 9), [off, aim, vs, on] = rest.slice(9); let extra = '';
    if (kind === 5) extra = pb ? '<p class="good">New personal best!</p>' : `<p>Best: ${best.toFixed(1)} s</p>`;
    if (kind === 6) { const n = Math.round(pb / 200); extra = `<p class="stars">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</p><p>Sink rate ${vs.toFixed(1)} m/s · ${Math.abs(off).toFixed(1)} m off centreline · ${Math.round(Math.abs(aim))} m ${aim > 0 ? 'short of' : 'past'} the aim point${on ? '' : ' · missed the runway!'}</p>`; }
    const k = KINDS.indexOf(flight?.kind), m = menu = ui.modal(`<h2>${title}</h2>${extra}<div class="pause-stats">${statsHTML(k, t)}</div>
    <div class="col-buttons"><button class="primary big" data-a="restart">${words(flight?.kind).again}</button><button data-a="watch">Keep watching</button><button data-a="hangar">Back to hangar (repair)${net.active ? ' · leaves the game' : ''}</button></div>`, 'sticky');
    m.el.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => { const a = b.dataset.a; m.close(); if (a === 'restart') now('restart'); if (a === 'hangar') now('end'); }));
  });
  // ---- the race track's best laps, kept by vehicle: a list a lap (full, short, rallycross), { its name: s }. The game has them for its big screen, and the best of the one you're in
  let driven = ''; const lapsKept = () => { const L = LS.get('laps', []); return [0, 1, 2].map((k) => L[k] || {}); };
  const tellLaps = () => say('laps', lapsKept().flatMap((L, k) => [...Object.entries(L).sort((a, b) => a[1] - b[1]).slice(0, 10).map(([n, s]) => `${k}\t${s}\t${n}`), ...(L[driven] ? [`${k}\t${L[driven]}`] : [])]).join('\n'));
  link.on('run.lap', (which, s) => { const all = lapsKept(), L = all[which]; if (L && s > 0 && !(L[driven] <= s)) { L[driven] = Math.round(s * 1000) / 1000; LS.set('laps', all); } tellLaps(); });
  link.on('run.best', (s) => { const all = LS.get('best', {}); all[course] = s; LS.set('best', all); });

  // ---- 🐞 Report a problem: a picture of the screen and exactly where you are, sent (with a note) to the game's analytics as a 'bug_report' event. tools/analytics/reports.py fetches them, and puts the camera back
  // where it was to look again. (Nothing personal: the game's own picture and the place in the game.)
  function grab() {
    if (shot) return shot(); /* (the app's: it has the picture) */ if (!link.lends) return ''; const W = 960, H = Math.round((W * canvas.height) / Math.max(1, canvas.width)), c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').drawImage(canvas, 0, 0, W, H); return c.toDataURL('image/jpeg', 0.72);
  }
  link.on('run.shot', (a, b, c, text) => {
    const shot = grab(), where = JSON.parse(text); where.vehicle ??= where.plane; audio.silence();
    let kept = false; const done = (sent) => { m.close(); if (sent) hud.toast(kept || analytics.on ? 'Sent, thank you! 🐞' : 'Not sent: analytics is off (Settings)'); };
    const m = ui.modal(`<h2>🐞 Report a problem</h2>
    <img src="${shot}" alt="" style="width:100%;border-radius:8px;margin:4px 0 8px">
    <p style="margin:0 0 6px;opacity:.75">${esc(where.location)} · ${where.pos.map((v) => Math.round(v)).join(', ')}</p>
    <textarea id="bug-note" rows="3" style="width:100%;box-sizing:border-box" placeholder="What's wrong here? (optional)"></textarea>
    <div class="modal-actions"><button id="bug-cancel">Cancel</button><button id="bug-send" class="primary">Send</button></div>`, '', () => now('reported')); // (however it's closed: a tap outside too)
    m.el.querySelector('#bug-cancel').onclick = () => done(false);
    m.el.querySelector('#bug-send').onclick = (e) => { const note = m.el.querySelector('#bug-note').value.slice(0, 1000); e.target.disabled = true; report().then((box) => { const what = { ...where, note, ...box, screenshot: shot }; kept = !!reported?.(what); if (!kept) { analytics.capture('bug_report', what); analytics.flush(); } done(true); }); }; // (box: the black box's last two minutes, from the game)
    setTimeout(() => m.el.querySelector('#bug-note')?.focus(), 50);
  });
  link.on('run.record', (a, b, c, text) => {
    const i = text.indexOf('\n'), name = text.slice(0, i), o = JSON.parse(text.slice(i + 1)); if (name === 'flight_ready' && loadBar.stillest?.ms) { o.bar_still_ms = loadBar.stillest.ms; o.bar_still_at = loadBar.stillest.phase; } analytics.capture(name, o); if (name !== 'flight_ready') return;
    const ms = { load: o.load_ms, world: o.world_ms, setup: o.setup_ms, compile: o.compile_ms, frame: o.first_frame_ms, effects: o.effects_ms, settle: o.settle_ms }; if (Object.values(ms).every(Number.isFinite)) { const all = LS.get('startMs', {}); all[`${o.location}|${o.world}`] = ms; LS.set('startMs', all); } // (the next start's loading bar: loadBar.js)
  });
  link.on('run.tier', (n) => LS.set('autoQuality', { v: AUTO, tier: TIERS[n] }));

  // the settings and the window, as the game goes by them: before each crossing
  function tell(w, h, dpr, pace) {
    const T = link.set.run; if (!T) return; T.quality = settings.quality === 'auto' ? 0 : TIERS.indexOf(settings.quality) + 1; T.res = settings.resolution === 'full' ? -1 : { 0.5: 0.5, 0.75: 0.75, 1: 1 }[settings.resolution] ?? 0;
    T.pace = pace; T.metric = +(settings.units === 'metric'); T.touch = +touch(); T.dpr = dpr; T.w = w; T.h = h; T.edges = +(settings.smoothEdges !== false); T.far = +(settings.farCity !== false); T.cliff = settings.cliffDetail === 'auto' || settings.cliffDetail == null ? 0 : +settings.cliffDetail + 1;
  }
  // after it: what follows the numbers
  function draw() {
    const R = S(); if (!R) return; if (R.state === LOADING && flight && COUNTS[R.wait]) loadBar.text(COUNTS[R.wait](R));
    if (R.state === FLIGHT && flight) {
      if (R.warm && R.wait) loadBar.text(COUNTS[R.wait] ? COUNTS[R.wait](R) : R.wait === 9 ? `${SETTLING[9]} ${R.all ? `(${R.all - R.left} of ${R.all})` : ''}` : SETTLING[R.wait]);
      if (hudOn !== !!R.hud) { hudOn = !!R.hud; hud.show(hudOn); controls.showTouch(hudOn && touchOn()); } if (onFoot !== !!R.foot) { onFoot = !!R.foot; controls.setVehicle(...(onFoot ? ['walk'] : flight.vehicle)); document.body.classList.toggle('onfoot', onFoot); }
      controls.setExit([null, 'out', 'in', 'leap', 'bring'][R.exit], mine()); if (sky !== R.sky) { sky = R.sky; controls.setSky(sky); document.body.classList.toggle('insky', sky === 1 || sky === 2 || sky >= 4); } controls.setRepair(!!R.mend);
      if (dark !== !!R.black) { dark = !!R.black; let el = $('#blink'); if (!el) { el = document.createElement('div'); el.id = 'blink'; document.body.appendChild(el); } el.classList.toggle('on', dark); } // (a quick fade to black and back)
      const D = $('#debug'), d = R.dbg; if (R.debug) D.textContent = `α ${d[0].toFixed(1)}° g ${d[1].toFixed(2)} V ${d[2].toFixed(1)} m=${Math.round(d[3])} com=${[...d.slice(4, 7)].map((v) => v.toFixed(2))} w=${[...d.slice(7, 10)].map((v) => v.toFixed(2))}`; D.style.display = R.debug ? '' : 'none';
    }
    const el = document.getElementById('fps-meter'); if (el) { el.style.display = settings.showFps && R.state === FLIGHT ? '' : 'none'; if (settings.showFps) el.textContent = `${R.fps} fps · ${R.res}% res${R.lite ? ' · lite ' + R.lite : ''}`; }
  }
  return { tell, draw, hands, get flight() { return flight; }, get went() { return went; }, /* (went: what the flight was asked for with, { cfg, name: the vehicle's }) */ act: (n) => say('act', n), away: () => { if (S()?.state === FLIGHT && !S().why) { audio.silence(); now('away'); } }, pause: (on) => now('pause', +on),
    // a flight's words, as the player set it up; name: the vehicle's
    start(cfg, name) { went = { cfg, name }; course = `${cfg.location}:${name}`; now('start', LS.get('best', {})[course] ?? 0, JSON.stringify(cfg)); } };
}
export const AUTO = 1; // (what the device remembers of Auto's quality, { v, tier }: goes up when the qualities themselves change)
export const remembered = (r, first) => (r && r.v === AUTO && TIERS.includes(r.tier) ? r.tier : first);
