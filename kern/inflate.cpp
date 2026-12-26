// Gzip unpacked in one go into its final buffer (src/gunzip.js; the browser's own DecompressionStream hands the page a 64 KB
// piece at a time, each copied twice more): deflate.h.
#include "deflate.h"

EX(room) u32 room() { return deflate::SPARE; }
// (deflate.h gzip)
EX(gunzip) i32 gunzip(const u8* src, u32 n, u8* out, u32 cap) { return deflate::gzip(src, n, out, cap); }
