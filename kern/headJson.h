// The JSON heading of one of the bakes' own files (layout/format.js, meshPack.js: a u32, how long it is; the text; then what it tells of), read a name at a time: written by us, so what it is made of is known and
// nothing here says what is wrong with one that is broken: a name that isn't there reads as nothing.
#pragma once
#include "decimal.h"
namespace game {
struct HeadText {
  const char *p, *e; // (a value's text: from its first character on, to the end of the file's heading)
  explicit operator bool() const { return p != 0; }
  static const char* gap(const char* p, const char* e) { while (p < e && (*p == ' ' || *p == '\n' || *p == ',' || *p == ':')) p++; return p; }
  // past one value
  static const char* past(const char* p, const char* e) {
    if (p < e && *p == '"') { for (p++; p < e && *p != '"'; p++) if (*p == '\\') p++; return p + 1; }
    if (p < e && (*p == '{' || *p == '[')) { int d = 0; for (; p < e; p++) { if (*p == '"') { p = past(p, e) - 1; continue; } if (*p == '{' || *p == '[') d++; else if ((*p == '}' || *p == ']') && !--d) return p + 1; } return e; }
    while (p < e && *p != ',' && *p != '}' && *p != ']' && *p != ' ') p++; return p;
  }
  HeadText at(const char* name) const {
    if (!p || *p != '{') return {0, 0}; for (const char* q = gap(p + 1, e); q < e && *q == '"';) { const char *a = q + 1, *b = past(q, e), *n = name; while (a < b - 1 && *n && *a == *n) { a++; n++; } const char* v = gap(b, e); if (a == b - 1 && !*n) return {v, e}; q = gap(past(v, e), e); } return {0, 0};
  }
  double num(double none = 0) const {
    if (!p || !(*p == '-' || (*p >= '0' && *p <= '9'))) return none; const char* q = p; const bool neg = *q == '-'; if (neg) q++; char d[40]; int n = 0, x = 0; bool dot = false;
    for (; q < e && ((*q >= '0' && *q <= '9') || *q == '.'); q++) { if (*q == '.') { dot = true; continue; } if (n < 40) { d[n++] = *q; if (dot) x--; } else if (!dot) x++; }
    if (q < e && (*q == 'e' || *q == 'E')) { q++; const bool m = q < e && *q == '-'; if (q < e && (*q == '-' || *q == '+')) q++; int v = 0; for (; q < e && *q >= '0' && *q <= '9'; q++) v = v * 10 + (*q - '0'); x += m ? -v : v; } const double v = decimal::nearest(d, n, x); return neg ? -v : v;
  }
  double num(const char* name, double none = 0) const { return at(name).num(none); }
  // a list of numbers, into the arena: how many
  int list(double*& o) const { o = 0; if (!p || *p != '[') return 0; int n = 0; for (const char* q = gap(p + 1, e); q < e && *q != ']'; q = gap(past(q, e), e)) n++; o = anew<double>(n + 1); int k = 0; for (const char* q = gap(p + 1, e); q < e && *q != ']'; q = gap(past(q, e), e)) o[k++] = HeadText{q, e}.num(); return n; }
};
// a file's heading; its data starts at `data`
static HeadText headOf(const u8* f, u32 n, u32& data) { data = 0; if (!f || n < 8) return {0, 0}; u32 h; memcpy(&h, f, 4); if (h > n - 4) return {0, 0}; data = 4 + h; return {(const char*)f + 4, (const char*)f + data}; }
}
