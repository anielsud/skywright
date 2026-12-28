// What a World is stood on, made with its build (place.h): its grids, its roads' surface and its junctions told to the ground (ground.h), its water, snow and land cover to what lies over that (world.h), its mapped
// rivers and plazas (mapped.h), the decks, the squares and the layout there are, and the ground round the camera (closeup.h). All of it reads the making's own arrays, in the World's place: nothing is put in twice
#pragma once
#include "placeWaters.h"
namespace game {
// the rivers far above the World's water, the plazas on dry land off the airport and the stunt sites (PlaceData's list, till it is asked for another), the airfield's paving
void Making::onMap() {
  nature::Sites S; S.plan(data); areset(); { nature::InLand home; nPlazas = data->plazasIn(half, wl, (const double*)S.cut, (int)S.nCuts); } /* (its lists are the place's: kept when this World goes) */ if (nPlazas < 0) { stop("assets/real/", data->id, "/", data->why); return; }
  const int n = nPlazas; const double* L = data->list.p; double d[4] = {STRIP_LEN, STRIP_W, STRIP_X[0], STRIP_X[1]}; Vec<double> seg = {}; double *box = anew<double>(n * 4 + 1), *ring = anew<double>(data->rings.n + 1); i32 *start = anew<i32>(n + 1), *sand = anew<i32>(n + 1); start[0] = 0;
  const auto& R = data->river; for (int q = 0, i = 0; q < data->riverEnd.n; i = data->riverEnd.p[q++]) for (; i + 1 < data->riverEnd.p[q]; i++) for (int k = 0; k < 8; k++) seg.push(R.p[i * 4 + k]);
  for (int k = 0; k < n; k++, L += 8) { memcpy(box + k * 4, L + 2, 32); start[k + 1] = (i32)(L[6] + L[7]); sand[k] = L[1] == 2; } for (int k = 0; k < data->rings.n; k++) ring[k] = data->rings.p[k];
  const i32 m[3] = {2, seg.n / 8, n}; mapped::mappedSet(d, m, seg.p, box, ring, start, sand); atrim();
}
// the ground of a place whose old roads are gone, of what they left (roadside.h): the grids' points they had levelled laid over the natural ones, all of it off the water's level (as roadnet::carve does it); and the points of its
// streets by cell, with the railways', for what keeps off them (woods.h nearRoad, sitesBuild.h). No road has a surface of its own here: that is the squares'
void Making::beside() {
  const nature::Roadside& S = data->more->side; const nature::Roadside::Tier* T = S.of(N, R); if (!T) { stop("assets/real/", data->id, "/roadside.bin.gz: nothing for grids of this size (tools/bake/roadside.mjs)"); return; }
  for (int q = 0; q < 2; q++) { float* const G = q ? Hh : H; const int n = q ? W * W : (N + 1) * (N + 1); for (int k = 0; k < n; k++) { const double h = G[k]; G[k] = (float)(h < wl ? lo(h, wl - 0.5) : hi(h, wl + 0.3)); } nature::Roadside::lay(*T, q, G); }
  if (S.city) { dR = T->dR; const int f = R / dR, w = dR + 1; dSt = st * f; cityL = (float*)halloc(w * w * 4); cityT = (float*)halloc(w * w * 4); memset(cityT, 0, w * w * 4); for (int j = 0; j < w; j++) for (int i = 0; i < w; i++) cityL[j * w + i] = Hh[j * f * W + i * f]; u32 k = 0; for (int q = 0; q < T->nc; q++) { k += T->cat[q]; cityL[k] = T->cy[q]; cityT[k] = T->ct[q]; } }
  areset(); Vec<double> p = {}; const auto put = [&](double x, double z, double hw) { double* o = p.add(3); o[0] = x; o[1] = z; o[2] = hw; }; S.points([&](int k, double x, double z) { put(x, z, S.wide[k] / 100.0 / 2); }); railPoints([&](double x, double z) { put(x, z, RAIL_BED); });
  const int n = p.n / 3; double b[4] = {INF, INF, -INF, -INF}; for (int k = 0; k < n; k++) for (int e = 0; e < 2; e++) { b[e] = lo(b[e], p[k * 3 + e]); b[e + 2] = hi(b[e + 2], p[k * 3 + e]); } if (!n) b[0] = b[1] = b[2] = b[3] = 0;
  Cells& C = cells; C.i0 = (i32)fl(b[0] / CELL); C.j0 = (i32)fl(b[1] / CELL); C.nI = (i32)fl(b[2] / CELL) - C.i0 + 1; C.nJ = (i32)fl(b[3] / CELL) - C.j0 + 1; C.n = n; const int m = C.nI * C.nJ; i32 *at = anew<i32>(n + 1), *next = azero<i32>(m + 1); C.start = (i32*)halloc((m + 1) * 4); C.d = (double*)halloc(n * 24 + 8);
  for (int k = 0; k < n; k++) next[at[k] = ((i32)fl(p[k * 3 + 1] / CELL) - C.j0) * C.nI + (i32)fl(p[k * 3] / CELL) - C.i0]++; for (int k = 0, s = 0; k <= m; k++) { const int c = next[k]; C.start[k] = next[k] = s; s += c; } for (int k = 0; k < n; k++) memcpy(C.d + next[at[k]]++ * 3, &p[k * 3], 24);
  atrim(); ground(roadnet::JOut());
}
// J: the junctions' shapes, as the network has them (netJunc.h): of each what is stood on, its box, its edges' heights, its triangles
void Making::ground(const roadnet::JOut& J) {
  { const double d[5] = {half, step, st, lay ? lay->s->S : 0, dSt ? dSt : 1}; const i32 n[3] = {N, R, dR}; groundSet(d, n, H, Hh, cityL, cityT); }
  areset(); const int nj = J.H.n / 16, nC = surf.nC; const i32* H16 = J.H.p; int nd = 0, no = 0, nt = 0, nk = 0; for (int q = 0; q < nj; q++) { const i32* h = H16 + q * 16; nd += 5 + h[7] * 3 + h[8] * 3; no += h[7]; nt += h[9]; }
  double *jd = (double*)halloc(nd * 8 + 8), *D = jd; u8 *jo = (u8*)halloc(no + 1), *O = jo; i32 *jt = (i32*)halloc(nt * 4 + 4), *T = jt, *jn = anew<i32>(nj * 4 + 1), *many = azero<i32>(nC * nC + 1);
  for (int q = 0; q < nj; q++) {
    const i32 *h = H16 + q * 16, *I = J.I.p + h[12] + h[3] + h[4] + (h[5] + h[6]) * 3; const double* d = J.D.p + h[13]; const int nb = h[7], nv = h[8]; const auto to = [&](const double* a, int n) { memcpy(D, a, n * 8); D += n; };
    const double *bb = d + 3, *b = d + 7, *ey = b + nb * 2, *vx = h[11] ? ey + nb : b, *hy = ey + nb + (h[11] ? nv * 2 : 0); to(bb, 4); *D++ = d[2]; to(b, nb * 2); to(ey, nb); to(vx, nv * 2); to(hy, nv); for (int k = 0; k < nb; k++) *O++ = I[k] != 0; memcpy(T, I + nb, h[9] * 4); T += h[9];
    const i32 v[4] = {h[2] != 0, nb, h[9], nv}; memcpy(jn + q * 4, v, 16);
  }
  // (a box is in every cell of the roads' index it touches)
  const auto each = [&](auto f) { const auto cell = [&](double v) { return fl((v + half) / 32); }; for (int q = 0; q < nj; q++) { const double* bb = J.D.p + H16[q * 16 + 13] + 3; for (int j = (int)hi(0, cell(bb[1])), j1 = (int)lo(nC - 1, cell(bb[3])); j <= j1; j++) for (int i = (int)hi(0, cell(bb[0])), i1 = (int)lo(nC - 1, cell(bb[2])); i <= i1; i++) f(j * nC + i, q); } };
  each([&](int c, int) { many[c]++; nk++; }); i32 *ck = anew<i32>(nk + 1), *cl = (i32*)halloc(nk * 4 + 4); for (int c = 0, at = 0; c < nC * nC; c++) { const int m = many[c]; many[c] = at; at += m; } each([&](int c, int q) { const int e = many[c]++; ck[e] = c; cl[e] = q; });
  { const double d[4] = {half, surf.S, 32, surf.B}; const i32 n[3] = {nC, nj, nk}; roadsSet(d, n, surf.seg, surf.start, surf.ids, surf.cs, surf.sf, jd, jn, jo, jt, ck, cl); } atrim();
  const auto& at = data->spot; const double d[6] = {wl, at.rwyH, at.snowline, cx, cz, cSize}; const i32 n[2] = {at.desert, nCover}; worldSet(d, n, cover); decksSet(); theLaying() = lay; if (squared) squareShare(NOWHERE.maps.AT ? NOWHERE.maps.AT : &NOWHERE.maps.OWN);
  close = cuNew(PATCH[tier], DETAIL[tier], NEAR_STEP[tier], at.city); stands = true;
}
}
