// The stream workers' module once more, with a door that says how a building on no fitted square is built today, as the file of the fitted ones would say it (kern/cityFit.h).
// For tools/bake/fits_old.mjs alone: never in the game. optimise: -O2
#include "../../kern/build.cpp"
namespace nyc {
static Vec<double>* recN; static Vec<u8>* recB;
static void ringTo(Vec<u8>& o, Ring P, Pt m, int& bad) {
  const double ox = jround(m.x * 100), oz = jround(m.z * 100); const u16 n = P.n; o.put((const u8*)&n, 2); int x = 0, z = 0;
  for (int k = 0; k < P.n; k++) { const int X_ = (int)(jround(P.p[k].x * 100) - ox), Z_ = (int)(jround(P.p[k].z * 100) - oz); if (!k) { const int a[2] = {X_, Z_}; o.put((const u8*)a, 8); } else { const int dx = X_ - x, dz = Z_ - z; if (dx != (i16)dx || dz != (i16)dz) bad = 1; const i16 a[2] = {(i16)dx, (i16)dz}; o.put((const u8*)a, 4); } x = X_; z = Z_; }
}
// after a first step (cityFootLow, cityFootTall): each building of it with nothing said of it yet: { its first word, tile, mask, trouble, bytes of each column }, the columns' bytes one after another (cityRecordB)
// trouble: 1 a wall too long, 2 the road runs through it, 4 too many boxes, 8 no height under a corner (its own then, as in the game), 16 raised too far
EX(cityRecord) const double* cityRecord() {
  recN = new (J.get(sizeof(Vec<double>))) Vec<double>(J); recB = new (J.get(sizeof(Vec<u8>))) Vec<u8>(J); Vec<double>& N = *recN; Vec<u8>& B = *recB; N.push(0);
  for (u32 i = 0; i < nItems; i++) {
    Item& I = items[i]; if (I.ft) continue; const Rec& R = I.R; const Foot& F = I.F; const Tape* t = I.tp; const Pt o = tileMid(CT.t[I.tile]); u32 m = FB_HERE | FB_PLAIN; int bad = 0; Vec<u8> c[FCN] = {J, J, J, J, J, J, J, J, J, J}; Mark mk_(T);
    if (!F.ok) { if (ab(area(R.P)) >= 6) m |= FB_GONE; }
    else {
      Ring P = F.P; int* src = 0; /* (a wall in pieces: which of the outline's each is) */ if (F.cut) { int n = P.n; for (int k = 0; k < P.n; k++) { const Pt &a = P.p[k], &b = P.p[k + 1 == P.n ? 0 : k + 1]; n += ti(h2(b.x - a.x, b.z - a.z) / 300); } if (n > P.n) { src = mk<int>(J, n + 1); Ring Q = {mk<Pt>(J, n + 1), 0}; for (int k = 0; k < P.n; k++) { const Pt a = P.p[k], b = P.p[k + 1 == P.n ? 0 : k + 1]; const int e = ti(h2(b.x - a.x, b.z - a.z) / 300) + 1; for (int j = 0; j < e; j++) src[Q.n] = k, Q.p[Q.n++] = {a.x + (b.x - a.x) * j / e, a.z + (b.z - a.z) * j / e}; } P = Q; } } const bool part = R.flags & 1; double mx = 0, mz = 0; for (int k = 0; k < P.n; k++) { mx += P.p[k].x; mz += P.p[k].z; } mx /= P.n; mz /= P.n; 
      int g0 = 0, g1 = 0; if (t) { if (t->g) { g0 = ti(t->g[0]) * 25; g1 = ti(t->g[1]) * 25; } } else { double a = INF, b = -INF; for (int k = 0; k < P.n; k++) { double y = laidAt(P.p[k].x, P.p[k].z); if (!(y == y)) y = groundOf(P.p[k].x, P.p[k].z); /* (a square made at run time: of these heights) */ if (!(y == y)) { a = INF; bad |= 8; break; } /* (past the mapped ground: its own heights, as the game does) */ a = lo(a, y); b = hi(b, y); } if (a < INF) { g0 = (int)jround((a - R.g0) * 100); g1 = (int)jround((b - R.g1) * 100); } }
      if (g0 != (i16)g0 || g1 != (i16)g1) bad |= 16; if (g0 || g1) { m |= FB_G; const i16 a[2] = {(i16)g0, (i16)g1}; c[FC_g].put((const u8*)a, 4); }
      if (F.cut) { m |= FB_CUT; ringTo(c[FC_cut], P, o, bad); c[FC_cut].push((u8)F.nh); for (int h = 0; h < F.nh; h++) ringTo(c[FC_cut], F.H[h], o, bad); }
      if (part) { const double b = t ? (t->base ? *t->base : R.mh) : baseOf(R, P, R.mh, R.top > 0 ? R.top : R.lv * 3.2 + 1); if (b != R.mh) { m |= FB_BASE; const int v = (int)jround(b * 100); c[FC_base].put((const u8*)&v, 4); } }
      if (t && t->dense ? *t->dense != 0 : denseAt(mx, mz)) m |= FB_DENSE;
      const Obb q = obbOf(P); if (q.ok && !F.through && (t ? t->nr && t->roof[0] : fitBox(roads(), boxB(q)).fit != 0)) m |= FB_ROOF;
      u8 *w = mk0<u8>(T, P.n + 1); bool any = false, far = false; if (t) { if (t->nw) { if (ti(t->walls[0]) != F.P.n) bad |= 2; else for (int k = 0; k < P.n; k++) w[k] = t->walls[1 + (src ? src[k] : k)] != 0; } } else { const u8* a = streetWalls(T, roads(), P, REACH, 0); bool near_ = false; for (int k = 0; k < P.n; k++) near_ |= a[k]; const u8* b = near_ ? a : streetWalls(T, roads(), P, REACH, FRONT); far = !near_; for (int k = 0; k < P.n; k++) w[k] = b[k]; }
      for (int k = 0; k < P.n; k++) any |= w[k]; if (any) { m |= FB_WALLS | (far ? FB_FAR : 0); const u16 n = P.n; c[FC_walls].put((const u8*)&n, 2); for (int k = 0; k < P.n; k += 8) { u8 v = 0; for (int e = 0; e < 8 && k + e < P.n; e++) v |= (w[k + e] ? 1 : 0) << e; c[FC_walls].push(v); } }
      // (a road runs through it: from its passage's height up it stands whole, below that on what is beside the road; kern/cityBuild.h pass, besidePass)
      if (F.np) { double g = R.g1 + g1 / 100.0; for (int k = 0; k < P.n; k++) { const double y = groundOf(P.p[k].x, P.p[k].z); if (y == y) g = hi(g, y); } const double y = g + PCLEAR, gm = R.g0 / 2 + R.g1 / 2 + (g0 + g1) / 200.0, top = hi(R.top > 0 ? R.top : R.lv > 0 ? R.lv * 3.2 + 1 : 9.5, R.mh + 2.5);
        if (y > R.g0 + g0 / 100.0 - 2.5 && y < gm + top - 2) { m |= FB_OVER; Vec<u8>& c_ = c[FC_over]; const int v = (int)jround(y * 100); c_.put((const u8*)&v, 4); Ring L[64]; const int n = besidePass(P, F.pass, F.np, L); c_.push((u8)n); for (int k = 0; k < n; k++) ringTo(c_, L[k], o, bad); c_.push(0); c_.push(0); } }
      // (its boxes, where the ones the game makes would reach into a road)
      if (q.ok && !F.np) { Boxes X_; const Box* L = 0; int n = 0; Box self = boxB(q); if (irr(P, F.H, F.nh, q)) { Boxes Y; if (footPass(P, q.ux, q.uz, 0, false, X_, F.H, F.nh)) { if ((X_.cov < 0.95 || X_.dropped) && footPass(P, q.ux, q.uz, &FINE, false, Y, F.H, F.nh) && Y.cov > X_.cov + 0.01) X_ = Y; L = X_.p; n = X_.n; } } if (!L) { L = &self; n = 1; }
        Box* O_ = mk<Box>(T, n + 1); bool moved = false; for (int k = 0; k < n; k++) { O_[k] = fitBox(roads(), L[k]); moved |= O_[k].fit != 0; }
        if (moved) { if (n > 255) bad |= 4; else { m |= FB_BOX; c[FC_box].push((u8)n); const double ox = jround(o.x * 100), oz = jround(o.z * 100); for (int k = 0; k < n; k++) { const Box& b = O_[k]; const int a[2] = {(int)(jround(b.x * 100) - ox), (int)(jround(b.z * 100) - oz)}; c[FC_box].put((const u8*)a, 8); const i16 an = (i16)jround(atan2_(b.uz, b.ux) * 10000); c[FC_box].put((const u8*)&an, 2); const u16 e[2] = {(u16)jround(b.hl * 100), (u16)jround(b.hw * 100)}; c[FC_box].put((const u8*)e, 4); } } } }
    }
    N.push(R.o); N.push(I.tile); N.push(m); N.push(bad); N.push(F.np); for (int k = 1; k < FCN; k++) { N.push(c[k].n); B.put(c[k].p, c[k].n); }
  }
  N.p[0] = N.n; return N.p;
}
// after a first step: its buildings built one by one, each into a mesh of its own: { how many numbers; its first word, corners, then nine numbers a corner: place, uv, colour, atlas cell; then its triangles, how many and their area }
EX(cityEach) const double* cityEach() {
  Out ops(J), occ(J); OP = &ops; OC = &occ; nOps = nOcc = 0; nMasks = nTileS = 0; nPads = 0; Vec<double> cv(J), mv(J), pv(J), wv(J), dv(J), rd(J), none(J); cols = &cv; missV = &mv; passV = &pv; crownV = &wv; padsV = &dv; fill_(maskAt, 0, sizeof maskAt); ops.head(ARR, 0); occ.head(ARR, 0);
  double *hy = mk<double>(J, nLy + 1), *hw = mk<double>(J, nWp + 1); for (u32 k = 0; k < nLy; k++) { hy[k] = laidAt(lyP[k * 2], lyP[k * 2 + 1]); if (!(hy[k] == hy[k])) hy[k] = groundOf(lyP[k * 2], lyP[k * 2 + 1]); } for (u32 k = 0; k < nWp; k++) hw[k] = groundOf(wpP[k * 2], wpP[k * 2 + 1]); lyH = hy; wpH = hw;
  FurnW fw; fw.c = jobMid; fw.box.init(J); fw.tank.init(J); Bld B; B.fw = &fw; B.foot = B.split = false; Vec<double>& N = *(recN = new (J.get(sizeof(Vec<double>))) Vec<double>(J)); N.push(0); u32 pts = 0; for (u32 i = 0; i < nItems; i++) pts += items[i].F.P.n;
  Vec<float> prm(J, nItems * FNP); Vec<int> rings(J, nItems * 3), edges(J, pts * 2), tix(J, nItems), fix(J, 64); Vec<i16> pp(J, pts * 2); Vec<u8> str(J, pts); PK = {&prm, &rings, &edges, &tix, &fix, &pp, &str, 0}; const int fac0 = facN; curCell = 0;
  for (u32 i = 0; i < nItems; i++) { Item& I = items[i]; W M; M.init(J, jobMid.x, jobMid.z, 256, CT.cut); M.far = false; B.M = &M; B.rd = &rd; B.I = &I; building(B); N.push(I.R.o); N.push(I.tile); N.push(M.n); N.push(M.L[0].n / 3); double A = 0; const u32* q = M.L[0].p; for (u32 k = 0; k < M.L[0].n; k += 3) { const auto *a = M.pos + q[k] * 3, *b = M.pos + q[k + 1] * 3, *c = M.pos + q[k + 2] * 3; const double u[3] = {(double)b[0] - a[0], (double)b[1] - a[1], (double)b[2] - a[2]}, v[3] = {(double)c[0] - a[0], (double)c[1] - a[1], (double)c[2] - a[2]}; A += h3(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; } N.push(A); for (u32 k = 0; k < M.n; k++) { for (int e = 0; e < 3; e++) N.push(M.pos[k * 3 + e]); N.push(M.atl[k * 4]); } }
  facN = fac0; N.p[0] = N.n; return N.p;
}
EX(cityRecordB) const u8* cityRecordB() { return recB->p; }
}
