/* native.inl: what only a native build has of the core (included by core.cpp, never in the web's build): sg_native.h */
extern "C" {
uint32_t sg_native_samples(void) { return C && SwapChain::isMSAASwapChainSupported(*C->engine, 4) ? 4 : 1; }
void sgNativeEngine(void* platform); /* (core_native.cpp) */
static uint32_t gNativeFlags;
void sg_native_smooth(uint32_t on) { gNativeFlags = (gNativeFlags & ~1u) | (on ? 1 : 0); }
void sg_native_finish(void) { if (C) C->engine->flushAndWait(); }
int32_t sg_native_window(void* window, uint32_t width, uint32_t height) {
    if (!C) return fail(SG_E_STATE, 0, "sg_native_window: core not created");
    if (window && (!width || !height)) return fail(SG_E_VALUE, 0, "sg_native_window: size %ux%u", width, height);
    Engine& e = *C->engine; const uint64_t smooth = (gNativeFlags & 1) && SwapChain::isMSAASwapChainSupported(e, 4) ? SwapChain::CONFIG_MSAA_4_SAMPLES : 0;
    if (C->swapChain) e.destroy(C->swapChain);
    C->swapChain = nullptr; e.flushAndWait(); /* (the old window is let go before this returns: Android takes it away then) */
    C->swapChain = window ? e.createSwapChain(window, smooth) : e.createSwapChain(16, 16, 0); /* (none: a small picture nobody sees, so that loading goes on) */
    if (!C->swapChain) return fail(SG_E_FILAMENT, 0, "sg_native_window: no swap chain");
    gPolicy.drewOnce = false; gPolicy.latched = -1; return SG_OK;
}
}
