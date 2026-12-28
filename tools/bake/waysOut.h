/* A square's ways written as the game reads them (kern/waysPack.h, version 2): packed() makes the file's bytes of its arrays, opens them again as the game does, and gives them only if they say the very
   same; gzip() is how they are stored. For tools/bake/ways.cpp (New York's, from the road pipeline; the other places' were made with it of their old lanes: tag old-roads). Whoever has kern/mem.h in already says so (WAYS_TYPED) */
#pragma once
#include <zlib.h>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <map>
#include <memory>
#include <string>
#include <unordered_map>
#include <vector>
typedef unsigned int u32; typedef unsigned short u16; typedef unsigned char u8; typedef signed char i8; typedef short i16; typedef int i32; typedef unsigned long long u64; typedef long long i64; using std::string; using std::vector;
#ifndef WAYS_TYPED // (kern/mem.h's azero otherwise)
static thread_local vector<std::unique_ptr<u8[]>> rooms; template <class T> static T* azero(u32 n) { rooms.emplace_back(new u8[(size_t)n * sizeof(T) + 8]()); return (T*)rooms.back().get(); }
#endif
#include "waysPack.h"
using namespace ways;
struct Bad { string why; };

// (one member, no name or time: the same bytes give the same file. Smaller blocks would save another hundredth, and take a quarter longer to unpack)
static string gzip(const string& d) {
  string best; for (int how : {Z_FILTERED, Z_DEFAULT_STRATEGY}) { z_stream z = {}; if (deflateInit2(&z, 9, Z_DEFLATED, 31, 8, how) != Z_OK) throw Bad{"zlib"}; string o(deflateBound(&z, d.size()) + 64, 0); z.next_in = (Bytef*)d.data(); z.avail_in = (uInt)d.size(); z.next_out = (Bytef*)o.data(); z.avail_out = (uInt)o.size();
    if (deflate(&z, Z_FINISH) != Z_STREAM_END) throw Bad{"zlib"}; o.resize(z.total_out); deflateEnd(&z); if (best.empty() || o.size() < best.size()) best = o; } return best;
}
// ---- the writer (waysPack.h pack): as In, the other way round
struct Out {
  struct Col { int i; }; struct Made { string b; u32 n; const char* name; }; vector<Made> cols; vector<u16> wide; bool bad = false; const char* at = ""; std::unordered_map<u64, int> ends;
  template <class T> T* room(u32 n) { return azero<T>(n + 1); } Col col(u32 n) { cols.push_back({"", n, at}); return {(int)cols.size() - 1}; } void byte(Col& c, int v) { cols[c.i].b += (char)v; }
  void put(Col& c, i32 v) { const i16 d = (i16)v; const u32 z = (u16)((u32)d << 1 ^ (u32)(d >> 15)); if (z < 255) byte(c, (int)z); else { byte(c, 255); wide.push_back((u16)z); } }
  template <class T> void s(Col& c, T& v, i32 want) { put(c, (i32)v - want); } void b(Col& c, u8& v, i32 want) { byte(c, v - want); } void o(Col& c, i16& v, i32 want) { const i32 d = v - want; put(c, v < 0 ? 0 : d >= 0 ? d + 1 : d); }
  i32 times(Col& m, i16 x, i16 z, double h) { double k = h > 0 ? std::floor(len_(x, z) / h + .5) : 0; if (k > 32767) k = 0; put(m, (i32)k); return (i32)k; }
  double step(Col& c, i16& v, double want) { put(c, (i32)(v - std::floor(want + .5))); return v; }
  void among(Col& c, u16& v, const i32* L, int n, int& was) { int r = 0; while (r < n && L[r] != v) r++; if (r < n) { put(c, r - was); was = r; } else put(c, n + v - was); }
  int end(Col& c, const Raw& R, int p, int n, int nn, int was) { u16 q[3] = {}; for (int k = 0; k < n; k++) { q[0] += R.w_x[p + k]; q[1] += R.w_z[p + k]; q[2] += R.w_y[p + k]; } const auto [i, fresh] = ends.try_emplace((u64)q[0] << 32 | (u32)q[1] << 16 | q[2], nn); if (fresh) { put(c, 0); return -1; } const i32 d = i->second - was; put(c, d >= 0 ? d + 1 : d); return i->second; }
  bool meets(Col& c, Raw& R) { // (true: read back, it is the same; else they are written out)
    vector<int> m0(1, 0); for (int k = 0; k < R.n[G_T]; k++) m0.push_back(m0.back() + R.t_nmeet[k]); if (m0.back() != R.n[G_M]) return false;
    for (int j = 0; j < R.n[G_J]; j++) { const int n = R.j_nturns[j], t0 = R.j_turn0[j]; vector<u8> S(n * n, 0); for (int i = 0; i < n; i++) for (int q = m0[t0 + i]; q < m0[t0 + i + 1]; q++) { const int x = (R.m_turn[q] & 0x7fff) - t0; if (x < 0 || x >= n || x == i) return false; const bool w = R.m_turn[q] >> 15; u8& s = S[i < x ? i * n + x : x * n + i]; if (!s) s = 1; if (w) s += i < x ? 1 : 2; }
      for (int i = 0; i < n; i++) for (int x = i + 1; x < n; x++) byte(c, S[i * n + x]); }
    return true;
  }
  void num(string& o, i32 v) { u32 z = (u32)v << 1 ^ (u32)(v >> 31); for (; z > 127; z >>= 7) o += (char)((z & 127) | 128); o += (char)z; }
  string file(Raw& R) { string o; for (int k = 0; k < 4; k++) o += (char)(FILE_MARK >> 8 * k); num(o, R.a); num(o, R.c); num(o, R.base); for (const i32 k : R.n) num(o, k); num(o, R.names); num(o, R.chars); num(o, (i32)wide.size()); num(o, R.flags); o.append((char*)R.text, (size_t)R.chars); for (const Made& c : cols) o += c.b; for (const u16 v : wide) o += (char)v; for (const u16 v : wide) o += (char)(v >> 8); return o; }
};
static bool same(const Raw& A, const Raw& B, string& why) {
  if (A.a != B.a || A.c != B.c || A.base != B.base || A.names != B.names || A.chars != B.chars || memcmp(A.text, B.text, (size_t)A.chars)) { why = "header"; return false; }
#define SAME_(name, T, g) if (A.n[g] != B.n[g] || memcmp(A.name, B.name, sizeof(T) * (size_t)A.n[g])) { why = #name; return false; }
  WAYS_IN(SAME_)
#undef SAME_
  return true;
}
static string packed(Raw& R, Out& io) {
  string first = "it could not be written", why; for (R.flags = 0; R.flags <= MEETS; R.flags++) { io = Out(); if (const int e = pack(io, R)) { why = string(io.at) + ": does not add up"; (void)e; continue; } bool even = true; for (const auto& c : io.cols) if (c.b.size() != c.n) { even = false; why = string(c.name) + ": a column of another length"; } if (!even) continue;
    const string d = io.file(R); Raw B = {}; const char* at; if (const int e = unpack((const u8*)d.data(), (u32)d.size(), B, at)) { why = string("does not open (") + std::to_string(e) + ", " + at + ")"; continue; } if (same(R, B, why)) return d; why += " would come out otherwise"; } throw Bad{why.empty() ? first : why};
}
