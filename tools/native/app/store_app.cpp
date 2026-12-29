// The store (store.h) in the app: its thread, the copy in the APK (assets/seed/), what Java asks of it, and the game's side: fileAsk, and placeFile on the
// game's thread. The network is Java's (Main.java): it takes what's wanted (storeNext) and hands back what came (storeFetched).
#include "frame.h"
#include "placeHost.h"
#include "store.h"
#include <android/asset_manager_jni.h>
#include <android/log.h>
#include <chrono>
#include <cstring>
#include <thread>
#include <unistd.h>
#define LOG(...) __android_log_print(ANDROID_LOG_INFO, "SkyFrame", __VA_ARGS__)
namespace {
sky::Store* gStore = nullptr; AAssetManager* gAssets = nullptr;
struct Answer { uint32_t id; int state; sky::Bytes bytes; sky::Done done = nullptr; }; std::mutex gLock; std::vector<Answer> gAnswers; /* for the game's thread */
double now() { return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now().time_since_epoch()).count(); }
bool seedRead(const std::string& path, sky::Bytes& out) {
    AAsset* a = AAssetManager_open(gAssets, ("seed/" + path).c_str(), AASSET_MODE_STREAMING); if (!a) return false; out.resize(size_t(AAsset_getLength64(a))); size_t n = 0; while (n < out.size()) { const int r = AAsset_read(a, out.data() + n, out.size() - n); if (r <= 0) break; n += size_t(r); } AAsset_close(a); return n == out.size();
}
bool seedHas(const std::string& path) { AAsset* a = AAssetManager_open(gAssets, ("seed/" + path).c_str(), AASSET_MODE_UNKNOWN); if (a) AAsset_close(a); return a != nullptr; }
std::string str(JNIEnv* E, jstring s) { if (!s) return ""; const char* c = E->GetStringUTFChars(s, 0); std::string r = c; E->ReleaseStringUTFChars(s, c); return r; }
}
constexpr uint32_t TEST = 3u << 30; static bool tests(uint32_t id) { return id >> 30 == 3; } // (an id with both is Java's, storeAsk: said in the log, for the test. The game's own have 0, 1 or 2 there: kern/placeFiles.h ldFile)
void fileAsk(uint32_t id, const char* path, double urgency) { if (!tests(id) && placeHas(id)) return; gStore->ask(std::string(path, strcspn(path, "?")), /* (what follows tells a browser's own store which one: here a file is known by its hash) */ urgency, [id](int state, sky::Bytes&& b) { std::lock_guard<std::mutex> l(gLock); gAnswers.push_back({ id, state, std::move(b) }); }); }
void fileGet(const char* path, double urgency, std::function<void(int, std::vector<uint8_t>&&)> done) { gStore->ask(path, urgency, [done = std::move(done)](int state, sky::Bytes&& b) { std::lock_guard<std::mutex> l(gLock); gAnswers.push_back({ 0, state, std::move(b), done }); }); }
extern "C" { void* game_fileRoom(uint32_t n); void game_ldFile(uint32_t id, int state, uint8_t* b, uint32_t n); void game_xhfree(void*); }
void filesDeliver() { std::vector<Answer> a; { std::lock_guard<std::mutex> l(gLock); a.swap(gAnswers); } for (auto& q : a) if (q.done) q.done(q.state, std::move(q.bytes)); else placeFile(q.id, q.state, q.bytes.data(), uint32_t(q.bytes.size())); placeFrame(); }
// The game's side: the bytes go into the loader's own room, its from then on (kern/placeFiles.h ldFile). No room, or more than a file can be: it failed
void placeFile(uint32_t id, int state, const uint8_t* p, uint32_t n) {
    if (tests(id)) { if (state == sky::FILE_FAILED) LOG("file %u %d %.*s", id & ~TEST, state, int(n), (const char*)p); else LOG("file %u %d %u %s", id & ~TEST, state, n, sky::hashOf(p, n).c_str()); return; }
    uint8_t* to = (uint8_t*)game_fileRoom(n); if (!to) { static const char NO[] = "no memory left for a file"; to = (uint8_t*)game_fileRoom(sizeof NO); if (!to) { game_ldFile(id, sky::FILE_FAILED, nullptr, 0); return; } p = (const uint8_t*)NO; n = sizeof NO - 1; state = sky::FILE_FAILED; }
    memcpy(to, p, n); game_ldFile(id, state, to, n);
}

// a file, waited for (never on the game's thread, nor the store's). false: not had, said in the log
bool storeWait(const std::string& p, sky::Bytes& out) {
    struct W { std::mutex m; std::condition_variable c; bool done = false; int state; sky::Bytes b; }; auto w = std::make_shared<W>(); if (!gStore) return false;
    gStore->ask(p, 1e9, [w](int state, sky::Bytes&& b) { std::lock_guard<std::mutex> l(w->m); w->state = state; w->b = std::move(b); w->done = true; w->c.notify_one(); });
    std::unique_lock<std::mutex> l(w->m); w->c.wait(l, [&] { return w->done; }); if (w->state != sky::FILE_CAME) { LOG("page: %s not had: %.*s", p.c_str(), int(w->b.size()), (const char*)w->b.data()); return false; }
    out = std::move(w->b); return true;
}

#define JNI(R, name) extern "C" JNIEXPORT R JNICALL Java_com_skywright_frame_Main_##name
JNI(void, storeOpen)(JNIEnv* E, jclass, jobject assets, jstring dir, jboolean online, jlong limit, jstring hold) {
    if (gStore) return; gAssets = AAssetManager_fromJava(E, E->NewGlobalRef(assets)); sky::StoreSetup c; c.dir = str(E, dir); c.online = online; if (limit > 0) c.limit = uint64_t(limit); c.seed = seedRead; c.seedHas = seedHas; c.core = SKY_CORE;
#ifndef SKY_REAL
    const std::string h = str(E, hold); if (!h.empty()) c.midWrite = [h](const std::string& p) { if (p == h) { LOG("held in the middle of writing %s", p.c_str()); for (;;) pause(); } }; /* (the test kills the app here) */
#endif
    gStore = new sky::Store; gStore->open(std::move(c)); std::thread([] { for (;;) { const double d = gStore->step(now()); if (d != 0) gStore->wait(d); } }).detach();
}
JNI(jstring, storeNext)(JNIEnv* E, jclass) { sky::Fetch f; gStore->waitFetch(f); return E->NewStringUTF((std::to_string(f.job) + "\t" + std::to_string(f.most) + "\t" + f.path).c_str()); }
JNI(void, storeGot)(JNIEnv*, jclass, jint job, jint n) { gStore->got(job, uint64_t(n)); }
void filesAfresh() { gStore->afresh(); }
void filesComing(double& in, double& all) { if (gStore) gStore->coming(in, all); else in = all = 0; }
JNI(void, storeFetched)(JNIEnv* E, jclass, jint job, jint status, jbyteArray body) { sky::Bytes b(size_t(E->GetArrayLength(body))); E->GetByteArrayRegion(body, 0, jsize(b.size()), (jbyte*)b.data()); gStore->fetched(job, status, std::move(b)); }
JNI(jbyteArray, storeRead)(JNIEnv* E, jclass, jstring path) { /* for the page, on a thread of the web view's */
    sky::Bytes b; if (!storeWait(str(E, path), b)) return nullptr; jbyteArray r = E->NewByteArray(jsize(b.size())); E->SetByteArrayRegion(r, 0, jsize(b.size()), (const jbyte*)b.data()); return r;
}
JNI(jboolean, storeHas)(JNIEnv* E, jclass, jstring path) { return gStore->has(str(E, path)); }
JNI(void, storeAsk)(JNIEnv* E, jclass, jint id, jstring path, jdouble urgency) { fileAsk(uint32_t(id) | TEST, str(E, path).c_str(), urgency); }
JNI(void, storeCheck)(JNIEnv*, jclass) { gStore->check(); }
JNI(void, storeReport)(JNIEnv*, jclass) { gStore->call([] { LOG("store %s", gStore->report().c_str()); }); }
