// The app's own store of the site's files (../APP.md "The store"). Portable: Android (store_app.cpp), the Mac (store_test.cpp), later the iPad.
//   ask(id, path, urgency, done)   a file by its path on the site; done is called once, on the store's thread: came (its bytes) / gone (the set has no such
//                                  file) / failed (why). A higher urgency comes first
//   the network                    the platform's: takeFetch() says what to get, fetched() hands back the status and the bytes. No more than atOnce at a time
//   the set                        assets/manifest.json (tools/manifest.py): every file's size and hash, and the pack it is in (the page's own: none), gzipped
//                                  there or not (its "zip": unzipped before it is checked and kept). A new one is
//                                  taken up at a later start, once every file outside assets/ and tex/ (the page's own) is here
//   core                           the set says which C++ it needs ("core"): only one that needs this app's own is used. One that needs a newer is kept
//                                  (next.json, its page got beforehand) until the app is updated; one that needs an older is passed over
//   on disk                        dir/set.json, dir/next.json, dir/o/<2>/<hash>-<size> (a file under its hash: an unchanged one is kept by that),
//                                  dir/tmp/ (being written: emptied at every start). Only whole files get a name in o/
// One thread drives it: step() does one piece of work. ask(), check(), fetched(), takeFetch(), has() and call() may be used from any thread.
#pragma once
#include <atomic>
#include <condition_variable>
#include <deque>
#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <stdint.h>
#include <string>
#include <unordered_map>
#include <vector>
namespace sky {
enum { FILE_CAME = 0, FILE_GONE = 1, FILE_FAILED = 2 };
using Bytes = std::vector<uint8_t>;
using Done = std::function<void(int state, Bytes&& bytes)>; // (failed: the bytes are the reason, as text)
std::string hashOf(const uint8_t* p, size_t n);              // the manifest's: SHA-1, its first 12 hex digits

struct StoreSetup {
    std::string dir;
    uint64_t limit = 1500000000;                                          // the most the files may take (bytes)
    double pause = 500; int tries = 4, atOnce = 3;                        // (ms: after the first failed try, doubled each time)
    size_t held = 64000000;                                               // (bytes come and not yet put away, at which nothing more is fetched)
    double every = 600000;                                                // (ms: no new look for a new set sooner than this)
    bool online = true;                                                   // false: there is no site to fetch from
    int core = 0;                                                         // the C++'s interface version: what a set must ask for to be used
    std::function<bool(const std::string& path, Bytes& out)> seed;        // a file of the copy packed with the app ("assets/manifest.json": its set, which names all of the site's files, not only those in the copy)
    std::function<bool(const std::string& path)> seedHas;                 // whether the copy has it, without reading it (none: seed is asked)
    std::function<void(const std::string& path)> midWrite;                // (tests: called with half of a file written)
};
struct Fetch { int job = 0; std::string path; uint64_t most = 0; };       // path: from the site's address, already fit for a URL

class Store {
public:
    void open(StoreSetup s);                                              // before any other call
    void ask(const std::string& path, double urgency, Done done);
    void check();                                                         // look for a new set
    bool takeFetch(Fetch& f);                                             // false: nothing to get now
    bool waitFetch(Fetch& f);                                             // the same, waiting for one
    void got(int job, uint64_t bytes);                                    // so many of its bytes have come so far
    void afresh();                                                        // coming counts from here on
    void coming(double& in, double& all);                                 // (bytes) of the fetches the game waits for
    void fetched(int job, int status, Bytes&& bytes);                     // status: HTTP's; 0: no answer, or cut off
    bool has(const std::string& path);                                    // the set in use names it
    void call(std::function<void()> f);                                   // f on the store's thread, at its next step
    double step(double now);                                              // one piece of work. -> 0: there's more; > 0: nothing for so many ms; < 0: till told
    void wait(double ms);                                                 // till told, or ms
    std::string report();                                                 // JSON. On the store's thread only (call); reads every file through
private:
    struct Entry { uint64_t size = 0, off = 0, zip = 0; /* (zip: its bytes in the pack, gzipped; 0: as it is) */ std::string hash; int pack = -1; std::string key() const { return hash + "-" + std::to_string(size); } };
    struct Pack { std::string path; uint64_t size = 0; std::vector<const std::string*> files; };
    struct Set { std::map<std::string, Entry> files; std::vector<Pack> packs; std::string version; int core = 0; };
    struct Wait { std::string path; double urgency; Done done; };
    struct Job { int id = 0, pack = -1, tries = 0; std::string path; /* (pack < 0: the file, or the manifest) */ bool manifest = false; enum { QUEUED, OUT, PUTTING } at = QUEUED; double due = 0, urgency = 0; std::vector<Wait> waits; Bytes bytes; std::deque<std::string> todo; std::string why; };
    using SetP = std::shared_ptr<const Set>;

    static SetP parse(const uint8_t* p, size_t n);
    SetP inUse() { std::lock_guard<std::mutex> l(lock); return set; }
    void use(SetP s) { std::lock_guard<std::mutex> l(lock); set = std::move(s); }
    std::string objectPath(const std::string& key) const { return cfg.dir + "/o/" + key.substr(0, 2) + "/" + key; }
    bool packed(const std::string& path) const;
    bool here(const std::string& path, const Entry& e) const;
    bool allOfPageHere(const Set& s) const;
    bool read(const std::string& path, const Entry& e, Bytes& out);
    bool write(const std::string& to, const uint8_t* p, size_t n, const std::string& path, std::string& why, bool flushed = true);
    bool put(const std::string& path, const Entry& e, const uint8_t* p, std::string& why);
    void scan();
    void sweep();
    void want(Wait w);
    Job* jobFor(int pack, const std::string& path, bool manifest);
    void wantPage(const Set& s);
    void newSet(Bytes&& text);
    void arrived(int job, int status, Bytes&& bytes, double now);
    void again(int id, const std::string& why, double now);
    void give(int id, const std::string& why);
    void start(double now);
    void counted(const Job& j); void tally();
    void putOne(int id, double now);

    StoreSetup cfg; SetP set, next, seedSet;                              // (next: a newer set, not yet taken up)
    std::unordered_map<std::string, uint64_t> objects; uint64_t used = 0; // what's in o/
    mutable std::unordered_map<std::string, bool> inCopy;                 // (packed's answers)
    std::map<int, Job> jobs; int ids = 0, temps = 0; uint32_t fetches = 0; double looked = -1e18; bool fresh = false;
    struct Part { uint64_t in = 0, all = 0; }; std::map<int, Part> parts; std::atomic<uint64_t> partsIn{ 0 }, partsAll{ 0 }; // (coming, a fetch each: kept once it is done, till afresh)
    std::vector<Wait> noSet;                                              // asks that came before there was any set
    std::mutex lock; std::condition_variable told, fetchTold;             // what other threads bring, and what they take
    std::deque<std::function<void(double)>> inbox; std::deque<Fetch> out; bool tellCheck = false;
};
}
