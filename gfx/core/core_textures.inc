/* C2 textures: formats, 2D arrays, sub-rectangle updates, GPU mipmaps, samplers and the anisotropy cap, and the
   web-upload texture kind (the core makes the GL texture; gfx.js fills it from canvases). Included by core.cpp inside
   its anonymous namespace (one compilation unit), after the object tables and helpers. Platform-neutral: the GL
   texture for SG_TU_WEB_UPLOAD comes from the platform hooks (sg_platform_*), which the web glue implements.
   (Filament headers it needs beyond core.cpp's: RenderTarget.h, included at the top of core.cpp.) */

/* ---------------- C2 state (shared by core_textures.inc, core_views.inc, core_globals.inc) ---------------- */
struct ViewX {
    bool live = false;
    View* v = nullptr;
    Camera* cam = nullptr;
    Entity camE;
    uint32_t target = 0, flags = 0;
    uint8_t mode = 0;                 /* 0 idle, 1 render once next frame, 2 every frame */
    Renderer::ClearOptions clear{};
};
struct Target {
    bool live = false;
    RenderTarget* rt = nullptr;
    uint32_t color = 0, depth = 0, samples = 1, level = 0, layer = 0, w = 0, h = 0;
    uint8_t format = 0;
    uint32_t refs = 0;                /* views rendering into it */
};
struct ReadReq { uint32_t req, target, x, y, w, h; };
struct C2State {
    SgPlatformCaps caps{};
    uint32_t capFlags = 0;
    uint32_t maxAnisotropy = 16;      /* SAMPLER_LIMITS cap */
    Table<ViewX> views;               /* id 1 is the screen view: C->view / C->camera (views.v[1] unused) */
    Table<Target> targets;
    Renderer::ClearOptions mainClear{};
    std::vector<ReadReq> reads;       /* requested this frame, issued after the views render */
    std::vector<uint32_t> glFree;     /* GL names of destroyed web-upload textures, freed after the next execute() */
    uint32_t pendingReads = 0;
    uint32_t frameIndex = 0;          /* sg_frame calls so far (readback latency is counted in these) */
    /* globals (core_globals.inc) */
    Texture* globalsTex = nullptr;
    Texture *shadeNone = nullptr, *shadeNow = nullptr; /* the buildings' shade: none, and what is bound now */
    alignas(16) float globals[SG_G_COUNT][4] = {};
    bool globalsDirty = true;         /* the texture's copy is behind (texture route) */
    bool globalsFanDirty = false;     /* a slot 4-31 changed since the last fan-out (uniform route) */
    uint32_t globalsUploads = 0;
    uint32_t globalsFanouts = 0;      /* fan-outs since create (frames on which a slot 4-31 changed) */
};

} /* namespace (the platform hooks below are extern "C") */

/* Weak defaults: "not available". core_web.cpp overrides them on the web; a native build's glue will too. */
extern "C" __attribute__((weak)) void sg_platform_caps(SgPlatformCaps* out) {
    *out = SgPlatformCaps{ 0, 1, 1, 1.0f };
}
extern "C" __attribute__((weak)) uint32_t sg_platform_texture_make(uint32_t, uint32_t, uint32_t, uint32_t) { return 0; }
extern "C" __attribute__((weak)) void sg_platform_texture_free(uint32_t) {}

namespace {

/* ---------------- formats ---------------- */
enum FmtClass : uint8_t { FC_UNORM = 0, FC_HALF, FC_FLOAT, FC_UINT, FC_DEPTH };
struct FmtInfo {
    Texture::InternalFormat fi;
    Texture::Format pf;
    Texture::Type pt;
    uint8_t bpp;
    FmtClass cls;
    const char* name;
    uint8_t bw = 1, bh = 1;           /* a compressed format's block (pf, pt unused), bpp then the bytes of one */
    Texture::CompressedType ct{};
    bool packed() const { return bw > 1; }
    /* the bytes of w x h texels */
    uint64_t bytes(uint32_t w, uint32_t h) const { return uint64_t((w + bw - 1) / bw) * ((h + bh - 1) / bh) * bpp; }
};
bool fmtInfo(uint8_t f, FmtInfo& o) {
    using I = Texture::InternalFormat; using F = Texture::Format; using T = Texture::Type;
    switch (f) {
        case SG_TEX_RGBA8:    o = { I::RGBA8, F::RGBA, T::UBYTE, 4, FC_UNORM, "RGBA8" }; return true;
        case SG_TEX_SRGB8_A8: o = { I::SRGB8_A8, F::RGBA, T::UBYTE, 4, FC_UNORM, "SRGB8_A8" }; return true;
        case SG_TEX_R8:       o = { I::R8, F::R, T::UBYTE, 1, FC_UNORM, "R8" }; return true;
        case SG_TEX_RG8:      o = { I::RG8, F::RG, T::UBYTE, 2, FC_UNORM, "RG8" }; return true;
        case SG_TEX_R16F:     o = { I::R16F, F::R, T::HALF, 2, FC_HALF, "R16F" }; return true;
        case SG_TEX_RG16F:    o = { I::RG16F, F::RG, T::HALF, 4, FC_HALF, "RG16F" }; return true;
        case SG_TEX_RGBA16F:  o = { I::RGBA16F, F::RGBA, T::HALF, 8, FC_HALF, "RGBA16F" }; return true;
        case SG_TEX_R32F:     o = { I::R32F, F::R, T::FLOAT, 4, FC_FLOAT, "R32F" }; return true;
        case SG_TEX_RGBA32F:  o = { I::RGBA32F, F::RGBA, T::FLOAT, 16, FC_FLOAT, "RGBA32F" }; return true;
        case SG_TEX_RGBA32UI: o = { I::RGBA32UI, F::RGBA_INTEGER, T::UINT, 16, FC_UINT, "RGBA32UI" }; return true;
        case SG_TEX_DEPTH24:  o = { I::DEPTH24, F::DEPTH_COMPONENT, T::UINT, 4, FC_DEPTH, "DEPTH24" }; return true;
        case SG_TEX_DEPTH32F: o = { I::DEPTH32F, F::DEPTH_COMPONENT, T::FLOAT, 4, FC_DEPTH, "DEPTH32F" }; return true;
#define SG_PACKED(id, name, w, h, size, inner) case id: o = { I::inner, F::RGBA, T::COMPRESSED, size, FC_UNORM, name, w, h, Texture::CompressedType::inner }; return true;
        SG_PACKED(SG_TEX_SRGB_ASTC_6X6, "SRGB_ASTC_6X6", 6, 6, 16, SRGB8_ALPHA8_ASTC_6x6)
        SG_PACKED(SG_TEX_SRGB_ASTC_8X8, "SRGB_ASTC_8X8", 8, 8, 16, SRGB8_ALPHA8_ASTC_8x8)
        SG_PACKED(SG_TEX_SRGB_BC7, "SRGB_BC7", 4, 4, 16, SRGB_ALPHA_BPTC_UNORM)
        SG_PACKED(SG_TEX_SRGB_ETC2, "SRGB_ETC2", 4, 4, 8, ETC2_SRGB8)
#undef SG_PACKED
        default: return false;
    }
}
uint64_t levelBytes(uint8_t format, uint32_t w, uint32_t h) { FmtInfo f; return fmtInfo(format, f) ? f.bytes(w, h) : 0; }
/* which compressed formats this device samples (SG_CAP_*): Filament's own answer, on every platform */
uint32_t packedCaps(Engine& e) {
    uint32_t c = 0; FmtInfo f;
    for (auto [id, cap] : { std::pair<uint8_t, uint32_t>{ SG_TEX_SRGB_ASTC_8X8, SG_CAP_ASTC }, { SG_TEX_SRGB_BC7, SG_CAP_BC7 }, { SG_TEX_SRGB_ETC2, SG_CAP_ETC2 } })
        if (fmtInfo(id, f) && Texture::isTextureFormatSupported(e, f.fi)) c |= cap;
    return c;
}
/* colour-renderable on this device (the rule GenerateMipmap also needs, with filterable) */
bool fmtRenderable(FmtClass c) { return c == FC_UNORM || c == FC_UINT || ((c == FC_HALF || c == FC_FLOAT) && (C->c2->capFlags & SG_CAP_COLOR_FLOAT)); }
bool fmtFilterable(FmtClass c) { return c == FC_UNORM || c == FC_HALF || (c == FC_FLOAT && (C->c2->capFlags & SG_CAP_FLOAT_LINEAR)); }

int opTextureCreate(const uint8_t* p, uint32_t size) {
    SgTextureCreate h;
    if (size != sizeof h) return fail(SG_E_RECORD, 0, "TEXTURE_CREATE: size"); memcpy(&h, p, sizeof h);
    Tex* t = C->textures.slotFor(h.id);
    if (!t) return fail(SG_E_ID, h.id, "TEXTURE_CREATE: bad id");
    if (t->live) return fail(SG_E_LIVE, h.id, "TEXTURE_CREATE: texture %u is live", h.id);
    FmtInfo f;
    if (!fmtInfo(h.format, f)) return fail(SG_E_VALUE, h.id, "TEXTURE_CREATE: format %u", h.format);
    if (h.kind == SG_TEX_CUBE || h.kind == SG_TEX_3D) return fail(SG_E_UNSUPPORTED, h.id, "TEXTURE_CREATE: kind %u not implemented (2D, 2D array)", h.kind);
    if (h.kind != SG_TEX_2D && h.kind != SG_TEX_2D_ARRAY) return fail(SG_E_VALUE, h.id, "TEXTURE_CREATE: kind %u", h.kind);
    if (h.usage & ~uint32_t(SG_TU_TARGET | SG_TU_WEB_UPLOAD)) return fail(SG_E_VALUE, h.id, "TEXTURE_CREATE: usage %u", h.usage);
    const bool array = h.kind == SG_TEX_2D_ARRAY, target = h.usage & SG_TU_TARGET, web = h.usage & SG_TU_WEB_UPLOAD;
    const auto sampler = array ? Texture::Sampler::SAMPLER_2D_ARRAY : Texture::Sampler::SAMPLER_2D;
    uint32_t maxSize = (uint32_t)Texture::getMaxTextureSize(*C->engine, sampler);
    uint32_t maxLayers = array ? (uint32_t)Texture::getMaxArrayTextureLayers(*C->engine) : 1;
    if (!h.width || !h.height || h.width > maxSize || h.height > maxSize || !h.depth || h.depth > maxLayers)
        return fail(SG_E_VALUE, h.id, "TEXTURE_CREATE: size %ux%ux%u (max %u, layers %u)", h.width, h.height, h.depth, maxSize, maxLayers);
    uint32_t maxLevels = 1; for (uint32_t s = std::max(h.width, h.height); s > 1; s >>= 1) maxLevels++;
    if (!h.levels || h.levels > maxLevels) return fail(SG_E_VALUE, h.id, "TEXTURE_CREATE: levels %u (max %u)", h.levels, maxLevels);
    if (!Texture::isTextureFormatSupported(*C->engine, f.fi)) return fail(SG_E_UNSUPPORTED, h.id, "TEXTURE_CREATE: %s not supported on this device", f.name);
    if (f.packed() && (target || web)) return fail(SG_E_VALUE, h.id, "TEXTURE_CREATE: %s is only sampled (no SG_TU_TARGET, no SG_TU_WEB_UPLOAD)", f.name);
    if (f.cls == FC_DEPTH && (!target || web || array || h.levels != 1))
        return fail(SG_E_VALUE, h.id, "TEXTURE_CREATE: %s is a render-target depth format only (SG_TU_TARGET, 2D, 1 level)", f.name);
    if (target && f.cls != FC_DEPTH && !fmtRenderable(f.cls))
        return fail(SG_E_UNSUPPORTED, h.id, "TEXTURE_CREATE: %s targets need EXT_color_buffer_float (SG_CAP_COLOR_FLOAT)", f.name);
    if (web && (!(C->c2->capFlags & SG_CAP_WEB_UPLOAD)))
        return fail(SG_E_UNSUPPORTED, h.id, "TEXTURE_CREATE: SG_TU_WEB_UPLOAD only exists in the web build");
    if (web && (array || target || (h.format != SG_TEX_RGBA8 && h.format != SG_TEX_SRGB8_A8)))
        return fail(SG_E_VALUE, h.id, "TEXTURE_CREATE: SG_TU_WEB_UPLOAD is for RGBA8 / SRGB8_A8 2D textures");

    using U = Texture::Usage;
    U usage = f.cls == FC_DEPTH ? U::DEPTH_ATTACHMENT : (U::UPLOADABLE | U::SAMPLEABLE);
    if (target && f.cls != FC_DEPTH) usage = usage | U::COLOR_ATTACHMENT | U::BLIT_SRC;
    const bool mipmappable = h.levels > 1 && !f.packed() && f.cls != FC_DEPTH && f.cls != FC_UINT && fmtRenderable(f.cls) && fmtFilterable(f.cls);
    if (mipmappable) usage = usage | U::GEN_MIPMAPPABLE;
    Texture::Builder b; b.name(utils::StaticString("game's")); /* (what a failed check of Filament's calls it) */
    b.width(h.width).height(h.height).depth(h.depth).levels(h.levels).format(f.fi).sampler(sampler).usage(usage);
    uint32_t glName = 0;
    if (web) {
        glName = sg_platform_texture_make(h.width, h.height, h.levels, h.format == SG_TEX_SRGB8_A8);
        if (!glName) return fail(SG_E_FILAMENT, h.id, "TEXTURE_CREATE: the platform could not make a GL texture");
        b.import(intptr_t(glName));
    }
    t->t = b.build(*C->engine);
    if (!t->t) { if (glName) sg_platform_texture_free(glName); return fail(SG_E_FILAMENT, h.id, "TEXTURE_CREATE: Filament refused"); }
    t->live = true; t->w = h.width; t->h = h.height; t->d = h.depth; t->levels = h.levels; t->format = h.format; t->refs = 0;
    t->kind = h.kind; t->usage = h.usage; t->glName = glName; t->mipmappable = mipmappable;
    return SG_OK;
}

int opTextureData(const uint8_t* p, uint32_t size) {
    SgTextureData h;
    if (!readAt(p, size, h)) return fail(SG_E_RECORD, 0, "TEXTURE_DATA: short record");
    if (size != sizeof h + ((h.byteLength + 3) & ~3u)) return fail(SG_E_RECORD, h.texture, "TEXTURE_DATA: size");
    Tex* t = C->textures.get(h.texture);
    if (!t) return fail(SG_E_DEAD, h.texture, "TEXTURE_DATA: texture %u not live", h.texture);
    FmtInfo f; fmtInfo(t->format, f);
    if (f.cls == FC_DEPTH) return fail(SG_E_VALUE, h.texture, "TEXTURE_DATA: %s takes no data", f.name);
    if (h.level >= t->levels) return fail(SG_E_VALUE, h.texture, "TEXTURE_DATA: level %u", h.level);
    uint32_t lw = std::max(1u, t->w >> h.level), lh = std::max(1u, t->h >> h.level);
    if (!h.width || !h.height || !h.depth || uint64_t(h.x) + h.width > lw || uint64_t(h.y) + h.height > lh || uint64_t(h.z) + h.depth > t->d)
        return fail(SG_E_VALUE, h.texture, "TEXTURE_DATA: region %u,%u,%u %ux%ux%u outside %ux%ux%u", h.x, h.y, h.z, h.width, h.height, h.depth, lw, lh, t->d);
    if (f.packed() && (h.x % f.bw || h.y % f.bh || (h.width % f.bw && h.x + h.width != lw) || (h.height % f.bh && h.y + h.height != lh)))
        return fail(SG_E_VALUE, h.texture, "TEXTURE_DATA: region %u,%u %ux%u is not whole %ux%u blocks of %s", h.x, h.y, h.width, h.height, f.bw, f.bh, f.name);
    uint64_t need = f.bytes(h.width, h.height) * h.depth;
    if (h.byteLength != need) return fail(SG_E_VALUE, h.texture, "TEXTURE_DATA: %u bytes, %s %ux%ux%u needs %llu", h.byteLength, f.name, h.width, h.height, h.depth, (unsigned long long)need);
    if (f.packed()) {
        t->t->setImage(*C->engine, h.level, h.x, h.y, h.z, h.width, h.height, h.depth,
            Texture::PixelBufferDescriptor(copyBytes(dataOf(p, sizeof h), h.byteLength), h.byteLength, f.ct, h.byteLength, freeCb));
        return SG_OK;
    }
    /* rows tightly packed: alignment 1 (Filament sets GL_UNPACK_ALIGNMENT from it) */
    t->t->setImage(*C->engine, h.level, h.x, h.y, h.z, h.width, h.height, h.depth,
        Texture::PixelBufferDescriptor(copyBytes(dataOf(p, sizeof h), h.byteLength), h.byteLength, f.pf, f.pt, 1, 0, 0, 0, freeCb));
    return SG_OK;
}

int opTextureMipmaps(const uint8_t* p, uint32_t size) {
    SgId h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "TEXTURE_MIPMAPS: size"); memcpy(&h, p, 4);
    Tex* t = C->textures.get(h.id);
    if (!t) return fail(SG_E_DEAD, h.id, "TEXTURE_MIPMAPS: texture %u not live", h.id);
    FmtInfo f; fmtInfo(t->format, f);
    if (t->levels < 2) return fail(SG_E_VALUE, h.id, "TEXTURE_MIPMAPS: texture %u has one level", h.id);
    /* GenerateMipmap needs a colour-renderable AND filterable format. Filament's own check
       (OpenGLDriver::isTextureFormatMipmappable) only tests renderable, so 32F without float-linear is caught here. */
    if (!t->mipmappable || !Texture::isTextureFormatMipmappable(*C->engine, f.fi))
        return fail(SG_E_UNSUPPORTED, h.id, "TEXTURE_MIPMAPS: %s cannot generate mipmaps on this device (needs colour-renderable + filterable)", f.name);
    t->t->generateMipmaps(*C->engine);
    return SG_OK;
}

/* sampler bits -> Filament sampler, with the anisotropy cap applied */
TextureSampler samplerCapped(uint32_t bits) {
    uint32_t an = (bits >> 10) & 7, cap = 0;
    for (uint32_t a = C->c2->maxAnisotropy; a > 1; a >>= 1) cap++;
    if (an > cap) bits = (bits & ~(7u << 10)) | (cap << 10);
    return samplerFrom(bits);
}

int opMiTexture(const uint8_t* p, uint32_t size) {
    SgMiTexture h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "MI_TEXTURE: size"); memcpy(&h, p, sizeof h);
    Mi* mi = C->mis.get(h.mi);
    if (!mi) return fail(SG_E_DEAD, h.mi, "MI_TEXTURE: instance %u not live", h.mi);
    Param* q = boundParam(mi, h.param);
    if (!q || !q->sampler) return fail(SG_E_VALUE, h.mi, "MI_TEXTURE: param id %u is not a bound sampler", h.param);
    Tex* t = C->textures.get(h.texture);
    if (mi->instanceSet && int(h.param) == mi->instanceParam) /* (instancing.inl owns that sampler) */
        return fail(SG_E_IN_USE, h.mi, "MI_TEXTURE: param %u of instance %u holds the rows of instances %u", h.param, h.mi, mi->instanceSet);
    if (!t) return fail(SG_E_DEAD, h.mi, "MI_TEXTURE: texture %u not live ('%s' of material %u)", h.texture, q->name.c_str(), mi->material);
    FmtInfo f; fmtInfo(t->format, f);
    /* Filament aborts on a non-sampleable texture or (with its debug checks) a sampler-type mismatch: check first */
    if (f.cls == FC_DEPTH) return fail(SG_E_VALUE, h.mi, "MI_TEXTURE: %s targets are not sampleable", f.name);
    if (f.cls == FC_UINT) return fail(SG_E_UNSUPPORTED, h.mi, "MI_TEXTURE: integer textures (usampler) are not bindable yet");
    Mat* m = C->materials.get(mi->material);
    size_t n = m->m->getParameterCount();
    std::vector<Material::ParameterInfo> info(n); m->m->getParameters(info.data(), n);
    for (auto const& pi : info) {
        if (q->name != pi.name) continue;
        auto want = t->kind == SG_TEX_2D_ARRAY ? backend::SamplerType::SAMPLER_2D_ARRAY : backend::SamplerType::SAMPLER_2D;
        if (pi.samplerType != want) return fail(SG_E_VALUE, h.mi, "MI_TEXTURE: '%s' is not a %s sampler", q->name.c_str(), t->kind == SG_TEX_2D_ARRAY ? "2D array" : "2D");
    }
    uint32_t minF = h.sampler & 7, magLinear = (h.sampler >> 3) & 1;
    bool filtered = magLinear || (minF != SG_NEAREST && minF != SG_NEAREST_MIP_NEAREST);
    if (filtered && !fmtFilterable(f.cls))
        return fail(SG_E_UNSUPPORTED, h.mi, "MI_TEXTURE: %s cannot filter linearly on this device (no OES_texture_float_linear): use nearest", f.name);
    mi->mi->setParameter(q->name.c_str(), q->name.size(), t->t, samplerCapped(h.sampler));
    if (h.param >= mi->textures.size()) { mi->textures.resize(h.param + 1, 0); mi->samplers.resize(h.param + 1, 0); }
    if (Tex* old = C->textures.get(mi->textures[h.param])) old->refs--;
    mi->textures[h.param] = h.texture; mi->samplers[h.param] = h.sampler; t->refs++;
    return SG_OK;
}

int opSamplerLimits(const uint8_t* p, uint32_t size) {
    SgSamplerLimits h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "SAMPLER_LIMITS: size"); memcpy(&h, p, sizeof h);
    uint32_t a = h.maxAnisotropy;
    if (a != 1 && a != 2 && a != 4 && a != 8 && a != 16) return fail(SG_E_VALUE, a, "SAMPLER_LIMITS: anisotropy %u (1, 2, 4, 8, 16)", a);
    if (a == C->c2->maxAnisotropy) return SG_OK;
    C->c2->maxAnisotropy = a;
    /* re-apply every bound sampler under the new cap (a settings change, not per frame) */
    for (auto& mi : C->mis.v) {
        if (!mi.live) continue;
        Mat* m = C->materials.get(mi.material);
        for (uint32_t pid = 0; pid < mi.textures.size(); pid++) {
            Tex* t = C->textures.get(mi.textures[pid]);
            if (!t || !m || pid >= m->params.size()) continue;
            Param const& q = m->params[pid];
            mi.mi->setParameter(q.name.c_str(), q.name.size(), t->t, samplerCapped(mi.samplers[pid]));
        }
    }
    return SG_OK;
}

void c2TextureDestroyed(Tex& t) {
    /* Filament never deletes an imported GL name (OpenGLDriver::destroyTextureCommon skips imported textures).
       Free it after the next execute(), when no queued command can still use it. */
    if (t.glName && C && C->c2) C->c2->glFree.push_back(t.glName);
    else if (t.glName) sg_platform_texture_free(t.glName);
}

void c2FreeGlNames() {
    for (uint32_t n : C->c2->glFree) sg_platform_texture_free(n);
    C->c2->glFree.clear();
}

} /* namespace */
/* declared in skygfx.h: the choice is the core's, so that the page and a native build make the same one */
extern "C" uint32_t sg_picture_format(uint32_t blockWidth, uint32_t blockHeight) {
    if (!C) return 0;
    const uint32_t caps = C->c2->capFlags;
    if (caps & SG_CAP_ASTC) { /* the very blocks that are stored */
        if (blockWidth == 6 && blockHeight == 6) return SG_TEX_SRGB_ASTC_6X6;
        if (blockWidth == 8 && blockHeight == 8) return SG_TEX_SRGB_ASTC_8X8;
    }
    return caps & SG_CAP_BC7 ? SG_TEX_SRGB_BC7 : caps & SG_CAP_ETC2 ? SG_TEX_SRGB_ETC2 : 0;
}
#if defined(__EMSCRIPTEN__)
/* web only (declared in skygfx.h): the GL name gfx.js uploads canvases into */
extern "C" uint32_t sg_web_texture_gl(uint32_t id) {
    if (!C) return 0;
    Tex* t = C->textures.get(id);
    return t ? t->glName : 0;
}
#endif
namespace {
