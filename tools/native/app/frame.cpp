// The frame of the native app: one thread that has the core, the clock and the game; the window that comes and goes; touches and numbers that arrive from others.
//   the thread   lives as long as the process, whatever happens to the activity: what was loaded stays loaded
//   the window   window(surface) and window(null) return when the core has taken it or let it go (Android takes the old one away as surfaceDestroyed returns)
//   the clock    a frame a refresh (Choreographer), while there's a window and the app is in front; the time away isn't played
//   the numbers  one block, laid out as page.js has it: { i32 the page's count, i32 ours, 8 bytes, 64 doubles from the page, 64 for it }. An odd count: being written.
//                (the test page's own; the game's go through the border) In memory shared with the page if the web view has it, else copied in and out by calls (Main.java)
//   the border   kern/border.h, whole: the page's thread brings a block and takes the newest packet (cross), under a lock held only for that; the frame hears it at its start and puts out
//                its own at its end. Neither waits for the other's work
#include "frame.h"
#include "speakerHost.h"
#include "pictures.h"
#include "placeHost.h"
#include "run.h"
#ifdef SKY_REC
#include "rec.h"
#include "thumbs.h"
Rec REC; Thumbs EYES;
/* a flight's camera flown again (rec.py path): from two seconds after a flight has begun, by the clock, over the page's own numbers for a test's camera (game.cpp held) */
struct Again { std::mutex lock; std::vector<float> way; double from = 0; size_t k = 0; enum { N = 9 };
    void step(double* in, double now, bool flies) {
        std::lock_guard<std::mutex> l(lock); const size_t n = way.size() / N; if (n < 2) return; if (!flies) { from = 0; k = 0; return; } if (!from) from = now + 2000; const double t = (now - from) / 1000; if (t < 0) return;
        const float* w = way.data(); while (k + 2 < n && w[(k + 1) * N] <= t) k++; const float *a = w + k * N, *b = a + N; if (t > w[(n - 1) * N]) { way.clear(); return; } /* (over: the vehicle's own again) */
        const double u = std::min(1.0, std::max(0.0, (t - a[0]) / std::max(1e-4, double(b[0] - a[0])))); double dot = 0, len = 0; for (int i = 4; i < 8; i++) dot += double(a[i]) * b[i]; in[8] = 1;
        for (int i = 1; i < N; i++) in[8 + i] = a[i] * (1 - u) + (i >= 4 && i < 8 && dot < 0 ? -b[i] : b[i]) * u; for (int i = 12; i < 16; i++) len += in[i] * in[i]; len = sqrt(len); for (int i = 12; i < 16; i++) in[i] /= len;
    }
} AGAIN;
#endif
#include "sg_native.h"
#include "sg_platform.h"
#include "skygfx.h"
#include <android/asset_manager_jni.h>
#include <android/choreographer.h>
#include <android/log.h>
#include <android/looper.h>
#include <android/native_window_jni.h>
#include <atomic>
#include <condition_variable>
#include <deque>
#include <functional>
#include <mutex>
#include <string.h>
#include <thread>
#include <time.h>
#include <vector>
#define LOG(...) __android_log_print(ANDROID_LOG_INFO, "SkyFrame", __VA_ARGS__)
extern "C" { void game_pfWindow(int samples); void* game_borderNew(); void* game_borderAt(void*, int); void game_borderIn(void*); void game_borderHear(void*); void game_borderOut(void*, double, double); void game_borderTakes(void*, uint32_t); uint32_t game_borderGives(void*); void game_borderGone(void*); }
namespace {
void* gBorder = nullptr; std::mutex gCross; const uint32_t ROOM = 1 << 16; /* (border.h BLOCK) */
double now() { timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e3 + t.tv_nsec * 1e-6; }

struct Block { std::atomic<int32_t> page, native; int32_t pad[2]; double in[NUMBERS], out[NUMBERS]; };
static_assert(sizeof(Block) == 16 + 2 * 8 * NUMBERS);
Block gOwn{}; std::atomic<Block*> gBlock{ &gOwn }; std::mutex gCopy; /* (gCopy: the copied way only: a call in is one writer, the frame another) */
/* (a double at a time, relaxed: the other side may be writing, and the counts say whether to believe it) */
void take(double* d, const double* s) { for (int i = 0; i < NUMBERS; i++) __atomic_load(&s[i], &d[i], __ATOMIC_RELAXED); }
void give(double* d, const double* s) { for (int i = 0; i < NUMBERS; i++) __atomic_store(&d[i], const_cast<double*>(&s[i]), __ATOMIC_RELAXED); }

struct App {
    std::mutex lock; std::condition_variable done; std::deque<std::function<void()>> jobs; std::vector<Touch> touches; ALooper* loop = nullptr; bool started = false;
    /* the thread's own */
    ANativeWindow* win = nullptr; AAssetManager* files = nullptr; bool core = false, front = false, asked = false; int w = 0, h = 0, pw = 0, ph = 0; bool smooth = true; uint32_t can = 0; /* (samples a window can have: asked once, for it waits for all that is being drawn) */ double last = 0, t = 0, in[NUMBERS]{}, out[NUMBERS]{};
    uint32_t frames = 0, drawn = 0, windows = 0, torn = 0, errors = 0, nTouch[4] = {}, away = 0; std::string error; float at[2] = {}; uint32_t lost = 0; /* (the graphics are gone: sg_native.h) */ int nw = 0, nh = 0, sizings = 0; uint32_t seen = 0; /* (nw, nh: the size after the next picture, 0: this one; seen: the last frame known to have been on the screen) */ std::vector<uint8_t> ev = std::vector<uint8_t>(1 << 16);

    void run() { loop = ALooper_prepare(0); { std::lock_guard<std::mutex> l(lock); started = true; } done.notify_all(); for (;;) { ALooper_pollOnce(-1, 0, 0, 0); for (;;) { std::function<void()> j; { std::lock_guard<std::mutex> l(lock); if (jobs.empty()) break; j = std::move(jobs.front()); jobs.pop_front(); } j(); } } }
    void start() { std::unique_lock<std::mutex> l(lock); if (loop) return; std::thread([this] { { std::lock_guard<std::mutex> c(gCross); gBorder = game_borderNew(); } run(); }).detach(); /* (the game's memory is its thread's alone) */ done.wait(l, [this] { return started; }); }
    void post(std::function<void()> j) { { std::lock_guard<std::mutex> l(lock); jobs.push_back(std::move(j)); } ALooper_wake(loop); }
    void call(std::function<void()> j) { bool did = false; post([&] { j(); { std::lock_guard<std::mutex> l(lock); did = true; } done.notify_all(); }); std::unique_lock<std::mutex> l(lock); done.wait(l, [&] { return did; }); }

    void window(ANativeWindow* n, int width, int height) {
        if (lost) { if (n) ANativeWindow_release(n); return; }
        if (n && core && n == win && width == w && height == h) { ANativeWindow_release(n); return; }
        if (n && !core) { const int rc = sg_create(n, uint32_t(width), uint32_t(height), 1); if (rc) { LOG("no core: %s", sg_last_error()); ANativeWindow_release(n); return; } core = true; can = sg_native_samples(); game_pfWindow(int(can)); patient(); gameMake(files); picturesOpen();
#ifdef SKY_REC
            sg_native_swapping([](void* d, void* q, uint32_t n) { EYES.swap(d, q, n); });
#endif
        }
        else if (core && sg_native_window(n, uint32_t(width), uint32_t(height))) LOG("window: %s", sg_last_error());
        if (win) ANativeWindow_release(win); win = n; if (!n) { away++; return; }
        windows++; w = width; h = height; pw = ph = nw = nh = 0; sized(); last = 0; ask();
    }
    /* no frame while two are still with the GPU, however long it takes over them. The core's own rule draws one all the same after a quarter to a whole second, for browsers whose fences may never tell; Android's
       do, and with a GPU slower than that the frames queued up by the hundred: the web view, which draws with the same GPU, then heard no finger for minutes and showed what was long past */
    void patient() { struct { SgRecordHeader r; SgFramePolicy v; } q{ { SG_OP_FRAME_POLICY, 0, sizeof(SgFramePolicy) }, { SG_FRAME_PENDING, 2, 10000, 0 } }; sg_tape((const uint8_t*)&q, sizeof q, 1); }
    /* the picture as big as the game wants it, the screen stretching it over the window */
    void sized() {
        const double k = std::min(1.0, std::max(0.2, gameShare())); const int tw = std::max(1, int(w * k + 0.5)), th = std::max(1, int(h * k + 0.5)); if (nw || (tw == pw && th == ph)) return; const bool again = pw != 0;
        /* (the core draws on a thread of its own: a frame still on its way there was made for the old size, and would lie shifted in a buffer of the new one, for one refresh. So that thread changes it, between this picture and the next: resized()) */
        if (again && !sg_native_misfits()) { nw = tw; nh = th; sizings++; sg_native_resize(win, uint32_t(nw), uint32_t(nh)); return; }
        /* (never "as the window is": Android then doesn't stretch, and refuses whatever is still to come of another size) */
        pw = tw; ph = th; const auto size = [&] { ANativeWindow_setBuffersGeometry(win, pw, ph, 0); };
        /* (with a driver that is a buffer ahead: all of it finished first, and the window taken again. The size once more after: letting a window go makes it forget that its buffers are to be stretched) */
        if (again) sg_native_finish(); size(); if (again) { if (sg_native_window(win, uint32_t(w), uint32_t(h))) LOG("window: %s", sg_last_error()); sg_native_finish(); size(); }
        view();
    }
    /* a picture has been drawn: the last of the old size, if that is to change */
    void resized() { if (!nw) return; pw = nw; ph = nh; nw = nh = 0; view(); }
    void view() {
        struct { SgRecordHeader r; SgViewport v; } q{ { SG_OP_VIEWPORT, 0, sizeof(SgViewport) }, { 0, 0, 0, uint32_t(pw), uint32_t(ph) } }; sg_tape((const uint8_t*)&q, sizeof q, 1);
    }
    /* Settings > Smooth edges: the window taken again with its four samples, or without (nothing else has to start again) */
    void edges(bool on) { if (on == smooth) return; smooth = on; sg_native_smooth(on); if (sg_native_window(win, uint32_t(w), uint32_t(h))) LOG("window: %s", sg_last_error()); pw = ph = nw = nh = 0; sized(); }
    void ask() { if (asked || !win || !front) return; asked = true; AChoreographer_postFrameCallback64(AChoreographer_getInstance(), [](int64_t ns, void* me) { ((App*)me)->tick(ns * 1e-6); }, this); }
    void tick(double ms) {
        asked = false; if (!win || !front || lost) return; ask(); /* (at once: a frame that runs long doesn't miss the refresh after) */
        const double dt = last ? std::min(0.1, std::max(0.0, (ms - last) / 1e3)) : 1 / 60.0; last = ms; t += dt; frames++;
        std::vector<Touch> now_; { std::lock_guard<std::mutex> l(lock); now_.swap(touches); } for (auto& q : now_) { nTouch[q.what]++; if (q.what < 3) { at[0] = q.x; at[1] = q.y; } }
        Block* b = gBlock; { double v[NUMBERS]; const bool own = b == &gOwn; if (own) gCopy.lock(); const int32_t c = b->page.load(std::memory_order_acquire); take(v, b->in); std::atomic_thread_fence(std::memory_order_acquire); if (!(c & 1) && b->page.load(std::memory_order_relaxed) == c) memcpy(in, v, sizeof in); else torn++; if (own) gCopy.unlock(); } /* (caught in the middle of being written: last frame's do) */
#ifdef SKY_REC
        const double gap = recLast ? ms - recLast : 0, cpu0 = Rec::cpuNow(); recLast = ms; AGAIN.step(in, now(), REC.at[Rec::state] == 2);
#endif
        const double t0 = now(); sized(); const Frame f{ dt, t, now(), w, h, pw, ph, now_.data(), int(now_.size()), in, out, sg_frame_ready() != 0, windows }; { std::lock_guard<std::mutex> l(gCross); game_borderIn(gBorder); } game_borderHear(gBorder); filesDeliver();
#ifdef SKY_REC
        REC.at[Rec::border] = now() - t0;
#endif
        const bool goes = gameFrame(f); { std::lock_guard<std::mutex> l(gCross); game_borderOut(gBorder, t, now()); } if (goes) { sg_native_show(int64_t(ms * 1e6), 0); /* (shown as soon as it is done: held back to come at even times, pictures the GPU takes a whole frame's time over kept the window's few buffers, and the next ones waited to be begun: 1.499.0, on the tablet) */ sg_frame(nullptr, 0); shown(); } events();
        { const bool own = b == &gOwn; if (own) gCopy.lock(); const int32_t c = b->native.load(std::memory_order_relaxed); b->native.store(c + 1, std::memory_order_relaxed); std::atomic_thread_fence(std::memory_order_release); give(b->out, out); b->native.store(c + 2, std::memory_order_release); if (own) gCopy.unlock(); }
        if (const uint32_t why = sg_native_lost()) { LOG("graphics lost: %u", why); sg_platform_context(1); { std::lock_guard<std::mutex> l(lock); lost = why; } done.notify_all(); return; } /* (Graphics.java) */
        SgStats s; sg_stats(&s); drawn += goes && s.rendered; if (goes && s.rendered) resized(); if (s.errors > errors) { if (!errors) error = sg_last_error(); errors = s.errors; } const double d[5] = { now() - t0, s.cpuMs, double(s.draws), double(s.triangles), double(!goes || s.rendered != 0) }; runDrew(d, s.gpuMs > 0 ? s.gpuMs : 0); if (goes && s.rendered) handed += (d[0] - handed) * 0.1; edges(runSmooth());
#ifdef SKY_REC
        { double* q = REC.at; const auto set = [q](int k, double v) { q[k] = v; }; static const double from = now(); set(Rec::ms, now() - from); set(Rec::gap, gap); set(Rec::ours, d[0]); set(Rec::cpu, Rec::cpuNow() - cpu0); set(Rec::core, s.cpuMs); set(Rec::apply, s.applyMs); set(Rec::render, s.renderMs); set(Rec::corestats, s.statsMs); set(Rec::ready, f.draw); set(Rec::goes, goes); set(Rec::drew, goes && s.rendered); set(Rec::pending, s.gpuPending); set(Rec::behind, double(s.frame) - s.gpuDoneFrame); set(Rec::latency, s.gpuLatencyMs);
          set(Rec::draws, s.draws); set(Rec::ktris, s.triangles / 1e3); set(Rec::programs, s.programs); set(Rec::compiles, s.compilesPending); set(Rec::texMB, s.textureBytes / 1048576.0); set(Rec::meshMB, s.meshBytes / 1048576.0); set(Rec::errors, s.errors); set(Rec::pw, pw); set(Rec::ph, ph); set(Rec::w, w); set(Rec::h, h); set(Rec::dt, dt); set(Rec::touches, double(now_.size())); REC.row(); }
#endif
    }
    void shown() {
        SgShown v[8]; const uint32_t n = sg_native_shown(seen, v, 8); if (n) seen = v[n - 1].frame;
        /* (the chip draws one after the other: a picture's own time is from when the one before it was done, or from when it was handed over, whichever was later. Only where Android tells when it was shown, and with that when its refresh was) */
        for (uint32_t i = 0; i < n; i++) { if (v[i].shown < 0 || v[i].done < 0) { doneAt = 0; continue; } const double begun = v[i].at - v[i].shown, done = begun + v[i].done; if (doneAt > 0 && v[i].before == doneOf) runChip(took = done - std::max(doneAt, begun + handed)); doneAt = done; doneOf = v[i].frame; }
#ifdef SKY_REC
        /* (each of them between two rows is in the later one: how many, and of the last when it was done and seen after its refresh, and how long after the one before it) */
        REC.at[Rec::shows] = n; if (n) { REC.at[Rec::done] = v[n - 1].done; REC.at[Rec::shown] = v[n - 1].shown; REC.at[Rec::since] = n > 1 ? v[n - 1].at - v[n - 2].at : v[0].at - lastAt; lastAt = v[n - 1].at; } REC.at[Rec::misfits] = sg_native_misfits(); REC.at[Rec::number] = sg_native_ended() % 1000000; REC.at[Rec::kept] = sg_native_kept();
#endif
    }
    double doneAt = 0, handed = 6, took = 0; uint32_t doneOf = 0; /* (handed: ms after its refresh that a picture is with the chip) */
#ifdef SKY_REC
    double lastAt = 0;
#endif
    void events() { for (uint32_t n; (n = sg_events(ev.data(), uint32_t(ev.size())));) { if (n & SG_EVENTS_TOO_BIG) { ev.resize(n & ~SG_EVENTS_TOO_BIG); continue; } for (uint32_t a = 0; a < n;) { SgRecordHeader h; memcpy(&h, &ev[a], 8); picturesEvent(h.op, &ev[a + 8]); gameEvent(h.op, &ev[a + 8], h.size); a += 8 + h.size; } } }
#ifdef SKY_REC
    double recLast = 0;
#endif
    std::string says() {
        SgStats s{}; if (core) sg_stats(&s); uint32_t sh[7]; sg_native_shader_counts(sh); char b[960]; /* (idle: frames since one was drawn, in the hangar, where nothing moves; at_: the frame drawn last, the last the GPU is done with, whether the picture has its passes on; samples: whether they are asked for, and how many the device's windows can have) */
        snprintf(b, sizeof b, "{\"core\":%d,\"window\":%d,\"front\":%d,\"size\":[%d,%d],\"picture\":[%d,%d],\"frames\":%u,\"drawn\":%u,\"time\":%.3f,\"windows\":%u,\"away\":%u,\"torn\":%u,\"touches\":[%u,%u,%u,%u],\"at\":[%.0f,%.0f],\"in\":[%g,%g,%g],\"shared\":%d,\"made\":%u,\"kept\":%u,\"store\":[%u,%u,%u,%u,%u],\"pending\":%u,\"idle\":%u,\"at_\":[%u,%u,%u],\"samples\":[%d,%u],\"sizings\":[%d,%u],\"draws\":%u,\"triangles\":%u,\"errors\":%u,\"error\":\"%.200s\",\"game\":",
            core, win != nullptr, front, w, h, pw, ph, frames, drawn, t, windows, away, torn, nTouch[0], nTouch[1], nTouch[2], nTouch[3], at[0], at[1], in[0], in[1], in[2], gBlock != &gOwn, sh[0], sh[1], sh[2], sh[3], sh[4], sh[5], sh[6], s.compilesPending, core ? gameIdle() : 0, s.frame, s.gpuDoneFrame, s.postOn, smooth, can, sizings, sg_native_misfits(), s.draws, s.triangles, errors, error.c_str()); return b + (core ? gameSays() : std::string("null")) + "}";
    }
} A;
}
void* gameBorder() { return gBorder; }
#ifdef SKY_LOSE
#include <GLES3/gl31.h>
#include <signal.h>
#include <unistd.h>
/* a few triangles over the whole picture, each point of them a loop of a set length: some seconds' work, never without an end */
static std::atomic<int> gMuch{ 60000 };
static void tooMuch() {
    const char* v = "#version 310 es\nvoid main(){ gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }", *q = "#version 310 es\nprecision highp float; precision highp int; out vec4 o; void main(){ float x = gl_FragCoord.x; for (int i = 0; i < N; i++) x = sin(x * 1.01 + float(i)); o = vec4(x * 0.25 + 0.5); }"; std::string Q = q; Q.replace(Q.find("< N") + 2, 1, std::to_string(gMuch.load())); q = Q.c_str();
    const GLuint P = glCreateProgram(); for (int k = 0; k < 2; k++) { const GLuint s = glCreateShader(k ? GL_FRAGMENT_SHADER : GL_VERTEX_SHADER); glShaderSource(s, 1, k ? &q : &v, nullptr); glCompileShader(s); glAttachShader(P, s); } glLinkProgram(P); glUseProgram(P);
    /* (a picture of its own, waited for: what is drawn over the screen's, the next frame clears, and the chip skips it) */
    GLuint T, F; glGenTextures(1, &T); glBindTexture(GL_TEXTURE_2D, T); glTexStorage2D(GL_TEXTURE_2D, 1, GL_RGBA8, 1920, 1200); glGenFramebuffers(1, &F); glBindFramebuffer(GL_FRAMEBUFFER, F); glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, T, 0); glViewport(0, 0, 1920, 1200); glColorMask(1, 1, 1, 1);
    glBindVertexArray(0); glDisable(GL_DEPTH_TEST); glDisable(GL_CULL_FACE); glDisable(GL_SCISSOR_TEST); glDisable(GL_STENCIL_TEST); glDisable(GL_BLEND); glDisable(GL_RASTERIZER_DISCARD); for (int k = 0; k < 3; k++) glDrawArrays(GL_TRIANGLES, 0, 3); LOG("too much for the chip: sent, %x", glGetError()); const double t0 = now(); uint8_t c[4] = {}; GLint ok = 0; glGetProgramiv(P, GL_LINK_STATUS, &ok); glBindBuffer(GL_PIXEL_PACK_BUFFER, 0); glReadPixels(960, 600, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, c); LOG("too much for the chip: %d ms, %x (made: %d, picture %x, drawn %d)", int(now() - t0), glGetError(), ok, glCheckFramebufferStatus(GL_FRAMEBUFFER), c[0]);
}
#endif
#define JNI(R, name) extern "C" JNIEXPORT R JNICALL Java_com_skywright_frame_Main_##name
JNI(void, start)(JNIEnv* E, jclass, jobject assets, jstring dir, jstring materials) {
    if (A.loop) return; const char *d = E->GetStringUTFChars(dir, 0), *m = E->GetStringUTFChars(materials, 0); sg_native_shaders((std::string(d) + "/shaders").c_str(), m); E->ReleaseStringUTFChars(dir, d); E->ReleaseStringUTFChars(materials, m);
    A.files = AAssetManager_fromJava(E, E->NewGlobalRef(assets)); A.start(); /* (the process's own assets: they outlive any activity) */
}
JNI(void, window)(JNIEnv* E, jclass, jobject surface, jint w, jint h) { ANativeWindow* n = surface ? ANativeWindow_fromSurface(E, surface) : nullptr; A.call([=] { A.window(n, w, h); }); }
JNI(void, front)(JNIEnv*, jclass, jboolean on) { soundFront(on); A.call([=] { A.front = on; A.last = 0; if (on) A.ask(); }); }
JNI(void, touch)(JNIEnv*, jclass, jint id, jint what, jfloat x, jfloat y, jlong ms) { std::lock_guard<std::mutex> l(A.lock); if (A.touches.size() < 4096) A.touches.push_back({ id, what, x, y, double(ms) }); }
/* waits till the graphics are gone -> why */
JNI(jint, lost)(JNIEnv*, jclass) { std::unique_lock<std::mutex> l(A.lock); A.done.wait(l, [] { return A.lost != 0; }); return jint(A.lost); }
/* for a test, and in no player's app: they go. 0: the whole process, as Adreno's driver ends it after a real reset; 1: as if; 2: the chip is given a picture that takes it seconds, for its driver to reset it (more: a loop of that length; the tablet's chip gets through 60000) */
JNI(jboolean, lose)(JNIEnv*, jclass, jint how) {
#ifdef SKY_LOSE
    if (how == 0) kill(getpid(), SIGKILL); else if (how == 1) sg_native_lose(); else { gMuch = how == 2 ? 60000 : how; sg_native_swapping([](void*, void*, uint32_t) { sg_native_swapping(nullptr); tooMuch(); }); } return true;
#else
    return false;
#endif
}
JNI(jstring, state)(JNIEnv* E, jclass) { std::string s; A.call([&] { s = A.says(); }); return E->NewStringUTF(s.c_str()); }
/* the numbers' block: the shared one from now on (null: our own again, copied). It must stay mapped till the next call */
JNI(void, share)(JNIEnv* E, jclass, jobject buffer) { Block* b = buffer && E->GetDirectBufferCapacity(buffer) >= jlong(sizeof(Block)) ? (Block*)E->GetDirectBufferAddress(buffer) : nullptr; A.call([=] { gBlock = b ? b : &gOwn; }); }
JNI(jint, size)(JNIEnv*, jclass) { return jint(sizeof(Block)); }
/* the copied way: the page's numbers in, ours out (a thread of the web view's) */
JNI(void, swap)(JNIEnv* E, jclass, jdoubleArray in, jdoubleArray out) {
    std::lock_guard<std::mutex> l(gCopy); if (in) { E->GetDoubleArrayRegion(in, 0, std::min<jsize>(NUMBERS, E->GetArrayLength(in)), gOwn.in); gOwn.page += 2; } if (out) E->SetDoubleArrayRegion(out, 0, std::min<jsize>(NUMBERS, E->GetArrayLength(out)), gOwn.out);
}
/* the border: the page's block over, the newest packet back (a thread of the web view's). A byte a character */
static jstring crossed(JNIEnv* E, jstring block, uint32_t (*f)(uint8_t* room, uint32_t n, int k, const uint8_t*& back), int k) {
    static std::vector<jchar> c(ROOM), d; const uint32_t n = block ? uint32_t(E->GetStringLength(block)) : ROOM + 1; if (n > ROOM) return E->NewString(nullptr, 0);
    std::lock_guard<std::mutex> l(gCross); if (!gBorder) return E->NewString(nullptr, 0); uint8_t* room = (uint8_t*)game_borderAt(gBorder, 0); E->GetStringRegion(block, 0, jsize(n), c.data()); for (uint32_t i = 0; i < n; i++) room[i] = uint8_t(c[i]);
    const uint8_t* b = nullptr; const uint32_t m = f(room, n, k, b); d.resize(m); for (uint32_t i = 0; i < m; i++) d[i] = b[i]; return E->NewString(d.data(), jsize(m));
}
JNI(jstring, cross)(JNIEnv* E, jclass, jstring block) { return crossed(E, block, [](uint8_t*, uint32_t n, int, const uint8_t*& b) { game_borderTakes(gBorder, n); b = (const uint8_t*)game_borderAt(gBorder, 1); return game_borderGives(gBorder); }, 0); }
/* the same with nothing done: what it costs by size */
/* a vehicle's picture for the menu, once it is there (pictures.cpp): a byte a character; "": not yet */
JNI(void, soundOpen)(JNIEnv* E, jclass, jstring names) { const char* c = E->GetStringUTFChars(names, 0); soundOpen(c); E->ReleaseStringUTFChars(names, c); }
JNI(void, sound)(JNIEnv* E, jclass, jdoubleArray m) { double d[64]; float f[64]; const jsize n = std::min<jsize>(64, E->GetArrayLength(m)); E->GetDoubleArrayRegion(m, 0, n, d); for (int i = 0; i < n; i++) f[i] = float(d[i]); soundTell(f, n); }
JNI(jboolean, soundReady)(JNIEnv*, jclass) { return soundReady(); }
JNI(jstring, soundSays)(JNIEnv* E, jclass) { return E->NewStringUTF(soundSays().c_str()); }
uint32_t gameShaders() { uint32_t n[7]; sg_native_shader_counts(n); return n[0] + n[1]; }
JNI(jint, shaders)(JNIEnv*, jclass) { return jint(gameShaders()); }
JNI(jboolean, whole)(JNIEnv*, jclass) { return gameWhole(); }
JNI(jstring, drawn)(JNIEnv* E, jclass, jdouble id) { const std::string s = picturesTake(id); std::vector<jchar> c(s.size()); for (size_t i = 0; i < s.size(); i++) c[i] = uint8_t(s[i]); return E->NewString(c.data(), jsize(c.size())); }
JNI(jstring, echo)(JNIEnv* E, jclass, jstring block, jint bytes) { return crossed(E, block, [](uint8_t* room, uint32_t, int k, const uint8_t*& b) { b = room; return std::min(uint32_t(k), ROOM); }, std::max(0, int(bytes))); }
#ifndef SKY_REAL
/* the test: a place loaded, and let go again */
JNI(void, place)(JNIEnv* E, jclass, jstring id, jint tier) {
    const char* c = E->GetStringUTFChars(id, 0); const std::string s = c; E->ReleaseStringUTFChars(id, c);
    A.call([=] { placeLoad(s, tier, nullptr, [](std::unique_ptr<Place> P) { size_t n = 0; for (auto& q : P->photo) for (auto& l : q.levels) n += l.size(); LOG("place %s %d {\"ms\":%.0f,\"photos\":%.0f,\"blocks\":%zu,\"format\":%u,\"levels\":[%zu,%zu],\"why\":\"%s\"}", P->id.c_str(), P->tier, P->ms, P->photosMs, n, P->photo[0].format, P->photo[0].levels.size(), P->photo[1].levels.size(), P->why.c_str()); }); });
}
#endif
JNI(void, gone)(JNIEnv*, jclass) { std::lock_guard<std::mutex> l(gCross); if (gBorder) game_borderGone(gBorder); }
#ifdef SKY_REC
extern "C" JNIEXPORT jbyteArray JNICALL Java_com_skywright_frame_Rec_recTake(JNIEnv* E, jclass) { const std::vector<uint8_t> b = REC.take(); jbyteArray a = E->NewByteArray(jsize(b.size())); if (a) E->SetByteArrayRegion(a, 0, jsize(b.size()), (const jbyte*)b.data()); return a; }
extern "C" JNIEXPORT void JNICALL Java_com_skywright_frame_Rec_recMark(JNIEnv*, jclass) { REC.saw(); EYES.saw(); }
extern "C" JNIEXPORT void JNICALL Java_com_skywright_frame_Rec_recPath(JNIEnv* E, jclass, jbyteArray b) { std::vector<float> w(size_t(E->GetArrayLength(b)) / 4); E->GetByteArrayRegion(b, 0, jsize(w.size() * 4), (jbyte*)w.data()); std::lock_guard<std::mutex> l(AGAIN.lock); AGAIN.way.swap(w); }
extern "C" JNIEXPORT jbyteArray JNICALL Java_com_skywright_frame_Rec_recSeen(JNIEnv* E, jclass) { const std::vector<uint8_t> b = EYES.take(); jbyteArray a = b.empty() ? nullptr : E->NewByteArray(jsize(b.size())); if (a) E->SetByteArrayRegion(a, 0, jsize(b.size()), (const jbyte*)b.data()); return a; }
#endif
