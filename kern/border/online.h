// Online play: the others' states in, our own out (kern/peers.h). Its part of the border (../border.h; how to fill it in: src/link.js)
// on: we are in a session: a building we fly into is told to the others.
// What the page hears from another player goes to the game as it came, stamped with its arrival (ms, by the page's clock), and is judged there. Ours comes back to be sent.
#define ONLINE_SHOWS(X, R) X(refused)
#define ONLINE_TELLS(X, F) F(own) F(broke) F(bldg) F(saw)
#define ONLINE_TAKES(X, R) X(on)
#define ONLINE_HEARS(X, F) X(join) X(left) X(reset) X(state) X(broke) X(respawn) X(bldg) X(design)
SECTION(Online, ONLINE, 4, 0)
// design who, more, stands up, parts (as `hangar.load` has them), livery (and on a line of its own the player's name): what another player flies, where the game draws them itself (the app: ../others.h). saw who, what (SAW_*), a part's name: something of theirs to be read
enum { SAW_BOOM = 1, SAW_OFF, SAW_SNAPPED, SAW_CRASH };
struct Rides { // (kept from their joining till they go: a flight here may begin long after)
  struct One { double id; i32 gen; bool whole, up; char livery[24], name[48]; ::game::List<::game::bench::Part> P; } of[::game::PR_PEERS]; i32 gens;
  One* at(double id, bool make) { One* free = 0; for (One& o : of) { if (o.id == id) return &o; if (!o.id && !free) free = &o; } if (make && free) { free->id = id; free->P.n = 0; free->whole = false; return free; } return 0; }
  void gone(double id) { if (One* o = at(id, false)) { o->id = 0; o->whole = false; o->P.drop(); } }
};
static Rides RIDES;
static ::game::Peers* peersOf(Border& B) { ::game::Peers* S = B.its<::game::Peers>(Online::NO); if (!S) { AtHome s; S = (::game::Peers*)halloc(sizeof(::game::Peers)); memset((void*)S, 0, sizeof *S); B.with[Online::NO] = S; } return S; } // (made at the first need of it)
static void hear(Border& B, Online::Hear what, const Rec& r) {
  using H = Online::Hear; ::game::Peers& S = *peersOf(B);
  switch (what) {
    case H::design: { AtHome h;
      Rides::One* o = r.nums >= 3 && S.of(r[0]) ? RIDES.at(r[0], true) : 0; if (!o) { S.refused++; break; } if (o->whole) { o->whole = false; o->P.n = 0; } ::game::bench::Desk::parts(o->P, r.v() + 3, r.nums - 3, ::game::bench::Yard::MOST); o->up = r[2] != 0;
      if (r[1] == 0) { int k = 0; for (; k < r.bytes && k < 23 && r.text()[k] != '\n'; k++) o->livery[k] = r.text()[k]; o->livery[k] = 0; if (k < r.bytes && r.text()[k] == '\n') k++; int j = 0; for (; k < r.bytes && j < 47; k++) o->name[j++] = r.text()[k]; o->name[j] = 0; o->whole = true; o->gen = ++RIDES.gens; } break; }
    case H::join: S.join(r[0], r.v() + 1, r.nums - 1 < ::game::PR_BROKEN ? r.nums - 1 : ::game::PR_BROKEN); break; // (who, and their parts that are off already)
    case H::left: S.left(r[0]); RIDES.gone(r[0]); break;
    case H::reset: S.reset(); for (Rides::One& o : RIDES.of) if (o.id) RIDES.gone(o.id); break;
    case H::state: if (r.nums >= 2) S.state(r[0], r[1], r.v() + 2, r.nums - 2); else S.refused++; break; // (when it came, whose, then the message's own numbers)
    case H::broke: { ::game::Peer* q = S.of(r[0]); if (!q || r.nums < 2 || !::game::Peers::brokeOff(q, r.v()[1])) { S.refused++; break; } S.say(::game::PR_BREAK, r[0], r.v() + 1, 1); break; }
    case H::respawn: { ::game::Peer* q = S.of(r[0]); if (!q) { S.refused++; break; } q->n = q->first = q->nBroken = 0; q->timed = false; S.say(::game::PR_AGAIN, r[0], 0, 0); break; }
    case H::bldg: if (r.nums == 7 && ::game::Peers::within(r.v(), 3, 1e6) && ::game::Peers::within(r.v() + 4, 3, 1e6) && r[3] > 0 && r[3] < 1e11) S.hit(r.v()); else S.refused++; break;
    default: break;
  }
  B.show<Online>().refused = S.refused;
}
// ---- the game's side of it (src/peersK.js, until the vehicles are flown and drawn here)
EX(prOf) ::game::Peers* prOf(Border* B) { return peersOf(*B); }
EX(prOut) double* prOut(::game::Peers* S) { return S->out; }
EX(prMine) double* prMine(::game::Peers* S) { return S->mine; }
EX(prRwy) double* prRwy(::game::Peers* S) { return S->rwy; }
EX(prTaken) ::game::Inbox* prTaken(::game::Peers* S) { return &S->taken; }
EX(prTake) int prTake(::game::Peers* S) { return S->take(); }
EX(prSample) int prSample(::game::Peers* S, double id, double now) { return S->sample(id, now); }
EX(prBroken) int prBroken(::game::Peers* S, double id) { ::game::Peer* q = S->of(id); return q ? q->nBroken : -1; } /* (-1: not heard of) */
EX(prBrokenAt) int prBrokenAt(::game::Peers* S, double id, int k) { ::game::Peer* q = S->of(id); return q && k >= 0 && k < q->nBroken ? q->broken[k] : -1; }
EX(prNear) int prNear(::game::Peers* S, double x, double z, double within, double y, double band, int below) { return S->near(x, z, within, y, band, below); }
EX(prRunway) int prRunway(::game::Peers* S, int n, double half, double top) { return S->runway(n, half, top); }
EX(prDue) int prDue(::game::Peers* S, double dt) { return S->due(dt); }
// what's in mine, to be sent; and a part of ours that broke, a building we hit
EX(prOwn) void prOwn(::game::Peers* S, Border* B, double now) { double d[::game::PR_STATE]; S->pack(now, d); B->send((i32)Online::Tell::own, 0, B->flight, d, ::game::PR_STATE, 0, 0, false); }
EX(prBroke) void prBroke(Border* B, int i) { B->tell(Online::Tell::broke, i); }
// (tests)
EX(prBldg) void prBldg(Border* B, double px, double py, double pz, double E, double dx, double dy, double dz, double s) { B->tell(Online::Tell::bldg, px, py, pz, E, dx, dy, dz, s); }
