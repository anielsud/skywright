// The store (store.h): what to fetch and when, the hash check, the writing and the reading. Portable.
#include "store.h"
#include <algorithm>
#include <chrono>
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>
#include <unordered_set>
#include <zlib.h>
namespace sky {
static const char* MANIFEST = "assets/manifest.json"; static const uint64_t MANIFEST_MOST = 64u << 20; static const double MOST = 4e9; /* (no file or pack is bigger) */

std::string hashOf(const uint8_t* p, size_t n) {
    uint32_t h[5] = { 0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0 };
    auto block = [&](const uint8_t* b) {
        uint32_t w[80]; for (int i = 0; i < 16; i++) w[i] = uint32_t(b[4 * i]) << 24 | b[4 * i + 1] << 16 | b[4 * i + 2] << 8 | b[4 * i + 3];
        auto rol = [](uint32_t v, int k) { return v << k | v >> (32 - k); }; for (int i = 16; i < 80; i++) w[i] = rol(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
        uint32_t a = h[0], c = h[2], d = h[3], e = h[4], bb = h[1];
        for (int i = 0; i < 80; i++) { const uint32_t f = i < 20 ? (bb & c) | (~bb & d) : i < 40 ? bb ^ c ^ d : i < 60 ? (bb & c) | (bb & d) | (c & d) : bb ^ c ^ d, k = i < 20 ? 0x5a827999 : i < 40 ? 0x6ed9eba1 : i < 60 ? 0x8f1bbcdc : 0xca62c1d6, t = rol(a, 5) + f + e + k + w[i]; e = d; d = c; c = rol(bb, 30); bb = a; a = t; }
        h[0] += a; h[1] += bb; h[2] += c; h[3] += d; h[4] += e;
    };
    size_t i = 0; for (; i + 64 <= n; i += 64) block(p + i);
    uint8_t tail[128] = {}; const size_t r = n - i, len = r + 9 > 64 ? 128 : 64; if (r) memcpy(tail, p + i, r); tail[r] = 0x80; for (int k = 0; k < 8; k++) tail[len - 1 - k] = uint8_t((uint64_t(n) * 8) >> (8 * k));
    block(tail); if (len == 128) block(tail + 64);
    static const char* X = "0123456789abcdef"; std::string s(12, '0'); for (int k = 0; k < 12; k++) s[k] = X[(h[k / 8] >> (28 - 4 * (k % 8))) & 15]; return s;
}

// ---- the manifest: just enough JSON for it (anything it doesn't know is passed over)
namespace {
struct Json {
    const char *p, *end; bool bad = false; int depth = 0;
    void space() { while (p < end && (*p == ' ' || *p == '\n' || *p == '\r' || *p == '\t')) p++; }
    bool eat(char c) { space(); if (p < end && *p == c) { p++; return true; } return false; }
    void need(char c) { if (!eat(c)) bad = true; }
    double whole(double least, double most) { const double v = number(); if (!(v >= least && v <= most)) { bad = true; return 0; } return v; }
    std::string text() {
        std::string s; need('"'); while (!bad) { if (p >= end) { bad = true; break; } char c = *p++; if (c == '"') break; if (c != '\\') { s += c; continue; } if (p >= end) { bad = true; break; } c = *p++;
            if (c == 'u') { if (end - p < 4) { bad = true; break; } unsigned v = 0; for (int i = 0; i < 4; i++) { const char h = *p++; v = v * 16 + (h <= '9' ? h - '0' : (h | 32) - 'a' + 10); } if (v < 0x80) s += char(v); else if (v < 0x800) { s += char(0xc0 | v >> 6); s += char(0x80 | (v & 63)); } else { s += char(0xe0 | v >> 12); s += char(0x80 | ((v >> 6) & 63)); s += char(0x80 | (v & 63)); } }
            else s += c == 'n' ? '\n' : c == 't' ? '\t' : c; }
        return s;
    }
    double number() { space(); const char* a = p; bool neg = p < end && *p == '-'; if (neg) p++; double v = 0; while (p < end && *p >= '0' && *p <= '9') v = v * 10 + (*p++ - '0'); if (p < end && *p == '.') { p++; double k = 0.1; while (p < end && *p >= '0' && *p <= '9') { v += (*p++ - '0') * k; k /= 10; } } if (p < end && (*p == 'e' || *p == 'E')) { p++; if (p < end && (*p == '+' || *p == '-')) p++; while (p < end && *p >= '0' && *p <= '9') p++; } if (p == a) bad = true; return neg ? -v : v; }
    template <class F> void list(F f) { need('['); if (eat(']')) return; while (!bad) { f(); if (eat(']')) break; need(','); } }
    void skip() { space(); if (p >= end || ++depth > 32) { bad = true; return; } if (*p == '"') text(); else if (*p == '[') list([&] { skip(); }); else if (*p == '{') { p++; if (!eat('}')) while (!bad) { text(); need(':'); skip(); if (eat('}')) break; need(','); } } else if (*p == 't' || *p == 'n') p += 4; else if (*p == 'f') p += 5; else number(); if (p > end) bad = true; depth--; }
};
// a name the set gives a file: a plain relative path (it goes into an address and into the APK's folder)
bool plain(const std::string& p) {
    if (p.empty() || p.size() > 300) return false; size_t a = 0; for (size_t i = 0; i <= p.size(); i++) { if (i < p.size()) { const unsigned char c = p[i]; if (c < 32 || c == 127 || c == '\\') return false; if (c != '/') continue; } const std::string part = p.substr(a, i - a); if (part.empty() || part == "." || part == "..") return false; a = i + 1; } return true;
}
bool hex12(const std::string& s) { return s.size() == 12 && s.find_first_not_of("0123456789abcdef") == std::string::npos; }
bool pagesOwn(const std::string& p) { return p.rfind("assets/", 0) != 0 && p.rfind("tex/", 0) != 0; }
std::string forUrl(const std::string& p) { static const char* X = "0123456789ABCDEF"; std::string s; for (unsigned char c : p) if (isalnum(c) || strchr("/._~-", c)) s += char(c); else { s += '%'; s += X[c >> 4]; s += X[c & 15]; } return s; }
bool readAll(const std::string& file, Bytes& out) {
    const int fd = ::open(file.c_str(), O_RDONLY); if (fd < 0) return false; struct stat st; bool ok = fstat(fd, &st) == 0; if (ok) { out.resize(size_t(st.st_size)); size_t n = 0; while (n < out.size()) { const ssize_t r = ::read(fd, out.data() + n, out.size() - n); if (r <= 0) break; n += size_t(r); } ok = n == out.size(); } close(fd); return ok;
}
void syncDir(const std::string& d) { const int fd = ::open(d.c_str(), O_RDONLY); if (fd >= 0) { fsync(fd); close(fd); } }
// the manifest's "zip", read by itself once the rest is: where a gzipped file really is (the pack its entry in files names is the file by itself)
template <class Entry> bool zipAt(const uint8_t* data, size_t n, std::map<std::string, Entry>& files) {
    Json j{ (const char*)data, (const char*)data + n }; j.need('{');
    while (!j.bad) {
        const std::string k = j.text(); j.need(':');
        if (k != "zip") j.skip();
        else { j.need('{'); if (!j.eat('}')) while (!j.bad) { const std::string path = j.text(); j.need(':'); j.need('['); const int pack = int(j.whole(0, 1e6)); j.need(','); const uint64_t off = uint64_t(j.whole(0, MOST)); j.need(','); const uint64_t size = uint64_t(j.whole(1, MOST)); j.need(']'); const auto f = files.find(path); if (f != files.end()) f->second.pack = pack, f->second.off = off, f->second.zip = size; if (j.eat('}')) break; j.need(','); } }
        if (j.eat('}')) break; j.need(',');
    }
    return !j.bad;
}
// n gzipped bytes as the size they must be; false: broken, or another size
bool unzip(const uint8_t* p, size_t n, size_t size, Bytes& out) {
    z_stream z{}; if (inflateInit2(&z, 31) != Z_OK) return false; out.resize(size + 1); z.next_in = (Bytef*)p; z.avail_in = uInt(n); z.next_out = out.data(); z.avail_out = uInt(out.size());
    const bool ok = inflate(&z, Z_FINISH) == Z_STREAM_END && z.total_out == size; inflateEnd(&z); out.resize(size); return ok;
}
template <class F> void eachFile(const std::string& d, F f) { DIR* D = opendir(d.c_str()); if (!D) return; while (dirent* e = readdir(D)) if (e->d_name[0] != '.') f(std::string(e->d_name)); closedir(D); }
}

Store::SetP Store::parse(const uint8_t* data, size_t n) {
    Json j{ (const char*)data, (const char*)data + n }; auto s = std::make_shared<Set>(); bool files = false; j.need('{');
    while (!j.bad) {
        const std::string k = j.text(); j.need(':');
        if (k == "files") { files = true; j.list([&] { Entry e; j.need('['); const std::string path = j.text(); j.need(','); e.size = uint64_t(j.whole(0, MOST)); j.need(','); e.hash = j.text(); j.need(','); e.pack = int(j.whole(-1, 1e6)); j.need(','); e.off = uint64_t(j.whole(0, MOST)); j.need(']'); if (!hex12(e.hash) || !plain(path)) j.bad = true; s->files[path] = e; }); }
        else if (k == "packs") j.list([&] { Pack q; j.need('['); q.path = j.text(); j.need(','); q.size = uint64_t(j.whole(0, MOST)); while (!j.bad && j.eat(',')) j.skip(); j.need(']'); if (!plain(q.path)) j.bad = true; s->packs.push_back(q); });
        else if (k == "page") j.list([&] { Entry e; j.need('['); const std::string path = j.text(); j.need(','); e.size = uint64_t(j.whole(0, MOST)); j.need(','); e.hash = j.text(); j.need(']'); if (!hex12(e.hash) || !plain(path)) j.bad = true; s->files[path] = e; }); // (in no pack: each by itself)
        else if (k == "core") s->core = int(j.whole(0, 1e9));
        else j.skip();
        if (j.eat('}')) break; j.need(',');
    }
    if (j.bad || !files || !zipAt(data, n, s->files)) return nullptr;
    for (auto& f : s->files) { Entry& e = f.second; if (e.pack < 0) continue; if (size_t(e.pack) >= s->packs.size() || e.off + (e.zip ? e.zip : e.size) > s->packs[e.pack].size) return nullptr; s->packs[e.pack].files.push_back(&f.first); }
    s->version = hashOf(data, n); return s;
}

// ---- the disk
void Store::scan() {
    mkdir(cfg.dir.c_str(), 0700); mkdir((cfg.dir + "/o").c_str(), 0700); mkdir((cfg.dir + "/tmp").c_str(), 0700);
    eachFile(cfg.dir + "/tmp", [&](const std::string& f) { unlink((cfg.dir + "/tmp/" + f).c_str()); }); // (left in mid-write)
    objects.clear(); used = 0; eachFile(cfg.dir + "/o", [&](const std::string& d) { eachFile(cfg.dir + "/o/" + d, [&](const std::string& f) { struct stat st; if (stat((cfg.dir + "/o/" + d + "/" + f).c_str(), &st) == 0) { objects[f] = uint64_t(st.st_size); used += uint64_t(st.st_size); } }); });
}
// what no set names, deleted. Only from open(): nothing is being read then
void Store::sweep() {
    if (!set) return; std::unordered_set<std::string> keep; for (const SetP& s : { set, next }) if (s) for (auto& f : s->files) keep.insert(f.second.key());
    for (auto it = objects.begin(); it != objects.end();) if (keep.count(it->first)) ++it; else { unlink(objectPath(it->first).c_str()); used -= it->second; it = objects.erase(it); }
}
// (the copy's own set names every file there is: that says nothing of what is in it. Taken for that, a pack's files were passed over as here already, and it was fetched again for each: 1.8 GB for a first flight)
bool Store::packed(const std::string& path) const {
    const auto q = inCopy.find(path); if (q != inCopy.end()) return q->second; Bytes b; return inCopy[path] = cfg.seedHas ? cfg.seedHas(path) : cfg.seed && cfg.seed(path, b);
}
bool Store::here(const std::string& path, const Entry& e) const {
    if (objects.count(e.key())) return true; if (!seedSet) return false; const auto s = seedSet->files.find(path); return s != seedSet->files.end() && s->second.key() == e.key() && packed(path);
}
bool Store::allOfPageHere(const Set& s) const { for (auto& f : s.files) if (pagesOwn(f.first) && !here(f.first, f.second)) return false; return true; }
bool Store::read(const std::string& path, const Entry& e, Bytes& out_) {
    const std::string key = e.key(); auto it = objects.find(key);
    if (it != objects.end()) { if (readAll(objectPath(key), out_) && out_.size() == e.size && hashOf(out_.data(), out_.size()) == e.hash) return true; unlink(objectPath(key).c_str()); used -= it->second; objects.erase(it); } // (gone bad on the disk: fetched again)
    return here(path, e) && cfg.seed(path, out_) && out_.size() == e.size && hashOf(out_.data(), out_.size()) == e.hash;
}
// whole or not at all: a temporary name, flushed, then its own. Not flushed: what is only read through its hash (read), so one that a power cut spoiled is fetched again; a place has thousands
bool Store::write(const std::string& to, const uint8_t* p, size_t n, const std::string& path, std::string& why, bool flushed) {
    const std::string tmp = cfg.dir + "/tmp/" + std::to_string(++temps); const int fd = ::open(tmp.c_str(), O_WRONLY | O_CREAT | O_TRUNC, 0600); bool ok = fd >= 0;
    for (size_t at = 0, half = n / 2; ok && at < n;) { const ssize_t w = ::write(fd, p + at, at < half ? half - at : n - at); if (w <= 0) { ok = false; break; } at += size_t(w); if (at == half && cfg.midWrite) cfg.midWrite(path); }
    ok = ok && (!flushed || fsync(fd) == 0); const int err = errno; if (fd >= 0) close(fd);
    if (ok && rename(tmp.c_str(), to.c_str()) == 0) { if (flushed) syncDir(to.substr(0, to.rfind('/'))); return true; }
    const int e = ok ? errno : err; unlink(tmp.c_str()); why = std::string(e == ENOSPC || e == EDQUOT ? "full: " : "not written: ") + strerror(e); return false;
}
bool Store::put(const std::string& path, const Entry& e, const uint8_t* p, std::string& why) {
    const std::string key = e.key(); if (objects.count(key)) return true;
    if (used + e.size > cfg.limit) { why = "full: " + std::to_string(used) + " of " + std::to_string(cfg.limit) + " bytes used, " + std::to_string(e.size) + " more wanted"; return false; }
    mkdir((cfg.dir + "/o/" + key.substr(0, 2)).c_str(), 0700); if (!write(objectPath(key), p, size_t(e.size), path, why, pagesOwn(path))) return false; objects[key] = e.size; used += e.size; return true;
}

// ---- the set
void Store::open(StoreSetup s) {
    cfg = std::move(s); scan(); Bytes t; if (cfg.seed && cfg.seed(MANIFEST, t)) seedSet = parse(t.data(), t.size());
    if (readAll(cfg.dir + "/set.json", t)) set = parse(t.data(), t.size());
    if (set && set->core != cfg.core) { unlink((cfg.dir + "/set.json").c_str()); set = nullptr; } // (the app was updated past it)
    if (!set) set = seedSet;
    if (readAll(cfg.dir + "/next.json", t)) {
        next = parse(t.data(), t.size());
        if (next && next->core < cfg.core) { unlink((cfg.dir + "/next.json").c_str()); next = nullptr; }
        if (next && next->core == cfg.core && (!set || allOfPageHere(*next)) && rename((cfg.dir + "/next.json").c_str(), (cfg.dir + "/set.json").c_str()) == 0) { syncDir(cfg.dir); set = std::move(next); next = nullptr; }
    }
    sweep(); if (next) wantPage(*next); tellCheck = cfg.online;
}
// a newer set's page is got beforehand, at the lowest urgency: it can't be taken up without it
void Store::wantPage(const Set& s) {
    for (auto& f : s.files) if (pagesOwn(f.first) && !here(f.first, f.second)) { Job* j = jobFor(f.second.pack, f.first, false); j->urgency = std::max(j->urgency, -1e17); j->todo.push_back(f.first); }
}
void Store::newSet(Bytes&& t) {
    SetP s = parse(t.data(), t.size()); if (!s) return; std::string why;
    if (set && s->version == set->version) { unlink((cfg.dir + "/next.json").c_str()); next = nullptr; return; }
    if (next && s->version == next->version) { wantPage(*next); return; }
    const bool newer = s->core > cfg.core; // (kept till the app is updated: the running app can't use it)
    if (s->core < cfg.core || (newer && !set)) {
        why = newer ? "the site needs a newer app" : "the site's set is older than the app"; if (newer) write(cfg.dir + "/next.json", t.data(), t.size(), MANIFEST, why);
        std::vector<Wait> w; w.swap(noSet); for (auto& q : w) q.done(FILE_FAILED, Bytes(why.begin(), why.end())); return;
    }
    if (!write(cfg.dir + (set ? "/next.json" : "/set.json"), t.data(), t.size(), MANIFEST, why)) { std::vector<Wait> w; w.swap(noSet); for (auto& q : w) q.done(FILE_FAILED, Bytes(why.begin(), why.end())); return; } // (no room for it: those who waited for a first set are told)
    if (set) { next = std::move(s); wantPage(*next); return; }
    use(std::move(s)); std::vector<Wait> w; w.swap(noSet); for (auto& q : w) want(std::move(q)); // (the first set there is)
}

// ---- asks and fetches
Store::Job* Store::jobFor(int pack, const std::string& path, bool manifest) {
    for (auto& q : jobs) { Job& j = q.second; if (j.manifest == manifest && j.pack == pack && (pack >= 0 || j.path == path)) return &j; }
    Job& j = jobs[++ids]; j.id = ids; j.pack = pack; j.path = path; j.manifest = manifest; j.urgency = -1e18; return &j;
}
void Store::want(Wait w) {
    if (!set) { if (!cfg.online) { w.done(FILE_FAILED, Bytes{ 'n', 'o', ' ', 's', 'e', 't' }); return; } const double u = w.urgency; noSet.push_back(std::move(w)); Job* j = jobFor(-1, MANIFEST, true); j->urgency = std::max(j->urgency, u); return; }
    const auto f = set->files.find(w.path); if (f == set->files.end()) { w.done(FILE_GONE, {}); return; }
    Bytes b; if (read(f->first, f->second, b)) { w.done(FILE_CAME, std::move(b)); return; }
    if (!cfg.online) { const char* m = "not here, and no site"; w.done(FILE_FAILED, Bytes(m, m + strlen(m))); return; }
    // (which job: the one that has it already, however it is being got; else its pack's, or its own)
    Job* j = nullptr; for (auto& q : jobs) if (!q.second.manifest && q.second.pack < 0 && q.second.path == w.path) j = &q.second;
    if (!j) j = jobFor(f->second.pack, f->first, false);
    j->urgency = std::max(j->urgency, w.urgency); if (j->at == Job::PUTTING) j->todo.push_front(w.path); j->waits.push_back(std::move(w)); counted(*j);
}
// (the page's own asks, whose urgency is above any of the game's, are not what a loading screen waits for)
void Store::counted(const Job& j) {
    if (j.manifest || !set || std::none_of(j.waits.begin(), j.waits.end(), [](const Wait& w) { return w.urgency < 1e8; })) return; Part& p = parts[j.id]; if (p.all) return;
    if (j.pack >= 0 && size_t(j.pack) < set->packs.size()) p.all = set->packs[j.pack].size; else { const auto f = set->files.find(j.path); if (f != set->files.end()) p.all = f->second.size; } if (j.at == Job::PUTTING) p.in = p.all; tally();
}
void Store::tally() { uint64_t in = 0, all = 0; for (auto& q : parts) in += std::min(q.second.in, q.second.all), all += q.second.all; partsIn = in; partsAll = all; }
void Store::got(int job, uint64_t n) { call([this, job, n] { const auto q = parts.find(job); if (q != parts.end()) q->second.in = n, tally(); }); }
void Store::afresh() { call([this] { parts.clear(); tally(); for (auto& q : jobs) counted(q.second); }); }
void Store::coming(double& in, double& all) { all = double(partsAll); in = std::min(all, double(partsIn)); }
void Store::give(int id, const std::string& why) {
    Job& j = jobs[id]; std::vector<Wait> w; w.swap(j.waits); if (j.manifest && !set) { for (auto& q : noSet) w.push_back(std::move(q)); noSet.clear(); }
    jobs.erase(id); for (auto& q : w) q.done(FILE_FAILED, Bytes(why.begin(), why.end()));
}
void Store::again(int id, const std::string& why, double now) {
    Job& j = jobs[id]; j.bytes = Bytes(); if (++j.tries >= cfg.tries) { give(id, why); return; } j.at = Job::QUEUED; j.why = why; j.due = now + cfg.pause * double(1 << (j.tries - 1));
}
void Store::arrived(int id, int status, Bytes&& b, double now) {
    const auto it = jobs.find(id); if (it == jobs.end() || it->second.at != Job::OUT) return; Job& j = it->second;
    if (status == 404 || status == 410) {
        if (!j.manifest) looked = -1e18, tellCheck = cfg.online; // (the site has moved on)
        if (j.pack >= 0 && set) { // (its pack is gone from the site: each file wanted, by itself)
            std::vector<Wait> w; w.swap(j.waits); jobs.erase(it); for (auto& q : w) { const auto f = set->files.find(q.path); if (f == set->files.end()) continue; Job* k = jobFor(-1, f->first, false); k->urgency = std::max(k->urgency, q.urgency); k->waits.push_back(std::move(q)); } return;
        }
        give(id, "the site answered " + std::to_string(status)); return;
    }
    if (status != 200) { again(id, status ? "the site answered " + std::to_string(status) : "no answer from the site", now); return; }
    if (j.manifest) { Bytes t = std::move(b); if (!parse(t.data(), t.size())) { again(id, "the manifest can't be read", now); return; } std::vector<Wait> w; w.swap(j.waits); jobs.erase(it); newSet(std::move(t)); return; }
    j.bytes = std::move(b); j.at = Job::PUTTING; if (const auto q = parts.find(id); q != parts.end()) q->second.in = q->second.all, tally();
    // what to put away: the files waited for, most urgent first, then the rest of the pack
    std::stable_sort(j.waits.begin(), j.waits.end(), [](const Wait& a, const Wait& c) { return a.urgency > c.urgency; });
    std::deque<std::string> t; t.swap(j.todo); for (auto& w : j.waits) j.todo.push_back(w.path); for (auto& p : t) j.todo.push_back(p);
    if (j.pack >= 0) { if (set && size_t(j.pack) < set->packs.size()) { if (j.bytes.size() != set->packs[j.pack].size) { const std::string why = "cut: " + std::to_string(j.bytes.size()) + " of " + std::to_string(set->packs[j.pack].size) + " bytes"; j.todo = t; again(id, why, now); return; } for (auto* p : set->packs[j.pack].files) j.todo.push_back(*p); } }
    else if (j.todo.empty()) j.todo.push_back(j.path);
}
// (a file asked for by itself that isn't this set's: its pack was gone from the site, a newer release has other bytes under its name. What a player is told, #928)
static const char* CHANGED = "a newer Skywright is out and has changed it. Close the game and open it again to update (hash)";
// one file of a job that has its bytes
void Store::putOne(int id, double now) {
    Job& j = jobs[id];
    if (j.todo.empty()) { if (j.waits.empty()) jobs.erase(id); else again(id, j.pack < 0 ? CHANGED : "not what the manifest says (hash)", now); return; }
    const std::string path = j.todo.front(); j.todo.pop_front();
    // (the set in use says where in the pack; a newer set's file fetched by itself: that set)
    const Entry* e = nullptr; for (const SetP& s : { set, next }) { if (!s) continue; const auto f = s->files.find(path); if (f != s->files.end() && (j.pack < 0 || (s == set && f->second.pack == j.pack))) { e = &f->second; if (j.pack >= 0 || (e->size == j.bytes.size() && hashOf(j.bytes.data(), j.bytes.size()) == e->hash)) break; } }
    const bool waited = std::any_of(j.waits.begin(), j.waits.end(), [&](const Wait& w) { return w.path == path; });
    if (!e || (!waited && here(path, *e))) return;
    const uint8_t* p = nullptr; Bytes u; if (j.pack >= 0 && e->zip) { if (unzip(j.bytes.data() + e->off, size_t(e->zip), size_t(e->size), u)) p = u.data(); } else if (j.pack >= 0) p = j.bytes.data() + e->off; else if (j.bytes.size() == e->size) p = j.bytes.data();
    if (!p || hashOf(p, size_t(e->size)) != e->hash) { if (!waited && j.pack < 0) { again(id, "not what the manifest says (hash)", now); } return; } // (refused: those waiting stay, and it is tried again)
    std::string why; const bool ok = put(path, *e, p, why);
    Bytes b; if (ok && waited) b.assign(p, p + e->size);
    std::vector<Wait> mine, rest; for (auto& w : j.waits) (w.path == path ? mine : rest).push_back(std::move(w)); j.waits.swap(rest);
    if (!ok && !waited) j.todo.erase(std::remove_if(j.todo.begin(), j.todo.end(), [&](const std::string& t) { return std::none_of(j.waits.begin(), j.waits.end(), [&](const Wait& w) { return w.path == t; }); }), j.todo.end()); // (no room: only what is waited for is still tried)
    for (size_t i = 0; i < mine.size(); i++) if (ok) mine[i].done(FILE_CAME, i + 1 < mine.size() ? Bytes(b) : std::move(b)); else mine[i].done(FILE_FAILED, Bytes(why.begin(), why.end()));
}
void Store::start(double now) {
    for (;;) {
        int busy = 0; size_t held = 0; Job* best = nullptr; for (auto& q : jobs) { Job& j = q.second; if (j.at == Job::OUT) busy++; else if (j.at == Job::PUTTING) held += j.bytes.size(); else if (j.due <= now && (!best || j.urgency > best->urgency)) best = &j; }
        if (!best || busy >= cfg.atOnce || held >= cfg.held) return; // (what has come and is being put away keeps nothing from being fetched, till it is much)
        Fetch f; f.job = best->id; if (best->manifest) f.path = MANIFEST, f.most = MANIFEST_MOST;
        else if (best->pack >= 0 && set && size_t(best->pack) < set->packs.size()) f.path = forUrl(set->packs[best->pack].path), f.most = set->packs[best->pack].size;
        else { const std::string& p = best->path; f.path = forUrl(p); for (const SetP& s : { set, next }) if (s) { const auto e = s->files.find(p); if (e != s->files.end()) f.most = std::max(f.most, e->second.size); } best->pack = -1; }
        best->at = Job::OUT; fetches++; { std::lock_guard<std::mutex> l(lock); out.push_back(std::move(f)); } fetchTold.notify_one();
    }
}
double Store::step(double now) {
    std::function<void(double)> m; bool look = false; { std::lock_guard<std::mutex> l(lock); if (!inbox.empty()) { m = std::move(inbox.front()); inbox.pop_front(); } look = tellCheck; tellCheck = false; }
    if (look && cfg.online && now - looked >= cfg.every) { looked = now; jobFor(-1, MANIFEST, true); }
    if (m) m(now); // (asks before putting away: one that is here doesn't wait for a whole pack)
    else { // (a file somebody waits for, the most urgent; else the rest of a pack, which has hundreds that nobody does)
        int id = 0; bool waited = false; double u = 0; for (auto& q : jobs) if (const Job& j = q.second; j.at == Job::PUTTING) { const bool w = !j.waits.empty(); double v = j.urgency; if (w) { v = j.waits[0].urgency; for (auto& x : j.waits) v = std::max(v, x.urgency); } if (!id || (w != waited ? w : v > u)) id = q.first, waited = w, u = v; }
        if (id) putOne(id, now);
    }
    start(now);
    double due = -1; for (auto& q : jobs) { if (q.second.at == Job::PUTTING) return 0; if (q.second.at == Job::QUEUED && q.second.due > now && (due < 0 || q.second.due - now < due)) due = q.second.due - now; }
    std::lock_guard<std::mutex> l(lock); return inbox.empty() && !tellCheck ? due : 0;
}

// ---- the other threads' side
void Store::call(std::function<void()> f) { { std::lock_guard<std::mutex> l(lock); inbox.push_back([f = std::move(f)](double) { f(); }); } told.notify_one(); }
void Store::ask(const std::string& path, double urgency, Done done) { call([this, w = Wait{ path, urgency, std::move(done) }]() mutable { want(std::move(w)); }); }
void Store::check() { { std::lock_guard<std::mutex> l(lock); tellCheck = true; } told.notify_one(); }
void Store::fetched(int job, int status, Bytes&& b) { { std::lock_guard<std::mutex> l(lock); inbox.push_back([this, job, status, b = std::move(b)](double now) mutable { arrived(job, status, std::move(b), now); }); } told.notify_one(); }
bool Store::takeFetch(Fetch& f) { std::lock_guard<std::mutex> l(lock); if (out.empty()) return false; f = std::move(out.front()); out.pop_front(); return true; }
bool Store::waitFetch(Fetch& f) { std::unique_lock<std::mutex> l(lock); fetchTold.wait(l, [this] { return !out.empty(); }); f = std::move(out.front()); out.pop_front(); return true; }
bool Store::has(const std::string& path) { const SetP s = inUse(); return !s || s->files.count(path); }
void Store::wait(double ms) { std::unique_lock<std::mutex> l(lock); auto some = [this] { return !inbox.empty() || tellCheck; }; if (ms < 0) told.wait(l, some); else told.wait_for(l, std::chrono::duration<double, std::milli>(ms), some); }
std::string Store::report() {
    uint32_t nTmp = 0, bad = 0, n = 0; uint64_t bytes = 0; eachFile(cfg.dir + "/tmp", [&](const std::string&) { nTmp++; });
    eachFile(cfg.dir + "/o", [&](const std::string& d) { eachFile(cfg.dir + "/o/" + d, [&](const std::string& f) { Bytes b; if (!readAll(cfg.dir + "/o/" + d + "/" + f, b) || hashOf(b.data(), b.size()) + "-" + std::to_string(b.size()) != f) bad++; n++; bytes += b.size(); }); });
    char s[400]; snprintf(s, sizeof s, "{\"files\":%u,\"bytes\":%llu,\"used\":%llu,\"limit\":%llu,\"bad\":%u,\"temps\":%u,\"set\":\"%s\",\"next\":\"%s\",\"ready\":%d,\"core\":%d,\"kept\":%d,\"jobs\":%zu,\"fetches\":%u}", n, (unsigned long long)bytes, (unsigned long long)used, (unsigned long long)cfg.limit, bad, nTmp, set ? set->version.c_str() : "", next ? next->version.c_str() : "", next && next->core == cfg.core && allOfPageHere(*next), cfg.core, next && next->core > cfg.core ? next->core : 0, jobs.size(), fetches);
    return s;
}
}
