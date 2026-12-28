// Which build this is, updating to a newer one (and reloading for a setting that needs it), and the What's new window.
import { VERSION, COMMIT, BUILT } from '../version.js';
import { changesSince, newer } from '../changelog.js';
import { $, ui } from './ui.js';

// The Android app, always the newest one, and whether this is a browser it could be installed from. Chrome on big tablets asks for
// desktop sites and then calls itself Linux: there a touch screen as the main pointer tells. The app's own web view has SkywrightApp/ in its name.
export const ANDROID_APP = 'https://github.com/anielsud/skywright/releases/download/android/Skywright.apk';
const NEEDS = 13; // (the app's minSdkVersion 33: tools/native/app/real/AndroidManifest.xml)
let told = 0; // the Android version Chrome gives when asked; its user agent says 10 on every newer one. 0: not said (yet), as on a tablet that asks for desktop sites
if (globalThis.navigator?.userAgentData?.platform === 'Android') navigator.userAgentData.getHighEntropyValues(['platformVersion']).then((v) => { told = parseInt(v.platformVersion, 10) || 0; }, () => {});
/** The Android version, 0 when it can't be known */
export function androidVersion(ua, asked = told) { return asked || (/Android 10; K\)/.test(ua) ? 0 : +(/Android (\d+)/.exec(ua) || [])[1] || 0); }
// (a device known to be too old isn't offered it; one that doesn't say is, and the offer says what it needs)
export function androidBrowser(nav = navigator, coarse = () => matchMedia('(pointer: coarse)').matches, asked = told) {
  const ua = nav.userAgent, v = androidVersion(ua, asked);
  return !/SkywrightApp\//.test(ua) && (/Android/.test(ua) || (/X11; Linux/.test(ua) && nav.maxTouchPoints > 0 && coarse())) && (!v || v >= NEEDS);
}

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
  // Called when the hangar is idle: no modal open and no touches for a few seconds, so nobody gets yanked mid-drag.
  function applyUpdateWhenIdle() {
    if (state() !== 'hangar') { updatePending = true; return; } // flights reload when they end
    const busy = $('#modal-root').style.display === 'block' || performance.now() - lastInput < 4000 || hangar.placing || net.active; // don't drop a multiplayer room either
    if (busy) { setTimeout(applyUpdateWhenIdle, 2000); return; }
    if (isoOnly) { setTimeout(() => location.reload(), 300); return; } // (only for cross-origin isolation: the same version, the caches kept)
    ui.hint('Updating to the latest version…'); setTimeout(reloadFresh, 800);
  }
  // Not cross-origin isolated, but the service worker now in control would make it so (an update's new sw.js took over
  // after this page had loaded, as on the tablet the first time: the update's reload came before it did): reloaded at
  // the same moments as an update, keeping the caches (index.html; #404)
  let isoOnly = false, isoAsked = false;
  async function isoCheck() {
    if (globalThis.crossOriginIsolated || isoAsked || !navigator.serviceWorker?.controller) return;
    const r = await fetch('sw.js?iso', { cache: 'no-store' }).catch(() => null); // (answered by the service worker: its headers say whether it isolates)
    if (!r?.headers.get('cross-origin-embedder-policy') || globalThis.crossOriginIsolated || isoAsked) return;
    isoAsked = true; if (!updatePending) isoOnly = true; applyUpdateWhenIdle();
  }
  let checking = false;
  async function autoCheckUpdate() {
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
      if (live && live === COMMIT && COMMIT !== 'dev') { status.textContent = 'You have the latest version ✓'; return; }
      status.textContent = live && live !== 'dev' ? `Updating to build ${live}…` : 'Reloading…';
      setTimeout(reloadFresh, 400);
    } catch (e) { status.textContent = 'Couldn’t reach the server. Are you online?'; }
  }
  // ---------- what's new ----------
  // After an update brings in a higher VERSION, list what changed since the version this player last saw.
  function whatsNewModal(entries, title = 'What’s new ✨', onClose = null) {
    const MAX = 10, shown = entries.slice(0, MAX);
    const m = ui.modal(`<h2>${title}</h2>
    <div class="whats-new">${shown.map((e, i) => `<section${i ? '' : ' class="latest"'}>
        <h4>Version ${e.v}</h4><ul>${e.items.map((t) => `<li>${t}</li>`).join('')}</ul></section>`).join('')}
    ${entries.length > MAX ? `<p class="more">…and ${entries.length - MAX} more updates before that.</p>` : ''}</div>
    <div class="modal-foot"><button data-close class="primary">Let’s fly!</button></div>`, '', onClose);
    m.el.querySelector('[data-close]').addEventListener('click', () => audio.play('click'));
  }
  // What a launch has to say, one window after the other: what's new, then the Android app
  function launchWindows() {
    const entries = unseenChanges();
    // let the splash fade first, and don't cover another modal or a flight
    setTimeout(() => { if (state() !== 'hangar' || $('#modal-root').style.display === 'block') return; if (entries.length) whatsNewModal(entries, undefined, offerApp); else offerApp(); }, 1200);
  }
  // In a browser on Android: the app, once a visit (a reload for an update is the same visit), till the player says not to ask again
  function offerApp() {
    if (!androidBrowser() || !navigator.onLine || LS.get('noAppOffer', false) || sessionStorage.getItem('skywright.appOffered')) return;
    sessionStorage.setItem('skywright.appOffered', '1');
    const m = ui.modal(`<img src="icon.svg" alt="" width="88" height="88">
    <h2>Get the Skywright app</h2>
    <p>Skywright is now an Android app: full screen, works offline, and keeps itself up to date.</p>
    <p class="more">Vehicles you saved in this browser stay here. To take one along, use its share code. The app needs Android ${NEEDS} or newer.</p>
    <div class="modal-foot"><button data-never>Don’t ask again</button><button data-close>Not now</button><button data-get class="primary">Download</button></div>`, 'app-offer');
    m.el.querySelector('[data-never]').addEventListener('click', () => { LS.set('noAppOffer', true); m.close(); });
    m.el.querySelector('[data-get]').addEventListener('click', () => {
      location.href = ANDROID_APP; // (sent as an attachment: the page stays)
      m.el.innerHTML = `<h2>Downloading…</h2>
    <ol><li>When it’s done, open <b>Skywright.apk</b> from the download message or your Downloads.</li>
    <li>If Android asks, allow your browser to install apps.</li><li>Tap <b>Install</b>, then open Skywright.</li></ol>
    <div class="modal-foot"><button data-close class="primary">OK</button></div>`;
      m.el.querySelector('[data-close]').addEventListener('click', m.close);
    });
  }
  // the changes since the version this player last saw; from now on this one is it
  function unseenChanges() {
    // 1.11.0 is the last release before this popup existed, so a player with saved stuff but no record has seen at least that.
    // A brand-new player starts at the current version with no popup.
    const LEGACY_SEEN = '1.11.0';
    let seen = LS.get('seenVersion', null) || (returningPlayer ? LEGACY_SEEN : VERSION);
    // One-time repair: 1.13–1.17 showed pre-popup players only the newest release, so they never heard about
    // helicopters (1.12). Rewind them once so they get the full list.
    if (!LS.get('seenRepair1', false)) { if (newer(seen, LEGACY_SEEN) && !newer(seen, '1.17.0')) seen = LEGACY_SEEN; LS.set('seenRepair1', true); }
    LS.set('seenVersion', VERSION);
    return newer(VERSION, seen) ? changesSince(seen, VERSION) : [];
  }
  return { buildInfo, restartWanted, restartForSettings, reloadFresh, autoCheckUpdate, updateNow, whatsNewModal, launchWindows,
    get updatePending() { return updatePending; }, get isoOnly() { return isoOnly; }, get settingsRestart() { return settingsRestart; } };
}
