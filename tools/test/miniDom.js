// A page small enough for Node: elements made from HTML (index.html's own, and what the page's screens set as innerHTML), found by the plain selectors they use (tag, #id, .class, [attribute], one inside
// another), listened to and pressed. For suites that work a page's screens as a person does. No layout, no styles worked out, nothing drawn.
const VOID = new Set(['input', 'br', 'img', 'meta', 'link', 'hr', 'use', 'path', 'circle', 'rect']), RAW = new Set(['script', 'style']);
const one = (s) => { const m = /^([a-z0-9-]*)((?:[#.][\w-]+|\[[^\]]+\])*)$/i.exec(s); if (!m) throw new Error(`miniDom: selector ${s}`); const T = [...m[2].matchAll(/([#.])([\w-]+)|\[([\w-]+)(?:="?([^\]"]*)"?)?\]/g)]; return (e) => (!m[1] || e.tag === m[1]) && T.every(([, k, v, a, w]) => (k === '#' ? e.at.id === v : k === '.' ? e.classList.contains(v) : a in e.at && (w === undefined || e.at[a] === w))); };
const finder = (sel) => { const L = sel.trim().split(/\s+/).map(one); return (e) => { if (!L.at(-1)(e)) return false; let i = L.length - 2; for (let p = e.parent; p && i >= 0; p = p.parent) if (L[i](p)) i--; return i < 0; }; };
export class El {
  constructor(tag, at = {}) { this.tag = tag; this.tagName = tag.toUpperCase(); this.at = at; this.kids = []; this.on = {}; this.style = {}; this.parent = null; }
  get classList() { const L = () => (this.at.class || '').split(/\s+/).filter(Boolean), put = (l) => { this.at.class = l.join(' '); }; return { contains: (c) => L().includes(c), add: (c) => put([...new Set([...L(), c])]), remove: (c) => put(L().filter((x) => x !== c)), toggle: (c, v = !L().includes(c)) => put(v ? [...new Set([...L(), c])] : L().filter((x) => x !== c)) }; }
  get dataset() { return new Proxy({}, { get: (_, k) => this.at[`data-${String(k)}`] }); }
  get hidden() { return 'hidden' in this.at; } set hidden(v) { if (v) this.at.hidden = ''; else delete this.at.hidden; }
  get disabled() { return 'disabled' in this.at; } set disabled(v) { if (v) this.at.disabled = ''; else delete this.at.disabled; }
  get min() { return this.at.min; } get max() { return this.at.max; }
  get value() { return this.held ?? this.at.value ?? (this.tag === 'textarea' ? this.textContent : ''); } set value(v) { this.held = String(v); }
  setAttribute(k, v) { this.at[k] = String(v); } getAttribute(k) { return this.at[k] ?? null; }
  get textContent() { return this.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); } set textContent(t) { for (const k of this.kids) if (k.parent) k.parent = null; this.kids = [String(t)]; }
  get innerHTML() { return this.kids.map((k) => (typeof k === 'string' ? k : k.outerHTML)).join(''); } set innerHTML(h) { for (const k of this.kids) if (k.parent) k.parent = null; this.kids = []; parse(h, this); }
  get outerHTML() { return `<${this.tag}${Object.entries(this.at).map(([k, v]) => ` ${k}="${v}"`).join('')}${this.held === undefined ? '' : ` =${this.held}`}>${this.innerHTML}</${this.tag}>`; }
  get children() { return this.kids.filter((k) => typeof k !== 'string'); }
  get firstChild() { return this.kids[0] ?? null; }
  get isConnected() { let p = this; while (p.parent) p = p.parent; return p.tag === '#page'; }
  replaceChildren(...k) { this.kids = k; } appendChild(e) { e.parent = this; this.kids.push(e); return e; } remove() { if (this.parent) { this.parent.kids = this.parent.kids.filter((k) => k !== this); this.parent = null; } }
  *all() { for (const k of this.kids) if (typeof k !== 'string' && k.all) { yield k; yield* k.all(); } }
  querySelectorAll(s) { const is = finder(s), L = []; for (const e of this.all()) if (is(e)) L.push(e); return L; }
  querySelector(s) { const is = finder(s); for (const e of this.all()) if (is(e)) return e; return null; }
  addEventListener(k, f) { (this.on[k] ||= []).push(f); } removeEventListener(k, f) { this.on[k] = (this.on[k] || []).filter((g) => g !== f); }
  setPointerCapture() {} select() {}
  // something done to it -> whether the browser's own answer to it was stopped
  fire(k, e = {}) { let stopped = false; for (const f of [...(this.on[k] || [])]) f({ target: this, preventDefault() { stopped = true; }, ...e }); return stopped; }
}
function parse(html, root) {
  let at = root; const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/gi; let from = 0, m;
  const text = (t) => { if (t) at.kids.push(t); };
  while ((m = re.exec(html))) {
    text(html.slice(from, m.index)); from = re.lastIndex; if (m[1]) { const t = m[1].toLowerCase(); let p = at; while (p !== root && p.tag !== t) p = p.parent; if (p !== root) at = p.parent; continue; } if (!m[2]) continue;
    const e = new El(m[2].toLowerCase()); for (const [, k, a, b, c] of m[3].matchAll(/([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) e.at[k] = a ?? b ?? c ?? ''; e.parent = at; at.kids.push(e);
    if (RAW.has(e.tag)) { const end = html.indexOf(`</${e.tag}`, from); from = html.indexOf('>', end) + 1; re.lastIndex = from; } else if (!m[4] && !VOID.has(e.tag)) at = e;
  }
  text(html.slice(from));
}
export function makePage(html) { const root = new El('#page'); parse(html, root); return root; }
