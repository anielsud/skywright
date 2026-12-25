// What a finger on the page needs: no long-press menus, and the grab handles that scroll the hangar's side panels.
import { clamp } from '../noise.js';
import { $ } from './ui.js';

export function touchAndScroll(canvas) {
  // Long-presses on a tablet must never open the browser's context menu or start a text selection:
  // both cancel the touch and leave the controls stuck.
  // Only real text boxes keep the menu (for paste). Sliders are <input> too, but on Android a long-press on one
  // opened the browser's own menu, so they are covered like everything else.
  const TEXT_INPUT = 'textarea, input:not([type]), input[type=text], input[type=search], input[type=url], input[type=number]';
  const notText = (e) => !(e.target.closest && e.target.closest(TEXT_INPUT));
  for (const t of [window, document]) {
    t.addEventListener('contextmenu', (e) => { if (notText(e)) { e.preventDefault(); e.stopPropagation(); } }, { capture: true });
    t.addEventListener('selectstart', (e) => { if (notText(e)) e.preventDefault(); }, { capture: true });
  }
  window.oncontextmenu = (e) => !notText(e) || false;
  // Stop the long-press gesture itself on the 3D view and the flight controls (Chrome/Android shows its menu
  // from the touch, not only via the contextmenu event). Pointer events still arrive, so nothing else changes.
  const noTouchDefault = (el) => el.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  noTouchDefault(canvas); noTouchDefault(document.getElementById('touch-root'));
  // Scroll rails: a big grab handle beside each side panel, so a finger can scroll the panel without landing on
  // (and nudging) a control. Drag the thumb, or touch anywhere on the rail to jump there.
  function scrollRail(scroller, rail) {
    const thumb = rail.firstElementChild;
    const sync = () => {
      const h = scroller.clientHeight, H = scroller.scrollHeight, track = rail.clientHeight;
      const over = H > h + 2; rail.classList.toggle('idle', !over);
      const th = over ? Math.max(56, track * h / H) : track;
      thumb.style.height = th + 'px';
      thumb.style.transform = `translateY(${over ? (track - th) * scroller.scrollTop / (H - h) : 0}px)`;
    };
    let grab = null;
    const to = (y) => {
      const r = rail.getBoundingClientRect(), th = thumb.offsetHeight, H = scroller.scrollHeight - scroller.clientHeight;
      scroller.scrollTop = clamp((y - r.top - grab) / Math.max(1, r.height - th), 0, 1) * H;
    };
    rail.addEventListener('pointerdown', (e) => {
      e.preventDefault(); rail.setPointerCapture?.(e.pointerId);
      const t = thumb.getBoundingClientRect();
      grab = e.clientY >= t.top && e.clientY <= t.bottom ? e.clientY - t.top : t.height / 2; // off the thumb: centre it under the finger
      rail.classList.add('drag'); to(e.clientY);
    });
    rail.addEventListener('pointermove', (e) => { if (grab !== null) to(e.clientY); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) rail.addEventListener(t, () => { grab = null; rail.classList.remove('drag'); });
    rail.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    scroller.addEventListener('scroll', sync, { passive: true });
    new ResizeObserver(sync).observe(scroller);
    new MutationObserver(sync).observe(scroller, { childList: true, subtree: true });
    sync();
  }
  scrollRail($('#insp-scroll'), $('.inspector .rail'));
  scrollRail($('#part-list'), $('.palette .rail'));
}
