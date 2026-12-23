// A vehicle's parts joined into one skin (join.h): what each call takes and gives is laid out in src/skinK.js. Checked against the
// JavaScript it was (tools/test/skink.js).
// optimise: -Os
#include "mem.h"
#include "join.h"
EX(room) void* room(int n) { return aalloc(n); }
// how big each record is, so that the page's side can say so if they ever part
EX(sizes) int sizes(int k) { using namespace fig; const int s[7] = {sizeof(Part), sizeof(Mesh), sizeof(Geo), sizeof(Skin), sizeof(Seam), sizeof(Fitted), sizeof(Joined)}; return s[k]; }
EX(join) const fig::Joined* join(const fig::Part* P, int n, const fig::Mesh* L, int nm, const double* glass, int ng, int quick, int rivets) { fig::GLASS = glass; fig::nGLASS = ng; return fig::join(P, n, L, nm, quick, rivets); }
// one seam: P its two parts, L their meshes (role 0: the first's, 1: the second's), their points and normals changed where they are. -> which it reached
EX(seam) const u8* seam(const fig::Part* P, const fig::Seam* S, fig::Mesh* L, int nm) { using namespace fig; Tube A, B; u8* hit = azero<u8>(nm + 1); if (!tubeOf(P[0], A) || !tubeOf(P[1], B)) return hit; Fair* F = (Fair*)aalloc(sizeof(Fair)); *F = Fair(*S, A, B); F->onto(0, L, nm, hit); F->onto(1, L, nm, hit); return hit; }
