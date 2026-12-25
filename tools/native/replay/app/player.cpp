// A recording played by the render core as native code (README.md in the folder above; play.js is the browser's, step for step the same).
#include <android/choreographer.h>
#include <android/looper.h>
#include <android/native_window_jni.h>
#include <jni.h>
#include <time.h>
#include <unistd.h>
#include <zlib.h>
#include <algorithm>
#include <string>
#include <vector>
#include "skygfx.h"
#include "sg_native.h"
typedef std::vector<float> List;
static double now(clockid_t c = CLOCK_MONOTONIC) { timespec t; clock_gettime(c, &t); return t.tv_sec * 1e3 + t.tv_nsec * 1e-6; }
struct Entry { uint32_t kind, bytes, count; const uint8_t* p; };
struct Reader { gzFile f; std::vector<uint8_t> b; bool next(Entry& e) { if (gzread(f, &e, 12) != 12) return false; b.resize(e.bytes); if (e.bytes && gzread(f, b.data(), e.bytes) != int(e.bytes)) return false; e.p = b.data(); return true; } };
static uint32_t errors; static std::string firstError;
static void drain() { static uint8_t b[1 << 16]; while (sg_events(b, sizeof b)) {} SgStats s; sg_stats(&s); if (s.errors > errors) { if (!errors) firstError = sg_last_error(); errors = s.errors; } }
static std::string list(const char* k, List const& v) { std::string s = std::string(",\"") + k + "\":["; char t[24]; for (size_t i = 0; i < v.size(); i++) { snprintf(t, sizeof t, i ? ",%.2f" : "%.2f", v[i]); s += t; } return s + "]"; }

struct Run {
    std::vector<uint8_t> data; std::vector<Entry> all; size_t at = 0; double last = 0; uint32_t ticks = 0; bool done = false; List gap, core, cpu, gpu; SgStats s{};
    void tick(double vsync) { // one refresh: the next frame's records if the core will draw, then its frame, as src/gfx/coreLoop.js
        const double t0 = now(), c0 = now(CLOCK_THREAD_CPUTIME_ID); ticks++;
        if (sg_frame_ready()) for (bool frame = false; at < all.size() && !frame; at++) { const Entry& e = all[at]; if (e.count) sg_tape(e.p, e.bytes, e.count); frame = e.kind == 2; }
        sg_frame(nullptr, 0); const double t1 = now(), c1 = now(CLOCK_THREAD_CPUTIME_ID); sg_stats(&s);
        if (s.rendered) { if (last) gap.push_back(vsync - last); last = vsync; core.push_back(t1 - t0); cpu.push_back(c1 - c0); gpu.push_back(s.gpuMs); } drain(); done = at >= all.size();
    }
    static void vsync(int64_t t, void* me) { Run* r = (Run*)me; r->tick(t * 1e-6); if (!r->done) AChoreographer_postFrameCallback64(AChoreographer_getInstance(), vsync, me); }
};

extern "C" JNIEXPORT jstring JNICALL Java_com_skywright_replay_Main_play(JNIEnv* E, jclass, jobject surface, jstring path, jint w, jint h) {
    ANativeWindow* win = ANativeWindow_fromSurface(E, surface); const char* file = E->GetStringUTFChars(path, 0); Reader R{gzopen(file, "rb"), {}};
    uint32_t end[2] = {}; if (FILE* f = fopen(file, "rb")) { fseek(f, -8, SEEK_END); fread(end, 4, 2, f); fclose(f); } sg_native_shaders((std::string(file) + ".shaders").c_str(), std::to_string(end[0]).c_str()); /* (a recording's materials are in it: its gzip check stands for them) */ E->ReleaseStringUTFChars(path, file); gzbuffer(R.f, 1 << 20);
    ALooper_prepare(0); ANativeWindow_setFrameRate(win, 90, 0); errors = 0; firstError.clear();
    const double t0 = now(); int rc = sg_create(win, w, h, 1); const double made = now() - t0; if (rc) return E->NewStringUTF((std::string("{\"failed\":\"") + sg_last_error() + "\"}").c_str());
    Entry e; double load = 0; uint32_t frames = 0;
    while (R.next(e) && e.kind != 3) { const double t = now(); if (e.count) sg_tape(e.p, e.bytes, e.count); if (e.kind == 2) { sg_frame(nullptr, 0); frames++; } load += now() - t; drain(); }
    Run r; std::vector<size_t> off; while (R.next(e)) { off.push_back(r.data.size()); r.data.insert(r.data.end(), e.p, e.p + e.bytes); r.all.push_back(e); } gzclose(R.f); for (size_t i = 0; i < off.size(); i++) r.all[i].p = r.data.data() + off[i];
    const double t2 = now(); SgStats s{}; int still = 0; uint32_t forced = ~0u; while (still < 30 && now() - t2 < 180000) { sg_frame(nullptr, 0); sg_stats(&s); still = s.compilesPending || s.escaped != forced ? 0 : still + s.rendered; forced = s.escaped; drain(); usleep(4000); } const double settle = now() - t2;
    const double g0 = now(), p0 = now(CLOCK_PROCESS_CPUTIME_ID); AChoreographer_postFrameCallback64(AChoreographer_getInstance(), Run::vsync, &r); while (!r.done) ALooper_pollOnce(-1, 0, 0, 0); const double secs = (now() - g0) / 1e3, all = now(CLOCK_PROCESS_CPUTIME_ID) - p0;
    uint32_t sh[7]; sg_native_shader_counts(sh); char head[900]; snprintf(head, sizeof head, "{\"samples\":%u,\"createMs\":%.0f,\"loadMs\":%.0f,\"loadFrames\":%u,\"settleMs\":%.0f,\"secs\":%.2f,\"ticks\":%u,\"drawn\":%zu,\"allThreadsMs\":%.2f,\"draws\":%u,\"triangles\":%u,\"errors\":%u,\"escaped\":%u,\"shadersMade\":%u,\"shadersKept\":%u,\"shaderStore\":[%u,%u,%u,%u,%u],\"error\":\"%s\"", sg_native_samples(), made, load, frames, settle, secs, r.ticks, r.core.size(), all / std::max<size_t>(1, r.core.size()), r.s.draws, r.s.triangles, errors, r.s.escaped, sh[0], sh[1], sh[2], sh[3], sh[4], sh[5], sh[6], firstError.c_str());
    std::string out = head + list("gap", r.gap) + list("core", r.core) + list("cpu", r.cpu) + list("gpu", r.gpu) + "}"; usleep(300000); ANativeWindow_release(win); return E->NewStringUTF(out.c_str());
}
extern "C" JNIEXPORT void JNICALL Java_com_skywright_replay_Main_close(JNIEnv*, jclass) { sg_destroy(); }
