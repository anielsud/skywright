// Which renderer a start uses (#642): a pure rule, no browser, no three (tools/test/rendererchoice.js tests it; mode.js
// applies it as the game loads).
//  - A saved explicit choice ('new' or 'classic', Settings > Developer > Renderer) is respected. Unset is not a choice:
//    before the default was New at Low, 'classic' was simply what an untouched game ran, and nothing was written for it.
//  - Unset ("Automatic"): New when the quality tier in effect at start-up is Low, Classic otherwise. The tier is known
//    here without waiting for anything: Low is only ever a saved choice (Auto resolves by a device rule, main.js
//    autoTier: Medium on touch screens, High on desktops, never Low), and a settings record older than v 2 is moved
//    onto Auto by main.js, so its saved quality does not count. A first-ever launch (nothing saved) is Auto: Classic.
//  - Automatic only: after FAIL_LIMIT launches in a row in which the core did not start or died, Classic until the game's
//    version changes (a fixed core ships with a new version); fails = { n, ver, skip }.
//  - skip: the rest of the browser tab's session after a core died is Classic whatever was chosen (the page restarts itself
//    into Classic; mode.js keeps the flag in sessionStorage, so the next launch of the game tries New again).
// A change of quality in play never changes the renderer: the choice is made once, as the page loads.
export const FAIL_LIMIT = 2;
export const explicitOf = (v) => (v === 'new' || v === 'classic' ? v : null);
export function lowAtStart(saved) { return saved?.quality === 'low' && (saved.v || 1) >= 2; }
export function chooseRenderer(saved, fails, version) {
  const s = saved || {}, f = fails || {}, ex = explicitOf(s.renderer);
  if (f.skip) return { renderer: 'classic', auto: !ex, reason: 'fell back after the core stopped' };
  if (ex) return { renderer: ex, auto: false, reason: 'chosen' };
  if (f.ver === version && (f.n || 0) >= FAIL_LIMIT) return { renderer: 'classic', auto: true, reason: `New did not start on the last ${f.n} launches` };
  if (lowAtStart(s)) return { renderer: 'new', auto: true, reason: 'Low quality' };
  return { renderer: 'classic', auto: true, reason: 'quality above Low' };
}
