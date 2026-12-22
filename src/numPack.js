// Plain data (numbers, strings, booleans, null, undefined, arrays, objects) as one flat array of numbers, to hand between
// the page and a worker: its buffer is transferred, so receiving it costs nothing, and a list is read back an item at a
// time, spread over frames. Structured clone makes every little object again the moment a message is opened, in one go: a
// tall group's collision boxes and occluders were up to 57 ms of one frame (New York, 4x throttle).
//   pack(v, tr) -> { n: Float64Array, s: its strings, k: its objects' key lists }; unpack(p) -> v, bit for bit the same
//   list(p) -> for a packed array: { left, next() }, its items one after another
const NUM = 0, STR = 1, TRUE = 2, FALSE = 3, NUL = 4, UNDEF = 5, ARR = 6, NUMS = 7, PAIRS = 8, OBJ = 9, OBJN = 10, CID = 11;
//   (NUMS: an array of numbers; PAIRS: of [x, z] points; OBJN: an object of numbers; CID: a building's id 'c<number>')
let B = new Float64Array(1 << 14), o = 0; // (the buffer being written: kept between packs)
const need = (m) => { if (o + m > B.length) { const b = new Float64Array(Math.max(B.length * 2, o + m)); b.set(B.subarray(0, o)); B = b; } };
const isNums = (a) => { for (let i = 0; i < a.length; i++) if (typeof a[i] !== 'number') return false; return true; };
const isPairs = (a) => { for (let i = 0; i < a.length; i++) { const p = a[i]; if (!Array.isArray(p) || p.length !== 2 || typeof p[0] !== 'number' || typeof p[1] !== 'number') return false; } return a.length > 0; };
export function pack(v, tr) {
  const s = [], sAt = new Map(), k = [], kAt = new Map(); o = 0;
  const put = (x) => {
    need(4);
    if (typeof x === 'number') { B[o++] = NUM; B[o++] = x; } else if (x === true) B[o++] = TRUE; else if (x === false) B[o++] = FALSE; else if (x === null) B[o++] = NUL; else if (x === undefined) B[o++] = UNDEF;
    else if (typeof x === 'string') {
      const c = x.charCodeAt(0) === 99 && x.length < 12 ? +x.slice(1) : NaN; if (c === c && 'c' + c === x) { B[o++] = CID; B[o++] = c; return; }
      let i = sAt.get(x); if (i === undefined) { i = s.length; s.push(x); sAt.set(x, i); } B[o++] = STR; B[o++] = i;
    } else if (Array.isArray(x)) {
      const n = x.length; need(2 + n * 2);
      if (isNums(x)) { B[o++] = NUMS; B[o++] = n; for (let i = 0; i < n; i++) B[o++] = x[i]; } else if (isPairs(x)) { B[o++] = PAIRS; B[o++] = n; for (let i = 0; i < n; i++) { B[o++] = x[i][0]; B[o++] = x[i][1]; } } else { B[o++] = ARR; B[o++] = n; for (let i = 0; i < n; i++) put(x[i]); }
    } else {
      if (Object.getPrototypeOf(x) !== Object.prototype) throw new Error('numPack: not plain data');
      const q = Object.keys(x), id = q.join(); let i = kAt.get(id); if (i === undefined) { i = k.length; k.push(q); kAt.set(id, i); }
      let nums = true; for (const e of q) if (typeof x[e] !== 'number') { nums = false; break; }
      need(2 + q.length); B[o++] = nums ? OBJN : OBJ; B[o++] = i; if (nums) for (const e of q) B[o++] = x[e]; else for (const e of q) put(x[e]);
    }
  };
  put(v); const n = B.slice(0, o); tr?.push(n.buffer); return { n, s, k };
}
function reader({ n, s, k }, i = 0) {
  const get = () => {
    switch (n[i++]) {
      case NUM: return n[i++]; case STR: return s[n[i++]]; case TRUE: return true; case FALSE: return false; case NUL: return null; case UNDEF: return undefined; case CID: return 'c' + n[i++];
      case ARR: { const c = n[i++], a = []; for (let q = 0; q < c; q++) a.push(get()); return a; }
      case NUMS: { const c = n[i++], a = []; for (let q = 0; q < c; q++) a.push(n[i++]); return a; }
      case PAIRS: { const c = n[i++], a = []; for (let q = 0; q < c; q++, i += 2) a.push([n[i], n[i + 1]]); return a; }
      case OBJ: { const q = k[n[i++]], x = {}; for (let e = 0; e < q.length; e++) x[q[e]] = get(); return x; }
      case OBJN: { const q = k[n[i++]], x = {}; for (let e = 0; e < q.length; e++) x[q[e]] = n[i++]; return x; }
      default: throw new Error('numPack: not a packed value');
    }
  };
  return { get, open() { const t = n[i++], c = n[i++]; if (t === ARR) return [c, get]; if (t === NUMS) return [c, () => n[i++]]; if (t === PAIRS) return [c, () => [n[i++], n[i++]]]; throw new Error('numPack: not a list'); } };
}
export const unpack = (p) => reader(p).get();
export const valueAt = (p, i) => reader(p, i).get(); // (the one that starts at i)
export function list(p) { const [n, get] = reader(p).open(); let left = n; return { n, get left() { return left; }, next() { left--; return get(); } }; }
