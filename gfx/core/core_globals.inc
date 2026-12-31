/* C2 globals: values every material reads each frame (sun, fog, sky light, exposure...). Included by core.cpp inside
   its anonymous namespace, after core_views.inc. gfx/INTERFACE.md section 7 is the contract.

   Filament has no user-defined global uniform block for custom materials. What stock 1.82 offers:
   - View::setMaterialGlobal(0..3, float4): four float4s per view, in Filament's per-view uniform block, which Filament
     uploads every frame anyway; materials read them with getMaterialGlobal0..3() (shaders/src/common_getters.glsl).
     Cost: nothing per material instance, nothing per frame beyond 64 bytes in a buffer already uploaded.
   - Per-instance parameters, arrays included (MaterialInstance::setParameter(name, const T*, count): matc accepts
     `float4[N]`, std140, a 16-byte stride). Each instance has its own uniform buffer (FMaterialInstance mUniforms);
     UniformBuffer::setUniformArrayUntyped compares every element and marks the buffer dirty only for a real change,
     and FEngine::prepare commits every instance each frame, which uploads the WHOLE buffer (one updateBufferObject,
     glBufferSubData on WebGL) only if it is dirty. At draw time the buffer is bound as before (bindBufferRange per
     draw, whatever its size), so a bigger buffer costs bytes, not calls.
   So the core keeps 32 float4 slots and delivers them two ways:
   - slots 0-3 go to every view's material globals (or one view's, with GLOBALS flags = view id): the per-view slots,
     for what changes every frame or per view (the camera's height-fog term, the impostor pass index);
   - slots 4-31 are frame-wide, delivered by ROUTE, chosen per material by how it declares `gGlobals`:
       uniform route (the default, include/globals.glsl): `float4[N] gGlobals` (N <= 28), element i = slot 4 + i. The
         core FANS OUT: on a frame where a slot 4-31 changed (its f32 value, not merely re-sent), every live instance
         of such a material is given the array once (one setParameter; Filament then uploads that instance's buffer
         once). New instances get the current values at MI_CREATE. A frame with no change costs nothing; a change
         costs one buffer upload per instance (measured: gfx/test/c2.html, INTERFACE.md section 7). No texture read.
       texture route (SG_GLOBALS_TEX, kept for comparison and the bench): `sampler2d gGlobals`, the core's RGBA32F
         32x1 texture (all 32 slots; texel k = slot k), uploaded once per frame when a slot changed (512 bytes), read
         with texelFetch. Cost: one sampler and one fetch per use. */

enum SgGlobalsRoute : int8_t { SG_GR_NONE = 0, SG_GR_TEXTURE = 1, SG_GR_UNIFORM = 2 };
constexpr uint32_t SG_G_VIEW = 4;                       /* slots 0-3: per view */
constexpr uint32_t SG_G_ARRAY = SG_G_COUNT - SG_G_VIEW; /* uniform route: at most 28 elements, slots 4-31 */

void c2GlobalsCreate() {
    auto* s = C->c2;
    s->globalsTex = Texture::Builder().width(SG_G_COUNT).height(1).levels(1).format(Texture::InternalFormat::RGBA32F)
        .sampler(Texture::Sampler::SAMPLER_2D).usage(Texture::Usage::DEFAULT).build(*C->engine);
    for (auto& g : s->globals) { g[0] = g[1] = g[2] = 0; g[3] = 1; } /* Filament's material-global default */
    s->globalsDirty = true;
    s->shadeNone = Texture::Builder().width(1).height(1).levels(1).format(Texture::InternalFormat::RG16F).sampler(Texture::Sampler::SAMPLER_2D).usage(Texture::Usage::DEFAULT).build(*C->engine);
    static const uint8_t NIL[4] = {};
    s->shadeNone->setImage(*C->engine, 0, Texture::PixelBufferDescriptor(copyBytes(NIL, 4), 4, Texture::Format::RG, Texture::Type::HALF, 1, 0, 0, 0, freeCb));
    s->shadeNow = s->shadeNone;
}

/* The buildings' shade on what stands in it (#874, include/shade_in.glsl): one picture that every material which declares
   `gShade` reads. Slot 30 x names it (a texture's id, 0: none); it is bound here, to those there are when it changes and to
   each new one, so no layer knows of it. */
constexpr uint32_t SG_G_SHADE = 30;
inline void c2ShadeGive(Mi& mi) {
    mi.mi->setParameter("gShade", C->c2->shadeNow, TextureSampler(TextureSampler::MinFilter::LINEAR, TextureSampler::MagFilter::LINEAR, TextureSampler::WrapMode::REPEAT));
}
void c2ShadeSet(Texture* t) {
    if (t == C->c2->shadeNow) return;
    C->c2->shadeNow = t; for (auto& mi : C->mis.v) if (mi.live && mi.shade) c2ShadeGive(mi);
}
/* (it goes: nothing may read it any more, and the slot names nothing: its id is the next texture's, which may be one that can't be read at all, and Filament stops the game for that) */
void c2ShadeGone(uint32_t id, Texture* t) {
    float& named = C->c2->globals[SG_G_SHADE][0];
    if ((uint32_t)named == id) { named = 0; C->c2->globalsDirty = C->c2->globalsFanDirty = true; }
    if (t == C->c2->shadeNow) c2ShadeSet(C->c2->shadeNone);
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

/* uniform route: this instance gets slots 4 .. 4 + n - 1 (Filament compares element by element: unchanged ones are
   not even marked dirty) */
inline void c2GlobalsGive(Mi& mi) {
    mi.mi->setParameter<float4>("gGlobals", 8, reinterpret_cast<const float4*>(C->c2->globals[SG_G_VIEW]), mi.globalsCount);
}

/* before each frame (c2BeforeFrame): the fan-out, only on a frame where a slot 4-31 changed */
void c2GlobalsFanOut() {
    auto* s = C->c2;
    C->stats.globalsFanout = 0; C->stats.globalsMs = 0;
    if (!s->globalsFanDirty) return;
    { const Tex* t = C->textures.get((uint32_t)s->globals[SG_G_SHADE][0]); c2ShadeSet(t && t->kind == SG_TEX_2D && t->format == SG_TEX_RG16F && !(t->usage & SG_TU_TARGET) ? t->t : s->shadeNone); }
    auto t0 = std::chrono::steady_clock::now();
    uint32_t n = 0;
    for (auto& mi : C->mis.v) if (mi.live && mi.globalsCount) { c2GlobalsGive(mi); n++; }
    s->globalsFanDirty = false; s->globalsFanouts++;
    C->stats.globalsFanout = n;
    C->stats.globalsMs = std::chrono::duration<float, std::milli>(std::chrono::steady_clock::now() - t0).count();
}

void c2GlobalsDestroy() {
    if (C->c2->globalsTex) C->engine->destroy(C->c2->globalsTex);
    C->c2->globalsTex = nullptr;
    if (C->c2->shadeNone) C->engine->destroy(C->c2->shadeNone);
    C->c2->shadeNone = C->c2->shadeNow = nullptr;
}

/* new views start with the current slots 0-3 */
void c2ViewGlobals(View* v) {
    for (uint32_t k = 0; k < SG_G_VIEW; k++) { auto const& g = C->c2->globals[k]; v->setMaterialGlobal(k, float4(g[0], g[1], g[2], g[3])); }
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
            if (g.id >= SG_G_VIEW) { bad = fail(SG_E_VALUE, g.id, "GLOBALS[%u]: slot %u is frame-wide (per-view slots are 0-3)", i, g.id); continue; }
            only.v->setMaterialGlobal(g.id, v);
            continue;
        }
        if (g.id < SG_G_VIEW) { /* per view: Filament's per-view block, uploaded every frame anyway (set even if unchanged: a
                                   per-view override is undone by an all-views record with the same value) */
            C->view->setMaterialGlobal(g.id, v);
            for (auto& x : C->c2->views.v) if (x.live) x.v->setMaterialGlobal(g.id, v);
        }
        if (!memcmp(C->c2->globals[g.id], g.v, 16)) continue; /* re-sent, not changed (the f32 value) */
        memcpy(C->c2->globals[g.id], g.v, 16);
        C->c2->globalsDirty = true;
        if (g.id >= SG_G_VIEW) C->c2->globalsFanDirty = true;
    }
    return bad;
}

/* the route a material declares (looked up once per material) */
int8_t c2GlobalsRoute(Mat* m, uint32_t matId) {
    if (m->globals >= 0) return m->globals;
    m->globals = SG_GR_NONE;
    if (!m->m->hasParameter("gGlobals")) return m->globals;
    size_t n = m->m->getParameterCount();
    std::vector<Material::ParameterInfo> info(n); m->m->getParameters(info.data(), n);
    for (auto const& pi : info) {
        if (strcmp(pi.name, "gGlobals")) continue;
        if (pi.isSampler && pi.samplerType == backend::SamplerType::SAMPLER_2D) m->globals = SG_GR_TEXTURE;
        else if (!pi.isSampler && pi.type == backend::UniformType::FLOAT4 && pi.count >= 1 && pi.count <= SG_G_ARRAY) {
            m->globals = SG_GR_UNIFORM; m->globalsCount = (uint8_t)pi.count;
        } else fail(SG_E_VALUE, matId, "material %u declares gGlobals, but not as sampler2d or float4[1..%u]: not delivered", matId, SG_G_ARRAY);
    }
    return m->globals;
}

/* MI_CREATE hook: bind the globals texture, or give the current slots, where the material declares gGlobals */
void c2MiCreated(uint32_t miId) {
    Mi* mi = C->mis.get(miId);
    Mat* m = mi ? C->materials.get(mi->material) : nullptr;
    if (!m) return;
    if (m->shade < 0) m->shade = m->m->hasParameter("gShade");
    if (m->shade) { mi->shade = true; c2ShadeGive(*mi); }
    switch (c2GlobalsRoute(m, mi->material)) {
        case SG_GR_TEXTURE:
            if (C->c2->globalsTex)
                mi->mi->setParameter("gGlobals", C->c2->globalsTex, TextureSampler(TextureSampler::MinFilter::NEAREST, TextureSampler::MagFilter::NEAREST));
            break;
        case SG_GR_UNIFORM: mi->globalsCount = m->globalsCount; c2GlobalsGive(*mi); break;
        default: break;
    }
}

/* #642 Medium (shadows.inl): slot 0, the direction towards the sun */
const float* c2SunSlot() { return C->c2->globals[0]; }
