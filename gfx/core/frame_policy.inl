/* frame_policy.inl: whether a frame Filament declines is drawn anyway (G1, #642). Included by core.cpp inside its
   anonymous namespace, after frame_stats.inl (it reads the core's own frame fences, gFrame.fences).

   Filament's Renderer::beginFrame runs its FrameSkipper (latency 2: the fence of the frame before last must have
   signalled) and returns false to skip. Its contract allows drawing anyway: the deferred begin work then runs in
   endFrame (Renderer.cpp, "the user is allowed to ignore us and render a frame anyway"). On WebGL a fence's status
   only changes between browser tasks, and Filament reads the state its last driver tick saw (the end of the previous
   sg_frame's execute), so the skipper's view of the GPU is at least one page frame old; the tablet (G1) skipped
   1336 of 2050 frames. This lets a measurement draw them, or use the core's own fences with another depth.
   The policy is the core's, not the instance's: it is kept across sg_destroy / sg_create (as STATS_CONFIG is). */

struct FramePolicy { uint32_t mode = SG_FRAME_FILAMENT; uint32_t maxPending = 2; };
FramePolicy gPolicy;

int opFramePolicy(const uint8_t* p, uint32_t size) {
    SgFramePolicy h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "FRAME_POLICY: size"); memcpy(&h, p, sizeof h);
    if (h.mode > SG_FRAME_PENDING) return fail(SG_E_VALUE, h.mode, "FRAME_POLICY: unknown mode %u", h.mode);
    if (h.mode == SG_FRAME_PENDING && (h.maxPending < 1 || h.maxPending > 8)) return fail(SG_E_VALUE, h.maxPending, "FRAME_POLICY: maxPending %u (1..8)", h.maxPending);
    gPolicy.mode = h.mode; gPolicy.maxPending = h.maxPending;
    return SG_OK;
}

/* sg_frame: Filament's beginFrame (always called: it ticks the driver, which is what updates every fence), then the
   policy. A true from beginFrame is always honoured (it expects endFrame); a false is overridden by ALWAYS, and by
   PENDING while the core's unsignalled frame fences are fewer than maxPending. */
bool framePolicyBegin() {
    bool const ok = C->renderer->beginFrame(C->swapChain);
    auto& s = C->stats;
    s.framePolicy = gPolicy.mode;
    if (ok) return true;
    s.declined++;
    if (gPolicy.mode == SG_FRAME_ALWAYS) return true;
    if (gPolicy.mode == SG_FRAME_PENDING) return gFrame.fences.size() < gPolicy.maxPending;
    return false;
}
