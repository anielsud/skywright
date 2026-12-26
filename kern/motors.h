// The street's vehicles as they are stored (assets/traffic: vehicles.glb, built by tools/traffic/build.mjs from CC BY models; far.bin.gz by tools/traffic/far.mjs), read here:
//   vehicles.glb   every vehicle at three levels of detail and its wheels, each centred on its axle, in numbers of 8 and 16 bits, packed (meshopt.h): a mesh a node, its size and place the node's;
//                  the vehicles' measures (length, width, wheels, lamps) with it
//   far.bin.gz     the same bodies once more, thinner still, for the new roads' far cars
// Kept packed, as long as the page (Motors); unpacked each time a flight's cars are drawn from them (roam.h), and once, as they come, for how far each shape reaches. In a vehicle's own frame: metres,
// forward -Z, standing on y = 0. A first build of the file had the taxi facing backwards (+Z): one that says no better is turned round here (#228).
#pragma once
#include "geom.h"
#include "json.h"
#include "meshopt.h"
#include "cars.h"
namespace game {
namespace motors {
using Json = ::Json;
enum { LODS = 4, WHEELS_ = 8, PARTS_ = LODS + WHEELS_ }; // (as the street numbers a type's shapes: traffic.h Model)
struct List { i32 view, at, n, type, wide; }; struct View { u32 at, bytes, stride, n, from; bool packed, corners; }; struct Mesh { i32 a[4]; }; // (a mesh's lists: its places, normals, places in the picture, corners)
struct Part { i32 mesh; double size, at[3], reach; }; // (mesh -1: there is none; the last level's: the far file's, where in it)
struct Type { bool on, back; double L, W, head[6], tail[6]; i32 wheels; double wheel[WHEELS_][4]; Part part[PARTS_]; i32 fv, fi; u32 far; };
struct Motors { u8 *file, *far; u32 bytes, bin; Type type[cars::TYPES]; Row<List> list; Row<View> view; Row<Mesh> mesh; };
static int typeOf(Json::Str s) { const char* p = cars::NAMES_; for (int k = 0; *p; k++) { u32 n = 0; while (p[n] && p[n] != ' ') n++; if (n == s.n) { u32 i = 0; while (i < n && (u8)p[i] == s.p[i]) i++; if (i == n) return k; } p += n; if (*p) p++; } return -1; }
static int nums(Json& J, double* o, int most) { int n = 0; J.arr([&] { const double v = J.num(); if (n < most) o[n] = v; n++; }); return n; }
// the vehicles.glb's own table of what is in it
static bool contents(Motors& M, const u8* text, u32 n) {
  Json J(text, n); double rev = 1; struct Node { Json::Str name; double s[3], t[3]; i32 mesh; }; Vec<Node> nodes;
  const auto measures = [&] { J.obj([&](Json::Str id) { const int k = typeOf(id); if (k < 0) { J.skip(); return; } Type& T = M.type[k]; T.on = true; const auto two = [&](double* o) { int i = 0; J.arr([&] { double p[3] = {0, 0, 0}; nums(J, p, 3); if (i < 2) memcpy(o + i * 3, p, 24); i++; }); };
    J.obj([&](Json::Str q) { if (q.is("L")) T.L = J.num(); else if (q.is("W")) T.W = J.num(); else if (q.is("head")) two(T.head); else if (q.is("tail")) two(T.tail); else if (q.is("wheels")) J.arr([&] { double p[4] = {0, 0, 0, 0}; nums(J, p, 4); if (T.wheels < WHEELS_) memcpy(T.wheel[T.wheels++], p, 32); }); else J.skip(); }); }); };
  J.obj([&](Json::Str k) {
    if (k.is("accessors")) J.arr([&] { List a = {-1, 0, 0, 0, 1}; J.obj([&](Json::Str q) { if (q.is("bufferView")) a.view = (i32)J.num(); else if (q.is("byteOffset")) a.at = (i32)J.num(); else if (q.is("count")) a.n = (i32)J.num(); else if (q.is("componentType")) a.type = (i32)J.num(); else if (q.is("type")) { const Json::Str s = J.str(); a.wide = s.is("VEC3") ? 3 : s.is("VEC2") ? 2 : 1; } else J.skip(); }); M.list.push(a); });
    else if (k.is("bufferViews")) J.arr([&] { View v = {}; J.obj([&](Json::Str q) { if (q.is("byteOffset")) v.from = (u32)J.num(); else if (q.is("extensions")) J.obj([&](Json::Str x) { if (!x.is("EXT_meshopt_compression")) { J.skip(); return; } v.packed = true; J.obj([&](Json::Str e) { if (e.is("byteOffset")) v.at = (u32)J.num(); else if (e.is("byteLength")) v.bytes = (u32)J.num(); else if (e.is("byteStride")) v.stride = (u32)J.num(); else if (e.is("count")) v.n = (u32)J.num(); else if (e.is("mode")) v.corners = J.str().is("TRIANGLES"); else J.skip(); }); }); else J.skip(); }); M.view.push(v); });
    else if (k.is("meshes")) J.arr([&] { Mesh m = {{-1, -1, -1, -1}}; J.obj([&](Json::Str q) { if (!q.is("primitives")) { J.skip(); return; } J.arr([&] { J.obj([&](Json::Str p) { if (p.is("indices")) m.a[3] = (i32)J.num(); else if (p.is("attributes")) J.obj([&](Json::Str a) { const i32 v = (i32)J.num(); if (a.is("POSITION")) m.a[0] = v; else if (a.is("NORMAL")) m.a[1] = v; else if (a.is("TEXCOORD_0")) m.a[2] = v; }); else J.skip(); }); }); }); M.mesh.push(m); });
    else if (k.is("nodes")) J.arr([&] { Node d = {{0, 0}, {1, 1, 1}, {0, 0, 0}, -1}; J.obj([&](Json::Str q) { if (q.is("name")) d.name = J.str(); else if (q.is("mesh")) d.mesh = (i32)J.num(); else if (q.is("scale")) nums(J, d.s, 3); else if (q.is("translation")) nums(J, d.t, 3); else J.skip(); }); nodes.push(d); });
    else if (k.is("scenes")) J.arr([&] { J.obj([&](Json::Str q) { if (!q.is("extras")) { J.skip(); return; } J.obj([&](Json::Str e) { if (e.is("vehicles")) measures(); else if (e.is("rev")) rev = J.num(); else J.skip(); }); }); });
    else J.skip();
  });
  if (!J.done()) return false;
  for (int i = 0; i < nodes.n; i++) { // (a node's name: the vehicle's, then lod0.. or wheel0..)
    const Node& d = nodes[i]; u32 e = 0; while (e < d.name.n && d.name.p[e] != '_') e++; if (e + 1 >= d.name.n || d.mesh < 0) continue; const int t = typeOf({d.name.p, e}), no = d.name.p[d.name.n - 1] - '0'; if (t < 0) continue;
    const bool wheel = d.name.p[e + 1] == 'w'; if (no < 0 || no >= (wheel ? (int)WHEELS_ : LODS - 1)) return false; Part& p = M.type[t].part[wheel ? LODS + no : no]; p.mesh = d.mesh; p.size = d.s[0]; memcpy(p.at, d.t, 24);
  }
  if (rev == 1) { Type& T = M.type[cars::taxi]; T.back = true; const auto turn = [](double* p) { p[0] = -p[0]; p[2] = -p[2]; }; double h[6]; memcpy(h, T.head, 48); memcpy(T.head, T.tail, 48); memcpy(T.tail, h, 48); for (int k = 0; k < 2; k++) { turn(T.head + k * 3); turn(T.tail + k * 3); } for (int k = 0; k < T.wheels; k++) turn(T.wheel[k]); }
  return true;
}
// a list of the file's, unpacked, a number a float. The corners' are all in one view, unpacked once (all)
struct Open {
  const Motors& M; const u32* all = 0; i32 allOf = -1; bool bad = false; Open(const Motors& m) : M(m) {}
  const u8* view(i32 k) {
    if (k < 0 || k >= M.view.n) { bad = true; return 0; } const View& v = M.view.p[k]; if (!v.packed || v.corners || (u64)M.bin + v.at + v.bytes > M.bytes) { bad = true; return 0; }
    u8* o = anew<u8>(v.n * v.stride + 16); if (!mopt::vertices(o, v.n, v.stride, M.file + M.bin + v.at, v.bytes)) bad = true; return o;
  }
  float* floats(i32 k, int wide) {
    if (k < 0 || k >= M.list.n) { bad = true; return 0; } const List& a = M.list.p[k]; const u8* p = view(a.view); if (!p || a.wide != wide) { bad = true; return 0; } const View& v = M.view.p[a.view]; const u32 one = a.type == 5120 ? 1 : 2; if ((u32)a.at + (a.n ? (a.n - 1) * v.stride + one * wide : 0) > v.n * v.stride) { bad = true; return 0; } float* o = anew<float>(a.n * wide + 1);
    for (int i = 0; i < a.n; i++) for (int c = 0; c < wide; c++) { const u8* q = p + a.at + i * v.stride; const double x = a.type == 5120 ? ((const i8*)q)[c] / 127.0 : a.type == 5122 ? ((const i16*)q)[c] / 32767.0 : ((const u16*)q)[c] / 65535.0; o[i * wide + c] = (float)(x < -1 ? -1 : x); } return o;
  }
  const u32* corners(i32 k, int& n) {
    if (k < 0 || k >= M.list.n) { bad = true; return 0; } const List& a = M.list.p[k]; if (a.view < 0 || a.view >= M.view.n) { bad = true; return 0; } const View& v = M.view.p[a.view]; if (allOf != a.view) { if (!v.packed || !v.corners || (u64)M.bin + v.at + v.bytes > M.bytes) { bad = true; return 0; } u32* o = anew<u32>(v.n + 1); if (!mopt::indices(o, v.n, 0xffffffffu, M.file + M.bin + v.at, v.bytes)) bad = true; all = o; allOf = a.view; }
    n = a.n; if ((u32)a.at / v.stride + a.n > v.n) { bad = true; return 0; } return all + (u32)a.at / v.stride;
  }
};
struct Body { int nv, ni; const float *pos, *nor, *uv; const u32* ix; };
static const geom::Mat4 ABOUT = {{-1, 0, -1.2246467991473532e-16, 0, 0, 1, 0, 0, 1.2246467991473532e-16, 0, -1, 0, 0, 0, 0, 1}}; // (half a turn, as three has it)
// a type's shape, in the vehicle's frame; false: it has none, or (O.bad) the file is broken
static bool body(Open& O, int type, int part, Body& b) {
  const Motors& M = O.M; const Type& T = M.type[type]; float *P, *N;
  if (part == LODS - 1) {
    if (!T.fv) return false; const u8* f = M.far + T.far; const i16* p = (const i16*)f; const i8* n = (const i8*)(f + ((T.fv * 6 + 3) & ~3)); const u16* u = (const u16*)((const u8*)n + T.fv * 4); const u16* x = u + T.fv * 2; b.nv = T.fv; b.ni = T.fi; P = anew<float>(T.fv * 3); N = anew<float>(T.fv * 3); float* U = anew<float>(T.fv * 2); u32* I = anew<u32>(T.fi + 1);
    for (int i = 0; i < T.fv; i++) { for (int c = 0; c < 3; c++) { P[i * 3 + c] = (float)(p[i * 3 + c] / 1000.0); N[i * 3 + c] = (float)(n[i * 4 + c] / 127.0); } for (int c = 0; c < 2; c++) U[i * 2 + c] = (float)(u[i * 2 + c] / 65535.0); } for (int i = 0; i < T.fi; i++) I[i] = x[i]; b.uv = U; b.ix = I;
  } else {
    const Part& q = T.part[part]; if (q.mesh < 0) return false; if (q.mesh >= M.mesh.n) { O.bad = true; return false; } const i32* a = M.mesh.p[q.mesh].a; P = O.floats(a[0], 3); if (O.bad) return false; const int n = b.nv = M.list.p[a[0]].n; N = a[1] < 0 ? azero<float>(n * 3) : O.floats(a[1], 3); b.uv = a[2] < 0 ? azero<float>(n * 2) : O.floats(a[2], 2); b.ix = O.corners(a[3], b.ni); if (O.bad || (a[1] >= 0 && M.list.p[a[1]].n != n) || (a[2] >= 0 && M.list.p[a[2]].n != n)) { O.bad = true; return false; } /* (an all-zero list may have been left out) */
    for (int i = 0; i < b.ni; i++) if (b.ix[i] >= (u32)n) { O.bad = true; return false; } geom::Mat4 m = geom::sized(q.size, q.size, q.size); memcpy(m.e + 12, q.at, 24); geom::place(P, n, m); geom::turn(N, n, m);
  }
  if (T.back) { geom::place(P, b.nv, ABOUT); geom::turn(N, b.nv, ABOUT); } b.pos = P; b.nor = N; return true;
}
static bool farBodies(Motors& M, u32 bytes) {
  if (bytes < 8 || *(const u32*)M.far != 0x31564b53 /* SKV1 */) return false; const u32 head = *(const u32*)(M.far + 4); if (head > bytes - 8) return false; u32 at = 8 + head; bool ok = true; Json J(M.far + 8, head); const auto up = [](u32 n) { return (n + 3) & ~3u; };
  J.obj([&](Json::Str k) { if (!k.is("ids")) { J.skip(); return; } J.arr([&] { int i = 0, t = -1, n[2] = {0, 0}; J.arr([&] { if (!i) t = typeOf(J.str()); else { const double v = J.num(); if (i < 3) n[i - 1] = (int)v; } i++; }); const u32 z = up(n[0] * 6) + n[0] * 8 + up(n[1] * 2); if (n[0] < 0 || n[1] < 0 || z > bytes - at) { ok = false; at = bytes; return; } if (t >= 0) { Type& T = M.type[t]; T.fv = n[0]; T.fi = n[1]; T.far = at; const u16* x = (const u16*)(M.far + at + up(n[0] * 6) + n[0] * 8); for (int c = 0; c < n[1]; c++) if (x[c] >= n[0]) ok = false; } at += z; }); });
  return J.done() && ok;
}
static void free_(Motors* M) { hfree(M->file); hfree(M->far); hfree(M->list.p); hfree(M->view.p); hfree(M->mesh.p); hfree(M); }
// the two files, unpacked from their gzip -> 0: not files of vehicles
static Motors* opened(const u8* file, u32 n, const u8* far, u32 m) {
  areset(); AtHome h; Motors* M = (Motors*)halloc(sizeof(Motors)); memset((void*)M, 0, sizeof *M); M->file = (u8*)halloc(n + 4); memcpy(M->file, file, n); M->bytes = n; M->far = (u8*)halloc(m + 4); memcpy(M->far, far, m); for (Type& T : M->type) for (Part& p : T.part) p.mesh = -1;
  bool ok = n > 28 && *(const u32*)file == 0x46546c67 /* glTF */; if (ok) { const u32 j = *(const u32*)(file + 12); ok = j < n - 28; if (ok) { M->bin = 28 + j; ok = contents(*M, M->file + 20, j); } } ok = ok && farBodies(*M, m);
  Open O(*M); for (int t = 0; ok && t < cars::TYPES; t++) { if (!M->type[t].on) continue; for (int k = 0; ok && k < PARTS_; k++) { Body b; if (!body(O, t, k, b)) { ok = !O.bad; continue; } double mid; const double r = geom::round(b.pos, b.nv, mid); M->type[t].part[k].reach = r + mid; } }
  if (!ok) { free_(M); return 0; } return M;
}
// how much room a street's shapes take: corners, triangles' corners
static void roomFor(const Motors& M, const Street& s, int& nv, int& ni) { nv = ni = 0; for (int k = 0; k < s.nm; k++) { const Type& T = M.type[s.kinds[k]]; nv += T.fv; ni += T.fi; for (const Part& p : T.part) if (p.mesh >= 0) { const i32* a = M.mesh.p[p.mesh].a; nv += M.list.p[a[0]].n; ni += M.list.p[a[3]].n; } } }
}
EX(motorsNew) motors::Motors* motorsNew(const u8* file, u32 n, const u8* far, u32 m) { return motors::opened(file, n, far, m); }
// a street's cars as these: each type's measures, and its shapes' numbers in the order they are drawn (roam.h cars): a level's, then its wheels', the shadow under them all last
EX(trMotors) void trMotors(Street* S, const motors::Motors* M) {
  using namespace motors; int n = 0; for (int k = 0; k < S->nm; k++) {
    const Type& T = M->type[S->kinds[k]]; if (!T.on) continue; Model& m = S->M[k]; m.L = T.L; m.W = T.W; memcpy(&m.h0, T.head, 48); memcpy(&m.t0, T.tail, 48); m.on = 1; double lod[LODS] = {0, 0, 0, 0}; const auto shape = [&](int p) { S->out[n].r = T.part[p].reach; return (double)n++; };
    for (int l = 0; l < LODS; l++) lod[l] = l < LODS - 1 ? T.part[l].mesh >= 0 ? shape(l) : 0 : T.fv ? shape(l) : lod[LODS - 2]; memcpy(&m.lod0, lod, 32); m.nw = T.wheels; double* w = &m.w0; for (int q = 0; q < T.wheels; q++, w += 5) { memcpy(w, T.wheel[q], 32); w[4] = T.part[LODS + q].mesh >= 0 ? shape(LODS + q) : 0; }
  }
  S->out[S->nOut - 1].r = 4; S->nShape = n; S->motors = M; S->pDirty = 1;
}
}
