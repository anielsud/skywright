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
   While the sun's shadow map is on, what throws or takes a shadow keeps its real box instead (drawBoxRank, castSeen).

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
/* With the sun's shadow map on (shadows.inl) two things are otherwise (#1070):
   - what throws a shadow is drawn while its SHADOW can reach the view, not only while it is in view itself: its box swept away from the sun (castSeen). Else the shadow
     of a house beside the picture came and went as the camera turned;
   - a ranked drawable keeps its real box, and Filament's culling by it: the shadow map is laid round the boxes of all that throws or takes a shadow, and round the stand-in
     boxes, which are nowhere, it was laid wrong, otherwise every frame, or not at all. Its place in the order is then its priority and its own depth. */
bool shadowOn(); const float* c2SunSlot(); float shadowReach(); /* (shadows.inl, core_globals.inc; how far off shadows are drawn, m) */
struct Sweep { bool on = false; double d[3] = {}, up = 1, far = 0; } gSweep; /* (this frame's: away from the sun, the sun's height, how far) */
void sweepFrame() {
    gSweep.on = false; if (!shadowOn()) return; const float* s = c2SunSlot(); const double l = std::sqrt(double(s[0]) * s[0] + double(s[1]) * s[1] + double(s[2]) * s[2]); if (!(l > 1e-6)) return;
    for (int k = 0; k < 3; k++) gSweep.d[k] = -s[k] / l; gSweep.up = std::max(0.05, s[1] / l); gSweep.far = shadowReach(); gSweep.on = true;
}
/* is a box in view, or (casts) can its shadow be */
bool castSeen(float4 const* planes, const float* b, double3 const& cam, bool casts) {
    if (boxInFrustum(planes, b)) return true;
    if (!casts || !gSweep.on) return false;
    const double len = std::min(800.0, 1.5 * (double(b[4]) - b[1]) / gSweep.up); /* (to ground half as far again below its top as its foot is) */
    const double dx = std::max({ double(b[0]) - cam.x, 0.0, cam.x - double(b[3]) }), dy = std::max({ double(b[1]) - cam.y, 0.0, cam.y - double(b[4]) }), dz = std::max({ double(b[2]) - cam.z, 0.0, cam.z - double(b[5]) });
    const double r = gSweep.far + len; if (dx * dx + dy * dy + dz * dz > r * r) return false;
    for (int k = 0; k < 6; k++) { /* (out if all of it, and all of it moved, is beyond one plane) */
        float4 const& p = planes[k]; double n = p.w, m = 0; for (int q = 0; q < 3; q++) { n += p[q] * (p[q] > 0 ? double(b[q]) : double(b[q + 3])); m += p[q] * gSweep.d[q]; }
        if (n + std::min(0.0, m * len) > 0) return false;
    }
    return true;
}
inline bool rankedFlags(uint8_t f) { return (f & SG_BOX_NEAR_FIRST) && (f & SG_BOX_CULL); }
struct RankItem { double r, c; uint32_t id, part; const float* box; }; /* (part: 0 the drawable, k + 1 its part k, RUN_BIT | (k + 1) its cull run k) */
constexpr uint32_t RUN_BIT = 0x800u;
std::vector<RankItem> gRank;

/* ---- the near split's parts (DRAW_PARTS) ---- */
struct Part { uint32_t off = 0, count = 0; float box[6] = {}; Entity e; bool made = false, inScene = false; uint32_t cOff = 0, cCount = 0, mi = 0; uint8_t layers = 0, chan = 0, lvl = 0; }; /* (lvl, SG_PARTS_LEVELS: 0 any distance, 1 within the set's lv, 2 beyond it) */
/* (cull pieces, SG_PARTS_CULL: a run of visible pieces drawn as one renderable over their joined index range) */
struct Run { Entity e; bool made = false, inScene = false; uint32_t off = 0, count = 0, mi = 0; uint8_t layers = 0, chan = 0, pri = 0; float box[6] = {}; };
struct PartSet { std::vector<Part> p; float near = 0, lv = 0; bool on = false; uint32_t drawn = 0, tris = 0, made = 0;  /* (made: renderables made, so a far one costs nothing a frame) */
    uint32_t flags = 0, gap = 0, drawable = 0, cullIndex = 0; std::vector<Run> runs; };
std::vector<PartSet> gPartSets; std::vector<uint32_t> gPartFree; /* (Drawable::parts: index + 1) */
std::vector<uint32_t> gCullSets; /* (the part sets with SG_PARTS_CULL: PartSet::cullIndex) */
struct CullInfo { uint32_t drawables = 0, pieces = 0, runs = 0, tris = 0, culledTris = 0, levelTris = 0; } gCullInfo; /* the last frame's cull pieces (sg_split_info) */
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
    for (Run& r : ps.runs) if (r.inScene) { C->scene->remove(r.e); r.inScene = false; }
    ps.on = false; ps.drawn = ps.tris = 0;
}
void partsDrop(PartSet& ps) {
    partsOff(ps);
    auto& rm = C->engine->getRenderableManager(); auto& tm = C->engine->getTransformManager();
    for (Run& r : ps.runs) if (r.made) { rm.destroy(r.e); tm.destroy(r.e); EntityManager::get().destroy(r.e); r.made = false; }
    ps.runs.clear();
    if (!ps.made) return; ps.made = 0;
    for (Part& q : ps.p) if (q.made) { rm.destroy(q.e); tm.destroy(q.e); EntityManager::get().destroy(q.e); q.made = false; }
}
/* (SG_PARTS_FAR: one side's renderables out of the scene while the other draws) */
void partsOffOnly(PartSet& ps) { for (Part& q : ps.p) if (q.inScene) { C->scene->remove(q.e); q.inScene = false; } }
void runsOffOnly(PartSet& ps) { for (Run& r : ps.runs) if (r.inScene) { C->scene->remove(r.e); r.inScene = false; } }
void cullSetForget(PartSet& ps) {
    if (!(ps.flags & SG_PARTS_CULL)) return;
    const uint32_t last = gCullSets.back(); gCullSets[ps.cullIndex] = last; gPartSets[last].cullIndex = ps.cullIndex; gCullSets.pop_back();
    ps.flags = 0;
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
    PartSet& ps = gPartSets[d.parts - 1]; partsDrop(ps); cullSetForget(ps); ps.p.clear(); ps.p.shrink_to_fit();
    gPartFree.push_back(d.parts - 1); d.parts = 0;
}
/* a material swap or a transform: to the parts made, at once (the old material instance may be destroyed next) */
void partsSetMi(Drawable& d) {
    if (!d.parts) return;
    auto& rm = C->engine->getRenderableManager(); Mi* mi = C->mis.get(d.mi); if (!mi) return;
    for (Part& q : gPartSets[d.parts - 1].p) if (q.made && q.mi != d.mi) { rm.setMaterialInstanceAt(rm.getInstance(q.e), 0, mi->mi); q.mi = d.mi; }
    for (Run& r : gPartSets[d.parts - 1].runs) if (r.made && r.mi != d.mi) { rm.setMaterialInstanceAt(rm.getInstance(r.e), 0, mi->mi); r.mi = d.mi; }
}
void partsXform(Drawable& d) {
    if (!d.parts) return;
    auto& tm = C->engine->getTransformManager(); const mat4f m = tm.getTransform(tm.getInstance(d.e));
    for (Part& q : gPartSets[d.parts - 1].p) if (q.made) tm.setTransform(tm.getInstance(q.e), m);
    for (Run& r : gPartSets[d.parts - 1].runs) if (r.made) { tm.setTransform(tm.getInstance(r.e), m); r.box[0] = INFINITY; } /* (its local box again next frame) */
}

/* (#642 Medium) the drawable's shadow flags changed at run time (DRAW_SHADOWS, a receiving material): to its parts and runs made */
void partsShadows(Drawable& d) {
    if (!d.parts) return;
    auto& rm = C->engine->getRenderableManager(); auto dri = rm.getInstance(d.e);
    const bool cast = rm.isShadowCaster(dri), recv = rm.isShadowReceiver(dri);
    PartSet& ps = gPartSets[d.parts - 1];
    for (Part& q : ps.p) if (q.made) { auto ri = rm.getInstance(q.e); rm.setCastShadows(ri, cast); rm.setReceiveShadows(ri, recv); }
    for (Run& r : ps.runs) if (r.made) { auto ri = rm.getInstance(r.e); rm.setCastShadows(ri, cast); rm.setReceiveShadows(ri, recv); }
}
int opDrawParts(const uint8_t* p, uint32_t size) {
    SgDrawParts h; if (size < sizeof h) return fail(SG_E_RECORD, 0, "DRAW_PARTS: size %u", size); memcpy(&h, p, sizeof h);
    /* (#642 vehicles rest, SG_PARTS_LEVELS: a float after the header, the level distance; each part's count's top two bits its level) */
    const uint32_t lvB = (h.flags & SG_PARTS_LEVELS) ? 4u : 0u; float lvD = 0; if (lvB && size >= sizeof h + 4) memcpy(&lvD, p + sizeof h, 4);
    if (size != sizeof h + lvB + uint64_t(sizeof(SgDrawPart)) * h.count) return fail(SG_E_RECORD, h.drawable, "DRAW_PARTS: size %u for %u parts", size, h.count);
    if (lvB && (!(h.flags & (SG_PARTS_CULL | SG_PARTS_FAR)) || (h.flags & (SG_PARTS_WITHIN | SG_PARTS_BEYOND)) || !std::isfinite(lvD) || !(lvD > 0)))
        return fail(SG_E_VALUE, h.drawable, "DRAW_PARTS: SG_PARTS_LEVELS needs SG_PARTS_CULL or SG_PARTS_FAR, not WITHIN / BEYOND, a level distance > 0");
    p += lvB;
    Drawable* d = C->drawables.get(h.drawable);
    if (!d) return fail(SG_E_DEAD, h.drawable, "DRAW_PARTS: drawable %u not live", h.drawable);
    if (d->instances) return fail(SG_E_UNSUPPORTED, h.drawable, "DRAW_PARTS: drawable %u is instanced", h.drawable);
    if ((h.flags & 0xFFu) & ~(SG_PARTS_CULL | SG_PARTS_FAR | SG_PARTS_WITHIN | SG_PARTS_BEYOND | SG_PARTS_LEVELS)) return fail(SG_E_VALUE, h.drawable, "DRAW_PARTS: flags 0x%x", h.flags & 0xFFu);
    if ((h.flags & (SG_PARTS_WITHIN | SG_PARTS_BEYOND)) && (!(h.flags & SG_PARTS_CULL) || (h.flags & SG_PARTS_FAR) || (h.flags & SG_PARTS_WITHIN && h.flags & SG_PARTS_BEYOND) || !(h.near > 0)))
        return fail(SG_E_VALUE, h.drawable, "DRAW_PARTS: SG_PARTS_WITHIN / SG_PARTS_BEYOND need SG_PARTS_CULL, not SG_PARTS_FAR, one of them, near > 0");
    if (h.count > 4094) return fail(SG_E_VALUE, h.drawable, "DRAW_PARTS: %u parts (at most 4094)", h.count);
    if (!std::isfinite(h.near) || h.near < 0) return fail(SG_E_VALUE, h.drawable, "DRAW_PARTS: near not finite or < 0");
    Mesh* m = C->meshes.get(d->mesh);
    for (uint32_t k = 0; k < h.count; k++) {
        SgDrawPart q; memcpy(&q, p + sizeof h + sizeof q * k, sizeof q); if (lvB) { if ((q.count >> 30) == 3u) return fail(SG_E_VALUE, h.drawable, "DRAW_PARTS[%u]: level 3", k); q.count &= 0x3FFFFFFFu; }
        if (uint64_t(q.offset) + q.count > m->indexCount) return fail(SG_E_VALUE, h.drawable, "DRAW_PARTS[%u]: %u+%u > %u", k, q.offset, q.count, m->indexCount);
        for (int a = 0; a < 3; a++) if (!std::isfinite(q.min[a]) || !std::isfinite(q.max[a]) || q.min[a] > q.max[a]) return fail(SG_E_VALUE, h.drawable, "DRAW_PARTS[%u]: box axis %d not finite or min > max", k, a);
    }
    partsFree(*d);
    if (!h.count) return SG_OK;
    uint32_t i; if (!gPartFree.empty()) { i = gPartFree.back(); gPartFree.pop_back(); } else { i = (uint32_t)gPartSets.size(); gPartSets.emplace_back(); }
    PartSet& ps = gPartSets[i]; ps = PartSet{}; ps.near = h.near; ps.lv = lvD; ps.p.resize(h.count);
    for (uint32_t k = 0; k < h.count; k++) { SgDrawPart q; memcpy(&q, p + sizeof h + sizeof q * k, sizeof q); if (lvB) { ps.p[k].lvl = uint8_t(q.count >> 30); q.count &= 0x3FFFFFFFu; } ps.p[k].off = q.offset; ps.p[k].count = q.count; memcpy(ps.p[k].box, q.min, 12); memcpy(ps.p[k].box + 3, q.max, 12); }
    d->parts = i + 1;
    if (h.flags & (SG_PARTS_CULL | SG_PARTS_FAR)) { /* (cull pieces: in index order, so neighbours in the index join into runs) */
        std::stable_sort(ps.p.begin(), ps.p.end(), [](Part const& a, Part const& b) { return a.off < b.off; });
        ps.flags = SG_PARTS_CULL | (h.flags & (SG_PARTS_FAR | SG_PARTS_WITHIN | SG_PARTS_BEYOND)); ps.gap = 3 * (h.flags >> 8); ps.drawable = h.drawable; ps.cullIndex = (uint32_t)gCullSets.size(); gCullSets.push_back(i);
    }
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
        bool in = n > 0 && castSeen(frustum.getNormalizedPlanes(), q.box, cam, rm.isShadowCaster(dri));
        if (in && q.lvl && (q.lvl == 1) != (boxDist(q.box, cam) < ps.lv)) in = false; /* (SG_PARTS_LEVELS: a part of the other level here) */
        if (in && !q.made) {
            q.e = EntityManager::get().create();
            tm.create(q.e, {}, tm.getTransform(tm.getInstance(d.e)));
            RenderableManager::Builder(1)
                .boundingBox(Box{ float3(0.0f), float3(1.0f) }) /* (not empty: Filament refuses an empty box on a shadow caster or receiver; the real or stand-in box is set before it draws) */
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
    sweepFrame();
    if (gBoxed.empty()) return;
    auto& rm = C->engine->getRenderableManager();
    const Frustum frustum = C->camera->getFrustum();
    const double3 cam = C->camera->getPosition();
    for (uint32_t id : gBoxed) {
        Drawable& d = C->drawables.v[id];
        const float* b = d.box;
        if (d.boxFlags & SG_BOX_CULL) {
            bool out = !castSeen(frustum.getNormalizedPlanes(), b, cam, gSweep.on && rm.isShadowCaster(rm.getInstance(d.e))); /* (Filament's test written out: instancing.inl boxInFrustum) */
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

void cullRanked(Drawable& d, uint32_t id, PartSet& ps, Frustum const& frustum, double3 const& cam, double r); /* (below) */
/* the ranked near-first order (header): after occFrame, so only what is drawn takes a slot */
void drawBoxRank() {
    gRankInfo = RankInfo{}; gRankLast.clear(); gSplitInfo = SplitInfo{}; gCullInfo = CullInfo{};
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
        if (d.parts && (gPartSets[d.parts - 1].flags & SG_PARTS_CULL)) { /* (cull pieces, ranked by run; SG_PARTS_FAR: past near only) */
            PartSet& ps = gPartSets[d.parts - 1];
            if (!(ps.flags & SG_PARTS_FAR) || r >= ps.near) { cullRanked(d, id, ps, frustum, cam, r); continue; }
            runsOffOnly(ps);
        }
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
        const Entity e = !it.part ? d.e : (it.part & RUN_BIT) ? gPartSets[d.parts - 1].runs[(it.part & ~RUN_BIT) - 1].e : gPartSets[d.parts - 1].p[it.part - 1].e;
        if (i && memcmp(it.box, gRank[i - 1].box, 24) != 0) { if (slot + 1 < SLOTS) slot++; else gRankInfo.overflow++; } /* (past the last slot: the farthest share it) */
        const uint8_t pri = uint8_t(slot / RANK_K);
        const double3 p = cam + fwd * rankD(slot % RANK_K); /* (world: the stand-in centre) */
        const mat4 inv = inverse(mat4(tm.getWorldTransform(tm.getInstance(e))));
        const double4 l = inv * double4(p, 1.0);
        auto ri = rm.getInstance(e);
        const bool real = gSweep.on && (rm.isShadowCaster(ri) || rm.isShadowReceiver(ri)); if (rm.isCullingEnabled(ri) != real) rm.setCulling(ri, real);
        if (real) rm.setAxisAlignedBoundingBox(ri, rigidTransform(Box().set(float3(it.box[0], it.box[1], it.box[2]), float3(it.box[3], it.box[4], it.box[5])), mat4f(inv)));
        else rm.setAxisAlignedBoundingBox(ri, Box{ float3(l.xyz / l.w), float3(0.0f) });
        if (rm.getPriority(ri) != pri) rm.setPriority(ri, pri);
        gRankLast.push_back(it.id | ((it.part & RUN_BIT ? 0xFFFu : it.part) << 20)); gRankLast.push_back(slot); /* (a cull run: part 4095) */
    }
    gRankInfo.ranked = (uint32_t)gRank.size(); gRankInfo.slots = slot + 1;
}

/* ---- cull pieces (DRAW_PARTS with SG_PARTS_CULL, #642 cull2) ----
   A drawable that is one big mesh partly in view (a layout chunk's ground, a far city's tile, a tile's bridges) leaves
   the GPU's clipper to drop what is outside the frustum, after its vertices ran. With cull pieces, every frame it is
   shown, the core tests each piece's box (and the drawable's SG_BOX_FAR distance, per piece) and draws only the pieces
   in view: consecutive visible pieces, and two runs of them with at most `gap` culled triangles between, joined into
   one run, one renderable over the joined index range (so a layer that orders its pieces in space, nearby pieces
   next in the index, pays few draws). Each run has the drawable's material instance, transform, layers, channel,
   priority and shadow flags, Filament's culling off (the core tested it), its own box (the depth bucket: near runs
   draw before far ones). The drawable itself is out of the scene while its pieces are drawn. Not ranked. */
/* the drawable's runs this frame (it is shown): its pieces tested, neighbours joined, a renderable per run (made, moved,
   put in the scene), the rest out of the scene. ranked: the ranking (drawBoxRank) sets each run's stand-in box and
   priority, so its own box is not set here */
void cullRuns(Drawable& d, PartSet& ps, Frustum const& frustum, double3 const& cam, bool ranked) {
    auto& rm = C->engine->getRenderableManager(); auto& tm = C->engine->getTransformManager();
    struct Seg { uint32_t a, e; float box[6]; };
    static std::vector<Seg> seg;
    ps.on = true; ps.drawn = 0; ps.tris = 0;
    Mesh* m = C->meshes.get(d.mesh); Mi* mi = C->mis.get(d.mi);
    if (!m || !mi) { partsOff(ps); return; }
    const auto prim = primOf(m->primitive); const uint32_t a = d.offset, e = d.offset + d.count;
    const double far2 = d.boxFar > 0 ? double(d.boxFar) * d.boxFar : -1;
    const uint32_t win = ps.flags & (SG_PARTS_WITHIN | SG_PARTS_BEYOND); const double lv2 = double(ps.near) * ps.near; /* (#642 lod-far: a distance level's pieces) */
    const bool casts = rm.isShadowCaster(rm.getInstance(d.e));
    seg.clear(); uint32_t culled = 0; bool noJoin = false;
    for (Part const& q : ps.p) {
        const uint32_t s0 = std::max(q.off, a), t0 = std::min(q.off + q.count, e);
        if (t0 <= s0) continue;
        const float* b = q.box;
        bool in = castSeen(frustum.getNormalizedPlanes(), b, cam, casts);
        if (in && far2 > 0) {
            const double dx = std::max({ double(b[0]) - cam.x, 0.0, cam.x - double(b[3]) }), dz = std::max({ double(b[2]) - cam.z, 0.0, cam.z - double(b[5]) });
            in = dx * dx + dz * dz <= far2;
        }
        if (in && q.lvl && (q.lvl == 1) != (boxDist(b, cam) < ps.lv)) { gCullInfo.levelTris += (t0 - s0) / 3; noJoin = true; continue; } /* (never joined over: its triangles are the other level's) */ /* (SG_PARTS_LEVELS: this piece's level is the other side of lv) */
        if (in && win) { /* (the camera's distance to the piece's box, nearest point: a level's pieces within it, the next level's beyond: the same boxes give exactly one of them) */
            const double dx = std::max({ double(b[0]) - cam.x, 0.0, cam.x - double(b[3]) }), dy = std::max({ double(b[1]) - cam.y, 0.0, cam.y - double(b[4]) }), dz = std::max({ double(b[2]) - cam.z, 0.0, cam.z - double(b[5]) });
            const bool within = dx * dx + dy * dy + dz * dz < lv2; in = (win == SG_PARTS_WITHIN) == within; if (!in) { gCullInfo.levelTris += (t0 - s0) / 3; continue; }
        }
        if (!in) { culled += t0 - s0; continue; }
        gCullInfo.pieces++;
        if (!seg.empty() && !noJoin && s0 >= seg.back().e && s0 - seg.back().e <= ps.gap) {
            Seg& g = seg.back(); g.e = std::max(g.e, t0);
            for (int k = 0; k < 3; k++) { g.box[k] = std::min(g.box[k], b[k]); g.box[k + 3] = std::max(g.box[k + 3], b[k + 3]); }
        } else { Seg g; g.a = s0; g.e = t0; memcpy(g.box, b, 24); seg.push_back(g); }
        noJoin = false;
    }
    if (seg.size() > ps.runs.size()) ps.runs.resize(seg.size());
    const auto dri = rm.getInstance(d.e);
    const uint8_t chan = uint8_t(d.order >> 3), pri = uint8_t(d.order & 7);
    mat4f inv; bool invMade = false;
    for (size_t k = 0; k < ps.runs.size(); k++) {
        Run& r = ps.runs[k];
        if (k >= seg.size()) { if (r.inScene) { C->scene->remove(r.e); r.inScene = false; } continue; }
        Seg const& g = seg[k]; const uint32_t n = g.e - g.a;
        if (!r.made) {
            r.e = EntityManager::get().create();
            tm.create(r.e, {}, tm.getTransform(tm.getInstance(d.e)));
            RenderableManager::Builder(1)
                .boundingBox(Box{ float3(0.0f), float3(1.0f) }) /* (not empty: Filament refuses an empty box on a shadow caster or receiver; the real or stand-in box is set before it draws) */
                .material(0, mi->mi)
                .geometry(0, prim, m->vb, m->ib, g.a, n)
                .layerMask(0xFF, d.layers)
                .channel(chan)
                .priority(pri)
                .culling(false)
                .castShadows(rm.isShadowCaster(dri))
                .receiveShadows(rm.isShadowReceiver(dri))
                .build(*C->engine, r.e);
            r.made = true; r.off = g.a; r.count = n; r.mi = d.mi; r.layers = d.layers; r.chan = chan; r.pri = pri; r.box[0] = INFINITY;
        }
        auto ri = rm.getInstance(r.e); const bool stood = r.pri == 0xFF; /* (ranked last frame: its box and priority the ranking's) */
        if (r.off != g.a || r.count != n) { rm.setGeometryAt(ri, 0, prim, m->vb, m->ib, g.a, n); r.off = g.a; r.count = n; }
        if (r.layers != d.layers) { rm.setLayerMask(ri, 0xFF, d.layers); r.layers = d.layers; }
        if (r.chan != chan) { rm.setChannel(ri, chan); r.chan = chan; }
        if (!ranked && r.pri != pri) { rm.setPriority(ri, pri); r.pri = pri; }
        if (r.mi != d.mi) { rm.setMaterialInstanceAt(ri, 0, mi->mi); r.mi = d.mi; }
        if (ranked) memcpy(r.box, g.box, 24), r.pri = 0xFF; /* (the ranking's stand-in box and priority; again ours when not ranked) */
        else if (stood || memcmp(r.box, g.box, 24) != 0) { /* (its box in the drawable's own frame: Filament's depth bucket) */
            if (!invMade) { inv = inverse(tm.getWorldTransform(tm.getInstance(d.e))); invMade = true; }
            rm.setAxisAlignedBoundingBox(ri, rigidTransform(Box().set(float3(g.box[0], g.box[1], g.box[2]), float3(g.box[3], g.box[4], g.box[5])), inv));
            memcpy(r.box, g.box, 24);
        }
        if (!r.inScene) { C->scene->addEntity(r.e); r.inScene = true; }
        ps.drawn++; ps.tris += m->primitive == SG_TRIANGLES ? n / 3 : 0;
    }
    gCullInfo.drawables++; gCullInfo.runs += ps.drawn; gCullInfo.tris += ps.tris; gCullInfo.culledTris += m->primitive == SG_TRIANGLES ? culled / 3 : 0;
}
/* a ranked drawable's cull pieces (SG_PARTS_CULL, or SG_PARTS_FAR past near): its runs this frame, each ranked by its own box
   (drawBoxRank puts them in its order, as the near split's parts: without it, the runs of a far set or a cell past the split
   went in priority 0 before every ranked drawable past the first 120 slots, +3-11% fragments a pixel) */
void cullRanked(Drawable& d, uint32_t id, PartSet& ps, Frustum const& frustum, double3 const& cam, double r) {
    if (ps.flags & SG_PARTS_FAR) { partsOffOnly(ps); if (ps.made && r > 2 * double(ps.near)) { auto& rm = C->engine->getRenderableManager(); auto& tm = C->engine->getTransformManager(); for (Part& q : ps.p) if (q.made) { rm.destroy(q.e); tm.destroy(q.e); EntityManager::get().destroy(q.e); q.made = false; } ps.made = 0; } }
    const bool split = d.shown();
    if (split != d.splitOn) { d.splitOn = split; applyLayerMask(d); }
    if (!split) { if (ps.on) partsOff(ps); return; }
    cullRuns(d, ps, frustum, cam, true);
    for (uint32_t k = 0; k < ps.drawn; k++) { Run const& q = ps.runs[k]; gRank.push_back({ boxDist(q.box, cam), boxCentre2(q.box, cam), id, RUN_BIT | (k + 1), q.box }); }
}

/* the frame's pass for the cull pieces of drawables not ranked (after drawBoxRank, which does the ranked ones) */
void partsCullFrame() {
    if (gCullSets.empty()) return;
    const Frustum frustum = C->camera->getFrustum();
    const double3 cam = C->camera->getPosition();
    for (uint32_t si : gCullSets) {
        PartSet& ps = gPartSets[si];
        Drawable& d = C->drawables.v[ps.drawable];
        if (rankedFlags(d.boxFlags)) continue; /* (drawBoxRank: cullRanked) */
        const bool split = d.shown();
        if (split != d.splitOn) { d.splitOn = split; applyLayerMask(d); }
        if (!split) { if (ps.on) partsOff(ps); continue; }
        cullRuns(d, ps, frustum, cam, false);
    }
}
