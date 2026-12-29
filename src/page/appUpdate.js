// The Android app's own updates (tools/native/app/Update.java fetches and checks them): when to offer one that has come. The page and the places update by themselves (updates.js); an app closes to be replaced.
// state(): 'hangar', 'flight', ..; busy(): the player is at something in the hangar; app(): the bridge, null in a browser
export function appUpdate({ state, busy, app = () => globalThis.copied }) {
  const has = () => typeof app()?.update === 'function'; let waits = false;
  // every minute: Java looks at most every ten. Ready: Android asks, once the player is in the hangar with their hands off it
  function poll() {
    if (!has() || waits || app().update(false) !== 'ready' || state() !== 'hangar') return;
    if (busy()) { waits = true; setTimeout(() => { waits = false; poll(); }, 2000); return; }
    app().install();
  }
  // the app was left (its page is hidden): from the hangar, it may be replaced meanwhile. calm(): nothing there would be lost
  const left = (calm) => { if (has() && state() === 'hangar' && calm) app().left(); };
  // Settings' button -> what to say, or null: none newer
  async function now(wait = (ms) => new Promise((r) => setTimeout(r, ms))) {
    if (!has()) return null; let s = app().update(true); for (let k = 0; k < 40 && s === 'looking'; k++) { await wait(500); s = app().update(false); }
    if (s === 'fetching') return 'A new version of the app is downloading. You’ll be asked when it’s ready.';
    if (s === 'ready' || s === 'later') { if (state() !== 'hangar') return 'A new version of the app is ready. You’ll be asked in the hangar.'; app().install(); return 'A new version of the app is ready…'; }
    return s === 'looking' ? 'Couldn’t check for a new app. Are you online?' : null;
  }
  return { poll, left, now };
}
