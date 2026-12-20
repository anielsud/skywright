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
   (Frustum::intersects), as three's Frustum.intersectsBox was. */

std::vector<uint32_t> gBoxed; /* drawables with a box (dense; Drawable::boxIndex) */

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
        if ((d.boxFlags & SG_BOX_NEAR_FIRST) && d.visible && !d.culled) { /* (occluded or not: the occlusion pass comes after) */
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
