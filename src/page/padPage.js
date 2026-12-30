// Settings' part about game controllers: the one in use, what each of its buttons and sticks does, and choosing others (../padMap.js; kept in the settings under the controller's name).
import { DOES, chosen, layoutOf, named, pads, table } from '../padMap.js';

export const padHtml = () => '<label class="lbl">Game controller</label><div class="pads"></div>';
// save(): the settings are to be kept
export function padPage(root, { settings, controls, save }) {
  const box = root.querySelector('.pads'); let seen = '', asked = -1, rest = null, until = 0, open = false;
  const esc = (t) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`), short = (id) => id.replace(/\s*\((STANDARD GAMEPAD|Vendor|.*Vendor:).*$/i, '').slice(0, 40) || 'Controller';
  const keep = (id, L) => { settings.pads = { ...settings.pads, [id]: L }; save(); controls.layout(id); };
  const ask = (k) => { asked = k; rest = null; until = performance.now() + 8000; controls.choosing = k >= 0; seen = ''; };
  function draw(q) {
    if (!q) { box.innerHTML = '<p class="version" style="margin:6px 0 4px;text-align:left">None found yet. Connect one, then press any button on it. Xbox controllers work as they are; on any other, choose here what its buttons do.</p>'; return; }
    const L = layoutOf(settings, q.id), by = table(L), own = Object.keys(L.by).length > 0;
    box.innerHTML = `<p class="version" style="margin:6px 0 4px;text-align:left">${esc(short(q.id))}</p>
      <details${open ? ' open' : ''}><summary>What its buttons do</summary><div class="pad-map">${DOES.map(([, says], k) => `<span>${says}</span><button data-pad="${k}" class="${asked === k ? 'on' : ''}">${asked === k ? 'Press it now…' : named(by[k], q.known)}</button>`).join('')}</div>
      <button data-pad-first${own ? '' : ' disabled'}>Back to how it was</button></details>
      <label class="check"><input type="checkbox" data-pad-over ${L.over ? 'checked' : ''}> Look up and down the other way</label>
      <label class="check"><input type="checkbox" data-pad-rumble ${settings.rumble !== false ? 'checked' : ''}> Rumble</label>
      <div class="mixer"><label>Dead zone</label><input type="range" min="0.04" max="0.4" step="0.02" value="${L.dead}" data-pad-dead><b>${Math.round(L.dead * 100)}</b></div>`;
    box.querySelector('details').addEventListener('toggle', (e) => { open = e.target.open; if (!open && asked >= 0) ask(-1); });
    box.querySelectorAll('[data-pad]').forEach((b) => b.addEventListener('click', () => ask(asked === +b.dataset.pad ? -1 : +b.dataset.pad)));
    box.querySelector('[data-pad-first]').addEventListener('click', () => { keep(q.id, { ...L, by: {} }); ask(-1); });
    box.querySelector('[data-pad-over]').addEventListener('change', (e) => keep(q.id, { ...layoutOf(settings, q.id), over: e.target.checked }));
    box.querySelector('[data-pad-rumble]').addEventListener('change', (e) => { settings.rumble = e.target.checked; save(); });
    box.querySelector('[data-pad-dead]').addEventListener('input', (e) => { e.target.nextElementSibling.textContent = Math.round(e.target.value * 100); keep(q.id, { ...layoutOf(settings, q.id), dead: +e.target.value }); });
  }
  // as long as the window is open: a controller connected or changed for another, and the button that was asked for
  (function look() {
    if (!box.isConnected) { controls.choosing = false; return; } requestAnimationFrame(look);
    const q = pads.read();
    if (asked >= 0 && (!q || performance.now() > until)) ask(-1);
    else if (asked >= 0) {
      if (!rest || rest.id !== q.id) rest = { id: q.id, v: q.v }; const by = chosen(rest.v, q.v);
      if (by != null) { const L = layoutOf(settings, q.id); keep(q.id, { ...L, by: { ...L.by, [DOES[asked][0]]: by } }); ask(-1); }
      else rest.v = rest.v.map((r, i) => (Math.abs(q.v[i]) < Math.abs(r) && Math.abs(r) < 0.95 ? q.v[i] : r)); /* (one that was held as it was asked for: let go first) */
    }
    const s = `${q?.id}|${asked}`; if (s !== seen) { seen = s; draw(q); }
  })();
}
