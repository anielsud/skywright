// As it was before kern/run.h (the page's side now: src/page/flightPage.js). Over a flight: the 🐞 report, the pause menu and the end screen.
import * as THREE from 'three';
import { words } from '../../../src/vehicleKind.js';
import { $, esc, ui } from '../../../src/page/ui.js';

// flight(): the flight there is now, or null; state(): 'hangar', 'flight', ...
export function endings({ settings, analytics, audio, bbox, hud, controls, rig, flightCam, renderer, net, qualityTier, state, flight, startFlight, endFlight, settingsModal, helpModal }) {
  // ---- 🐞 Report a problem: a picture of the screen and exactly where you are, sent (with a note) to the game's
  // analytics as a 'bug_report' event. tools/analytics/reports.py fetches them, and puts the camera back where it was to
  // look again. (Nothing personal: the game's own picture and the place in the game.)
  function grabShot() {
    const src = renderer.domElement, W = 960, H = Math.round((W * src.height) / Math.max(1, src.width)), c = document.createElement('canvas');
    c.width = W; c.height = H; c.getContext('2d').drawImage(src, 0, 0, W, H);
    return c.toDataURL('image/jpeg', 0.72);
  }
  function report(shot) {
    const ac = flight().ac, cam = flightCam, d = new THREE.Vector3(); cam.getWorldDirection(d);
    const r2 = (v) => Math.round(v * 100) / 100, where = {
      ...flight().track, vehicle: flight().track?.plane,
      pos: [r2(ac.x.x), r2(ac.x.y), r2(ac.x.z)], quat: [ac.q.x, ac.q.y, ac.q.z, ac.q.w].map((v) => Math.round(v * 1e4) / 1e4),
      cam: [r2(cam.position.x), r2(cam.position.y), r2(cam.position.z)], look: [d.x, d.y, d.z].map((v) => Math.round(v * 1e4) / 1e4), fov: cam.fov, cam_mode: rig.mode,
      quality: settings.quality, tier: qualityTier(), time_of_day: flight().world?.time ?? flight().cfg?.time, weather: flight().cfg?.weather, flight_s: Math.round(flight().t || 0),
    };
    const done = (sent) => { m.close(); if (sent) hud.toast(analytics.on ? 'Sent, thank you! 🐞' : 'Not sent: analytics is off (Settings)'); };
    const m = ui.modal(`<h2>🐞 Report a problem</h2>
    <img src="${shot}" alt="" style="width:100%;border-radius:8px;margin:4px 0 8px">
    <p style="margin:0 0 6px;opacity:.75">${esc(where.location)} · ${where.pos.map((v) => Math.round(v)).join(', ')}</p>
    <textarea id="bug-note" rows="3" style="width:100%;box-sizing:border-box" placeholder="What's wrong here? (optional)"></textarea>
    <div class="modal-actions"><button id="bug-cancel">Cancel</button><button id="bug-send" class="primary">Send</button></div>`, '', () => { if (!flight()) return; flight().reporting = false; flight().paused = flight().wasPaused; }); // (however it's closed: a tap outside too)
    m.el.querySelector('#bug-cancel').onclick = () => done(false);
    m.el.querySelector('#bug-send').onclick = (e) => { const note = m.el.querySelector('#bug-note').value.slice(0, 1000); e.target.disabled = true; bbox.report().then((box) => { analytics.capture('bug_report', { ...where, note, ...box, screenshot: shot }); analytics.flush(); done(true); }); }; // (box: the black box's last two minutes, from the game)
    setTimeout(() => m.el.querySelector('#bug-note')?.focus(), 50);
  }
  function togglePause(force) {
    if (!flight()) return;
    flight().paused = force ?? !flight().paused;
    if (flight().paused) {
      audio.silence();
      const m = ui.modal(`<h2>Paused</h2>${net.pauseHTML()}
      <div class="pause-stats">${statsHTML(flight().ac)}</div>
      <div class="col-buttons"><button class="primary big" data-a="resume">Resume</button><button data-a="restart">${net.active ? 'Respawn' : words(flight().kind).restart}</button><button data-a="calib" ${settings.controlMode !== 'tilt' ? 'hidden' : ''}>Re-centre tilt</button><button data-a="settings">Settings</button><button data-a="help">Controls help</button><button data-a="hangar" class="danger">Back to hangar${net.active ? ' (leave game)' : ''}</button></div>`, 'sticky');
      m.el.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
        const a = b.dataset.a; m.close();
        if (a === 'resume') flight().paused = false;
        if (a === 'restart') restartFlight();
        if (a === 'hangar') endFlight();
        if (a === 'calib') { controls.calibrate(); flight().paused = false; }
        // (closing Settings or Help flies on: they used to leave the flight paused with no menu up)
        const back = () => { if (flight() && state() === 'flight' && !$('#modal-root').children.length) flight().paused = false; };
        if (a === 'settings') { flight().paused = true; settingsModal(back); }
        if (a === 'help') { flight().paused = true; helpModal(back); }
      }));
    } else { const r = $('#modal-root'); r.innerHTML = ''; r.style.display = 'none'; }
  }
  function restartFlight() { const c = flight().cfg; endFlight(true); startFlight(c); }
  function statsHTML(ac, W = words(flight()?.kind)) {
    const U = settings.units === 'metric' ? { s: 3.6, su: 'km/h', a: 1, au: 'm' } : ac.isCar || ac.isBoat ? { s: 2.237, su: 'mph', a: 3.28, au: 'ft' } : { s: 1.944, su: 'kt', a: 3.28, au: 'ft' };
    const t = ac.stats;
    return `<div class="stat-grid">
    <div><label>${W.time}</label><b>${Math.floor(t.time / 60)}:${String(Math.floor(t.time % 60)).padStart(2, '0')}</b></div>
    <div><label>Top speed</label><b>${Math.round(t.maxSpeed * U.s)} ${U.su}</b></div>
    <div><label>Highest</label><b>${Math.round(t.maxAlt * U.a).toLocaleString()} ${U.au}</b></div>
    <div><label>Max G</label><b>${t.maxG.toFixed(1)}</b></div>
    <div><label>${W.landings}</label><b>${t.landings}</b></div>
    <div><label>Softest landing</label><b>${t.bestLanding === null ? '—' : t.bestLanding.toFixed(1) + ' m/s'}</b></div>
    <div><label>Distance</label><b>${(t.distance / 1000).toFixed(1)} km</b></div>
    <div><label>Parts lost</label><b>${t.partsLost}</b></div>${t.maxMach >= 0.8 ? `
      <div><label>Top Mach</label><b>${t.maxMach.toFixed(2)}</b></div>` : ''}</div>`;
  }
  function showEnd(title, extra = '') {
    bbox.log('end', title);
    if (!flight() || flight().shownEnd) return;
    flight().shownEnd = true; flight().endTitle = title;
    flight().outcome = /Kaboom/.test(title) ? 'destroyed' : /Splash/.test(title) ? 'splashdown' : /Course/.test(title) ? 'race_done' : /Landing score/.test(title) ? 'landing_done' : 'crashed';
    const m = ui.modal(`<h2>${title}</h2>${extra}<div class="pause-stats">${statsHTML(flight().ac)}</div>
    <div class="col-buttons"><button class="primary big" data-a="restart">${words(flight().kind).again}</button><button data-a="watch">Keep watching</button><button data-a="hangar">Back to hangar (repair)${net.active ? ' · leaves the game' : ''}</button></div>`, 'sticky');
    m.el.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
      const a = b.dataset.a; m.close();
      if (a === 'restart') restartFlight();
      if (a === 'hangar') endFlight();
    }));
  }
  return { grabShot, report, togglePause, restartFlight, showEnd };
}
