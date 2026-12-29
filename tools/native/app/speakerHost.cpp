// The app's sound: kern/speaker.cpp makes the samples, AAudio takes them. What is played: the game tells it straight (run.cpp, kern/sound.h ears), the page what is its own (menus, the hangar, the volumes: src/audio.js Native).
//   the messages   a ring of numbers: whoever tells writes under a lock, the player reads with none. While nothing plays there is no reader: whoever tells hands them on, but for the one-shots, which would all go off at once later
//   the player     called by the system for samples, on a thread that must never wait. Made a little ahead (AHEAD): a processor that is busy isn't heard
//   the keeper     one thread for all that is slow: it makes the mixer, opens the recordings (Android's own Opus reader), opens the output, and again when that goes (headphones out). It never ends: the mixer's memory is its (kern/mem.h)
#include "speakerHost.h"
#include "frame.h"
#include "store.h"
#include <aaudio/AAudio.h>
#include <android/log.h>
#include <atomic>
#include <condition_variable>
#include <cmath>
#include <cstring>
#include <ctime>
#include <map>
#include <media/NdkMediaCodec.h>
#include <media/NdkMediaDataSource.h>
#include <media/NdkMediaExtractor.h>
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
constexpr int RATE = 48000, AHEAD = RATE * 6 / 100; constexpr uint32_t ROOM = 1 << 16, MOST = 1024; enum { SHOTS = 9, BIRD = 12, FAR = 14 }; // (AHEAD: samples; a message is a row at most, about 920; speaker.cpp Post: up to SHOTS and from BIRD to FAR they are one-shots)
Speaker* S = nullptr; std::atomic<bool> gMade{false}, gReady{false}, gFront{true}, gLost{false}; std::atomic<uint32_t> gIn{0}, gOut{0}; float gRing[ROOM]; std::mutex gTell, gKeep; std::condition_variable gWoken; bool gPlaying = false; /* (under gTell) */
AAudioStream* gStream = nullptr; std::atomic<uint32_t> gFrames{0}, gDropped{0}; std::atomic<float> gPeak{0}; std::atomic<int> gGaps{0}; std::atomic<int> gClips{0}, gOpened{0}, gLeft{0};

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

// ---- a recording (Ogg Opus) as samples: one channel, 16 bits, exactly as long as the file says (its last page's count less what the reader needs to start: a loop with the codec's own end on it would click)
bool samples(const sky::Bytes& file, std::vector<int16_t>& out) {
    const auto find = [&](const char* w, bool last) { const size_t n = strlen(w); size_t at = file.size(); for (size_t i = 0; i + n <= file.size(); i++) if (!memcmp(&file[i], w, n)) { at = i; if (!last) break; } return at; };
    const size_t head = find("OpusHead", false), page = find("OggS", true); if (head + 12 > file.size() || page + 14 > file.size()) return false; int64_t count; memcpy(&count, &file[page + 6], 8); const size_t want = size_t(std::max<int64_t>(0, count - (file[head + 10] | file[head + 11] << 8))); if (!want || want > size_t(RATE) * 120) return false;
    AMediaDataSource* d = AMediaDataSource_new(); AMediaDataSource_setUserdata(d, (void*)&file); AMediaDataSource_setGetSize(d, [](void* f) { return ssize_t(((sky::Bytes*)f)->size()); }); AMediaDataSource_setClose(d, [](void*) {});
    AMediaDataSource_setReadAt(d, [](void* f, off64_t at, void* to, size_t n) -> ssize_t { const auto& b = *(sky::Bytes*)f; if (at < 0 || size_t(at) >= b.size()) return -1; n = std::min(n, b.size() - size_t(at)); memcpy(to, &b[size_t(at)], n); return ssize_t(n); });
    AMediaExtractor* x = AMediaExtractor_new(); AMediaCodec* c = nullptr; out.clear(); out.reserve(want); int wide = 1; bool ok = false;
    if (AMediaExtractor_setDataSourceCustom(x, d) == AMEDIA_OK && AMediaExtractor_getTrackCount(x) > 0) {
        AMediaFormat* f = AMediaExtractor_getTrackFormat(x, 0); const char* mime = nullptr; AMediaFormat_getString(f, AMEDIAFORMAT_KEY_MIME, &mime); AMediaFormat_getInt32(f, AMEDIAFORMAT_KEY_CHANNEL_COUNT, &wide); if (mime) c = AMediaCodec_createDecoderByType(mime);
        if (c && AMediaCodec_configure(c, f, nullptr, nullptr, 0) == AMEDIA_OK && AMediaCodec_start(c) == AMEDIA_OK) {
            AMediaExtractor_selectTrack(x, 0); bool fed = false; for (int idle = 0; idle < 400;) {
                if (!fed) { const ssize_t i = AMediaCodec_dequeueInputBuffer(c, 0); if (i >= 0) { size_t room; uint8_t* b = AMediaCodec_getInputBuffer(c, size_t(i), &room); const ssize_t n = AMediaExtractor_readSampleData(x, b, room); fed = n < 0; AMediaCodec_queueInputBuffer(c, size_t(i), 0, size_t(std::max<ssize_t>(n, 0)), uint64_t(std::max<int64_t>(0, AMediaExtractor_getSampleTime(x))), fed ? AMEDIACODEC_BUFFER_FLAG_END_OF_STREAM : 0); if (!fed) AMediaExtractor_advance(x); } }
                AMediaCodecBufferInfo q; const ssize_t o = AMediaCodec_dequeueOutputBuffer(c, &q, 5000); if (o == AMEDIACODEC_INFO_OUTPUT_FORMAT_CHANGED) { AMediaFormat* g = AMediaCodec_getOutputFormat(c); AMediaFormat_getInt32(g, AMEDIAFORMAT_KEY_CHANNEL_COUNT, &wide); AMediaFormat_delete(g); continue; } if (o < 0) { idle++; continue; } idle = 0;
                size_t room; const int16_t* p = (const int16_t*)(AMediaCodec_getOutputBuffer(c, size_t(o), &room) + q.offset); const size_t n = size_t(q.size) / 2 / size_t(std::max(1, wide)); for (size_t i = 0; i < n && out.size() < want; i++) { int v = 0; for (int k = 0; k < wide; k++) v += p[i * size_t(wide) + size_t(k)]; out.push_back(int16_t(v / wide)); }
                AMediaCodec_releaseOutputBuffer(c, size_t(o), false); if (q.flags & AMEDIACODEC_BUFFER_FLAG_END_OF_STREAM) break; }
            ok = out.size() + 1200 >= want; } /* (its last packet's end may be short) */
        AMediaFormat_delete(f); }
    if (c) { AMediaCodec_stop(c); AMediaCodec_delete(c); } AMediaExtractor_delete(x); AMediaDataSource_delete(d); if (!ok) LOG("sound: %zu samples of %zu", out.size(), want); return ok;
}
// the output as it should be: open in front, shut behind, opened again when it went
void settle() { if (gLost) shut(); const bool want = gFront; if (want && !gStream) open(); else if (!want && gStream) shut(); }
bool settled() { return !gLost && gFront == (gStream != nullptr); }
// the recordings not opened yet, those it can (the rest: not had, with no network)
void record(std::map<std::string, std::vector<int>>& left) {
    for (auto it = left.begin(); it != left.end();) {
        if (!settled()) settle();
        sky::Bytes b; std::vector<int16_t> x; if (!storeWait("assets/sfx/" + it->first + ".ogg", b) || !samples(b, x)) { LOG("sound: %s not opened", it->first.c_str()); ++it; continue; }
        const auto& at = it->second; const int n = int(x.size()); int16_t* to = speaker_skRoom(S, at[0], n); if (!to) { ++it; continue; } memcpy(to, x.data(), size_t(n) * 2); speaker_skClip(S, at[0], n); for (size_t k = 1; k < at.size(); k++) speaker_skSame(S, at[k], at[0]); gClips++; it = left.erase(it);
    }
}
void keep(std::vector<std::string> names) {
    setpriority(PRIO_PROCESS, 0, 10); /* (opening the recordings gives way to the game; the player's thread is the system's) */ kernThreadBegin(); S = speaker_skNew(RATE, uint32_t(time(nullptr)) | 1); gMade = true; std::map<std::string, std::vector<int>> left; for (size_t k = 0; k < names.size(); k++) if (!names[k].empty()) left[names[k]].push_back(int(k));
    for (;;) {
        settle(); if (!left.empty()) { record(left); gLeft = int(left.size()); } if (!gReady) { LOG("sound: %d recordings, %d not had", gClips.load(), gLeft.load()); gReady = true; }
        std::unique_lock<std::mutex> l(gKeep); const auto odd = [] { return !settled(); }; if (odd()) gWoken.wait_for(l, std::chrono::seconds(2)); /* (it couldn't be opened: again) */ else if (left.empty()) gWoken.wait(l, odd); else gWoken.wait_for(l, std::chrono::seconds(30), odd);
    }
}
}
void soundTell(const float* m, int n) {
    if (!gMade || n <= 0 || n > int(MOST)) return; const int k = int(m[0]); std::lock_guard<std::mutex> l(gTell); if (!gPlaying && ((k > 0 && k <= SHOTS) || (k >= BIRD && k <= FAR))) return;
    const uint32_t at = gIn.load(std::memory_order_relaxed), used = at - gOut.load(std::memory_order_acquire); if (used + uint32_t(n) + 1 > (k == 0 ? ROOM / 2 : ROOM)) { gDropped++; return; } /* (a frame's numbers can be missed, the next has them all; what starts and stops keeps its room) */
    gRing[at & (ROOM - 1)] = float(n); for (int i = 0; i < n; i++) gRing[(at + 1 + uint32_t(i)) & (ROOM - 1)] = m[i]; gIn.store(at + 1 + uint32_t(n), std::memory_order_release); if (!gPlaying) hear();
}
void soundOpen(const std::string& names) {
    static std::once_flag once; std::call_once(once, [&] { std::vector<std::string> L(1); for (char c : names) if (c == ' ') L.emplace_back(); else L.back() += c; std::thread(keep, std::move(L)).detach(); });
}
void soundFront(bool on) { gFront = on; wake(); }
bool soundReady() { return gReady; }
std::string soundSays() { char b[200]; snprintf(b, sizeof b, "{\"on\":%d,\"clips\":%d,\"left\":%d,\"played\":%u,\"peak\":%.4f,\"gaps\":%d,\"dropped\":%u,\"opened\":%d,\"voices\":%.0f}", gPlaying, gClips.load(), gLeft.load(), gFrames.load(), gPeak.load(), gGaps.load(), gDropped.load(), gOpened.load(), gMade ? speaker_skAsk(S, 2) : 0.0); return b; }
