/* shadows.inl: the sun's shadow map (#642 Medium), stock Filament. Included by core.cpp inside its anonymous namespace,
   after the drawing features and before warm.inl (the ledger asks gShadow whether a draw is shadowed).

   What it is: one Filament directional light (the sun), made on the first SHADOW_CONFIG that turns shadows on, its
   ShadowOptions from the record (map size, cascades, shadow far, splits, biases), in scene 1 exactly while shadows are
   on, its direction the sun's from global slot 0 (written by the game, frameGlobals.js), set before each frame only when
   it changed. View 1's shadowing is on exactly while the light is in the scene. Off (the default, and Low): no light,
   no shadow pass, no per-frame work beyond one test; every owned material draws the program it drew before.

   Who receives: a drawable whose material is unlit with `shadowMultiplier : true` (gfx/materials CONVENTIONS.md
   "Shadows above Low": the `_sh` outputs) always receives (the core sets receiveShadows on its renderable at create
   and on DRAWABLE_SET_MI): such a material's shadowed program (Filament's DIR | SRE spec key) is then the one it draws
   with whenever the sun is on, and its plain program (no light) whenever it is off, so the warm-up knows exactly which
   two programs it can draw (warm.inl SG_WARM_SHADOW). Every other material (unlit, no multiplier) ignores the light
   and the receive flag (Filament filters both out of its program key): nothing changes for it.
   Who casts: what the caller says (DRAWABLE_CREATE flag SG_D_CAST_SHADOWS, or DRAW_SHADOWS at run time); a caster is
   drawn into the shadow map with its material's depth program (warm.inl SG_WARM_CASTER). Never what is see-through
   (shadowCasterMaterial). */

static_assert(sizeof(SgShadowConfig) == 48, "SgShadowConfig");

struct ShadowState {
    bool made = false, on = false;
    Entity sun;
    SgShadowConfig cfg{};
    float dir[3] = { 0, -1, 0 };      /* the light's direction (from the sun: minus slot 0's) last set */
    uint32_t toggles = 0;
};
ShadowState gShadow;

bool shadowOn() { return gShadow.on; }
float shadowReach() { return gShadow.cfg.shadowFar > 0 ? gShadow.cfg.shadowFar : 2000.0f; }
const float* c2SunSlot(); /* core_globals.inc: global slot 0 (xyz towards the sun) */

void shadowApplyOptions() {
    auto& lm = C->engine->getLightManager();
    auto li = lm.getInstance(gShadow.sun);
    LightManager::ShadowOptions o;
    SgShadowConfig const& c = gShadow.cfg;
    o.mapSize = c.mapSize;
    o.shadowCascades = uint8_t(c.cascades);
    if (c.shadowFar > 0) o.shadowFar = c.shadowFar;
    if (c.nearHint > 0) o.shadowNearHint = c.nearHint;
    if (c.farHint > 0) o.shadowFarHint = c.farHint;
    if (c.constantBias > 0) o.constantBias = c.constantBias;
    if (c.normalBias > 0) o.normalBias = c.normalBias;
    for (int i = 0; i < 3; i++) if (c.splits[i] > 0) o.cascadeSplitPositions[i] = c.splits[i];
    o.stable = (c.flags & SG_SHADOW_STABLE) != 0;
    o.lispsm = (c.flags & SG_SHADOW_NO_LISPSM) == 0;
    lm.setShadowOptions(li, o);
}

/* SHADOW_CONFIG: the switch and the shadow map's settings (run time: on, off and back as often as the caller likes) */
int opShadowConfig(const uint8_t* p, uint32_t size) {
    SgShadowConfig c; if (size != sizeof c) return fail(SG_E_RECORD, 0, "SHADOW_CONFIG: size %u", size); memcpy(&c, p, sizeof c);
    const bool on = (c.flags & SG_SHADOW_ON) != 0;
    if (on) {
        if (c.mapSize < 8 || c.mapSize > 4096 || (c.mapSize & (c.mapSize - 1))) return fail(SG_E_VALUE, c.mapSize, "SHADOW_CONFIG: mapSize %u (a power of two, 8..4096)", c.mapSize);
        if (c.cascades < 1 || c.cascades > 4) return fail(SG_E_VALUE, c.cascades, "SHADOW_CONFIG: cascades %u (1..4)", c.cascades);
        if (!(c.shadowFar >= 0) || !(c.constantBias >= 0) || !(c.normalBias >= 0)) return fail(SG_E_VALUE, 0, "SHADOW_CONFIG: negative distance or bias");
        for (int i = 0; i < 3; i++) if (!(c.splits[i] >= 0 && c.splits[i] < 1)) return fail(SG_E_VALUE, 0, "SHADOW_CONFIG: split %d (0 = Filament's, else 0..1)", i);
        gShadow.cfg = c;
        if (!gShadow.made) {
            gShadow.sun = EntityManager::get().create();
            LightManager::Builder(LightManager::Type::DIRECTIONAL).color({ 1, 1, 1 }).intensity(100000.0f)
                .direction({ gShadow.dir[0], gShadow.dir[1], gShadow.dir[2] }).castShadows(true).build(*C->engine, gShadow.sun);
            gShadow.made = true;
        }
        shadowApplyOptions();
    }
    if (on != gShadow.on) {
        if (on) C->scene->addEntity(gShadow.sun); else C->scene->remove(gShadow.sun);
        C->view->setShadowingEnabled(on);
        C->view->setShadowType(View::ShadowType::PCF);
        gShadow.on = on; gShadow.toggles++;
    }
    return SG_OK;
}

/* the receive rule: a shadow-multiplier material's drawables receive, everyone else's keep what they were made with */
bool shadowCasterMaterial(Mi const& mi);
void shadowOnSetMi(Drawable& d, Mi& mi) {
    if (d.casts) { auto& rm = C->engine->getRenderableManager(); const auto ri = rm.getInstance(d.e); const bool on = shadowCasterMaterial(mi); if (rm.isShadowCaster(ri) != on) { rm.setCastShadows(ri, on); partsShadows(d); } }
    Mat* m = C->materials.get(mi.material);
    if (m && m->m->hasShadowMultiplier()) { auto& rm = C->engine->getRenderableManager(); rm.setReceiveShadows(rm.getInstance(d.e), true); partsShadows(d); }
}
bool shadowReceiverMaterial(Mi const& mi) { Mat* m = C->materials.get(mi.material); return m && m->m->hasShadowMultiplier(); }
/* What is see-through throws no shadow, whatever its drawable asks: a light's glow or a pane would darken the ground as
   if it were solid, and a glow drawn as a point has its size in the picture's pixels, which in the shadow map are metres
   (the plane's lamps threw round shadows 50 m wide, on and off with its strobes: #1070) */
bool shadowCasterMaterial(Mi const& mi) {
    Mat* m = C->materials.get(mi.material); if (!m) return true;
    const BlendingMode b = m->m->getBlendingMode(); return b == BlendingMode::OPAQUE || b == BlendingMode::MASKED;
}

/* DRAW_SHADOWS: u32 count + count x { drawable, flags (SG_D_CAST_SHADOWS) }: who casts, at run time */
int opDrawShadows(const uint8_t* p, uint32_t size) {
    uint32_t n; if (!readAt(p, size, n) || size != 4 + 8ull * n) return fail(SG_E_RECORD, 0, "DRAW_SHADOWS: size");
    auto& rm = C->engine->getRenderableManager();
    int bad = 0;
    for (uint32_t i = 0; i < n; i++) {
        uint32_t e[2]; memcpy(e, p + 4 + 8 * i, 8);
        Drawable* d = C->drawables.get(e[0]);
        if (!d) { bad = fail(SG_E_DEAD, e[0], "DRAW_SHADOWS[%u]: drawable %u not live", i, e[0]); continue; }
        if (e[1] & ~uint32_t(SG_D_CAST_SHADOWS)) { bad = fail(SG_E_VALUE, e[0], "DRAW_SHADOWS[%u]: flags 0x%x (SG_D_CAST_SHADOWS only)", i, e[1]); continue; }
        d->casts = (e[1] & SG_D_CAST_SHADOWS) != 0; { const Mi* w = C->mis.get(d->mi); rm.setCastShadows(rm.getInstance(d->e), d->casts && (!w || shadowCasterMaterial(*w))); } partsShadows(*d); /* (and its parts' and cull runs', drawbox.inl) */
    }
    return bad;
}

/* before each frame: the light's direction from slot 0 (towards the sun), only while on and only when it moved */
void shadowBeforeFrame() {
    if (!gShadow.on) return;
    float const* s = c2SunSlot();
    float l = std::sqrt(s[0] * s[0] + s[1] * s[1] + s[2] * s[2]);
    if (!(l > 1e-6f)) return;
    float d[3] = { -s[0] / l, -s[1] / l, -s[2] / l };
    if (d[0] == gShadow.dir[0] && d[1] == gShadow.dir[1] && d[2] == gShadow.dir[2]) return;
    memcpy(gShadow.dir, d, sizeof d);
    auto& lm = C->engine->getLightManager();
    lm.setDirection(lm.getInstance(gShadow.sun), { d[0], d[1], d[2] });
}

/* the stats' shadow figures: on, map bytes (Filament's PCF maps are DEPTH16 on this backend: an estimate, 2 bytes a
   texel, per cascade), and the casters and their triangles submitted this frame (the core's count before Filament's
   own shadow culling) */
void shadowStats(SgStats& s, uint32_t casters, uint32_t casterTris) {
    s.shadowOn = gShadow.on ? 1 : 0;
    s.shadowMapBytes = gShadow.on ? gShadow.cfg.mapSize * gShadow.cfg.mapSize * 2u * gShadow.cfg.cascades : 0;
    s.shadowCasters = casters; s.shadowCasterTriangles = casterTris;
}

void shadowTeardown(Engine* e) {
    if (gShadow.made) { C->scene->remove(gShadow.sun); e->getLightManager().destroy(gShadow.sun); EntityManager::get().destroy(gShadow.sun); }
    gShadow = ShadowState{};
}
