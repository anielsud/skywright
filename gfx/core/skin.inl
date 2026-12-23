/* skin.inl: skinning (C2g). Included by core.cpp inside its anonymous namespace (uses its tables and fail()).

   A skin is one Filament SkinningBuffer: a bone palette of 1..256 matrices that every drawable of one skeleton
   shares (the game merges each person into one or two drawables over one skeleton: crewMerge.js). SKIN_ATTACH
   rebuilds the drawable's renderable with .skinning(buffer, boneCount, 0), because Filament only turns skinning on
   when a renderable is built (RenderableManager.cpp: setSkinning() is called from Builder::build only;
   setSkinningBuffer() on an unskinned renderable is a failed precondition). The rebuild keeps everything the
   renderable had (bounds, material instance, geometry range, layers, channel, priority, culling, shadows, blend
   order), read back from Filament, so it is order-independent with the other per-drawable records.

   Costs (Filament 1.82.0, OpenGL / WebGL 2): every skin is a 16 KiB uniform buffer whatever its bone count
   (SkinningBuffer.cpp: physical size rounded up to CONFIG_MAX_BONE_COUNT = 256 bones of 64 bytes, because a GL
   uniform block must be backed by a buffer at least its declared size). SKIN_BONES converts each matrix on the CPU
   (transpose + cofactor matrix for normals: FSkinningBuffer::makeBone) and uploads count * 64 bytes with one
   bufferSubData. In the shader, positions (and Filament's own tangent frame) are skinned: up to 4 bones per vertex
   from BONE_INDICES / BONE_WEIGHTS. A material that carries its normal in a custom attribute skins it itself (see
   gfx/test/materials/test_skin.mat). */

static_assert(sizeof(SgSkinCreate) == 8 && sizeof(SgSkinBones) == 12 && sizeof(SgSkinAttach) == 8, "skin records");

struct Skin {
    bool live = false;
    SkinningBuffer* sb = nullptr;
    uint32_t boneCount = 0;
    uint32_t refs = 0;
};

struct SkinState {
    Table<Skin> skins;
    std::vector<uint32_t> drawableSkin;  /* by drawable id: attached skin id, 0 none */
    std::vector<uint8_t> meshSlots;      /* by mesh id: bit 0 BONE_INDICES, bit 1 BONE_WEIGHTS declared */
    uint32_t live = 0, skinned = 0, bonesThisFrame = 0;
};
SkinState gSkin;

/* MESH_CREATE hook, per attribute: bone attributes must have types the skinning shader can read. Filament makes
   BONE_INDICES an integer attribute itself (VertexBuffer.cpp, FLAG_INTEGER_TARGET), so it must not be normalized. */
int skinCheckAttrib(uint32_t mesh, uint32_t i, SgAttrib const& a) {
    uint32_t kind = a.type >> 2, n = (a.type & 3) + 1;
    if (a.slot == SG_SLOT_BONE_INDICES && !(n == 4 && (kind == SG_U8 || kind == SG_U16) && !(a.flags & SG_ATTR_NORMALIZED)))
        return fail(SG_E_VALUE, mesh, "attrib %u: BONE_INDICES must be u8x4 or u16x4, not normalized", i);
    if (a.slot == SG_SLOT_BONE_WEIGHTS && !(n == 4 && (kind == SG_F32 || kind == SG_F16 ||
                                                       ((kind == SG_U8 || kind == SG_U16) && (a.flags & SG_ATTR_NORMALIZED)))))
        return fail(SG_E_VALUE, mesh, "attrib %u: BONE_WEIGHTS must be f32x4, f16x4, or u8x4 / u16x4 normalized", i);
    return SG_OK;
}
/* MESH_CREATE hook, after success: which bone slots the mesh declares (SKIN_ATTACH needs both) */
void skinNoteMesh(uint32_t mesh, uint32_t seenSlots) {
    if (mesh >= gSkin.meshSlots.size()) gSkin.meshSlots.resize(std::max<size_t>(mesh + 1, gSkin.meshSlots.size() * 2), 0);
    gSkin.meshSlots[mesh] = uint8_t(((seenSlots >> SG_SLOT_BONE_INDICES) & 1) | (((seenSlots >> SG_SLOT_BONE_WEIGHTS) & 1) << 1));
}

int opSkinCreate(const uint8_t* p, uint32_t size) {
    SgSkinCreate h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "SKIN_CREATE: size"); memcpy(&h, p, sizeof h);
    Skin* s = gSkin.skins.slotFor(h.id);
    if (!s) return fail(SG_E_ID, h.id, "SKIN_CREATE: bad id %u", h.id);
    if (s->live) return fail(SG_E_LIVE, h.id, "SKIN_CREATE: skin %u is live", h.id);
    if (h.boneCount < 1 || h.boneCount > 256) return fail(SG_E_VALUE, h.id, "SKIN_CREATE: %u bones (1..256: Filament's CONFIG_MAX_BONE_COUNT)", h.boneCount);
    s->sb = SkinningBuffer::Builder().boneCount(h.boneCount).initialize(true).build(*C->engine);
    if (!s->sb) return fail(SG_E_FILAMENT, h.id, "SKIN_CREATE: Filament refused");
    s->live = true; s->boneCount = h.boneCount; s->refs = 0;
    gSkin.live++;
    return SG_OK;
}

int opSkinBones(const uint8_t* p, uint32_t size) {
    SgSkinBones h; if (!readAt(p, size, h)) return fail(SG_E_RECORD, 0, "SKIN_BONES: short record");
    if (size != sizeof h + 64ull * h.count) return fail(SG_E_RECORD, h.id, "SKIN_BONES: size %u for %u bones", size, h.count);
    Skin* s = gSkin.skins.get(h.id);
    if (!s) return fail(SG_E_DEAD, h.id, "SKIN_BONES: skin %u not live", h.id);
    if (!h.count || h.first >= s->boneCount || h.count > s->boneCount - h.first)
        return fail(SG_E_VALUE, h.id, "SKIN_BONES: bones %u+%u outside %u", h.first, h.count, s->boneCount);
    /* (the packet is only 4-byte aligned; mat4f wants 16) */
    static std::vector<mat4f> m; m.resize(h.count);
    memcpy(m.data(), dataOf(p, sizeof h), 64ull * h.count);
    for (uint32_t i = 0; i < h.count; i++) {  /* NaN or infinite bones would make the whole figure vanish silently */
        const float* f = &m[i][0][0];
        for (int k = 0; k < 16; k++) if (!std::isfinite(f[k])) return fail(SG_E_VALUE, h.id, "SKIN_BONES: bone %u is not finite", h.first + i);
    }
    s->sb->setBones(*C->engine, m.data(), h.count, h.first);
    gSkin.bonesThisFrame += h.count;
    return SG_OK;
}

int opSkinDestroy(const uint8_t* p, uint32_t size) {
    SgId h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "SKIN_DESTROY: size"); memcpy(&h, p, 4);
    Skin* s = gSkin.skins.get(h.id);
    if (!s) return fail(SG_E_DEAD, h.id, "SKIN_DESTROY: skin %u not live", h.id);
    if (s->refs) return fail(SG_E_IN_USE, h.id, "SKIN_DESTROY: skin %u used by %u drawables", h.id, s->refs);
    C->engine->destroy(s->sb);
    *s = Skin{};
    gSkin.live--;
    return SG_OK;
}

/* Rebuild a drawable's renderable on the same entity, keeping its state, with or without a skin. */
int rebuildRenderable(uint32_t id, Drawable* d, Skin* skin) {
    auto& rm = C->engine->getRenderableManager();
    auto ri = rm.getInstance(d->e);
    if (rm.getPrimitiveCount(ri) != 1 || rm.getInstanceCount(ri) > 1)
        return fail(SG_E_UNSUPPORTED, id, "SKIN_ATTACH: drawable %u has %zu primitives / %zu instances (skinned drawables are single, not instanced)",
                    id, rm.getPrimitiveCount(ri), rm.getInstanceCount(ri));
    Mesh* m = C->meshes.get(d->mesh);
    const Box aabb = rm.getAxisAlignedBoundingBox(ri);
    MaterialInstance* mi = rm.getMaterialInstanceAt(ri, 0);
    const uint8_t layers = rm.getLayerMask(ri), channel = rm.getChannel(ri), priority = rm.getPriority(ri);
    const bool culling = rm.isCullingEnabled(ri), caster = rm.isShadowCaster(ri), receiver = rm.isShadowReceiver(ri);
    const uint16_t blendOrder = rm.getBlendOrderAt(ri, 0);
    const bool globalBlend = rm.isGlobalBlendOrderEnabledAt(ri, 0);
    rm.destroy(d->e);
    RenderableManager::Builder b(1);
    b.boundingBox(aabb).material(0, mi)
        .geometry(0, primOf(m->primitive), m->vb, m->ib, d->offset, d->count)
        .layerMask(0xFF, layers).channel(channel).priority(priority)
        .culling(culling).castShadows(caster).receiveShadows(receiver)
        .blendOrder(0, blendOrder).globalBlendOrderEnabled(0, globalBlend);
    if (skin) b.enableSkinningBuffers(true).skinning(skin->sb, skin->boneCount, 0);
    b.build(*C->engine, d->e);
    return SG_OK;
}

int opSkinAttach(const uint8_t* p, uint32_t size) {
    SgSkinAttach h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "SKIN_ATTACH: size"); memcpy(&h, p, sizeof h);
    Drawable* d = C->drawables.get(h.drawable);
    if (!d) return fail(SG_E_DEAD, h.drawable, "SKIN_ATTACH: drawable %u not live", h.drawable);
    Skin* s = nullptr;
    if (h.skin && d->instances) return fail(SG_E_UNSUPPORTED, h.drawable, "SKIN_ATTACH: drawable %u has instances %u (skinned drawables are single, not instanced)", h.drawable, d->instances);
    if (h.skin) {
        s = gSkin.skins.get(h.skin);
        if (!s) return fail(SG_E_DEAD, h.drawable, "SKIN_ATTACH: skin %u not live", h.skin);
        if (d->mesh >= gSkin.meshSlots.size() || gSkin.meshSlots[d->mesh] != 3)
            return fail(SG_E_VALUE, h.drawable, "SKIN_ATTACH: mesh %u has no BONE_INDICES + BONE_WEIGHTS (slots 5, 6)", d->mesh);
    }
    if (h.drawable >= gSkin.drawableSkin.size()) gSkin.drawableSkin.resize(std::max<size_t>(h.drawable + 1, gSkin.drawableSkin.size() * 2), 0);
    uint32_t& cur = gSkin.drawableSkin[h.drawable];
    if (cur == h.skin) return SG_OK;
    if (int e = rebuildRenderable(h.drawable, d, s)) return e;
    if (Skin* old = gSkin.skins.get(cur)) { old->refs--; gSkin.skinned--; }
    cur = h.skin;
    if (s) { s->refs++; gSkin.skinned++; }
    return SG_OK;
}

bool skinIsSkinned(uint32_t drawable) { return drawable < gSkin.drawableSkin.size() && gSkin.drawableSkin[drawable]; }

/* destroyDrawable hook: release the drawable's skin */
void skinOnDrawableDestroy(uint32_t drawable) {
    if (drawable >= gSkin.drawableSkin.size() || !gSkin.drawableSkin[drawable]) return;
    if (Skin* s = gSkin.skins.get(gSkin.drawableSkin[drawable])) { s->refs--; gSkin.skinned--; }
    gSkin.drawableSkin[drawable] = 0;
}

/* sg_destroy hook, after the drawables */
void skinTeardown(Engine* e) {
    for (auto& s : gSkin.skins.v) if (s.live) e->destroy(s.sb);
    gSkin = SkinState{};
}
