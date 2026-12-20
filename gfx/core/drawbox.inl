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
   (below) stay for SG_BOX_NEAR_FIRST without SG_BOX_CULL. */

std::vector<uint32_t> gBoxed; /* drawables with a box (dense; Drawable::boxIndex) */
constexpr uint32_t RANK_K = 120; /* Z buckets a priority: two an octave from 8 m */
/* the stand-in depth of bucket b: 2^(3 + b/2) x 1.25 (even b) or 1.75 (odd b), mid-bucket (top mantissa bit 0 or 1) */
inline double rankD(uint32_t b) { return std::ldexp((b & 1) ? 1.75 : 1.25, int(3 + b / 2)); }
inline bool rankedFlags(uint8_t f) { return (f & SG_BOX_NEAR_FIRST) && (f & SG_BOX_CULL); }
struct RankItem { double r, c; uint32_t id; };
std::vector<RankItem> gRank;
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
    SgDrawBox h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "DRAW_BOX: size %u (want %u)", size, (unsigned)sizeof h); memcpy(&h, p, sizeof h);
    Drawable* d = C->drawables.get(h.drawable);
    if (!d) return fail(SG_E_DEAD, h.drawable, "DRAW_BOX: drawable %u not live", h.drawable);
    if (h.flags & ~(SG_BOX_CULL | SG_BOX_NEAR_FIRST)) return fail(SG_E_VALUE, h.drawable, "DRAW_BOX: flags 0x%x", h.flags);
    for (int k = 0; k < 3; k++)
        if (!std::isfinite(h.min[k]) || !std::isfinite(h.max[k]) || h.min[k] > h.max[k]) return fail(SG_E_VALUE, h.drawable, "DRAW_BOX: box axis %d not finite or min > max", k);
    auto& rm = C->engine->getRenderableManager(); auto ri = rm.getInstance(d->e);
    const uint8_t was = d->boxFlags;
    const bool rankWas = rankedFlags(was), rankNow = rankedFlags(uint8_t(h.flags));
    if (rankWas && !rankNow) rankRestore(*d);
    if (!rankWas && rankNow) { d->ownCulling = rm.isCullingEnabled(ri); rm.setCulling(ri, false); }
    if (!h.flags) {
        if (was) drawBoxDrop(*d);
        if (d->culled) { d->culled = false; applyLayerMask(*d); }
        if (was & SG_BOX_NEAR_FIRST) rm.setPriority(ri, uint8_t(d->order & 7));
        return SG_OK;
    }
    if (!was) { d->boxIndex = (uint32_t)gBoxed.size(); gBoxed.push_back(h.drawable); }
    d->boxFlags = uint8_t(h.flags);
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
            const bool out = !frustum.intersects(box);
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
    gRankInfo = RankInfo{}; gRankLast.clear();
    if (gBoxed.empty()) return;
    const double3 cam = C->camera->getPosition();
    const double3 fwd = double3(C->camera->getForwardVector());
    gRank.clear();
    for (uint32_t id : gBoxed) {
        Drawable const& d = C->drawables.v[id];
        if (!rankedFlags(d.boxFlags) || !d.shown()) continue;
        const float* b = d.box;
        const double dx = std::max({ double(b[0]) - cam.x, 0.0, cam.x - double(b[3]) });
        const double dy = std::max({ double(b[1]) - cam.y, 0.0, cam.y - double(b[4]) });
        const double dz = std::max({ double(b[2]) - cam.z, 0.0, cam.z - double(b[5]) });
        const double cx = 0.5 * (double(b[0]) + b[3]) - cam.x, cy = 0.5 * (double(b[1]) + b[4]) - cam.y, cz = 0.5 * (double(b[2]) + b[5]) - cam.z;
        gRank.push_back({ std::sqrt(dx * dx + dy * dy + dz * dz), cx * cx + cy * cy + cz * cz, id });
    }
    if (gRank.empty()) return;
    auto& D = C->drawables.v;
    std::sort(gRank.begin(), gRank.end(), [&](RankItem const& a, RankItem const& b) {
        if (a.r != b.r) return a.r < b.r;
        if (a.c != b.c) return a.c < b.c;
        const int m = memcmp(D[a.id].box, D[b.id].box, sizeof D[a.id].box);
        if (m) return m < 0;
        return a.id < b.id;
    });
    auto& rm = C->engine->getRenderableManager(); auto& tm = C->engine->getTransformManager();
    const uint32_t SLOTS = 7 * RANK_K;
    uint32_t slot = 0;
    for (size_t i = 0; i < gRank.size(); i++) {
        Drawable& d = D[gRank[i].id];
        if (i && memcmp(d.box, D[gRank[i - 1].id].box, sizeof d.box) != 0) { if (slot + 1 < SLOTS) slot++; else gRankInfo.overflow++; } /* (past the last slot: the farthest share it) */
        const uint8_t pri = uint8_t(slot / RANK_K);
        const double3 p = cam + fwd * rankD(slot % RANK_K); /* (world: the stand-in centre) */
        const mat4 inv = inverse(mat4(tm.getWorldTransform(tm.getInstance(d.e))));
        const double4 l = inv * double4(p, 1.0);
        auto ri = rm.getInstance(d.e);
        rm.setAxisAlignedBoundingBox(ri, Box{ float3(l.xyz / l.w), float3(0.0f) });
        if (rm.getPriority(ri) != pri) rm.setPriority(ri, pri);
        gRankLast.push_back(gRank[i].id); gRankLast.push_back(slot);
    }
    gRankInfo.ranked = (uint32_t)gRank.size(); gRankInfo.slots = slot + 1;
}
