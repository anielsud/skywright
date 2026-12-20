/* citylod.inl (#642, draw-side CPU): LOD_*, the city's distance levels decided by the core. Included by core.cpp inside
   its anonymous namespace, after occlusion.inl.

   What it replaces: src/realCity.js update's per-move loop over the tall groups (Classic still runs it: realCity.js
   levels): each group's height level by its distance (its own far mesh's draw range), whether its cells draw near, far
   one by one (their facing sectors only, farRange) or in the group's far set, the near cells' roof-furniture indices,
   the roof furniture's visibility and far level (furnLod), the far city's classes (tallFrom). Here the same tests run
   in C++ on data sent once per group, cell and furniture kind (again when the far copies arrive), with the same gate:
   worked out again only once the camera has moved visMove m (or the group count or the shadows changed, or the caller
   forces it). The answer is pulled by the caller, synchronously (sg_city_lod), because the game reads some of it
   back at once (the far sets it builds, the skyline's levels, the far city): only what changed since the core last
   answered comes back, so on a frame where nothing moved the answer is one word.

   Arithmetic: the same as the JavaScript's, in the same order, in doubles (V8's Math.hypot reproduced: lodHypot);
   atan2 / asin / fmod are fdlibm's in both (V8 ieee754, musl). tools/test/lod_parity.py checks it frame by frame. */

struct LodCell {
    double box[6] = {}; int32_t main = 0, all = 0, oE = 0; bool hasFar = false;
    int32_t off[SG_LOD_SECT + 1] = {}; double fcx = 0, fcz = 0, fr = 0;
    bool live = false;
    /* last answered (-1: never): far, near mesh shown, far mesh shown, near count, far start, far count */
    int8_t far = -1, mv = -1, fv = -1; int32_t mn = -1, fs = -1, fn = -1;
    bool farNow = false; /* this pass */
};
struct LodFurn { double bb[6] = {}; double cx = 0, cz = 0; int32_t group = -1; bool live = false; int8_t vis = -1, far = -1; bool farNow = false; };
struct LodGroup { double x = 0, z = 0; int32_t lv[4] = {}; bool live = false; std::vector<uint32_t> cells, furn; int8_t one = -1; };
struct LodState {
    uint32_t nl = 0; bool farSet = true; double levelD[4] = {}, furnD = 0, farD = 0, groupR = 0, furnFar = 0, visMove = 0;
    bool haveAt = false; double ax = 0, ay = 0, az = 0; uint32_t an = 0, ash = 0;
    std::vector<LodGroup> groups; std::vector<LodCell> cells; std::vector<LodFurn> furn;
    std::vector<int32_t> out, cellOut, furnOut;
};
LodState* gLod = nullptr;
LodState& lod() { if (!gLod) gLod = new LodState(); return *gLod; }
void lodTeardown() { delete gLod; gLod = nullptr; }

/* V8's Math.hypot (builtins/math.tq MathHypot): the largest magnitude first, then a Kahan sum of the squares of the
   arguments over it, times it */
double lodHypot(double a, double b) {
    const double x = std::fabs(a), y = std::fabs(b);
    if (std::isinf(x) || std::isinf(y)) return INFINITY;
    if (std::isnan(x) || std::isnan(y)) return NAN;
    double max = 0; if (x > max) max = x; if (y > max) max = y;
    if (max == 0) return 0;
    double sum = 0, comp = 0;
    for (double v : { x, y }) { const double n = v / max, summand = n * n - comp, pre = sum + summand; comp = (pre - sum) - summand; sum = pre; }
    return std::sqrt(sum) * max;
}
inline double lodMax3(double a, double b, double c) { double m = a; if (b > m) m = b; if (c > m) m = c; return m; }

int opLodConfig(const uint8_t* p, uint32_t size) {
    SgLodConfig h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "LOD_CONFIG: size %u (want %u)", size, (unsigned)sizeof h); memcpy(&h, p, sizeof h);
    if (h.flags & ~(SG_LOD_FAR_SET | SG_LOD_RESET)) return fail(SG_E_VALUE, 0, "LOD_CONFIG: flags 0x%x", h.flags);
    if (h.levels < 1 || h.levels > 4) return fail(SG_E_VALUE, 0, "LOD_CONFIG: levels %u (1..4)", h.levels);
    const double* v[] = { &h.levelD[0], &h.levelD[1], &h.levelD[2], &h.levelD[3], &h.furnD, &h.farD, &h.groupR, &h.furnFar, &h.visMove };
    for (const double* x : v) if (!std::isfinite(*x)) return fail(SG_E_VALUE, 0, "LOD_CONFIG: a distance not finite");
    LodState& L = lod();
    if (h.flags & SG_LOD_RESET) { L.groups.clear(); L.cells.clear(); L.furn.clear(); L.haveAt = false; }
    L.nl = h.levels; L.farSet = (h.flags & SG_LOD_FAR_SET) != 0; memcpy(L.levelD, h.levelD, sizeof L.levelD);
    L.furnD = h.furnD; L.farD = h.farD; L.groupR = h.groupR; L.furnFar = h.furnFar; L.visMove = h.visMove;
    return SG_OK;
}

constexpr uint32_t LOD_MAX_ID = 1u << 22;

/* SgLodGroup + u32 cells[nCells] + u32 furn[nFurn]: a group, its cells and roof furniture in its order (replaced) */
int opLodGroup(const uint8_t* p, uint32_t size) {
    SgLodGroup h; if (!readAt(p, size, h)) return fail(SG_E_RECORD, 0, "LOD_GROUP: short record");
    if (size != sizeof h + 4ull * (uint64_t(h.nCells) + h.nFurn)) return fail(SG_E_RECORD, h.group, "LOD_GROUP: size %u for %u cells, %u furniture", size, h.nCells, h.nFurn);
    if (h.group >= LOD_MAX_ID) return fail(SG_E_VALUE, h.group, "LOD_GROUP: id over 2^22");
    if (!std::isfinite(h.x) || !std::isfinite(h.z)) return fail(SG_E_VALUE, h.group, "LOD_GROUP: centre not finite");
    LodState& L = lod();
    const uint8_t* q = p + sizeof h;
    for (uint32_t i = 0; i < h.nCells + h.nFurn; i++) { uint32_t id; memcpy(&id, q + 4 * i, 4); if (id >= LOD_MAX_ID) return fail(SG_E_VALUE, h.group, "LOD_GROUP: member %u id over 2^22", i); }
    if (L.groups.size() <= h.group) L.groups.resize(h.group + 1);
    LodGroup& g = L.groups[h.group];
    g.live = true; g.x = h.x; g.z = h.z; memcpy(g.lv, h.lv, sizeof g.lv);
    g.cells.assign(h.nCells, 0); g.furn.assign(h.nFurn, 0);
    for (uint32_t i = 0; i < h.nCells; i++) memcpy(&g.cells[i], q + 4 * i, 4);
    for (uint32_t i = 0; i < h.nFurn; i++) memcpy(&g.furn[i], q + 4 * (h.nCells + i), 4);
    for (uint32_t id : g.cells) { if (L.cells.size() <= id) L.cells.resize(id + 1); }
    for (uint32_t id : g.furn) { if (L.furn.size() <= id) L.furn.resize(id + 1); L.furn[id].group = int32_t(h.group); }
    g.one = -1;
    return SG_OK;
}

int opLodCell(const uint8_t* p, uint32_t size) {
    SgLodCell h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "LOD_CELL: size %u (want %u)", size, (unsigned)sizeof h); memcpy(&h, p, sizeof h);
    if (h.cell >= LOD_MAX_ID) return fail(SG_E_VALUE, h.cell, "LOD_CELL: id over 2^22");
    if (h.flags & ~SG_LOD_HAS_FAR) return fail(SG_E_VALUE, h.cell, "LOD_CELL: flags 0x%x", h.flags);
    for (int k = 0; k < 6; k++) if (!std::isfinite(h.box[k])) return fail(SG_E_VALUE, h.cell, "LOD_CELL: box not finite");
    if (!std::isfinite(h.fcx) || !std::isfinite(h.fcz) || !std::isfinite(h.fr)) return fail(SG_E_VALUE, h.cell, "LOD_CELL: far centre not finite");
    if (h.main < 0 || h.all < 0 || h.oE < 0) return fail(SG_E_VALUE, h.cell, "LOD_CELL: negative count");
    LodState& L = lod();
    if (L.cells.size() <= h.cell) L.cells.resize(h.cell + 1);
    LodCell& c = L.cells[h.cell];
    c = LodCell(); /* (what it last answered forgotten: its records may be new, so everything is answered again) */
    c.live = true; memcpy(c.box, h.box, sizeof c.box); c.main = h.main; c.all = h.all; c.oE = h.oE; c.hasFar = (h.flags & SG_LOD_HAS_FAR) != 0;
    memcpy(c.off, h.off, sizeof c.off); c.fcx = h.fcx; c.fcz = h.fcz; c.fr = h.fr;
    return SG_OK;
}

int opLodFurn(const uint8_t* p, uint32_t size) {
    SgLodFurn h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "LOD_FURN: size %u (want %u)", size, (unsigned)sizeof h); memcpy(&h, p, sizeof h);
    if (h.furn >= LOD_MAX_ID) return fail(SG_E_VALUE, h.furn, "LOD_FURN: id over 2^22");
    for (int k = 0; k < 6; k++) if (!std::isfinite(h.bb[k])) return fail(SG_E_VALUE, h.furn, "LOD_FURN: box not finite");
    if (!std::isfinite(h.cx) || !std::isfinite(h.cz)) return fail(SG_E_VALUE, h.furn, "LOD_FURN: centre not finite");
    LodState& L = lod();
    if (L.furn.size() <= h.furn) L.furn.resize(h.furn + 1);
    LodFurn& f = L.furn[h.furn];
    f = LodFurn(); f.live = true; memcpy(f.bb, h.bb, sizeof f.bb); f.cx = h.cx; f.cz = h.cz; f.group = h.group;
    return SG_OK;
}

/* u32 count + u32 furn[count]: roof furniture gone (a low tile's) */
int opLodDrop(const uint8_t* p, uint32_t size) {
    uint32_t n; if (!readAt(p, size, n) || size != 4 + 4ull * n) return fail(SG_E_RECORD, 0, "LOD_DROP: size");
    LodState& L = lod();
    for (uint32_t i = 0; i < n; i++) { uint32_t id; memcpy(&id, p + 4 + 4 * i, 4); if (id < L.furn.size()) L.furn[id] = LodFurn(); }
    return SG_OK;
}

/* a far cell's draw range (realCity.js farRange) for the camera at (x, z): the sectors facing wholly away from it left out.
   Its index has no second run (realCity.js farCellCore, #642 facade lean finish): a range round past S15 is all of it,
   any other runs on to the end */
void lodFarRange(const LodCell& c, double x, double z, bool all, int32_t& s, int32_t& n) {
    const int K = SG_LOD_SECT; const int32_t* o = c.off; const int64_t oE = c.oE;
    const double dx = x - c.fcx, dz = z - c.fcz, D = lodHypot(dx, dz);
    if (all || D <= c.fr * 1.01) { s = 0; n = c.oE; return; }
    const double th = std::atan2(dz, dx), lim = M_PI / 2 + std::asin(c.fr / D), sw = (2 * M_PI) / K;
    uint32_t cull = 0;
    for (int j = 0; j < K; j++) { const double d = std::fabs(std::fmod(std::fmod(th - (j + 0.5) * sw, 2 * M_PI) + 3 * M_PI, 2 * M_PI) - M_PI) - sw / 2; if (d > lim) cull |= 1u << j; }
    if (!cull) { s = 0; n = c.oE; return; }
    int a = 0; while (!((cull >> ((a + K - 1) % K)) & 1) || ((cull >> a) & 1)) a++;
    int w = 0; while (w < K && !((cull >> ((a + w) % K)) & 1)) w++;
    int64_t S, E;
    if (a + w > K) { S = 0; E = oE; }
    else { S = o[a]; E = oE; }
    s = int32_t(S); n = int32_t(E - S);
}

/* the furniture's far level (realCity.js furnLod) */
bool lodFurnFar(const LodState& L, const LodFurn& f, double x, double y, double z) {
    const double* b = f.bb; const double X = x - f.cx, Z = z - f.cz;
    const double dx = lodMax3(b[0] - X, 0, X - b[3]), dy = lodMax3(b[1] - y, 0, y - b[4]), dz = lodMax3(b[2] - Z, 0, Z - b[5]);
    return dx * dx + dy * dy + dz * dz > L.furnFar * L.furnFar;
}

/* the decision (realCity.js levels' per-move pass). Answer (int32): [moved, groups, cells, furniture], then per group
   in id order [id, flags SG_LOD_G_*, n (its own far mesh's count), ff (the far city's class)], per cell answered
   [id, flags SG_LOD_C_*, near count, far start, far count], per furniture answered [id, flags SG_LOD_F_*] */
int32_t cityLod(double x, double y, double z, uint32_t groups, uint32_t shadows, uint32_t force) {
    LodState& L = lod(); auto& out = L.out; out.clear();
    const bool moved = force || !L.haveAt || L.an != groups || L.ash != shadows || (x - L.ax) * (x - L.ax) + (y - L.ay) * (y - L.ay) + (z - L.az) * (z - L.az) > L.visMove * L.visMove;
    out.push_back(moved ? 1 : 0);
    if (!moved || !L.nl) { out.resize(4, 0); return (int32_t)out.size(); }
    L.haveAt = true; L.ax = x; L.ay = y; L.az = z; L.an = groups; L.ash = shadows;
    out.resize(4, 0);
    auto& CO = L.cellOut; auto& FO = L.furnOut; CO.clear(); FO.clear();
    const uint32_t nl = L.nl; const double farD2 = L.farD * L.farD;
    int32_t ng = 0;
    for (uint32_t gid = 0; gid < L.groups.size(); gid++) {
        LodGroup& g = L.groups[gid]; if (!g.live) continue;
        const double d = lodHypot(g.x - x, g.z - z) - L.groupR; const bool near = d <= L.levelD[nl - 1], sh = shadows && d < 2500;
        int fs = 0; bool maskChanged = false;
        for (uint32_t id : g.cells) {
            LodCell& c = L.cells[id]; if (!c.live) { c.farNow = false; continue; }
            bool far = false;
            if (near && c.hasFar) {
                const double* B = c.box; const double bx = lodMax3(B[0] - x, 0, x - B[3]), by = lodMax3(B[1] - y, 0, y - B[4]), bz = lodMax3(B[2] - z, 0, z - B[5]);
                far = bx * bx + by * by + bz * bz > farD2;
            }
            c.farNow = far; if (far) fs++;
            if (c.far != (far ? 1 : 0)) maskChanged = true;
        }
        const bool one = L.farSet && fs >= 2;
        if (g.one != (one ? 1 : 0)) { maskChanged = true; g.one = one ? 1 : 0; }
        for (uint32_t id : g.cells) {
            LodCell& c = L.cells[id]; if (!c.live) continue;
            const bool far = c.farNow; int8_t mv, fv = c.fv; int32_t mn = c.mn, fsN = c.fs, fn = c.fn; uint32_t fl = 0;
            if (!near) { mv = 0; if (c.hasFar) fv = 0; }
            else {
                mv = far ? 0 : 1; if (c.hasFar) fv = (far && !one) ? 1 : 0;
                if (far) { if (!one) { lodFarRange(c, x, z, sh, fsN, fn); fl |= SG_LOD_C_FAR_RANGE; } }
                else { mn = d > L.furnD ? c.main : c.all; fl |= SG_LOD_C_NEAR_RANGE; }
            }
            const bool changed = c.far != (far ? 1 : 0) || c.mv != mv || c.fv != fv || ((fl & SG_LOD_C_NEAR_RANGE) && mn != c.mn) || ((fl & SG_LOD_C_FAR_RANGE) && (fsN != c.fs || fn != c.fn));
            if (!changed) continue;
            c.far = far ? 1 : 0; c.mv = mv; c.fv = fv; if (fl & SG_LOD_C_NEAR_RANGE) c.mn = mn; if (fl & SG_LOD_C_FAR_RANGE) { c.fs = fsN; c.fn = fn; }
            fl |= (far ? SG_LOD_C_FAR : 0) | (mv ? SG_LOD_C_NEAR_SHOWN : 0) | (fv == 1 ? SG_LOD_C_FAR_SHOWN : 0) | (c.hasFar ? SG_LOD_C_HAS_FAR : 0);
            CO.insert(CO.end(), { int32_t(id), int32_t(fl), mn, fsN, fn });
        }
        const bool fon = near && d <= L.furnD;
        for (uint32_t id : g.furn) {
            LodFurn& f = L.furn[id]; if (!f.live) continue;
            int8_t far = f.far; if (fon) far = lodFurnFar(L, f, x, y, z) ? 1 : 0;
            if (f.vis == (fon ? 1 : 0) && f.far == far) continue;
            f.vis = fon ? 1 : 0; f.far = far;
            FO.insert(FO.end(), { int32_t(id), int32_t(SG_LOD_F_SET_SHOWN | (fon ? SG_LOD_F_SHOWN : 0) | (far == 1 ? SG_LOD_F_FAR : 0)) });
        }
        const int32_t ff = near ? 1 : d > L.levelD[0] ? 4 : d > L.levelD[1] ? 3 : 2;
        int32_t n = 0; if (!near) for (uint32_t k = 0; k < nl; k++) if (d > L.levelD[nl - 1 - k]) n = g.lv[nl - 1 - k];
        const uint32_t gf = (near ? SG_LOD_G_NEAR : 0) | (one ? SG_LOD_G_ONE : 0) | (fon ? SG_LOD_G_FURN : 0) | (sh ? SG_LOD_G_SHADOW : 0) | (maskChanged ? SG_LOD_G_FAR_CHANGED : 0);
        out.insert(out.end(), { int32_t(gid), int32_t(gf), n, ff }); ng++;
    }
    /* a low tile's roof furniture (no group): its far level, every move */
    for (uint32_t id = 0; id < L.furn.size(); id++) {
        LodFurn& f = L.furn[id]; if (!f.live || f.group >= 0) continue;
        const int8_t far = lodFurnFar(L, f, x, y, z) ? 1 : 0; if (f.far == far) continue;
        f.far = far; FO.insert(FO.end(), { int32_t(id), int32_t(far ? SG_LOD_F_FAR : 0) });
    }
    out[1] = ng; out[2] = int32_t(CO.size() / 5); out[3] = int32_t(FO.size() / 2);
    out.insert(out.end(), CO.begin(), CO.end()); out.insert(out.end(), FO.begin(), FO.end());
    return (int32_t)out.size();
}
