// The recorder's eyes (rec.h; only in the copy to try): a small picture of every picture the app draws, taken as it goes to the window, the last RING of them. They tell a picture that was drawn wrong from
// one that was right and shown at the wrong time. On the thread that draws, before each swap (core_native.cpp). What it touches of the context it puts back: Filament remembers what it set.
//   sent     all it has, a moment after the player's "I just saw it", or after a picture that is unlike the two round it while those are alike (at most every 6 s), or while debug.sky.film is 1 (adb), on and on
//   a file   "SKYF", version, how many, W, H; for each { the swap's number, ms, width and height it was drawn at, how odd }; then their pixels, 565, the bottom row first
#pragma once
#include <EGL/egl.h>
#include <GLES3/gl3.h>
#include <math.h>
#include <mutex>
#include <stdint.h>
#include <string.h>
#include <sys/system_properties.h>
#include <time.h>
#include <vector>
struct Thumbs {
    enum { W = 320, H = 200, RING = 90, LATE = 4 }; struct One { uint32_t n; float ms; uint16_t w, h; float odd; }; static constexpr float ODD = 1.35f;
    GLuint tex = 0, small = 0, fb[2] = {}, pbo[LATE] = {}; int tw = 0, th = 0; One tag[LATE] = {}; bool full[LATE] = {}; uint32_t at = 0;
    std::vector<uint16_t> px = std::vector<uint16_t>(size_t(W) * H * RING); One one[RING] = {}; uint32_t n = 0, sent = 0; int due = 0; double last = 0, polled = 0; bool film = false;
    std::mutex lock; std::vector<uint8_t> out; int marks = 0;
    static double now() { timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e3 + t.tv_nsec * 1e-6; }
    void saw() { std::lock_guard<std::mutex> l(lock); marks++; }
    std::vector<uint8_t> take() { std::lock_guard<std::mutex> l(lock); std::vector<uint8_t> b; b.swap(out); return b; }
    float apart(uint32_t a, uint32_t b) const { const uint16_t *p = &px[size_t(a % RING) * W * H], *q = &px[size_t(b % RING) * W * H]; double s = 0; for (int y = 3; y < H; y += 5) for (int x = 2; x < W; x += 5) s += abs(int(p[y * W + x] >> 5 & 63) - int(q[y * W + x] >> 5 & 63)); return float(s); }
    void came(const One& t, const uint8_t* p) {
        uint16_t* d = &px[size_t(n % RING) * W * H]; for (int i = 0; i < W * H; i++, p += 4) d[i] = uint16_t((p[0] >> 3) << 11 | (p[1] >> 2) << 5 | p[2] >> 3); one[n % RING] = t; one[n % RING].odd = 0; n++;
        if (n > 2) { const float a = apart(n - 3, n - 2), b = apart(n - 2, n - 1), c = apart(n - 3, n - 1); const float odd = (a < b ? a : b) / (c + 400); one[(n - 2) % RING].odd = odd; if (odd > ODD && !due && t.ms - last > 6000) due = 25; }
        { std::lock_guard<std::mutex> l(lock); if (marks) { marks = 0; if (!due) due = 6; } }
        if (t.ms - polled > 1000) { polled = t.ms; char v[PROP_VALUE_MAX] = ""; __system_property_get("debug.sky.film", v); film = v[0] == '1'; }
        if ((due && !--due) || (film && n - sent >= RING)) send(t.ms);
    }
    void send(double ms) {
        const uint32_t k = n < RING ? n : uint32_t(RING), head[5] = { 0x46594B53, 1, k, W, H }; std::vector<uint8_t> b(sizeof head + k * (sizeof(One) + size_t(W) * H * 2)); memcpy(b.data(), head, sizeof head); size_t o = sizeof head;
        for (uint32_t i = n - k; i != n; i++, o += sizeof(One)) memcpy(&b[o], &one[i % RING], sizeof(One)); for (uint32_t i = n - k; i != n; i++, o += size_t(W) * H * 2) memcpy(&b[o], &px[size_t(i % RING) * W * H], size_t(W) * H * 2);
        last = ms; sent = n; std::lock_guard<std::mutex> l(lock); out.swap(b);
    }
    void swap(EGLDisplay d, EGLSurface s, uint32_t number) {
        EGLint w = 0, h = 0; if (!eglQuerySurface(d, s, EGL_WIDTH, &w) || !eglQuerySurface(d, s, EGL_HEIGHT, &h) || w < 200 || h < 200) return;
        GLint rf, df, tb, pb, al, rl, unit; glGetIntegerv(GL_READ_FRAMEBUFFER_BINDING, &rf); glGetIntegerv(GL_DRAW_FRAMEBUFFER_BINDING, &df); glGetIntegerv(GL_ACTIVE_TEXTURE, &unit); glGetIntegerv(GL_TEXTURE_BINDING_2D, &tb); glGetIntegerv(GL_PIXEL_PACK_BUFFER_BINDING, &pb); glGetIntegerv(GL_PACK_ALIGNMENT, &al); glGetIntegerv(GL_PACK_ROW_LENGTH, &rl); const GLboolean sc = glIsEnabled(GL_SCISSOR_TEST);
        if (sc) glDisable(GL_SCISSOR_TEST); if (!tex) { glGenTextures(1, &tex); glGenTextures(1, &small); glGenFramebuffers(2, fb); glGenBuffers(LATE, pbo); for (GLuint p : pbo) { glBindBuffer(GL_PIXEL_PACK_BUFFER, p); glBufferData(GL_PIXEL_PACK_BUFFER, W * H * 4, nullptr, GL_STREAM_READ); } glBindTexture(GL_TEXTURE_2D, small); glTexStorage2D(GL_TEXTURE_2D, 1, GL_RGBA8, W, H); glBindFramebuffer(GL_FRAMEBUFFER, fb[1]); glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, small, 0); }
        if (w != tw || h != th) { glDeleteTextures(1, &tex); glGenTextures(1, &tex); glBindTexture(GL_TEXTURE_2D, tex); glTexStorage2D(GL_TEXTURE_2D, 1, GL_RGB8, w, h); glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR); glBindFramebuffer(GL_FRAMEBUFFER, fb[0]); glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, tex, 0); tw = w; th = h; }
        /* (copied whole first: a window with four samples a pixel can be copied from, but not made smaller in one go) */
        glBindFramebuffer(GL_READ_FRAMEBUFFER, 0); glBindTexture(GL_TEXTURE_2D, tex); glCopyTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
        glBindFramebuffer(GL_READ_FRAMEBUFFER, fb[0]); glBindFramebuffer(GL_DRAW_FRAMEBUFFER, fb[1]); glBlitFramebuffer(0, 0, w, h, 0, 0, W, H, GL_COLOR_BUFFER_BIT, GL_LINEAR);
        const uint32_t k = at++ % LATE; glBindBuffer(GL_PIXEL_PACK_BUFFER, pbo[k]);
        if (full[k]) { if (const void* p = glMapBufferRange(GL_PIXEL_PACK_BUFFER, 0, W * H * 4, GL_MAP_READ_BIT)) { came(tag[k], (const uint8_t*)p); glUnmapBuffer(GL_PIXEL_PACK_BUFFER); } }
        glBindFramebuffer(GL_READ_FRAMEBUFFER, fb[1]); glPixelStorei(GL_PACK_ALIGNMENT, 4); glPixelStorei(GL_PACK_ROW_LENGTH, 0); glReadPixels(0, 0, W, H, GL_RGBA, GL_UNSIGNED_BYTE, nullptr); static const double from = now(); tag[k] = { number, float(now() - from), uint16_t(w), uint16_t(h), 0 }; full[k] = true;
        glPixelStorei(GL_PACK_ALIGNMENT, al); glPixelStorei(GL_PACK_ROW_LENGTH, rl); glBindBuffer(GL_PIXEL_PACK_BUFFER, GLuint(pb)); glBindTexture(GL_TEXTURE_2D, GLuint(tb)); glBindFramebuffer(GL_READ_FRAMEBUFFER, GLuint(rf)); glBindFramebuffer(GL_DRAW_FRAMEBUFFER, GLuint(df)); if (sc) glEnable(GL_SCISSOR_TEST);
    }
};
