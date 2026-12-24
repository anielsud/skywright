// Other parts kept out of a vehicle's cockpits and cabins (src/interior.js says what and why): every other part's triangles cut away where they are inside one, and
// what a cut between two cockpits leaves touching nothing taken off.
#pragma once
namespace build {
static bool crewed(const Vehicle& V, int k) { const int o = V.P.p[k].first; if (o < 0) return false; if (Told t = told(V, o, T_INTERIOR)) if (t.i() > 0) return true; if (V.P.p[k].seatless) return false; Told t = told(V, o, T_SEATS); return t && t.i() > 0; }
static bool meets(const fig::Box& a, const fig::Box& b) { return a.b.x >= b.a.x && a.a.x <= b.b.x && a.b.y >= b.a.y && a.a.y <= b.b.y && a.b.z >= b.a.z && a.a.z <= b.b.z; }
// node i's mesh cut away inside I, a space in the frame `in` undoes: how many triangles went, whole or in part
static int cutOut(Vehicle& V, int i, const Interior& I, const Frame& in) {
  Nod& a = V.N.p[i]; const Shp s = V.S.p[a.shape]; const Frame T = fig::of(in, frameOf(a.W)); const double M[16] = {T.x.x, T.x.y, T.x.z, 0, T.y.x, T.y.y, T.y.z, 0, T.z.x, T.z.y, T.z.z, 0, T.t.x, T.t.y, T.t.z, 1};
  if (!cutting::probe(&I, (const float*)s.a[S_POS], s.nv, M, s.ix, s.ix ? s.w : 0, (s.ix ? s.ni : s.nv) / 3)) return 0;
  for (int k = 0; k < S_LISTS; k++) if (s.a[k]) cutting::attr(s.a[k], 0, S_WIDE[k], k == S_NOR); const int gone = cutting::cut(); if (!gone) return 0;
  Shp& o = V.S.add(); o.nv = cutting::kept(); o.stored = -1; for (int k = 0, c = 0; k < S_LISTS; k++) if (s.a[k]) { o.a[k] = cutting::taken(c++); o.own |= 1 << k; } corners(o, (const u32*)cutting::tris(), cutting::ntris()); a.shape = V.S.n - 1; return gone;
}
// ---- what's left hanging: a piece touches another if a point of one is within a centimetre of a triangle of the other, or an edge goes through one
static const double TOUCH = 0.01;
struct T3 { V3 p[3]; };
static double nearTo(const T3& t, V3 p) { // (how far, squared: three's closestPointToPoint)
  const V3 a = t.p[0], ab_ = t.p[1] - a, ac = t.p[2] - a, ap = p - a; const double d1 = dot(ab_, ap), d2 = dot(ac, ap); V3 q; const auto to = [&](V3 c) { const V3 d = p - c; return dot(d, d); }; if (d1 <= 0 && d2 <= 0) return to(a);
  const V3 bp = p - t.p[1]; const double d3 = dot(ab_, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) return to(t.p[1]); const double vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return to(a + ab_ * (d1 / (d1 - d3)));
  const V3 cp = p - t.p[2]; const double d5 = dot(ab_, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) return to(t.p[2]); const double vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return to(a + ac * (d2 / (d2 - d6)));
  const double va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return to(t.p[1] + (t.p[2] - t.p[1]) * ((d4 - d3) / (d4 - d3 + (d5 - d6)))); const double f = 1 / (va + vb + vc); q = a + ab_ * (vb * f) + ac * (vc * f); return to(q);
}
static bool through(V3 p, V3 q, const T3& t) { const V3 e = t.p[1] - t.p[0], g = t.p[2] - t.p[0], d = q - p, h = cross(d, g); const double det = dot(e, h); if (ab(det) < 1e-12) return false; const double f = 1 / det; const V3 s = p - t.p[0]; const double u = f * dot(s, h); if (u < 0 || u > 1) return false; const V3 r = cross(s, e); const double v = f * dot(d, r); if (v < 0 || u + v > 1) return false; const double w = f * dot(g, r); return w >= 0 && w <= 1; }
static bool touch(const T3& A, const T3& B) { for (int i = 0; i < 3; i++) if (nearTo(B, A.p[i]) <= TOUCH * TOUCH || nearTo(A, B.p[i]) <= TOUCH * TOUCH) return true; for (int e = 0; e < 3; e++) if (through(A.p[e], A.p[(e + 1) % 3], B) || through(B.p[e], B.p[(e + 1) % 3], A)) return true; return false; }
static bool counts(const Vehicle& V, int i) { const Nod& a = V.N.p[i]; if (!mesh(a) || a.yes & (Y_IS_DISC | Y_DECAL) || adds(a)) return false; for (int x = i; x >= 0; x = V.N.p[x].up) if (!(V.N.p[x].how & SEEN) || told(V, x, T_FLOAT_OK)) return false; return true; }
struct Sets { i32* up; int find(int a) { while (up[a] != a) a = up[a] = up[up[a]]; return a; } };
static void dropLoose(Vehicle& V, int part) {
  struct One { int node, first; }; Vec<One> L; fig::Box box; each(V, partTop(V, part), [&](int i) { if (counts(V, i)) { L.push({i, 0}); both(box, boxIn(boxOf(V.S.p[V.N.p[i].shape]), frameOf(V.N.p[i].W))); } }); if (!L.n) return; const V3 g = {TOUCH * 2, TOUCH * 2, TOUCH * 2}; box.a = box.a - g; box.b = box.b + g;
  Vec<T3> T; Vec<i32> own, size; const auto tri = [&](const Shp& s, const u32* ix, const Frame& W, int t) { T3 q; for (int c = 0; c < 3; c++) { const V3 p = go(W, at3((const float*)s.a[S_POS] + ix[t * 3 + c] * 3)); q.p[c] = {(float)p.x, (float)p.y, (float)p.z}; } return q; };
  for (int m = 0; m < L.n; m++) { // (its pieces, corners a tenth of a millimetre apart the same)
    L[m].first = T.n; const Nod& a = V.N.p[L[m].node]; const Shp& s = V.S.p[a.shape]; const u32* ix = corners32(s); const int nt = (s.ix ? s.ni : s.nv) / 3; const Frame W = frameOf(a.W); IMap at; at.init(s.nv); i32* id = anew<i32>(s.nv + 1); Sets U = {anew<i32>(s.nv + 1)};
    for (int i = 0; i < s.nv; i++) { U.up[i] = i; const V3 p = go(W, at3((const float*)s.a[S_POS] + i * 3)); const i64 k = ((i64)jround(p.x * 1e4) & 0x1fffff) << 42 | ((i64)jround(p.y * 1e4) & 0x1fffff) << 21 | ((i64)jround(p.z * 1e4) & 0x1fffff); const int was = at.get(k); if (was >= 0) id[i] = was; else { at.set(k, i); id[i] = i; } }
    for (int t = 0; t < nt; t++) { const int x = id[ix[t * 3]], y = id[ix[t * 3 + 1]], z = id[ix[t * 3 + 2]]; U.up[U.find(x)] = U.find(y); U.up[U.find(y)] = U.find(z); } i32* piece = anew<i32>(s.nv + 1); memset(piece, 0xff, s.nv * 4);
    for (int t = 0; t < nt; t++) { const int r = U.find(id[ix[t * 3]]); if (piece[r] < 0) { piece[r] = size.n; size.push(0); } own.push(piece[r]); size[piece[r]]++; T.push(tri(s, ix, W, t)); } }
  const int anchor = size.n, mine = T.n; for (int k = 0; k < V.P.n; k++) if (k != part && partTop(V, k) >= 0) each(V, partTop(V, k), [&](int i) { if (!counts(V, i)) return; const Nod& a = V.N.p[i]; const Shp& s = V.S.p[a.shape]; const Frame W = frameOf(a.W); if (!meets(boxIn(boxOf(s), W), box)) return; const u32* ix = corners32(s); const int nt = (s.ix ? s.ni : s.nv) / 3; for (int t = 0; t < nt; t++) { const T3 q = tri(s, ix, W, t); fig::Box b; for (int c = 0; c < 3; c++) grow(b, q.p[c]); if (meets(b, box)) { T.push(q); own.push(anchor); } } });
  const int n = T.n; fig::Box* B = anew<fig::Box>(n + 1); double edge = 0; const V3 e = {TOUCH, TOUCH, TOUCH}; for (int t = 0; t < n; t++) { fig::Box b; for (int c = 0; c < 3; c++) grow(b, T[t].p[c]); b.a = b.a - e; b.b = b.b + e; B[t] = b; const V3 d = b.b - b.a; edge += d.x + d.y + d.z; }
  const double cell = lo(0.2, hi(0.02, n ? edge / (n * 3) : 0.05)); int dim[3]; const double w[3] = {box.b.x - box.a.x, box.b.y - box.a.y, box.b.z - box.a.z}, from[3] = {box.a.x, box.a.y, box.a.z}; for (int c = 0; c < 3; c++) dim[c] = (int)fl(w[c] / cell) + 2; const auto at = [&](double x, int c) { const int k = (int)fl((x - from[c]) / cell); return k < 0 ? 0 : k >= dim[c] ? dim[c] - 1 : k; }; const auto key = [&](int x, int y, int z) { return ((i64)x * dim[1] + y) * dim[2] + z; };
  struct In { i32 t, next; }; Vec<In> I; IMap head; head.init(n * 2 + 16); const auto span = [&](int t, auto f) { const fig::Box& b = B[t]; for (int x = at(b.a.x, 0), X = at(b.b.x, 0); x <= X; x++) for (int y = at(b.a.y, 1), Y = at(b.b.y, 1); y <= Y; y++) for (int z = at(b.a.z, 2), Z = at(b.b.z, 2); z <= Z; z++) f(key(x, y, z)); };
  for (int t = 0; t < n; t++) span(t, [&](i64 k) { const int h = head.get(k); I.push({t, h}); head.set(k, I.n - 1); }); Sets U = {anew<i32>(anchor + 1)}; for (int i = 0; i <= anchor; i++) U.up[i] = i;
  for (int t = 0; t < n; t++) for (int c = 0; c < 3; c++) { const V3 p = T[t].p[c]; for (int h = head.get(key(at(p.x, 0), at(p.y, 1), at(p.z, 2))); h >= 0; h = I[h].next) { const int u = I[h].t; if (own[u] == own[t] || !in(B[u], p)) continue; const int a = U.find(own[t]), b = U.find(own[u]); if (a != b && nearTo(T[u], p) <= TOUCH * TOUCH) U.up[a] = b; } } // (every point against the triangles in its cell)
  for (bool more = true; more;) { more = false; for (int t = 0; t < mine; t++) { if (U.find(own[t]) == U.find(anchor)) continue; bool done = false; span(t, [&](i64 k) { for (int h = done ? -1 : head.get(k); h >= 0; h = I[h].next) { const int u = I[h].t; if (U.find(own[u]) == U.find(own[t]) || !meets(B[t], B[u]) || !touch(T[t], T[u])) continue; U.up[U.find(own[t])] = U.find(own[u]); done = more = true; return; } }); } } // (...and those not joined to the rest yet, edges too)
  int keep = U.find(anchor); bool any = false; for (int i = 0; i < anchor; i++) if (U.find(i) == keep) any = true; if (!any) { i32* sum = azero<i32>(anchor + 1); for (int i = 0; i < anchor; i++) sum[U.find(i)] += size[i]; keep = 0; for (int i = 0; i < anchor; i++) if (sum[i] > sum[keep]) keep = i; } // (a part that touches nothing at all: its biggest set stays)
  for (int m = 0; m < L.n; m++) { Nod& a = V.N.p[L[m].node]; const Shp s = V.S.p[a.shape]; const int nt = (s.ix ? s.ni : s.nv) / 3; const u32* ix = corners32(s); u32* o = anew<u32>(nt * 3 + 1); int c = 0; for (int t = 0; t < nt; t++) if (U.find(own[L[m].first + t]) == keep) { memcpy(o + c, ix + t * 3, 12); c += 3; } if (c == nt * 3) continue; const int k = shapeLike(V, a.shape); Shp& q = V.S.p[k]; q.stored = -1; corners(q, o, c); a.shape = k; }
}
static void keptOut(Vehicle& V) {
  const int n = V.P.n; u8* cut = azero<u8>(n + 1);
  for (int k = 0; k < n; k++) { if (!crewed(V, k)) continue; Space s; if (!spaceOf(V, k, s)) continue; const Frame W = frameOf(V.N.p[partTop(V, k)].W), in = undo(W); fig::Box b; b.a = {s.I.bx[0], s.I.bx[1], s.I.bx[2]}; b.b = {s.I.bx[3], s.I.bx[4], s.I.bx[5]}; b = boxIn(b, W);
    for (int j = 0; j < n; j++) { if (j == k || partTop(V, j) < 0) continue; bool any = false; each(V, partTop(V, j), [&](int i) { const Nod& a = V.N.p[i]; if (mesh(a) && meets(boxIn(boxOf(V.S.p[a.shape]), frameOf(a.W)), b) && cutOut(V, i, s.I, in)) any = true; }); if (any && crewed(V, j)) cut[j] = 1; } }
  for (int j = 0; j < n; j++) if (cut[j]) dropLoose(V, j);
}
}
// the third: nothing of one part shows inside another's cabin (not while a slider is dragged: the build after it does it)
EX(vehicleClear) void vehicleClear(build::Vehicle* V, int quick, int full) { if (!quick) build::keptOut(*V); }
