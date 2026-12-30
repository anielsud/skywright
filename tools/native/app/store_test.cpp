// The store's deciding, on the Mac: a site held in memory, a clock that jumps, a real folder. A few seconds (test.py runs it too):
//   clang++ -std=c++20 -O1 tools/native/app/store.cpp tools/native/app/store_test.cpp -lz -o /tmp/store_test && /tmp/store_test
#include "store.h"
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/resource.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>
#include <algorithm>
#include <zlib.h>
using namespace sky;
static int checks = 0, bad = 0;
static void ok(bool v, const char* what) { checks++; if (!v) bad++; if (!v) printf("FAIL %s\n", what); }
static Bytes B(const std::string& s) { return Bytes(s.begin(), s.end()); }
static std::string S(const Bytes& b) { return std::string(b.begin(), b.end()); }
static std::string body(const std::string& tag, size_t n = 3000) { std::string s; while (s.size() < n) s += tag + " " + std::to_string(s.size()) + ";"; return s.substr(0, n); }

struct Site {
    std::map<std::string, Bytes> files; // by path; packs and the manifest too
    int core = 0;                       // the C++ its set asks for
    void publish(const std::map<std::string, std::string>& page, const std::vector<std::map<std::string, std::string>>& packs) {
        files.clear(); std::string m = "{\"v\":2,\"core\":" + std::to_string(core) + ",\"total\":1,\"files\":[", p = "],\"packs\":[", g = "],\"page\":["; bool first = true;
        auto entry = [&](const std::string& path, const std::string& t, int pack, size_t off) { m += std::string(first ? "" : ",") + "[\"" + path + "\"," + std::to_string(t.size()) + ",\"" + hashOf((const uint8_t*)t.data(), t.size()) + "\"," + std::to_string(pack) + "," + std::to_string(off) + "]"; first = false; files[path] = B(t); };
        for (auto& f : page) { g += std::string(g.back() == '[' ? "" : ",") + "[\"" + f.first + "\"," + std::to_string(f.second.size()) + ",\"" + hashOf((const uint8_t*)f.second.data(), f.second.size()) + "\"]"; files[f.first] = B(f.second); }
        for (size_t k = 0; k < packs.size(); k++) { std::string all; for (auto& f : packs[k]) { entry(f.first, f.second, int(k), all.size()); all += f.second; } const std::string name = "assets/packs/g." + hashOf((const uint8_t*)all.data(), all.size()) + ".pack"; files[name] = B(all); p += std::string(k ? "," : "") + "[\"" + name + "\"," + std::to_string(all.size()) + ",\"x\",0,0,0]"; }
        files["assets/manifest.json"] = B(m + p + g + "]}");
    }
};
struct Net {
    Site* site; bool up = true; std::vector<std::string> log; std::vector<double> at; int most = 0;
    std::function<void(const std::string&, int&, Bytes&)> spoil; // (changes an answer)
    int count(const std::string& part) const { int n = 0; for (auto& p : log) n += p.find(part) != std::string::npos; return n; }
};
// drives the store until there is nothing to do; the fetches it wants are answered one round at a time
static double NOW = 0;
static void run(Store& s, Net& net) {
    for (int k = 0; k < 100000; k++) {
        const double d = s.step(NOW); if (d == 0) continue;
        std::vector<Fetch> f; for (Fetch q; s.takeFetch(q);) f.push_back(q);
        if (!f.empty()) { net.most = std::max(net.most, int(f.size())); for (auto& q : f) { net.log.push_back(q.path); net.at.push_back(NOW); int status = 0; Bytes b; if (net.up) { const auto it = net.site->files.find(q.path); status = it == net.site->files.end() ? 404 : 200; if (status == 200) b = it->second; if (net.spoil) net.spoil(q.path, status, b); } s.fetched(q.job, status, std::move(b)); } continue; }
        if (d < 0) return; NOW += d;
    }
    ok(false, "the store never settled");
}
struct Got { int state = -1; std::string text; int order = 0, times = 0; };
static int orders = 0;
static void ask(Store& s, const std::string& p, Got& g, double u = 0) { s.ask(p, u, [&g](int st, Bytes&& b) { g.state = st; g.text = S(b); g.order = ++orders; g.times++; }); }
static std::string tmp() { char t[] = "/tmp/skystoreXXXXXX"; const char* d = getenv("TMPDIR"); std::string s = std::string(d ? d : "/tmp") + "/skystoreXXXXXX"; std::vector<char> v(s.begin(), s.end()); v.push_back(0); return mkdtemp(v.data()) ? std::string(v.data()) : std::string(t); }
static StoreSetup setup(const std::string& dir) { StoreSetup c; c.dir = dir; c.every = 0; return c; }
static std::string report(Store& s, Net& n) { std::string r; s.call([&] { r = s.report(); }); run(s, n); return r; }
static bool in(const std::string& r, const std::string& part) { return r.find(part) != std::string::npos; }

int main() {
    Site site; const std::map<std::string, std::string> page{ { "index.html", body("page1", 500) }, { "src/a.js", body("code1", 700) } };
    const std::map<std::string, std::string> p0{ { "assets/real/a", body("a") }, { "assets/real/b", body("b") } }, p1{ { "assets/real/c", body("c") }, { "assets/real/gone", body("gone") } };
    site.publish(page, { p0, p1 }); Net net{ &site };
    std::vector<std::string> dirs; auto dir = [&] { dirs.push_back(tmp()); return dirs.back(); };
    const std::string d = dir();
    { Store s; s.open(setup(d)); Got a, i, none; ask(s, "assets/real/a", a); ask(s, "index.html", i); ask(s, "no/such", none); run(s, net);
      ok(a.state == FILE_CAME && a.text == p0.at("assets/real/a") && i.state == FILE_CAME && i.text == page.at("index.html"), "first: fetched"); ok(none.state == FILE_GONE, "a file the site hasn't: gone"); ok(net.count("manifest") == 1 && net.count("pack") == 1, "one pack for it");
      Got b; const size_t n = net.log.size(); ask(s, "assets/real/b", b); run(s, net); ok(b.state == FILE_CAME && net.log.size() == n, "its neighbour in the pack came with it"); }
    { Store s; s.open(setup(d)); Got a, i; net.log.clear(); ask(s, "assets/real/a", a); ask(s, "index.html", i); run(s, net); ok(a.state == FILE_CAME && i.state == FILE_CAME && net.count("manifest") == 1 && net.log.size() == 1, "second: only the look for a new set"); }
    // two asks
    { Store s; s.open(setup(dir())); Got a, a2, b; net.log.clear(); ask(s, "assets/real/a", a); ask(s, "assets/real/a", a2); ask(s, "assets/real/b", b); run(s, net); ok(net.count("pack") == 1 && a.times == 1 && a2.times == 1 && a.text == a2.text && b.state == FILE_CAME, "two asks for one file, and a third for its pack: one fetch"); }
    // a wrong hash
    { Store s; s.open(setup(dir())); Got a; net.log.clear(); net.at.clear(); int k = 0; net.spoil = [&](const std::string& p, int&, Bytes& b) { if (p.find("pack") != std::string::npos && !k++) b[5] ^= 1; }; ask(s, "assets/real/a", a); run(s, net); ok(a.state == FILE_CAME && a.text == p0.at("assets/real/a") && net.count("pack") == 2, "a wrong hash: refused, tried again"); }
    { Store s; s.open(setup(dir())); Got a, b; net.log.clear(); net.at.clear(); net.spoil = [&](const std::string& p, int&, Bytes& q) { if (p.find("pack") != std::string::npos) q[5] ^= 1; }; ask(s, "assets/real/a", a); ask(s, "assets/real/b", b); run(s, net);
      std::vector<double> t; for (size_t i = 0; i < net.log.size(); i++) if (net.log[i].find("pack") != std::string::npos) t.push_back(net.at[i]);
      ok(a.state == FILE_FAILED && in(a.text, "hash") && b.state == FILE_CAME, "always wrong: failed, with why; the rest of the pack stands"); ok(t.size() == 4 && t[1] - t[0] == 500 && t[2] - t[1] == 1000 && t[3] - t[2] == 2000, "four tries, the pause doubling");
      net.spoil = nullptr; Got c; ask(s, "assets/real/a", c); run(s, net); ok(c.state == FILE_CAME, "asked again later: tried afresh"); ok(in(report(s, net), "\"bad\":0"), "nothing wrong was kept"); }
    // cut halfway
    { Store s; s.open(setup(dir())); Got a; net.log.clear(); int k = 0; net.spoil = [&](const std::string& p, int&, Bytes& b) { if (p.find("pack") != std::string::npos && !k++) b.resize(b.size() / 2); }; ask(s, "assets/real/a", a); run(s, net); ok(a.state == FILE_CAME && net.count("pack") == 2, "cut halfway: tried again"); net.spoil = nullptr; }
    // no network
    { net.up = false; Store s; s.open(setup(d)); Got a, i, c; net.log.clear(); ask(s, "assets/real/a", a); ask(s, "index.html", i); ask(s, "assets/real/c", c); run(s, net); ok(a.state == FILE_CAME && i.state == FILE_CAME, "no network: what's here is here"); ok(c.state == FILE_FAILED && in(c.text, "no answer"), "what isn't: failed, with why");
      Store e; e.open(setup(dir())); Got x; ask(e, "index.html", x); run(e, net); ok(x.state == FILE_FAILED, "no network and nothing at all: failed, not waiting for ever"); net.up = true; }
    // killed in the middle of a write
    { const std::string k = dir(); const pid_t pid = fork();
      if (!pid) { StoreSetup c = setup(k); c.midWrite = [](const std::string& p) { if (p == "assets/real/b") raise(SIGKILL); }; Store s; s.open(c); Got b; ask(s, "assets/real/b", b); run(s, net); _exit(0); }
      int st = 0; waitpid(pid, &st, 0); ok(WIFSIGNALED(st) && WTERMSIG(st) == SIGKILL, "killed mid-write");
      Store r; Net dead{ &site }; dead.up = false; StoreSetup c = setup(k); c.online = false; r.open(c); const std::string q = report(r, dead); ok(in(q, "\"bad\":0") && in(q, "\"temps\":0"), "after it: only whole files");
      Store s; s.open(setup(k)); Got b; ask(s, "assets/real/b", b); run(s, net); ok(b.state == FILE_CAME && b.text == p0.at("assets/real/b"), "and the file is got again"); }
    // gone bad on the disk
    { const std::string k = dir(); { Store s; s.open(setup(k)); Got a; ask(s, "assets/real/a", a); run(s, net); } const std::string h = hashOf((const uint8_t*)p0.at("assets/real/a").data(), 3000), f = k + "/o/" + h.substr(0, 2) + "/" + h + "-3000"; FILE* F = fopen(f.c_str(), "r+"); ok(F, "the object is where store.h says"); if (F) { fputc('!', F); fclose(F); }
      Store s; s.open(setup(k)); Got a; net.log.clear(); ask(s, "assets/real/a", a); run(s, net); ok(a.state == FILE_CAME && a.text == p0.at("assets/real/a") && net.count("pack") == 1, "a file gone bad on the disk is not served: fetched again"); }
    // a file gzipped in its pack (the manifest's "zip"), one as it is beside it; the pack its entry in files names is the file itself
    { const std::string a = body("za"), b = body("zb"); Bytes g(4000); z_stream z{}; deflateInit2(&z, 9, Z_DEFLATED, 31, 8, Z_DEFAULT_STRATEGY); z.next_in = (Bytef*)a.data(); z.avail_in = uInt(a.size()); z.next_out = g.data(); z.avail_out = uInt(g.size()); deflate(&z, Z_FINISH); g.resize(z.total_out); deflateEnd(&z);
      auto h = [](const std::string& t) { return hashOf((const uint8_t*)t.data(), t.size()); }; const std::string all = b + S(g);
      Site s5; s5.files["assets/packs/z.pack"] = B(all); s5.files["assets/real/za"] = B(a);
      s5.files["assets/manifest.json"] = B("{\"v\":2,\"total\":1,\"files\":[[\"assets/real/za\",3000,\"" + h(a) + "\",1,0],[\"assets/real/zb\",3000,\"" + h(b) + "\",0,0]],\"packs\":[[\"assets/packs/z.pack\"," + std::to_string(all.size()) + "],[\"assets/real/za\",3000]],\"zip\":{\"assets/real/za\":[0,3000," + std::to_string(g.size()) + "]},\"page\":[]}");
      { Net n5{ &s5 }; Store s; s.open(setup(dir())); Got x, y; ask(s, "assets/real/za", x); ask(s, "assets/real/zb", y); run(s, n5); ok(x.state == FILE_CAME && x.text == a && y.state == FILE_CAME && y.text == b, "gzipped and not in one pack: both as they are"); ok(n5.count("pack") == 1 && !n5.count("real/za"), "from the pack, not the file by itself"); ok(in(report(s, n5), "\"bad\":0"), "kept unzipped, under its own hash"); }
      { Net n5{ &s5 }; n5.spoil = [](const std::string& p, int&, Bytes& q) { if (p.find("pack") != std::string::npos) q[3014] ^= 0xff; }; Store s; s.open(setup(dir())); Got x, y; ask(s, "assets/real/za", x); ask(s, "assets/real/zb", y); run(s, n5); ok(x.state == FILE_FAILED && y.state == FILE_CAME && n5.count("pack") == 4, "a broken one: tried again, then failed; its neighbour stands"); ok(in(report(s, n5), "\"files\":1,"), "and it is not kept"); } }
    // a file that is a pack by itself (tools/manifest.py EARLY: what the page reads before its download), beside a pack of others
    { const std::string a = body("early"), b = body("zb"); auto h = [](const std::string& t) { return hashOf((const uint8_t*)t.data(), t.size()); };
      Site s6; s6.files["assets/packs/o.pack"] = B(b); s6.files["assets/models/e"] = B(a);
      s6.files["assets/manifest.json"] = B("{\"v\":2,\"total\":6000,\"files\":[[\"assets/models/e\",3000,\"" + h(a) + "\",1,0],[\"assets/real/zb\",3000,\"" + h(b) + "\",0,0]],\"packs\":[[\"assets/packs/o.pack\",3000,\"x\",0,0,0],[\"assets/models/e\",3000,\"" + h(a) + "\",0,0,0]],\"zip\":{},\"page\":[]}");
      Net n6{ &s6 }; Store s; s.open(setup(dir())); Got x, y, z; ask(s, "assets/models/e", x); ask(s, "assets/real/zb", y); run(s, n6); ok(x.state == FILE_CAME && x.text == a && y.state == FILE_CAME && y.text == b, "a file that is its own pack comes as it is");
      ask(s, "assets/models/e", z); run(s, n6); ok(z.state == FILE_CAME && z.text == a && n6.count("models/e") == 1, "and is fetched once"); }
    // a new set
    { const std::string k = dir(); const std::map<std::string, std::string> page2{ { "index.html", body("page2", 500) }, { "src/a.js", page.at("src/a.js") } };
      { Store s; s.open(setup(k)); Got a, b, c, g, i, j; ask(s, "assets/real/a", a); ask(s, "assets/real/c", c); ask(s, "index.html", i); ask(s, "src/a.js", j); run(s, net); }
      const std::map<std::string, std::string> q0{ { "assets/real/a", body("a, changed") }, { "assets/real/b", p0.at("assets/real/b") } }, q1{ { "assets/real/c", p1.at("assets/real/c") } };
      Site s2; s2.publish(page2, { q0, q1 }); Net n2{ &s2 };
      { Store s; s.open(setup(k)); n2.spoil = [](const std::string& p, int& st, Bytes&) { if (p == "index.html") st = 503; }; run(s, n2); ok(in(report(s, n2), "\"ready\":0"), "a new set whose page can't be got isn't ready"); Got i; ask(s, "index.html", i); run(s, n2); ok(i.text == page.at("index.html"), "the old one goes on"); }
      { n2.spoil = nullptr; Store s; s.open(setup(k)); Got i, a; ask(s, "index.html", i); ask(s, "assets/real/a", a); n2.log.clear(); run(s, n2); ok(i.text == page.at("index.html") && a.text == p0.at("assets/real/a"), "a new set is not taken up under a running app"); ok(n2.count("index.html") == 1 && !n2.count("pack") && !n2.count("a.js"), "only what of its page changed is got beforehand"); ok(in(report(s, n2), "\"ready\":1"), "now ready"); }
      { Net off{ &s2 }; off.up = false; Store s; s.open(setup(k)); Got i, a, b, c, g, j; ask(s, "index.html", i); ask(s, "src/a.js", j); ask(s, "assets/real/c", c); ask(s, "assets/real/gone", g); ask(s, "assets/real/a", a); run(s, off);
        ok(i.text == page2.at("index.html") && j.state == FILE_CAME && c.state == FILE_CAME, "next start, no network: the new page, and the unchanged kept"); ok(g.state == FILE_GONE, "the gone one is gone"); ok(a.state == FILE_FAILED, "the changed one is fetched when asked for, not before");
        const std::string r = report(s, off); ok(in(r, "\"files\":4,"), "what no set names is deleted (old page, old a, gone)"); }
      { Store s; s.open(setup(k)); Got a; n2.log.clear(); ask(s, "assets/real/a", a); run(s, n2); ok(a.text == q0.at("assets/real/a") && n2.count("pack") == 1, "the changed one, fetched"); } }
    // a pack gone from the site (a newer deploy): the file by itself
    { const std::string k = dir(); { Store s; s.open(setup(k)); Got i; ask(s, "index.html", i); run(s, net); } Site s3 = site; for (auto it = s3.files.begin(); it != s3.files.end();) it = it->first.find("pack") != std::string::npos ? s3.files.erase(it) : std::next(it);
      Net n3{ &s3 }; Store s; s.open(setup(k)); Got a; ask(s, "assets/real/a", a); run(s, n3); ok(a.state == FILE_CAME && n3.count("assets/real/a") == 1, "its pack gone: the file by itself"); }
    // ... and other bytes under its name there: a newer release has changed it. Failed in words a player can act on, and at the next start it is got (#928)
    { const std::string k = dir(); { Store s; s.open(setup(k)); Got i; ask(s, "index.html", i); run(s, net); } Site s7; const std::map<std::string, std::string> q{ { "assets/real/a", body("a, changed") }, { "assets/real/b", p0.at("assets/real/b") } }; s7.publish(page, { q, p1 }); Net n7{ &s7 };
      { Store s; s.open(setup(k)); Got a, b; ask(s, "assets/real/a", a); ask(s, "assets/real/b", b); run(s, n7); ok(a.state == FILE_FAILED && in(a.text, "open it again to update"), "a file the next release changed: says to update"); ok(b.state == FILE_CAME, "one it didn't change comes all the same"); }
      { Store s; s.open(setup(k)); Got a; ask(s, "assets/real/a", a); run(s, n7); ok(a.state == FILE_CAME && a.text == q.at("assets/real/a"), "opened again: the new one"); } }
    // most urgent first, a few at once
    { std::vector<std::map<std::string, std::string>> many; for (int k = 0; k < 8; k++) many.push_back({ { "assets/real/m" + std::to_string(k), body("m" + std::to_string(k)) } }); Site s4; s4.publish({}, many); Net n4{ &s4 };
      Store s; s.open(setup(dir())); run(s, n4); Got g[8]; const int u[8] = { 2, 7, 1, 8, 3, 6, 4, 5 }; n4.log.clear(); n4.most = 0; for (int k = 0; k < 8; k++) ask(s, "assets/real/m" + std::to_string(k), g[k], u[k]); run(s, n4); ok(n4.most <= 3, "no more than three at a time");
      // (the first three go off as they are asked; the five that wait go by urgency: m3 8, m5 6, m7 5, m6 4, m4 3)
      std::string order; for (auto& q : n4.log) { const Bytes& p = s4.files.at(q); order += S(p).substr(1, 1); } ok(order == "01235764", "of those waiting, the most urgent goes first"); }
    // the copy in the app
    { Net off{ &site }; off.up = false; StoreSetup c = setup(dir()); c.seed = [&](const std::string& p, Bytes& o) { const auto it = site.files.find(p); if (it == site.files.end() || (p != "assets/manifest.json" && p != "index.html")) return false; o = it->second; return true; };
      Store s; s.open(c); Got i, a; ask(s, "index.html", i); ask(s, "src/a.js", a); run(s, off); ok(i.state == FILE_CAME && i.text == page.at("index.html"), "first start, no network: the copy in the app"); ok(a.state == FILE_FAILED, "what the copy hasn't: failed");
      Store t; c = setup(dir()); c.seed = [&](const std::string& p, Bytes& o) { if (p != "assets/manifest.json" && p != "index.html") return false; o = site.files.at(p); return true; }; t.open(c); net.log.clear(); Got j; ask(t, "index.html", j); run(t, net); ok(j.state == FILE_CAME && !net.count("index.html"), "what the copy has is not fetched"); }
    // what is waited for comes before the rest of the packs that are in, and those keep nothing from being fetched
    { std::vector<std::map<std::string, std::string>> many(6); for (int k = 0; k < 6; k++) for (int i = 0; i < 200; i++) many[k]["assets/real/m" + std::to_string(k) + "/" + std::to_string(i)] = body("m" + std::to_string(k * 1000 + i), 60);
      Site big; big.publish(page, many); Net n{ &big }; Store t; t.open(setup(dir())); Got i, g[6]; ask(t, "index.html", i); run(t, n); for (int k = 0; k < 6; k++) ask(t, "assets/real/m" + std::to_string(k) + "/150", g[k], 1);
      int steps = 0, had = 0; for (; steps < 5000 && had < 6; steps++) { t.step(NOW); for (Fetch q; t.takeFetch(q);) t.fetched(q.job, 200, Bytes(big.files.at(q.path))); had = 0; for (auto& x : g) had += x.times; }
      ok(had == 6 && steps < 60, "six files from six packs: each at once, not after the packs' other files"); Got z; run(t, n); { Net off{ &big }; off.up = false; ask(t, "assets/real/m5/199", z, 1); run(t, off); } ok(z.state == FILE_CAME, "and the rest is kept all the same"); }
    // how much of what the game waits for has come: the whole of its packs, each once, and none of the page's own
    { Store t; t.open(setup(dir())); Got i, g[3]; ask(t, "index.html", i, 1e9); run(t, net); double in = 1, all = 1; t.coming(in, all); ok(in == 0 && all == 0, "the page's own files don't count");
      ask(t, "assets/real/a", g[0], 1); ask(t, "assets/real/b", g[1], 1); ask(t, "assets/real/c", g[2], .5); for (int k = 0; k < 6; k++) t.step(NOW); std::vector<Fetch> f; for (Fetch q; t.takeFetch(q);) f.push_back(q); t.coming(in, all); double sum = 0; for (auto& q : f) sum += double(q.most);
      ok(f.size() == 2 && in == 0 && all == sum && sum > 0, "two packs are on their way: their sizes, nothing in"); t.got(f[0].job, 1000); t.step(NOW); t.coming(in, all); ok(in == 1000 && all == sum, "what has come of one counts as it comes");
      for (auto& q : f) t.fetched(q.job, 200, Bytes(site.files.at(q.path))); run(t, net); t.coming(in, all); ok(in == sum && all == sum && g[2].state == FILE_CAME, "all in: as much as there was"); t.afresh(); run(t, net); t.coming(in, all); ok(in == 0 && all == 0, "and from the start again"); }
    // the copy's set names every file, and has only the page: a pack is fetched once, and all of it is kept
    { StoreSetup c = setup(dir()); c.seed = [&](const std::string& p, Bytes& o) { if (p != "assets/manifest.json" && p != "index.html") return false; o = site.files.at(p); return true; }; c.seedHas = [&](const std::string& p) { return p == "index.html"; }; Store t; t.open(c); net.log.clear();
      Got a, b; ask(t, "assets/real/a", a); run(t, net); ask(t, "assets/real/b", b); run(t, net); ok(a.state == FILE_CAME && b.state == FILE_CAME && net.count("assets/packs/") == 1, "a pack is fetched once for all its files, though the copy's set names them");
      { Net off{ &site }; off.up = false; Store u; u.open(c); Got q; ask(u, "assets/real/b", q); run(u, off); ok(q.state == FILE_CAME, "and they are here at the next start, with no network"); } }
    // full
    { const std::string k = dir(); StoreSetup c = setup(k); c.limit = 7000; Store s; s.open(c); Got a, c1; ask(s, "assets/real/a", a); run(s, net); ok(a.state == FILE_CAME, "within the limit"); ask(s, "assets/real/c", c1); run(s, net); ok(c1.state == FILE_FAILED && in(c1.text, "full"), "over it: failed, and says full"); const std::string r = report(s, net); ok(in(r, "\"files\":2,\"bytes\":6000,") && in(r, "\"temps\":0"), "never over the limit");
      Got again; ask(s, "assets/real/a", again); run(s, net); ok(again.state == FILE_CAME, "what's here is still served"); }
    // the disk refuses the write itself
    { const std::string k = dir(); const pid_t pid = fork();
      if (!pid) { signal(SIGXFSZ, SIG_IGN); Store s; s.open(setup(k)); Got i; ask(s, "index.html", i); run(s, net); rlimit r{ 1000, 1000 }; setrlimit(RLIMIT_FSIZE, &r); Got a; ask(s, "assets/real/a", a); run(s, net); const std::string q = report(s, net); _exit(i.state == FILE_CAME && a.state == FILE_FAILED && in(a.text, "not written") && in(q, "\"temps\":0") && in(q, "\"bad\":0") ? 0 : 1); }
      int st = 0; waitpid(pid, &st, 0); ok(WIFEXITED(st) && !WEXITSTATUS(st), "a write that fails: failed, with why, nothing half left"); }
    { const pid_t pid = fork();
      if (!pid) { signal(SIGXFSZ, SIG_IGN); Store s; s.open(setup(dir())); rlimit r{ 100, 100 }; setrlimit(RLIMIT_FSIZE, &r); Got a; ask(s, "assets/real/a", a); run(s, net); _exit(a.state == FILE_FAILED && in(a.text, "not written") ? 0 : 1); }
      int st = 0; waitpid(pid, &st, 0); ok(WIFEXITED(st) && !WEXITSTATUS(st), "no room for the first set itself: those waiting are told"); }
    // a set says which C++ it needs
    { const std::string k = dir(); Site v2; v2.core = 2; v2.publish(page, { p0 }); Net n{ &v2 };
      auto app = [&](int core) { StoreSetup c = setup(k); c.core = core; return c; };
      { Store s; s.open(app(2)); Got a; ask(s, "index.html", a); run(s, n); ok(a.state == FILE_CAME, "a set for this app is used"); }
      const std::map<std::string, std::string> page3{ { "index.html", body("needs3", 500) } }; Site v3; v3.core = 3; v3.publish(page3, { p0 }); Net n3{ &v3 };
      { Store s; s.open(app(2)); run(s, n3); Got i; ask(s, "index.html", i); run(s, n3); const std::string r = report(s, n3); ok(i.text == page.at("index.html") && in(r, "\"kept\":3") && in(r, "\"ready\":0") && n3.count("index.html") == 1, "one that needs a newer app is kept, its page got beforehand"); }
      { Store s; s.open(app(2)); Got i; ask(s, "index.html", i); run(s, n3); ok(i.text == page.at("index.html"), "and not taken up at a later start"); }
      { Net off{ &v3 }; off.up = false; Store s; s.open(app(3)); Got i; ask(s, "index.html", i); run(s, off); ok(i.state == FILE_CAME && i.text == page3.at("index.html"), "the app updated: taken up at its first start"); }
      { Site older = v2; Net o{ &older }; Store s; s.open(app(3)); run(s, o); Got i; ask(s, "index.html", i); run(s, o); ok(i.text == page3.at("index.html") && in(report(s, o), "\"next\":\"\""), "a set for an older app is passed over"); }
      { StoreSetup c = app(4); Site seed; seed.core = 4; seed.publish({ { "index.html", body("seed4", 500) } }, {}); c.seed = [&](const std::string& p, Bytes& o) { const auto it = seed.files.find(p); if (it == seed.files.end()) return false; o = it->second; return true; }; c.online = false;
        Net off{ &seed }; Store s; s.open(c); Got i; ask(s, "index.html", i); run(s, off); ok(i.state == FILE_CAME && i.text == S(seed.files.at("index.html")), "an app updated past what it had stored starts from its own copy"); }
      { Store s; s.open([&] { StoreSetup c = setup(dir()); c.core = 2; return c; }()); Got i; ask(s, "index.html", i); run(s, n3); ok(i.state == FILE_FAILED && in(i.text, "newer app"), "nothing but a set for a newer app: failed, with why"); } }
    // names that could lead out of the folder
    for (const char* name : { "../x", "a/../../x", "/etc/x", "a//x", "a/./x", "a\\\\x" }) { Site b; b.publish({ { name, "y" } }, {}); Net n{ &b }; Store s; s.open(setup(dir())); Got a; ask(s, name, a); run(s, n); ok(a.state == FILE_FAILED && !n.count("x"), "a set with such a name is refused"); }
    for (auto& x : dirs) if (system(("rm -rf '" + x + "'").c_str())) printf("left: %s\n", x.c_str());
    printf("store on the Mac: %d checks, %d failed\n", checks, bad); return bad != 0;
}
