// A place's real city, begun (cityStream.h) from what is stored of it (placeOpen.h) and the place's settings (places.h).
#pragma once
namespace nature {
// a lat, lon in the game's frame: metres, x, z (as tools/realworld/bake.py to_local has it)
static void localOf(const PlaceData& P, const double* at, double* o) { constexpr double d = 3.141592653589793 / 180, R = 6371008.8; const double th = P.north * d, E = (at[1] - P.lon0) * d * R * fcos(P.lat0 * d), N = (at[0] - P.lat0) * d * R; o[0] = E * fcos(th) - N * fsin(th); o[1] = -(E * fsin(th) + N * fcos(th)); }
}
namespace game { namespace citystream {
// id: the page's number for it. lean: 1 its walls are cut + 2 far off they are whole quads. all: a tile's buildings that are all fitted to the new streets (1 the low, 2 the tall), 0: none. chunks: the layout's (nc: i, j, whether it has streets), of
// side size. Q: the session's queue, 0: no workers
EX(csNew) Stream* csNew(int id, int tier, int lean, const nature::PlaceData* P, const u8* all, const i32* chunks, int nc, double size, City* c, Solids* so, Signs* sg, queue::JobQueue* Q, double now) {
  nature::Stored& F = *P->more; const auto& H = F.city; const auto& O = F.over; const auto& at = P->spot; Stream* S = (Stream*)halloc(sizeof(Stream)); memset((void*)S, 0, sizeof *S); S->file = &F; S->id = id; S->tier = tier; S->T = &CITY_TIER[tier]; const int nt = S->nt = H.n; S->nMast = at.masts; S->nPad = at.pads; S->nStrip = nc; S->nOv = O.recs; S->nKept = O.kept; S->lean = lean; S->c = c; S->so = so; S->sg = sg; S->Q = Q; S->now = now;
  S->viewAt = -1e9; S->tallTurn = true; S->unit[0] = S->unit[1] = -1; S->x0 = H.x0; S->z0 = H.z0; S->tile = H.tile; S->q = H.q; S->water = P->metaWater; S->hole[0] = S->hole[1] = __builtin_nan(""); if (at.statue) nature::localOf(*P, at.stands, S->hole); S->stripM = size; S->setS = O.S; for (int k = 0; k < 8; k++) S->col[k] = O.col[k]; S->ov = O.b;
  S->mast = (double*)halloc((u32)at.masts * 32 + 8); for (int k = 0; k < at.masts; k++) { double* m = S->mast + k * 4; nature::localOf(*P, at.mast[k].at, m); m[2] = at.mast[k].top; m[3] = at.mast[k].done; } S->pad = (double*)halloc((u32)at.pads * 16 + 8); for (int k = 0; k < at.pads; k++) nature::localOf(*P, at.pad[k].at, S->pad + k * 2);
  S->t = (Tile*)halloc((u32)nt * sizeof(Tile) + 8); memset((void*)S->t, 0, (u32)nt * sizeof(Tile)); S->G = (Group*)halloc((u32)nt * sizeof(Group) + 8); int ord = 0; for (int k = 0; k < nt; k++) { const auto& e = H.t[k]; Tile& t = S->t[k]; t.i = e.i; t.j = e.j; t.off = e.off; t.nTall = e.tall; t.nLow = e.low; t.all = all ? all[k] : 0; t.hz = -1; t.ord = ord; ord += e.tall; t.cx = S->x0 + (t.i + 0.5) * S->tile; t.cz = S->z0 + (t.j + 0.5) * S->tile; }
  for (int k = 0; k < nt; k++) { i32 e = H.words; for (int m = 0; m < nt; m++) if (S->t[m].off > S->t[k].off && S->t[m].off < e) e = S->t[m].off; S->t[k].end = e; }
  S->strip = (Strip*)halloc((u32)S->nStrip * sizeof(Strip) + 8); memset((void*)S->strip, 0, (u32)S->nStrip * sizeof(Strip)); for (int k = 0; k < S->nStrip; k++) { S->strip[k].i = chunks[k * 3]; S->strip[k].j = chunks[k * 3 + 1]; if (!chunks[k * 3 + 2]) S->strip[k].state = 2; } c->feeder = feeder; c->feeds = S; return S; // (a chunk that is only ground has no streets)
}
// whether a piece of its buildings' file was broken where something was read (what it holds is left out)
EX(csBroken) int csBroken(const Stream* S) { return S->broken; }
} }
