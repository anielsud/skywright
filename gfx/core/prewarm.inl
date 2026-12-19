/* prewarm.inl: material pre-warm (C2h, MATERIAL_COMPILE). Included by core.cpp inside its anonymous namespace.

   MATERIAL_COMPILE maps to Material::compile(priority, variants, nullptr, callback). The callback (Filament runs
   it on this thread, from Engine::execute, once every requested program is ready) becomes an SG_EV_COMPILED event.
   What compile() does depends on the GL backend's compile mode (ShaderCompilerService.cpp, init()):
   - WebGL with KHR_parallel_shader_compile (desktop Chrome): ASYNCHRONOUS. Every program is compiled and linked at
     once; the driver works on them in the background and Filament polls COMPLETION_STATUS each frame.
   - WebGL without it (the tablet's Adreno 619): SYNCHRONOUS, "amortized": one program is compiled and linked per
     tick, then 16 ticks pass before the next (NUM_TICKS_BETWEEN_PROGRAMS, MAX_NUM_SYNCHRONOUS_PROGRAMS_PER_FRAME),
     so N programs take about 17 N frames. A draw that needs a program still queued compiles it at once
     (compilePendingSynchronousProgramNow), which is the stall pre-warming exists to avoid.
   gfx/test/prewarm.html measures both modes in Chrome (it hides the extension from the core for the second). */

/* append one event (header + payload) to the queue the caller drains with sg_events */
void emitEvent(uint16_t op, const void* payload, uint32_t size) {
    if (!C || C->events.size() >= (4u << 20)) return;
    uint32_t padded = (size + 3) & ~3u;
    SgRecordHeader h{ op, 0, padded };
    size_t at = C->events.size();
    C->events.resize(at + sizeof h + padded, 0);
    memcpy(&C->events[at], &h, sizeof h);
    memcpy(&C->events[at + sizeof h], payload, size);
}

static_assert(sizeof(SgMaterialCompile) == 8 && sizeof(SgEvCompiled) == 16, "compile records");

struct CompileState { uint32_t pending = 0; };
CompileState gCompile;

int opMaterialCompile(const uint8_t* p, uint32_t size, uint16_t flags) {
    SgMaterialCompile h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "MATERIAL_COMPILE: size"); memcpy(&h, p, sizeof h);
    Mat* m = C->materials.get(h.material);
    if (!m) return fail(SG_E_DEAD, h.material, "MATERIAL_COMPILE: material %u not live", h.material);
    const UserVariantFilterMask all = UserVariantFilterMask(UserVariantFilterBit::ALL);
    if (h.variants & ~uint32_t(all)) return fail(SG_E_VALUE, h.material, "MATERIAL_COMPILE: variant bits 0x%x outside 0x%x", h.variants, uint32_t(all));
    const UserVariantFilterMask variants = h.variants ? UserVariantFilterMask(h.variants) : all;
    const auto priority = (flags & 1) ? backend::CompilerPriorityQueue::HIGH : backend::CompilerPriorityQueue::LOW;
    const uint32_t id = h.material, mask = h.variants;
    const auto t0 = std::chrono::steady_clock::now();
    gCompile.pending++;
    m->m->compile(priority, variants, nullptr, [id, mask, t0](Material*) {
        /* (the Material pointer may be dead if the caller destroyed it meanwhile: only the id is used) */
        if (gCompile.pending) gCompile.pending--;
        if (!C) return;
        SgEvCompiled e{ id, mask, C->stats.frame,
                        std::chrono::duration<float, std::milli>(std::chrono::steady_clock::now() - t0).count() };
        emitEvent(SG_EV_COMPILED, &e, sizeof e);
    });
    return SG_OK;
}
