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
   time each is used (not the owned materials' warm-up: they are Filament's own). */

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
   c = (c - 0.5) * contrast + 0.5; c += (0.02, 0.005, -0.02) * warmth), clamped as Classic's gl_FragColor is */
math::float3 postGrade(math::float3 c, SgPostConfig const& g) {
    float l = c.x * 0.2126f + c.y * 0.7152f + c.z * 0.0722f;
    math::float3 o = l + (c - l) * g.saturation;
    o = (o - 0.5f) * g.contrast + 0.5f;
    o += math::float3(0.02f, 0.005f, -0.02f) * g.warmth;
    return clamp(o, 0.0f, 1.0f);
}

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
    C->view->setColorGrading(cg);
    if (gPost.grading) C->engine->destroy(gPost.grading);
    gPost.grading = cg; gPost.builds++;
    gPost.gradeKey[0] = g.saturation; gPost.gradeKey[1] = g.contrast; gPost.gradeKey[2] = g.warmth; gPost.gradeKey[3] = float(g.lutSize);
}

void postApply() {
    SgPostConfig const& g = gPost.cfg;
    View* v = C->view;
    postBuildGrading();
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
        C->view->setPostProcessingEnabled(on);
        if (!on) C->view->setAntiAliasing(View::AntiAliasing::NONE);
        gPost.on = on; gPost.toggles++;
    }
    return SG_OK;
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
}

void postTeardown(Engine* e) {
    if (gPost.grading) { C->view->setColorGrading(nullptr); e->destroy(gPost.grading); }
    delete gPost.tone;
    gPost = PostState{};
}
