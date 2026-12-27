#include "placeHost.h"
#include "frame.h"
#include "photo/photo.h"
#include "store.h"
#include <algorithm>
#include <map>
#include <mutex>
#include <string.h>
#include <thread>
extern "C" {
PlaceData* game_pdOpen(const char* id); void game_pdShut(PlaceData*); const char* game_pdWhy(const PlaceData*); uint8_t* game_pdPhoto(PlaceData*, int which, int n); void* game_pdReady(PlaceData*);
uint32_t game_ldOpen(PlaceData*, const char* dir, const char* photo, int tier, int wants); void game_ldGo(uint32_t load); void game_ldOpened(uint32_t load, int k, const char* why); const char* game_ldWhy(uint32_t load); const double* game_ldAt(uint32_t load); void game_ldShut(uint32_t load);
void* game_fileRoom(uint32_t n); const char* game_pmOpen(uint8_t*, uint32_t); void game_ldFile(uint32_t id, int state, uint8_t* b, uint32_t n); double p_clock();
}
Place::~Place() { if (data) game_pdShut(data); }
namespace {
enum { PHOTO = 8, PHOTO_FAR = 9, MODELS = 24, BLOCKS = 28, WHOLE = 31 }; enum { OPEN, SHARE, DONE, FAILED }; enum { WANT_NET = 4, WANT_LAYOUT = 8, WANT_SETBACKS = 16, START = 128, WANT_BLOCKS = 512 }; // (kern/placeFiles.h Loading)
const struct { const char* id; int hi, far, block; } PHOTOS[] = {
#include "photos.inc"
}; // (src/photos.js PHOTOS, by build.sh)
struct Pixels { uint32_t n = 0; std::vector<uint8_t> d; };
struct Going { // (one load; the photographs' thread has its own share of it, till it says it is done, and never touches P: a load that failed has given it away)
    std::unique_ptr<Place> P; std::function<void(double)> share; std::function<void(std::unique_ptr<Place>)> done; double from = 0; std::vector<std::vector<uint8_t>> files; size_t left = 0, nHi = 0; Pixels px[2]; PhotoBlocks blocks[2]; double photosMs = 0; std::string photoWhy; bool photosIn = false; std::vector<int> asked; // (asked: what waits for the photographs)
};
std::map<uint32_t, std::shared_ptr<Going>> gLoads; std::mutex gLock; std::vector<std::function<void()>> gNext;
void next(std::function<void()> f) { std::lock_guard<std::mutex> l(gLock); gNext.push_back(std::move(f)); }

// the sizes from what the tier starts at down to 2k, whose file has all the smaller levels too (src/photos.js startsAt)
std::vector<int> sizes(int which, int tier, const std::string& id, int stored) { int n = stored; if (which || id != "nyc") n = std::min(n, !which && id == "canyon" ? (tier > 1 ? 8 : tier ? 4 : 2) : tier < 2 ? 2 : 4); std::vector<int> L; for (; n >= 2; n /= 2) L.push_back(n); return L; }
std::string openOne(const std::vector<std::vector<uint8_t>>& files, size_t a, size_t b, uint32_t want, PhotoBlocks& to, Pixels& px) {
    uint32_t w = want; to.size = want; for (size_t k = a; k < b; k++) {
        Photo F; if (!F.open(files[k].data(), uint32_t(files[k].size()))) return "a photograph that isn't one"; if (F.width() != w || F.height() != w) return "a photograph of " + std::to_string(F.width()) + " where " + std::to_string(w) + " belongs";
        const uint32_t format = sg_picture_format(F.blockWidth(), F.blockHeight()); if (!format) return "no way to draw the photographs here"; to.format = format;
        for (uint32_t i = 0; i < F.levels(); i++, w /= 2) { std::vector<uint8_t> v(F.bytes(i, format)); if (v.empty() || !F.make(i, format, v.data())) return "a photograph's level not made"; to.levels.push_back(std::move(v)); }
        if (k + 1 == b) { px.n = F.width(); px.d.resize(F.bytes(0, SG_TEX_SRGB8_A8)); if (px.d.size() != size_t(px.n) * px.n * 4 || !F.make(0, SG_TEX_SRGB8_A8, px.d.data())) return "a photograph's pixels not made"; }
    }
    return w ? "a photograph without its smallest levels" : "";
}
void answer(uint32_t load, int k) { // (the photographs' own, once they are in: which they are for both the pixels and the blocks)
    auto q = gLoads.find(load); if (q == gLoads.end()) return; Going& G = *q->second; if (!G.photosIn) { G.asked.push_back(k); return; } if (!G.photoWhy.empty()) { game_ldOpened(load, k, G.photoWhy.c_str()); return; }
    if (k == PHOTO) for (int i = 0; i < 2; i++) { uint8_t* to = game_pdPhoto(G.P->data, i, int(G.px[i].n)); if (!to) { game_ldOpened(load, k, "no memory left for a photograph"); return; } memcpy(to, G.px[i].d.data(), G.px[i].d.size()); G.px[i] = {}; }
    game_ldOpened(load, k, nullptr);
}
void photos(uint32_t load, std::shared_ptr<Going> G) {
    int at = -1; for (int k = 0; k < int(sizeof PHOTOS / sizeof *PHOTOS); k++) if (G->P->id == PHOTOS[k].id) at = k; std::vector<std::string> names; uint32_t want[2] = {};
    for (int i = 0; i < 2 && at >= 0; i++) { const std::vector<int> L = sizes(i, G->P->tier, G->P->id, i ? PHOTOS[at].far : PHOTOS[at].hi); want[i] = uint32_t(L[0]) * 1024; for (int n : L) names.push_back("assets/real/" + G->P->id + (i ? "/far-" : "/hi-") + std::to_string(n) + "k.ktx2"); if (!i) G->nHi = names.size(); }
    auto in = [load, G] { G->photosIn = true; if (G->P) { for (int i = 0; i < 2; i++) G->P->photo[i] = std::move(G->blocks[i]); G->P->photosMs = G->photosMs; } const std::vector<int> L = std::move(G->asked); G->asked.clear(); for (int k : L) answer(load, k); }; if (names.empty()) { G->photoWhy = "no photographs of " + G->P->id; in(); return; }
    G->files.resize(names.size()); G->left = names.size(); const uint32_t w0 = want[0], w1 = want[1];
    for (size_t i = 0; i < names.size(); i++) fileGet(names[i].c_str(), 1, [=](int state, std::vector<uint8_t>&& b) {
        if (state == sky::FILE_CAME) G->files[i] = std::move(b); else if (G->photoWhy.empty()) G->photoWhy = names[i] + (state == sky::FILE_GONE ? ": there is none" : ": " + std::string(b.begin(), b.end())); if (--G->left) return; if (!G->photoWhy.empty()) { in(); return; }
        std::thread([=] {
            const double t = p_clock(); std::string why[2]; std::thread far([&] { why[1] = openOne(G->files, G->nHi, G->files.size(), w1, G->blocks[1], G->px[1]); }); why[0] = openOne(G->files, 0, G->nHi, w0, G->blocks[0], G->px[0]); far.join(); G->files.clear(); G->photoWhy = why[0].empty() ? why[1] : why[0]; G->photosMs = p_clock() - t; next(in);
        }).detach();
    });
}
// what stands at the places (kern/placeModels.h): one file for them all, read once
void models(uint32_t load) {
    static bool here = false; if (here) { game_ldOpened(load, MODELS, nullptr); return; }
    fileGet("assets/models/places.bin.gz", 1, [load](int state, std::vector<uint8_t>&& b) {
        std::string why; if (state != sky::FILE_CAME) why = std::string("assets/models/places.bin.gz: ") + (state == sky::FILE_GONE ? "there is none" : std::string(b.begin(), b.end()));
        else if (!here) { uint8_t* to = (uint8_t*)game_fileRoom(uint32_t(b.size())); if (!to) why = "no memory left for the places' models"; else { memcpy(to, b.data(), b.size()); const char* w = game_pmOpen(to, uint32_t(b.size())); if (w) why = w; else here = true; } }
        if (gLoads.count(load)) game_ldOpened(load, MODELS, why.empty() ? nullptr : why.c_str());
    });
}
void ended(uint32_t load, bool good) {
    auto q = gLoads.find(load); if (q == gLoads.end()) return; std::shared_ptr<Going> G = q->second; gLoads.erase(q); if (!good) G->P->why = game_ldWhy(load); if (const double* a = game_ldAt(load)) memcpy(G->P->at, a, 16); game_ldShut(load); G->P->ms = p_clock() - G->from; G->done(std::move(G->P));
}
}
// what the loader says, in the middle of a call of its: answered after it (placeFrame)
extern "C" void p_place(uint32_t load, int what, int k, double x) {
    if (what == SHARE) { auto q = gLoads.find(load); if (q != gLoads.end() && q->second->share) q->second->share(x); return; } if (what != OPEN) { next([=] { ended(load, what == DONE); }); return; }
    next([=] {
        auto q = gLoads.find(load); if (q == gLoads.end()) return; if (k == PHOTO || k == BLOCKS) { answer(load, k); return; }
        if (k == WHOLE) { game_ldOpened(load, k, game_pdReady(q->second->P->data) ? nullptr : game_pdWhy(q->second->P->data)); return; } if (k == MODELS) { models(load); return; } game_ldOpened(load, k, nullptr); /* (what the page gets ready of its own: nothing here) */
    });
}
void placeLoad(const std::string& id, int tier, std::function<void(double)> share, std::function<void(std::unique_ptr<Place>)> done) {
    auto G = std::make_shared<Going>(); G->P = std::make_unique<Place>(); G->P->id = id; G->P->tier = tier; G->share = std::move(share); G->done = std::move(done); G->from = p_clock(); G->P->data = game_pdOpen(id.c_str());
    const uint32_t load = game_ldOpen(G->P->data, ("assets/real/" + id + "/").c_str(), "", tier, WANT_NET | WANT_LAYOUT | WANT_SETBACKS | START | WANT_BLOCKS); gLoads[load] = G; photos(load, G); game_ldGo(load);
}
bool placeHas(uint32_t id) { const uint32_t k = id % 4096; if (id < 4096 || id >> 30 || (k != PHOTO && k != PHOTO_FAR)) return false; /* (a load's; not a late file's, placeTrees.h, nor a square's, squareRun.h) */ next([id] { game_ldFile(id, sky::FILE_CAME, nullptr, 0); }); return true; } // (LOAD * the load's number + the file's)
void placeFrame() { for (;;) { std::vector<std::function<void()>> L; { std::lock_guard<std::mutex> l(gLock); L.swap(gNext); } if (L.empty()) return; for (auto& f : L) f(); } }
