/* instancing.inl (C2a): instanced drawables on the data-texture path. Included by core.cpp inside its anonymous
   namespace (it uses the core's tables, fail() and C), so it adds no symbols and no build step.

   Why not Filament's InstanceBuffer: InstanceBuffer::Builder::build and RenderableManager::Builder::build refuse
   more than CONFIG_MAX_INSTANCES instances when transforms come from an InstanceBuffer, and that constant is 8
   under __EMSCRIPTEN__ (libs/filabridge/include/private/filament/EngineEnums.h; checks in
   filament/src/details/InstanceBuffer.cpp and filament/src/components/RenderableManager.cpp), 64 elsewhere.
   Manual instancing (Builder::instances(n) / RenderableManager::setInstanceCount without a buffer) allows up to
   MAX_INSTANCE_COUNT = 32767 per renderable (filament/src/components/RenderableManager.cpp) and draws them in one
   glDrawElementsInstanced; every instance then sees the renderable's own object uniforms (i = 0 in
   initObjectUniforms, shaders/src/surface_instancing.glsl), and an `instanced: true` material gets
   getInstanceIndex() to fetch its own row from a texture. Filament has no per-instance vertex attributes. */

struct Instances {
    bool live = false;
    uint32_t drawable = 0;
    uint32_t capacity = 0, texels = 0, count = 0;
    uint32_t width = 0, height = 0;      /* texture size in texels; record i starts at linear texel i*texels */
    Texture* tex = nullptr;
    std::string samplerName;             /* the sampler parameter it is bound to on the drawable's material */
    Box bounds;
    /* INSTANCES_BLOCKS (#642 cull2): the records kept, the blocks, the last frame's blocks in view and count drawn */
    struct Block { uint32_t first = 0, count = 0; float box[6] = {}; };
    std::vector<float> rec; std::vector<Block> blocks; std::vector<uint8_t> inView; float far = 0;
    uint32_t drawn = 0, blockIndex = 0; bool dirty = false;
};
Table<Instances> gInstances;
constexpr uint32_t SG_INSTANCE_TEX_WIDTH = 2048;  /* the GLES 3.0 / WebGL 2 minimum MAX_TEXTURE_SIZE */

uint32_t instancesDrawn(Drawable const& d) {
    if (!d.instances) return 1;
    Instances* s = gInstances.get(d.instances);
    return s ? (s->blocks.empty() ? s->count : s->drawn) : 1;
}
/* (#642 cull2) a world box [min, max] against a frustum's six planes, Filament's own test (Culler::intersects, scalar form:
   visible while every plane's dot is negative) written out: Frustum::intersects(Box) runs the culler's batch of 8 for one
   box, which at the pieces' and blocks' thousands a frame was 10% of the core's frame (#642 cull2's profile) */
inline bool boxInFrustum(math::float4 const* P, const float* b) {
    const float cx = 0.5f * (b[0] + b[3]), cy = 0.5f * (b[1] + b[4]), cz = 0.5f * (b[2] + b[5]), ex = 0.5f * (b[3] - b[0]), ey = 0.5f * (b[4] - b[1]), ez = 0.5f * (b[5] - b[2]);
    for (int j = 0; j < 6; j++) {
        const float dot = P[j].x * cx - std::abs(P[j].x) * ex + P[j].y * cy - std::abs(P[j].y) * ey + P[j].z * cz - std::abs(P[j].z) * ez + P[j].w;
        if (!std::signbit(dot)) return false;
    }
    return true;
}
bool castSeen(math::float4 const* planes, const float* b, math::double3 const& cam, bool casts); /* (drawbox.inl) */
std::vector<uint32_t> gBlockSets; /* (instance sets with blocks: Instances::blockIndex) */
struct BlockInfo { uint32_t sets = 0, blocks = 0, drawn = 0, culled = 0, packs = 0; } gBlockInfo; /* the last frame's (sg_cull_info) */
/* records [first, first + count) of a set's table from src: one linear run of texels, up to three rectangles (head of a
   texture row, whole rows, tail) */
void uploadRecords(Instances* s, uint32_t first, uint32_t count, const uint8_t* src) {
    uint32_t t0 = first * s->texels, t1 = t0 + count * s->texels, W = s->width;
    while (t0 < t1) {
        uint32_t x = t0 % W, y = t0 / W, w, rows;
        if (x || t1 - t0 < W) { w = std::min(W - x, t1 - t0); rows = 1; }
        else { w = W; rows = (t1 - t0) / W; }
        size_t n = size_t(w) * rows * 16;
        s->tex->setImage(*C->engine, 0, x, y, w, rows,
            Texture::PixelBufferDescriptor(copyBytes(src, n), n, Texture::Format::RGBA, Texture::Type::FLOAT, freeCb));
        src += n; t0 += w * rows;
    }
}

/* the sampler of `name` on material `m`, by the caller's binding (MATERIAL_PARAM); -1 if not bound */
int samplerParamByName(Mat const* m, std::string const& name) {
    for (size_t i = 0; i < m->params.size(); i++) if (m->params[i].sampler && m->params[i].name == name) return int(i);
    return -1;
}

void bindInstanceTexture(Mi* mi, Instances const& s) {
    TextureSampler smp(TextureSampler::MinFilter::NEAREST, TextureSampler::MagFilter::NEAREST);
    mi->mi->setParameter(s.samplerName.c_str(), s.samplerName.size(), s.tex, smp);
}

/* A material instance must never keep a destroyed texture in a sampler: Filament resolves every sampler of a material
   instance when it draws with it, and a freed texture handle is a failed postcondition there (HandleAllocator::handleCast
   "use-after-free of Handle ... tag=FTexture", from GLDescriptorSet::bind), which aborts the whole module (#642: the
   canyon crash: flora.js destroyed an impostor set, its bigger replacement was refused, and the drawable, back to one
   copy, drew with the freed rows). So when an instance set is destroyed or moves to another material instance, the
   material instance it leaves gets this: one RGBA32F texel of zeros, a record that draws nothing (a zero matrix). */
Texture* gInstanceBlank = nullptr;
void releaseInstanceSampler(Mi* mi, std::string const& samplerName) {
    if (!mi || !mi->live) return;
    if (!gInstanceBlank) {
        gInstanceBlank = Texture::Builder().width(1).height(1).levels(1).format(Texture::InternalFormat::RGBA32F)
            .sampler(Texture::Sampler::SAMPLER_2D).build(*C->engine);
        gInstanceBlank->setImage(*C->engine, 0, Texture::PixelBufferDescriptor(calloc(16, 1), 16, Texture::Format::RGBA, Texture::Type::FLOAT, freeCb));
    }
    TextureSampler smp(TextureSampler::MinFilter::NEAREST, TextureSampler::MagFilter::NEAREST);
    mi->mi->setParameter(samplerName.c_str(), samplerName.size(), gInstanceBlank, smp);
    mi->instanceSet = 0; mi->instanceParam = -1;
}
/* sg_destroy, after the material instances */
void instancesTeardownBlank(Engine* e) { if (gInstanceBlank) e->destroy(gInstanceBlank); gInstanceBlank = nullptr; }
bool skinIsSkinned(uint32_t drawable); /* skin.inl */

int opInstancesCreate(const uint8_t* p, uint32_t size) {
    SgInstancesCreate h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "INSTANCES_CREATE: size %u", size); memcpy(&h, p, sizeof h);
    Instances* s = gInstances.slotFor(h.id);
    if (!s) return fail(SG_E_ID, h.id, "INSTANCES_CREATE: bad id %u", h.id);
    if (s->live) return fail(SG_E_LIVE, h.id, "INSTANCES_CREATE: instances %u are live", h.id);
    Drawable* d = C->drawables.get(h.drawable);
    if (!d) return fail(SG_E_DEAD, h.id, "INSTANCES_CREATE: drawable %u not live", h.drawable);
    if (d->instances) return fail(SG_E_LIVE, h.id, "INSTANCES_CREATE: drawable %u already has instances %u", h.drawable, d->instances);
    if (skinIsSkinned(h.drawable)) return fail(SG_E_UNSUPPORTED, h.id, "INSTANCES_CREATE: drawable %u is skinned (skinned drawables are single, not instanced)", h.drawable);
    if (!h.capacity || h.capacity > 32767) return fail(SG_E_VALUE, h.id, "INSTANCES_CREATE: capacity %u (1..32767)", h.capacity);
    if (!h.texels || h.texels > 64) return fail(SG_E_VALUE, h.id, "INSTANCES_CREATE: %u texels per row (1..64)", h.texels);
    if (h.count > h.capacity) return fail(SG_E_VALUE, h.id, "INSTANCES_CREATE: count %u > capacity %u", h.count, h.capacity);
    /* record-table layout (gfx/materials/include/datatex.glsl): recordsPerRow records of `texels` texels per row. A
       record never straddles a row, and a run of records is one linear run of texels, t = i * texels. */
    uint32_t rpr = h.recordsPerRow ? h.recordsPerRow : 256;
    if (uint64_t(rpr) * h.texels > SG_INSTANCE_TEX_WIDTH)
        return fail(SG_E_VALUE, h.id, "INSTANCES_CREATE: %u records x %u texels per row > %u", rpr, h.texels, SG_INSTANCE_TEX_WIDTH);
    for (int k = 0; k < 3; k++)
        if (!(h.aabbHalf[k] >= 0) || !std::isfinite(h.aabbCenter[k]) || !std::isfinite(h.aabbHalf[k]))
            return fail(SG_E_VALUE, h.id, "INSTANCES_CREATE: bad bounds");
    Mi* mi = C->mis.get(d->mi);
    Mat* mat = mi ? C->materials.get(mi->material) : nullptr;
    if (!mi || !mat) return fail(SG_E_STATE, h.id, "INSTANCES_CREATE: drawable %u has no live material", h.drawable);
    if (mi->refs != 1 || mi->instanceSet) return fail(SG_E_IN_USE, h.id, "INSTANCES_CREATE: material instance %u is used by %u drawables (an instanced drawable needs its own)", d->mi, mi->refs);
    /* (Filament's public Material API does not say whether a material is `instanced: true`; one that is not
       draws every copy at the same place, which the caller sees at once.) */
    Param* q = boundParam(mi, h.samplerParam);
    if (!q || !q->sampler) return fail(SG_E_VALUE, h.id, "INSTANCES_CREATE: param id %u is not a bound sampler", h.samplerParam);

    uint32_t w = std::min(rpr, h.capacity) * h.texels, hgt = (h.capacity + rpr - 1) / rpr;
    s->tex = Texture::Builder().name(utils::StaticString("rows")).width(w).height(hgt).levels(1).format(Texture::InternalFormat::RGBA32F)
        .sampler(Texture::Sampler::SAMPLER_2D).build(*C->engine);
    if (!s->tex) return fail(SG_E_FILAMENT, h.id, "INSTANCES_CREATE: Filament refused the %ux%u RGBA32F texture", w, hgt);
    /* zero-fill so rows never written read as zeros, not undefined memory */
    size_t bytes = size_t(w) * hgt * 16;
    s->tex->setImage(*C->engine, 0, Texture::PixelBufferDescriptor(calloc(bytes, 1), bytes, Texture::Format::RGBA, Texture::Type::FLOAT, freeCb));
    s->live = true; s->drawable = h.drawable; s->capacity = h.capacity; s->texels = h.texels; s->count = h.count;
    s->width = w; s->height = hgt; s->samplerName = q->name;
    s->bounds = Box{ float3(h.aabbCenter[0], h.aabbCenter[1], h.aabbCenter[2]), float3(h.aabbHalf[0], h.aabbHalf[1], h.aabbHalf[2]) };
    bindInstanceTexture(mi, *s);
    mi->instanceSet = h.id; mi->instanceParam = int(h.samplerParam);
    d->instances = h.id;
    auto& rm = C->engine->getRenderableManager(); auto ri = rm.getInstance(d->e);
    rm.setAxisAlignedBoundingBox(ri, s->bounds);
    rm.setInstanceCount(ri, h.count);
    d->empty = h.count == 0; applyLayerMask(*d);
    return SG_OK;
}

int opInstancesData(const uint8_t* p, uint32_t size) {
    SgInstancesData h; if (!readAt(p, size, h)) return fail(SG_E_RECORD, 0, "INSTANCES_DATA: short record");
    Instances* s = gInstances.get(h.id);
    if (!s) return fail(SG_E_DEAD, h.id, "INSTANCES_DATA: instances %u not live", h.id);
    if (!h.count || uint64_t(h.first) + h.count > s->capacity) return fail(SG_E_VALUE, h.id, "INSTANCES_DATA: rows %u+%u outside capacity %u", h.first, h.count, s->capacity);
    uint64_t floats = uint64_t(h.count) * s->texels * 4;
    if (size != sizeof h + 4 * floats) return fail(SG_E_RECORD, h.id, "INSTANCES_DATA: size %u for %u rows of %u texels", size, h.count, s->texels);
    const uint8_t* src = dataOf(p, sizeof h);
    if (!s->blocks.empty()) { memcpy(s->rec.data() + size_t(h.first) * s->texels * 4, src, size_t(floats) * 4); s->dirty = true; return SG_OK; } /* (blocks: packed by the frame's pass) */
    uploadRecords(s, h.first, h.count, src);
    return SG_OK;
}

int opInstancesCount(const uint8_t* p, uint32_t size) {
    SgInstancesCount h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "INSTANCES_COUNT: size"); memcpy(&h, p, sizeof h);
    Instances* s = gInstances.get(h.id);
    if (!s) return fail(SG_E_DEAD, h.id, "INSTANCES_COUNT: instances %u not live", h.id);
    if (h.count > s->capacity) return fail(SG_E_VALUE, h.id, "INSTANCES_COUNT: %u > capacity %u", h.count, s->capacity);
    if (!s->blocks.empty()) { if (h.count != s->count) { s->count = h.count; s->dirty = true; } return SG_OK; } /* (blocks: the frame's pass sets the count drawn) */
    if (h.count != s->count) {
        auto& rm = C->engine->getRenderableManager();
        Drawable& d = C->drawables.v[s->drawable];
        rm.setInstanceCount(rm.getInstance(d.e), h.count);
        s->count = h.count;
        if ((h.count == 0) != d.empty) { d.empty = h.count == 0; applyLayerMask(d); } /* (none: out of the scene, Drawable::empty) */
    }
    return SG_OK;
}

int opInstancesBounds(const uint8_t* p, uint32_t size) {
    SgInstancesBounds h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "INSTANCES_BOUNDS: size"); memcpy(&h, p, sizeof h);
    Instances* s = gInstances.get(h.id);
    if (!s) return fail(SG_E_DEAD, h.id, "INSTANCES_BOUNDS: instances %u not live", h.id);
    for (int k = 0; k < 3; k++)
        if (!(h.aabbHalf[k] >= 0) || !std::isfinite(h.aabbCenter[k]) || !std::isfinite(h.aabbHalf[k]))
            return fail(SG_E_VALUE, h.id, "INSTANCES_BOUNDS: bad bounds: %u of %u, %g %g %g, half %g %g %g", s->count, s->capacity, h.aabbCenter[0], h.aabbCenter[1], h.aabbCenter[2], h.aabbHalf[0], h.aabbHalf[1], h.aabbHalf[2]);
    s->bounds = Box{ float3(h.aabbCenter[0], h.aabbCenter[1], h.aabbCenter[2]), float3(h.aabbHalf[0], h.aabbHalf[1], h.aabbHalf[2]) };
    auto& rm = C->engine->getRenderableManager();
    rm.setAxisAlignedBoundingBox(rm.getInstance(C->drawables.v[s->drawable].e), s->bounds);
    return SG_OK;
}

/* the drawable goes back to one copy with its mesh's bounds; its material instance is free to share again, its rows
   sampler on the blank texel (releaseInstanceSampler: never on the destroyed texture) */
void blocksForget(Instances* s) {
    if (s->blocks.empty()) return;
    const uint32_t last = gBlockSets.back(); gBlockSets[s->blockIndex] = last; gInstances.v[last].blockIndex = s->blockIndex; gBlockSets.pop_back();
    s->blocks.clear(); s->inView.clear();
}
void destroyInstances(uint32_t id, Instances* s) {
    blocksForget(s);
    Drawable& d = C->drawables.v[s->drawable];
    auto& rm = C->engine->getRenderableManager(); auto ri = rm.getInstance(d.e);
    rm.setInstanceCount(ri, 1);
    if (Mesh* m = C->meshes.get(d.mesh)) rm.setAxisAlignedBoundingBox(ri, m->aabb);
    d.instances = 0;
    if (d.empty) { d.empty = false; applyLayerMask(d); }
    if (Mi* mi = C->mis.get(d.mi)) if (mi->instanceSet == id) releaseInstanceSampler(mi, s->samplerName); /* (before the texture goes) */
    C->engine->destroy(s->tex);
    *s = Instances{};
}

int opInstancesDestroy(const uint8_t* p, uint32_t size) {
    SgId h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "INSTANCES_DESTROY: size"); memcpy(&h, p, 4);
    Instances* s = gInstances.get(h.id);
    if (!s) return fail(SG_E_DEAD, h.id, "INSTANCES_DESTROY: instances %u not live", h.id);
    destroyInstances(h.id, s);
    return SG_OK;
}

void destroyAllInstances() {
    for (uint32_t i = 0; i < gInstances.v.size(); i++) if (gInstances.v[i].live) destroyInstances(i, &gInstances.v[i]);
    gInstances.v.clear();
}

/* ---- instance blocks (INSTANCES_BLOCKS, #642 cull2) ----
   A tile's lamp posts (or trees) are one instanced draw over a 2.5 km tile, shown while any of it is near: every post's
   vertices ran, in view or not. With blocks the core draws only the blocks in view (and within far), their records
   packed to the front of the table: still one draw. */
int opInstancesBlocks(const uint8_t* p, uint32_t size) {
    SgInstancesBlocks h; if (size < sizeof h) return fail(SG_E_RECORD, 0, "INSTANCES_BLOCKS: size %u", size); memcpy(&h, p, sizeof h);
    if (size != sizeof h + uint64_t(sizeof(SgInstanceBlock)) * h.count) return fail(SG_E_RECORD, h.id, "INSTANCES_BLOCKS: size %u for %u blocks", size, h.count);
    Instances* s = gInstances.get(h.id);
    if (!s) return fail(SG_E_DEAD, h.id, "INSTANCES_BLOCKS: instances %u not live", h.id);
    if (!std::isfinite(h.far) || h.far < 0) return fail(SG_E_VALUE, h.id, "INSTANCES_BLOCKS: far not finite or < 0");
    uint32_t end = 0;
    for (uint32_t k = 0; k < h.count; k++) {
        SgInstanceBlock b; memcpy(&b, dataOf(p, sizeof h) + sizeof b * k, sizeof b);
        if (b.first < end || uint64_t(b.first) + b.count > s->capacity) return fail(SG_E_VALUE, h.id, "INSTANCES_BLOCKS[%u]: %u+%u overlaps or past capacity %u", k, b.first, b.count, s->capacity);
        for (int a = 0; a < 3; a++) if (!std::isfinite(b.min[a]) || !std::isfinite(b.max[a]) || b.min[a] > b.max[a]) return fail(SG_E_VALUE, h.id, "INSTANCES_BLOCKS[%u]: box axis %d not finite or min > max", k, a);
        end = b.first + b.count;
    }
    Drawable& d = C->drawables.v[s->drawable];
    auto& rm = C->engine->getRenderableManager();
    if (!h.count) { /* (none: the records kept drawn as written) */
        if (s->blocks.empty()) return SG_OK;
        blocksForget(s);
        uploadRecords(s, 0, s->capacity, reinterpret_cast<const uint8_t*>(s->rec.data()));
        s->rec.clear(); s->rec.shrink_to_fit();
        rm.setInstanceCount(rm.getInstance(d.e), s->count);
        if ((s->count == 0) != d.empty) { d.empty = s->count == 0; applyLayerMask(d); }
        return SG_OK;
    }
    if (s->blocks.empty()) { /* (nothing drawn until the frame's pass packs the blocks in view) */
        s->blockIndex = (uint32_t)gBlockSets.size(); gBlockSets.push_back(h.id); s->rec.assign(size_t(s->capacity) * s->texels * 4, 0.0f);
        rm.setInstanceCount(rm.getInstance(d.e), 0); s->drawn = 0; if (!d.empty) { d.empty = true; applyLayerMask(d); }
    }
    s->blocks.resize(h.count); s->inView.assign(h.count, 2); s->far = h.far; s->dirty = true;
    for (uint32_t k = 0; k < h.count; k++) { SgInstanceBlock b; memcpy(&b, dataOf(p, sizeof h) + sizeof b * k, sizeof b); s->blocks[k].first = b.first; s->blocks[k].count = b.count; memcpy(s->blocks[k].box, b.min, 12); memcpy(s->blocks[k].box + 3, b.max, 12); }
    return SG_OK;
}

/* the frame's pass, after drawBoxFrame (the drawable's own culling) and before the occlusion and the stats */
void instBlocksFrame() {
    gBlockInfo = BlockInfo{};
    if (gBlockSets.empty()) return;
    const Frustum frustum = C->camera->getFrustum();
    const double3 cam = C->camera->getPosition();
    auto& rm = C->engine->getRenderableManager();
    static std::vector<uint8_t> pack;
    for (uint32_t id : gBlockSets) {
        Instances* s = &gInstances.v[id];
        Drawable& d = C->drawables.v[s->drawable];
        if (!d.visible || d.culled) continue; /* (not drawn anyway: what it had is kept) */
        const double far2 = s->far > 0 ? double(s->far) * s->far : -1;
        bool changed = s->dirty; uint32_t n = 0, culled = 0, inBlocks = 0;
        const bool casts = rm.isShadowCaster(rm.getInstance(d.e)); /* (a tree beside the picture throws its shadow into it) */
        for (size_t k = 0; k < s->blocks.size(); k++) {
            auto const& b = s->blocks[k]; const float* x = b.box;
            const uint32_t cnt = b.first >= s->count ? 0 : std::min(b.count, s->count - b.first);
            bool in = cnt > 0 && castSeen(frustum.getNormalizedPlanes(), x, cam, casts);
            if (in && far2 > 0) {
                const double dx = std::max({ double(x[0]) - cam.x, 0.0, cam.x - double(x[3]) }), dz = std::max({ double(x[2]) - cam.z, 0.0, cam.z - double(x[5]) });
                in = dx * dx + dz * dz <= far2;
            }
            if (uint8_t(in) != s->inView[k]) { s->inView[k] = uint8_t(in); changed = true; }
            if (in) { n += cnt; inBlocks++; } else culled += cnt;
        }
        gBlockInfo.sets++; gBlockInfo.blocks += inBlocks; gBlockInfo.drawn += n; gBlockInfo.culled += culled;
        if (!changed) continue;
        s->dirty = false;
        if (n) { /* (the blocks in view packed to the front of the table, one upload) */
            const size_t rb = size_t(s->texels) * 16; pack.resize(n * rb); uint32_t o = 0;
            for (size_t k = 0; k < s->blocks.size(); k++) if (s->inView[k]) {
                auto const& b = s->blocks[k]; const uint32_t cnt = std::min(b.count, s->count - b.first);
                memcpy(pack.data() + size_t(o) * rb, reinterpret_cast<const uint8_t*>(s->rec.data()) + size_t(b.first) * rb, cnt * rb); o += cnt;
            }
            uploadRecords(s, 0, n, pack.data()); gBlockInfo.packs++;
        }
        if (n != s->drawn) { rm.setInstanceCount(rm.getInstance(d.e), n); s->drawn = n; }
        if ((n == 0) != d.empty) { d.empty = n == 0; applyLayerMask(d); }
    }
}
