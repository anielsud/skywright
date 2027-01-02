// The store of compiled programs (gfx/core/shader_store.h) against what can happen to its file. On the Mac, a second:
//   clang++ -std=c++20 -O1 -Igfx/core -o /tmp/store_test tools/native/shader_store_test.cpp && /tmp/store_test
#include "shader_store.h"
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/wait.h>
static int bad; static void ok(bool v, const char* what) { if (!v) { printf("FAIL %s\n", what); bad++; } }
static std::string val(int k) { std::string s(200 + k * 37 % 5000, 0); for (size_t i = 0; i < s.size(); i++) s[i] = char(k * 31 + i * 7); return s; }
static std::string key(int k) { return "key" + std::to_string(k); }
static void put(ShaderStore& s, int k) { auto a = key(k), v = val(k); s.put(a.data(), a.size(), v.data(), v.size()); }
static int get(ShaderStore& s, int k) { static char b[8192]; auto a = key(k), v = val(k); size_t n = s.get(a.data(), a.size(), b, sizeof b); return !n ? 0 : n == v.size() && !memcmp(b, v.data(), n) ? 1 : -1; } // (-1: something, but not what was put in)
static std::string slurp(const char* p) { std::string s; FILE* f = fopen(p, "rb"); char b[4096]; for (size_t n; (n = fread(b, 1, 4096, f));) s.append(b, n); fclose(f); return s; }
static void spit(const char* p, std::string const& s) { FILE* f = fopen(p, "wb"); fwrite(s.data(), 1, s.size(), f); fclose(f); }
int main() {
    char p[] = "/tmp/storeXXXXXX"; ::close(mkstemp(p)); unlink(p);
    { ShaderStore s; ok(s.open(p, 7) && !s.dropped, "a new file"); for (int k = 0; k < 6; k++) { ok(!get(s, k), "not there yet"); put(s, k); ok(get(s, k) == 1, "there at once"); }
      char b[4]; auto a = key(0); ok(s.get(a.data(), a.size(), b, 4) == val(0).size(), "too small a buffer: the size it needs"); ShaderStore t; ok(!t.open(p, 7), "one holder at a time"); }
    { ShaderStore s; ok(s.open(p, 7) && s.kept == 6 && !s.cut, "opened again"); for (int k = 0; k < 6; k++) ok(get(s, k) == 1, "kept"); }
    const std::string whole = slurp(p);
    for (size_t n = 0; n <= whole.size(); n += 1) { // cut short anywhere: what's whole is right, and it can be written on
        spit(p, whole.substr(0, n)); { ShaderStore s; ok(s.open(p, 7), "a cut file opens"); for (int k = 0; k < 6; k++) ok(get(s, k) >= 0, "cut: never a wrong value"); if (n == whole.size() - 1) ok(s.kept == 5 && s.cut, "cut: the last one gone"); put(s, 9); }
        if (n % 97 == 0) { ShaderStore s; s.open(p, 7); ok(get(s, 9) == 1, "written on after a cut"); } }
    srand(1); for (int t = 0; t < 4000; t++) { std::string w = whole; w[rand() % w.size()] ^= 1 << rand() % 8; spit(p, w); ShaderStore s; ok(s.open(p, 7), "a spoilt file opens"); int n = 0; for (int k = 0; k < 6; k++) { int g = get(s, k); ok(g >= 0, "spoilt: never a wrong value"); n += g; } ok(n < 6, "spoilt: seen"); }
    spit(p, whole); { ShaderStore s; ok(s.open(p, 8) && s.dropped && !s.kept && !get(s, 1), "another stamp: begun again"); } ok(slurp(p).size() == 24, "and the old gone");
    { unlink(p); int all = 0; for (int day = 0; day < 40; day++) { // what is used every day stays, however much comes and goes beside it, and the file stays small
        ShaderStore s; s.KEEP = 400000; s.FULL = 640000; ok(s.open(p, 7), "a full file opens"); if (day) for (int k = 0; k < 20; k++) ok(get(s, k) == 1, "used every day: still there"); else for (int k = 0; k < 20; k++) put(s, k);
        for (int k = 0; k < 30; k++) put(s, 1000 + all++); s.close(); ok(slurp(p).size() < 900000, "no bigger than that"); ok(access((std::string(p) + ".new").c_str(), F_OK), "nothing left beside it"); }
      ShaderStore s; s.open(p, 7); ok(!get(s, 1000) && get(s, 1000 + all - 1) == 1, "the oldest gone, the newest there"); for (int k = 0; k < all; k++) ok(get(s, 1000 + k) >= 0, "never a wrong value"); } unlink(p);
    int most = 0; for (int t = 0; t < 60; t++) { // killed while writing, over and over, on one file
        pid_t c = fork(); if (!c) { ShaderStore s; s.open(p, 7); for (int k = s.kept;; k++) put(s, k % 100000); } usleep(500 + rand() % 3000); kill(c, SIGKILL); waitpid(c, 0, 0);
        ShaderStore s; ok(s.open(p, 7), "opens after a kill"); for (int k = 0; k < int(s.kept); k++) ok(get(s, k) == 1, "killed: all that's there is right"); ok(int(s.kept) >= most, "killed: nothing lost that was there"); most = s.kept; if (most > 4000) { s.close(); unlink(p); most = 0; } }
    unlink(p); printf(bad ? "%d failed\n" : "shader store: ok\n", bad); return bad != 0;
}
