// The people's body: one human mesh (MakeHuman's base, CC0; assets/people/body.*, made by tools/people/mh_convert.py), as each of the four people the crews
// are (its macro targets mixed as MakeHuman mixes them), measured for the rig (rig.h Measure), and posed onto one.
//   The mesh stands in its own rest pose with a skeleton of 163 bones, each of which belongs to one part of the body (S_*: hips, spine, head, upper arm...). A part's
// frame there (its root joint, +Y along it, -Z to the front or the inside of the bend, as the rig's bones have it) is moved onto the rig's bone, and its points blend by the
// mesh's own weights. The fingers wrap the bar that is held; flesh against a seat flattens.
#pragma once
#include "prims.h"
#include "folk/rig.h"
#include "folk/blend.h"
namespace fig {
namespace crew = game::crew;
static const double KS = 1.07; // (the mesh's scale)
enum { S_HIPS = 0, S_SPINE = 2, S_HEAD = 4, S_UARM = 6, S_FARM = 8, S_HAND = 10, S_THIGH = 12, S_SHIN = 14, S_FOOT = 16, NPART = 18 }; // (a point's part of the body; + 1: the left one)
static inline game::V3 gv(V3 v) { return {v.x, v.y, v.z}; }
static inline V3 fv(game::V3 v) { return {v.x, v.y, v.z}; }
static const V3 FRONT = {0, 0, -1};
// a frame: its middle, +Y along dir, +Z away from the front
static Fr frame(V3 o, V3 dir, V3 front) { const V3 y = unit(dir); V3 z = front * -1; z = unit(z - y * dot(z, y)); const V3 x = unit(cross(y, z)); return {x, y, cross(x, y), o}; }
static Fr turnAt(V3 P, const Fr& R) { Fr M = R; M.t = P - turn(R, P); return M; }
static inline Fr stretch(const Fr& M, double y) { return {M.x, M.y * y, M.z, M.t}; }
static Fr undone(const Fr& M) { const V3 a = cross(M.y, M.z), b = cross(M.z, M.x), c = cross(M.x, M.y); const double k = 1 / dot(M.x, a); Fr o = {{a.x * k, b.x * k, c.x * k}, {a.y * k, b.y * k, c.y * k}, {a.z * k, b.z * k, c.z * k}, {0, 0, 0}}; o.t = turn(o, M.t) * -1; return o; }
static game::Qt quatOf(const Fr& M) { return game::turnOf(gv(unit(M.x)), gv(unit(M.y)), gv(unit(M.z))); }

// ---- the files
struct Bone { V3 h, t; i32 up; u8 part, finger, lips, vert, foot; i8 collar; }; // (head and tail, scaled; vert: a vertebra that bends; collar: which way a collarbone goes)
struct Files {
  int n, ni, nb, jn, nt; const float *pos, *jpos; const u16* ix; const u8 *bi, *bw, *eye; const i8* targets; const char *names, *shapes; // (a name a line)
  const i32 *up, *hj, *tj, *joint, *jv; const double* by; // (each bone's parent, and the joints its ends are; a joint: its first point in jv; by: a target's scale)
};
static Files* B0 = 0;
static bool begins(const char* s, const char* w) { while (*w) if (*s++ != *w++) return false; return true; }
static const char* lineAt(const char* s, int k) { while (k--) { while (*s != '\n') s++; s++; } return s; }
static bool isLine(const char* s, const char* a, const char* b = "", const char* c = "") { const char* W[3] = {a, b, c}; for (const char* w : W) while (*w) if (*s++ != *w++) return false; return *s == '\n' || !*s; }
static int boneNo(const char* a, const char* b = "", const char* c = "") { const char* s = B0->names; for (int k = 0; k < B0->nb; k++) { if (isLine(s, a, b, c)) return k; while (*s && *s != '\n') s++; if (*s) s++; } return -1; }
static int partOf(const char* s) {
  const char* e = s; while (*e && *e != '\n') e++; const int left = e - s > 2 && e[-2] == '.' && e[-1] == 'L' ? 1 : 0;
  if (begins(s, "root") || begins(s, "pelvis") || isLine(s, "spine05")) return S_HIPS;
  if (begins(s, "spine0") || begins(s, "clavicle") || begins(s, "shoulder01") || begins(s, "breast") || isLine(s, "neck01")) return S_SPINE;
  if (begins(s, "upperarm")) return S_UARM + left; if (begins(s, "lowerarm")) return S_FARM + left; if (begins(s, "wrist") || begins(s, "metacarpal") || begins(s, "finger")) return S_HAND + left;
  if (begins(s, "upperleg")) return S_THIGH + left; if (begins(s, "lowerleg") || begins(s, "foot") || begins(s, "toe")) return S_SHIN + left; return S_HEAD; // (the neck's upper bones, the face's)
}
static const char* const SIDE[2] = {".R", ".L"};

// ---- who they are: ancestry loosely matching the skin's tone, sex, age, build and height, so that two side by side are two different people
struct Kind { double anc[3], male, age, muscle, weight, height; };
static const Kind PEOPLE[4] = {{{0.1, 0.2, 0.7}, 0.95, 0.12, 0.25, 0.15, 0.25}, {{0.15, 0.55, 0.3}, 0.04, 0.05, 0, -0.25, -0.45}, {{0.85, 0.05, 0.1}, 0.92, 0.28, 0.4, 0.45, 0.45}, {{0, 0.1, 0.9}, 0.06, 0.18, 0.1, 0.1, -0.1}};
// a hand in its own frame (the wrist, +Y to the middle knuckle, +Z its back): where a bar's axis crosses the palm, how deep the flesh is there and under a finger, which way the thumb lies
struct Hand { Fr at; double gx, gy, palm, finger, thumb; };
struct Who { bool real; float* pos; Bone* B; float* lips; Hand hand[2]; crew::Person* P; V3 hipC, neck, headTop, up; V3 sh[2], el[2], wr[2], hp[2], kn[2], an[2], toe[2]; i32 finger[2][5][3]; // (joints; the fingers' bones, the thumb first)
  V3 at(int i) const { return at3(pos + i * 3) * KS; } };
static Who* WHO[4] = {};
struct Span3 { V3 l = {1e300, 1e300, 1e300}, h = {-1e300, -1e300, -1e300}; void add(V3 v) { l = {lo(l.x, v.x), lo(l.y, v.y), lo(l.z, v.z)}; h = {hi(h.x, v.x), hi(h.y, v.y), hi(h.z, v.z)}; } };
static Hand handOf(const Who& w, int s) {
  Hand H; const auto& F = w.finger[s]; const V3 wr = w.wr[s], k2 = w.B[F[1][0]].h, k5 = w.B[F[4][0]].h, fy = unit(w.B[F[2][0]].h - wr); V3 back_ = unit(cross(k5 - k2, fy)); if (back_.y < 0) back_ = back_ * -1; // (the back of the hand is up as it stands)
  H.at = frame(wr, fy, back_ * -1); V3 kn[4]; for (int f = 0; f < 4; f++) kn[f] = back(H.at, w.B[F[f + 1][0]].h); H.gx = (kn[0].x + kn[3].x) / 2; H.gy = (0 + kn[0].y + kn[1].y + kn[2].y + kn[3].y) / 4 - 0.012; H.thumb = sgn(back(H.at, w.B[F[0][1]].h).x - H.gx); if (H.thumb == 0) H.thumb = 1;
  const int f32 = F[2][1]; const V3 a = w.B[f32].h, d0 = w.B[f32].t - a; const double abl = len(d0); const V3 dir = unit(d0); double palm = 0, fr = 0; bool any = false;
  for (int i = 0; i < B0->n; i++) {
    double wh = 0, wf = 0; for (int k = 0; k < 4; k++) { const int b = B0->bi[i * 4 + k]; const double u = B0->bw[i * 4 + k] / 255.0; if (w.B[b].part == S_HAND + s && !w.B[b].finger) wh += u; if (b == f32) wf += u; } if (wh < 0.5 && wf < 0.6) continue; const V3 v = w.at(i);
    if (wh >= 0.5) { const V3 l = back(H.at, v); if (ab(l.y - H.gy) < 0.012 && ab(l.x - H.gx) < 0.03) palm = hi(palm, -l.z); }
    if (wf >= 0.6) { const V3 d = v - a; const double t = dot(d, dir); if (t > 0.2 * abl && t < 0.8 * abl) { const V3 off = d - dir * t; if (dot(off, back_) < 0) { fr = hi(fr, -dot(off, back_)); any = true; } } } // (the palm side's flesh: what touches the bar)
  }
  H.palm = palm; H.finger = any ? fr : 0.009; return H;
}
// a limb's thickness over the middle of its length: the middle of the flesh there (it isn't centred on the bone: the calf is behind the shin's) and the furthest the skin gets from that
static crew::Limb limbOf(const Who& w, int part, V3 a, V3 b) {
  const double L = len(b - a); const Fr F = frame(a, b - a, FRONT); Vec<double> at; for (int i = 0; i < B0->n; i++) { int s = 0; for (int k = 0; k < 4; k++) if (w.B[B0->bi[i * 4 + k]].part == part) s += B0->bw[i * 4 + k]; if (s < 160) continue; const V3 v = back(F, w.at(i)); if (v.y >= 0.3 * L && v.y <= 0.7 * L) { at.push(v.x); at.push(v.z); } }
  double cx = 0, cz = 0, r = 0; for (int i = 0; i < at.n; i += 2) { cx += at[i]; cz += at[i + 1]; } const double k = at.n ? at.n / 2 : 1; cx /= k; cz /= k; for (int i = 0; i < at.n; i += 2) r = hi(r, hyp2(at[i] - cx, at[i + 1] - cz)); return {r, cx, cz};
}
static Who* whoIs(int k) {
  if (WHO[k]) return WHO[k]; Who* w = WHO[k] = (Who*)halloc(sizeof(Who)); memset(w, 0, sizeof *w); crew::Measure m; memset(&m, 0, sizeof m);
  if (!B0) { // (the mesh didn't load: a figure of the usual size, its controls all there is to see of it)
    m.D = {0.2, 0.5, 0.19, 0.44, 0.02, 0.29, 0.27, 0.1, 0.45, 0.43, 0.07, 0.075}; m.H[0] = {0, 0, 0, -1, {0, 0, 0, 1}, 0}; m.H[1] = {0, 0, 0, 1, {0, 0, 0, 1}, 0}; m.headC = {0, 0.135, -0.01}; m.L[0] = {0.045, 0, 0}; m.L[1] = {0.038, 0, 0}; m.L[2] = {0.075, 0, 0}; m.L[3] = {0.05, 0, 0}; m.toe = -0.19; m.heel = 0.05; m.sole = 0.07; m.foot = 0.045;
    w->P = crew::person(&m.real, 0, 0, 0, 0, 0, 0, 0); return w; }
  const Files& F = *B0; const Kind& q = PEOPLE[k]; const int n = F.n; w->real = true; w->pos = (float*)halloc(n * 12); memcpy(w->pos, F.pos, n * 12); float* jp = anew<float>(F.jn * 3); memcpy(jp, F.jpos, F.jn * 12);
  const auto add = [&](const char* a, const char* b, const char* c, double by) { if (!(by > 1e-4)) return; const char* s = F.shapes; for (int t = 0; t < F.nt; t++, s = lineAt(s, 1)) if (isLine(s, a, b, c)) { const double f = F.by[t] * by; const i8* d = F.targets + (u32)t * (n + F.jn) * 3; for (int i = 0; i < n * 3; i++) w->pos[i] = (float)(w->pos[i] + d[i] * f); for (int i = 0; i < F.jn * 3; i++) jp[i] = (float)(jp[i] + d[n * 3 + i] * f); return; } };
  static const char *const RACE[3] = {"african", "asian", "caucasian"}, *const SEX[2] = {"-male", "-female"}; const double sx[2] = {q.male, 1 - q.male}; // (mixed in this order: each sum is rounded as it's stored)
  for (int r = 0; r < 3; r++) for (int s = 0; s < 2; s++) { add(RACE[r], SEX[s], "-young", q.anc[r] * sx[s] * (1 - q.age)); add(RACE[r], SEX[s], "-old", q.anc[r] * sx[s] * q.age); }
  for (int s = 0; s < 2; s++) { add("universal", SEX[s], "-young-averagemuscle-maxweight", sx[s] * hi(0, q.weight)); add("universal", SEX[s], "-young-minmuscle-minweight", sx[s] * hi(0, -q.weight)); add("universal", SEX[s], "-young-maxmuscle-averageweight", sx[s] * hi(0, q.muscle)); add("height", SEX[s], "-maxheight", sx[s] * hi(0, q.height)); add("height", SEX[s], "-minheight", sx[s] * hi(0, -q.height)); }
  // its joints, from the points round each; its bones between them
  const auto joint = [&](int j) { V3 c = {0, 0, 0}; const int a = F.joint[j], b = F.joint[j + 1]; for (int i = a; i < b; i++) c = c + at3(jp + F.jv[i] * 3); return c * (1.0 / (b - a)); };
  w->B = (Bone*)halloc(F.nb * sizeof(Bone)); const char* s = F.names; for (int b = 0; b < F.nb; b++, s = b < F.nb ? lineAt(s, 1) : s) { Bone& o = w->B[b]; memset(&o, 0, sizeof o); o.h = joint(F.hj[b]) * KS; o.t = joint(F.tj[b]) * KS; o.up = F.up[b]; o.part = (u8)partOf(s); o.finger = begins(s, "finger"); o.lips = begins(s, "oris"); o.vert = begins(s, "spine0") && s[6] >= '1' && s[6] <= '4'; o.foot = begins(s, "foot") || begins(s, "toe"); o.collar = begins(s, "clavicle.") ? (i8)sgn(o.t.x) : 0; }
  const auto J = [&](const char* a, const char* b = "") { return w->B[boneNo(a, b)].h; };
  for (int e = 0; e < 2; e++) { const char* z = SIDE[e]; w->sh[e] = J("upperarm01", z); w->el[e] = J("lowerarm01", z); w->wr[e] = J("wrist", z); w->hp[e] = J("upperleg01", z); w->kn[e] = J("lowerleg01", z); w->an[e] = J("foot", z); w->toe[e] = J("toe3-1", z);
    static const char *const FN[5] = {"finger1-", "finger2-", "finger3-", "finger4-", "finger5-"}, *const JN[3] = {"1", "2", "3"}; for (int f = 0; f < 5; f++) for (int j = 0; j < 3; j++) w->finger[e][f][j] = boneNo(FN[f], JN[j], z); }
  w->hipC = (w->hp[1] + w->hp[0]) * 0.5; w->neck = J("neck01"); w->headTop = w->B[boneNo("head")].t; w->up = w->neck - w->hipC;
  w->lips = (float*)halloc(n * 4); for (int i = 0; i < n; i++) { float a = 0; for (int c = 0; c < 4; c++) if (w->B[F.bi[i * 4 + c]].lips) a = (float)(a + F.bw[i * 4 + c] / 255.0); w->lips[i] = a; }
  // ---- measured for the rig: the body's own lengths (so that nothing is stretched), its joints in the spine's frame, how high the thigh's top is over its bone, the ankle over the sole
  const Fr SP = frame(w->hipC + V3{0, 0.03, 0}, w->up, FRONT); const double spine = len(w->up) - 0.03; const V3 shL = back(SP, w->sh[0]); crew::Dim& D = m.D; m.real = 1; D.lean = 0.2; D.spine = spine; D.shW = ab(shL.x); D.shUp = shL.y; D.shZ = shL.z; D.upper = len(w->el[0] - w->sh[0]); D.fore = len(w->wr[0] - w->el[0]); D.hipW = ab(w->hp[0].x - w->hipC.x); D.thigh = len(w->kn[0] - w->hp[0]); D.shin = len(w->an[0] - w->kn[0]);
  { const Fr T = frame(w->hp[0], w->kn[0] - w->hp[0], FRONT); double top = 0, sole = 1e300; Span3 foot; for (int i = 0; i < n; i++) { const int g = w->B[F.bi[i * 4]].part; if (g == S_THIGH) { const V3 l = back(T, w->at(i)); if (l.y > 0.55 * D.thigh && l.y < 0.72 * D.thigh) top = hi(top, -l.z); } else if (g == S_SHIN) { const V3 v = w->at(i); sole = lo(sole, v.y); const V3 f = v - w->an[0]; if (!(f.y > 0)) foot.add(f); } }
    D.thighTop = top; D.ankleH = w->an[0].y - sole; m.toe = foot.l.z; m.heel = foot.h.z; m.sole = -foot.l.y; m.foot = (foot.h.x - foot.l.x) / 2; }
  // an arm as it hangs at rest, where nothing is twisted: a posed one's twists are measured against it
  for (int e = 0; e < 2; e++) { Hand& H = w->hand[e] = handOf(*w, e); const Fr U = frame(w->sh[e], w->el[e] - w->sh[e], FRONT), A = frame(w->el[e], w->wr[e] - w->el[e], FRONT); const V3 hx = unturn(A, H.at.x); m.H[e] = {H.gx, H.gy, H.palm, H.thumb, game::inv(game::mul(game::inv(quatOf(SP)), quatOf(U))), jatan2(-hx.z, hx.x)}; }
  { const Fr H = frame(w->neck, w->headTop - w->neck, FRONT); Span3 b; for (int i = 0; i < n; i++) { int a = 0; for (int c = 0; c < 4; c++) if (w->B[F.bi[i * 4 + c]].part == S_HEAD) a += F.bw[i * 4 + c]; if (a < 128) continue; const V3 v = back(H, w->at(i)); if (v.y > 0.06) b.add(v); } m.headC = gv((b.l + b.h) * 0.5); m.headR = gv((b.h - b.l) * 0.5); }
  m.L[0] = limbOf(*w, S_UARM, w->sh[0], w->el[0]); m.L[1] = limbOf(*w, S_FARM, w->el[0], w->wr[0]); m.L[2] = limbOf(*w, S_THIGH, w->hp[0], w->kn[0]); m.L[3] = limbOf(*w, S_SHIN, w->kn[0], w->an[0]);
  // the torso's skin in its rig bones' frames: the hips' as they are, the spine's still in the mesh's own (each point's vertebra bends it first)
  const Fr LH = frame(w->hipC, w->up, FRONT); Vec<game::V3> hip, sp; Vec<i32> spB; Vec<crew::SBone> bones; i32* at = anew<i32>(F.nb); memset(at, 0xff, F.nb * 4);
  const auto go_ = [&](auto& self, int i) -> int { if (at[i] >= 0) return at[i]; const int up = w->B[i].up, par = up >= 0 ? self(self, up) : -1; const Bone& b = w->B[i]; at[i] = bones.n; bones.push({(double)par, b.vert ? 1.0 : b.collar ? 2.0 : 0.0, b.h.x, b.h.y, b.h.z, sgn(b.t.x)}); return at[i]; }; for (int i = 0; i < F.nb; i++) if (w->B[i].part == S_SPINE) go_(go_, i); // (parents first)
  for (int i = 0; i < n; i++) { int wh = 0, ws = 0; for (int c = 0; c < 4; c++) { const int g = w->B[F.bi[i * 4 + c]].part; if (g == S_HIPS) wh += F.bw[i * 4 + c]; else if (g == S_SPINE) ws += F.bw[i * 4 + c]; } if (wh + ws < 200) continue; if (wh >= ws) hip.push(gv(back(LH, w->at(i)))); else { sp.push(gv(w->at(i))); spB.push(at[F.bi[i * 4]]); } }
  const Fr in = inv(SP); const V3 r[4] = {in.x, in.y, in.z, in.t}; for (int c = 0; c < 4; c++) { m.Ls.m[c] = r[c].x; m.Ls.m[4 + c] = r[c].y; m.Ls.m[8 + c] = r[c].z; } m.neck = gv(w->neck); for (int e = 0; e < 2; e++) { m.sh[e] = gv(w->sh[e]); m.shB[e] = at[boneNo("shoulder01", SIDE[e])]; } m.neckB = at[boneNo("neck01")];
  w->P = crew::person(&m.real, hip.p, hip.n, sp.p, spB.p, spB.n, bones.p, bones.n); return w;
}

// ---- posed
struct Seat { bool on, back_; double y, back; const crew::Loft* over; }; // (over: a saddle: only what is above it is sat on)
struct Posed { u8* part; float* along; V3 headC, headR; };
// the mesh onto the rig R as it is now; its points, bones, weights go where the clothes are made on them (blend.h D). feet: its feet on bones of their own (standing); flat: turned level with the floor
static Posed poseOn(const Who& w, const crew::Rig& R, bool feet, bool flat, const Seat& seat) {
  const Files& F = *B0; const int n = F.n, nb = F.nb; const crew::Dim& DIM = R.D; Seg* G = azero<Seg>(NPART); Fr MM[NPART], src[NPART];
  const auto seg = [&](int s, const Fr& from, int bone, double is, double be, int as = -1) { Seg& g = G[s]; src[s] = from; g.bone = bone; g.as = as; g.hasLen = is > 0; g.len = is > 0 ? is : 1; Fr r = frameOf(&R.q[bone].x, fv(R.p[bone])); MM[s] = of(is > 0 ? stretch(r, be / is) : r, inv(from)); return is <= 0 || ab(be / is - 1) < 1e-3; };
  bool rigid = seg(S_HIPS, frame(w.hipC, w.up, FRONT), game::B_HIPS, 0, 0); rigid &= seg(S_SPINE, frame(w.hipC + V3{0, 0.03, 0}, w.up, FRONT), game::B_SPINE, len(w.up) - 0.03, DIM.spine); seg(S_HEAD, frame(w.neck, w.headTop - w.neck, FRONT), game::B_HEAD, 0, 0);
  for (int e = 0; e < 2; e++) {
    rigid &= seg(S_UARM + e, frame(w.sh[e], w.el[e] - w.sh[e], FRONT), crew::IU[e], len(w.el[e] - w.sh[e]), DIM.upper); rigid &= seg(S_FARM + e, frame(w.el[e], w.wr[e] - w.el[e], FRONT), crew::IF[e], len(w.wr[e] - w.el[e]), DIM.fore); seg(S_HAND + e, w.hand[e].at, crew::IH[e], 0, 0);
    rigid &= seg(S_THIGH + e, frame(w.hp[e], w.kn[e] - w.hp[e], FRONT), crew::IT[e], len(w.kn[e] - w.hp[e]), DIM.thigh); rigid &= seg(S_SHIN + e, frame(w.kn[e], w.an[e] - w.kn[e], FRONT), crew::IS[e], len(w.an[e] - w.kn[e]), DIM.shin); if (feet) seg(S_FOOT + e, frame(w.an[e], w.toe[e] - w.an[e], {0, -1, 0}), crew::IP[e], 0, 0, S_SHIN + e); } // (a foot counts as the lower leg for the clothes)
  // what each of the mesh's own bones does besides: the back's bend, the fingers' wrap, a foot's levelling
  Fr* own = anew<Fr>(nb); u8* has = azero<u8>(256);
  { const double flex = R.v[crew::FLEX], prot = R.v[crew::PROT]; Fr* W = anew<Fr>(nb); u8* did = azero<u8>(nb);
    const auto world = [&](auto& self, int i) -> const Fr& { if (did[i]) return W[i]; did[i] = 1; const Bone& b = w.B[i]; const Fr up = b.up >= 0 ? self(self, b.up) : HERE; return W[i] = b.vert ? of(up, turnAt(b.h, aboutX(-flex / 4))) : b.collar ? of(up, turnAt(b.h, aboutY(prot * b.collar))) : up; };
    for (int i = 0; i < nb; i++) if (w.B[i].part == S_SPINE) { own[i] = world(world, i); has[i] = 1; } }
  // the fingers round the bar, which lies along the hand's X at (gy, -(palm + r)): each finger made parallel to the rest, then each joint in turn bent about the bar's direction until the next touches its surface, a finger's
  // thickness off (two circles meeting), further round it the way the finger already goes, within the joint's range. The thumb first swung under the palm, then the same from the other side
  for (int s = 0; s < 2; s++) {
    const Hand& H = w.hand[s]; const Fr Hi = inv(H.at); const double r = R.gripR[s] + R.s.gloveT, cy = H.gy, cz = -(H.palm + r); const auto wrapA = [](double x) { return jatan2(fsin(x), fcos(x)); };
    const auto wrap = [&](const i32* names, int k, double Rr, const Fr& M0, const double* lims) { Fr M = M0; double dir = 0; for (int j = 0; j < k; j++) {
        const V3 P = go(M, back(H.at, w.B[names[j]].h)), T = go(M, back(H.at, w.B[names[j]].t)); const double uy = T.y - P.y, uz = T.z - P.z, l = hyp2(uy, uz);
        if (l > 1e-4) { const double qy = P.y - cy, qz = P.z - cz, qd = hyp2(qy, qz), b0 = jatan2(uz, uy), th0 = jatan2(qz, qy); if (dir == 0) { dir = sgn(qy * uz - qz * uy); if (dir == 0) dir = 1; } const double ratio = (Rr * Rr - qd * qd - l * l) / (2 * l * qd), at = wrapA(jatan2(-qz, -qy) - b0); double a;
          if (ab(ratio) <= 1) { const double dA = facos(ratio); double best = 1e300, bb = 0; for (int c = 0; c < 2; c++) { const double b = c ? th0 - dA : th0 + dA, ey = qy + l * fcos(b), ez = qz + l * fsin(b), adv = wrapA(jatan2(ez, ey) - th0) * dir; if (adv > 1e-4 && adv < best) { best = adv; bb = b; } } a = best < 1e300 ? wrapA(bb - b0) : at; } else a = qd > Rr ? at : 0;
          M = of(turnAt(P, aboutX(clampd(a, -lims[j], lims[j]))), M); }
        own[names[j]] = of(of(H.at, M), Hi); has[names[j]] = 1; } };
    static const double FL[3] = {1.6, 1.9, 1.4}, TL[2] = {1.2, 1.4}; for (int f = 1; f < 5; f++) { const i32* N = w.finger[s][f]; const V3 P = back(H.at, w.B[N[0]].h), u = back(H.at, w.B[N[0]].t) - P; wrap(N, 3, r + H.finger, turnAt(P, aboutZ(jatan2(u.x, u.y))), FL); }
    const i32* N = w.finger[s][0]; const V3 c = back(H.at, w.B[N[0]].h), P2 = back(H.at, w.B[N[1]].h), u = back(H.at, w.B[N[1]].t) - P2; const Fr pre = turnAt(c, aboutY(wrapA(PI - jatan2(u.x, u.z)))); own[N[0]] = of(of(H.at, pre), Hi); has[N[0]] = 1; wrap(N + 1, 2, r + H.finger * 1.15, pre, TL);
  }
  // a foot flat on a floor, whatever its shin leans: turned at the ankle till its sole is level
  if (flat && !feet) for (int s = 0; s < 2; s++) {
    const Fr& M = MM[S_SHIN + s]; const V3 an = go(M, w.an[s]), up = unit(turn({unit(M.x), unit(M.y), unit(M.z), {0, 0, 0}}, {0, 1, 0})); const V3 c = cross(up, {0, 1, 0}); const double q[4] = {c.x, c.y, c.z, up.y + 1}, l = 1 / sq(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]), u[4] = {q[0] * l, q[1] * l, q[2] * l, q[3] * l};
    const Fr Ms = of(of(undone(M), turnAt(an, frameOf(u, {0, 0, 0}))), M); for (int i = 0; i < nb; i++) if (w.B[i].foot && w.B[i].part == S_SHIN + s) { own[i] = has[i] ? of(Ms, own[i]) : Ms; has[i] = 1; }
  }
  // blended: bones of one part as dual quaternions (no collapse at a strongly bent knuckle), then the parts, as those too while nothing is stretched
  const auto dual = [](const Fr& M, double* d) { const game::Qt q = quatOf(M); const V3 t = M.t; d[0] = q.x; d[1] = q.y; d[2] = q.z; d[3] = q.w; d[4] = 0.5 * (t.x * q.w + t.y * q.z - t.z * q.y); d[5] = 0.5 * (-t.x * q.z + t.y * q.w + t.z * q.x); d[6] = 0.5 * (t.x * q.y - t.y * q.x + t.z * q.w); d[7] = -0.5 * (t.x * q.x + t.y * q.y + t.z * q.z); };
  const auto m16 = [](const Fr& M, double* o) { const double a[16] = {M.x.x, M.x.y, M.x.z, 0, M.y.x, M.y.y, M.y.z, 0, M.z.x, M.z.y, M.z.z, 0, M.t.x, M.t.y, M.t.z, 1}; memcpy(o, a, 128); };
  double* dq = azero<double>(nb * 8); for (int i = 0; i < nb; i++) if (has[i]) dual(own[i], dq + i * 8); for (int s = 0; s < NPART; s++) if (G[s].len) { dual(MM[s], G[s].dq); m16(MM[s], G[s].M); m16(inv(src[s]), G[s].src); }
  i32* segOf = anew<i32>(nb); for (int i = 0; i < nb; i++) segOf[i] = feet && w.B[i].foot ? S_FOOT + (w.B[i].part & 1) : w.B[i].part;
  Knee K[2]; for (int s = 0; s < 2; s++) { const V3 a = unit(unit(w.kn[s] - w.hp[s]) + unit(w.an[s] - w.kn[s])); K[s] = {{w.kn[s].x, w.kn[s].y, w.kn[s].z}, {a.x, a.y, a.z}, S_THIGH + s, S_SHIN + s}; }
  bodyRoom(n, F.ni); for (int i = 0; i < F.ni; i++) D.ix[i] = F.ix[i]; Posed o; o.part = anew<u8>(n); o.along = azero<float>(n); memset(D.skW, 0, n * 16); memset(D.skI, 0, n * 8);
  Pose P = {KS, 0.045, w.pos, F.bi, F.bw, has, dq, segOf, G, K, D.pos, o.along, D.skW, D.skI, o.part, n, rigid, S_SPINE}; pose(&P);
  // against the seat: flesh under the cushion's top flattens onto it (to 15 % of its depth, fading out between 3 and 8 cm down, so that a thigh hanging past the edge keeps its shape), and a back against the seat's back
  if (seat.on) { const Fr S = frameOf(&R.q[game::B_SPINE].x, fv(R.p[game::B_SPINE])); const auto squash = [](double d) { return d < 0.03 ? d * 0.15 : d < 0.08 ? 0.0045 + (d - 0.03) * (0.08 - 0.0045) / 0.05 : d; };
    for (int i = 0; i < n; i++) { const int g = o.part[i]; const bool th = (g & ~1) == S_THIGH; if (!(g <= S_SPINE || th)) continue; float* p = D.pos + i * 3;
      if (g != S_SPINE && p[1] < seat.y) { crew::Cut c; if (!seat.over || (crew::cutAt(*seat.over, p[2], c) && ab(p[0] - c.cx) < c.hw)) { const double d = seat.y - p[1], d2 = squash(d); p[1] = (float)(seat.y - d2); if (th) p[2] = (float)(p[2] - (d - d2) * 0.12); } }
      if (seat.back_ && !th) { V3 v = back(S, at3(p)); if (v.z > seat.back && v.y > -0.05) { v.z = seat.back + (v.z - seat.back) * 0.15; v = go(S, v); p[0] = (float)v.x; p[1] = (float)v.y; p[2] = (float)v.z; } } } }
  { const Fr H = frameOf(&R.q[game::B_HEAD].x, fv(R.p[game::B_HEAD])); Span3 b; for (int i = 0; i < n; i++) if (o.part[i] == S_HEAD) { const V3 v = back(H, at3(D.pos + i * 3)); if (v.y > 0.06) b.add(v); } o.headC = (b.l + b.h) * 0.5; o.headR = (b.h - b.l) * 0.5; } return o; // (for hair, helmets and caps)
}
}
