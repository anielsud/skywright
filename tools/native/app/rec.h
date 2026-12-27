// The recorder of the copy to try (build.sh --try with REPORT=URL; no other build has it: SKY_REC): a row of numbers a frame, sent as they are to a computer at home (Rec.java), where they are looked
// through (tools/native/rec.py). Nothing is judged here. For the frames that take long, and for the odd one that looks wrong and is gone: what was asked of the core that frame, beside the frames round it.
#pragma once
#include <mutex>
#include <stdint.h>
#include <string.h>
#include <time.h>
#include <vector>
// (the names go with the rows: rec.py reads them from the head of what it is sent)
#define REC_COLS(X) X(ms) X(gap) X(ours) X(cpu) X(border) X(run) X(draw) X(core) X(apply) X(render) X(corestats) X(ready) X(goes) X(drew) X(pending) X(behind) X(latency) X(draws) X(ktris) X(programs) X(compiles) X(texMB) X(meshMB) X(errors) \
  X(pw) X(ph) X(w) X(h) X(ex) X(ey) X(ez) X(qx) X(qy) X(qz) X(qw) X(fov) X(near) X(far) X(vx) X(vy) X(vz) X(state) X(tier) X(level) X(ratio) X(share) X(flight) X(dt) X(steps) X(waiting) X(due) X(layers) X(records) X(bytes) X(land) X(undrawn) X(touches) X(shows) X(done) X(shown) X(since) X(misfits) X(number) X(kept) X(mark)
struct Rec {
    enum { 
#define X(n) n,
        REC_COLS(X)
#undef X
        COLS };
    double at[COLS] = {}; std::mutex lock; std::vector<float> rows; int marks = 0;
    static double cpuNow() { timespec t; clock_gettime(CLOCK_THREAD_CPUTIME_ID, &t); return t.tv_sec * 1e3 + t.tv_nsec * 1e-6; }
    static double wall() { timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e3 + t.tv_nsec * 1e-6; }
    void saw() { std::lock_guard<std::mutex> l(lock); marks++; }
    void row() { std::lock_guard<std::mutex> l(lock); at[mark_()] = marks; marks = 0; if (rows.size() < size_t(COLS) * 20000) for (double v : at) rows.push_back(float(v)); }
    static int mark_() { return COLS - 1; }
    // what has gathered, and it is let go: "columns' names\n", then the rows' floats
    std::vector<uint8_t> take() {
        std::vector<float> r; { std::lock_guard<std::mutex> l(lock); r.swap(rows); } if (r.empty()) return {}; const char* names =
#define X(n) #n " "
            REC_COLS(X) "\n";
#undef X
        const size_t n = strlen(names); std::vector<uint8_t> b(n + r.size() * 4); memcpy(b.data(), names, n); memcpy(b.data() + n, r.data(), r.size() * 4); return b;
    }
};
extern Rec REC;
