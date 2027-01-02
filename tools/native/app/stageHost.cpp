#include "stageHost.h"
#include "store.h"
#include "photo/photo.h"
#include <algorithm>
#include <android/imagedecoder.h>
#include <android/log.h>
#include <memory>
#include <thread>
extern "C" { void kernThreadBegin(); void kernThreadEnd(); struct Baked { double packed, lean, codes, table, n, levels, mip[12]; }; Baked* atlas_walls(const uint8_t* colour, const uint8_t* masks, const uint8_t* relief, int px); Baked* atlas_flat(const uint8_t* colour, const uint8_t* masks, int px, int pack); } // (kern/atlas.cpp)
enum { OUT_ASKED = 15 + 19 }; // (kern/stage.h Stage::Out)
enum Wall { SOLID, COLOURS, DATA, HOLES, MEAN, FACADES, CODES, LEAN, LCODES, PICS }; // (kern/walls.h Walled::Pic)
static const uint32_t CELLS = 72, ACROSS = 8, ROWS = 3, LAYERS = 80; // (kern/cells.h; the averages: rows a quality, one after the other)

void StageHost::open(Stage* s, AAssetManager* a) {
    S = s; files = a; while (game_stageName(4, nMats)) nMats++;
    std::thread([this] { for (;;) { Job j; { std::unique_lock<std::mutex> l(lock); told.wait(l, [this] { return !todo.empty(); }); j = std::move(todo.front()); todo.pop_front(); } j(); } }).detach();
}
int StageHost::named(int what, const char* s) { for (int i = 0;; i++) { const char* n = game_stageName(what, i); if (!n) return -1; if (!strcmp(n, s)) return i; } }
void StageHost::take() { const double* q = game_penTape(S); if (q[2] > 0) sg_tape((const uint8_t*)(uintptr_t)q[0], uint32_t(q[1]) * 4, uint32_t(q[2])); }
void StageHost::serve() {
    take(); while (game_stageIn(S)[OUT_ASKED] > 0) {
        const int* q = game_stageWants(S); const std::vector<int> L(q + 1, q + 1 + q[0]);
        for (const int f : L) {
            const int k = f / nMats; if (k < 3) { if (!material(f, (std::string("materials/") + game_stageName(4, f % nMats) + (k == 1 ? "_sh" : k == 2 ? "_hdr" : "") + ".filamat").c_str())) { game_stageLost(S, f); lost++; __android_log_print(ANDROID_LOG_WARN, "SkyFrame", "not in the app: material %s, %d", game_stageName(4, f % nMats), k); } take(); continue; }
            const std::string name = game_stageName(3, f - nMats * 3); if (!name.compare(0, 6, "walls/")) { askWalls(f, name.substr(6)); continue; }
            out++; work([this, f, name] {
                auto p = std::make_shared<Picture>(); AAsset* a = AAssetManager_open(files, name.c_str(), AASSET_MODE_BUFFER); AImageDecoder* D = nullptr; if (a && AImageDecoder_createFromAAsset(a, &D) == ANDROID_IMAGE_DECODER_SUCCESS) decode(D, *p); if (a) AAsset_close(a);
                post([this, f, p] { out--; picture(f, *p); });
            });
        }
    }
}
void StageHost::read(const char* file, std::function<void(int, int, const uint8_t*)> done_) {
    out++; const std::string name = file; work([=, this] {
        auto p = std::make_shared<Picture>(); AAsset* a = AAssetManager_open(files, name.c_str(), AASSET_MODE_BUFFER); AImageDecoder* D = nullptr; if (a && AImageDecoder_createFromAAsset(a, &D) == ANDROID_IMAGE_DECODER_SUCCESS) decode(D, *p); if (a) AAsset_close(a); post([=, this] { out--; done_(p->w, p->h, p->px.empty() ? nullptr : p->px.data()); });
    });
}
bool StageHost::now(AAssetManager* files, const char* file, int& w, int& h, std::vector<uint8_t>& px) {
    Picture p; AAsset* a = AAssetManager_open(files, file, AASSET_MODE_BUFFER); AImageDecoder* D = nullptr; if (a && AImageDecoder_createFromAAsset(a, &D) == ANDROID_IMAGE_DECODER_SUCCESS) decode(D, p); if (a) AAsset_close(a); w = p.w; h = p.h; px.swap(p.px); return !px.empty();
}
bool StageHost::material(int f, const char* name) {
    AAsset* a = AAssetManager_open(files, name, AASSET_MODE_STREAMING); if (!a) return false; const int n = int(AAsset_getLength(a)); uint8_t* to = game_stageRoom(S, f, n, 0); int k = 0; while (to && k < n) { const int got = AAsset_read(a, to + k, size_t(n - k)); if (got <= 0) break; k += got; } AAsset_close(a);
    if (!to) return true; /* (nobody wants it now) */ if (k < n) return false; game_stageCame(S, f); materials++; return true;
}
bool StageHost::decode(AImageDecoder* D, Picture& p) { // (the decoder is done with)
    const AImageDecoderHeaderInfo* h = AImageDecoder_getHeaderInfo(D); p.w = AImageDecoderHeaderInfo_getWidth(h); p.h = AImageDecoderHeaderInfo_getHeight(h); AImageDecoder_setAndroidBitmapFormat(D, ANDROID_BITMAP_FORMAT_RGBA_8888); AImageDecoder_setUnpremultipliedRequired(D, true);
    p.px.resize(size_t(p.w) * 4 * size_t(p.h)); const bool good = AImageDecoder_decodeImage(D, p.px.data(), size_t(p.w) * 4, p.px.size()) == ANDROID_IMAGE_DECODER_SUCCESS; AImageDecoder_delete(D); if (!good) p = {}; return good;
}
void StageHost::picture(int f, const Picture& p) { if (p.px.empty()) { game_stageLost(S, f); lost++; __android_log_print(ANDROID_LOG_WARN, "SkyFrame", "not in the app: %s", game_stageName(3, f - nMats * 3)); } else if (uint8_t* to = game_stageRoom(S, f, p.w, p.h)) { memcpy(to, p.px.data(), p.px.size()); game_stageCame(S, f); pictures++; } serve(); }
void StageHost::frame() { for (;;) { Job j; { std::lock_guard<std::mutex> l(lock); if (done.empty()) return; j = std::move(done.front()); done.pop_front(); } j(); } }
void StageHost::finish() { while (out) { { std::unique_lock<std::mutex> l(lock); told.wait(l, [this] { return !done.empty(); }); } frame(); } }

void StageHost::fill(uint32_t tex, const void* d, uint32_t bytes, uint32_t w, uint32_t h, uint32_t depth, uint32_t level) { const SgTextureData q{ tex, level, 0, 0, 0, w, h, depth, bytes }; t.rec(SG_OP_TEXTURE_DATA, &q, sizeof q, d, bytes); t.send(); }
void StageHost::mips(uint32_t tex) { t.rec(SG_OP_TEXTURE_MIPMAPS, &tex, 4); t.send(); }
void StageHost::askWalls(int f, const std::string& quality) {
    std::vector<std::string> names = { "assets/walls/averages.bin" }; for (const char* k : { "colour", "masks" }) names.push_back("assets/walls/" + quality + "-" + k + ".webp"); names.push_back("assets/walls/lean-" + (quality == "ultra" ? "high" : quality) + ".ktx2"); names.push_back("assets/walls/lean-codes.bin");
    struct All { std::vector<std::vector<uint8_t>> got; size_t left; }; auto A = std::make_shared<All>(); A->got.resize(names.size()); A->left = names.size();
    for (size_t i = 0; i < names.size(); i++) fileGet(names[i].c_str(), 5, [=, this](int state, std::vector<uint8_t>&& b) {
        if (state == sky::FILE_CAME) A->got[i] = std::move(b); else __android_log_print(ANDROID_LOG_WARN, "SkyFrame", "walls: %s: %.*s", names[i].c_str(), int(b.size()), (const char*)b.data()); if (!--A->left) work([=, this] { std::thread([&] { bakeWalls(f, quality, A->got); }).join(); }); /* (a thread of its own: kernThreadEnd is for one that ends, and this host's own go on to the next quality's) */
    });
}
// The near walls' layers, stored finished and compressed (src/gfx/walls.js: the sets, their sizes, what a device without a format with an alpha gets: plain, without the finest level)
struct Lean { uint32_t n = 0, format = 0; std::vector<uint8_t> codes; std::vector<std::vector<uint8_t>> levels; };
static bool lean(const std::vector<uint8_t>& file, const std::vector<uint8_t>& all, int set, Lean& o) {
    static const uint32_t N[] = { 224, 336, 448 }; const size_t codes = CELLS * 32; Photo F; if (file.empty() || all.size() != codes * 3 || !F.open(file.data(), uint32_t(file.size())) || F.width() != N[set] || F.height() != N[set] || F.layers() != LAYERS) return false;
    o.format = sg_picture_format(F.blockWidth(), F.blockHeight()); const uint32_t from = !o.format || o.format == SG_TEX_SRGB_ETC2; if (from) o.format = SG_TEX_SRGB8_A8; o.n = N[set] >> from; o.codes.assign(&all[set * codes], &all[set * codes] + codes);
    for (uint32_t k = from; k < F.levels(); k++) { const uint32_t z = F.bytes(k, o.format); std::vector<uint8_t> v(size_t(z) * LAYERS); for (uint32_t l = 0; l < LAYERS; l++) if (!z || !F.make(k, o.format, &v[size_t(z) * l], l)) return false; o.levels.push_back(std::move(v)); }
    return !(o.n >> o.levels.size()) && o.n >> (o.levels.size() - 1);
}
// On a thread that ends with it. What is baked lies in the module's memory, this thread's: it is let go once the game's thread has sent it on
void StageHost::bakeWalls(int f, const std::string& quality, std::vector<std::vector<uint8_t>>& got) {
    static const struct { const char* name; int px; } SETS[] = { { "low", 128 }, { "medium", 192 }, { "high", 256 }, { "ultra", 384 } }; static const uint8_t PLAIN[2][4] = { { 196, 190, 180, 255 }, { 0, 0, 217, 255 } };
    int at = 0; while (at < 3 && quality != SETS[at].name) at++; const int px = SETS[at].px, w = px * int(ACROSS), h = px * int(CELLS / ACROSS); const size_t row = size_t(w) * 4; Picture P[2]; Lean Q; const bool stored = lean(got[3], got[4], at < 2 ? at : 2, Q); if (!stored) { Q = {}; __android_log_print(ANDROID_LOG_WARN, "SkyFrame", "walls: no lean set for %s: coarser ones", quality.c_str()); } bool all = got[0].size() >= (at + 1) * CELLS * 4 * ROWS;
    for (size_t i = 1; i < 3 && all; i++) { AImageDecoder* D = nullptr; Picture& p = P[i - 1]; all = !got[i].empty() && AImageDecoder_createFromBuffer(got[i].data(), got[i].size(), &D) == ANDROID_IMAGE_DECODER_SUCCESS && decode(D, p) && p.w == w && p.h == h; got[i] = {}; }
    std::vector<uint8_t> mean(CELLS * 4 * ROWS, 190); if (all) memcpy(mean.data(), &got[0][size_t(at) * mean.size()], mean.size());
    for (size_t i = 0; i < 2; i++) { std::vector<uint8_t>& v = P[i].px; if (!all) { v.resize(row * size_t(h)); for (size_t k = 0; k < v.size(); k++) v[k] = PLAIN[i][k & 3]; } else for (int y = 0; y < h / 2; y++) std::swap_ranges(&v[size_t(y) * row], &v[size_t(y) * row] + row, &v[size_t(h - 1 - y) * row]); /* (the bottom row first) */ }
    kernThreadBegin(); const Baked* B = stored ? atlas_flat(P[0].px.data(), P[1].px.data(), px, at >= 2) : atlas_walls(P[0].px.data(), P[1].px.data(), nullptr, px); std::mutex m; std::condition_variable c; bool sent = false;
    post([&] {
        const uint32_t n = stored ? Q.n : uint32_t(B->n), levels = stored ? uint32_t(Q.levels.size()) : uint32_t(B->levels), big = uint32_t(row) * uint32_t(h), W = uint32_t(w), H = uint32_t(h); auto lies = [](double p) { return (const void*)(uintptr_t)p; };
        if (uint32_t* to = game_stageWalls(S, f, px, int(n), int(levels), stored ? int(Q.format) : SG_TEX_SRGB8_A8)) {
            uint32_t id[PICS]; memcpy(id, to, sizeof id); memcpy(to + PICS, mean.data(), mean.size()); take(); /* (the textures are there before what goes into them) */
            const std::pair<int, const void*> L[] = { { SOLID, lies(B->packed) }, { COLOURS, P[0].px.data() }, { DATA, P[1].px.data() } }; for (auto& q : L) if (id[q.first]) { fill(id[q.first], q.second, big, W, H); mips(id[q.first]); }
            fill(id[MEAN], mean.data(), uint32_t(mean.size()), CELLS, ROWS); fill(id[CODES], lies(B->table), CELLS * 32, CELLS, 2); fill(id[LCODES], stored ? Q.codes.data() : lies(B->codes), CELLS * 32, CELLS, 2);
            for (uint32_t k = 0; k < levels; k++) { const uint32_t s = n >> k; if (stored) fill(id[LEAN], Q.levels[k].data(), uint32_t(Q.levels[k].size()), s, s, LAYERS, k); else fill(id[LEAN], lies(k ? B->mip[k - 1] : B->lean), s * s * LAYERS * 4, s, s, LAYERS, k); }
            walls++; if (!all) plain++;
        }
        { std::lock_guard<std::mutex> l(m); sent = true; c.notify_one(); }
    });
    { std::unique_lock<std::mutex> l(m); c.wait(l, [&] { return sent; }); } kernThreadEnd();
}
