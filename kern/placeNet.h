// A place's roads for its Worlds (placeOpen.h NET): each opened in a place of its own (here.h), where they stay for that World's life: it changes what it took.
#pragma once
namespace nature {
static void roadsEnd(void* p) { worldEnd((OnePlace*)p); }
// opened from the bytes as they came; 0: broken (why, in S)
static OnePlace* roadsNow(Stored& S) {
  OnePlace *was = thePlace, *p = worldNew(); if (!p) { S.no("too many places"); return 0; } goTo(p); u8* c = (u8*)fileRoom(S.net.n); if (c) memcpy(c, S.net.z, S.net.n); const bool ok = c && roadnet::netOpen(c, S.net.n); if (!ok) S.no(c ? roadnet::netWhy() : "no memory left for it"); goTo(was); if (!ok) { worldEnd(p); return 0; } return p;
}
static bool roadsOf(Stored& S, const char* place, u8* z, u32 n) {
  hfree(S.net.z); if (S.net.first) roadsEnd(S.net.first); S.net.z = z; S.net.n = n; S.net.first = 0; OnePlace* p = roadsNow(S); if (!p) return false;
  const roadnet::NetFile& F = p->roads.file; char key[200] = ""; Json J(F.text, (u32)F.len); J.obj([&](Json::Str k) { if (k.is("key")) Stored::text(J.str(), key, 200); else J.skip(); }); if (S.stamped(place, "net", key)) { S.net.first = p; return true; } roadsEnd(p); return false;
}
// the roads of the place, for a World to have: a place of their own, the caller's to end; 0: none, or broken (poWhy)
EX(poRoads) OnePlace* poRoads(PlaceData* P) { InLand s; Stored& S = *P->more; if (!S.net.z) { S.no("there are none"); return 0; } OnePlace* p = (OnePlace*)S.net.first; S.net.first = 0; return p ? p : roadsNow(S); }
// whether they are there (1), and opened already (2)
EX(poHasRoads) int poHasRoads(const PlaceData* P) { return (P->more->net.z ? 1 : 0) | (P->more->net.first ? 2 : 0); }
EX(poWhy) const char* poWhy(const PlaceData* P) { return P->more->why; }
}
