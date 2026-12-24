// What's laid over a finished vehicle's paint: its paint scheme (src/liveries.js: what one is, and how the shader draws its layers), and which of its pieces are only
// there up close.
#pragma once
namespace build {
// a scheme: its layers' and its finishes' lists of the parts they're for, each part said four ways: [kind, which] (none in the list: every part)
enum { ON_INDEX, ON_PART, ON_KIND, ON_BODY };
struct Rule { i32 n; const double* on; double set[5]; }; // (set: a finish's roughness, metal, clear coat, its roughness, how much it mirrors; NaN: as it was)
struct Scheme { i32 word, layers, finishes, roundels; Rule* L; };
static List<Scheme> SCHEMES;
static const Scheme* schemeOf(int word) { if (word <= 0) return 0; for (int i = 0; i < SCHEMES.n; i++) if (SCHEMES.p[i].word == word) return SCHEMES.p + i; return 0; }
static bool meant(const Rule& r, const Def& d, int k) {
  if (r.n < 0) return true; for (int i = 0; i < r.n; i++) { const int v = (int)r.on[i * 2 + 1]; switch ((int)r.on[i * 2]) { case ON_INDEX: if (v == k) return true; break; case ON_PART: if (v == d.word()) return true; break; case ON_KIND: if (v == d.kind()) return true; break; default: if (bodyish(d)) return true; } } return false;
}
static bool panelled(const Coat& c) { return c.type == PHYSICAL && c.look == LOOK_SKIN; }
static void schemed(Vehicle& V) {
  const Scheme* s = schemeOf(V.livery); if (!s) return; i32* to = anew<i32>(C.n + 1); const int had = C.n;
  for (int k = 0; k < V.P.n; k++) { const Prt& p = V.P.p[k]; if (p.first < 0) continue; const Def& d = *defOf(p.word); i32 mask = 0; for (int l = 0; l < s->layers; l++) if (meant(s->L[l], d, k)) mask |= 1 << l; const Rule* f = 0; for (int l = 0; l < s->finishes && !f; l++) if (meant(s->L[s->layers + l], d, k)) f = &s->L[s->layers + l];
    if (!s->roundels) for (int i = p.first; i < V.N.n; i++) { Nod& a = V.N.p[i]; if (a.part == k && mesh(a) && a.paint >= 0 && AK.p[a.paint].shop == 1 && AK.p[a.paint].name == W_ROUNDEL) a.how &= ~SEEN; } // (a scheme with its own markings)
    bool plain = true; if (f) for (int c = 0; c < 5; c++) if (f->set[c] == f->set[c]) plain = false; if (!mask && plain) continue; memset(to, 0xff, had * 4);
    for (int i = p.first; i < V.N.n; i++) { Nod& a = V.N.p[i]; if (a.part != k || !mesh(a) || a.paint < 0 || a.paint >= had || a.how & LOOSE || !panelled(coat(a.paint))) continue; i32& t = to[a.paint];
      if (t < 0) { t = paintFrom(a.paint); Coat& c = C.p[t]; if (f) { double* set[5] = {&c.rough, &c.metal, &c.cc, &c.ccRough, &c.env}; for (int q = 0; q < 5; q++) if (f->set[q] == f->set[q]) *set[q] = f->set[q]; } c.did |= DID_LIVERY; c.livery = s->word; c.mask = mask; t = paintSettled(t); } a.paint = t; } }
}
// how far off its small pieces go: 40 m and 1.2 times half its box's diagonal. They cast no shadow, and aren't there at all on a vehicle only seen from outside (full: not one)
static void nearby(Vehicle& V, bool full) {
  for (int i = 0; i < V.N.n; i++) { Nod& a = V.N.p[i]; if (!mesh(a) || !(a.yes & Y_NEAR)) continue; a.how &= ~SHADOWS; if (!full) a.how &= ~SEEN; }
  fig::Box b; for (int k = 0; k < V.P.n; k++) each(V, partTop(V, k), [&](int i) { const Nod& a = V.N.p[i]; if (mesh(a)) both(b, boxIn(boxOf(V.S.p[a.shape]), frameOf(a.W))); }); V.radius = b.a.x > b.b.x ? 2 : len(b.b - b.a) / 2;
}
}
// a scheme: rows of [how many the list has (-1: all), a pair each...], a finish's followed by its five numbers
EX(schemeGiven) void schemeGiven(int word, int layers, int finishes, int roundels, const double* d) {
  using namespace build; if (schemeOf(word)) return; Scheme& s = SCHEMES.add(); s.word = word; s.layers = layers; s.finishes = finishes; s.roundels = roundels; const int n = layers + finishes; s.L = (Rule*)halloc((n + 1) * sizeof(Rule));
  for (int i = 0; i < n; i++) { Rule& r = s.L[i]; r.n = (int)*d++; const int m = r.n > 0 ? r.n * 2 : 0; double* o = (double*)halloc(m * 8 + 8); memcpy(o, d, m * 8); r.on = o; d += m; if (i >= layers) { memcpy(r.set, d, 40); d += 5; } }
}
// the fifth: its paint scheme, and what goes with distance
EX(vehicleLooks) void vehicleLooks(build::Vehicle* V, int quick, int full) { build::nearby(*V, full); build::schemed(*V); }
// panel k's screens, for whoever draws them (src/liveGlass.js): the picture they're on, how wide and tall it is, how many are drawn, then of each: which of
// liveScreens.js's draws it, which says it has changed (words), how wide and tall, how far down, how often a second; 0: none
EX(liveGlass) const double* liveGlass(const build::Vehicle* V, int k) {
  using namespace build; const Live& l = V->L.p[k]; const Panel& w = F.W[l.panel]; if (l.node[1] < 0 || !w.screens) return 0; i32* down = anew<i32>(w.screens); const Canvas c = canvasOf(w, down); double *o = anew<double>(4 + w.screens * 6), *q = o + 4; int n = 0;
  for (int i = 0; i < w.screens; i++) { const Screen& s = F.V[w.screen + i]; if (s.same >= 0) continue; const double v[6] = {(double)s.draw, (double)s.key, (double)s.px, (double)s.py, (double)down[i], numsOf(s).hz}; memcpy(q, v, 48); q += 6; n++; } o[0] = coat(V->N.p[l.node[1]].paint).map[M_GLOW]; o[1] = c.w; o[2] = c.h; o[3] = n; return o;
}
EX(livePanels) int livePanels(const build::Vehicle* V) { return V->L.n; }
// what hides the foot of a head-up display's glass (node i) from the eye (src/liveHud.js): how many boxes, then each one's middle and half its size
EX(hudBoxes) const double* hudBoxes(const build::Vehicle* V, int i) { using namespace build; double* o = azero<double>(1 + 3 * 6); Told t = told(*V, i, T_OCCLUDERS); if (!t) return o; const int n = t.i(); for (int k = 0; k < n; k++) { const int m = t.i(); for (int c = 0; c < m; c++) { const double v = t.n(); if (k < 3 && c < 6) o[1 + k * 6 + c] = v; } } o[0] = n < 3 ? n : 3; return o; }
