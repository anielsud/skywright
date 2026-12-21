/* drawbox.inl (#642, draw-side CPU): DRAW_BOX, a world box per drawable that the core culls by and orders near-first by,
   every frame from view 1's camera. Included by core.cpp inside its anonymous namespace, after drawstate.inl.

   What it replaces: the buildings layer (src/gfx/layers/buildings.js) tested each of its ~2,000 drawables' boxes against
   the frustum in JavaScript every drawn frame, sent VISIBILITY as they crossed its edge, and set each one's priority from
   the camera's distance to its box (near first: the tile the camera stands in drawn before the ones beyond it, which
   shaded ~0.9 of the screen's pixels for nothing at street level when Filament's centre-distance order drew it last).
   Here the same tests run in C++ on the box the layer sent once (and again only when it changes).

   A culled drawable is treated exactly as a hidden one (applyLayerMask: layer mask 0, out of the scene, not counted in
   the stats), while its VISIBILITY state is kept: shown() = visible && !culled. The frustum is Filament's own culling
   frustum of view 1 (Camera::getFrustum: the CAMERA record's projection and model matrix), the box test conservative
   (Frustum::intersects), as three's Frustum.intersectsBox was.

   Near-first, ranked (SG_BOX_NEAR_FIRST with SG_BOX_CULL; #642 city order): every frame after the occlusion pass the
   shown ranked drawables are sorted by the camera's distance r to the nearest point of their box (ties: the distance to
   the box's centre, then the box itself, so the two halves of a building record, which share a box, sort together) and
   drawn in that order. Filament's opaque key is (channel, priority, 10-bit Z bucket, material), the Z bucket the top
   bits of the depth of the drawable's world box centre (two buckets an octave). So each run of equal boxes gets a slot:
   priority slot / RANK_K (0-6) and a bucket from a stand-in box, of no size, rankD(slot % RANK_K) ahead of the camera
   along its forward axis (RenderableManager::setAxisAlignedBoundingBox, in the drawable's own frame). Equal boxes share
   a slot: Filament then orders them by material. In priority 0 the first 120 slots (stand-in depths 10 m to 2^62 m)
   interleave with the channel's other drawables by their real depth (aircraft, cars, trees); priority 7 is left for
   what a layer wants last.
   The stand-in box would make Filament's own frustum test wrong, so a ranked drawable has Filament's culling off while
   it is ranked (the core's box test above does it) and its own box and culling back when the flag goes. The rings
   (below) stay for SG_BOX_NEAR_FIRST without SG_BOX_CULL.

   Near split (DRAW_PARTS, #642 near split). The tall group's cell the camera stands in is one drawable ~500 m across
   whose triangles draw in their list's order, far ones before near: 0.4-1.1 of the screen's facade fragments shaded
   then covered (tools/gfx/nearsplit.py). A ranked drawable may carry parts (index ranges with a world box each: a
   piece of the cell, its buildings together, realCity.js NEAR_PIECES). Within `near` m of the drawable's box, while
   it is shown, the core draws the parts instead (the drawable itself out of the scene, splitOn), each clipped to the
   drawable's current draw range, culled by its own box and ranked by it as any ranked drawable (the composed and
   plain halves of a record send the same boxes, so they share slots). Each part is a Filament renderable of its own
   over the drawable's mesh (same buffers, material instance, transform, layers, channel, shadow flags), made the
   first frame it is drawn and dropped once the camera is past 2 x near. A material swap (DRAWABLE_SET_MI) and a
   transform go to the parts at once; a draw range or layers at the next frame. */

std::vector<uint32_t> gBoxed; /* drawables with a box (dense; Drawable::boxIndex) */
constexpr uint32_t RANK_K = 120; /* Z buckets a priority: two an octave from 8 m */
/* the stand-in depth of bucket b: 2^(3 + b/2) x 1.25 (even b) or 1.75 (odd b), mid-bucket (top mantissa bit 0 or 1) */
inline double rankD(uint32_t b) { return std::ldexp((b & 1) ? 1.75 : 1.25, int(3 + b / 2)); }
inline bool rankedFlags(uint8_t f) { return (f & SG_BOX_NEAR_FIRST) && (f & SG_BOX_CULL); }
struct RankItem { double r, c; uint32_t id, part; const float* box; }; /* (part: 0 the drawable, k + 1 its part k) */
std::vector<RankItem> gRank;

/* ---- the near split's parts (DRAW_PARTS) ---- */
struct Part { uint32_t off = 0, count = 0; float box[6] = {}; Entity e; bool made = false, inScene = false; uint32_t cOff = 0, cCount = 0, mi = 0; uint8_t layers = 0, chan = 0; };
struct PartSet { std::vector<Part> p; float near = 0; bool on = false; uint32_t drawn = 0, tris = 0, made = 0; }; /* (made: renderables made, so a far one costs nothing a frame) */
std::vector<PartSet> gPartSets; std::vector<uint32_t> gPartFree; /* (Drawable::parts: index + 1) */
struct SplitInfo { uint32_t split = 0, parts = 0, made = 0, tris = 0; } gSplitInfo; /* the last frame's: drawables split, parts drawn, renderables made, their triangles */
inline double boxDist(const float* b, double3 const& cam) {
    const double dx = std::max({ double(b[0]) - cam.x, 0.0, cam.x - double(b[3]) });
    const double dy = std::max({ double(b[1]) - cam.y, 0.0, cam.y - double(b[4]) });
    const double dz = std::max({ double(b[2]) - cam.z, 0.0, cam.z - double(b[5]) });
    return std::sqrt(dx * dx + dy * dy + dz * dz);
}
inline double boxCentre2(const float* b, double3 const& cam) {
    const double cx = 0.5 * (double(b[0]) + b[3]) - cam.x, cy = 0.5 * (double(b[1]) + b[4]) - cam.y, cz = 0.5 * (double(b[2]) + b[5]) - cam.z;
    return cx * cx + cy * cy + cz * cz;
}
void partsOff(PartSet& ps) {
    for (Part& q : ps.p) if (q.inScene) { C->scene->remove(q.e); q.inScene = false; }
    ps.on = false; ps.drawn = ps.tris = 0;
}
void partsDrop(PartSet& ps) {
    partsOff(ps); if (!ps.made) return; ps.made = 0;
    auto& rm = C->engine->getRenderableManager(); auto& tm = C->engine->getTransformManager();
    for (Part& q : ps.p) if (q.made) { rm.destroy(q.e); tm.destroy(q.e); EntityManager::get().destroy(q.e); q.made = false; }
}
/* the drawable whole again (its parts out of the scene) */
void splitStop(Drawable& d) {
    if (!d.parts) return;
    partsOff(gPartSets[d.parts - 1]);
    if (d.splitOn) { d.splitOn = false; applyLayerMask(d); }
}
/* a drawable's parts gone with it, or replaced */
void partsFree(Drawable& d) {
    if (!d.parts) return;
    splitStop(d);
    PartSet& ps = gPartSets[d.parts - 1]; partsDrop(ps); ps.p.clear(); ps.p.shrink_to_fit();
    gPartFree.push_back(d.parts - 1); d.parts = 0;
}
/* a material swap or a transform: to the parts made, at once (the old material instance may be destroyed next) */
void partsSetMi(Drawable& d) {
    if (!d.parts) return;
    auto& rm = C->engine->getRenderableManager(); Mi* mi = C->mis.get(d.mi); if (!mi) return;
    for (Part& q : gPartSets[d.parts - 1].p) if (q.made && q.mi != d.mi) { rm.setMaterialInstanceAt(rm.getInstance(q.e), 0, mi->mi); q.mi = d.mi; }
}
void partsXform(Drawable& d) {
    if (!d.parts) return;
    auto& tm = C->engine->getTransformManager(); const mat4f m = tm.getTransform(tm.getInstance(d.e));
    for (Part& q : gPartSets[d.parts - 1].p) if (q.made) tm.setTransform(tm.getInstance(q.e), m);
}

int opDrawParts(const uint8_t* p, uint32_t size) {
    SgDrawParts h; if (size < sizeof h) return fail(SG_E_RECORD, 0, "DRAW_PARTS: size %u", size); memcpy(&h, p, sizeof h);
    if (size != sizeof h + uint64_t(sizeof(SgDrawPart)) * h.count) return fail(SG_E_RECORD, h.drawable, "DRAW_PARTS: size %u for %u parts", size, h.count);
    Drawable* d = C->drawables.get(h.drawable);
    if (!d) return fail(SG_E_DEAD, h.drawable, "DRAW_PARTS: drawable %u not live", h.drawable);
    if (d->instances) return fail(SG_E_UNSUPPORTED, h.drawable, "DRAW_PARTS: drawable %u is instanced", h.drawable);
    if (h.count > 4094) return fail(SG_E_VALUE, h.drawable, "DRAW_PARTS: %u parts (at most 4094)", h.count);
    if (!std::isfinite(h.near) || h.near < 0) return fail(SG_E_VALUE, h.drawable, "DRAW_PARTS: near not finite or < 0");
    Mesh* m = C->meshes.get(d->mesh);
    for (uint32_t k = 0; k < h.count; k++) {
        SgDrawPart q; memcpy(&q, p + sizeof h + sizeof q * k, sizeof q);
        if (uint64_t(q.offset) + q.count > m->indexCount) return fail(SG_E_VALUE, h.drawable, "DRAW_PARTS[%u]: %u+%u > %u", k, q.offset, q.count, m->indexCount);
        for (int a = 0; a < 3; a++) if (!std::isfinite(q.min[a]) || !std::isfinite(q.max[a]) || q.min[a] > q.max[a]) return fail(SG_E_VALUE, h.drawable, "DRAW_PARTS[%u]: box axis %d not finite or min > max", k, a);
    }
    partsFree(*d);
    if (!h.count) return SG_OK;
    uint32_t i; if (!gPartFree.empty()) { i = gPartFree.back(); gPartFree.pop_back(); } else { i = (uint32_t)gPartSets.size(); gPartSets.emplace_back(); }
    PartSet& ps = gPartSets[i]; ps = PartSet{}; ps.near = h.near; ps.p.resize(h.count);
    for (uint32_t k = 0; k < h.count; k++) { SgDrawPart q; memcpy(&q, p + sizeof h + sizeof q * k, sizeof q); ps.p[k].off = q.offset; ps.p[k].count = q.count; memcpy(ps.p[k].box, q.min, 12); memcpy(ps.p[k].box + 3, q.max, 12); }
    d->parts = i + 1;
    return SG_OK;
}

/* this frame's parts of a shown ranked drawable near the camera: clipped, culled, made as needed, put in the ranking */
void splitRank(Drawable& d, uint32_t id, PartSet& ps, Frustum const& frustum, double3 const& cam) {
    auto& rm = C->engine->getRenderableManager(); auto& tm = C->engine->getTransformManager();
    Mesh* m = C->meshes.get(d.mesh); Mi* mi = C->mis.get(d.mi);
    const auto prim = primOf(m->primitive); const uint32_t a = d.offset, e = d.offset + d.count;
    ps.on = true; ps.drawn = ps.tris = 0;
    auto dri = rm.getInstance(d.e);
    for (uint32_t k = 0; k < ps.p.size(); k++) {
        Part& q = ps.p[k];
        const uint32_t s0 = std::max(q.off, a), t0 = std::min(q.off + q.count, e), n = t0 > s0 ? t0 - s0 : 0;
        const bool in = n > 0 && frustum.intersects(Box().set(float3(q.box[0], q.box[1], q.box[2]), float3(q.box[3], q.box[4], q.box[5])));
        if (in && !q.made) {
            q.e = EntityManager::get().create();
            tm.create(q.e, {}, tm.getTransform(tm.getInstance(d.e)));
            RenderableManager::Builder(1)
                .boundingBox(Box{ float3(0.0f), float3(0.0f) })
                .material(0, mi->mi)
                .geometry(0, prim, m->vb, m->ib, s0, n)
                .layerMask(0xFF, d.layers)
                .channel(d.order >> 3)
                .priority(0)
                .culling(false)
                .castShadows(rm.isShadowCaster(dri))
                .receiveShadows(rm.isShadowReceiver(dri))
                .build(*C->engine, q.e);
            q.made = true; q.inScene = false; q.cOff = s0; q.cCount = n; q.mi = d.mi; q.layers = d.layers; q.chan = uint8_t(d.order >> 3);
            ps.made++;
        }
        if (q.made && in) {
            auto ri = rm.getInstance(q.e);
            if (q.cOff != s0 || q.cCount != n) { rm.setGeometryAt(ri, 0, prim, m->vb, m->ib, s0, n); q.cOff = s0; q.cCount = n; }
            if (q.layers != d.layers) { rm.setLayerMask(ri, 0xFF, d.layers); q.layers = d.layers; }
            if (q.chan != uint8_t(d.order >> 3)) { rm.setChannel(ri, uint8_t(d.order >> 3)); q.chan = uint8_t(d.order >> 3); }
        }
        if (q.made && in != q.inScene) { if (in) C->scene->addEntity(q.e); else C->scene->remove(q.e); q.inScene = in; }
        if (!in) continue;
        gRank.push_back({ boxDist(q.box, cam), boxCentre2(q.box, cam), id, k + 1, q.box });
        ps.drawn++; ps.tris += m->primitive == SG_TRIANGLES ? n / 3 : 0;
    }
    gSplitInfo.split++; gSplitInfo.parts += ps.drawn; gSplitInfo.tris += ps.tris;
}
/* (countStats, frameStatsCull: a split drawable counts the parts it drew) */
inline bool splitCounts(Drawable const& d, uint32_t& draws, uint32_t& tris) {
    if (!d.splitOn || !d.parts) return false;
    PartSet const& ps = gPartSets[d.parts - 1]; draws = ps.drawn; tris = ps.tris; return true;
}
struct RankInfo { uint32_t ranked = 0, slots = 0, overflow = 0; } gRankInfo; /* the last frame's (sg_rank_info) */
std::vector<uint32_t> gRankLast; /* the last frame's order: (drawable id, slot) pairs (sg_rank_info) */

/* the box Filament had for it: its instances' (instancing.inl), else its mesh's */
Box ownBox(Drawable const& d) {
    if (d.instances) if (Instances* s = gInstances.get(d.instances)) return s->bounds;
    if (Mesh* m = C->meshes.get(d.mesh)) return m->aabb;
    return Box{};
}
/* a ranked drawable back to what Filament had: its own box, culling and priority */
void rankRestore(Drawable& d) {
    auto& rm = C->engine->getRenderableManager(); auto ri = rm.getInstance(d.e);
    rm.setAxisAlignedBoundingBox(ri, ownBox(d)); rm.setCulling(ri, d.ownCulling); rm.setPriority(ri, uint8_t(d.order & 7));
}

void drawBoxDrop(Drawable& d) {
    uint32_t last = gBoxed.back();
    gBoxed[d.boxIndex] = last; C->drawables.v[last].boxIndex = d.boxIndex; gBoxed.pop_back();
    d.boxFlags = 0;
}

int opDrawBox(const uint8_t* p, uint32_t size) {
    SgDrawBox h; if (size != sizeof h && size != sizeof h + 4 && size != sizeof h + 8) return fail(SG_E_RECORD, 0, "DRAW_BOX: size %u (want %u, %u with SG_BOX_FAR, %u with SG_BOX_NEAR)", size, (unsigned)sizeof h, (unsigned)sizeof h + 4, (unsigned)sizeof h + 8); memcpy(&h, p, sizeof h);
    Drawable* d = C->drawables.get(h.drawable);
    if (!d) return fail(SG_E_DEAD, h.drawable, "DRAW_BOX: drawable %u not live", h.drawable);
    if (h.flags & ~(SG_BOX_CULL | SG_BOX_NEAR_FIRST | SG_BOX_FAR | SG_BOX_NEAR)) return fail(SG_E_VALUE, h.drawable, "DRAW_BOX: flags 0x%x", h.flags);
    const uint32_t want = (h.flags & SG_BOX_NEAR) ? sizeof h + 8 : (h.flags & SG_BOX_FAR) ? sizeof h + 4 : sizeof h;
    if (size != want) return fail(SG_E_RECORD, h.drawable, "DRAW_BOX: size %u with flags 0x%x (SG_BOX_NEAR: 40 bytes, SG_BOX_FAR: 36, else 32)", size, h.flags);
    float far = 0, nearD = 0; if (size > sizeof h) memcpy(&far, p + sizeof h, 4);
    if (h.flags & SG_BOX_FAR) { if (!(h.flags & SG_BOX_CULL) || !std::isfinite(far) || far <= 0) return fail(SG_E_VALUE, h.drawable, "DRAW_BOX: SG_BOX_FAR needs SG_BOX_CULL and a far > 0"); }
    else far = 0;
    if (h.flags & SG_BOX_NEAR) { memcpy(&nearD, p + sizeof h + 4, 4); if (!(h.flags & SG_BOX_CULL) || !std::isfinite(nearD) || nearD <= 0) return fail(SG_E_VALUE, h.drawable, "DRAW_BOX: SG_BOX_NEAR needs SG_BOX_CULL and a near > 0"); }
    for (int k = 0; k < 3; k++)
        if (!std::isfinite(h.min[k]) || !std::isfinite(h.max[k]) || h.min[k] > h.max[k]) return fail(SG_E_VALUE, h.drawable, "DRAW_BOX: box axis %d not finite or min > max", k);
    auto& rm = C->engine->getRenderableManager(); auto ri = rm.getInstance(d->e);
    const uint8_t was = d->boxFlags;
    const bool rankWas = rankedFlags(was), rankNow = rankedFlags(uint8_t(h.flags));
    if (rankWas && !rankNow) { rankRestore(*d); splitStop(*d); }
    if (!rankWas && rankNow) { d->ownCulling = rm.isCullingEnabled(ri); rm.setCulling(ri, false); }
    if (!h.flags) {
        if (was) drawBoxDrop(*d);
        if (d->culled) { d->culled = false; applyLayerMask(*d); }
        if (was & SG_BOX_NEAR_FIRST) rm.setPriority(ri, uint8_t(d->order & 7));
        return SG_OK;
    }
    if (!was) { d->boxIndex = (uint32_t)gBoxed.size(); gBoxed.push_back(h.drawable); }
    d->boxFlags = uint8_t(h.flags); d->boxFar = far; d->boxNear = nearD;
    memcpy(d->box, h.min, 12); memcpy(d->box + 3, h.max, 12);
    if ((was & SG_BOX_NEAR_FIRST) && !(h.flags & SG_BOX_NEAR_FIRST)) rm.setPriority(ri, uint8_t(d->order & 7));
    if (!(h.flags & SG_BOX_CULL) && d->culled) { d->culled = false; applyLayerMask(*d); }
    return SG_OK;
}

/* the frame's pass, after the packet (so this frame's CAMERA and boxes) and before the stats */
void drawBoxFrame() {
    if (gBoxed.empty()) return;
    auto& rm = C->engine->getRenderableManager();
    const Frustum frustum = C->camera->getFrustum();
    const double3 cam = C->camera->getPosition();
    for (uint32_t id : gBoxed) {
        Drawable& d = C->drawables.v[id];
        const float* b = d.box;
        if (d.boxFlags & SG_BOX_CULL) {
            const Box box = Box().set(float3(b[0], b[1], b[2]), float3(b[3], b[4], b[5]));
            bool out = !frustum.intersects(box);
            if (!out && (d.boxFar > 0 || d.boxNear > 0)) { /* (SG_BOX_FAR: past its draw distance, horizontally; SG_BOX_NEAR: within it) */
                const double dx = std::max({ double(b[0]) - cam.x, 0.0, cam.x - double(b[3]) }), dz = std::max({ double(b[2]) - cam.z, 0.0, cam.z - double(b[5]) });
                const double r2 = dx * dx + dz * dz;
                out = (d.boxFar > 0 && r2 > double(d.boxFar) * d.boxFar) || (d.boxNear > 0 && r2 < double(d.boxNear) * d.boxNear);
            }
            if (out != d.culled) { d.culled = out; applyLayerMask(d); }
        }
        if ((d.boxFlags & SG_BOX_NEAR_FIRST) && !(d.boxFlags & SG_BOX_CULL) && d.visible && !d.culled) { /* (the rings; ranked: drawBoxRank) */ /* (occluded or not: the occlusion pass comes after) */
            const double dx = std::max({ double(b[0]) - cam.x, 0.0, cam.x - double(b[3]) });
            const double dy = std::max({ double(b[1]) - cam.y, 0.0, cam.y - double(b[4]) });
            const double dz = std::max({ double(b[2]) - cam.z, 0.0, cam.z - double(b[5]) });
            const double r = std::sqrt(dx * dx + dy * dy + dz * dz);
            const uint8_t pri = r < 1 ? 0 : uint8_t(std::min(7.0, 1 + std::floor(std::log2(1 + r / 64))));
            auto ri = rm.getInstance(d.e);
            if (rm.getPriority(ri) != pri) rm.setPriority(ri, pri);
        }
    }
}

/* the ranked near-first order (header): after occFrame, so only what is drawn takes a slot */
void drawBoxRank() {
    gRankInfo = RankInfo{}; gRankLast.clear(); gSplitInfo = SplitInfo{};
    if (gBoxed.empty()) return;
    const double3 cam = C->camera->getPosition();
    const double3 fwd = double3(C->camera->getForwardVector());
    gRank.clear();
    const Frustum frustum = C->camera->getFrustum();
    auto& D = C->drawables.v;
    for (uint32_t id : gBoxed) {
        Drawable& d = D[id];
        if (!rankedFlags(d.boxFlags)) continue;
        const double r = boxDist(d.box, cam);
        if (d.parts) { /* (the near split: its parts instead of it, near the camera while it is shown) */
            PartSet& ps = gPartSets[d.parts - 1];
            const bool split = d.shown() && r < ps.near;
            if (split) splitRank(d, id, ps, frustum, cam); else if (ps.on) partsOff(ps);
            if (!split && ps.made && r > 2 * double(ps.near)) partsDrop(ps);
            if (split != d.splitOn) { d.splitOn = split; applyLayerMask(d); }
            if (split) continue;
        }
        if (!d.shown()) continue;
        gRank.push_back({ r, boxCentre2(d.box, cam), id, 0, d.box });
    }
    if (gRank.empty()) return;
    std::sort(gRank.begin(), gRank.end(), [&](RankItem const& a, RankItem const& b) {
        if (a.r != b.r) return a.r < b.r;
        if (a.c != b.c) return a.c < b.c;
        const int m = memcmp(a.box, b.box, 24);
        if (m) return m < 0;
        if (a.id != b.id) return a.id < b.id;
        return a.part < b.part;
    });
    auto& rm = C->engine->getRenderableManager(); auto& tm = C->engine->getTransformManager();
    const uint32_t SLOTS = 7 * RANK_K;
    uint32_t slot = 0;
    for (size_t i = 0; i < gRank.size(); i++) {
        RankItem const& it = gRank[i];
        Drawable& d = D[it.id];
        const Entity e = it.part ? gPartSets[d.parts - 1].p[it.part - 1].e : d.e;
        if (i && memcmp(it.box, gRank[i - 1].box, 24) != 0) { if (slot + 1 < SLOTS) slot++; else gRankInfo.overflow++; } /* (past the last slot: the farthest share it) */
        const uint8_t pri = uint8_t(slot / RANK_K);
        const double3 p = cam + fwd * rankD(slot % RANK_K); /* (world: the stand-in centre) */
        const mat4 inv = inverse(mat4(tm.getWorldTransform(tm.getInstance(e))));
        const double4 l = inv * double4(p, 1.0);
        auto ri = rm.getInstance(e);
        rm.setAxisAlignedBoundingBox(ri, Box{ float3(l.xyz / l.w), float3(0.0f) });
        if (rm.getPriority(ri) != pri) rm.setPriority(ri, pri);
        gRankLast.push_back(it.id | (it.part << 20)); gRankLast.push_back(slot);
    }
    gRankInfo.ranked = (uint32_t)gRank.size(); gRankInfo.slots = slot + 1;
}
