// Everything the game reads from assets/ and tex/, downloaded at launch before the hangar opens (#475 follow-up): the
// owner's call, "pre-download all chunks and assets on app launch, and show an accurate progress bar". A flight then never
// fetches mid-air, and the tablet spends no time on it then.
//  - What: assets/manifest.json (tools/manifest.py, made by the deploy): every file with its size, a hash of its bytes
//    and where it is in assets/packs/: the files (those that gain by it gzipped) concatenated into packs of ~8 MB, which is what's downloaded (one
//    request a file, ~12k, ran into GitHub Pages' rate limits). How they are fetched and kept: packs.js.
//  - Not all before the hangar opens: the packs the manifest calls later (New York's near ground and traffic, by pieces of the city)
//    come after it, on a thread of their own, nearest the player first (restLater); one the game wants before then comes at once.
//    Not on a local server (localhost, 127.*: the tests; no service worker there either) nor without a manifest: nothing
//    downloaded up front, the game fetches as it goes, as before.
//  - What's needed: a file not in its cache, or whose hash isn't the one downloaded last (a release changed it). The
//    hashes downloaded are kept in the assets cache (STATE), written as it goes, so a download cut short resumes.
//  - Where: the caches sw.js reads (same names, packs.js storeOf): assets/real/ in REAL, assets/hangar/ in HANGAR, the rest in ASSETS, all
//    kept across releases. sw.js serves these from the cache without asking the network again (they're kept current here).
//    Fetched with ?sky-dl=1: sw.js passes that straight to the network.
//  - Progress: the bytes of the packs as they arrive, over the sizes of the packs holding a needed file (a pack must
//    be exactly its manifest size, or it's tried again).
//  - Afterwards: files the manifest no longer lists are deleted from those caches (old chunk files: they'd pile up).
//  - A launch whose manifest is the last one downloaded in full (DONE, its text's hash), what comes later too, looks at nothing else.
// predownload(onProgress(done, total, packsDone, packsTotal)) -> { files, bytes, total, ms, failed, none, later: how many packs are still to come }
import { Packs, fetchLater } from './packs.js';
const PAR = 3; // (packs at once: a few dozen requests in all, ~8 MB each)
const DONE = 'skywright.downloaded'; // (localStorage: the key of the last manifest downloaded in full)
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const textKey = (t) => { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193); return (h >>> 0).toString(16) + ':' + t.length; };
let rest = null; // (what restLater has to do)

export async function predownload(onProgress = () => {}) {
  const t0 = performance.now(), out = { files: 0, bytes: 0, total: 0, ms: 0, failed: 0, none: false, later: 0 };
  if (typeof caches === 'undefined' || location.protocol === 'file:' || /^(localhost|127\.)/.test(location.hostname)) { out.none = true; return out; } // (a local server, the tests: no manifest there, as no service worker: main.js)
  let man, key; try { const r = await fetch('assets/manifest.json?sky-dl=1', { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status); const text = await r.text(); key = textKey(text.split(',"page":[')[0]); man = JSON.parse(text); } catch { out.none = true; return out; }
  if (lsGet(DONE) === key) { out.ms = Math.round(performance.now() - t0); return out; } // (this very manifest all downloaded already: nothing to look at, ~2.4 s of cache reads saved a launch)
  navigator.storage?.persist?.().catch(() => {}); // (a few hundred MB: not to be evicted when the device is short of space)
  const P = await new Packs(new URL('./', document.baseURI).href, man).open(), packs = P.due(false), total = packs.reduce((n, k) => n + man.packs[k][1], 0); out.total = total;
  let done = 0, nDone = 0, q = 0; onProgress(0, total, 0, packs.length);
  const one = async (k) => { const n = P.todo.get(k).length; try { await P.take(k, (b) => { done += b; onProgress(done, total, nDone, packs.length); }); out.files += n; nDone++; onProgress(done, total, nDone, packs.length); P.save(); } catch (e) { out.failed += n; console.warn('[predownload]', man.packs[k][0], e?.message || e); } };
  await Promise.all(Array.from({ length: Math.min(PAR, packs.length) }, async () => { while (q < packs.length) await one(packs[q++]); }));
  out.bytes = done; await P.tidy(); await P.saving; await P.save(); out.later = P.due(true).length;
  const whole = () => { if (!out.failed) lsSet(DONE, key); }; if (out.later) rest = () => fetchLater(out.later, whole); else whole(); // (all in: the next launch with this manifest only fetches it)
  out.ms = Math.round(performance.now() - t0);
  return out;
}
// what was not waited for, from now on (main.js, once the hangar stands)
export function restLater() { rest?.(); rest = null; }
