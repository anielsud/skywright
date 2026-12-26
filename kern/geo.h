// The ground streamed past a place's baked squares: web-mercator tiles of heights and photos at three zooms, a sample taking the finest that
// has come. Which are wanted as the camera flies, in what order, which are let go of, and what is to be made again are decided here; the page
// (src/geostream.js) fetches what is asked for and has the browser decode it. What a sample wanted and went without is noted: when it
// comes, the box of those samples is told of (told), and only the ground made from something worse is ever made again.
// A tile's key is one number: its zoom, row, column, and whether it is a photo (1) or heights (0).
#pragma once
#include "mem.h"
#include "fmath.h"
#include "row.h"
#include "seafloor.h"
#include "png.h"

// a frame's share of some work: the milliseconds, by the page's clock, or (stepClock.js, the tests' stepper) a count of slices
struct Budget { double until; i32 n; void set(double ms, int units) { n = units; until = units ? -1 : p_clock() + ms; } bool more() { return until < 0 ? n-- > 0 : p_clock() < until; } };

// Things found by their key (never below 0), 2^B places for them; born: the order they came in
template <class T, int B> struct Keyed {
  static constexpr int SLOTS = 1 << B; i32 n, births; T t[SLOTS];
  void init() { n = births = 0; for (T& q : t) q.key = -1; }
  static u32 slot(i32 k) { return ((u32)k * 2654435761u) >> (32 - B); }
  int at(i32 k) const { u32 i = slot(k); while (t[i].key >= 0 && t[i].key != k) i = (i + 1) & (SLOTS - 1); return t[i].key == k ? (int)i : ~(int)i; }
  T* get(i32 k) { const int i = at(k); return i < 0 ? 0 : t + i; }
  T* add(i32 k) { const int i = at(k); if (i >= 0) return t + i; T* q = t + ~i; *q = T{}; q->key = k; q->born = births++; n++; return q; } // (there already, or new; the caller sees that there is room)
  void cut(i32 k) { // (those after it in its run move up)
    const int i = at(k); if (i < 0) return; n--;
    for (u32 h = (u32)i, j = h;;) { t[h].key = -1; for (;;) { j = (j + 1) & (SLOTS - 1); if (t[j].key < 0) return; const u32 s = slot(t[j].key); if (((j - s) & (SLOTS - 1)) >= ((j - h) & (SLOTS - 1))) break; } t[h] = t[j]; h = j; }
  }
  void cutOldest() { const T* o = 0; for (const T& q : t) if (q.key >= 0 && (!o || q.born < o->born)) o = &q; if (o) cut(o->key); }
};
struct GeoTile { i32 key, born, used; void* d; }; // (heights: 256 x 256 floats; a photo: 256 x 256 x 3 bytes; used: the clock when last read)
struct Missed { double b[4]; i32 key, born; }; // (the box of the samples that wanted it)
struct Refused { double at; i32 key, born, n, pad; }; // (a tile that couldn't be had: how often, and when it may be asked for again, ms)

struct Done { void* d; double at; i32 job, key; }; // (what came back for a job: d its numbers, 0 it couldn't be had; at: when, ms)
struct Seed { i32 key; u32 at, n; }; // (a tile's file shipped with the place: where in the seeds' bytes)
struct Geo {
  static constexpr int SIDE = 256, FLYING = 6, TELL = 4, KEEP = 120, MISSED = 3000, REFUSED = 3000; // (KEEP: tiles kept, a pair of them ~450 KB)
  static constexpr double RAD = 3.141592653589793 / 180, PLAN = 700, MARGIN = 50; // (PLAN: ms between plans; MARGIN: m round what is told of)
  struct Level { int Z; double r, lead; };
  // finest first. r: how far round the camera (m); lead: how far ahead on its way (s). z10: ~110-150 m a pixel, the coarse square's own detail,
  // for the tiles, the physics and the map; z8 the far land out to ~70 km; z6 under everything (r 0: the far land's reach and 40 km)
  static constexpr Level LEVELS[3] = {{10, 30000, 25}, {8, 80000, 30}, {6, 0, 40}};
  struct Box { double b[4]; };
  // what the page is to do after a step: tiles to fetch, boxes whose ground is to be made again
  struct { i32 nAsk, nTell, ask[FLYING], job[FLYING]; u32 seed[FLYING]; i32 seedN[FLYING]; double tell[TELL][4], c[3]; } out; // (job: each ask's number; seed: its file where the place has it, 0 none; c: the last colour asked for by itself)
  double lat0, lon0, cs, sn, kx, kz, inset[4], fbh, fbc[3], wl, tint[3]; // (kx, kz: metres to degrees; inset: what the baked squares cover by themselves; fb: where nothing has come at all; wl: the sea's level, NaN: none given a floor)
  double vx, vz, camx, camz, camT, planned; i32 clock, zMax, tinted, seen, memo[2]; // (camT: when the camera was there, ms; seen: whether it has been)
  Keyed<GeoTile, 10> t; Keyed<Missed, 12> miss; Keyed<Refused, 12> no; i32 flying[FLYING], jobs[FLYING], nFly, head, lastJob, evictDue; Done done[FLYING]; i32 nDone; u8* seeds; game::Row<Seed> seeded; game::Row<i32> want, queue; game::Row<Box> rects; i32 told; // (head, told: how far the queue and the boxes have been gone through)

  // the place: its middle, its frame's turn from north (degrees), what the baked squares cover by themselves (4), the height and colour (3) where nothing has come, the sea's level (NaN: none)
  void place(const double* d) { constexpr double R = 6371008.8; lat0 = d[0]; lon0 = d[1]; const double th = d[2] * RAD; cs = fcos(th); sn = fsin(th); kx = 1 / (R * fcos(lat0 * RAD) * RAD); kz = 1 / (R * RAD); memcpy(inset, d + 3, 32); fbh = d[7]; memcpy(fbc, d + 8, 24); wl = d[11]; }
  void init() { memset((void*)this, 0, sizeof *this); zMax = 10; tint[0] = tint[1] = tint[2] = 1; t.init(); miss.init(); no.init(); fresh(); forget(); }
  void forget() { memo[0] = memo[1] = -1; }
  // a new World: nothing it is made of has used anything yet
  void fresh() { miss.init(); rects.n = told = 0; seen = 0; vx = vz = 0; planned = -1e9; }
  static i32 keyOf(int kind, int Z, int tx, int ty) { return ((Z * 4096 + ty) * 4096 + tx) * 2 + kind; }

  // ---- a sample
  const void* find(int kind, int Z, int tx, int ty) { const i32 k = keyOf(kind, Z, tx, ty); int i = memo[kind]; if (i < 0 || t.t[i].key != k) { i = t.at(k); if (i < 0) return 0; memo[kind] = i; } t.t[i].used = clock; return t.t[i].d; }
  void missed(int kind, int Z, int tx, int ty, double x, double z) {
    const i32 k = keyOf(kind, Z, tx, ty); Missed* m = miss.get(k); if (!m) { if (miss.n > MISSED) miss.cutOldest(); m = miss.add(k); m->b[0] = m->b[2] = x; m->b[1] = m->b[3] = z; return; }
    double* b = m->b; if (x < b[0]) b[0] = x; if (z < b[1]) b[1] = z; if (x > b[2]) b[2] = x; if (z > b[3]) b[3] = z;
  }
  // the game's frame to web mercator, 0..1, and back to it from latitude and longitude (tools/realworld/bake.py to_latlon, to_local)
  void merc(double x, double z, double* o) const { const double E = x * cs - z * sn, N = -x * sn - z * cs, lat = lat0 + N * kz, lon = lon0 + E * kx, s = fsin(lat * RAD); o[0] = (lon + 180) / 360; o[1] = 0.5 - flog((1 + s) / (1 - s)) / (4 * 3.141592653589793); }
  void local(double lat, double lon, double& x, double& z) const { const double E = (lon - lon0) / kx, N = (lat - lat0) / kz; x = E * cs - N * sn; z = -(E * sn + N * cs); }
  static double latOf(double ty, double n) { const double e = fexp(3.141592653589793 * (1 - 2 * ty / n)); return jatan((e - 1 / e) / 2); } // (radians)
  // C numbers at pixel fx, fy of zoom Z, across into the tiles beside at the edges (one that isn't there: this one's edge)
  template <class S, int C> bool px(int kind, int Z, double fx, double fy, double* o) {
    const double gx = fl(fx), gy = fl(fy), u = fx - gx, v = fy - gy; const int X = (int)gx, Y = (int)gy, lx = X & 255, ly = Y & 255; const S* d = (const S*)find(kind, Z, X >> 8, Y >> 8); if (!d) return false; const S* k = d + (ly * 256 + lx) * C;
    if (lx < 255 && ly < 255) { for (int c = 0; c < C; c++) o[c] = (k[c] * (1 - u) + k[c + C] * u) * (1 - v) + (k[c + 256 * C] * (1 - u) + k[c + 257 * C] * u) * v; return true; }
    auto one = [&](int a, int b) { const S* e = (const S*)find(kind, Z, a >> 8, b >> 8); return e ? e + ((b & 255) * 256 + (a & 255)) * C : k; }; const S *b = one(X + 1, Y), *c = one(X, Y + 1), *e = one(X + 1, Y + 1);
    for (int q = 0; q < C; q++) o[q] = (k[q] * (1 - u) + b[q] * u) * (1 - v) + (c[q] * (1 - u) + e[q] * u) * v; return true;
  }
  template <class S, int C> bool level(int kind, int Z, const double* m, double* o, double& fx, double& fy) { const double n = 256 * (double)(1 << Z); fx = m[0] * n - 0.5; fy = m[1] * n - 0.5; return px<S, C>(kind, Z, fx, fy, o); }
  template <class S, int C> bool finest(int kind, double x, double z, double* o) {
    double m[2], fx, fy; merc(x, z, m); for (const Level& L : LEVELS) { if (L.Z > zMax) continue; if (level<S, C>(kind, L.Z, m, o, fx, fy)) return true; missed(kind, L.Z, (int)fl(fx) >> 8, (int)fl(fy) >> 8, x, z); } return false;
  }
  double height(double x, double z) { double h; return finest<float, 1>(0, x, z, &h) ? h : fbh; }
  // sRGB, 0..1, tinted to the baked photos, times their gain
  void colour(double x, double z, double g, double* c) { double v[3]; const bool y = finest<u8, 3>(1, x, z, v); for (int o = 0; o < 3; o++) c[o] = lo(1, y ? v[o] / 255 * tint[o] * g : fbc[o] * g); }
  // a photo's own colour (0..255) at one zoom, for matching the tint; whether there is one
  bool bare(double x, double z, int Z, double* c) { double m[2], fx, fy; merc(x, z, m); return level<u8, 3>(1, Z, m, c, fx, fy); }

  // ---- what to fetch: every level's tiles within its radius of the camera and of a point ahead on its way, but for those the baked squares
  // cover by themselves; nearest first, the coarse backdrop before everything
  void boxOf(int Z, int tx, int ty, double* b) const {
    const double n = (double)(1 << Z); b[0] = b[1] = INF; b[2] = b[3] = -INF;
    for (int c = 0; c < 4; c++) { double x, z; local(latOf(ty + (c >> 1), n) / RAD, (tx + (c & 1)) / n * 360 - 180, x, z); b[0] = lo(b[0], x); b[1] = lo(b[1], z); b[2] = hi(b[2], x); b[3] = hi(b[3], z); }
  }
  static double off(const double* b, double x, double z) { return hyp2(hi(hi(b[0] - x, 0), x - b[2]), hi(hi(b[1] - z, 0), z - b[3])); }
  bool inFlight(i32 k) const { for (int q = 0; q < nFly; q++) if (flying[q] == k) return true; return false; }
  bool wanted(i32 k) const { for (int q = 0; q < want.n; q++) if (want.p[q] == k) return true; return false; }
  void plan(double x, double z, double now, double reach) {
    struct Near { double d; i32 k; }; areset(); Vec<Near> L; const double v = hyp2(vx, vz), sp = v ? v : 1;
    for (const Level& V : LEVELS) {
      const double R = V.r ? V.r : reach + 40000, lead = lo(V.lead * v, R); const int n = 1 << V.Z, from = L.n;
      for (int c = 0; c < (lead > 2000 ? 2 : 1); c++) {
        const double ox = c ? x + vx / sp * lead : x, oz = c ? z + vz / sp * lead : z; double a0 = 1, b0 = 1, a1 = 0, b1 = 0;
        for (int q = 0; q < 4; q++) { double m[2]; merc(ox + (q & 1 ? R : -R), oz + (q & 2 ? R : -R), m); a0 = lo(a0, m[0]); a1 = hi(a1, m[0]); b0 = lo(b0, m[1]); b1 = hi(b1, m[1]); }
        for (int ty = (int)hi(0, fl(b0 * n)); ty <= (int)lo(n - 1, fl(b1 * n)); ty++) for (int i = (int)fl(a0 * n); i <= (int)fl(a1 * n); i++) {
          const int tx = i & (n - 1); const i32 k = keyOf(0, V.Z, tx, ty); bool had = false; for (int q = from; q < L.n && !had; q++) had = L[q].k == k; if (had) continue; /* (round the world: the column wraps) */
          double b[4]; boxOf(V.Z, tx, ty, b); if ((b[0] >= inset[0] && b[1] >= inset[1] && b[2] <= inset[2] && b[3] <= inset[3]) || off(b, ox, oz) > R) continue;
          const double d = off(b, x, z); L.push({V.Z == 6 ? d - 1e7 : V.Z == 10 ? d : d / 2, k});
        }
      }
    }
    msort(L.p, L.n, [](const Near& a, const Near& b) { return a.d < b.d; }); want.n = queue.n = head = 0;
    for (int q = 0; q < 2 * L.n; q++) { const i32 k = L[q >> 1].k + (q & 1); want.push(k); if (t.get(k) || inFlight(k)) continue; const Refused* r = no.get(k); if (!r || r->at <= now) queue.push(k); } // (its heights, then its photo)
  }
  // the requests kept going, FLYING at once
  void ask() {
    out.nAsk = 0; while (nFly < FLYING && head < queue.n) { const i32 k = queue.p[head++]; if (t.get(k) || inFlight(k)) continue; const int a = out.nAsk++; out.ask[a] = flying[nFly] = k; out.job[a] = jobs[nFly++] = ++lastJob; out.seed[a] = 0; out.seedN[a] = 0;
      for (int q = 0; q < seeded.n; q++) if (seeded.p[q].key == k) { out.seed[a] = (u32)(uptr)(seeds + seeded.p[q].at); out.seedN[a] = (i32)seeded.p[q].n; } }
  }
  // what came back for a job (d: from now on the module's; 0: it couldn't be had), kept till it is taken in
  void file(i32 job, void* d, double now) { for (int q = 0; q < nFly; q++) if (jobs[q] == job) { for (int e = 0; e < nDone; e++) if (done[e].job == job) { hfree(d); return; } done[nDone++] = {d, now, job, flying[q]}; return; } hfree(d); }
  // the next of them, the lowest numbered first: 0 none, 1 one taken in, 2 and the tint is to be matched (before the next is taken)
  int take() {
    if (evictDue) { evictDue = 0; evict(); } if (!nDone) return 0; int f = 0; for (int q = 1; q < nDone; q++) if (done[q].job < done[f].job) f = q; const Done r = done[f]; done[f] = done[--nDone];
    if (!r.d) { refused(r.key, r.at); return 1; } const bool tint = arrived(r.key, r.d); evictDue = 1; return tint ? 2 : 1;
  }
  // once a frame, the camera at x, z; now: ms; reach: how far the far land is seen (m)
  void step(double x, double z, double now, double reach) {
    clock++; if (!seen) { seen = 1; camx = x; camz = z; camT = now; }
    else { const double dt = (now - camT) / 1000; if (dt > 0.05) { const double k = lo(1, dt / 2); vx += ((x - camx) / dt - vx) * k; vz += ((z - camz) / dt - vz) * k; camx = x; camz = z; camT = now; } }
    if (now - planned > PLAN) { planned = now; plan(x, z, now, reach); } ask();
    for (out.nTell = 0; out.nTell < TELL && told < rects.n; told++) { const double* b = rects.p[told].b; double* o = out.tell[out.nTell++]; o[0] = b[0] - MARGIN; o[1] = b[1] - MARGIN; o[2] = b[2] + MARGIN; o[3] = b[3] + MARGIN; } if (told == rects.n) rects.n = told = 0; // (a few a frame)
  }
  // whether a photo of the coarsest level is still to come: the tint is matched on those, all of them (on whichever were in first, the far ground's colour went by the order they came in)
  bool coarseDue() { auto is = [](i32 k) { return (k & 1) && k >> 25 == 6; }; for (int q = 0; q < nFly; q++) if (is(flying[q])) return true; for (int q = head; q < queue.n; q++) if (is(queue.p[q]) && !t.get(queue.p[q])) return true; return false; }
  void landed(i32 k) { for (int q = 0; q < nFly; q++) if (flying[q] == k) { flying[q] = flying[--nFly]; jobs[q] = jobs[nFly]; return; } }
  // it couldn't be had: again in 10 s, 20 s ... 2 min
  void refused(i32 k, double now) { landed(k); Refused* r = no.get(k); if (!r) { if (no.n > REFUSED) no.cutOldest(); r = no.add(k); } r->n++; r->at = now + (r->n > 5 ? 120000 : lo(120000, 5000 * (double)(1 << r->n))); }
  // it has come, d its own from now on; whether it's a photo and the tint isn't matched yet
  bool arrived(i32 k, void* d) {
    landed(k); GeoTile* q = t.get(k); if (!q) { if (t.n >= t.SLOTS / 2) { hfree(d); return false; } q = t.add(k); } hfree(q->d); q->d = d; q->used = clock; forget(); no.cut(k);
    const Missed* m = miss.get(k); if (m) { Box b; memcpy(b.b, m->b, 32); miss.cut(k); rects.push(b); } return (k & 1) && !tinted && !coarseDue();
  }
  /* all it holds, given back */
  void free() { for (GeoTile& q : t.t) if (q.key >= 0) hfree(q.d); for (int q = 0; q < nDone; q++) hfree(done[q].d); hfree(seeds); hfree(seeded.p); hfree(want.p); hfree(queue.p); hfree(rects.p); }
  void drop(i32 k) { GeoTile* q = t.get(k); if (!q) return; hfree(q->d); t.cut(k); forget(); }
  // over KEEP, those not wanted go, the longest unread first, some way below it
  void evict() {
    if (t.n <= KEEP) return; areset(); Vec<GeoTile> L; for (const GeoTile& q : t.t) if (q.key >= 0 && !wanted(q.key)) L.push(q);
    msort(L.p, L.n, [](const GeoTile& a, const GeoTile& b) { return a.used != b.used ? a.used < b.used : a.born < b.born; }); for (int q = 0; q < L.n && t.n > KEEP * 0.85; q++) drop(L[q].key);
  }
  // everything made from it: all the ground outside the inset, four slabs
  void all() { constexpr double B = 1e7; const double* I = inset; rects.push({{-B, -B, B, I[1]}}); rects.push({{-B, I[3], B, B}}); rects.push({{-B, I[1], I[0], I[3]}}); rects.push({{I[2], I[1], B, I[3]}}); }
};

// The coarse backdrop shipped with a place (assets/real/<id>/geo.bin, tools/realworld/geotiles.mjs): "SKG1", a u32 of its header's length, the header
// ({"v":1,"tiles":[["e"|"i", zoom, column, row, bytes], ...]}), the tile files back to back, exactly as the hosts serve them. d: n bytes, the stream's
// from now on. A bad file is ignored, all of it
static bool geoSeeds(Geo* g, u8* d, u32 n) {
  hfree(g->seeds); g->seeds = d; g->seeded.n = 0; if (n < 8 || d[0] != 'S' || d[1] != 'K' || d[2] != 'G' || d[3] != '1') return false;
  const u32 hl = d[4] | d[5] << 8 | d[6] << 16 | (u32)d[7] << 24; if (hl > n - 8) return false; const u8 *p = d + 8, *end = p + hl; u32 at = 8 + hl;
  auto skip = [&] { while (p < end && (*p == ' ' || *p == ',' || *p == '\n' || *p == '\r' || *p == '\t')) p++; }; auto is = [&](char c) { skip(); if (p >= end || *p != c) return false; p++; return true; };
  auto number = [&](u32& v) { skip(); if (p >= end || *p < '0' || *p > '9') return false; v = 0; for (; p < end && *p >= '0' && *p <= '9'; p++) { if (v > 100000000) return false; v = v * 10 + (*p - '0'); } return true; };
  bool found = false; for (; p + 7 <= end && !found; p++) found = p[0] == '"' && p[1] == 't' && p[2] == 'i' && p[3] == 'l' && p[4] == 'e' && p[5] == 's' && p[6] == '"'; if (!found) return false; p += 6;
  if (!is(':') || !is('[')) return false;
  while (is('[')) { if (!is('"') || p + 2 > end || (*p != 'e' && *p != 'i') || p[1] != '"') return false; const int kind = *p == 'i'; p += 2; u32 Z, tx, ty, len;
    if (!number(Z) || !number(tx) || !number(ty) || !number(len) || !is(']') || Z > 30 || tx > 4095 || ty > 4095 || len > n - at) return false; g->seeded.push({Geo::keyOf(kind, (int)Z, (int)tx, (int)ty), at, len}); at += len; }
  return is(']');
}

// A decoded picture (256 x 256, rgba) into what its tile keeps (in o). Heights, Terrarium's: red * 256 + green + blue / 256 - 32768, the flat sea
// given its floor, wl its level (NaN: none): depth by distance from the shore inside this tile (the floor is at its deepest ~500 m off one), a smaller
// run counting as sea at the coarse zooms. A photo: shade lit only by blue skylight lifted towards the sunlit colour, as the bake's lift_shadows
static void geoMade(i32 k, const u8* d, double wl, void* o) {
  constexpr int N = Geo::SIDE * Geo::SIDE;
  if (!(k & 1)) {
    float* H = (float*)o; for (int q = 0; q < N; q++) H[q] = (float)(d[q * 4] * 256 + d[q * 4 + 1] + d[q * 4 + 2] / 256.0 - 32768);
    if (wl == wl) { const int Z = k >> 25, ty = k >> 13 & 4095; const double n = (double)(1 << Z); sea(H, Geo::SIDE, 40075016.7 * fcos(Geo::latOf(ty + 0.5, n)) / (256 * n), wl, 0.05, 25, (int)hi(4, 64 >> (10 - Z))); } return;
  }
  u8* C = (u8*)o; for (int q = 0; q < N; q++, d += 4, C += 3) {
    const double r = d[0], g = d[1], b = d[2], L = r * 0.3 + g * 0.59 + b * 0.11; double s = clampd((60 - L) / 45, 0, 1); s = s * s * (3 - 2 * s); s *= 1 - clampd((b - g * 1.1) / 20, 0, 1); const double m = 1 + 0.9 * s;
    C[0] = (u8)lo(255, r * m * (1 + 0.12 * s) + 0.5); C[1] = (u8)lo(255, g * m + 0.5); C[2] = (u8)lo(255, b * m * (1 - 0.42 * s) + 0.5);
  }
}

EX(geoNew) Geo* geoNew(const double* d) { Geo* g = (Geo*)halloc(sizeof(Geo)); g->init(); g->place(d); return g; } // (d: Geo::place)
EX(geoOut) const void* geoOut(const Geo* g) { return &g->out; }
EX(geoFresh) void geoFresh(Geo* g) { g->fresh(); }
EX(geoPlan) void geoPlan(Geo* g, double x, double z, double now, double reach) { g->plan(x, z, now, reach); }
EX(geoAsk) int geoAsk(Geo* g) { g->ask(); return g->out.nAsk; }
EX(geoStep) int geoStep(Geo* g, double x, double z, double now, double reach) { g->step(x, z, now, reach); return g->out.nAsk + g->out.nTell; }
EX(geoBusy) int geoBusy(const Geo* g) { return (g->nFly || g->head < g->queue.n ? 1 : 0) | (g->nFly || g->rects.n ? 2 : 0); } // (1: tiles still to come of the last plan; 2: some on their way, or ground still to be made again)
EX(geoRefused) void geoRefused(Geo* g, i32 k, double now) { g->refused(k, now); } // (by its key, at once: tools/test, the reference)
EX(geoFile) void geoFile(Geo* g, i32 job, void* d, double now) { g->file(job, d, now); }
EX(geoTake) int geoTake(Geo* g) { return g->take(); }
EX(geoSeed) void geoSeed(Geo* g, u8* d, u32 n) { if (!geoSeeds(g, d, n)) { hfree(g->seeds); g->seeds = 0; g->seeded.n = 0; } }
EX(geoUnseed) void geoUnseed(Geo* g) { hfree(g->seeds); g->seeds = 0; g->seeded.n = 0; }
EX(geoSeeded) int geoSeeded(const Geo* g) { return g->seeded.n; }
// THE TILE JOB (bytes in, bytes out, nothing kept: the fetch worker's today). Tile k's bytes, n of them, into what the tile keeps (geoMade), at o (room for
// 65536 floats): heights from their PNG file as it came; a photo from its pixels, which the platform's decoder makes (256 x 256 rgba). Its length; 0: not such a
// picture, or damaged
EX(geoJob) int geoJob(i32 k, const u8* in, u32 n, double wl, void* o) {
  constexpr u32 PX = Geo::SIDE * Geo::SIDE;
  if (k & 1) { if (n != PX * 4) return 0; geoMade(k, in, wl, o); return PX * 3; }
  u8* px = (u8*)halloc(PX * 4); const bool ok = pngPixels(in, n, Geo::SIDE, Geo::SIDE, px); if (ok) geoMade(k, px, wl, o); hfree(px); return ok ? PX * 4 : 0;
}
EX(geoArrived) int geoArrived(Geo* g, i32 k, void* d) { return g->arrived(k, d); }
EX(geoEvict) void geoEvict(Geo* g) { g->evict(); }
EX(geoDrop) void geoDrop(Geo* g, i32 k) { g->drop(k); }
EX(geoTint) void geoTint(Geo* g, double r, double y, double b) { g->tint[0] = r; g->tint[1] = y; g->tint[2] = b; }
EX(geoTinted) void geoTinted(Geo* g, int on) { g->tinted = on; }
EX(geoAll) void geoAll(Geo* g) { g->all(); }
EX(geoMake) void geoMake(i32 k, const u8* d, double wl, void* o) { geoMade(k, d, wl, o); }
// one point, for what the page asks by itself (realworld.js): no finer than zoom zMax
EX(geoHeight) double geoHeight(Geo* g, double x, double z, int zMax) { const i32 was = g->zMax; g->zMax = zMax; const double h = g->height(x, z); g->zMax = was; return h; }
EX(geoColour) void geoColour(Geo* g, double x, double z, double gain, int zMax) { const i32 was = g->zMax; g->zMax = zMax; g->colour(x, z, gain, g->out.c); g->zMax = was; }
EX(geoBare) int geoBare(Geo* g, double x, double z, int Z) { return g->bare(x, z, Z, g->out.c); }
// (for the tests: where its tables lie: tiles, missed, wanted, still to be asked for, on their way)
EX(geoTables) const i32* geoTables(const Geo* g) { static i32 r[8]; const i32 v[8] = {(i32)(uptr)g->t.t, (i32)(uptr)g->miss.t, (i32)(uptr)g->want.p, g->want.n, (i32)(uptr)(g->queue.p + g->head), g->queue.n - g->head, (i32)(uptr)g->flying, g->nFly}; memcpy(r, v, sizeof r); return r; }
