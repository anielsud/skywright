// The app's sound: kern/speaker.cpp makes the samples, AAudio takes them. What is played: the game tells it straight (run.cpp, kern/sound.h ears), the page what is its own (menus, the hangar, the volumes: src/audio.js Native).
//   the messages   a ring of numbers: whoever tells writes under a lock, the player reads with none. While nothing plays there is no reader: whoever tells hands them on, but for the one-shots, which would all go off at once later
//   the player     called by the system for samples, on a thread that must never wait. Made a little ahead (AHEAD): a processor that is busy isn't heard
//   the keeper     makes the mixer and has the recordings opened (Android's own Opus decoder). It never ends: the mixer's memory is its (kern/mem.h)
//   the output     opened, shut, and opened again when it goes (headphones out), by a thread of its own
#include "speakerHost.h"
#include "frame.h"
#include "store.h"
#include "../../../kern/soundRow.h"
#include <aaudio/AAudio.h>
#include <android/log.h>
#include <algorithm>
#include <atomic>
#include <condition_variable>
#include <cmath>
#include <cstring>
#include <ctime>
#include <deque>
#include <map>
#include <media/NdkMediaCodec.h>
#include <mutex>
#include <sys/resource.h>
#include <thread>
#include <unistd.h>
#include <vector>
#define LOG(...) __android_log_print(ANDROID_LOG_INFO, "SkyFrame", __VA_ARGS__)
struct Speaker;
extern "C" { Speaker* speaker_skNew(float rate, uint32_t seed); int16_t* speaker_skRoom(Speaker*, int k, int n); void speaker_skClip(Speaker*, int k, int n); void speaker_skSame(Speaker*, int k, int of); void speaker_skTold(Speaker*, const float* m, int n); void speaker_skRender(Speaker*, float* o, int n); double speaker_skAsk(const Speaker*, int k); void kernThreadBegin(); }
bool storeWait(const std::string& path, sky::Bytes& out); // (store_app.cpp)
namespace {
constexpr int RATE = 48000, AHEAD = RATE * 6 / 100; constexpr uint32_t ROOM = 1 << 16, MOST = 2048; enum { SHOTS = 9, BIRD = 12, FAR = 14 }; // (AHEAD: samples; a message is a row at most; speaker.cpp Post: up to SHOTS and from BIRD to FAR they are one-shots)
Speaker* S = nullptr; std::atomic<bool> gMade{false}, gReady{false}, gFront{true}, gLost{false}; std::atomic<uint32_t> gIn{0}, gOut{0}; float gRing[ROOM]; std::mutex gTell, gKeep; std::condition_variable gWoken; bool gPlaying = false; /* (under gTell) */
AAudioStream* gStream = nullptr; std::atomic<uint32_t> gFrames{0}, gDropped{0}; std::atomic<float> gPeak{0}; std::atomic<int> gGaps{0}; std::atomic<int> gClips{0}, gOpened{0}, gLeft{0};

static_assert(sizeof(SoundRow) / 4 + 1 <= MOST); // (one longer would never be heard: no engine, no wind)
// all that has been told, into the mixer: by the player, or by who tells while there is none
void hear() {
    float m[MOST]; uint32_t at = gOut.load(std::memory_order_relaxed); const uint32_t end = gIn.load(std::memory_order_acquire);
    while (at != end) { const uint32_t n = uint32_t(gRing[at++ & (ROOM - 1)]); for (uint32_t i = 0; i < n; i++) m[i] = gRing[at++ & (ROOM - 1)]; speaker_skTold(S, m, int(n)); }
    gOut.store(at, std::memory_order_release);
}
aaudio_data_callback_result_t play(AAudioStream* s, void*, void* to, int32_t n) {
#ifdef __aarch64__
    uint64_t f; asm volatile("mrs %0, fpcr" : "=r"(f)); if (!(f >> 24 & 1)) asm volatile("msr fpcr, %0" : : "r"(f | 1ull << 24)); /* (numbers too small to hear are none: an echo dying away costs no more than a loud one) */
#endif
    hear(); float* o = (float*)to; speaker_skRender(S, o, n); float top = 0; for (int i = 0; i < n * 2; i++) top = std::max(top, std::abs(o[i])); gPeak.store(top, std::memory_order_relaxed); gFrames.fetch_add(uint32_t(n), std::memory_order_relaxed); gGaps.store(AAudioStream_getXRunCount(s), std::memory_order_relaxed); return AAUDIO_CALLBACK_RESULT_CONTINUE;
}
void wake() { { std::lock_guard<std::mutex> l(gKeep); } gWoken.notify_one(); }
void lost(AAudioStream*, void*, aaudio_result_t e) { LOG("sound: the output went: %s", AAudio_convertResultToText(e)); gLost = true; wake(); }

// ---- the output (the keeper's)
void shut() {
    if (!gStream) return; AAudioStream_requestStop(gStream); AAudioStream_close(gStream); gStream = nullptr; /* (once closed it is called no more) */ std::lock_guard<std::mutex> l(gTell); gPlaying = false; hear();
}
bool open() {
    AAudioStreamBuilder* b = nullptr; if (AAudio_createStreamBuilder(&b) != AAUDIO_OK) return false; AAudioStreamBuilder_setDirection(b, AAUDIO_DIRECTION_OUTPUT); AAudioStreamBuilder_setFormat(b, AAUDIO_FORMAT_PCM_FLOAT); AAudioStreamBuilder_setChannelCount(b, 2); AAudioStreamBuilder_setSampleRate(b, RATE);
    AAudioStreamBuilder_setPerformanceMode(b, AAUDIO_PERFORMANCE_MODE_NONE); AAudioStreamBuilder_setUsage(b, AAUDIO_USAGE_GAME); AAudioStreamBuilder_setContentType(b, AAUDIO_CONTENT_TYPE_SONIFICATION); AAudioStreamBuilder_setBufferCapacityInFrames(b, AHEAD * 2); AAudioStreamBuilder_setDataCallback(b, play, nullptr); AAudioStreamBuilder_setErrorCallback(b, lost, nullptr);
    AAudioStream* s = nullptr; aaudio_result_t r = AAudioStreamBuilder_openStream(b, &s); AAudioStreamBuilder_delete(b); if (r != AAUDIO_OK) { LOG("sound: no output: %s", AAudio_convertResultToText(r)); return false; }
    AAudioStream_setBufferSizeInFrames(s, std::max(AHEAD, AAudioStream_getFramesPerBurst(s) * 2)); gLost = false; { std::lock_guard<std::mutex> l(gTell); hear(); gPlaying = true; } r = AAudioStream_requestStart(s); gStream = s; gOpened++;
    LOG("sound: open, %d ahead of %d, %d at a time", AAudioStream_getBufferSizeInFrames(s), AAudioStream_getBufferCapacityInFrames(s), AAudioStream_getFramesPerBurst(s)); if (r != AAUDIO_OK) { shut(); return false; } return true;
}

// ---- a recording (Ogg Opus) as samples: one channel, 16 bits, exactly as long as the file says (its last page's count less what the decoder needs to start: a loop with anything more or less on its end would click).
// Its packets are read here: Android's own reader of such files left out up to ten of the last. After them the last goes in a few times more (EXTRA), so that whatever the decoder keeps back at the end is none of the sound's
bool samples(const sky::Bytes& file, std::vector<int16_t>& out) {
    std::vector<sky::Bytes> packets; int64_t count = 0; bool part = false;
    for (size_t at = 0; at + 27 <= file.size();) {
        if (memcmp(&file[at], "OggS", 4)) return false; const size_t n = file[at + 26]; if (at + 27 + n > file.size()) return false; int64_t c; memcpy(&c, &file[at + 6], 8); if (c > 0) count = c; const uint8_t* lace = &file[at + 27]; size_t p = at + 27 + n;
        for (size_t k = 0; k < n; k++) { if (p + lace[k] > file.size()) return false; if (!part) packets.emplace_back(); packets.back().insert(packets.back().end(), file.begin() + long(p), file.begin() + long(p + lace[k])); p += lace[k]; part = lace[k] == 255; } at = p; }
    if (packets.size() < 3 || packets[0].size() < 19 || memcmp(packets[0].data(), "OpusHead", 8)) return false; const sky::Bytes& head = packets[0]; const int64_t skip = head[10] | head[11] << 8; if (count <= skip || count - skip > int64_t(RATE) * 120) return false; const size_t want = size_t(count - skip), EXTRA = 12, all = packets.size() - 2 + EXTRA;
    const int64_t delay = skip * 1000000000 / RATE, roll = 80000000; AMediaFormat* f = AMediaFormat_new(); AMediaFormat_setString(f, AMEDIAFORMAT_KEY_MIME, "audio/opus"); AMediaFormat_setInt32(f, AMEDIAFORMAT_KEY_SAMPLE_RATE, RATE); int wide = head[9]; AMediaFormat_setInt32(f, AMEDIAFORMAT_KEY_CHANNEL_COUNT, wide);
    AMediaFormat_setBuffer(f, "csd-0", head.data(), head.size()); AMediaFormat_setBuffer(f, "csd-1", &delay, 8); AMediaFormat_setBuffer(f, "csd-2", &roll, 8); AMediaCodec* c = AMediaCodec_createDecoderByType("audio/opus"); out.clear(); out.reserve(want); size_t made = 0;
    if (c && AMediaCodec_configure(c, f, nullptr, nullptr, 0) == AMEDIA_OK && AMediaCodec_start(c) == AMEDIA_OK) {
        size_t fed = 0; for (int idle = 0; idle < 400 && out.size() < want;) {
            while (fed <= all) { /* (as many as it takes: one at a time, waiting for each, opening them all took a tablet 45 s) */ const ssize_t i = AMediaCodec_dequeueInputBuffer(c, 0); if (i < 0) break; size_t room, n = 0; uint8_t* b = AMediaCodec_getInputBuffer(c, size_t(i), &room); if (fed < all) { const sky::Bytes& q = packets[std::min(fed + 2, packets.size() - 1)]; n = std::min(room, q.size()); memcpy(b, q.data(), n); } AMediaCodec_queueInputBuffer(c, size_t(i), 0, n, fed * 20000, fed == all ? AMEDIACODEC_BUFFER_FLAG_END_OF_STREAM : 0); fed++; }
            AMediaCodecBufferInfo q; const ssize_t o = AMediaCodec_dequeueOutputBuffer(c, &q, 5000); if (o == AMEDIACODEC_INFO_OUTPUT_FORMAT_CHANGED) { AMediaFormat* g = AMediaCodec_getOutputFormat(c); AMediaFormat_getInt32(g, AMEDIAFORMAT_KEY_CHANNEL_COUNT, &wide); AMediaFormat_delete(g); continue; } if (o < 0) { idle++; continue; } idle = 0;
            size_t room; const int16_t* p = (const int16_t*)(AMediaCodec_getOutputBuffer(c, size_t(o), &room) + q.offset); const size_t w = size_t(std::max(1, wide)), n = size_t(q.size) / 2 / w; made += n; for (size_t i = 0; i < n && out.size() < want; i++) { int v = 0; for (size_t k = 0; k < w; k++) v += p[i * w + k]; out.push_back(int16_t(v / int(w))); }
            AMediaCodec_releaseOutputBuffer(c, size_t(o), false); if (q.flags & AMEDIACODEC_BUFFER_FLAG_END_OF_STREAM) break; } }
    if (c) { AMediaCodec_stop(c); AMediaCodec_delete(c); } AMediaFormat_delete(f); if (out.size() < want) LOG("sound: %zu samples of %zu", made, want); return out.size() == want;
}
// the output as it should be: open in front, shut behind, opened again when it went. A thread of its own: nothing it waits for holds it up
bool settled() { return !gLost && gFront == (gStream != nullptr); }
void output() {
    for (;;) { if (gLost) shut(); const bool want = gFront; if (want && !gStream) open(); else if (!want && gStream) shut(); std::unique_lock<std::mutex> l(gKeep); if (settled()) gWoken.wait(l, [] { return !settled(); }); else gWoken.wait_for(l, std::chrono::seconds(2)); /* (it couldn't be opened: again) */ }
}
// the recordings not opened yet, those it can (the rest: not had, with no network): so many at once, each put in by the keeper, whose memory it is
constexpr int AT_ONCE = 3;
void record(std::map<std::string, std::vector<int>>& left) {
    struct Got { std::string name; std::vector<int16_t> x; }; std::mutex m; std::condition_variable came; std::deque<Got> got; std::vector<std::string> todo; for (auto& q : left) todo.push_back(q.first); std::stable_partition(todo.begin(), todo.end(), [](const std::string& n) { return n.rfind("ws_", 0) == 0 || n == "amb_hangar"; }); /* (the hangar's first: it's what is there first) */ const size_t many = todo.size(); std::atomic<size_t> next{0}; std::vector<std::thread> T;
    for (int k = 0; k < AT_ONCE; k++) T.emplace_back([&] { setpriority(PRIO_PROCESS, 0, 10); for (size_t i; (i = next++) < many;) { sky::Bytes b; Got g{ todo[i], {} }; if (!storeWait("assets/sfx/" + g.name + ".ogg", b) || !samples(b, g.x)) { LOG("sound: %s not opened", g.name.c_str()); g.x.clear(); } { std::lock_guard<std::mutex> l(m); got.push_back(std::move(g)); } came.notify_one(); } });
    for (size_t k = 0; k < many; k++) {
        Got g; { std::unique_lock<std::mutex> l(m); came.wait(l, [&] { return !got.empty(); }); g = std::move(got.front()); got.pop_front(); } if (g.x.empty()) continue;
        const std::vector<int>& at = left[g.name]; const int n = int(g.x.size()); int16_t* to = speaker_skRoom(S, at[0], n); if (!to) continue; memcpy(to, g.x.data(), size_t(n) * 2); speaker_skClip(S, at[0], n); for (size_t q = 1; q < at.size(); q++) speaker_skSame(S, at[q], at[0]); gClips++; gLeft--; left.erase(g.name); }
    for (auto& t : T) t.join();
}
void keep(std::vector<std::string> names) {
    setpriority(PRIO_PROCESS, 0, 10); /* (opening the recordings gives way to the game; the player's thread is the system's) */ kernThreadBegin(); { Speaker* made = speaker_skNew(RATE, uint32_t(time(nullptr)) | 1); std::lock_guard<std::mutex> l(gTell); S = made; hear(); gMade = true; }
    std::map<std::string, std::vector<int>> left; for (size_t k = 0; k < names.size(); k++) if (!names[k].empty()) left[names[k]].push_back(int(k)); gLeft = int(left.size()); std::thread(output).detach(); const auto t0 = std::chrono::steady_clock::now();
    for (;;) {
        if (!left.empty()) record(left); if (!gReady) { LOG("sound: %d recordings in %.1f s, %d not had", gClips.load(), std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count(), gLeft.load()); gReady = true; }
        if (left.empty()) for (;;) pause(); /* (its memory is the mixer's: it never ends) */ sleep(30);
    }
}
}
void soundTell(const float* m, int n) {
    if (n <= 0) return; if (n > int(MOST)) { gDropped++; return; } const int k = int(m[0]); std::lock_guard<std::mutex> l(gTell); if (!gPlaying && ((k > 0 && k <= SHOTS) || (k >= BIRD && k <= FAR))) return;
    const uint32_t at = gIn.load(std::memory_order_relaxed), used = at - gOut.load(std::memory_order_acquire); if (used + uint32_t(n) + 1 > (k == 0 ? ROOM / 2 : ROOM)) { gDropped++; return; } /* (a frame's numbers can be missed, the next has them all; what starts and stops keeps its room) */
    gRing[at & (ROOM - 1)] = float(n); for (int i = 0; i < n; i++) gRing[(at + 1 + uint32_t(i)) & (ROOM - 1)] = m[i]; gIn.store(at + 1 + uint32_t(n), std::memory_order_release); if (!gPlaying && gMade) hear();
} // (told before there is a mixer: kept for it, the volumes come first of all)
void soundOpen(const std::string& names) {
    static std::once_flag once; std::call_once(once, [&] { std::vector<std::string> L(1); for (char c : names) if (c == ' ') L.emplace_back(); else L.back() += c; std::thread(keep, std::move(L)).detach(); });
}
void soundFront(bool on) { gFront = on; wake(); }
bool soundReady() { return gReady; }
std::string soundSays() { char b[240]; snprintf(b, sizeof b, "{\"on\":%d,\"clips\":%d,\"left\":%d,\"played\":%u,\"peak\":%.4f,\"gaps\":%d,\"dropped\":%u,\"opened\":%d,\"voices\":%.0f,\"loud\":%.4f}", gPlaying, gClips.load(), gLeft.load(), gFrames.load(), gPeak.load(), gGaps.load(), gDropped.load(), gOpened.load(), gMade ? speaker_skAsk(S, 2) : 0, gMade ? speaker_skAsk(S, 0) : 0.0); return b; }
