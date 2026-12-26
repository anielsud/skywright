// Gzip unpacked in one go into its final buffer (src/gunzip.js; the browser's own DecompressionStream hands the page a 64 KB
// piece at a time, each copied twice more): deflate.h.
#include "deflate.h"
#include "unpack.h"

EX(room) u32 room() { return deflate::SPARE; }
// (deflate.h gzip)
EX(gunzip) i32 gunzip(const u8* src, u32 n, u8* out, u32 cap) { return deflate::gzip(src, n, out, cap); }
// a stored model's array put together at o (src/modelPack.js): 1, or 0: its bytes are not whole
EX(unpack) int unpack(const u8* s, int bytes, int n, int kind, u8* o) { areset(); return packed::unpack(s, bytes, n, kind, o); }
