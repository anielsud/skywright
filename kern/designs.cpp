// Designs as data (src/design.js): the stock ones (kern/stock.h) and the codes a design is shared by (kern/share.h). A module of its own: it works before the game's has a memory to live in, and
// keeps nothing between calls.
// optimise: -Os
#include "common.h"
#include "mem.h"
#include "stock.h"
#include "share.h"
static double* given(const Vec<double>& o) { double* d = anew<double>(o.n + 1); d[0] = o.n; memcpy(d + 1, o.p, o.n * 8); return d; }
// every stock design: [how many numbers, then: designs, each its parts' count and its parts; a part: its name's address, place 3, turn 4, mirrored, paint, parent, size 3, power, burn]
EX(stockAll) double* stockAll() {
  areset(); Vec<double> o; o.push(stock::DESIGNS); const stock::Part* p = stock::PARTS;
  for (int k = 0; k < stock::DESIGNS; k++) { o.push(stock::COUNTS[k]); for (int i = 0; i < stock::COUNTS[k]; i++, p++) { o.push((double)(uptr)p->id); for (int j = 0; j < 3; j++) o.push(p->at[j]); for (int j = 0; j < 4; j++) o.push(p->q[j]); o.push(p->mirror); o.push(p->colour); o.push(p->parent); for (int j = 0; j < 3; j++) o.push(p->size[j]); o.push(p->power); o.push(p->burn); } }
  return given(o);
}
// room for n numbers, the arena begun again
EX(shareRoom) double* shareRoom(int n) { areset(); return anew<double>(n + 1); }
// -> [how many characters, then them as bytes]
EX(shareCode) u8* shareCode(const double* in) { Vec<u8> code; share::encode(in, code); u8* o = (u8*)aalloc(code.n + 8); *(i32*)o = code.n; memcpy(o + 4, code.p, code.n); return o; }
// -> [how many numbers, then the design] (share.h decode), or 0: no code. range: the power's, the burn's
EX(shareRead) double* shareRead(const double* code, int len, double p0, double p1, double b0, double b1) { const double r[4] = {p0, p1, b0, b1}; Vec<double> o; return share::decode(code, len, r, o) ? given(o) : 0; }
