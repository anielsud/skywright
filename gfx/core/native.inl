/* native.inl: what only a native build has of the core (included by core.cpp, never in the web's build): sg_native.h */
#include "sg_native.h"
extern "C" {
uint32_t sg_native_samples(void) { return C && SwapChain::isMSAASwapChainSupported(*C->engine, 4) ? 4 : 1; }
void sgNativeEngine(void* platform); void sgNativeSwaps(void); /* (core_native.cpp; the second: nothing is on its way to the window) */
static uint32_t gNativeFlags;
void sg_native_smooth(uint32_t on) { gNativeFlags = (gNativeFlags & ~1u) | (on ? 1 : 0); }
uint32_t sg_native_making(void) { return C ? gCompile.pending + uint32_t(gWarm.queue.size() - gWarm.asked) : 0; }
void sg_native_turn(void) { if (!C) return; warmAsk(); C->engine->flush(); C->engine->pumpMessageQueues(); C->stats.compilesPending = warmLeft(); }
void sg_native_finish(void) { if (C) C->engine->flushAndWait(); }
int32_t sg_native_window(void* window, uint32_t width, uint32_t height) {
    if (!C) return fail(SG_E_STATE, 0, "sg_native_window: core not created");
    if (window && (!width || !height)) return fail(SG_E_VALUE, 0, "sg_native_window: size %ux%u", width, height);
    Engine& e = *C->engine; const uint64_t smooth = (gNativeFlags & 1) && SwapChain::isMSAASwapChainSupported(e, 4) ? SwapChain::CONFIG_MSAA_4_SAMPLES : 0;
    if (C->swapChain) e.destroy(C->swapChain);
    C->swapChain = nullptr; e.flushAndWait(); sgNativeSwaps(); /* (the old window is let go before this returns: Android takes it away then) */
    C->swapChain = window ? e.createSwapChain(window, smooth) : e.createSwapChain(16, 16, 0); /* (none: a small picture nobody sees, so that loading goes on) */
    if (!C->swapChain) return fail(SG_E_FILAMENT, 0, "sg_native_window: no swap chain");
    gPolicy.drewOnce = false; gPolicy.latched = -1; return SG_OK;
}
void sg_native_show(int64_t refresh, int64_t show) { if (!C) return; C->renderer->setVsyncTime(uint64_t(refresh)); if (show > 0) C->renderer->setPresentationTime(show); }
uint32_t sg_native_shown(uint32_t after, SgShown* out, uint32_t most) {
    if (!C) return 0;
    auto h = C->renderer->getFrameInfoHistory(8); uint32_t n = 0; /* (newest first) */
    for (size_t i = h.size(); i-- > 0 && n < most;) {
        auto const& f = h[i]; if (int32_t(f.frameId - after) <= 0) continue;
        if (f.displayPresent == Renderer::FrameInfo::PENDING) break; /* (and none after it either) */
        const bool told = f.displayPresent > 0; out[n++] = { f.frameId, i + 1 < h.size() ? h[i + 1].frameId : 0, f.gpuFrameComplete > f.vsync ? float(double(f.gpuFrameComplete - f.vsync) * 1e-6) : -1.f, told ? float(double(f.displayPresent - f.vsync) * 1e-6) : -1.f, told ? double(f.displayPresent) * 1e-6 : 0 };
    }
    return n;
}
}
