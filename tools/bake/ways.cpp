/* What drives and walks on New York's new roads, packed for the game: the road pipeline's files (tools/proto/plan/TRAFFIC_FORMAT.md, version 1) made into the game's
   (kern/waysPack.h, version 2), which leaves out the arrays the game does not read and is half as big. No number the game reads is changed.

     clang++ -std=c++20 -O2 -ffp-contract=off -Ikern tools/bake/ways.cpp -lz -o <somewhere>/ways      (-ffp-contract=off: the same sums as in the game)
     ways <folder of the pipeline's files> <new folder> [<folder>]       each <a>_<c>.bin.gz (or .gz) as <new folder>/<a>_<c>.gz; with a third folder, only the squares that have
                                                                         a file there (the ground's, n/). Four threads
   Each file is opened again as the game does, and must give the very same numbers: one that doesn't, or a file with something in it that the format has no place for, stops it all.
   --sizes: which column takes how much, on the way. */
#include "waysOut.h"
#include <atomic>
#include <filesystem>
#include <mutex>
#include <thread>
namespace fs = std::filesystem;

static string gunzip(const string& f) { gzFile g = gzopen(f.c_str(), "rb"); if (!g) throw Bad{"not there"}; string o; char b[1 << 16]; int n; while ((n = gzread(g, b, sizeof b)) > 0) o.append(b, (size_t)n); if (gzclose(g) != Z_OK || n < 0) throw Bad{"broken gzip"}; return o; }
// ---- the pipeline's file. Its header is JSON
struct Text {
  const char *p, *e; void gap() { while (p < e && strchr(" \n\r\t", *p)) p++; } bool is(char c) { gap(); if (p < e && *p == c) { p++; return true; } return false; } void need(char c) { if (!is(c)) throw Bad{string("header: no ") + c}; }
  double num() { gap(); char* q; const double v = strtod(p, &q); if (q == p || q > e) throw Bad{"header: no number"}; p = q; return v; } i32 whole() { const double v = num(); if (v != (i32)v) throw Bad{"header: not a whole number"}; return (i32)v; }
  string str() { need('"'); string o; for (;;) { if (p >= e) throw Bad{"header: cut short"}; char c = *p++; if (c == '"') return o; if (c != '\\') { o += c; continue; } if (p >= e) throw Bad{"header: cut short"}; c = *p++; if (c != 'u') { if (!strchr("\"\\/nt", c)) throw Bad{"header: a letter not known"}; o += c == 'n' ? '\n' : c == 't' ? '\t' : c; continue; }
      if (e - p < 4) throw Bad{"header: cut short"}; const u32 v = (u32)strtoul(string(p, 4).c_str(), 0, 16); p += 4; if (v < 0x80) o += (char)v; else if (v < 0x800) { o += (char)(0xc0 | v >> 6); o += (char)(0x80 | (v & 63)); } else if (v >= 0xd800 && v < 0xe000) throw Bad{"header: a letter in two halves"}; else { o += (char)(0xe0 | v >> 12); o += (char)(0x80 | (v >> 6 & 63)); o += (char)(0x80 | (v & 63)); } } }
  void skip() { gap(); if (p < e && *p == '"') { str(); return; } if (is('[')) { if (is(']')) return; do skip(); while (is(',')); need(']'); return; } if (is('{')) { if (is('}')) return; do { str(); need(':'); skip(); } while (is(',')); need('}'); return; } while (p < e && !strchr(",]}", *p)) p++; }
};
template <class T> static const char* typeName(); template <> const char* typeName<u8>() { return "u8"; } template <> const char* typeName<u16>() { return "u16"; } template <> const char* typeName<i16>() { return "i16"; }
static Raw plain(const string& d) {
  Raw R = {}; for (i32& k : R.n) k = -1; u32 hn; if (d.size() < 4) throw Bad{"cut short"}; memcpy(&hn, d.data(), 4); if (hn > d.size() - 4) throw Bad{"cut short, or not one of the pipeline's"}; Text J = {d.data() + 4, d.data() + 4 + hn}; size_t at = 4 + (size_t)hn; int had = 0; string text;
  J.need('{'); do { const string k = J.str(); J.need(':'); if (k == "traffic") { if (J.num() != 1) throw Bad{"another version of the pipeline's format"}; had |= 1; } else if (k == "square") { J.need('['); R.a = J.whole(); J.need(','); R.c = J.whole(); J.need(']'); had |= 2; } else if (k == "base") { R.base = J.whole(); had |= 4; }
    else if (k == "names") { J.need('['); if (!J.is(']')) { do { const string s = J.str(); if (s.find('\0') != string::npos) throw Bad{"a name with a 0 in it"}; text += s; text += '\0'; R.names++; } while (J.is(',')); J.need(']'); } had |= 8; }
    else if (k == "parts") { J.need('{'); if (!J.is('}')) { do { const string q = J.str(); J.need(':'); J.need('['); const string t = J.str(); J.need(','); const i32 n = J.whole(); J.need(']'); const size_t z = t == "u8" || t == "i8" ? 1 : t == "u16" || t == "i16" ? 2 : t == "u32" || t == "i32" || t == "f32" ? 4 : 0; if (!z || n < 0 || at + z * n > d.size()) throw Bad{q + ": broken, or cut short"};
#define TAKE_(name, T, g) if (q == #name) { if (t != typeName<T>() || (R.n[g] >= 0 && R.n[g] != n)) throw Bad{q + ": of the wrong type or length"}; R.n[g] = n; R.name = azero<T>((u32)n); memcpy(R.name, d.data() + at, z * n); }
        WAYS_IN(TAKE_)
#undef TAKE_
        at += (z * n + 3) & ~(size_t)3; } while (J.is(',')); J.need('}'); } had |= 16; }
    else J.skip(); } while (J.is(',')); J.need('}'); if (had != 31) throw Bad{"header: something is missing"};
#define THERE_(name, T, g) if (!R.name) throw Bad{string("no ") + #name};
  WAYS_IN(THERE_)
#undef THERE_
  R.chars = (i32)text.size(); R.text = azero<u8>((u32)R.chars); memcpy(R.text, text.data(), text.size()); return R;
}
int main(int n, char** v) {
  bool sizes = false; vector<string> A; for (int k = 1; k < n; k++) if (string(v[k]) == "--sizes") sizes = true; else A.push_back(v[k]); if (A.size() < 2 || A.size() > 3) { fprintf(stderr, "ways <pipeline's folder> <new folder> [<folder of squares there are>] [--sizes]\n"); return 2; }
  vector<string> F; for (const auto& f : fs::directory_iterator(A[0])) { const string b = f.path().filename(); int a, c, z = 0; if (sscanf(b.c_str(), "%d_%d%n", &a, &c, &z) == 2 && (b.substr((size_t)z) == ".gz" || b.substr((size_t)z) == ".bin.gz") && (A.size() < 3 || fs::exists(A[2] + "/" + b.substr(0, (size_t)z) + ".gz"))) F.push_back(b); }
  std::sort(F.begin(), F.end()); if (F.empty()) { fprintf(stderr, "ways: no files in %s\n", A[0].c_str()); return 1; } fs::create_directories(A[1]); if (fs::equivalent(A[0], A[1])) { fprintf(stderr, "ways: into a folder of its own\n"); return 2; }
  std::atomic<size_t> next = 0, was = 0, is = 0, out = 0; std::atomic<int> bad = 0; std::mutex M; std::map<string, size_t> by; vector<std::thread> T; for (int t = 0; t < 4; t++) T.emplace_back([&] { for (size_t k; (k = next++) < F.size();) { const string& f = F[k]; try {
      rooms.clear(); const string d = gunzip(A[0] + "/" + f); Raw R = plain(d); int a, c; sscanf(f.c_str(), "%d_%d", &a, &c); if (a != R.a || c != R.c) throw Bad{"it is another square"}; Out io; const string p = packed(R, io), z = gzip(p), to = A[1] + "/" + std::to_string(a) + "_" + std::to_string(c) + ".gz";
      FILE* h = fopen(to.c_str(), "wb"); if (!h || fwrite(z.data(), 1, z.size(), h) != z.size() || fclose(h)) throw Bad{"cannot be written"}; was += fs::file_size(A[0] + "/" + f); is += z.size(); out += p.size();
      if (sizes) { std::map<string, size_t> m; int i = 0; for (const auto& q : io.cols) { char b[8]; snprintf(b, 8, "%03d ", i++); m[b + string(q.name)] += gzip(q.b).size() - 20; } string w; for (const u16 u : io.wide) w += (char)u; m["wide low"] = gzip(w).size() - 20; w.clear(); for (const u16 u : io.wide) w += (char)(u >> 8); m["wide high"] = gzip(w).size() - 20; m["names"] = gzip(string((char*)R.text, (size_t)R.chars)).size() - 20; m["wides"] = io.wide.size(); m["written out"] = R.flags; std::lock_guard<std::mutex> g(M); for (const auto& [q, b] : m) by[q] += b; }
    } catch (const Bad& e) { bad++; fprintf(stderr, "ways: %s: %s\n", f.c_str(), e.why.c_str()); } } }); for (auto& t : T) t.join();
  for (const auto& [q, b] : by) printf("%-16s %.3f\n", q.c_str(), b / 1e6); printf("%zu squares' ways, %.1f MB -> %.1f MB (%.1f unpacked)\n", F.size() - (size_t)bad, was / 1e6, is / 1e6, out / 1e6); return bad ? 1 : 0;
}
