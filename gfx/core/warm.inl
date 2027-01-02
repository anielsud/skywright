/* warm.inl: the warm-up pass and the first-draw ledger (#642 D1). Included by core.cpp inside its anonymous namespace,
   after the drawing features (it uses instancesDrawn and skinIsSkinned).

   Why: under Chrome a GL program is linked for real only at its first draw (gfx/INTERFACE.md "Pre-warm":
   Material::compile does not prevent the stall), and on the tablet that first draw blocks the frame for 75-130 ms. A
   program here is one (material, variant) pair. Every owned material is unlit, the views have no shadows, fog or
   post-processing and no depth prepass, so the only variant bit Filament sets for our draws is skinning
   (SgWarmVariant: SG_WARM_PLAIN, SG_WARM_SKINNED). Blending, culling, depth and the vertex layout are render state,
   not a program (the same GL program serves them).

   MATERIAL_WARM: the caller lists (material, variants). The core queues one warm draw per pair and, on each drawn
   frame, puts up to perFrame of them in the scene: a renderable of 3 vertices that all sit at the origin (no area, no
   fragment) with every vertex attribute slot declared, on a material instance of the core's own whose every sampler
   holds a 1x1 texture (2D or 2D array), unculled, layer 1; skinned with one identity bone for SG_WARM_SKINNED. After
   the frame is drawn the pair is warmed and the renderable is gone. A pair already drawn (for real or warm) is
   skipped. The material instance is the material's own and goes with it.

   The ledger: on every drawn frame each shown drawable whose (material, variant) is new to it is looked at once: the
   pair's first real draw is recorded. While the loading phase is on (LOAD_PHASE; on from create) a first draw counts as
   warmed: it is behind the loading screen. After it, a pair's first draw without a warm draw before it is a stall in
   play: counted, and listed with its frame (sg_warm_info). Deterministic: a drawable counts when it is shown in a drawn
   frame, whether or not Filament's frustum culling then drops it, so the count does not depend on where the camera
   looked.

   Shadows (#642 Medium, shadows.inl): while the sun's shadow map is on, a shown drawable of a shadow-multiplier
   material draws its shadowed program (SG_WARM_SHADOW) instead of its plain one, and a caster's material draws its
   depth program in the shadow pass too (SG_WARM_CASTER, _SKINNED): each a pair of its own here. A warm item that
   cannot be drawn in the state the core is in (a shadow or caster item while shadows are off; a shadow-multiplier
   material's plain item while they are on) is skipped and not marked. Off (Low): exactly the pairs above. */

static_assert(sizeof(SgMaterialWarm) == 8 && sizeof(SgWarmItem) == 8 && sizeof(SgLoadPhase) == 4, "warm records");

struct WarmLive { uint32_t material; uint8_t variant; Entity e; };
constexpr uint32_t WARM_ALL = SG_WARM_PLAIN | SG_WARM_SKINNED | SG_WARM_SHADOW | SG_WARM_CASTER | SG_WARM_CASTER_SKINNED;
struct WarmState {
    bool loading = true;
    uint32_t perFrame = 4;
    std::vector<SgWarmItem> queue; size_t head = 0, asked = 0; /* (one variant bit per item; asked: how many of them their programs are asked for, native builds) */
    std::vector<WarmLive> live;                      /* in the scene for the frame being drawn */
    VertexBuffer* vb = nullptr; IndexBuffer* ib = nullptr; Texture* t2 = nullptr; Texture* tArr = nullptr;
    std::vector<MaterialInstance*> mis;              /* by material id: the warm draws' instance */
    std::vector<uint16_t> mark;                      /* by material id: bits 0-4 warmed (SgWarmVariant bits), 8-12 drawn */
    uint32_t drawn = 0, skipped = 0, pairs = 0, inLoading = 0, unwarmed = 0;
    std::vector<uint32_t> list;                      /* un-warmed first draws: material, variant, frame (at most 3 * 4096) */
};
WarmState gWarm;

uint16_t& warmMark(uint32_t material) {
    if (material >= gWarm.mark.size()) gWarm.mark.resize(std::max<size_t>(material + 1, gWarm.mark.size() * 2), 0);
    return gWarm.mark[material];
}

/* the shared geometry and textures, made on the first warm draw */
bool warmResources() {
    if (gWarm.vb) return true;
    Engine& E = *C->engine;
    using A = VertexBuffer::AttributeType; using V = VertexAttribute;
    /* one interleaved buffer, every slot the core accepts (0-6, 8-15), all zero: positions at the origin */
    struct Slot { V v; A t; uint32_t bytes; };
    const Slot slots[] = { { V::POSITION, A::FLOAT3, 12 }, { V::TANGENTS, A::FLOAT4, 16 }, { V::COLOR, A::FLOAT4, 16 },
        { V::UV0, A::FLOAT2, 8 }, { V::UV1, A::FLOAT2, 8 }, { V::BONE_INDICES, A::USHORT4, 8 }, { V::BONE_WEIGHTS, A::FLOAT4, 16 },
        { V::CUSTOM0, A::FLOAT4, 16 }, { V::CUSTOM1, A::FLOAT4, 16 }, { V::CUSTOM2, A::FLOAT4, 16 }, { V::CUSTOM3, A::FLOAT4, 16 },
        { V::CUSTOM4, A::FLOAT4, 16 }, { V::CUSTOM5, A::FLOAT4, 16 }, { V::CUSTOM6, A::FLOAT4, 16 }, { V::CUSTOM7, A::FLOAT4, 16 } };
    uint32_t stride = 0; for (auto const& s : slots) stride += s.bytes;
    VertexBuffer::Builder vb; vb.vertexCount(3).bufferCount(1);
    uint32_t at = 0; for (auto const& s : slots) { vb.attribute(s.v, 0, s.t, at, uint8_t(stride)); at += s.bytes; }
    gWarm.vb = vb.build(E);
    gWarm.ib = IndexBuffer::Builder().indexCount(3).bufferType(IndexBuffer::IndexType::USHORT).build(E);
    if (!gWarm.vb || !gWarm.ib) return false;
    void* vbytes = calloc(3, stride); gWarm.vb->setBufferAt(E, 0, VertexBuffer::BufferDescriptor(vbytes, 3 * stride, freeCb));
    uint16_t* idx = (uint16_t*)malloc(6); idx[0] = 0; idx[1] = 1; idx[2] = 2; gWarm.ib->setBuffer(E, IndexBuffer::BufferDescriptor(idx, 6, freeCb));
    gWarm.t2 = Texture::Builder().width(1).height(1).levels(1).format(Texture::InternalFormat::RGBA8).sampler(Texture::Sampler::SAMPLER_2D).build(E);
    gWarm.tArr = Texture::Builder().width(1).height(1).depth(1).levels(1).format(Texture::InternalFormat::RGBA8).sampler(Texture::Sampler::SAMPLER_2D_ARRAY).build(E);
    for (Texture* t : { gWarm.t2, gWarm.tArr }) {
        void* px = calloc(1, 4);
        t->setImage(E, 0, 0, 0, 0, 1, 1, 1, Texture::PixelBufferDescriptor(px, 4, Texture::Format::RGBA, Texture::Type::UBYTE, freeCb));
    }
    return true;
}

MaterialInstance* warmInstance(uint32_t id, Mat& m) {
    if (id >= gWarm.mis.size()) gWarm.mis.resize(std::max<size_t>(id + 1, gWarm.mis.size() * 2), nullptr);
    if (gWarm.mis[id]) return gWarm.mis[id];
    MaterialInstance* mi = m.m->createInstance();
    if (!mi) return nullptr;
    size_t n = m.m->getParameterCount(); std::vector<Material::ParameterInfo> info(n); m.m->getParameters(info.data(), n);
    TextureSampler s(TextureSampler::MinFilter::NEAREST, TextureSampler::MagFilter::NEAREST);
    for (auto const& pi : info) {
        if (!pi.isSampler) continue;
        if (pi.samplerType == backend::SamplerType::SAMPLER_2D) mi->setParameter(pi.name, gWarm.t2, s);
        else if (pi.samplerType == backend::SamplerType::SAMPLER_2D_ARRAY) mi->setParameter(pi.name, gWarm.tArr, s);
    }
    return gWarm.mis[id] = mi;
}

/* MATERIAL_CREATE / MATERIAL_DESTROY: a material id's ledger starts again (a new Filament material is new programs) */
void warmOnMaterialCreate(uint32_t id) { warmMark(id) = 0; }
void warmOnMaterialDestroy(uint32_t id) {
    Engine& E = *C->engine;
    for (size_t i = gWarm.live.size(); i-- > 0;) if (gWarm.live[i].material == id) {
        C->scene->remove(gWarm.live[i].e); E.getRenderableManager().destroy(gWarm.live[i].e); EntityManager::get().destroy(gWarm.live[i].e);
        gWarm.live.erase(gWarm.live.begin() + i);
    }
    if (id < gWarm.mis.size() && gWarm.mis[id]) { E.destroy(gWarm.mis[id]); gWarm.mis[id] = nullptr; }
    warmMark(id) = 0;
}

int opMaterialWarm(const uint8_t* p, uint32_t size) {
    SgMaterialWarm h; if (!readAt(p, size, h)) return fail(SG_E_RECORD, 0, "MATERIAL_WARM: short record");
    if (size != sizeof h + 8ull * h.count) return fail(SG_E_RECORD, 0, "MATERIAL_WARM: size %u for %u items", size, h.count);
    if (h.perFrame) gWarm.perFrame = std::min<uint32_t>(h.perFrame, 256);
    int bad = 0;
    for (uint32_t i = 0; i < h.count; i++) {
        SgWarmItem it; memcpy(&it, p + sizeof h + 8 * i, 8);
        if (!C->materials.get(it.material)) { bad = fail(SG_E_DEAD, it.material, "MATERIAL_WARM: material %u not live", it.material); continue; }
        if (!it.variants || (it.variants & ~WARM_ALL)) { bad = fail(SG_E_VALUE, it.material, "MATERIAL_WARM: variants 0x%x (SgWarmVariant bits)", it.variants); continue; }
        if ((it.variants & SG_WARM_SHADOW) && !C->materials.get(it.material)->m->hasShadowMultiplier()) {
            bad = fail(SG_E_VALUE, it.material, "MATERIAL_WARM: material %u has no shadow multiplier (SG_WARM_SHADOW)", it.material); it.variants &= ~uint32_t(SG_WARM_SHADOW); }
        /* (a material built with variantFilter: [ skinning, ... ] has no SKN program: a skinned draw of it is a Filament
           abort, so a skinned warm of it is refused here) */
        if ((it.variants & (SG_WARM_SKINNED | SG_WARM_CASTER_SKINNED)) && !(uint32_t(C->materials.get(it.material)->m->getSupportedVariants()) & uint32_t(UserVariantFilterBit::SKINNING))) {
            bad = fail(SG_E_VALUE, it.material, "MATERIAL_WARM: material %u has no skinning variant (variantFilter)", it.material); it.variants &= ~uint32_t(SG_WARM_SKINNED | SG_WARM_CASTER_SKINNED); }
        for (uint32_t v = 1; v <= SG_WARM_CASTER_SKINNED; v <<= 1) if (it.variants & v) gWarm.queue.push_back({ it.material, v });
    }
    return bad ? bad : SG_OK;
}

int opLoadPhase(const uint8_t* p, uint32_t size) {
    SgLoadPhase h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "LOAD_PHASE: size"); memcpy(&h, p, sizeof h);
    gWarm.loading = h.loading != 0;
    return SG_OK;
}

/* whether the state the core is in can draw it at all (#642 Medium: shadows on or off) */
bool warmable(SgWarmItem const& it, Mat const& m) {
    const bool sh = shadowOn(), mul = m.m->hasShadowMultiplier(); return !((it.variants >= SG_WARM_SHADOW && !sh) || (it.variants == SG_WARM_PLAIN && mul && sh));
}

#ifndef __EMSCRIPTEN__
/* A native build's drivers make a program on a thread of Filament's own if it is asked for ahead of its first draw (Material::compile), so what is queued here is asked for first, and
   only drawn once all of it is made: a draw that comes sooner has to wait for it, and the picture stands still (#1088: 3 to 5 s at a time at the first start after an update). */
void warmAsk() {
    for (size_t& i = gWarm.asked; i < gWarm.queue.size(); i++) {
        const SgWarmItem it = gWarm.queue[i]; Mat* m = C->materials.get(it.material); if (!m || (warmMark(it.material) & (it.variants | (it.variants << 8))) || !warmable(it, *m)) continue;
        const uint32_t need = it.variants == SG_WARM_SHADOW ? uint32_t(UserVariantFilterBit::DIRECTIONAL_LIGHTING) | uint32_t(UserVariantFilterBit::SHADOW_RECEIVER)
                            : it.variants == SG_WARM_SKINNED || it.variants == SG_WARM_CASTER_SKINNED ? uint32_t(UserVariantFilterBit::SKINNING) : 0u;
        gCompile.pending++; m->m->compile(backend::CompilerPriorityQueue::HIGH, UserVariantFilterMask(need), nullptr, [](Material*) { if (gCompile.pending) gCompile.pending--; });
    }
}
uint32_t warmLeft() { return gCompile.pending + uint32_t(gWarm.queue.size() - gWarm.head + gWarm.live.size()); }
#endif

/* before the frame's render: the next warm draws into the scene (only when the frame will be drawn) */
void warmBefore() {
    if (gWarm.head >= gWarm.queue.size() || !gWarm.live.empty()) return;
#ifndef __EMSCRIPTEN__
    if (gCompile.pending) return;
#endif
    if (!warmResources()) return;
    Engine& E = *C->engine;
    static const mat4f bone[1] = { mat4f() };
    while (gWarm.head < gWarm.queue.size() && gWarm.live.size() < gWarm.perFrame) {
        SgWarmItem it = gWarm.queue[gWarm.head++];
        Mat* m = C->materials.get(it.material);
        uint16_t& mk = warmMark(it.material);
        if (!m || (mk & (it.variants | (it.variants << 8)))) { gWarm.skipped++; continue; } /* (gone, or warmed / drawn already) */
        if (!warmable(it, *m)) { gWarm.skipped++; continue; }
        MaterialInstance* mi = warmInstance(it.material, *m); if (!mi) continue;
        Entity e = EntityManager::get().create();
        RenderableManager::Builder b(1);
        b.boundingBox(Box{ float3(0), float3(1) }).material(0, mi).geometry(0, RenderableManager::PrimitiveType::TRIANGLES, gWarm.vb, gWarm.ib, 0, 3)
         .layerMask(0xFF, 1).culling(false).castShadows(it.variants >= SG_WARM_CASTER).receiveShadows(it.variants == SG_WARM_SHADOW).channel(0).priority(0);
        if (it.variants == SG_WARM_SKINNED || it.variants == SG_WARM_CASTER_SKINNED) b.skinning(1, bone);
        b.build(E, e);
        C->scene->addEntity(e);
        gWarm.live.push_back({ it.material, uint8_t(it.variants), e });
    }
    if (gWarm.head >= gWarm.queue.size()) { gWarm.queue.clear(); gWarm.head = gWarm.asked = 0; }
}

/* after the frame: a drawn frame warmed what was up, and its shown drawables are looked at by the ledger */
void warmAfter(bool rendered) {
    if (!rendered) return;
    Engine& E = *C->engine;
    for (auto const& w : gWarm.live) {
        warmMark(w.material) |= w.variant; gWarm.drawn++;
        C->scene->remove(w.e); E.getRenderableManager().destroy(w.e); EntityManager::get().destroy(w.e);
    }
    gWarm.live.clear();
    const bool sh = shadowOn(); auto& rm = E.getRenderableManager();
    for (uint32_t id : C->liveDrawables) {
        Drawable& d = C->drawables.v[id];
        if (!d.shown() || !d.count || !instancesDrawn(d)) continue;
        const bool skinned = skinIsSkinned(id);
        uint8_t v = skinned ? SG_WARM_SKINNED : SG_WARM_PLAIN, c = 0;
        Mi* mi = nullptr;
        if (sh && (mi = C->mis.get(d.mi))) { /* (#642 Medium: the shadowed program instead of the plain one; a caster's depth program too. Off: as before) */
            if (!skinned && shadowReceiverMaterial(*mi)) v = SG_WARM_SHADOW;
            if (rm.isShadowCaster(rm.getInstance(d.e))) c = skinned ? SG_WARM_CASTER_SKINNED : SG_WARM_CASTER;
        }
        if (d.seenMi == d.mi && d.seenVariant == (v | c)) continue;
        d.seenMi = d.mi; d.seenVariant = uint8_t(v | c);
        if (!mi) mi = C->mis.get(d.mi);
        if (!mi) continue;
        uint16_t& mk = warmMark(mi->material);
        for (uint8_t k : { v, c }) {
            if (!k || (mk & (k << 8))) continue;
            mk |= uint16_t(k << 8); gWarm.pairs++;
            if (gWarm.loading) { mk |= k; gWarm.inLoading++; }
            else if (!(mk & k)) {
                gWarm.unwarmed++;
                if (gWarm.list.size() < 3 * 4096) { gWarm.list.push_back(mi->material); gWarm.list.push_back(k); gWarm.list.push_back(C->stats.frame); }
            }
        }
    }
}

void warmTeardown(Engine* E) {
    for (auto const& w : gWarm.live) { C->scene->remove(w.e); E->getRenderableManager().destroy(w.e); EntityManager::get().destroy(w.e); }
    for (MaterialInstance* mi : gWarm.mis) if (mi) E->destroy(mi);
    if (gWarm.vb) E->destroy(gWarm.vb);
    if (gWarm.ib) E->destroy(gWarm.ib);
    if (gWarm.t2) E->destroy(gWarm.t2);
    if (gWarm.tArr) E->destroy(gWarm.tArr);
    gWarm = WarmState{};
}

uint32_t warmInfo(uint32_t* out, uint32_t cap) {
    if (!out || cap < 8) return 0;
    const uint32_t n = (uint32_t)std::min<size_t>(gWarm.list.size() / 3, (cap - 8) / 3);
    out[0] = gWarm.loading ? 1 : 0; out[1] = uint32_t(gWarm.queue.size() - gWarm.head + gWarm.live.size()); out[2] = gWarm.drawn;
    out[3] = gWarm.pairs; out[4] = gWarm.inLoading; out[5] = gWarm.unwarmed; out[6] = n; out[7] = gWarm.skipped;
    memcpy(out + 8, gWarm.list.data(), 12ull * n);
    return n;
}

/* the ledger's marks by material id (bits 0-1 warmed plain / skinned, 4-5 drawn plain / skinned), for the report of
   what was warmed and never drawn (the shadow pairs are not in this byte: sg_warm_info counts them) */
uint32_t warmMarks(uint8_t* out, uint32_t cap) {
    const uint32_t n = (uint32_t)std::min<size_t>(gWarm.mark.size(), cap);
    if (out) for (uint32_t i = 0; i < n; i++) { const uint16_t m = gWarm.mark[i]; out[i] = uint8_t((m & 3) | (((m >> 8) & 3) << 4)); } /* (the byte layout of before: plain / skinned) */
    return n;
}
