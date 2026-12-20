/* occlusion.inl (#642, draw-side CPU): the city's occlusion culling in the core. Included by core.cpp inside its
   anonymous namespace, after drawbox.inl.

   What it replaces: src/realCity.js occlude() with src/occlusion.js's OcclusionBuffer, run by main.js in JavaScript
   every page frame (~4 ms a frame at 4x CPU throttle, NYC Low: 16% of the page's samples). Classic still runs that;
   in New mode the same algorithm runs here, every drawn frame, from view 1's camera and data the buildings layer
   sends once (and again only when it changes):
     OCC_CONFIG  the switch (on below OCC.h m over the ground: the caller's one test a frame), OCC.r, OCC.max,
                 OCC.corners, the city's tile grid (tile size, x0, z0)
     OCC_BOXES   a drawable's occluders: boxes inscribed in its buildings (cityBuild.js occluder), each with its tile
                 and its place in that tile's lists (the order realCity.js visits them in), its building's box (the
                 camera inside it: skipped) and its damage key
     OCC_DRAW    a drawable's bounds to test: world boxes (occlusion.js worldBounds: binBounds' columns)
     OCC_LIVE    which drawables the build side shows (an occluder counts only while its own drawable is shown by the
                 build side: realCity.js `o.m.visible`, before the layer's sub-layer switches)
     OCC_DEAD    damage keys whose buildings are damaged (destruction.js states: their occluders no longer count)
   The arithmetic is occlusion.js's, line for line, in the same precision (f64 where it uses doubles, f32 where it
   keeps Float32Arrays: the depth buffer, the corner depths, the rays), the candidates in the same order (sorted by
   a / d^2, ties in its tile-by-tile visiting order), the camera's view matrix three's Matrix4.invert of the model
   matrix CAMERA sent: the same frames give the same occluded set (tools/test/occlusion_parity.py checks it).

   An occluded drawable is treated exactly as a culled one (applyLayerMask: out of the scene, not counted), its
   VISIBILITY state kept: shown() = visible && !culled && !occluded. Only drawables shown and inside the frustum this
   frame are tested (JavaScript tested every build-side-visible one; a culled one is not drawn either way). */

struct OccBox {
    double x, y, z, ux, uz, hl, hw, hh, r, a, b[7];
    int32_t ti, tj; uint32_t ord, dk, owner;
    double s;
};
struct OccState {
    bool on = false; uint32_t max = 64, corners = 40000; double R = 1000, tile = 1, x0 = 0, z0 = 0;
    std::vector<OccBox> boxes; std::vector<uint32_t> freeBoxes;                  /* every occluder (free list) */
    std::unordered_map<uint64_t, std::vector<uint32_t>> tiles;                   /* tile (i, j) -> occluders */
    std::unordered_map<uint32_t, std::vector<uint32_t>> owned;                   /* drawable -> its occluders */
    std::vector<uint32_t> tested;                                                /* drawables with bounds (dense) */
    std::vector<std::vector<double>> bounds;                                     /* by drawable id */
    std::vector<uint8_t> dead;                                                   /* by damage key */
    std::vector<uint32_t> cand;
    /* the depth buffer (occlusion.js OcclusionBuffer) */
    static constexpr int BW = 128, BH = 64;
    float depth[BW * BH], E[(BW + 1) * (BH + 1)], rx[BW + 1], ry[BH + 1];
    double V[16], P[16], near = 0.1, v[24];
    uint32_t sOccluders = 0, sCorners = 0, sPixels = 0, sTested = 0, sHidden = 0, sCands = 0;
    std::vector<uint32_t> last;                                                  /* last frame's tested ids | SG_VISIBLE if hidden */
};
OccState* gOcc = nullptr;
OccState& occ() { if (!gOcc) gOcc = new OccState(); return *gOcc; }

inline uint64_t occTileKey(int32_t i, int32_t j) { return (uint64_t(uint32_t(i)) << 32) | uint32_t(j); }

void occDropOwned(OccState& O, uint32_t owner) {
    auto it = O.owned.find(owner); if (it == O.owned.end()) return;
    for (uint32_t k : it->second) {
        OccBox& b = O.boxes[k];
        auto t = O.tiles.find(occTileKey(b.ti, b.tj));
        if (t != O.tiles.end()) { auto& L = t->second; for (size_t q = 0; q < L.size(); q++) if (L[q] == k) { L[q] = L.back(); L.pop_back(); break; } if (L.empty()) O.tiles.erase(t); }
        b.owner = 0; O.freeBoxes.push_back(k);
    }
    O.owned.erase(it);
}
/* a drawable destroyed: its occluders and its bounds go with it */
void occOnDestroy(uint32_t id, Drawable& d) {
    if (!gOcc) return;
    OccState& O = *gOcc;
    occDropOwned(O, id);
    if (d.occTested) {
        uint32_t last = O.tested.back(); O.tested[d.occIndex] = last; C->drawables.v[last].occIndex = d.occIndex; O.tested.pop_back();
        if (id < O.bounds.size()) std::vector<double>().swap(O.bounds[id]);
    }
    d.occTested = false; d.occLive = false; d.occluded = false;
}

int opOccConfig(const uint8_t* p, uint32_t size) {
    SgOccConfig h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "OCC_CONFIG: size %u (want %u)", size, (unsigned)sizeof h); memcpy(&h, p, sizeof h);
    if (h.flags & ~SG_OCC_ON) return fail(SG_E_VALUE, 0, "OCC_CONFIG: flags 0x%x", h.flags);
    if (!(h.tile > 0) || !std::isfinite(h.tile) || !std::isfinite(h.x0) || !std::isfinite(h.z0) || !(h.r >= 0) || !std::isfinite(h.r)) return fail(SG_E_VALUE, 0, "OCC_CONFIG: tile, x0, z0 or r not finite (or tile <= 0, r < 0)");
    OccState& O = occ();
    O.on = (h.flags & SG_OCC_ON) != 0; O.max = h.max; O.corners = h.corners; O.R = h.r; O.tile = h.tile; O.x0 = h.x0; O.z0 = h.z0;
    return SG_OK;
}

int opOccBoxes(const uint8_t* p, uint32_t size) {
    uint32_t hd[2]; if (size < 8) return fail(SG_E_RECORD, 0, "OCC_BOXES: size"); memcpy(hd, p, 8);
    if (size != 8 + uint64_t(hd[1]) * sizeof(SgOccluder)) return fail(SG_E_RECORD, hd[0], "OCC_BOXES: size %u for %u occluders", size, hd[1]);
    Drawable* d = C->drawables.get(hd[0]);
    if (!d) return fail(SG_E_DEAD, hd[0], "OCC_BOXES: drawable %u not live", hd[0]);
    OccState& O = occ();
    occDropOwned(O, hd[0]);
    if (!hd[1]) return SG_OK;
    auto& own = O.owned[hd[0]];
    for (uint32_t i = 0; i < hd[1]; i++) {
        SgOccluder s; memcpy(&s, p + 8 + i * sizeof s, sizeof s);
        bool ok = true; for (double x : { s.c[0], s.c[1], s.c[2], s.ux, s.uz, s.hl, s.hw, s.hh, s.r, s.a }) ok = ok && std::isfinite(x);
        if (!ok) return fail(SG_E_VALUE, hd[0], "OCC_BOXES[%u]: not finite", i);
        uint32_t k; if (!O.freeBoxes.empty()) { k = O.freeBoxes.back(); O.freeBoxes.pop_back(); } else { k = (uint32_t)O.boxes.size(); O.boxes.emplace_back(); }
        OccBox& b = O.boxes[k];
        b.x = s.c[0]; b.y = s.c[1]; b.z = s.c[2]; b.ux = s.ux; b.uz = s.uz; b.hl = s.hl; b.hw = s.hw; b.hh = s.hh; b.r = s.r; b.a = s.a;
        memcpy(b.b, s.b, sizeof b.b); b.ti = s.ti; b.tj = s.tj; b.ord = s.ord; b.dk = s.dk; b.owner = hd[0]; b.s = 0;
        O.tiles[occTileKey(b.ti, b.tj)].push_back(k); own.push_back(k);
    }
    return SG_OK;
}

int opOccDraw(const uint8_t* p, uint32_t size) {
    uint32_t hd[2]; if (size < 8) return fail(SG_E_RECORD, 0, "OCC_DRAW: size"); memcpy(hd, p, 8);
    if (size != 8 + uint64_t(hd[1]) * 48) return fail(SG_E_RECORD, hd[0], "OCC_DRAW: size %u for %u boxes", size, hd[1]);
    Drawable* d = C->drawables.get(hd[0]);
    if (!d) return fail(SG_E_DEAD, hd[0], "OCC_DRAW: drawable %u not live", hd[0]);
    OccState& O = occ();
    std::vector<double> L(size_t(hd[1]) * 6); if (hd[1]) memcpy(L.data(), p + 8, L.size() * 8);
    for (double x : L) if (!std::isfinite(x)) return fail(SG_E_VALUE, hd[0], "OCC_DRAW: a box not finite");
    if (O.bounds.size() <= hd[0]) O.bounds.resize(hd[0] + 1);
    O.bounds[hd[0]] = std::move(L);
    if (!d->occTested) { d->occTested = true; d->occIndex = (uint32_t)O.tested.size(); O.tested.push_back(hd[0]); }
    return SG_OK;
}

int opOccLive(const uint8_t* p, uint32_t size) {
    uint32_t n; if (!readAt(p, size, n) || size != 4 + 4ull * n) return fail(SG_E_RECORD, 0, "OCC_LIVE: size");
    int bad = 0;
    for (uint32_t i = 0; i < n; i++) {
        uint32_t v; memcpy(&v, p + 4 + 4 * i, 4); uint32_t id = v & ~SG_VISIBLE;
        Drawable* d = C->drawables.get(id);
        if (!d) { bad = fail(SG_E_DEAD, id, "OCC_LIVE[%u]: drawable %u not live", i, id); continue; }
        d->occLive = (v & SG_VISIBLE) != 0;
    }
    return bad;
}

int opOccDead(const uint8_t* p, uint32_t size, uint16_t flags) {
    uint32_t n; if (!readAt(p, size, n) || size != 4 + 4ull * n) return fail(SG_E_RECORD, 0, "OCC_DEAD: size");
    if (flags & ~SG_OCC_DEAD_RESET) return fail(SG_E_VALUE, 0, "OCC_DEAD: flags 0x%x", flags);
    OccState& O = occ();
    if (flags & SG_OCC_DEAD_RESET) std::fill(O.dead.begin(), O.dead.end(), 0);
    for (uint32_t i = 0; i < n; i++) {
        uint32_t v; memcpy(&v, p + 4 + 4 * i, 4); uint32_t k = v & ~SG_VISIBLE;
        if (k > (1u << 24)) return fail(SG_E_VALUE, 0, "OCC_DEAD[%u]: key %u over 2^24", i, k);
        if (O.dead.size() <= k) O.dead.resize(k + 1, 0);
        O.dead[k] = (v & SG_VISIBLE) ? 1 : 0;
    }
    return SG_OK;
}

/* ---- occlusion.js OcclusionBuffer, ported ---- */
const int OCC_EDGES[12][2] = { {0, 1}, {2, 3}, {4, 5}, {6, 7}, {0, 2}, {1, 3}, {4, 6}, {5, 7}, {0, 4}, {1, 5}, {2, 6}, {3, 7} };

/* three.js r170 Matrix4.invert, as written there (the camera's matrixWorldInverse) */
void occInvert(const double* t, double* o) {
    const double e = t[0], n = t[1], i = t[2], r = t[3], s = t[4], a = t[5], O = t[6], l = t[7], c = t[8], h = t[9], u = t[10], d = t[11], p = t[12], m = t[13], f = t[14], g = t[15];
    const double v = h * f * l - m * u * l + m * O * d - a * f * d - h * O * g + a * u * g, _ = p * u * l - c * f * l - p * O * d + s * f * d + c * O * g - s * u * g,
                 x = c * m * l - p * h * l + p * a * d - s * m * d - c * a * g + s * h * g, y = p * h * O - c * m * O - p * a * u + s * m * u + c * a * f - s * h * f;
    const double M = e * v + n * _ + i * x + r * y;
    if (M == 0) { for (int k = 0; k < 16; k++) o[k] = 0; return; }
    const double S = 1 / M;
    o[0] = v * S; o[1] = (m * u * r - h * f * r - m * i * d + n * f * d + h * i * g - n * u * g) * S; o[2] = (a * f * r - m * O * r + m * i * l - n * f * l - a * i * g + n * O * g) * S; o[3] = (h * O * r - a * u * r - h * i * l + n * u * l + a * i * d - n * O * d) * S;
    o[4] = _ * S; o[5] = (c * f * r - p * u * r + p * i * d - e * f * d - c * i * g + e * u * g) * S; o[6] = (p * O * r - s * f * r - p * i * l + e * f * l + s * i * g - e * O * g) * S; o[7] = (s * u * r - c * O * r + c * i * l - e * u * l - s * i * d + e * O * d) * S;
    o[8] = x * S; o[9] = (p * h * r - c * m * r - p * n * d + e * m * d + c * n * g - e * h * g) * S; o[10] = (s * m * r - p * a * r + p * n * l - e * m * l - s * n * g + e * a * g) * S; o[11] = (c * a * r - s * h * r - c * n * l + e * h * l + s * n * d - e * a * d) * S;
    o[12] = y * S; o[13] = (c * m * i - p * h * i + p * n * u - e * m * u - c * n * f + e * h * f) * S; o[14] = (p * a * i - s * m * i - p * n * O + e * m * O + s * n * f - e * a * f) * S; o[15] = (s * h * i - c * a * i + c * n * O - e * h * O - s * n * u + e * a * u) * S;
}

void occBegin(OccState& B, const double* worldFromCamera, const double* proj, double near) {
    occInvert(worldFromCamera, B.V); memcpy(B.P, proj, 128); B.near = near;
    const double* P = B.P;
    for (int i = 0; i <= OccState::BW; i++) B.rx[i] = float((-1 + (2.0 * i) / OccState::BW + P[8]) / P[0]);
    for (int j = 0; j <= OccState::BH; j++) B.ry[j] = float((-1 + (2.0 * j) / OccState::BH + P[9]) / P[5]);
    std::fill(B.depth, B.depth + OccState::BW * OccState::BH, INFINITY);
    B.sOccluders = B.sCorners = B.sPixels = B.sTested = B.sHidden = 0;
}
/* the screen rectangle of the view-space points v[0..3n) (false: none in front of the near plane); clip: a box's
   corners, its edges cut at the near plane count too */
bool occRect(OccState& B, int n, bool clip, double r[4]) {
    const double* v = B.v; const double* P = B.P; const double zn = -B.near;
    double x0 = INFINITY, x1 = -INFINITY, y0 = INFINITY, y1 = -INFINITY; bool any = false;
    auto add = [&](double x, double y, double z) {
        const double w = -z, px = (((P[0] * x + P[8] * z) / w + 1) * OccState::BW) / 2, py = (((P[5] * y + P[9] * z) / w + 1) * OccState::BH) / 2;
        if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; any = true;
    };
    for (int k = 0; k < n; k++) if (v[k * 3 + 2] < zn) add(v[k * 3], v[k * 3 + 1], v[k * 3 + 2]);
    if (clip) for (const auto& E : OCC_EDGES) {
        const int a = E[0], b = E[1]; const double za = v[a * 3 + 2], zb = v[b * 3 + 2]; if ((za < zn) == (zb < zn)) continue;
        const double t = (zn - za) / (zb - za); add(v[a * 3] + (v[b * 3] - v[a * 3]) * t, v[a * 3 + 1] + (v[b * 3 + 1] - v[a * 3 + 1]) * t, zn);
    }
    r[0] = x0; r[1] = x1; r[2] = y0; r[3] = y1; return any;
}
/* an oriented box drawn into the depth buffer: the pixels it wrote */
uint32_t occBox(OccState& B, double x, double y, double z, double ux, double uz, double hl, double hw, double hh) {
    const double* V = B.V; double* v = B.v; const int BW = OccState::BW, BH = OccState::BH;
    const double cx = V[0] * x + V[4] * y + V[8] * z + V[12], cy = V[1] * x + V[5] * y + V[9] * z + V[13], cz = V[2] * x + V[6] * y + V[10] * z + V[14];
    const double ax[3] = { V[0] * ux + V[8] * uz, V[1] * ux + V[9] * uz, V[2] * ux + V[10] * uz }, bx[3] = { -V[0] * uz + V[8] * ux, -V[1] * uz + V[9] * ux, -V[2] * uz + V[10] * ux }, up[3] = { V[4], V[5], V[6] };
    const double cc[3] = { ax[0] * cx + ax[1] * cy + ax[2] * cz, bx[0] * cx + bx[1] * cy + bx[2] * cz, up[0] * cx + up[1] * cy + up[2] * cz };
    if (std::fabs(cc[0]) <= hl && std::fabs(cc[1]) <= hw && std::fabs(cc[2]) <= hh) return 0;
    int k = 0;
    for (int sx = -1; sx <= 1; sx += 2) for (int sy = -1; sy <= 1; sy += 2) for (int sz = -1; sz <= 1; sz += 2) {
        v[k++] = cx + ax[0] * hl * sx + bx[0] * hw * sz + up[0] * hh * sy; v[k++] = cy + ax[1] * hl * sx + bx[1] * hw * sz + up[1] * hh * sy; v[k++] = cz + ax[2] * hl * sx + bx[2] * hw * sz + up[2] * hh * sy;
    }
    double r[4]; if (!occRect(B, 8, true, r)) return 0;
    const int i0 = (int)std::max(0.0, std::ceil(r[0])), i1 = (int)std::min(double(BW), std::floor(r[1])), j0 = (int)std::max(0.0, std::ceil(r[2])), j1 = (int)std::min(double(BH), std::floor(r[3]));
    if (i1 <= i0 || j1 <= j0) return 0;
    float* E = B.E; const float* rx = B.rx; const float* ry = B.ry; const double near = B.near; const int W1 = BW + 1;
    const double a0x = ax[0], a0y = ax[1], a0z = ax[2], a1x = bx[0], a1y = bx[1], a1z = bx[2], a2x = up[0], a2y = up[1], a2z = up[2];
    const double c0 = cc[0], c1 = cc[1], c2 = cc[2];
    for (int j = j0; j <= j1; j++) {
        const double ryj = ry[j];
        for (int i = i0; i <= i1; i++) {
            const double dx = rx[i];
            double lo = -INFINITY, hi = INFINITY, d, p, q;
            d = a0x * dx + a0y * ryj - a0z; if (d > 1e-9 || d < -1e-9) { p = (c0 - hl) / d; q = (c0 + hl) / d; if (p > q) std::swap(p, q); if (p > lo) lo = p; if (q < hi) hi = q; } else if (std::fabs(c0) > hl) hi = -INFINITY;
            d = a1x * dx + a1y * ryj - a1z; if (d > 1e-9 || d < -1e-9) { p = (c1 - hw) / d; q = (c1 + hw) / d; if (p > q) std::swap(p, q); if (p > lo) lo = p; if (q < hi) hi = q; } else if (std::fabs(c1) > hw) hi = -INFINITY;
            d = a2x * dx + a2y * ryj - a2z; if (d > 1e-9 || d < -1e-9) { p = (c2 - hh) / d; q = (c2 + hh) / d; if (p > q) std::swap(p, q); if (p > lo) lo = p; if (q < hi) hi = q; } else if (std::fabs(c2) > hh) hi = -INFINITY;
            E[j * W1 + i] = lo <= hi && lo >= near ? float(lo) : INFINITY;
        }
    }
    float* D = B.depth; uint32_t n = 0;
    for (int j = j0; j < j1; j++) for (int i = i0; i < i1; i++) {
        const int e = j * W1 + i; const float m = std::max({ E[e], E[e + 1], E[e + W1], E[e + W1 + 1] });
        if (m < D[j * BW + i]) { D[j * BW + i] = m; n++; }
    }
    B.sOccluders++; B.sCorners += uint32_t((i1 - i0 + 1) * (j1 - j0 + 1)); B.sPixels += n;
    return n;
}
/* 0: some of box o can be seen; 1: behind the occluders; 2: off screen */
int occBoxHidden(OccState& B, const double* b) {
    const double* V = B.V; double* v = B.v; const int BW = OccState::BW, BH = OccState::BH;
    int k = 0; double dmin = INFINITY;
    const double xs[2] = { b[0], b[3] }, ys[2] = { b[1], b[4] }, zs[2] = { b[2], b[5] };
    for (double x : xs) for (double y : ys) for (double z : zs) {
        const double vz = V[2] * x + V[6] * y + V[10] * z + V[14];
        if (vz > -B.near) return 0;
        v[k++] = V[0] * x + V[4] * y + V[8] * z + V[12]; v[k++] = V[1] * x + V[5] * y + V[9] * z + V[13]; v[k++] = vz;
        if (-vz < dmin) dmin = -vz;
    }
    double r[4]; occRect(B, 8, false, r);
    const int i0 = (int)std::max(0.0, std::floor(r[0])), i1 = (int)std::min(double(BW), std::ceil(r[1])), j0 = (int)std::max(0.0, std::floor(r[2])), j1 = (int)std::min(double(BH), std::ceil(r[3]));
    if (i1 <= i0 || j1 <= j0) return 2;
    const float* D = B.depth;
    for (int j = j0; j < j1; j++) for (int i = i0; i < i1; i++) if (!(double(D[j * BW + i]) < dmin)) return 0;
    return 1;
}
bool occHidden(OccState& B, const std::vector<double>& L) {
    B.sTested++;
    bool on = false;
    for (size_t k = 0; k + 6 <= L.size(); k += 6) { const int h = occBoxHidden(B, L.data() + k); if (!h) return false; if (h == 1) on = true; }
    if (on) B.sHidden++;
    return on;
}

void occSet(Drawable& d, bool hid) { if (hid != d.occluded) { d.occluded = hid; applyLayerMask(d); } }

/* the frame's pass: after drawBoxFrame's frustum test (this frame's camera and culled flags), before the stats */
void occFrame() {
    if (!gOcc) return;
    OccState& O = *gOcc;
    O.last.clear(); O.sCands = 0;
    if (!O.on || O.tested.empty()) { for (uint32_t id : O.tested) occSet(C->drawables.v[id], false); O.sOccluders = O.sCorners = O.sPixels = O.sTested = O.sHidden = 0; return; }
    const double* mw = C->camWorld; const double x = mw[12], y = mw[13], z = mw[14];
    occBegin(O, mw, C->camProj, C->camNear);
    /* the occluders of the tiles within R: in front of the camera, their drawable shown by the build side, undamaged */
    const double fx = -mw[8], fy = -mw[9], fz = -mw[10], T = O.tile, R = O.R;
    auto& Cd = O.cand; Cd.clear();
    const int i0 = (int)std::floor((x - R - O.x0) / T), i1 = (int)std::floor((x + R - O.x0) / T), j0 = (int)std::floor((z - R - O.z0) / T), j1 = (int)std::floor((z + R - O.z0) / T);
    const bool few = uint64_t(i1 - i0 + 1) * uint64_t(j1 - j0 + 1) > O.tiles.size();
    auto visit = [&](const std::vector<uint32_t>& L) {
        for (uint32_t k : L) {
            OccBox& o = O.boxes[k];
            const double dx = o.x - x, dy = o.y - y, dz = o.z - z, d2 = dx * dx + dy * dy + dz * dz;
            if (d2 > R * R || dx * fx + dy * fy + dz * fz < -o.r) continue;
            const Drawable& od = C->drawables.v[o.owner];
            if (!od.occLive || (o.dk && o.dk < O.dead.size() && O.dead[o.dk])) continue;
            const double* b = o.b; const double bx = x - b[0], bz = z - b[1];
            if (y < b[6] && std::fabs(bx * b[2] + bz * b[3]) < b[4] && std::fabs(-bx * b[3] + bz * b[2]) < b[5]) continue;
            o.s = o.a / std::max(d2, 1.0); Cd.push_back(k);
        }
    };
    if (few) { for (auto& [key, L] : O.tiles) { const int32_t ti = int32_t(key >> 32), tj = int32_t(uint32_t(key)); if (ti >= i0 && ti <= i1 && tj >= j0 && tj <= j1) visit(L); } }
    else for (int i = i0; i <= i1; i++) for (int j = j0; j <= j1; j++) { auto t = O.tiles.find(occTileKey(i, j)); if (t != O.tiles.end()) visit(t->second); }
    /* sorted as realCity.js sorts them (a stable sort of its visiting order: tile i, tile j, the tile's lists) */
    std::sort(Cd.begin(), Cd.end(), [&](uint32_t pa, uint32_t pb) {
        const OccBox& a = O.boxes[pa]; const OccBox& b = O.boxes[pb];
        if (a.s != b.s) return a.s > b.s;
        if (a.ti != b.ti) return a.ti < b.ti; if (a.tj != b.tj) return a.tj < b.tj; return a.ord < b.ord;
    });
    O.sCands = (uint32_t)Cd.size();
    for (size_t k = 0; k < Cd.size() && k < size_t(O.max) * 2 && O.sOccluders < O.max && O.sCorners < O.corners; k++) { const OccBox& o = O.boxes[Cd[k]]; occBox(O, o.x, o.y, o.z, o.ux, o.uz, o.hl, o.hw, o.hh); }
    /* the drawables drawn this frame: hidden where wholly behind them */
    for (uint32_t id : O.tested) {
        Drawable& d = C->drawables.v[id];
        if (!d.visible || d.culled) { occSet(d, false); continue; }
        const bool hid = occHidden(O, O.bounds[id]);
        occSet(d, hid); O.last.push_back(id | (hid ? SG_VISIBLE : 0));
    }
}

void occTeardown() { delete gOcc; gOcc = nullptr; }
