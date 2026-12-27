// Models as the web stores them (glTF, a .glb), read here: only what this game's own tools write into one (tools/traffic/build.mjs, tools/liberty/statue.mjs): every list packed (meshopt.h, normals as an octahedron's
// or as they are), in numbers of 8 and 16 bits; a mesh a node, its size and place the node's. Kept packed; a list is unpacked each time it is asked for.
#pragma once
#include "json.h"
#include "meshopt.h"
#include "row.h"
namespace game { namespace glb {
using Json = ::Json;
struct List { i32 view, at, n, type, wide; }; struct View { u32 at, bytes, stride, n, from; bool packed, corners, oct; }; enum { PLACES, NORMALS, UVS, CORNERS, COLOURS, LISTS }; struct Mesh { i32 a[LISTS]; }; // (a mesh's lists, -1: none; oct: normals, three numbers from two)
struct Node { Json::Str name; double s[3], t[3]; i32 mesh; };
static int nums(Json& J, double* o, int most) { int n = 0; J.arr([&] { const double v = J.num(); if (n < most) o[n] = v; n++; }); return n; }
struct Glb {
  u8* file; u32 bytes, bin; Row<List> list; Row<View> view; Row<Mesh> mesh;
  // where its table is (its first n bytes; what follows it: bin); 0: not such a file
  const u8* head(u32& n) { if (bytes <= 28 || *(const u32*)file != 0x46546c67 /* glTF */) return 0; n = *(const u32*)(file + 12); if (n >= bytes - 28) return 0; bin = 28 + n; return file + 20; }
  // key k of the table read, if it is one of what every such file has
  bool table(Json& J, Json::Str k, Vec<Node>& nodes) {
    if (k.is("accessors")) J.arr([&] { List a = {-1, 0, 0, 0, 1}; J.obj([&](Json::Str q) { if (q.is("bufferView")) a.view = (i32)J.num(); else if (q.is("byteOffset")) a.at = (i32)J.num(); else if (q.is("count")) a.n = (i32)J.num(); else if (q.is("componentType")) a.type = (i32)J.num(); else if (q.is("type")) { const Json::Str s = J.str(); a.wide = s.is("VEC3") ? 3 : s.is("VEC2") ? 2 : 1; } else J.skip(); }); list.push(a); });
    else if (k.is("bufferViews")) J.arr([&] { View v = {}; J.obj([&](Json::Str q) { if (q.is("byteOffset")) v.from = (u32)J.num(); else if (q.is("extensions")) J.obj([&](Json::Str x) { if (!x.is("EXT_meshopt_compression")) { J.skip(); return; } v.packed = true; J.obj([&](Json::Str e) { if (e.is("byteOffset")) v.at = (u32)J.num(); else if (e.is("byteLength")) v.bytes = (u32)J.num(); else if (e.is("byteStride")) v.stride = (u32)J.num(); else if (e.is("count")) v.n = (u32)J.num(); else if (e.is("mode")) v.corners = J.str().is("TRIANGLES"); else if (e.is("filter")) v.oct = J.str().is("OCTAHEDRAL"); else J.skip(); }); }); else J.skip(); }); view.push(v); });
    else if (k.is("meshes")) J.arr([&] { Mesh m = {{-1, -1, -1, -1, -1}}; J.obj([&](Json::Str q) { if (!q.is("primitives")) { J.skip(); return; } J.arr([&] { J.obj([&](Json::Str p) { if (p.is("indices")) m.a[CORNERS] = (i32)J.num(); else if (p.is("attributes")) J.obj([&](Json::Str a) { const i32 v = (i32)J.num(); if (a.is("POSITION")) m.a[PLACES] = v; else if (a.is("NORMAL")) m.a[NORMALS] = v; else if (a.is("TEXCOORD_0")) m.a[UVS] = v; else if (a.is("COLOR_0")) m.a[COLOURS] = v; }); else J.skip(); }); }); }); mesh.push(m); });
    else if (k.is("nodes")) J.arr([&] { Node d = {{0, 0}, {1, 1, 1}, {0, 0, 0}, -1}; J.obj([&](Json::Str q) { if (q.is("name")) d.name = J.str(); else if (q.is("mesh")) d.mesh = (i32)J.num(); else if (q.is("scale")) nums(J, d.s, 3); else if (q.is("translation")) nums(J, d.t, 3); else J.skip(); }); nodes.push(d); });
    else return false; return true;
  }
  void let() { hfree(file); hfree(list.p); hfree(view.p); hfree(mesh.p); file = 0; list = {}; view = {}; mesh = {}; }
};
// a list of the file's, unpacked, a number a float. The corners' are all in one view, unpacked once (all)
struct Open {
  const Glb& M; const u32* all = 0; i32 allOf = -1; bool bad = false; Open(const Glb& m) : M(m) {}
  // (normals as the packer left them, two numbers of an octahedron's and what one is: three of a length of 127)
  static void round(i8* p, u32 n) { for (u32 i = 0; i < n; i++, p += 4) { float x = p[0], y = p[1], z = (float)p[2] - __builtin_fabsf(x) - __builtin_fabsf(y); const float t = z >= 0 ? 0 : z; x += x >= 0 ? t : -t; y += y >= 0 ? t : -t; const float s = 127.0f / __builtin_sqrtf(x * x + y * y + z * z); const auto to = [&](float v) { v *= s; return (i8)(int)(v + (v >= 0 ? 0.5f : -0.5f)); }; p[0] = to(x); p[1] = to(y); p[2] = to(z); } }
  const u8* view(i32 k) {
    if (k < 0 || k >= M.view.n) { bad = true; return 0; } const View& v = M.view.p[k]; if (!v.packed || v.corners || (u64)M.bin + v.at + v.bytes > M.bytes || (v.oct && v.stride != 4)) { bad = true; return 0; }
    u8* o = anew<u8>(v.n * v.stride + 16); if (!mopt::vertices(o, v.n, v.stride, M.file + M.bin + v.at, v.bytes)) bad = true; else if (v.oct) round((i8*)o, v.n); return o;
  }
  float* floats(i32 k, int wide) {
    if (k < 0 || k >= M.list.n) { bad = true; return 0; } const List& a = M.list.p[k]; const u8* p = view(a.view); if (!p || a.wide != wide) { bad = true; return 0; } const View& v = M.view.p[a.view]; const u32 one = a.type == 5120 || a.type == 5121 ? 1 : 2; if ((u32)a.at + (a.n ? (a.n - 1) * v.stride + one * wide : 0) > v.n * v.stride) { bad = true; return 0; } float* o = anew<float>(a.n * wide + 1);
    for (int i = 0; i < a.n; i++) for (int c = 0; c < wide; c++) { const u8* q = p + a.at + i * v.stride; const double x = a.type == 5120 ? ((const i8*)q)[c] / 127.0 : a.type == 5121 ? q[c] / 255.0 : a.type == 5122 ? ((const i16*)q)[c] / 32767.0 : ((const u16*)q)[c] / 65535.0; o[i * wide + c] = (float)(x < -1 ? -1 : x); } return o;
  }
  const u32* corners(i32 k, int& n) {
    if (k < 0 || k >= M.list.n) { bad = true; return 0; } const List& a = M.list.p[k]; if (a.view < 0 || a.view >= M.view.n) { bad = true; return 0; } const View& v = M.view.p[a.view]; if (allOf != a.view) { if (!v.packed || !v.corners || (u64)M.bin + v.at + v.bytes > M.bytes) { bad = true; return 0; } u32* o = anew<u32>(v.n + 1); if (!mopt::indices(o, v.n, 0xffffffffu, M.file + M.bin + v.at, v.bytes)) bad = true; all = o; allOf = a.view; }
    n = a.n; if ((u32)a.at / v.stride + a.n > v.n) { bad = true; return 0; } return all + (u32)a.at / v.stride;
  }
};
} }
