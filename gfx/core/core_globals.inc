/* C2 globals: values every material reads each frame (sun, fog, time, camera origin...). Included by core.cpp inside
   its anonymous namespace, after core_views.inc.

   Filament has no user-defined global uniform block for custom materials. What stock 1.82 offers:
   - View::setMaterialGlobal(0..3, float4): four float4s per view, in Filament's per-view uniform block, which Filament
     uploads every frame anyway; materials read them with getMaterialGlobal0..3() (shaders/src/common_getters.glsl).
     Cost: nothing per material instance, nothing per frame beyond 64 bytes in a buffer already uploaded.
   - Per-instance parameters: setting the same value in every material instance re-uploads each instance's uniform
     buffer (one buffer update per instance per frame): the cost grows with the instance count (measured, see the test).
   So the core keeps 32 float4 slots:
   - slots 0-3 go to every view's material globals (or one view's, with GLOBALS flags = view id): the fast, per-view
     slots for what most shaders read per vertex;
   - all 32 slots also live in one RGBA32F 32x1 texture owned by the core, uploaded once per frame when a slot changed
     (512 bytes), and bound by the core at MI_CREATE to every instance whose material declares `sampler2d gGlobals`.
     Shaders read it with texelFetch (exact, no filtering). Cost: one sampler slot per material, one tiny upload. */

void c2GlobalsCreate() {
    auto* s = C->c2;
    s->globalsTex = Texture::Builder().width(SG_G_COUNT).height(1).levels(1).format(Texture::InternalFormat::RGBA32F)
        .sampler(Texture::Sampler::SAMPLER_2D).usage(Texture::Usage::DEFAULT).build(*C->engine);
    for (auto& g : s->globals) { g[0] = g[1] = g[2] = 0; g[3] = 1; } /* Filament's material-global default */
    s->globalsDirty = true;
}

void c2GlobalsUpload() {
    auto* s = C->c2;
    if (!s->globalsDirty || !s->globalsTex) return;
    s->globalsTex->setImage(*C->engine, 0, 0, 0, 0, SG_G_COUNT, 1, 1,
        Texture::PixelBufferDescriptor(copyBytes((const uint8_t*)s->globals, sizeof s->globals), sizeof s->globals,
            Texture::Format::RGBA, Texture::Type::FLOAT, 1, 0, 0, 0, freeCb));
    s->globalsDirty = false;
    s->globalsUploads++;
}

void c2GlobalsDestroy() {
    if (C->c2->globalsTex) C->engine->destroy(C->c2->globalsTex);
    C->c2->globalsTex = nullptr;
}

/* new views start with the current slots 0-3 */
void c2ViewGlobals(View* v) {
    for (uint32_t k = 0; k < 4; k++) { auto const& g = C->c2->globals[k]; v->setMaterialGlobal(k, float4(g[0], g[1], g[2], g[3])); }
}

int opGlobals(const uint8_t* p, uint32_t size, uint16_t view) {
    uint32_t n; if (!readAt(p, size, n) || size != 4 + 20ull * n) return fail(SG_E_RECORD, 0, "GLOBALS: size");
    VRef only{};
    if (view && !viewRef(view, only)) return fail(SG_E_DEAD, view, "GLOBALS: view %u not live", view);
    int bad = 0;
    for (uint32_t i = 0; i < n; i++) {
        SgGlobal g; memcpy(&g, p + 4 + 20 * i, 20);
        if (g.id >= SG_G_COUNT) { bad = fail(SG_E_VALUE, g.id, "GLOBALS[%u]: slot %u (0..%u)", i, g.id, SG_G_COUNT - 1); continue; }
        float4 v(g.v[0], g.v[1], g.v[2], g.v[3]);
        if (view) {
            if (g.id >= 4) { bad = fail(SG_E_VALUE, g.id, "GLOBALS[%u]: slot %u is frame-wide (per-view slots are 0-3)", i, g.id); continue; }
            only.v->setMaterialGlobal(g.id, v);
            continue;
        }
        memcpy(C->c2->globals[g.id], g.v, 16);
        C->c2->globalsDirty = true;
        if (g.id < 4) {
            C->view->setMaterialGlobal(g.id, v);
            for (auto& x : C->c2->views.v) if (x.live) x.v->setMaterialGlobal(g.id, v);
        }
    }
    return bad;
}

/* MI_CREATE hook: bind the globals texture where the material declares it */
void c2MiCreated(uint32_t miId) {
    Mi* mi = C->mis.get(miId);
    Mat* m = mi ? C->materials.get(mi->material) : nullptr;
    if (!m || !C->c2->globalsTex || !m->m->hasParameter("gGlobals")) return;
    size_t n = m->m->getParameterCount();
    std::vector<Material::ParameterInfo> info(n); m->m->getParameters(info.data(), n);
    for (auto const& pi : info) {
        if (strcmp(pi.name, "gGlobals")) continue;
        if (!pi.isSampler || pi.samplerType != backend::SamplerType::SAMPLER_2D) {
            fail(SG_E_VALUE, miId, "MI_CREATE: material %u declares gGlobals, but not as sampler2d: not bound", mi->material);
            return;
        }
        mi->mi->setParameter("gGlobals", C->c2->globalsTex, TextureSampler(TextureSampler::MinFilter::NEAREST, TextureSampler::MagFilter::NEAREST));
    }
}
