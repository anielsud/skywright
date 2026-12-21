/* drawstate.inl (C2d): material instance render state (MI_STATE) and material swaps (DRAWABLE_SET_MI). Included
   by core.cpp inside its anonymous namespace, after instancing.inl.

   What Filament 1.82 exposes per material instance (filament/include/filament/MaterialInstance.h): culling,
   colour write, depth write, depth function (setDepthCulling / setDepthFunc), polygon offset (setPolygonOffset,
   which negates both values for reversed Z: filament/src/details/MaterialInstance.h), transparency mode,
   double-sided (only for materials compiled with `doubleSided`), mask threshold (MASKED materials). Blending is a
   property of the material (Material::getBlendingMode), not of an instance. */

int opMiState(const uint8_t* p, uint32_t size) {
    SgMiState h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "MI_STATE: size %u (want %u)", size, (unsigned)sizeof h); memcpy(&h, p, sizeof h);
    Mi* mi = C->mis.get(h.mi);
    if (!mi) return fail(SG_E_DEAD, h.mi, "MI_STATE: instance %u not live", h.mi);
    if (h.mask & ~0x1FFu) return fail(SG_E_VALUE, h.mi, "MI_STATE: unknown mask bits 0x%x", h.mask);
    Material const* mat = C->materials.v[mi->material].m;
    /* validate everything first, so a bad record changes nothing */
    if ((h.mask & SG_MS_CULL) && h.cull > SG_CULL_BOTH) return fail(SG_E_VALUE, h.mi, "MI_STATE: cull %u", h.cull);
    if ((h.mask & SG_MS_TRANSPARENCY) && h.transparency > 2) return fail(SG_E_VALUE, h.mi, "MI_STATE: transparency %u", h.transparency);
    if ((h.mask & SG_MS_DEPTH_FUNC) && h.depthFunc > SG_DEPTH_NEVER) return fail(SG_E_VALUE, h.mi, "MI_STATE: depth func %u", h.depthFunc);
    if ((h.mask & SG_MS_POLY_OFFSET) && !(std::isfinite(h.polyOffset[0]) && std::isfinite(h.polyOffset[1])))
        return fail(SG_E_VALUE, h.mi, "MI_STATE: polygon offset not finite");
    if ((h.mask & SG_MS_DOUBLE_SIDED) && !mat->isDoubleSided())
        return fail(SG_E_VALUE, h.mi, "MI_STATE: material %u is not compiled `doubleSided : true` (use cull NONE instead)", mi->material);
    if ((h.mask & SG_MS_MASK_THRESHOLD) && (mat->getBlendingMode() != BlendingMode::MASKED || !(h.maskThreshold >= 0 && h.maskThreshold <= 1)))
        return fail(SG_E_VALUE, h.mi, "MI_STATE: mask threshold %g needs a MASKED material and 0..1", h.maskThreshold);
    MaterialInstance* M = mi->mi;
    if (h.mask & SG_MS_CULL) {
        using CM = MaterialInstance::CullingMode;
        static const CM modes[4] = { CM::NONE, CM::BACK, CM::FRONT, CM::FRONT_AND_BACK };
        M->setCullingMode(modes[h.cull]);
    }
    if (h.mask & SG_MS_DEPTH_WRITE) M->setDepthWrite(h.depthWrite != 0);
    if (h.mask & SG_MS_DEPTH_TEST) M->setDepthCulling(h.depthTest != 0);
    if (h.mask & SG_MS_DEPTH_FUNC) {
        /* the game's GL convention -> Filament's reversed Z (near = 1, far = 0) */
        using DF = MaterialInstance::DepthFunc;
        static const DF funcs[8] = { DF::GE, DF::G, DF::LE, DF::L, DF::E, DF::NE, DF::A, DF::N };
        M->setDepthFunc(funcs[h.depthFunc]);
    }
    if (h.mask & SG_MS_COLOR_WRITE) M->setColorWrite(h.colorWrite != 0);
    if (h.mask & SG_MS_POLY_OFFSET) M->setPolygonOffset(h.polyOffset[0], h.polyOffset[1]);
    if (h.mask & SG_MS_TRANSPARENCY) {
        using TM = TransparencyMode;
        static const TM modes[3] = { TM::DEFAULT, TM::TWO_PASSES_TWO_SIDES, TM::TWO_PASSES_ONE_SIDE };
        M->setTransparencyMode(modes[h.transparency]);
    }
    if (h.mask & SG_MS_DOUBLE_SIDED) M->setDoubleSided(h.doubleSided != 0);
    if (h.mask & SG_MS_MASK_THRESHOLD) M->setMaskThreshold(h.maskThreshold);
    return SG_OK;
}

int opDrawableSetMi(const uint8_t* p, uint32_t size) {
    SgDrawableSetMi h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "DRAWABLE_SET_MI: size"); memcpy(&h, p, sizeof h);
    Drawable* d = C->drawables.get(h.drawable);
    if (!d) return fail(SG_E_DEAD, h.drawable, "DRAWABLE_SET_MI: drawable %u not live", h.drawable);
    Mi* mi = C->mis.get(h.mi);
    if (!mi) return fail(SG_E_DEAD, h.drawable, "DRAWABLE_SET_MI: instance %u not live", h.mi);
    if (h.mi == d->mi) return SG_OK;
    if (mi->instanceSet) return fail(SG_E_IN_USE, h.drawable, "DRAWABLE_SET_MI: instance %u holds the rows of instances %u", h.mi, mi->instanceSet);
    Mi* old = C->mis.get(d->mi);
    if (d->instances) {
        /* an instanced drawable moves its data texture to the new material instance, which must be its own and
           whose material must have the same sampler name bound */
        Instances* s = gInstances.get(d->instances);
        Mat* m = C->materials.get(mi->material);
        if (mi->refs) return fail(SG_E_IN_USE, h.drawable, "DRAWABLE_SET_MI: instanced drawable needs an unshared instance (%u has %u drawables)", h.mi, mi->refs);
        int param = m ? samplerParamByName(m, s->samplerName) : -1;
        if (param < 0)
            return fail(SG_E_VALUE, h.drawable, "DRAWABLE_SET_MI: material %u has no bound sampler '%s' for the instance rows", mi->material, s->samplerName.c_str());
        bindInstanceTexture(mi, *s);
        mi->instanceSet = d->instances; mi->instanceParam = param;
        if (old) releaseInstanceSampler(old, s->samplerName); /* (the old instance may be shared next: not with these rows, which die with the set) */
    }
    auto& rm = C->engine->getRenderableManager();
    rm.setMaterialInstanceAt(rm.getInstance(d->e), 0, mi->mi);
    shadowOnSetMi(*d, *mi); /* (#642 Medium: a shadow-multiplier material receives) */
    if (old) old->refs--;
    mi->refs++;
    d->mi = h.mi;
    partsSetMi(*d); /* (the near split's parts, at once: drawbox.inl) */
    return SG_OK;
}
