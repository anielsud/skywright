// What a host does for the Stage (kern/stage.h), the app's: src/gfx/stageK.js on the page. It reads what the Stage asks for and hands it over on the game's thread.
//   materials   in the APK, straight into the record they are sent in, as they are asked for
//   pictures    in the APK, decoded by Android on a thread of the host's own, copied to where the Stage wants them. It turns them over and makes their smaller levels itself
//   the walls   a quality's set (assets/walls): from the store, decoded and baked (kern/atlas.cpp) on that thread, into the textures the Stage makes for them. Not to be had: plain walls
#pragma once
#include "frame.h"
#include "skygfx.h"
#include <condition_variable>
#include <deque>
#include <functional>
#include <mutex>
#include <string.h>
#include <vector>
struct Stage; struct Hold;
extern "C" {
double* game_penTape(void* kit); Stage* game_stageNew(); double* game_stageIn(Stage*); const char* game_stageName(int what, int i); const int* game_stageWants(Stage*); uint8_t* game_stageRoom(Stage*, int f, int w, int h); uint32_t game_stageCame(Stage*, int f); uint32_t* game_stageWalls(Stage*, int f, int px, int n, int levels, int format); void game_stageLost(Stage*, int f); int game_stageReady(const Stage*, const Hold*); Hold* game_holdNew(Stage*, int layer, int more);
}
struct Records { // (what the page itself writes: gfx/core/skygfx.h)
    std::vector<uint32_t> w; uint32_t n = 0;
    void rec(uint32_t op, const void* a, size_t na, const void* b = nullptr, size_t nb = 0, uint32_t flags = 0) {
        const size_t z = (na + nb + 3) / 4, at = w.size(); w.resize(at + 2 + z); w[at] = op | flags << 16; w[at + 1] = uint32_t(z * 4); memcpy(&w[at + 2], a, na); if (nb) memcpy((uint8_t*)&w[at + 2] + na, b, nb); n++;
    }
    void send() { if (n) sg_tape((const uint8_t*)w.data(), uint32_t(w.size() * 4), n); w.clear(); n = 0; }
};
struct StageHost {
    uint32_t materials = 0, pictures = 0, walls = 0, plain = 0, lost = 0; // (plain: sets of walls that couldn't be had)
    void open(Stage* S, AAssetManager* files);
    void serve();                                 // after any call of the Stage's: its records to the core, and what it asked for sent for
    void frame();                                 // once a frame: what is in since, handed over. Needs filesDeliver() too, for the walls
    void finish();                                // waits till every picture asked for is in (not the walls: the store brings them)
    void read(const char* file, std::function<void(int w, int h, const uint8_t* px)> done); // a picture in the APK the Stage has nothing to do with, the top row first (null: there is none): from frame() or finish()
    static bool now(AAssetManager* files, const char* file, int& w, int& h, std::vector<uint8_t>& px); // the same, at once, on whichever thread asks
    int waiting() const { return out; }           // how many pictures are still to come
    int named(int what, const char* s);           // a name's number (stageName); -1: none
private:
    using Job = std::function<void()>; struct Picture { int w = 0, h = 0; std::vector<uint8_t> px; };
    Stage* S = nullptr; AAssetManager* files = nullptr; int nMats = 0, out = 0; std::mutex lock; std::condition_variable told; std::deque<Job> todo, done; Records t; // (out: pictures being decoded)
    void post(Job j) { { std::lock_guard<std::mutex> l(lock); done.push_back(std::move(j)); } told.notify_all(); }
    void work(Job j) { { std::lock_guard<std::mutex> l(lock); todo.push_back(std::move(j)); } told.notify_all(); }
    void take(); bool material(int f, const char* name); void picture(int f, const Picture& p); void askWalls(int f, const std::string& quality); void bakeWalls(int f, const std::string& quality, std::vector<std::vector<uint8_t>>& got);
    void fill(uint32_t tex, const void* d, uint32_t bytes, uint32_t w, uint32_t h, uint32_t depth = 1, uint32_t level = 0); void mips(uint32_t tex);
    static bool decode(struct AImageDecoder* D, Picture& p);
};
