// The sharp photograph near the player (kern/nearPhoto.h says which tiles, and what of them is shown), the app's side: its files from the store, opened by Android on threads of their own and made blocks
// (kern/photoTile.cpp), and the picture they lie in. The website's: src/nearPhoto.js. Included by game.cpp, before its Game.
#pragma once
#include "store.h"
#include <android/imagedecoder.h>
#include <atomic>
#include <memory>
#include <mutex>
#include <thread>
extern "C" {
void* game_npNew(const uint8_t* text, uint32_t n, int N); const double* game_npFrame(void*, double x, double z, double now); const int* game_npPut(void*); const int* game_npNext(void*); void game_npCame(void*, int i, int j, int good); void game_npEnd(void*); int game_npAcross(int tier, int big, int etc2);
uint32_t photoTile_levelBytes(int n, int plain); void photoTile_levels(uint8_t* p, int n, uint8_t* o);
}
struct CloseHost {
    static constexpr int PX = 1024, LEVELS = 9; // (src/nearPhoto.js)
    struct Opened { int i, j; std::vector<uint8_t> b; }; struct Shared { std::mutex lock; std::vector<Opened> in; }; // (what the threads hand back: theirs too, so one that ends after the World is no harm)
    std::shared_ptr<Shared> S; void* w = nullptr; int N = 0; bool etc2 = false; uint32_t tex = 0, puts = 0, lost = 0; std::string dir; std::map<std::pair<int, int>, std::vector<uint8_t>> ready; uint64_t gen = 0;
    static bool has(const std::string& id) { return id == "canyon" || id == "lauterbrunnen"; } // (src/nearPhoto.js PLACES)
    void open(const std::string& id, int tier, uint32_t flags, uint32_t big) {
        if (!has(id)) return; etc2 = (flags & SG_CAP_ETC2) != 0; N = game_npAcross(tier, int(big), etc2); S = std::make_shared<Shared>(); dir = "assets/real/" + id + "/"; const uint64_t mine = ++gen;
        fileGet((dir + "photo.json").c_str(), 4, [this, mine](int state, std::vector<uint8_t>&& b) { if (gen != mine) return; if (state == sky::FILE_CAME) w = game_npNew(b.data(), uint32_t(b.size()), N); if (!w) lost++; });
    }
    // RGBA a x a drawn up to n x n, between the middles of its texels
    static void grow(const std::vector<uint8_t>& a, int m, uint8_t* o, int n) {
        for (int y = 0; y < n; y++) { const float v = std::min(float(m - 1), std::max(0.f, (y + .5f) * m / n - .5f)); const int j = std::min(int(v), std::max(0, m - 2)), dj = m > 1 ? m * 4 : 0; const int fv = int((v - j) * 256); for (int x = 0; x < n; x++) { const float u = std::min(float(m - 1), std::max(0.f, (x + .5f) * m / n - .5f)); const int i = std::min(int(u), std::max(0, m - 2)), di = m > 1 ? 4 : 0, fu = int((u - i) * 256); const uint8_t* p = &a[size_t(j) * m * 4 + i * 4]; for (int c = 0; c < 4; c++) { const int t = p[c] * (256 - fu) + p[c + di] * fu, q = p[c + dj] * (256 - fu) + p[c + dj + di] * fu; *o++ = uint8_t((t * (256 - fv) + q * fv + 32768) >> 16); } } }
    }
    static std::vector<uint8_t> made(const std::vector<uint8_t>& file, bool etc2) { // (none: it isn't a square picture)
        AImageDecoder* D = nullptr; if (file.empty() || AImageDecoder_createFromBuffer(file.data(), file.size(), &D) != ANDROID_IMAGE_DECODER_SUCCESS) return {}; const AImageDecoderHeaderInfo* h = AImageDecoder_getHeaderInfo(D); const int m = AImageDecoderHeaderInfo_getWidth(h);
        AImageDecoder_setAndroidBitmapFormat(D, ANDROID_BITMAP_FORMAT_RGBA_8888); std::vector<uint8_t> a(m > 0 && m <= PX && AImageDecoderHeaderInfo_getHeight(h) == m ? size_t(m) * size_t(m) * 4 : 0); const bool good = !a.empty() && AImageDecoder_decodeImage(D, a.data(), size_t(m) * 4, a.size()) == ANDROID_IMAGE_DECODER_SUCCESS; AImageDecoder_delete(D); if (!good) return {};
        std::vector<uint8_t> all(photoTile_levelBytes(PX, 1)); if (m == PX) memcpy(all.data(), a.data(), a.size()); else grow(a, m, all.data(), PX); if (!etc2) { photoTile_levels(all.data(), PX, nullptr); return all; } std::vector<uint8_t> o(photoTile_levelBytes(PX, 0)); photoTile_levels(all.data(), PX, o.data()); return o;
    }
    void get(int i, int j) {
        const uint64_t mine = gen; fileGet((dir + "photo/" + std::to_string(i) + "_" + std::to_string(j) + ".avif").c_str(), 3, [this, mine, i, j](int state, std::vector<uint8_t>&& b) {
            if (gen != mine || !w) return; if (state != sky::FILE_CAME) { lost++; game_npCame(w, i, j, 0); return; }
            std::thread([s = S, i, j, blocks = etc2, f = std::move(b)] { Opened o{ i, j, made(f, blocks) }; std::lock_guard<std::mutex> l(s->lock); s->in.push_back(std::move(o)); }).detach();
        });
    }
    // a frame's: v[3 to 9] as kern/show.h has them
    void frame(Records& t, double x, double z, double now, uint32_t how, double* v) {
        v[3] = 0; if (!w) return; std::vector<Opened> in; { std::lock_guard<std::mutex> l(S->lock); in.swap(S->in); } for (Opened& o : in) { const bool good = !o.b.empty(); if (good) ready[{ o.i, o.j }] = std::move(o.b); else lost++; game_npCame(w, o.i, o.j, good); }
        double B[5]; memcpy(B, game_npFrame(w, x, z, now), sizeof B); while (const int* q = game_npPut(w)) { auto k = ready.find({ q[2], q[3] }); if (k == ready.end()) continue; if (q[0] >= 0) put(t, q[0], q[1], k->second); ready.erase(k); }
        while (const int* q = game_npNext(w)) { const int i = q[0], j = q[1]; get(i, j); } if (!tex) return; v[3] = tex; v[4] = how; memcpy(v + 5, B, sizeof B);
    }
    void put(Records& t, int si, int sj, const std::vector<uint8_t>& b) {
        const uint8_t format = etc2 ? SG_TEX_SRGB_ETC2 : SG_TEX_SRGB8_A8; if (!tex) { tex = p_ids(1, 1); const SgTextureCreate c{ tex, uint32_t(N * PX), uint32_t(N * PX), 1, format, SG_TEX_2D, LEVELS, 0 }; t.rec(SG_OP_TEXTURE_CREATE, &c, sizeof c); }
        size_t at = 0; uint32_t s = PX; for (uint32_t l = 0; l < LEVELS; l++, s /= 2) { const size_t n = etc2 ? size_t(s) * s / 2 : size_t(s) * s * 4; const SgTextureData q{ tex, l, uint32_t(si) * s, uint32_t(sj) * s, 0, s, s, 1, uint32_t(n) }; t.rec(SG_OP_TEXTURE_DATA, &q, sizeof q, b.data() + at, n); at += n; } t.send(); puts++;
    }
    void shut(Records& t) { gen++; if (w) game_npEnd(w); w = nullptr; if (tex) { t.rec(SG_OP_TEXTURE_DESTROY, &tex, 4); t.send(); } tex = 0; ready.clear(); S = nullptr; }
};
