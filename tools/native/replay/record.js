/* Served in place of vendor/gfx/skygfx.js by record.py: the render core as ever, with everything it is told written down (tools/native/replay/README.md).
   An entry: u32 kind (1 records, 2 records then a frame, 3 a mark), u32 bytes, u32 records, then the records, their data in place (no SG_FAR). */
import make from '/vendor/gfx/skygfx.js?real';
const FAR = 0x8000, TEXTURE_CREATE = 0x0110, FULL = 8 << 20;
const R = (window.__rec = { on: true, frames: 0, bytes: 0, held: [], n: 0, last: Promise.resolve(), failed: null, mark(name) { const b = new TextEncoder().encode(name.padEnd((name.length + 3) & ~3)); put(3, [b], b.length, 0); }, async stop() { R.on = false; send(); await R.last; if (R.failed) throw R.failed; return { frames: R.frames, bytes: R.bytes }; } });
function send() { const body = new Blob(R.held); R.held = []; R.n = 0; R.last = R.last.then(async () => { const r = await fetch('/__rec', { method: 'POST', body }); if (!r.ok) throw new Error('recording refused: ' + r.status); }).catch((e) => { R.failed ||= e; }); }
function put(kind, parts, bytes, count) { if (!R.on) return; R.held.push(Uint32Array.of(kind, bytes, count), ...parts); R.n += bytes + 12; R.bytes += bytes + 12; if (kind === 2) R.frames++; if (R.n > FULL) send(); }
/* the records at `at`, copied, each far one's data put after its fields */
function take(M, at, n) {
  const dv = new DataView(M.HEAPU8.buffer), u8 = M.HEAPU8, end = at + n, parts = []; let from = at, bytes = 0, count = 0; const cut = (to) => { if (to > from) { parts.push(u8.slice(from, to)); bytes += to - from; } };
  for (let p = at; p < end; count++) {
    const op = dv.getUint16(p, true), fl = dv.getUint16(p + 2, true), size = dv.getUint32(p + 4, true), next = p + 8 + size;
    if (op === TEXTURE_CREATE) u8[p + 8 + 19] &= ~2; /* (a picture's pixels come as records too, not straight to WebGL) */
    if (fl & FAR) { const data = dv.getUint32(next - 8, true), len = dv.getUint32(next - 4, true) & ~1; cut(p); const h = new Uint8Array(8); const hv = new DataView(h.buffer); hv.setUint16(0, op, true); hv.setUint16(2, fl & ~FAR, true); hv.setUint32(4, size - 8 + len, true);
      parts.push(h, u8.slice(p + 8, next - 8), u8.slice(data, data + len)); bytes += 8 + size - 8 + len; from = next; }
    p = next;
  }
  cut(end); return [parts, bytes, count];
}
export default async function (opts) {
  const M = await make(opts), { _sg_submit: submit, _sg_tape: tape, _sg_frame: frame } = M;
  M._sg_submit = (p, n) => { if (R.on && p && n > 16) put(1, ...take(M, p + 16, n - 16)); return submit(p, n); };
  M._sg_tape = (p, n, c) => { if (R.on && n) put(1, ...take(M, p, n)); return tape(p, n, c); };
  M._sg_frame = (p, n) => { if (R.on) put(2, ...(p && n > 16 ? take(M, p + 16, n - 16) : [[], 0, 0])); return frame(p, n); };
  M._sg_web_texture_gl = () => 0; M._sg_frame_ready = () => 1; /* (every frame prepared whole) */
  return M;
}
