/* What the core asks of its platform where there is no browser (skygfx.h, the hooks core_web.cpp answers on the web). Filament makes the
   context, on a thread of its own, so what a device can do is what every OpenGL ES 3.1 one the game runs on can. */
#include "skygfx.h"
#include "sg_platform.h"
#include "sg_native.h"
#include <atomic>
#include <deque>
#include <string>
#include <vector>
extern "C" void sg_platform_caps(SgPlatformCaps* out) { *out = SgPlatformCaps{ SG_CAP_FLOAT_LINEAR | SG_CAP_COLOR_FLOAT | SG_CAP_ANISOTROPY, 4, 4, 16.0f }; }

#ifdef __ANDROID__
/* ---- compiled programs kept between runs (shader_store.h) */
#include "shader_store.h"
#include <EGL/egl.h>
#include <backend/Platform.h>
#include <link.h>
namespace {
typedef unsigned GLu; typedef int GLi; typedef unsigned GLe;
std::atomic<uint32_t> gLinked{ 0 }, gLoaded{ 0 }; std::atomic<int> gFormats{ -1 };
ShaderStore gStore; std::string gPath, gMaterials; std::once_flag* gOpen = nullptr;
template <class T> T gl(const char* name) { return (T)eglGetProcAddress(name); }

/* this library's own build id: another build of the core, other shaders may come of the same material */
int buildId(dl_phdr_info* i, size_t, void* out) {
    const uintptr_t me = (uintptr_t)&buildId; bool mine = false;
    for (int k = 0; k < i->dlpi_phnum; k++) { auto const& p = i->dlpi_phdr[k]; const uintptr_t a = i->dlpi_addr + p.p_vaddr; if (p.p_type == PT_LOAD && me >= a && me < a + p.p_memsz) mine = true; }
    if (!mine) return 0;
    for (int k = 0; k < i->dlpi_phnum; k++) { auto const& p = i->dlpi_phdr[k]; if (p.p_type != PT_NOTE) continue;
        const uint8_t* a = (const uint8_t*)(i->dlpi_addr + p.p_vaddr), *e = a + p.p_memsz;
        while (a + 12 <= e) { uint32_t n[3]; memcpy(n, a, 12); const uint8_t* name = a + 12, *d = name + ((n[0] + 3) & ~3u); if (n[2] == 3 && n[0] == 4 && !memcmp(name, "GNU", 4)) { ((std::string*)out)->assign((const char*)d, n[1]); return 1; } a = d + ((n[1] + 3) & ~3u); } }
    return 1;
}
/* at the first program asked for: on a thread with the context, so the driver can be asked who it is */
void openStore() {
    std::string s; dl_iterate_phdr(buildId, &s); if (s.empty()) return; /* (a build with no id can't tell itself from the next: nothing kept) */
    auto str = gl<const unsigned char* (*)(GLe)>("glGetString"); auto num = gl<void (*)(GLe, GLi*)>("glGetIntegerv");
    for (GLe q : { 0x1F00u, 0x1F01u, 0x1F02u }) { const unsigned char* t = str(q); if (!t) return; s += '\n'; s += (const char*)t; } /* (vendor, renderer, version: Adreno's says which build of the driver) */
    GLi n = 0; num(0x87FE /* GL_NUM_PROGRAM_BINARY_FORMATS */, &n); gFormats = n; if (n < 1) return;
    s += '\n'; s += gMaterials; gStore.open(gPath.c_str(), ShaderStore::sumOf(s.data(), s.size()));
}
uint32_t linked() { return gLinked; }
}
/* Filament's calls to these two end here (this library's own come first when it is linked), to be counted, and go on to the driver's */
extern "C" __attribute__((visibility("hidden"))) void glLinkProgram(GLu p) { static auto f = gl<void (*)(GLu)>("glLinkProgram"); gLinked++; f(p); }
extern "C" __attribute__((visibility("hidden"))) void glProgramBinary(GLu p, GLe fmt, const void* d, GLi n) { static auto f = gl<void (*)(GLu, GLe, const void*, GLi)>("glProgramBinary"); gLoaded++; f(p, fmt, d, n); }

/* ---- the size of the window's buffers, changed between two frames by the thread that draws them, as the last frame of the old size goes to the screen: the next buffer it is given is of the new one */
#include <android/native_window.h>
#include <dlfcn.h>
namespace {
std::mutex gSizing; struct { ANativeWindow* win = nullptr; int w = 0, h = 0; } gNext; int gLook = 0, gW = 0, gH = 0; std::atomic<uint32_t> gMisfits{ 0 }; /* (gLook: frames whose buffer is still to be looked at) */
std::atomic<uint32_t> gAsked{ 0 }, gSwapped{ 0 }; uint32_t gLast = 0; /* (pictures ended by the core, and shown; the last one of the old size) */
std::deque<uint32_t> gEmpty; uint32_t gEnds = 0, gSwaps = 0; std::atomic<uint32_t> gKept{ 0 }; /* (under gSizing: which of all the frames ended have nothing drawn in them, how many were ended and have come to be swapped; how many were kept from the window) */
}
static std::atomic<uint32_t> gLost{ 0 }, gLose{ 0 }; static std::atomic<bool> gTells{ false }; /* (the graphics are gone: 1 the window said so, 2 the driver, 3 a test; gLose: a test asks for it; gTells: the driver was asked to tell) */
extern "C" void sgNativeSwaps(void) { std::lock_guard<std::mutex> l(gSizing); gSwapped = gAsked.load(); gNext.win = nullptr; gLook = 0; gEmpty.clear(); gEnds = gSwaps = 0; }
/* (an empty frame is told of before it is ended, a picture after: gEnds is only looked at here, on the thread that ends both) */
extern "C" void sg_platform_ended(void) { std::lock_guard<std::mutex> l(gSizing); gAsked++; gEnds++; }
extern "C" void sg_platform_empty(void) { std::lock_guard<std::mutex> l(gSizing); gEmpty.push_back(++gEnds); }
extern "C" uint32_t sg_native_kept(void) { return gKept; }
extern "C" void sg_native_resize(void* window, uint32_t w, uint32_t h) { std::lock_guard<std::mutex> l(gSizing); gNext = { (ANativeWindow*)window, int(w), int(h) }; gLast = gAsked + 1; }
extern "C" uint32_t sg_native_misfits(void) { return gMisfits; }
extern "C" uint32_t sg_native_ended(void) { return gAsked; }
static std::atomic<void (*)(void*, void*, uint32_t)> gSwapping{ nullptr };
extern "C" void sg_native_swapping(void (*f)(void*, void*, uint32_t)) { gSwapping = f; }
extern "C" __attribute__((visibility("hidden"))) EGLBoolean eglSwapBuffers(EGLDisplay d, EGLSurface s) {
    static auto f = (EGLBoolean (*)(EGLDisplay, EGLSurface))dlsym(dlopen("libEGL.so", RTLD_NOW), "eglSwapBuffers");
    { std::lock_guard<std::mutex> l(gSizing); gSwaps++; if (!gEmpty.empty() && gEmpty.front() == gSwaps) { gEmpty.pop_front(); gKept++; return EGL_TRUE; } } /* (nothing drawn: the window keeps its picture, and the buffer is the next one's) */
    const uint32_t n = ++gSwapped; if (auto look = gSwapping.load()) look(d, s, n);
    { std::lock_guard<std::mutex> l(gSizing);
      if (gLook) { EGLint w = 0, h = 0; if (eglQuerySurface(d, s, EGL_WIDTH, &w) && eglQuerySurface(d, s, EGL_HEIGHT, &h) && (w != gW || h != gH)) gMisfits++; gLook--; }
      if (gNext.win && n == gLast) { ANativeWindow_setBuffersGeometry(gNext.win, gNext.w, gNext.h, 0); gW = gNext.w; gH = gNext.h; gLook = 3; gNext.win = nullptr; } }
    /* (asked before the picture is shown as well: after a real reset, Adreno's driver ends the whole process at the next thing it is given) */
    static auto status = gl<GLe (*)()>("glGetGraphicsResetStatusEXT"); if (gTells && status && status()) { gLost = 2; return EGL_FALSE; }
    const EGLBoolean shown = f(d, s); if (!shown && eglGetError() == EGL_CONTEXT_LOST) gLost = 1; /* (Filament asks neither) */
    if (gTells && status && status()) gLost = 2; if (gLose.exchange(0)) gLost = 3; return shown;
}
/* the contexts are made so that the driver tells when the graphics chip was reset (EGL_EXT_create_context_robustness, as browsers ask): without it, what a lost one does is the driver's own business. All of them the same, or they can't share */
extern "C" __attribute__((visibility("hidden"))) EGLContext eglCreateContext(EGLDisplay d, EGLConfig c, EGLContext share, const EGLint* a) {
    static auto f = (EGLContext (*)(EGLDisplay, EGLConfig, EGLContext, const EGLint*))dlsym(dlopen("libEGL.so", RTLD_NOW), "eglCreateContext");
    const char* has = eglQueryString(d, EGL_EXTENSIONS); std::vector<EGLint> b; for (; a && *a != EGL_NONE; a += 2) { b.push_back(a[0]); b.push_back(a[1]); } const std::vector<EGLint> own = [&] { auto o = b; o.push_back(EGL_NONE); return o; }();
    if (has && strstr(has, "EGL_EXT_create_context_robustness") && (share == EGL_NO_CONTEXT || gTells)) { b.insert(b.end(), { 0x3138 /* EGL_CONTEXT_OPENGL_RESET_NOTIFICATION_STRATEGY_EXT */, 0x31BF /* EGL_LOSE_CONTEXT_ON_RESET_EXT */, EGL_NONE }); const EGLContext x = f(d, c, share, b.data()); if (x != EGL_NO_CONTEXT) { gTells = true; return x; } eglGetError(); if (share != EGL_NO_CONTEXT) return x; }
    if (share == EGL_NO_CONTEXT) gTells = false; return f(d, c, share, own.data());
}
extern "C" uint32_t sg_native_lost(void) { return gLost; }
extern "C" void sg_native_lose(void) { gLose = 1; }

extern "C" void sg_native_shaders(const char* path, const char* materials) { gPath = path ? path : ""; gMaterials = materials ? materials : ""; }
extern "C" void sg_native_shader_counts(uint32_t out[7]) {
    std::lock_guard<std::mutex> l(gStore.lock); const uint32_t v[7] = { gLinked, gLoaded, gStore.kept, gStore.missed, gStore.dropped, gStore.cut, uint32_t(gFormats < 0 ? 0 : int(gFormats)) }; memcpy(out, v, sizeof v);
}
/* core.cpp, as soon as there is an engine */
extern "C" void sgNativeEngine(void* platform) {
    gLinked = gLoaded = 0; gFormats = -1; sg_platform_program_counter(linked); gStore.close(); delete gOpen; gOpen = nullptr; if (gPath.empty()) return;
    gOpen = new std::once_flag; ((filament::backend::Platform*)platform)->setBlobFunc(
        [](const void* k, size_t nk, const void* v, size_t nv) { gStore.put(k, nk, v, nv); },
        [](const void* k, size_t nk, void* v, size_t nv) -> size_t { std::call_once(*gOpen, openStore); return gStore.get(k, nk, v, nv); });
}
#else
extern "C" void sg_native_shaders(const char*, const char*) {}
extern "C" void sg_native_shader_counts(uint32_t out[7]) { for (int i = 0; i < 7; i++) out[i] = 0; }
extern "C" void sgNativeEngine(void*) {}
extern "C" void sgNativeSwaps(void) {}
extern "C" void sg_platform_ended(void) {}
extern "C" void sg_platform_empty(void) {}
extern "C" uint32_t sg_native_kept(void) { return 0; }
extern "C" void sg_native_resize(void*, uint32_t, uint32_t) {}
extern "C" uint32_t sg_native_misfits(void) { return 0; }
extern "C" uint32_t sg_native_ended(void) { return 0; }
extern "C" void sg_native_swapping(void (*)(void*, void*, uint32_t)) {}
extern "C" uint32_t sg_native_lost(void) { return 0; }
extern "C" void sg_native_lose(void) {}
#endif
