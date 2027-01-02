// A tunnel's tiles made from a square with triangles of no size in it (kern/tubes.h), as New York's squares have: in a browser a read at address 0 goes by unseen, on a phone it ends the app (1.636.0). check.sh
#define LENT_MEMORY
#include "../tubes.h"
#include <stdio.h>
using namespace squares;
static int bad = 0; static void say(const char* what, bool ok) { printf("%s %s\n", ok ? "ok  " : "FAIL", what); bad += !ok; }
int main() {
  // a wall of two triangles 7 m long and 5 m high, a ceiling of one, and three of no size: a corner three times, a corner twice, and three in a line straight up
  const V P[] = {{100, 0, 100, TUBE}, {800, 0, 100, TUBE}, {800, 500, 100, TUBE}, {100, 500, 100, TUBE}, {800, 500, 900, TUBE}, {100, 250, 100, TUBE}}; const u16 I[] = {0, 0, 0, 0, 1, 2, 0, 0, 1, 0, 2, 3, 3, 4, 2, 0, 5, 3}; const int nt = sizeof I / 6;
  static unsigned char room[sizeof(Head) + sizeof P + sizeof I + 32]; Head& h = *(Head*)room; h.mark = MARK; h.nv = 6; h.nt = nt; h.up = 1; h.pos = sizeof(Head); h.ix = h.pos + sizeof P; h.nc = 1; h.start = h.list = (h.ix + sizeof I + 3) & ~3u; /* (one cell, nothing in it) */ for (int k = P_SEA; k <= NPART; k++) h.part[k] = nt; for (int k = 0; k <= P_HARD; k++) h.part[k] = 0;
  for (int k = P_HARD + 1; k < P_SEA; k++) h.part[k] = nt; memcpy(room + h.pos, P, sizeof P); memcpy(room + h.ix, I, sizeof I);
  areset(); const tubes::Made M = tubes::make(h, 0); printf("%u of a tunnel, %d of them walls and %d in all made\n", tubes::count(h), M.walls, M.ni / 3);
  say("every triangle of the tunnel is looked at", tubes::count(h) == (u32)nt); say("its wall is made, and nothing of what has no size", M.walls == 2); say("and its ceiling", M.ni / 3 - M.walls == 1);
  bool whole = M.nv > 0; for (int k = 0; k < M.nv; k++) { const tubes::Vert& v = M.v[k]; whole &= v.u - v.u == 0 && v.v - v.v == 0 && v.off - v.off == 0 && v.up - v.up == 0; } say("no corner lies nowhere (NaN)", whole); return bad > 0;
}
