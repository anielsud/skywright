/* C2 offscreen targets, extra views, per-view frame state (camera, clear, layers, viewport), the frame's render order
   and asynchronous readback. Included by core.cpp inside its anonymous namespace, after core_textures.inc.

   Render order inside one sg_frame: offscreen views (target != 0) in ascending view id, each followed by its mip
   regeneration if SG_VIEW_MIPMAPS; then view 1 (the screen; or, while POST_SCREEN has an effect on, its own target and
   then post.inl's passes to the screen); then screen overlay views (target 0) in ascending id;
   then every READBACK requested in this frame's packet. So a target rendered by view k can be sampled by any view
   with a larger id, or by view 1, in the same frame. A view must not sample its own target (GL feedback loop). */

void c2ViewGlobals(View* v); /* core_globals.inc */
bool screenCanDraw() { return (C->c2->capFlags & SG_CAP_COLOR_FLOAT) != 0; } /* (post.inl) */

/* ---------------- events ---------------- */
void pushEvent(uint16_t op, const void* head, uint32_t headBytes, const void* data, uint32_t dataBytes) {
    uint32_t padded = (dataBytes + 3) & ~3u;
    SgRecordHeader h{ op, 0, headBytes + padded };
    if (C->events.size() + sizeof h + headBytes + padded > (4u << 20) + (16u << 20)) return; /* (readbacks may exceed the error cap) */
    size_t at = C->events.size();
    C->events.resize(at + sizeof h + headBytes + padded, 0);
    memcpy(&C->events[at], &h, sizeof h);
    memcpy(&C->events[at + sizeof h], head, headBytes);
    if (dataBytes) memcpy(&C->events[at + sizeof h + headBytes], data, dataBytes);
}

/* ---------------- views ---------------- */
struct VRef { View* v; Camera* cam; Renderer::ClearOptions* clear; ViewX* x; };
bool viewRef(uint32_t id, VRef& r) {
    if (id <= 1) { r = { C->view, C->camera, &C->c2->mainClear, nullptr }; return true; }
    ViewX* x = C->c2->views.get(id);
    if (!x) return false;
    r = { x->v, x->cam, &x->clear, x };
    return true;
}

int opCamera(const uint8_t* p, uint32_t size) {
    SgCamera h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "CAMERA: size"); memcpy(&h, p, sizeof h);
    VRef r; if (!viewRef(h.view, r)) return fail(SG_E_DEAD, h.view, "CAMERA: view %u not live", h.view);
    if (!(h.nearFar[0] > 0) || !(h.nearFar[1] > h.nearFar[0])) return fail(SG_E_VALUE, h.view, "CAMERA: near %g far %g", h.nearFar[0], h.nearFar[1]);
    for (int k = 0; k < 16; k++)
        if (!std::isfinite(h.worldFromCamera[k]) || !std::isfinite(h.projection[k])) return fail(SG_E_VALUE, h.view, "CAMERA: matrix element %d not finite", k);
    mat4 model, proj;
    memcpy(&model, h.worldFromCamera, 128); memcpy(&proj, h.projection, 128);
    if (r.x && proj[2][3] != 0) { /* (a view of its own: a mirror's projection has the mirror for its near plane, and so no far one worth the name. What it leaves out goes by near and far) */
        const double n = h.nearFar[0], f = h.nearFar[1]; mat4 cull = proj; cull[0][2] = cull[1][2] = 0; cull[2][2] = -(f + n) / (f - n); cull[3][2] = -2 * f * n / (f - n);
        r.cam->setCustomProjection(proj, cull, n, f);
    } else r.cam->setCustomProjection(proj, h.nearFar[0], h.nearFar[1]);
    r.cam->setModelMatrix(model);
    if (!r.x) { memcpy(C->camWorld, h.worldFromCamera, 128); memcpy(C->camProj, h.projection, 128); C->camNear = h.nearFar[0]; } /* (view 1's, as sent: occlusion.inl) */
    return SG_OK;
}

int opClear(const uint8_t* p, uint32_t size) {
    SgClear h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "CLEAR: size"); memcpy(&h, p, sizeof h);
    VRef r; if (!viewRef(h.view, r)) return fail(SG_E_DEAD, h.view, "CLEAR: view %u not live", h.view);
    r.clear->clearColor = float4(h.rgba[0], h.rgba[1], h.rgba[2], h.rgba[3]);
    r.clear->clear = (h.flags & 1) != 0;
    r.clear->discard = true; /* (nothing is kept between frames) */
    return SG_OK;
}

int opViewLayers(const uint8_t* p, uint32_t size) {
    SgViewLayers h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "VIEW_LAYERS: size"); memcpy(&h, p, sizeof h);
    VRef r; if (!viewRef(h.view, r)) return fail(SG_E_DEAD, h.view, "VIEW_LAYERS: view %u not live", h.view);
    if (!r.x) C->viewLayers = uint8_t(h.layers); /* (the stats count view 1) */
    r.v->setVisibleLayers(0xFF, uint8_t(h.layers));
    return SG_OK;
}

int opViewport(const uint8_t* p, uint32_t size) {
    SgViewport h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "VIEWPORT: size"); memcpy(&h, p, sizeof h);
    VRef r; if (!viewRef(h.view, r)) return fail(SG_E_DEAD, h.view, "VIEWPORT: view %u not live", h.view);
    if (!h.width || !h.height || h.width > 16384 || h.height > 16384) return fail(SG_E_VALUE, h.view, "VIEWPORT: %ux%u", h.width, h.height);
    r.v->setViewport({ h.x, h.y, h.width, h.height });
    if (!r.x) { C->width = h.width; C->height = h.height; }
    return SG_OK;
}

/* ---------------- targets ---------------- */
int opTargetCreate(const uint8_t* p, uint32_t size) {
    SgTargetCreate h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "TARGET_CREATE: size"); memcpy(&h, p, sizeof h);
    Target* g = C->c2->targets.slotFor(h.id);
    if (!g) return fail(SG_E_ID, h.id, "TARGET_CREATE: bad id");
    if (g->live) return fail(SG_E_LIVE, h.id, "TARGET_CREATE: target %u is live", h.id);
    Tex* ct = C->textures.get(h.colorTexture);
    if (!ct) return fail(SG_E_DEAD, h.id, "TARGET_CREATE: colour texture %u not live", h.colorTexture);
    FmtInfo cf; fmtInfo(ct->format, cf);
    if (!(ct->usage & SG_TU_TARGET) || cf.cls == FC_DEPTH) return fail(SG_E_VALUE, h.id, "TARGET_CREATE: texture %u is not a colour target texture (SG_TU_TARGET)", h.colorTexture);
    if (h.level >= ct->levels || h.layer >= ct->d) return fail(SG_E_VALUE, h.id, "TARGET_CREATE: level %u / layer %u outside texture %u", h.level, h.layer, h.colorTexture);
    uint32_t w = std::max(1u, ct->w >> h.level), hh = std::max(1u, ct->h >> h.level);
    Tex* dt = nullptr;
    if (h.depthTexture) {
        dt = C->textures.get(h.depthTexture);
        if (!dt) return fail(SG_E_DEAD, h.id, "TARGET_CREATE: depth texture %u not live", h.depthTexture);
        FmtInfo df; fmtInfo(dt->format, df);
        if (df.cls != FC_DEPTH) return fail(SG_E_VALUE, h.id, "TARGET_CREATE: texture %u is not a depth format", h.depthTexture);
        if (dt->w != w || dt->h != hh) return fail(SG_E_VALUE, h.id, "TARGET_CREATE: depth %ux%u, colour level %ux%u", dt->w, dt->h, w, hh);
    }
    uint32_t s = h.samples ? h.samples : 1;
    if ((s != 1 && s != 2 && s != 4 && s != 8) || s > std::max(1u, C->c2->caps.maxSamples))
        return fail(SG_E_VALUE, h.id, "TARGET_CREATE: %u samples (device max %u)", s, C->c2->caps.maxSamples);
    using A = RenderTarget::AttachmentPoint;
    RenderTarget::Builder b;
    b.texture(A::COLOR0, ct->t).mipLevel(A::COLOR0, uint8_t(h.level));
    if (ct->kind == SG_TEX_2D_ARRAY) b.layer(A::COLOR0, h.layer);
    if (dt) b.texture(A::DEPTH, dt->t);
    if (s > 1) b.samples(uint8_t(s));
    g->rt = b.build(*C->engine);
    if (!g->rt) return fail(SG_E_FILAMENT, h.id, "TARGET_CREATE: Filament refused");
    g->live = true; g->color = h.colorTexture; g->depth = h.depthTexture; g->samples = s; g->level = h.level; g->layer = h.layer;
    g->w = w; g->h = hh; g->format = ct->format; g->refs = 0;
    ct->refs++; if (dt) dt->refs++;
    return SG_OK;
}

void destroyTarget(Target* g) {
    C->engine->destroy(g->rt);
    if (Tex* t = C->textures.get(g->color)) t->refs--;
    if (Tex* t = C->textures.get(g->depth)) t->refs--;
    *g = Target{};
}

int opTargetDestroy(const uint8_t* p, uint32_t size) {
    SgId h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "TARGET_DESTROY: size"); memcpy(&h, p, 4);
    Target* g = C->c2->targets.get(h.id);
    if (!g) return fail(SG_E_DEAD, h.id, "TARGET_DESTROY: target %u not live", h.id);
    if (g->refs) return fail(SG_E_IN_USE, h.id, "TARGET_DESTROY: target %u used by %u views", h.id, g->refs);
    destroyTarget(g);
    return SG_OK;
}

/* ---------------- extra views ---------------- */
int opViewCreate(const uint8_t* p, uint32_t size) {
    SgViewCreate h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "VIEW_CREATE: size"); memcpy(&h, p, sizeof h);
    if (h.id == 1) return fail(SG_E_LIVE, h.id, "VIEW_CREATE: view 1 is the screen view (implicit)");
    ViewX* x = C->c2->views.slotFor(h.id);
    if (!x) return fail(SG_E_ID, h.id, "VIEW_CREATE: bad id");
    if (x->live) return fail(SG_E_LIVE, h.id, "VIEW_CREATE: view %u is live", h.id);
    if (h.scene > 1) return fail(SG_E_UNSUPPORTED, h.id, "VIEW_CREATE: scene %u (only the main scene; pick drawables with VIEW_LAYERS)", h.scene);
    if (h.flags & ~3u) return fail(SG_E_VALUE, h.id, "VIEW_CREATE: flags %u", h.flags);
    Target* g = nullptr;
    if (h.target) {
        g = C->c2->targets.get(h.target);
        if (!g) return fail(SG_E_DEAD, h.id, "VIEW_CREATE: target %u not live", h.target);
        if (h.flags & SG_VIEW_MIPMAPS) {
            Tex* ct = C->textures.get(g->color);
            if (ct->levels < 2 || !ct->mipmappable)
                return fail(SG_E_VALUE, h.id, "VIEW_CREATE: SG_VIEW_MIPMAPS needs a mipmappable colour texture with levels > 1");
        }
    } else if (h.flags & SG_VIEW_MIPMAPS) return fail(SG_E_VALUE, h.id, "VIEW_CREATE: SG_VIEW_MIPMAPS on a screen view");
    x->v = C->engine->createView();
    x->camE = EntityManager::get().create();
    x->cam = C->engine->createCamera(x->camE);
    x->v->setCamera(x->cam);
    x->v->setScene(C->scene);
    x->v->setPostProcessingEnabled(false);
    x->v->setShadowingEnabled(false);
    x->v->setAntiAliasing(View::AntiAliasing::NONE);
    x->v->setDithering(View::Dithering::NONE);
    x->v->setVisibleLayers(0xFF, 0xFF); /* (Filament's default is layer 1 only; the interface's is all 8) */
    if (g) { x->v->setRenderTarget(g->rt); x->v->setViewport({ 0, 0, g->w, g->h }); g->refs++; }
    else x->v->setViewport(C->view->getViewport());
    c2ViewGlobals(x->v);
    x->clear = Renderer::ClearOptions{};
    x->clear.clearColor = float4(0, 0, 0, 0); x->clear.clear = g != nullptr; x->clear.discard = g != nullptr;
    x->live = true; x->target = h.target; x->flags = h.flags; x->mode = (h.flags & SG_VIEW_CONTINUOUS) ? 2 : 0;
    return SG_OK;
}

void destroyView(ViewX* x) {
    if (Target* g = C->c2->targets.get(x->target)) g->refs--;
    C->engine->destroy(x->v);
    C->engine->destroyCameraComponent(x->camE);
    EntityManager::get().destroy(x->camE);
    *x = ViewX{};
}

int opViewDestroy(const uint8_t* p, uint32_t size) {
    SgId h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "VIEW_DESTROY: size"); memcpy(&h, p, 4);
    if (h.id == 1) return fail(SG_E_VALUE, h.id, "VIEW_DESTROY: view 1 lives as long as the core");
    ViewX* x = C->c2->views.get(h.id);
    if (!x) return fail(SG_E_DEAD, h.id, "VIEW_DESTROY: view %u not live", h.id);
    destroyView(x);
    return SG_OK;
}

int opViewRender(const uint8_t* p, uint32_t size) {
    SgViewRender h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "VIEW_RENDER: size"); memcpy(&h, p, sizeof h);
    ViewX* x = C->c2->views.get(h.view);
    if (!x) return fail(SG_E_DEAD, h.view, "VIEW_RENDER: view %u not live (view 1 always renders)", h.view);
    switch (h.mode) {
        case SG_VIEW_ONCE: if (x->mode == 0) x->mode = 1; break;
        case SG_VIEW_EVERY_FRAME: x->mode = 2; break;
        case SG_VIEW_STOP: x->mode = 0; break;
        default: return fail(SG_E_VALUE, h.view, "VIEW_RENDER: mode %u", h.mode);
    }
    return SG_OK;
}

/* ---------------- readback ---------------- */
struct ReadCb { uint32_t req, w, h, fmt, frameReq; };
void readDone(void* buffer, size_t bytes, void* user) {
    ReadCb* r = static_cast<ReadCb*>(user);
    if (C && C->c2) {
        SgEvReadback e{ r->req, r->w, r->h, r->fmt, r->frameReq, C->c2->frameIndex, uint32_t(bytes) };
        pushEvent(SG_EV_READBACK, &e, sizeof e, buffer, uint32_t(bytes));
        C->c2->pendingReads--;
    }
    free(buffer);
    delete r;
}

int opReadback(const uint8_t* p, uint32_t size) {
    SgReadback h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "READBACK: size"); memcpy(&h, p, sizeof h);
    uint32_t w = C->width, hh = C->height;
    if (h.target) {
        Target* g = C->c2->targets.get(h.target);
        if (!g) return fail(SG_E_DEAD, h.requestId, "READBACK: target %u not live", h.target);
        FmtInfo f; fmtInfo(g->format, f);
        if (f.cls == FC_UINT) return fail(SG_E_UNSUPPORTED, h.requestId, "READBACK: integer targets");
        w = g->w; hh = g->h;
    }
    if (!h.width || !h.height || uint64_t(h.x) + h.width > w || uint64_t(h.y) + h.height > hh)
        return fail(SG_E_VALUE, h.requestId, "READBACK: rect %u,%u %ux%u outside %ux%u", h.x, h.y, h.width, h.height, w, hh);
    if (uint64_t(h.width) * h.height > 2048u * 2048u) return fail(SG_E_VALUE, h.requestId, "READBACK: %ux%u is too large", h.width, h.height);
    C->c2->reads.push_back({ h.requestId, h.target, h.x, h.y, h.width, h.height });
    return SG_OK;
}

void issueReads() {
    for (ReadReq const& q : C->c2->reads) {
        Target* g = q.target ? C->c2->targets.get(q.target) : nullptr;
        if (q.target && !g) continue; /* destroyed later in the same packet: dropped (its error was not reported) */
        FmtInfo f; bool isFloat = g && fmtInfo(g->format, f) && (f.cls == FC_HALF || f.cls == FC_FLOAT);
        uint32_t bpp = isFloat ? 16 : 4, n = q.w * q.h * bpp;
        auto* cb = new ReadCb{ q.req, q.w, q.h, uint32_t(isFloat ? SG_TEX_RGBA32F : SG_TEX_RGBA8), C->c2->frameIndex };
        Texture::PixelBufferDescriptor pbd(malloc(n), n, Texture::Format::RGBA, isFloat ? Texture::Type::FLOAT : Texture::Type::UBYTE,
                                           1, 0, 0, 0, readDone, cb);
        if (g) C->renderer->readPixels(g->rt, q.x, q.y, q.w, q.h, std::move(pbd));
        else C->renderer->readPixels(q.x, q.y, q.w, q.h, std::move(pbd));
        C->c2->pendingReads++;
    }
    C->c2->reads.clear();
}

/* ---------------- the frame ---------------- */
void c2RenderViews() {
    auto& vs = C->c2->views.v;
    for (uint32_t id = 2; id < vs.size(); id++) {
        ViewX& x = vs[id];
        if (!x.live || !x.target || !x.mode) continue;
        C->renderer->setClearOptions(x.clear);
        C->renderer->render(x.v);
        if (x.flags & SG_VIEW_MIPMAPS)
            if (Target* g = C->c2->targets.get(x.target)) C->textures.get(g->color)->t->generateMipmaps(*C->engine);
        if (x.mode == 1) x.mode = 0;
    }
    C->renderer->setClearOptions(C->c2->mainClear);
    C->renderer->render(C->view);
    screenRender(); /* #642 Ultra post: its passes, then the screen (nothing while no effect is on) */
    for (uint32_t id = 2; id < vs.size(); id++) {
        ViewX& x = vs[id];
        if (!x.live || x.target || !x.mode) continue;
        C->renderer->render(x.v); /* the screen was cleared by view 1: overlays keep its colour, depth starts fresh */
        if (x.mode == 1) x.mode = 0;
    }
    issueReads();
}

void c2GlobalsCreate();
void c2GlobalsUpload();
void c2GlobalsFanOut();
void c2GlobalsDestroy();

void c2Create() {
    C->c2 = new C2State();
    sg_platform_caps(&C->c2->caps);
    C->c2->capFlags = C->c2->caps.flags | packedCaps(*C->engine);
    C->c2->mainClear.clearColor = float4(0, 0, 0, 1); C->c2->mainClear.clear = true; C->c2->mainClear.discard = true;
    SgEvCaps e{ C->c2->capFlags, (uint32_t)Texture::getMaxTextureSize(*C->engine, Texture::Sampler::SAMPLER_2D),
                (uint32_t)Texture::getMaxArrayTextureLayers(*C->engine), C->c2->caps.maxSamples, C->c2->caps.maxDrawBuffers,
                C->c2->caps.maxAnisotropy };
    pushEvent(SG_EV_CAPS, &e, sizeof e, nullptr, 0);
    c2GlobalsCreate();
}

void c2DestroyViews() {
    for (auto& x : C->c2->views.v) if (x.live) destroyView(&x);
    for (auto& g : C->c2->targets.v) if (g.live) destroyTarget(&g);
    C->c2->reads.clear();
}

void c2DestroyEngineObjects() { c2GlobalsDestroy(); }

void c2Release() {
    c2FreeGlNames();
    delete C->c2; C->c2 = nullptr;
}

void c2BeforeFrame() { C->c2->frameIndex++; c2GlobalsUpload(); c2GlobalsFanOut(); }
void c2AfterExecute() { c2FreeGlNames(); }
