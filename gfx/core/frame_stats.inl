/* frame_stats.inl: per-frame measurement, GPU progress and context loss (C2h). Included by core.cpp inside its
   anonymous namespace, after skin.inl and prewarm.inl.

   - Culling: Filament does not report what it culled, so the core repeats its test (each drawn drawable's
     object AABB through its world transform, against the camera frustum; drawables built without culling count
     as visible). That is what `visible`, `visibleTriangles` and `layerVisible` report.
   - Timing: sg_frame is split into apply (the packet), render (beginFrame/render/endFrame: Filament's CPU work)
     and execute (Engine::execute: the GL calls on single-threaded builds). statsMs is this file's own cost.
   - GPU time: Renderer::getFrameInfoHistory gives a GPU frame duration only when the GL backend has timer queries
     (it looks for "GL_EXT_disjoint_timer_query", OpenGLContext.cpp; WebGL 2 names it EXT_disjoint_timer_query_webgl2,
     so on the web it never does). The platform layer may supply its own timer (sg_platform_gpu_timer: core_web.cpp
     uses the WebGL extension directly). Without either (the tablet) gpuMs is -1 and the GPU signal is the fence
     latency below.
   - GPU progress: one Filament Fence per rendered frame (Engine::createFence: on WebGL a glFenceSync that
     Filament's driver polls each tick, OpenGLDriver::whenGpuCommandsComplete). Each sg_frame polls the oldest
     fences with a zero timeout (wait(DONT_FLUSH, 0): never blocks; a non-zero timeout aborts without threads,
     Fence.cpp) and reports SG_EV_FRAME_DONE plus stats.gpuDoneFrame / gpuLatencyMs / gpuPending.
   - Context loss: the platform layer calls sg_platform_context(). While lost no frame is begun. */

struct FrameState {
    struct Pending { Fence* fence; uint32_t frame; std::chrono::steady_clock::time_point end; };
    std::vector<Pending> fences;     /* oldest first; small (the GPU is at most a few frames behind) */
    uint32_t gpuDone = 0;
    float gpuLatency = -1;
    bool lost = false;
    uint32_t (*programs)(void) = nullptr;
    int (*timerBegin)(void) = nullptr; void (*timerEnd)(void) = nullptr; float (*timerLast)(void) = nullptr;
    bool timing = false;
    uint32_t flags = 0;          /* STATS_CONFIG */
    float cullMs = 0;
    bool stale = false;          /* G1: the context was restored after a loss: this core's GL objects died with it, so it
                                    draws nothing until it is destroyed and created again (lifecycle.html; before G1
                                    this was Filament's skipper waiting on fences that never signal, which FRAME_POLICY's
                                    escape no longer does) */
    bool deadFences = false;     /* FRAME_POLICY's SG_FRAME_TEST_DEAD_FENCES (tests): no fence is seen to signal */
};
FrameState gFrame;

using Clock = std::chrono::steady_clock;
float msBetween(Clock::time_point a, Clock::time_point b) { return std::chrono::duration<float, std::milli>(b - a).count(); }

uint32_t trianglesOf(uint8_t primitive, uint32_t count) {
    return primitive == SG_TRIANGLES ? count / 3 : primitive == SG_TRIANGLE_STRIP ? (count >= 3 ? count - 2 : 0) : 0;
}

/* after countStats(), before rendering: the frustum test */
int opStatsConfig(const uint8_t* p, uint32_t size) {
    SgStatsConfig h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "STATS_CONFIG: size"); memcpy(&h, p, sizeof h);
    if (h.flags & ~uint32_t(SG_STATS_CULLED)) return fail(SG_E_VALUE, h.flags, "STATS_CONFIG: unknown flags 0x%x", h.flags);
    gFrame.flags = h.flags;
    return SG_OK;
}

void frameStatsCull() {
    auto t0 = Clock::now();
    auto& s = C->stats;
    if (!(gFrame.flags & SG_STATS_CULLED)) {
        s.visible = s.visibleTriangles = 0xFFFFFFFFu;
        for (int i = 0; i < 8; i++) s.layerVisible[i] = 0xFFFFFFFFu;
        gFrame.cullMs = msBetween(t0, Clock::now());
        return;
    }
    auto& rm = C->engine->getRenderableManager();
    auto& tm = C->engine->getTransformManager();
    const Frustum frustum = C->camera->getFrustum();
    s.visible = 0; s.visibleTriangles = 0;
    for (int i = 0; i < 8; i++) s.layerVisible[i] = 0;
    for (uint32_t id : C->liveDrawables) {
        Drawable const& d = C->drawables.v[id];
        uint8_t on = d.shown() ? (d.layers & C->viewLayers) : 0;
        uint32_t copies = instancesDrawn(d); /* (instanced: one draw, its box covers every instance) */
        if (!on || !d.count || !copies) continue;
        { uint32_t pd, pt; if (splitCounts(d, pd, pt)) { /* (split: the parts it drew, each in the frustum: drawbox.inl) */
            s.visible += pd; s.visibleTriangles += pt; for (int b = 0; b < 8; b++) if (on & (1 << b)) s.layerVisible[b] += pd; continue; } }
        auto ri = rm.getInstance(d.e);
        if (rm.isCullingEnabled(ri)) {
            const Box world = rigidTransform(rm.getAxisAlignedBoundingBox(ri), tm.getWorldTransform(tm.getInstance(d.e)));
            if (!frustum.intersects(world)) continue;
        }
        uint32_t tris = trianglesOf(C->meshes.v[d.mesh].primitive, d.count) * copies;
        s.visible++; s.visibleTriangles += tris;
        for (int b = 0; b < 8; b++) if (on & (1 << b)) s.layerVisible[b]++;
    }
    gFrame.cullMs = msBetween(t0, Clock::now());
}

bool frameStatsCanRender() {
    if (gFrame.stale) return false;
    gFrame.timing = !gFrame.lost && gFrame.timerBegin && gFrame.timerBegin(); /* (GPU timer around render + execute) */
    return !gFrame.lost;
}

/* after rendering and execute: fence for this frame, poll older fences, GPU time, timings */
void frameStatsEnd(Clock::time_point t0, Clock::time_point t1, Clock::time_point t2, Clock::time_point t3, bool rendered) {
    if (gFrame.timing) { gFrame.timerEnd(); gFrame.timing = false; }
    auto ts = Clock::now();
    auto& s = C->stats;
    if (!rendered && !gFrame.lost) s.skipped++;
    s.applyMs = msBetween(t0, t1);
    s.renderMs = msBetween(t1, t2) - gFrame.cullMs; /* (the frustum test runs inside that window: counted in statsMs) */
    s.executeMs = msBetween(t2, t3);
    /* poll: fences signal in order, so stop at the first one still pending */
    size_t done = 0;
    for (; !gFrame.deadFences && done < gFrame.fences.size(); done++) {
        auto& f = gFrame.fences[done];
        if (f.fence->wait(Fence::Mode::DONT_FLUSH, 0) != Fence::FenceStatus::CONDITION_SATISFIED) break;
        gFrame.gpuDone = f.frame;
        gFrame.gpuLatency = msBetween(f.end, ts);
        SgEvFrameDone e{ f.frame, gFrame.gpuLatency };
        emitEvent(SG_EV_FRAME_DONE, &e, sizeof e);
        C->engine->destroy(f.fence);
    }
    gFrame.fences.erase(gFrame.fences.begin(), gFrame.fences.begin() + done);
    if (rendered && !gFrame.lost && gFrame.fences.size() < 64) /* (64: a lost or stalled GPU must not grow this) */
        if (Fence* f = C->engine->createFence()) gFrame.fences.push_back({ f, s.frame, t3 });
    s.gpuDoneFrame = gFrame.gpuDone; s.gpuLatencyMs = gFrame.gpuLatency; s.gpuPending = (uint32_t)gFrame.fences.size();
    /* GPU frame time, when the backend has timer queries */
    s.gpuMs = -1;
    auto history = C->renderer->getFrameInfoHistory(1);
    if (history.size() && history[0].gpuFrameDuration > 0) s.gpuMs = float(double(history[0].gpuFrameDuration) * 1e-6);
    else if (gFrame.timerLast) s.gpuMs = gFrame.timerLast(); /* the platform's timer (a frame or more old) */
    s.bonesUploaded = gSkin.bonesThisFrame; gSkin.bonesThisFrame = 0;
    s.statsMs = gFrame.cullMs + msBetween(ts, Clock::now());
}

uint32_t texelBytes(uint8_t format) {
    switch (format) {
        case SG_TEX_R8: return 1; case SG_TEX_RG8: return 2; case SG_TEX_RGBA16F: return 8;
        case SG_TEX_RGBA32F: case SG_TEX_RGBA32UI: return 16; default: return 4;
    }
}

/* on sg_stats: memory and object counts, current at the call (walks the tables, so only when asked, not every frame) */
void statsOnRead() {
    auto& s = C->stats;
    uint64_t mesh = 0, tex = 0;
    for (auto const& m : C->meshes.v) if (m.live) {
        for (uint32_t b : m.bufferBytes) mesh += b;
        mesh += uint64_t(m.indexCount) * m.indexSize;
    }
    for (auto const& t : C->textures.v) if (t.live)
        for (uint32_t l = 0; l < t.levels; l++) tex += uint64_t(std::max(1u, t.w >> l)) * std::max(1u, t.h >> l) * std::max(1u, t.d) * texelBytes(t.format);
    s.meshBytes = uint32_t(std::min<uint64_t>(mesh, 0xFFFFFFFFu));
    s.textureBytes = uint32_t(std::min<uint64_t>(tex, 0xFFFFFFFFu));
    s.skinBytes = gSkin.live * 16384u;
    s.skins = gSkin.live; s.skinnedDrawables = gSkin.skinned;
    s.compilesPending = gCompile.pending;
    s.programs = gFrame.programs ? gFrame.programs() : 0xFFFFFFFFu;
    s.contextLost = gFrame.lost ? 1 : 0;
    s.drawables = (uint32_t)C->liveDrawables.size();
    Engine* e = C->engine;
    s.filament[0] = (uint32_t)e->getVertexBufferCount(); s.filament[1] = (uint32_t)e->getIndexBufferCount();
    s.filament[2] = (uint32_t)e->getTextureCount();      s.filament[3] = (uint32_t)e->getMaterialCount();
    s.filament[4] = (uint32_t)e->getSkinningBufferCount(); s.filament[5] = (uint32_t)e->getBufferObjectCount();
    s.filament[6] = (uint32_t)e->getRenderTargetCount(); s.filament[7] = (uint32_t)e->getViewCount();
}

void frameStatsTeardown(Engine* e) {
    for (auto& f : gFrame.fences) e->destroy(f.fence);
    FrameState keep = gFrame;
    gFrame = FrameState{};
    gFrame.programs = keep.programs; gFrame.lost = keep.lost;
    gFrame.flags = keep.flags; gFrame.timerBegin = keep.timerBegin; gFrame.timerEnd = keep.timerEnd; gFrame.timerLast = keep.timerLast; gFrame.deadFences = keep.deadFences; /* (the counter and the lost state belong to the context, not the core) */
}

void frameStatsContext(int lost) {
    if (!lost && gFrame.lost && C) gFrame.stale = true; /* (G1: restored under a live core) */
    gFrame.lost = lost != 0;
    if (!C) return;
    SgEvContext e{ uint32_t(lost ? 1 : 0), C->stats.frame };
    emitEvent(SG_EV_CONTEXT, &e, sizeof e);
}
