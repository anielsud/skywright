// Which build this is, updating to a newer one (and reloading for a setting that needs it), and the What's new window.
import { VERSION, COMMIT, BUILT } from '../version.js';
import { changesSince, newer } from '../changelog.js';
import { $, ui } from './ui.js';
import { appUpdate } from './appUpdate.js';

// restartWanted(): a setting that's fixed for the session is another than the game goes by; returningPlayer: had something stored before this launch; state(): 'hangar', 'flight', ...
export function updates({ hangar, LS, settings, audio, net, restartWanted, returningPlayer, state }) {
  function buildInfo() {
    const when = BUILT ? new Date(BUILT).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'local dev build';
    return `Skywright ${VERSION} · build ${COMMIT} · ${when}`;
  }
  // ---------- updates ----------
  // The deployed src/version.js is the source of truth: poll it (a ~200-byte no-store fetch) and when its COMMIT differs
  // from the one we're running, wipe the offline cache and reload. Relying on the browser's service-worker update alone
  // was unreliable: it only checks on load / every 10 min / on refocus, and its all-or-nothing precache can fail on flaky wifi.
  let updatePending = false, lastInput = 0, settingsRestart = false; // (settingsRestart: Smooth edges or Background threads changed in flight: reload when it ends)
  // Smooth edges (the canvas's MSAA) and Background threads (the stream pool) are fixed for the session: a change reloads,
  // at once in the hangar, when the flight ends from the pause menu
  function restartForSettings(what) {
    settingsRestart = restartWanted(); if (!settingsRestart) return;
    if (state() === 'hangar') { ui.hint(`Restarting to change ${what}…`); setTimeout(() => location.reload(), 800); } else ui.hint(`${what[0].toUpperCase() + what.slice(1)} changes when this flight ends`);
  }
  for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(ev, () => { lastInput = performance.now(); }, { capture: true, passive: true });
  async function liveCommit() {
    const txt = await (await fetch(`src/version.js?t=${Date.now()}`, { cache: 'no-store' })).text();
    return (txt.match(/COMMIT = '([^']+)'/) || [])[1] || null;
  }
  async function reloadFresh() {
    if (window.caches) for (const k of await caches.keys()) await caches.delete(k); // scripts then come from the network
    location.reload();
  }
  const busy = () => $('#modal-root').style.display === 'block' || performance.now() - lastInput < 4000 || hangar.placing || net.active; // don't drop a multiplayer room either
  const theApp = appUpdate({ state, busy });
  // Called when the hangar is idle: no modal open and no touches for a few seconds, so nobody gets yanked mid-drag.
  function applyUpdateWhenIdle() {
    if (state() !== 'hangar') { updatePending = true; return; } // flights reload when they end
    if (busy()) { setTimeout(applyUpdateWhenIdle, 2000); return; }
    if (isoOnly) { setTimeout(() => location.reload(), 300); return; } // (only for cross-origin isolation: the same version, the caches kept)
    ui.hint('Updating to the latest version…'); setTimeout(reloadFresh, 800);
  }
  // Not cross-origin isolated, but the service worker now in control would make it so (an update's new sw.js took over
  // after this page had loaded, as on the tablet the first time: the update's reload came before it did): reloaded at
  // the same moments as an update, keeping the caches (index.html; #404)
  // (once: some never are, whatever the headers, as Android's web view in the app: that one reloaded for ever)
  let isoOnly = false, isoAsked = false;
  const reloadedForIso = () => { try { return sessionStorage.getItem('coiReload') === '1'; } catch { return true; } }; // (no storage to remember it in: not at all)
  async function isoCheck() {
    if (globalThis.crossOriginIsolated || isoAsked || !navigator.serviceWorker?.controller || reloadedForIso()) return;
    const r = await fetch('sw.js?iso', { cache: 'no-store' }).catch(() => null); // (answered by the service worker: its headers say whether it isolates)
    if (!r?.headers.get('cross-origin-embedder-policy') || globalThis.crossOriginIsolated || isoAsked) return;
    isoAsked = true; if (!updatePending) { isoOnly = true; sessionStorage.setItem('coiReload', '1'); /* (index.html's: reloaded for this already) */ } applyUpdateWhenIdle();
  }
  let checking = false;
  async function autoCheckUpdate() {
    if (document.hidden) theApp.left(!hangar.placing && !net.active); else theApp.poll();
    isoCheck();
    if (checking || COMMIT === 'dev' || document.hidden || !navigator.onLine) return;
    checking = true;
    try {
      const live = await liveCommit();
      if (!live || live === 'dev' || live === COMMIT) return;
      // loop guard: if a reload didn't bring in this build (CDN still propagating), try it at most once a minute
      const tried = JSON.parse(sessionStorage.getItem('skywright.updTried') || 'null');
      if (tried && tried.live === live && Date.now() - tried.t < 60000) return;
      sessionStorage.setItem('skywright.updTried', JSON.stringify({ live, t: Date.now() }));
      isoOnly = false; applyUpdateWhenIdle();
    } catch { /* offline or server hiccup: next poll */ } finally { checking = false; }
  }
  // Settings button: same check, with feedback, and it reloads even on a dev build.
  async function updateNow(status) {
    status.textContent = 'Checking…';
    try {
      const live = await liveCommit();
      if (live && live === COMMIT && COMMIT !== 'dev') { status.textContent = (await theApp.now()) ?? 'You have the latest version ✓'; return; }
      status.textContent = live && live !== 'dev' ? `Updating to build ${live}…` : 'Reloading…';
      setTimeout(reloadFresh, 400);
    } catch (e) { status.textContent = 'Couldn’t reach the server. Are you online?'; }
  }
  // ---------- what's new ----------
  // After an update brings in a higher VERSION, list what changed since the version this player last saw.
  function whatsNewModal(entries, title = 'What’s new ✨') {
    const MAX = 10, shown = entries.slice(0, MAX);
    const m = ui.modal(`<h2>${title}</h2>
    <div class="whats-new">${shown.map((e, i) => `<section${i ? '' : ' class="latest"'}>
        <h4>Version ${e.v}</h4><ul>${e.items.map((t) => `<li>${t}</li>`).join('')}</ul></section>`).join('')}
    ${entries.length > MAX ? `<p class="more">…and ${entries.length - MAX} more updates before that.</p>` : ''}</div>
    <div class="modal-foot"><button data-close class="primary">Let’s fly!</button></div>`);
    m.el.querySelector('[data-close]').addEventListener('click', () => audio.play('click'));
  }
  function maybeShowWhatsNew() {
    // 1.11.0 is the last release before this popup existed, so a player with saved stuff but no record has seen at least that.
    // A brand-new player starts at the current version with no popup.
    const LEGACY_SEEN = '1.11.0';
    let seen = LS.get('seenVersion', null) || (returningPlayer ? LEGACY_SEEN : VERSION);
    // One-time repair: 1.13–1.17 showed pre-popup players only the newest release, so they never heard about
    // helicopters (1.12). Rewind them once so they get the full list.
    if (!LS.get('seenRepair1', false)) { if (newer(seen, LEGACY_SEEN) && !newer(seen, '1.17.0')) seen = LEGACY_SEEN; LS.set('seenRepair1', true); }
    LS.set('seenVersion', VERSION);
    if (!newer(VERSION, seen)) return;
    const entries = changesSince(seen, VERSION);
    if (!entries.length) return;
    // let the splash fade first, and don't cover another modal or a flight
    setTimeout(() => { if (state() === 'hangar' && $('#modal-root').style.display !== 'block') whatsNewModal(entries); }, 1200);
  }
  return { buildInfo, restartWanted, restartForSettings, reloadFresh, autoCheckUpdate, updateNow, whatsNewModal, maybeShowWhatsNew,
    get updatePending() { return updatePending; }, get isoOnly() { return isoOnly; }, get settingsRestart() { return settingsRestart; } };
}
