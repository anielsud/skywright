// The page's only door to the game (the game's side: kern/border.h). The page is written as if the game were always a few frames away: in the browser it isn't, in the native app it is.
// To add to it: 1. Fill in your own kern/border/<section>.h; nobody else's file changes (the example: kern/border/try.h). Its four lists:
//        SHOWS   numbers the page reads, 32-bit: X(name) one, R(name, 12) a row    C++ B.show<Sound>().name = 3            here P.sound.name
//        TAKES   numbers the page sets                                             C++ B.take<Sound>().name                here link.set.sound.name = 1
//        TELLS   events: X(name); F(name) if it's about the flight that's on       C++ B.tell(Sound::Tell::name, 1, 2)     here link.on('sound.name', (a, b) => ..)
//        HEARS   commands and questions, X or F as well                            C++ hear()'s case H::name: r[0], r.text()   here link.do('sound.name', 1, 'text')
//      An F one is dropped once its flight is over. A question: await link.ask('sound.name', 1) -> [numbers.., text]; hear() answers with B.answer(r.no, r.flight, ..), then or frames later.
//   2. What hear() works on is handed over with E.borderWith(p, Sound::NO, address) and read as B.its<T>(Sound::NO): never a static (each World has its own copy of the module).
//   3. `bash kern/build.sh game`. The names cross by themselves. A state goes in SHOWS or TAKES, a press never does (two page frames in one game frame would lose or double it).
//   4. The suite `border` tries the border itself; yours tries your section, with globalThis.SKY_LINK_LATE = 0 and 3 (linkLate.js: everything crossing is that many frames late).
const VERSION = 1, OPEN = 1, KIND = 0xffff, BYTES = 1 << 16, MORE = 1 << 17, PART = 1 << 18, ASKS = 1 << 19, HEAD = 40, REC = 32, BLOCK = 1 << 16; // (as kern/border.h)
const enc = new TextEncoder(), dec = new TextDecoder(), up8 = (n) => (n + 7) & ~7;

// a way over: { how, cross(block or null) -> the newest packet, its bytes, or null } (linkWasm.js, linkApp.js, linkLate.js)
const inApp = () => !!globalThis.copied?.cross; // (the game is an app of its own beside this page: tools/native/app/Main.java)
async function wayOver() {
  const F = inApp() ? (await import('./linkApp.js')).linkApp() : (await import('./linkWasm.js')).linkWasm(), n = globalThis.SKY_LINK_LATE;
  return n ? (await import('./linkLate.js')).late(F, n) : F;
}

// what holds the game for the page (main.js): { gameSide }
export const loadGame = () => (inApp() ? import('./linkApp.js') : import('./gameHere.js'));

export function makeLink() {
  const b = new ArrayBuffer(BLOCK), I = new Int32Array(b), G = new Float32Array(b), D = new Float64Array(b), U = new Uint8Array(b);
  const P = { tick: 0, clock: 0, flight: 0, done: 0, lost: 0 }, set = {}, tells = new Map(), hears = new Map(), kinds = new Map(), fns = new Map(), asked = new Map(), sections = []; let F = null, session = 0, block = 0, read = 0, sent = 0, mine = new Float32Array(0), left = [], pieces = null;
  const link = { P, set, faults: 0, event: null, open, frame, get lends() { return !!F?.borrow; }, borrow: (name) => F?.borrow?.(name) ?? null /* (where the page and the game are in one: a picture read where it lies) */, do: (what, ...a) => send(what, a, 0), ask, on(what, fn) { if (tells.size && !tells.has(what)) throw Error(`no such event: ${what}`); fns.has(what) ? fns.get(what).push(fn) : fns.set(what, [fn]); } }; // (event: { at, flight } of the one being told: at, by the game's clock)

  // what the game has, by name: each section's own numbers here, the events and the commands
  function named(text) {
    let given = 0; const L = text.trim().split('\n').map((l) => { const [h, ...lists] = l.split('|'), [name, no] = h.split(' '); return { name: name.toLowerCase(), no: +no, lists: lists.map((s) => s.split(' ').filter(Boolean)) }; });
    const lay = (list) => { let n = 0; const at = list.map((s) => { const [name, k] = s.split(':'), r = [name, n, k ? +k : 0]; n += +k || 1; return r; }); return [at, n]; };
    const names = (o, at, a, write) => { for (const [name, i, k] of at) Object.defineProperty(o, name, k ? { enumerable: true, value: a.subarray(i, i + k) } : { enumerable: true, get: () => a[i], set: write ? (v) => { a[i] = v; } : undefined }); return o; };
    const T = L.map(({ lists }) => lay(lists[2])); mine = new Float32Array(T.reduce((s, t) => s + t[1], 0));
    L.forEach(({ name, no, lists: [shows, tell, , hear] }, q) => {
      const [at, n] = lay(shows), a = new Float32Array(n); sections[no] = a; P[name] = names({}, at, a, false); set[name] = names({}, T[q][0], mine.subarray(given, given + T[q][1]), true); given += T[q][1];
      const list = (l, f) => l.forEach((s, i) => f(`${name}.${s.replace('*', '')}`, { kind: (no << 8) | (i + 1), flown: s.endsWith('*') })); list(tell, (s, k) => { tells.set(s, k); kinds.set(k.kind, { name: s, ...k }); }); list(hear, (s, k) => hears.set(s, k));
    });
    for (const k of fns.keys()) if (!tells.has(k)) throw Error(`no such event: ${k}`);
  }

  // ---- over: the head, the numbers, and every command the game hasn't said it has
  function send(what, a, flag) {
    const k = hears.get(what); if (!k) throw Error(`no such command: ${what}`); const text = typeof a.at(-1) === 'string' ? enc.encode(a.at(-1)) : null, v = text ? a.slice(0, -1) : a; for (const x of v) if (!Number.isFinite(+x)) throw Error(`${what}: ${x} isn't a number`);
    const r = new ArrayBuffer(REC + v.length * 8 + up8(text?.length || 0)); if (r.byteLength > BLOCK - HEAD - up8(mine.byteLength)) throw Error(`${what}: too long to send`);
    new Int32Array(r, 0, 6).set([++sent, k.kind | flag, P.flight, 0, v.length, text?.length || 0]); const d = new Float64Array(r); d[3] = performance.now() / 1000; d.set(v.map(Number), REC / 8); if (text) new Uint8Array(r).set(text, REC + v.length * 8); left.push(new Uint8Array(r)); return sent;
  }
  function ask(what, ...a) { return new Promise((yes, no) => { const n = send(what, a, ASKS); asked.set(n, { yes, no, what, flight: hears.get(what).flown ? P.flight : -1 }); }); }
  function pack(flags) {
    let at = HEAD + up8(mine.byteLength); G.set(mine, HEAD / 4); if (mine.length & 1) I[HEAD / 4 + mine.length] = 0; for (const r of left) { if (at + r.length > BLOCK) break; U.set(r, at); at += r.length; }
    I.set([VERSION, at, session, flags, ++block, P.tick, read, P.flight, mine.length, 0]); return U.subarray(0, at);
  }

  // ---- back: a packet, which may be one we've had, or come after some we never saw. false: nothing for us
  function take(p) {
    if (!p?.byteLength) return false; const h = new Int32Array(p.buffer, p.byteOffset, p.byteLength >> 2); if (h[0] !== VERSION) throw Object.assign(Error(`the page and the game are of different versions (${VERSION}, ${h[0]})`), { page: VERSION, game: h[0] });
    if (h[2] !== session) return false; if (h[1] !== p.byteLength || p.byteLength < 56) { link.faults++; return false; }
    if (!sections.length) { if (!h[9]) return false; named(dec.decode(new Uint8Array(p.buffer, p.byteOffset + 56, h[9])).replace(/\0+$/, '')); read = h[7]; sent = h[4]; }
    let at = 56 + h[9]; const fresh = h[3] > P.tick; for (let k = 0; k < 16; k++) if ((h[8] >> k) & 1) { const a = sections[k]; if (fresh) a.set(new Float32Array(p.buffer, p.byteOffset + at, a.length)); at += up8(a.length * 4); }
    if (fresh) { P.tick = h[3]; P.done = h[5]; P.flight = h[6]; P.lost = h[11]; P.clock = new Float64Array(p.buffer, p.byteOffset + 48, 1)[0]; }
    while (left.length && new Int32Array(left[0].buffer, 0, 1)[0] <= h[4]) left.shift(); return at;
  }
  // its records from byte `at` on: each once, in order. One missing: that and the rest come again
  function hear(p, at) {
    while (at < p.byteLength) {
      const [no, kind, flight, to, nums, bytes] = p.byteLength - at < REC ? [0, 0, 0, 0, -1, 0] : new Int32Array(p.buffer, p.byteOffset + at, 6), size = REC + nums * 8 + up8(bytes);
      if (nums < 0 || bytes < 0 || at + size > p.byteLength || no > read + 1) { link.faults++; return; }
      const start = p.byteOffset + at; at += size; if (no <= read) continue; read = no;
      let v = Array.from(new Float64Array(p.buffer, start + REC, nums)), tail = bytes ? new Uint8Array(p.buffer, start + REC + nums * 8, bytes) : null;
      if (kind & PART) { if (!pieces) continue; /* (its start went to a page before this one) */ pieces.push(tail.slice()); } else pieces = kind & MORE ? [v, tail.slice()] : null;
      if (kind & MORE) continue;
      if (pieces) { v = pieces.shift(); tail = new Uint8Array(pieces.reduce((s, x) => s + x.length, 0)); let i = 0; for (const x of pieces) { tail.set(x, i); i += x.length; } pieces = null; }
      if (tail) v.push(kind & BYTES ? tail.slice() : dec.decode(tail)); const k = kind & KIND;
      if (!k) { const q = asked.get(to); if (q) { asked.delete(to); q.yes(v); } continue; }
      const K = kinds.get(k); if (!K) { link.faults++; continue; } if (K.flown && flight !== P.flight) continue; link.event = { at: new Float64Array(p.buffer, start + 24, 1)[0], flight };
      for (const f of fns.get(K.name) || []) try { f(...v); } catch (e) { globalThis.reportError ? reportError(e) : console.error(e); } /* (one that fails doesn't stop the rest) */
    }
  }

  // once a frame of the page's: what it set and asked goes over, the newest numbers and the events since come back
  function frame() {
    const p = F.cross(pack(0)), at = take(p); if (at) hear(p, at);
    for (const [n, q] of asked) if (q.flight >= 0 && q.flight !== P.flight) { asked.delete(n); q.no(Error(`${q.what}: its flight is over`)); } return P;
  }
  // -> { version, how, state, names }: state (P) is enough to show the right screen from nothing
  async function open(way) {
    F = link.way = link.way = way || await wayOver(); /* (way: the browser's has the game's module, for what of the game is still JavaScript: controlsK.js) */ session = 1 + Math.floor(Math.random() * 0x7ffffffe); while (!take(F.cross(pack(OPEN)))) /* (its events come with the first frame: nothing says yet that they were read) */ await new Promise((r) => setTimeout(r, 5));
    return { version: VERSION, how: F.how, state: P, names: [...tells.keys(), ...hears.keys()] };
  }
  return link;
}
export const link = makeLink();
