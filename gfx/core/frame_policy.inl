/* frame_policy.inl: whether a frame is drawn (G1, #642). Included by core.cpp inside its anonymous namespace, after
   frame_stats.inl (it reads the core's own frame fences, gFrame.fences).

   Filament's Renderer::beginFrame runs its FrameSkipper (latency 2: the fence of the frame before last must have
   signalled) and returns false to skip. Its contract allows drawing anyway: the deferred begin work then runs in
   endFrame (Renderer.cpp, "the user is allowed to ignore us and render a frame anyway"). On WebGL a fence's status
   only changes between browser tasks, and Filament reads the state its last driver tick saw (the end of the previous
   sg_frame's execute), so the skipper's view of the GPU is at least one page frame old. The tablet (G1, run dmxv6fhl2)
   drew 14.5 frames per second with Filament's skipper, 34.1 drawing every frame and 33.1 with the core's own fences at
   depth 2, the backlog never above 1 frame: PENDING 2 is the default.

   PENDING's bound and its escape: a frame is drawn when Filament says yes or fewer than maxPending core fences are
   unsignalled. Otherwise it waits, but never for ever: once no frame has been drawn for `wait` (escapeMs, 250 by
   default) one is drawn anyway (stats.escaped), and `wait` doubles with each escape in a row, up to 4x escapeMs, back
   to escapeMs at the next ordinary draw. A context whose fences stop signalling still shows a picture (4, then 2, then
   1 frame per second); a GPU slower than the interval cannot build a queue (once `wait` exceeds its frame time the
   escapes come no faster than it finishes frames: frame.html's stall check); a page that was hidden draws its first
   frame back (the fences the last poll saw are long done, the escape is due).

   The decision needs nothing that beginFrame computes (Filament's answer is Renderer::shouldRenderFrame, which reads
   the same fence state beginFrame will: beginFrame's own driver tick only runs at the next execute), so
   sg_frame_ready can give it before the caller prepares the frame, and the sg_frame after it keeps that answer.
   The policy is the core's, not the instance's: it is kept across sg_destroy / sg_create (as STATS_CONFIG is). */

struct FramePolicy {
    uint32_t mode = SG_FRAME_PENDING; uint32_t maxPending = 2; float escapeMs = 250; uint32_t flags = 0;
    float wait = 250;                        /* the escape's interval now */
    bool drewOnce = false; Clock::time_point lastDrawn{};
    int latched = -1; bool latchedEscape = false;  /* sg_frame_ready's answer for the next sg_frame (-1: none) */
};
FramePolicy gPolicy;

int opFramePolicy(const uint8_t* p, uint32_t size) {
    SgFramePolicy h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "FRAME_POLICY: size"); memcpy(&h, p, sizeof h);
    if (h.mode > SG_FRAME_PENDING) return fail(SG_E_VALUE, h.mode, "FRAME_POLICY: unknown mode %u", h.mode);
    if (h.mode == SG_FRAME_PENDING && (h.maxPending < 1 || h.maxPending > 8)) return fail(SG_E_VALUE, h.maxPending, "FRAME_POLICY: maxPending %u (1..8)", h.maxPending);
    if (h.escapeMs > 10000) return fail(SG_E_VALUE, h.escapeMs, "FRAME_POLICY: escapeMs %u (0..10000)", h.escapeMs);
    if (h.flags & ~uint32_t(SG_FRAME_TEST_DEAD_FENCES)) return fail(SG_E_VALUE, h.flags, "FRAME_POLICY: flags 0x%x", h.flags);
    gPolicy.mode = h.mode; gPolicy.maxPending = h.mode == SG_FRAME_PENDING ? h.maxPending : 2;
    gPolicy.escapeMs = h.escapeMs ? float(h.escapeMs) : 250.f; gPolicy.wait = gPolicy.escapeMs; gPolicy.flags = h.flags;
    gFrame.deadFences = (h.flags & SG_FRAME_TEST_DEAD_FENCES) != 0;
    gPolicy.latched = -1;
    return SG_OK;
}

struct FrameDecision { bool draw; bool escape; };
/* filamentOk: beginFrame's answer, or shouldRenderFrame's (the same) when asked ahead */
FrameDecision framePolicyDecide(bool filamentOk) {
    if (gPolicy.flags & SG_FRAME_TEST_DEAD_FENCES) filamentOk = false;
    if (gPolicy.mode == SG_FRAME_ALWAYS) return { true, false };
    if (gPolicy.mode == SG_FRAME_FILAMENT) return { filamentOk, false };
    if (filamentOk || gFrame.fences.size() < gPolicy.maxPending) return { true, false };
    if (!gPolicy.drewOnce || msBetween(gPolicy.lastDrawn, Clock::now()) >= gPolicy.wait) return { true, true };
    return { false, false };
}

/* sg_frame_ready: decide now, keep it for the next sg_frame */
int32_t framePolicyReady() {
    if (!C || gFrame.lost || gFrame.stale) { gPolicy.latched = -1; return 0; }
    FrameDecision const d = framePolicyDecide(C->renderer->shouldRenderFrame());
    gPolicy.latched = d.draw ? 1 : 0; gPolicy.latchedEscape = d.escape;
    return gPolicy.latched;
}

/* sg_frame: Filament's beginFrame (always called: its driver tick is what updates every fence), then the decision (the
   one sg_frame_ready kept, else made now). A false from beginFrame may be drawn anyway (Filament's contract). A true
   the decision refuses (only possible when sg_frame_ready was asked and the caller then skipped preparing the frame;
   with real fences the two agree) is ended with nothing rendered, so the canvas keeps the last picture (a native window too: sg_platform_empty). Returns
   whether to render; framePolicyDrew follows a rendered frame. */
bool framePolicyBegin() {
    bool const ok = C->renderer->beginFrame(C->swapChain);
    auto& s = C->stats;
    s.framePolicy = gPolicy.mode;
    if (!ok) s.declined++;
    FrameDecision d = gPolicy.latched >= 0 ? FrameDecision{ gPolicy.latched == 1, gPolicy.latchedEscape } : framePolicyDecide(ok);
    gPolicy.latched = -1;
    if (!d.draw && ok) {
#ifndef __EMSCRIPTEN__
        sg_platform_empty(); /* a window has a few buffers in turn: swapped with nothing drawn it shows the one from some pictures ago */
#endif
        C->renderer->endFrame();
    }
    if (d.draw) {
        gPolicy.lastDrawn = Clock::now(); gPolicy.drewOnce = true;
        if (d.escape) { s.escaped++; gPolicy.wait = std::min(gPolicy.wait * 2, gPolicy.escapeMs * 4); }
        else gPolicy.wait = gPolicy.escapeMs;
    }
    return d.draw;
}

/* sg_create: a new core starts with no frame drawn and nothing kept (the policy itself stays) */
void framePolicyReset() { gPolicy.drewOnce = false; gPolicy.latched = -1; gPolicy.wait = gPolicy.escapeMs; }
