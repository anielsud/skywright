// Node suite: the renderer's packets (src/gfx/gfx.js Packet) over a memory that grows whenever room is asked of it, so that every view of it dies then:
// data lying in that memory goes by its place, other data is copied in once, and both arrive whole, whatever their length (16-bit lists of odd count too).
import { Packet, OP } from '../../src/gfx/gfx.js';
export const nodeSuite = { files: ['src/gfx/gfx.js', 'tools/test/packetk.js'] };
export const cases = () => [{ id: 'lengths' }];
export function runCase() {
  const bad = [], L = [1, 2, 3, 255, 511, 513, 1023, 1025, 2047, 2049, 2051, 5001, 40001]; let copied = 0;
  for (const n of L) for (const T of [Uint8Array, Uint16Array, Float32Array]) for (const inside of [true, false]) {
    const mem = new WebAssembly.Memory({ initial: 1, maximum: 4000 }); let top = 1024;
    const host = { get buffer() { return mem.buffer; }, malloc(k) { const p = top; top += (k + 15) & ~15; mem.grow(Math.max(1, Math.ceil((top - mem.buffer.byteLength) / 65536))); return p; }, free() {} };
    const P = new Packet(1 << 13, host); let got = null, sent = 0; P.onFull = () => { sent++; };
    const at = host.malloc(n * T.BYTES_PER_ELEMENT), want = T.from({ length: n }, (_, i) => (i * 7 + 3) % 251); new T(mem.buffer, at, n).set(want);
    try {
      const v = P.sure(inside ? new T(mem.buffer, at, n) : want), was = top; P.begin(OP.MESH_DATA).u32(9).u32(0).u32(0).u32(v.byteLength).bytes(v);
      const d = P.dv, far = d.getUint16(P.rec + 2, true) & 0x8000, z = far ? d.getUint32(P.at - 4, true) & ~1 : P.at - P.rec - 24, from = far ? d.getUint32(P.at - 8, true) : P.o + P.rec + 24; P.end();
      if (z !== ((want.byteLength + 3) & ~3)) bad.push(`${T.name} ${n}: ${z} bytes`); if (from + z > mem.buffer.byteLength) bad.push(`${T.name} ${n}: past the end`);
      got = new T(mem.buffer, from, n); if (!got.every((x, i) => x === want[i])) bad.push(`${T.name} ${n}: other bytes`);
      if (inside && want.byteLength >= 1024 && (from !== at || top !== was || !sent)) copied++;
    } catch (e) { bad.push(`${T.name} ${n} ${inside ? 'inside' : 'outside'}: ${e.message}`); }
  }
  return [{ name: 'data arrives whole from a memory that grows', ok: !bad.length, why: bad.length ? `${bad.length}: ${bad.slice(0, 3).join('; ')}` : `${L.length * 6} lists` }, { name: 'what lies in the memory is read there, not copied', ok: !copied, why: `${copied} copied` }];
}
