/* post.inl: post-processing above Low (#642 Medium 2), stock Filament. Included by core.cpp inside its anonymous
   namespace, after shadows.inl.

   What it is: view 1's post-processing as a run-time switch (POST_CONFIG): off (the default, and Low) the materials
   write the final display colour straight to the canvas, as before; on, Filament renders view 1 into its own colour
   buffer (RGBA16F: its RenderQuality default) and runs its stock chain over it: bloom, the colour grading pass (with
   the vignette), FXAA. The materials do not change at all (no twin, no variant, no warm entry): the owned programs
   finish their colour themselves (tone map, sRGB encoding, fog: output.glsl), so the chain is set up to take that
   display colour as it is:
     - Filament's grading LUT is 3D (its 1D path is off in this engine's features) and indexed by LogC: one cell near
       1.0 spans about 0.15 of display value at 64 cells, and an identity whose top is clamped at 1.0 (Filament's
       LinearToneMapper) loses up to 13 / 255 of white in the cell that straddles the clamp (gfx/test/post.html, the
       first try). So the tone mapper is ours, a plain scale (PostScale: x POST_K = 0.75, no clamp: what the owned
       outputs write, at most 1, stays under Filament's own clamp), the output colour space Rec709-Linear-D65 (no
       OETF), the LUT 64 cells (lutSize 0), and a custom LUT (ColorGrading::customLut, "applied after the OETF in
       LDR") undoes the scale: what the pass writes is grade(value / POST_K), within 1 / 255 of the value itself with
       no grade (post.html "pass-through");
     - the grade (Classic's Medium grade, post.js GradeShader: saturation round the luminance, contrast round 0.5, the
       warm shift, all in display space) is in that custom LUT, computed by the core from the record. Rebuilt only
       when the record's grade changes;
     - bloom: Filament's, on the display colour; threshold on means only what is over 1.0 blooms (the owned outputs
       write at most about 1: nothing does yet), off blooms the whole picture by `strength` (INTERPOLATE: a soft glow
       that keeps the picture's brightness);
     - the vignette: Filament's (VignetteOptions), applied in the grading pass;
     - FXAA: Filament's, after the grading (the canvas's MSAA no longer reaches view 1 while post is on: Filament draws it
       into its own buffer). Dithering stays off.
   Off again: view 1 back to drawing straight to the canvas; the ColorGrading object is kept for the next time.
   Costs (stats): one colour buffer the canvas's size (8 bytes a pixel) plus Filament's bloom chain (a 2-level-down
   mip pyramid, levels x RGBA16F at most half the size) while on; Filament's post materials are compiled the first
   time time each is used (not the owned materials' warm-up: they are Filament's own).

   THE SCREEN EFFECTS (POST_SCREEN, #642 Ultra post): ambient occlusion, the sun's shafts, a crash's shock, heat shimmer.
   While one of them is wanted, view 1 draws into the core's own colour (RGBA16F) and depth (DEPTH32F) textures with
   Filament's post chain off, and post_screen puts that picture on the screen with the effects in it, in a view of its own on
   which the same chain (bloom, grade, vignette, FXAA) then runs. None wanted: view 1 is drawn exactly as above, no pass, no
   target (they are freed SCREEN_KEEP drawn frames after the last use, so a shimmer that comes and goes does not make them each
   time). What is drawn over everything (draw order 56 and up: the cockpit's HUD, the sun's flare) is drawn after
   post_screen in its view, so the occlusion never darkens it and the shock and shimmer leave it be.
   How the depth is had, the options at 1920 x 1080:
     - view 1 into our own targets (chosen): the depth is a texture for nothing, the geometry drawn once. Added: ONE full-
       screen pass (8 bytes read and written a pixel) and 12 bytes a pixel of memory (25 MB);
     - a half-resolution depth-only view of the big occluders: a quarter of the pixels, but every vertex and draw of them a
       second time (millions of triangles over New York at Ultra, and about half of the core's CPU frame is per visible
       draw): several times the pass above, the vehicle, people and trees missing from the depth, and still nowhere to lay the
       result on the picture with (the shock and shimmer need the colour as a texture anyway);
     - Filament's structure pass (its SSAO switched on): the same second drawing, of everything, and its result is given to lit
       materials only;
     - the distance in the colour's alpha: free, but every owned program would have to write it and blended draws overwrite it;
     - doing the grade, vignette and FXAA in post_screen too would save Filament's grading pass, but not its bloom, which takes its
       input from Filament's own buffer: a second copy of the whole chain to keep, for one pass.
   The passes: occlusion at half resolution (8 samples, one 16-texel blur in 4 bilinear taps, RG16F: the light kept and the
   distance the blur keeps edges by), shafts at a quarter (two of 8 taps, R11F_G11F_B10F), each only while its effect is on. */

static_assert(sizeof(SgPostConfig) == 48, "SgPostConfig");

constexpr float POST_K = 0.75f;
struct PostScale final : ToneMapper { math::float3 operator()(math::float3 c) const noexcept override { return c * POST_K; } };

struct PostState {
    bool on = false;
    SgPostConfig cfg{};
    ColorGrading* grading = nullptr;
    float gradeKey[4] = { -1, -1, -1, -1 }; /* saturation, contrast, warmth, lut size of the LUT built */
    const PostScale* tone = nullptr;
    uint32_t builds = 0, toggles = 0;
};
PostState gPost;

bool postOn() { return gPost.on; }

/* Classic's Medium grade in display space (post.js GradeShader: l = luminance; c = mix(l, c, saturation);
   c = (c - 0.5) * contrast + 0.5; c += (0.02, 0.005, -0.02) * warmth), clamped as Classic's gl_FragColor is; its dark end as below */
math::float3 postGrade(math::float3 c, SgPostConfig const& g) {
    float l = c.x * 0.2126f + c.y * 0.7152f + c.z * 0.0722f;
    math::float3 o = l + (c - l) * g.saturation;
    /* (below the middle a curve that bends to black, as steep there: the line takes as much from all that is dark, and what
       was under a tenth, a roof or a road in the shade, came out black, #1070; the warmth as little where there is next to no light) */
    for (int i = 0; i < 3; i++) o[i] = o[i] < 0.5f ? 0.5f * std::pow(2.0f * std::max(o[i], 0.0f), g.contrast) : (o[i] - 0.5f) * g.contrast + 0.5f;
    o += math::float3(0.02f, 0.005f, -0.02f) * (g.warmth * std::min(1.0f, l * 5.0f));
    return clamp(o, 0.0f, 1.0f);
}

View* screenView(); /* below: the screen effects' view on the screen, null: not made */
void postBuildGrading() {
    SgPostConfig const& g = gPost.cfg;
    if (gPost.grading && gPost.gradeKey[0] == g.saturation && gPost.gradeKey[1] == g.contrast && gPost.gradeKey[2] == g.warmth && gPost.gradeKey[3] == float(g.lutSize)) return;
    if (!gPost.tone) gPost.tone = new PostScale();
    ColorGrading::Builder b;
    b.toneMapper(gPost.tone).outputColorSpace(color::Rec709 - color::Linear - color::D65).dimensions(uint8_t(g.lutSize ? g.lutSize : 64));
    /* the custom LUT over the scaled value u = x POST_K: grade(u / POST_K); 33 points (the grade is linear between its
       clamps; the scale's top, 0.75, falls on point 24) */
    const uint32_t n = 33;
    auto lut = utils::FixedCapacityVector<math::float3>::with_capacity(n * n * n);
    for (uint32_t bi = 0; bi < n; bi++) for (uint32_t gi = 0; gi < n; gi++) for (uint32_t ri = 0; ri < n; ri++)
        lut.push_back(postGrade(min(math::float3(float(ri), float(gi), float(bi)) * (1.0f / (float(n - 1) * POST_K)), 1.0f), g));
    b.customLut(std::move(lut), uint8_t(n));
    ColorGrading* cg = b.build(*C->engine);
    C->view->setColorGrading(cg); if (View* v = screenView()) v->setColorGrading(cg);
    if (gPost.grading) C->engine->destroy(gPost.grading);
    gPost.grading = cg; gPost.builds++;
    gPost.gradeKey[0] = g.saturation; gPost.gradeKey[1] = g.contrast; gPost.gradeKey[2] = g.warmth; gPost.gradeKey[3] = float(g.lutSize);
}

void postRoute(); /* below */
void postApplyTo(View* v) {
    SgPostConfig const& g = gPost.cfg;
    v->setColorGrading(gPost.grading);
    BloomOptions bo;
    bo.enabled = (g.flags & SG_POST_BLOOM) != 0;
    bo.strength = g.bloomStrength;
    bo.threshold = (g.flags & SG_POST_BLOOM_THRESHOLD) != 0;
    bo.blendMode = (g.flags & SG_POST_BLOOM_ADD) ? BloomOptions::BlendMode::ADD : BloomOptions::BlendMode::INTERPOLATE;
    if (g.bloomResolution) bo.resolution = g.bloomResolution;
    if (g.bloomLevels) bo.levels = uint8_t(g.bloomLevels);
    v->setBloomOptions(bo);
    VignetteOptions vo;
    vo.enabled = g.vignette > 0;
    vo.midPoint = g.vignette; vo.roundness = g.vignetteRoundness; vo.feather = g.vignetteFeather;
    v->setVignetteOptions(vo);
    v->setAntiAliasing((g.flags & SG_POST_FXAA) ? View::AntiAliasing::FXAA : View::AntiAliasing::NONE);
    v->setDithering(View::Dithering::NONE);
}
void postApply() { postBuildGrading(); postApplyTo(C->view); if (View* v = screenView()) postApplyTo(v); }

/* POST_CONFIG: the switch and the chain's settings (run time: on, off and back as often as the caller likes) */
int opPostConfig(const uint8_t* p, uint32_t size) {
    SgPostConfig c; if (size != sizeof c) return fail(SG_E_RECORD, 0, "POST_CONFIG: size %u", size); memcpy(&c, p, sizeof c);
    const bool on = (c.flags & SG_POST_ON) != 0;
    if (on) {
        if (!(c.bloomStrength >= 0 && c.bloomStrength <= 1)) return fail(SG_E_VALUE, 0, "POST_CONFIG: bloomStrength (0..1)");
        if (c.bloomLevels > 11 || (c.bloomResolution && (c.bloomResolution < 64 || c.bloomResolution > 2048))) return fail(SG_E_VALUE, 0, "POST_CONFIG: bloom levels 0..11, resolution 0 or 64..2048");
        if (!(c.saturation >= 0 && c.saturation <= 4) || !(c.contrast >= 0 && c.contrast <= 4) || !(c.warmth >= -4 && c.warmth <= 4)) return fail(SG_E_VALUE, 0, "POST_CONFIG: grade out of range");
        if (!(c.vignette >= 0 && c.vignette <= 1) || !(c.vignetteRoundness >= 0 && c.vignetteRoundness <= 1) || !(c.vignetteFeather >= 0 && c.vignetteFeather <= 1)) return fail(SG_E_VALUE, 0, "POST_CONFIG: vignette (0..1)");
        if (c.lutSize && (c.lutSize < 16 || c.lutSize > 64)) return fail(SG_E_VALUE, c.lutSize, "POST_CONFIG: lutSize 0 or 16..64");
        gPost.cfg = c;
        postApply();
    }
    if (on != gPost.on) {
        if (!on) C->view->setAntiAliasing(View::AntiAliasing::NONE);
        gPost.on = on; gPost.toggles++;
        postRoute();
    }
    return SG_OK;
}

/* ---------------- the screen effects (POST_SCREEN) ---------------- */
static_assert(sizeof(SgPostScreen) == 172, "SgPostScreen");
void c2ViewGlobals(View* v); /* core_globals.inc */
bool screenCanDraw(); /* core_views.inc: the context draws into float textures */

enum ScreenPass { SP_AO, SP_BLUR, SP_SHAFTS, SP_SHAFTS2, SP_SCREEN, SP_COUNT };
constexpr uint32_t SCREEN_KEEP = 120;     /* drawn frames the targets outlive the last effect by */
constexpr uint8_t OVERLAY_ORDER = 56;     /* channel 7: drawn over everything */
struct ScreenState {
    SgPostScreen cfg{};
    uint32_t mat[SP_COUNT] = {}; MaterialInstance* mi[SP_COUNT] = {}; Entity tri[SP_COUNT]; View* v[SP_COUNT] = {}; /* a pass: made with its material */
    Scene* scene = nullptr; VertexBuffer* vb = nullptr; IndexBuffer* ib = nullptr; Texture* one = nullptr; /* the triangles (each on a layer bit of its own, 1 << pass + 1; the overlays on bit 0); a white texel */
    Texture* color = nullptr; Texture* depth = nullptr; RenderTarget* rt = nullptr;   /* view 1's */
    Texture* tex[SP_SCREEN] = {}; RenderTarget* trt[SP_SCREEN] = {};                  /* each pass's own */
    uint32_t w = 0, h = 0, idle = 0, bound = 0xFFFFFFFFu; /* bound: the effects the samplers were last set for */
    uint32_t bytes = 0, passes = 0;
    bool on = false;                      /* view 1 goes through here */
};
ScreenState gScreen;

View* screenView() { return gScreen.v[SP_SCREEN]; }
Scene* postScene() { return gScreen.scene; }
bool postOverlay(Drawable const& d) { return gScreen.on && d.order >= OVERLAY_ORDER && (d.layers & C->viewLayers); }

/* who runs Filament's chain: view 1, or the screen effects' view in its place */
void postRoute() {
    C->view->setPostProcessingEnabled(gPost.on && !gScreen.on);
    if (View* v = screenView()) v->setPostProcessingEnabled(gPost.on);
}

void screenDropPass(int k) {
    Engine* e = C->engine; ScreenState& S = gScreen;
    if (S.mi[k]) { S.scene->remove(S.tri[k]); e->getRenderableManager().destroy(S.tri[k]); EntityManager::get().destroy(S.tri[k]); e->destroy(S.mi[k]); S.mi[k] = nullptr; }
    if (S.v[k]) { e->destroy(S.v[k]); S.v[k] = nullptr; }
    if (Mat* m = C->materials.get(S.mat[k])) m->refs--;
    S.mat[k] = 0; S.bound = 0xFFFFFFFFu;
}

void screenDropTargets() {
    Engine* e = C->engine; ScreenState& S = gScreen;
    auto gone = [e](auto*& p) { if (p) { e->destroy(p); p = nullptr; } };
    gone(S.rt); for (auto& r : S.trt) gone(r);
    /* (no pass keeps one of them in a sampler: Filament looks at all of an instance's textures whenever its uniforms move, drawn or not) */
    const TextureSampler any(TextureSampler::MinFilter::NEAREST, TextureSampler::MagFilter::NEAREST);
    static const char* const READS[SP_COUNT][3] = { { "depth" }, { "src" }, { "src", "depth" }, { "src" }, { "src", "ao", "rays" } };
    for (int k = 0; k < SP_COUNT; k++) if (S.mi[k]) for (const char* n : READS[k]) if (n) S.mi[k]->setParameter(n, S.one, any);
    gone(S.color); gone(S.depth); for (auto& t : S.tex) gone(t);
    S.w = S.h = S.bytes = 0; S.bound = 0xFFFFFFFFu;
}

bool screenResources() {
    ScreenState& S = gScreen; Engine& E = *C->engine;
    if (S.scene) return true;
    S.scene = E.createScene();
    S.vb = VertexBuffer::Builder().vertexCount(3).bufferCount(1).attribute(VertexAttribute::POSITION, 0, VertexBuffer::AttributeType::FLOAT3, 0, 20)
        .attribute(VertexAttribute::UV0, 0, VertexBuffer::AttributeType::FLOAT2, 12, 20).build(E);
    S.ib = IndexBuffer::Builder().indexCount(3).bufferType(IndexBuffer::IndexType::USHORT).build(E);
    static const float tri[15] = { -1, 3, 0, 0, 2, -1, -1, 0, 0, 0, 3, -1, 0, 2, 0 }; static const uint16_t idx[3] = { 0, 1, 2 };
    S.vb->setBufferAt(E, 0, VertexBuffer::BufferDescriptor(copyBytes((const uint8_t*)tri, sizeof tri), sizeof tri, freeCb));
    S.ib->setBuffer(E, IndexBuffer::BufferDescriptor(copyBytes((const uint8_t*)idx, sizeof idx), sizeof idx, freeCb));
    S.one = Texture::Builder().width(1).height(1).levels(1).format(Texture::InternalFormat::RGBA8).build(E);
    static const uint8_t white[4] = { 255, 255, 255, 255 };
    S.one->setImage(E, 0, Texture::PixelBufferDescriptor(copyBytes(white, 4), 4, Texture::Format::RGBA, Texture::Type::UBYTE, freeCb));
    return true;
}

/* a pass: its material's instance, its triangle, its view (view 1's camera: only the overlays read it) */
bool screenMakePass(int k, uint32_t material) {
    ScreenState& S = gScreen; Engine& E = *C->engine; Mat* m = C->materials.get(material);
    screenResources();
    if (!(S.mi[k] = m->m->createInstance())) return false;
    m->refs++; S.mat[k] = material;
    S.tri[k] = EntityManager::get().create();
    RenderableManager::Builder(1).boundingBox(Box{ float3(0), float3(1) }).material(0, S.mi[k]).geometry(0, RenderableManager::PrimitiveType::TRIANGLES, S.vb, S.ib, 0, 3)
        .layerMask(0xFF, uint8_t(2u << k)).culling(false).castShadows(false).receiveShadows(false).channel(0).priority(0).build(E, S.tri[k]);
    S.scene->addEntity(S.tri[k]);
    View* v = S.v[k] = E.createView();
    v->setCamera(C->camera); v->setScene(S.scene);
    v->setPostProcessingEnabled(false); v->setShadowingEnabled(false);
    v->setAntiAliasing(View::AntiAliasing::NONE); v->setDithering(View::Dithering::NONE);
    v->setVisibleLayers(0xFF, uint8_t((2u << k) | (k == SP_SCREEN ? 1 : 0)));
    S.w = 0; /* (its viewport and target: screenTargets) */
    if (k == SP_SCREEN) { if (gPost.grading) postApplyTo(v); postRoute(); }
    return true;
}

Texture* screenTexture(uint32_t w, uint32_t h, Texture::InternalFormat f, bool depth, uint32_t bpp) {
    gScreen.bytes += w * h * bpp;
    return Texture::Builder().name(utils::StaticString("screen effects")).width(w).height(h).levels(1).format(f).sampler(Texture::Sampler::SAMPLER_2D)
        .usage((depth ? Texture::Usage::DEPTH_ATTACHMENT : Texture::Usage::COLOR_ATTACHMENT) | Texture::Usage::SAMPLEABLE).build(*C->engine);
}

/* the targets this frame's effects need, at the screen's size now */
bool screenTargets(uint32_t flags) {
    ScreenState& S = gScreen; Engine& E = *C->engine; using F = Texture::InternalFormat; using A = RenderTarget::AttachmentPoint;
    if (S.w != C->width || S.h != C->height) {
        if (S.on) C->view->setRenderTarget(nullptr);
        screenDropTargets(); S.w = C->width; S.h = C->height;
    }
    if (!S.rt) {
        S.color = screenTexture(S.w, S.h, F::RGBA16F, false, 8); S.depth = screenTexture(S.w, S.h, F::DEPTH32F, true, 4);
        S.rt = RenderTarget::Builder().texture(A::COLOR0, S.color).texture(A::DEPTH, S.depth).build(E);
        if (!S.rt) return false;
        if (S.on) C->view->setRenderTarget(S.rt);
        S.v[SP_SCREEN]->setViewport({ 0, 0, S.w, S.h });
    }
    for (int k = SP_AO; k < SP_SCREEN; k++) {
        const bool ao = k <= SP_BLUR;
        if (S.trt[k] || !(flags & (ao ? SG_SCREEN_AO : SG_SCREEN_SHAFTS))) continue;
        const uint32_t s = ao ? 2 : 4, w = (S.w + s - 1) / s, h = (S.h + s - 1) / s;
        S.tex[k] = screenTexture(w, h, ao ? F::RG16F : F::R11F_G11F_B10F, false, 4);
        S.trt[k] = RenderTarget::Builder().texture(A::COLOR0, S.tex[k]).build(E);
        if (!S.trt[k]) return false;
        S.v[k]->setRenderTarget(S.trt[k]); S.v[k]->setViewport({ 0, 0, w, h });
    }
    return true;
}

/* view 1 goes to our targets, or back to the screen; the overlays with it */
void screenSwitch(bool on) {
    ScreenState& S = gScreen;
    if (on == S.on) return;
    S.on = on; S.idle = 0; if (!on) S.passes = 0;
    C->view->setRenderTarget(on ? S.rt : nullptr);
    postRoute();
    for (uint32_t id : C->liveDrawables) { Drawable& d = C->drawables.v[id]; if (d.order >= OVERLAY_ORDER) applyLayerMask(d); }
}

void screenFree() {
    ScreenState& S = gScreen; Engine* e = C->engine;
    screenSwitch(false);
    for (int k = 0; k < SP_COUNT; k++) screenDropPass(k);
    screenDropTargets();
    if (S.one) e->destroy(S.one);
    if (S.vb) { e->destroy(S.vb); e->destroy(S.ib); }
    if (S.scene) e->destroy(S.scene);
    S = ScreenState{};
}

int opPostScreen(const uint8_t* p, uint32_t size) {
    SgPostScreen c; if (size != sizeof c) return fail(SG_E_RECORD, 0, "POST_SCREEN: size %u", size); memcpy(&c, p, sizeof c);
    if (!c.screen) { screenFree(); return SG_OK; }
    if (c.flags & ~15u) return fail(SG_E_VALUE, c.flags, "POST_SCREEN: flags 0x%x", c.flags);
    const float* f = &c.aoRadiusK; for (uint32_t i = 0; i < (sizeof c - 24) / 4; i++) if (!std::isfinite(f[i])) return fail(SG_E_VALUE, i, "POST_SCREEN: value %u not finite", i);
    if ((c.flags & SG_SCREEN_AO) && !(c.aoFar > 0 && c.aoMin > 0 && c.aoMax >= c.aoMin)) return fail(SG_E_VALUE, 0, "POST_SCREEN: occlusion radius %g..%g, reach %g", c.aoMin, c.aoMax, c.aoFar);
    const uint32_t want[SP_COUNT] = { c.ao, c.aoBlur, c.shafts, c.shafts2, c.screen };
    for (int k = 0; k < SP_COUNT; k++) {
        const bool need = k == SP_SCREEN || (c.flags & (k <= SP_BLUR ? SG_SCREEN_AO : SG_SCREEN_SHAFTS));
        if (want[k] ? !C->materials.get(want[k]) : need) return fail(SG_E_DEAD, want[k], "POST_SCREEN: material %u of pass %d not live", want[k], k);
    }
    for (int k = 0; k < SP_COUNT; k++) if (want[k] != gScreen.mat[k]) {
        if (gScreen.mat[k]) screenDropPass(k);
        if (want[k] && !screenMakePass(k, want[k])) return fail(SG_E_FILAMENT, want[k], "POST_SCREEN: no instance of material %u", want[k]);
    }
    gScreen.cfg = c;
    return SG_OK;
}

/* before the frame: which way view 1 goes, the targets, this frame's numbers (its camera is known now) */
void screenBeforeFrame() {
    ScreenState& S = gScreen; SgPostScreen const& c = S.cfg;
    if (!S.v[SP_SCREEN]) return;
    const double* P = C->camProj; /* (column-major, GL's clip space) */
    uint32_t flags = c.flags;
    if (!(P[14] < 0) || !(P[0] > 0) || !(P[5] > 0)) flags &= ~uint32_t(SG_SCREEN_AO); /* (not a perspective camera) */
    if (!screenCanDraw()) flags = 0;
    if (!flags || !screenTargets(flags)) { screenSwitch(false); if (S.rt && ++S.idle > SCREEN_KEEP) screenDropTargets(); return; }
    screenSwitch(true);
    using Min = TextureSampler::MinFilter; using Mag = TextureSampler::MagFilter;
    const TextureSampler lin(Min::LINEAR, Mag::LINEAR), near(Min::NEAREST, Mag::NEAREST);
    MaterialInstance* m = S.mi[SP_SCREEN];
    if (S.bound != flags) {
        S.bound = flags;
        m->setParameter("src", S.color, lin);
        m->setParameter("ao", (flags & SG_SCREEN_AO) ? S.tex[SP_BLUR] : S.one, lin);
        m->setParameter("rays", (flags & SG_SCREEN_SHAFTS) ? S.tex[SP_SHAFTS2] : S.one, lin);
        if (flags & SG_SCREEN_AO) { S.mi[SP_AO]->setParameter("depth", S.depth, near); S.mi[SP_BLUR]->setParameter("src", S.tex[SP_AO], lin); }
        if (flags & SG_SCREEN_SHAFTS) { S.mi[SP_SHAFTS]->setParameter("src", S.color, lin); S.mi[SP_SHAFTS]->setParameter("depth", S.depth, near); S.mi[SP_SHAFTS2]->setParameter("src", S.tex[SP_SHAFTS], lin); }
    }
    const float aspect = float(S.w) / float(S.h);
    if (flags & SG_SCREEN_AO) {
        /* the depth buffer holds d = 0.5 - 0.5 z (z: GL's, -1 near .. 1 far; Filament's reversed depth), z = -P10 + P14 / dist */
        MaterialInstance* a = S.mi[SP_AO];
        a->setParameter("lin", float4(float(2.0 / -P[14]), float((-1.0 - P[10]) / -P[14]), float(1.0 / P[0]), float(1.0 / P[5])));
        a->setParameter("ctr", float4(float(P[8]), float(P[9]), aspect, float(P[5] * 0.5)));
        a->setParameter("ao", float4(c.aoRadiusK, c.aoMin, c.aoMax, c.aoFar)); a->setParameter("k", c.aoStrength);
    }
    const float4 sun(c.sunUv[0], c.sunUv[1], aspect, 0);
    if (flags & SG_SCREEN_SHAFTS) { S.mi[SP_SHAFTS]->setParameter("sun", sun); S.mi[SP_SHAFTS2]->setParameter("sun", sun); }
    m->setParameter("on", float4((flags & SG_SCREEN_AO) ? 1.f : 0.f, (flags & SG_SCREEN_SHAFTS) ? c.shaftsK : 0.f, (flags & SG_SCREEN_SHOCK) ? c.shock : 0.f, (flags & SG_SCREEN_SHIMMER) ? 1.f : 0.f));
    m->setParameter("tint", float3(c.sunTint[0], c.sunTint[1], c.sunTint[2])); m->setParameter("clk", float4(c.time, aspect, 0, 0));
    float4 seg[4], par[4]; for (int i = 0; i < 4; i++) { seg[i] = float4(c.seg[i][0], c.seg[i][1], c.seg[i][2], c.seg[i][3]); par[i] = float4(c.par[i][0], c.par[i][1], 0, 0); }
    m->setParameter("seg", seg, 4); m->setParameter("par", par, 4);
    c2ViewGlobals(S.v[SP_SCREEN]);
}

/* after view 1 (c2RenderViews) */
void screenRender() {
    ScreenState& S = gScreen;
    if (!S.on) return;
    Renderer::ClearOptions o; o.clear = false; o.discard = true; /* (every pass covers its target) */
    C->renderer->setClearOptions(o);
    S.passes = 0;
    for (int k = 0; k < SP_COUNT; k++) {
        if (k != SP_SCREEN && !(S.bound & (k <= SP_BLUR ? SG_SCREEN_AO : SG_SCREEN_SHAFTS))) continue;
        C->renderer->render(S.v[k]); S.passes++;
    }
}

/* the stats' post figures: on, the colour buffer's bytes (an estimate: RGBA16F the viewport's size, plus the bloom
   pyramid's first level when bloom is on), LUT builds since create */
void postStats(SgStats& s) {
    s.postOn = gPost.on ? 1 : 0;
    uint64_t px = uint64_t(C->width) * C->height, b = gPost.on ? px * 8 : 0;
    if (gPost.on && (gPost.cfg.flags & SG_POST_BLOOM)) {
        const uint32_t r = gPost.cfg.bloomResolution ? gPost.cfg.bloomResolution : 384;
        const double w = double(r) * C->width / std::max(1u, C->height);
        b += uint64_t(w * r * 8 * 4 / 3); /* (the pyramid: RGBA16F, 4/3 of its top level) */
    }
    s.postTargetBytes = uint32_t(std::min<uint64_t>(b, 0xffffffffu));
    s.postLutBuilds = gPost.builds;
    s.screenPasses = gScreen.on ? gScreen.passes : 0; s.screenBytes = gScreen.bytes; /* (#642 Ultra post) */
}

void postTeardown(Engine* e) {
    screenFree();
    if (gPost.grading) { C->view->setColorGrading(nullptr); e->destroy(gPost.grading); }
    delete gPost.tone;
    gPost = PostState{};
}
