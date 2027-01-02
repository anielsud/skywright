/* The drivers' compiled programs kept in one file between runs (native builds only: core_native.cpp hands it to Filament's
   Platform::setBlobFunc). A browser does this by itself.
     the file   a head { "SGPS", format, stamp, check }, then records { key bytes, value bytes, check of the value, check of these }, key, value
     stamp      who made them (the driver, and Filament's version): another one, and the file is begun again. Not what they were made from: a program's key is
                Filament's own hash of its shaders' text and constants (BlobCacheKey.cpp), so one that has changed has another key, and the rest are kept (#1088)
     its size   what is used again is written again at the end once it lies KEEP / 2 back, so what nobody asks for any more falls behind: a start that finds the file past FULL keeps its last KEEP
     a kill     in the middle of a write leaves a last record that is cut short: the next start drops it and writes on from there. Whatever
                else has gone wrong with a record's bytes shows in its check, and it is as if it weren't there (the program is made again)
   One process has it at a time (a second one goes without). Called from Filament's threads: everything is under one lock. */
#pragma once
#include <errno.h>
#include <fcntl.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/file.h>
#include <sys/stat.h>
#include <unistd.h>
#include <mutex>
#include <string>
#include <unordered_map>
#include <vector>

struct ShaderStore {
    struct Head { uint32_t magic, format; uint64_t stamp, check; };
    struct Rec { uint32_t key, value; uint64_t sum, check; };
    struct At { uint64_t off, sum; uint32_t size; };
    static constexpr uint32_t MAGIC = 0x53504753u, FORMAT = 1;
    static constexpr uint64_t MOST = 96ull << 20; /* (bytes: past this nothing more is kept) */
    uint64_t KEEP = 40ull << 20, FULL = 64ull << 20; /* (the test's own are smaller) */
    std::mutex lock; std::unordered_map<std::string, At> has; int fd = -1; uint64_t end = 0;
    uint32_t kept = 0, given = 0, missed = 0, dropped = 0, cut = 0; /* programs in the file; handed back; asked for and not there; the file begun again; bytes cut off its end */

    ~ShaderStore() { close(); }
    static uint64_t sumOf(const void* d, size_t n, uint64_t h = 0xcbf29ce484222325ull) {
        const uint8_t* p = (const uint8_t*)d; uint64_t w;
        for (; n >= 8; n -= 8, p += 8) { memcpy(&w, p, 8); h = (h ^ w) * 0x9E3779B97F4A7C15ull; h ^= h >> 29; }
        w = 0; memcpy(&w, p, n); h = (h ^ w ^ (uint64_t(n) << 56)) * 0x9E3779B97F4A7C15ull; return h ^ h >> 32;
    }
    static bool readAt(int f, void* d, size_t n, uint64_t at) { for (uint8_t* p = (uint8_t*)d; n;) { ssize_t k = pread(f, p, n, off_t(at)); if (k < 0 && errno == EINTR) continue; if (k <= 0) return false; p += k; n -= size_t(k); at += uint64_t(k); } return true; }
    static bool writeAt(int f, const void* d, size_t n, uint64_t at) { for (const uint8_t* p = (const uint8_t*)d; n;) { ssize_t k = pwrite(f, p, n, off_t(at)); if (k < 0 && errno == EINTR) continue; if (k <= 0) return false; p += k; n -= size_t(k); at += uint64_t(k); } return true; }

    bool open(const char* path, uint64_t stamp) {
        std::lock_guard<std::mutex> l(lock); shut(); kept = given = missed = dropped = cut = 0;
        fd = ::open(path, O_RDWR | O_CREAT | O_CLOEXEC, 0600); if (fd < 0) return false;
        if (flock(fd, LOCK_EX | LOCK_NB)) { ::close(fd); fd = -1; return false; }
        struct stat st; const uint64_t size = fstat(fd, &st) ? 0 : uint64_t(st.st_size); Head h{};
        const bool good = size >= sizeof h && readAt(fd, &h, sizeof h, 0) && h.magic == MAGIC && h.format == FORMAT && h.check == sumOf(&h, 16) && h.stamp == stamp;
        if (!good) {
            dropped = size != 0; h = Head{ MAGIC, FORMAT, stamp, 0 }; h.check = sumOf(&h, 16);
            if (ftruncate(fd, 0) || !writeAt(fd, &h, sizeof h, 0)) { shut(); return false; }
            end = sizeof h; return true;
        }
        std::string key; Rec r;
        for (end = sizeof h; end + sizeof r <= size;) {
            if (!readAt(fd, &r, sizeof r, end) || r.check != sumOf(&r, 16) || end + sizeof r + r.key + r.value > size) break;
            key.resize(r.key); if (!readAt(fd, key.data(), r.key, end + sizeof r)) break;
            has[key] = At{ end + sizeof r + r.key, r.sum, r.value }; end += sizeof r + r.key + r.value;
        }
        if (end < size) { cut = uint32_t(size - end); if (ftruncate(fd, off_t(end))) { shut(); return false; } }
        if (end > FULL) trim(path, h); kept = uint32_t(has.size()); return fd >= 0;
    }
    void close() { std::lock_guard<std::mutex> l(lock); shut(); }
    void put(const void* k, size_t nk, const void* v, size_t nv) {
        std::lock_guard<std::mutex> l(lock); add(k, nk, v, nv);
    }
    /* the value's size, 0 if it isn't there; written to v only if it fits (Platform.h) */
    size_t get(const void* k, size_t nk, void* v, size_t nv) {
        std::lock_guard<std::mutex> l(lock); std::string key((const char*)k, nk); auto it = has.find(key);
        if (it == has.end()) { missed++; return 0; }
        const At a = it->second; if (a.size > nv) return a.size;
        std::vector<uint8_t> b(a.size); /* (v only ever gets a whole, checked value) */
        if (!readAt(fd, b.data(), a.size, a.off) || sumOf(b.data(), a.size, sumOf(k, nk)) != a.sum) { has.erase(it); missed++; return 0; }
        memcpy(v, b.data(), a.size); given++; if (end - a.off > KEEP / 2) add(k, nk, v, a.size); return a.size;
    }
private:
    void add(const void* k, size_t nk, const void* v, size_t nv) {
        if (fd < 0 || !nv || end + sizeof(Rec) + nk + nv > MOST) return;
        Rec r{ uint32_t(nk), uint32_t(nv), sumOf(v, nv, sumOf(k, nk)), 0 }; r.check = sumOf(&r, 16);
        std::vector<uint8_t> b(sizeof r + nk + nv); memcpy(b.data(), &r, sizeof r); memcpy(b.data() + sizeof r, k, nk); memcpy(b.data() + sizeof r + nk, v, nv);
        if (!writeAt(fd, b.data(), b.size(), end)) { if (ftruncate(fd, off_t(end))) shut(); return; } /* (a full disk: as it was) */
        has[std::string((const char*)k, nk)] = At{ end + sizeof r + nk, r.sum, r.value }; end += b.size(); kept = uint32_t(has.size());
    }
    /* the last KEEP of it, in a file of its own that takes this one's place whole: killed at any moment, one of the two is there */
    void trim(const char* path, Head const& h) {
        const std::string other = std::string(path) + ".new"; const int f = ::open(other.c_str(), O_RDWR | O_CREAT | O_TRUNC | O_CLOEXEC, 0600); if (f < 0) return;
        std::unordered_map<std::string, At> now; uint64_t to = sizeof h; std::vector<uint8_t> b; bool good = !flock(f, LOCK_EX | LOCK_NB) && writeAt(f, &h, sizeof h, 0);
        for (auto const& [key, a] : has) {
            if (end - a.off > KEEP) continue; const uint64_t from = a.off - key.size() - sizeof(Rec); b.resize(size_t(a.off + a.size - from));
            if (!good || !readAt(fd, b.data(), b.size(), from) || !writeAt(f, b.data(), b.size(), to)) { good = false; break; }
            now[key] = At{ to + sizeof(Rec) + key.size(), a.sum, a.size }; to += b.size();
        }
        if (!good || rename(other.c_str(), path)) { ::close(f); unlink(other.c_str()); return; } /* (as it was: past MOST nothing more is kept) */
        ::close(fd); fd = f; has.swap(now); end = to;
    }
    void shut() { if (fd >= 0) ::close(fd); fd = -1; has.clear(); end = 0; }
};
