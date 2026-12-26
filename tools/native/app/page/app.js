// The page's side of the app's frame (../Main.java, frame.cpp): messages, the numbers both sides keep, and which parts of the screen are the page's.
export const NUMBERS = 64, BYTES = 16 + 2 * 8 * NUMBERS;
const B = { heads: null, inn: new Float64Array(NUMBERS), out: new Float64Array(NUMBERS), shared: false, ready: null };
const own = new Float64Array(NUMBERS), seen = new Float64Array(NUMBERS); // (the page's as it sets them; the C++'s as last read)
export const heard = new Set(); // (what's called with each message)
export const tell = (o) => app.postMessage(typeof o === 'string' ? o : JSON.stringify(o));

export function open() {
  return new Promise((done) => {
    app.onmessage = (e) => {
      if (typeof e.data !== 'string') { if (e.data instanceof ArrayBuffer) { for (const f of heard) f(e.data); return; } const b = e.data; B.shared = true; B.heads = new Int32Array(b, 0, 2); B.inn = new Float64Array(b, 16, NUMBERS); B.out = new Float64Array(b, 16 + 8 * NUMBERS, NUMBERS); done('shared'); return; }
      const m = JSON.parse(e.data); if (m.copy) { done('copied'); return; } for (const f of heard) f(m);
    };
    app.onmessageerror = () => { tell('unshared'); done('copied'); };
    tell('hello');
  });
}
// once a frame of the page's: what it set goes over, what the C++ last said comes back
export function swap() {
  if (B.shared) {
    Atomics.add(B.heads, 0, 1); B.inn.set(own); Atomics.add(B.heads, 0, 1); /* (odd: being written) */
    for (let k = 0; k < 4; k++) { const c = Atomics.load(B.heads, 1); if (c & 1) continue; const v = B.out.slice(); if (Atomics.load(B.heads, 1) === c) { seen.set(v); break; } }
  } else { const s = copied.swap(Array.from(own)).split(','); for (let k = 0; k < NUMBERS; k++) seen[k] = +s[k]; }
  return seen;
}
export const mine = own;
// the parts of the screen whose touches are the page's: every element with data-touch that is shown. Told again when any of them may have changed
let was = '', due = false;
export function regions() {
  if (due) return; due = true; requestAnimationFrame(() => { due = false; const k = devicePixelRatio, r = []; for (const e of document.querySelectorAll('[data-touch]')) { const b = e.getBoundingClientRect(); if (b.width && b.height && getComputedStyle(e).visibility !== 'hidden') r.push(b.left * k, b.top * k, b.right * k, b.bottom * k); } const s = r.join(); if (s !== was) { was = s; copied.mine(r); } });
}
export function watch() { new MutationObserver(regions).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'data-touch'] }); addEventListener('resize', regions); document.addEventListener('transitionend', regions); regions(); }
