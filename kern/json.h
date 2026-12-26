// JSON read where it lies, once through, nothing made of it: who reads says what it wants of each value as it comes, and passes over the rest. The numbers are JavaScript's, bit
// for bit (decimal.h). Text that isn't JSON, or stops short, or is nested past any sense, sets bad and ends every loop: an error, never a trap. Remarks (/* */) are passed over.
//   Json J(text, n); J.obj([&](Json::Str k) { if (k.is("size")) size = J.num(); else J.skip(); }); if (J.done()) ...
#pragma once
#include "decimal.h"
struct Json {
  struct Str { const u8* p; u32 n; bool is(const char* s) const { u32 i = 0; for (; i < n && s[i]; i++) if ((u8)s[i] != p[i]) return false; return i == n && !s[i]; } }; // (as it is written: its escapes not undone, text() does that)
  const u8 *p, *end; bool bad = false; int deep = 0;
  Json(const void* s, u32 n) : p((const u8*)s), end((const u8*)s + n) {}
  explicit Json(const char* s) : p((const u8*)s), end((const u8*)s) { while (*end) end++; }
  void fail() { bad = true; p = end; }
  void ws() { for (;;) { while (p < end && (*p == ' ' || *p == '\n' || *p == '\r' || *p == '\t')) p++; if (end - p < 2 || p[0] != '/' || p[1] != '*') return; p += 2; while (end - p >= 2 && !(p[0] == '*' && p[1] == '/')) p++; if (end - p < 2) { fail(); return; } p += 2; } }
  char at() { ws(); return p < end ? (char)*p : 0; } // (what the next value starts with; 0: nothing more)
  bool take(char c) { if (at() != c) return false; p++; return true; }
  bool word(const char* s) { const u8* q = p; for (; *s; s++, q++) if (q >= end || *q != (u8)*s) return false; p = q; return true; }
  bool null() { return at() == 'n' && word("null"); }
  bool yes() { const char c = at(); if (c == 't' && word("true")) return true; if (!(c == 'f' && word("false"))) fail(); return false; }
  double num() {
    ws(); const u8* s = p; bool neg = false; if (p < end && *p == '-') { neg = true; p++; } static char d[1100]; int n = 0, e = 0; auto digit = [&] { return p < end && *p >= '0' && *p <= '9'; };
    if (!digit()) { fail(); return 0; } if (*p == '0' && end - p > 1 && p[1] >= '0' && p[1] <= '9') { fail(); return 0; }
    for (; digit(); p++) { if (n < 1000) d[n++] = (char)*p; else e++; }
    if (p < end && *p == '.') { p++; if (!digit()) { fail(); return 0; } for (; digit(); p++) if (n < 1000) { d[n++] = (char)*p; e--; } }
    if (p < end && (*p == 'e' || *p == 'E')) { p++; bool less = false; if (p < end && (*p == '+' || *p == '-')) less = *p++ == '-'; if (!digit()) { fail(); return 0; } int x = 0; for (; digit(); p++) if (x < 100000) x = x * 10 + (*p - '0'); e += less ? -x : x; }
    (void)s; const double v = decimal::nearest(d, n, e); return neg ? -v : v;
  }
  Str str() {
    if (!take('"')) { fail(); return {p, 0}; } const u8* s = p;
    for (; p < end; p++) { if (*p == '"') { const Str r = {s, (u32)(p - s)}; p++; return r; } if (*p < 32) break; if (*p == '\\' && ++p >= end) break; }
    fail(); return {end, 0};
  }
  // (f reads the value; one it leaves unread is an error)
  template <class F> void obj(F f) {
    if (!take('{') || ++deep > 60) { fail(); return; } if (!take('}')) for (;;) { const Str k = str(); if (!take(':')) { fail(); break; } ws(); const u8* was = p; f(k); if (bad || p == was) { fail(); break; } if (take(',')) continue; if (!take('}')) fail(); break; } deep--;
  }
  template <class F> void arr(F f) {
    if (!take('[') || ++deep > 60) { fail(); return; } if (!take(']')) for (;;) { ws(); const u8* was = p; f(); if (bad || p == was) { fail(); break; } if (take(',')) continue; if (!take(']')) fail(); break; } deep--;
  }
  void skip() { switch (at()) { case '{': obj([&](Str) { skip(); }); break; case '[': arr([&] { skip(); }); break; case '"': str(); break; case 't': case 'f': yes(); break; case 'n': if (!null()) fail(); break; default: num(); } }
  // whether it was all JSON, with nothing after it
  bool done() { ws(); return !bad && p == end; }
  // s with its escapes undone (UTF-8), into o (room for s.n bytes): its length, -1 for one that isn't right
  static int text(Str s, u8* o) {
    u8* w = o; auto hex = [&](u32 i, u32& v) { v = 0; if (i + 4 > s.n) return false; for (u32 q = i; q < i + 4; q++) { const u8 c = s.p[q]; const int h = c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 87 : c >= 'A' && c <= 'F' ? c - 55 : -1; if (h < 0) return false; v = v * 16 + h; } return true; };
    for (u32 i = 0; i < s.n; i++) { u8 c = s.p[i]; if (c != '\\') { *w++ = c; continue; } if (++i >= s.n) return -1; c = s.p[i];
      if (c != 'u') { const char* a = "\"\\/bfnrt"; const char* b = "\"\\/\b\f\n\r\t"; int k = 0; while (a[k] && a[k] != (char)c) k++; if (!a[k]) return -1; *w++ = (u8)b[k]; continue; }
      u32 v, lo2; if (!hex(i + 1, v)) return -1; i += 4; if (v >= 0xd800 && v < 0xdc00 && i + 2 < s.n && s.p[i + 1] == '\\' && s.p[i + 2] == 'u' && hex(i + 3, lo2) && lo2 >= 0xdc00 && lo2 < 0xe000) { v = 0x10000 + ((v - 0xd800) << 10) + (lo2 - 0xdc00); i += 6; }
      if (v < 0x80) *w++ = v; else if (v < 0x800) { *w++ = 0xc0 | v >> 6; *w++ = 0x80 | (v & 63); } else if (v < 0x10000) { *w++ = 0xe0 | v >> 12; *w++ = 0x80 | (v >> 6 & 63); *w++ = 0x80 | (v & 63); } else { *w++ = 0xf0 | v >> 18; *w++ = 0x80 | (v >> 12 & 63); *w++ = 0x80 | (v >> 6 & 63); *w++ = 0x80 | (v & 63); } }
    return (int)(w - o);
  }
};
