// The Android app offered on the loading screen, to a browser it could be installed from. index.html loads this by itself, before the game's
// code, so that it's there while everything downloads.
export const ANDROID_APP = 'https://github.com/anielsud/skywright/releases/download/android/Skywright.apk'; // (always the newest)
const NEEDS = 13; // (the app's minSdkVersion 33: tools/native/app/real/AndroidManifest.xml)
let told = 0; // the Android version Chrome gives when asked; its user agent says 10 on every newer one. 0: not said (yet), as on a tablet that asks for desktop sites
const asking = globalThis.navigator?.userAgentData?.platform === 'Android' ? navigator.userAgentData.getHighEntropyValues(['platformVersion']).then((v) => { told = parseInt(v.platformVersion, 10) || 0; }, () => {}) : null;
/** The Android version, 0 when it can't be known */
export function androidVersion(ua, asked = told) { return asked || (/Android 10; K\)/.test(ua) ? 0 : +(/Android (\d+)/.exec(ua) || [])[1] || 0); }
// Chrome on big tablets asks for desktop sites and then calls itself Linux: there a touch screen as the main pointer tells. The app's own web view has
// SkywrightApp/ in its name. (a device known to be too old isn't offered it; one that doesn't say is, and the offer says what it needs)
export function androidBrowser(nav = navigator, coarse = () => matchMedia('(pointer: coarse)').matches, asked = told) {
  const ua = nav.userAgent, v = androidVersion(ua, asked);
  return !/SkywrightApp\//.test(ua) && (/Android/.test(ua) || (/X11; Linux/.test(ua) && nav.maxTouchPoints > 0 && coarse())) && (!v || v >= NEEDS);
}

const STEPS = 'When it’s downloaded, open <b>Skywright.apk</b> and tap <b>Install</b>.<br>If Android asks, allow your browser to install apps.', GOT = 'skywright.appGot'; // (GOT: this visit has asked for it; a first visit's page loads twice, index.html)
async function offer() {
  await asking; const splash = document.querySelector('#splash'); if (!splash || !androidBrowser() || !navigator.onLine) return;
  const el = document.createElement('div'); el.className = 'app-offer';
  const steps = () => { el.innerHTML = `<div>${STEPS}</div>`; };
  let got = false; try { got = !!sessionStorage.getItem(GOT); } catch { /* storage unavailable */ }
  if (got) steps();
  else {
    el.innerHTML = `<a href="${ANDROID_APP}">Get the Android app</a><div>Full screen, works offline, updates itself. Android ${NEEDS} or newer.<br>Vehicles saved in this browser stay here.</div>`;
    // (the file is sent as an attachment: the page stays, and goes on loading)
    el.querySelector('a').addEventListener('click', () => { try { sessionStorage.setItem(GOT, '1'); } catch { /* storage unavailable */ } setTimeout(steps, 0); });
  }
  splash.append(el);
}
if (globalThis.document) offer();
