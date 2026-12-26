// What all the page's screens use: finding an element, escaping text, the hint line and the modal window.
export const $ = (s) => document.querySelector(s);
export const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const cloneDesign = (d) => JSON.parse(JSON.stringify(d));

// ---------- UI helpers ----------
export const ui = {
  hint(t, ms = 2200) { const h = $('#hint'); h.textContent = t; h.classList.add('show'); clearTimeout(this._h); this._h = setTimeout(() => h.classList.remove('show'), ms); },
  // onClose: run once when it closes, however (its close button, a tap outside, close())
  modal(html, cls = '', onClose = null) {
    const root = $('#modal-root'); root.innerHTML = `<div class="modal-bg"><div class="modal ${cls}">${html}</div></div>`; root.style.display = 'block';
    const close = () => { root.innerHTML = ''; root.style.display = 'none'; const f = onClose; onClose = null; f?.(); };
    root.querySelector('.modal-bg').addEventListener('pointerdown', (e) => { if (e.target.classList.contains('modal-bg') && !cls.includes('sticky')) close(); });
    root.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
    return { el: root.querySelector('.modal'), close };
  },
};
