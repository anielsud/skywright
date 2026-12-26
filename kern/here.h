// What there is one of for each place. The game's module (game.cpp) is one, for as long as the page; a place entered (worldNew) has what the C++ keeps of it in one struct, its own heap
// in it (mem.h): the ground, what stands about, the streets' squares it reads, a flight's events and answers there, what its drawing has written. Left (worldEnd), all of the heap goes back
// at once. What outlives a place, the vehicles, the sound, the displays, the hangar, the squares and trees that stay in memory between visits, is the session's: made while NOWHERE is
// the place it is in, the one there always is, with no World in it. A call from the page is about one of them: it says which first, when that is another than the last (worldIn: src/worldK.js).
//   the rest of the module's variables are the session's own (its vehicles, the parts' facts, the paints' tables: their memory is asked for AtHome) or a call's scratch, which keeps nothing
#pragma once
namespace game { struct Laying; static inline Laying*& theLaying(); struct Making; struct Finer; }
struct OnePlace {
  Heap* mem; Heap own; // (mem: what is made while here: its own, or HOME)
  Ground ground; mapped::Map map; woods::Set woods; squares::Maps maps; squares::Coming coming; game::World world; game::Naturals naturals; game::Hits hits; game::Flown flown; game::vil::Made village; game::Pen pen; game::Held held; build::List<build::Pic> pictures; game::sites::Building site; game::airport::Airport air; game::Laying* laying; roadnet::Held roads; game::Making* making; game::Finer* finer; // (making: its World's build, place.h)
  constexpr OnePlace(Heap* m) : mem(m ? m : &own), own(), ground(), map(), woods(), maps(), coming(), world(), naturals(), hits(), flown(), village(), pen(), held(), pictures(), site(), air(), laying(0), roads(), making(0), finer(0) {}
};
static constinit OnePlace NOWHERE(&HOME), LANDS(0); static OnePlace* thePlace = &NOWHERE;
static inline Ground& theGround() { return thePlace->ground; }
static inline mapped::Map& mapped::theMap() { return thePlace->map; }
static inline woods::Set& woods::theWoods() { return thePlace->woods; }
static inline squares::Maps& squares::theMaps() { return thePlace->maps; }
static inline squares::Coming& squares::theComing() { return thePlace->coming; }
static inline roadnet::Held& roadnet::theNet() { return thePlace->roads; }
static inline build::List<build::Pic>& build::thePictures() { return thePlace->pictures; }
namespace game {
static OnePlace* placeNow() { return thePlace; }
static OnePlace* placeId(OnePlace* p) { return p == &NOWHERE ? 0 : p; } // (as the page knows it)
static void goTo(OnePlace* p) { thePlace = p; MEM = p->mem; }
static inline World& theWorld() { return thePlace->world; }
static inline Naturals& theNaturals() { return thePlace->naturals; }
static inline Hits& theHits() { return thePlace->hits; }
static inline Flown& theFlown() { return thePlace->flown; }
static inline Pen& thePen() { return thePlace->pen; }
static inline Held& theHeld() { return thePlace->held; }
static inline sites::Building& sites::theSite() { return thePlace->site; }
static inline airport::Airport& airport::theAir() { return thePlace->air; }
static inline Laying*& theLaying() { return thePlace->laying; }
static inline vil::Made& vil::theMade() { return thePlace->village; }
}
#ifdef __wasm__
inline void* operator new(__SIZE_TYPE__, void* p) noexcept { return p; }
#else
#include <new>
#endif
using game::goTo;
EX(worldIn) void worldIn(OnePlace* p) { goTo(p ? p : &NOWHERE); } // (0: none)
// a new one, nothing in it; 0: there are too many
EX(worldNew) OnePlace* worldNew() { u32 id = 1; while (id < MOST_HEAPS && WHOSE[id]) id++; if (id == MOST_HEAPS) return 0; AtHome s; OnePlace* p = new (halloc(sizeof(OnePlace))) OnePlace(0); p->own.id = id; WHOSE[id] = &p->own; return p; }
EX(worldEnd) void worldEnd(OnePlace* p) { if (thePlace == p) goTo(&NOWHERE); hWhole(p->own); WHOSE[p->own.id] = 0; hfree(p); }
// how many there are now (tests: none is left behind)
EX(worldCount) int worldCount() { int n = 0; for (u32 id = 1; id < MOST_HEAPS; id++) n += WHOSE[id] != 0; return n; }
// where the places' own data is (field.cpp, placeData.h): kept for the session, whichever World is built from it; with an arena of its own, for it is read while another's calls are in hand
static Heap* nature::landHeap() { if (!LANDS.own.id) { u32 id = 1; while (id < MOST_HEAPS && WHOSE[id]) id++; if (id == MOST_HEAPS) __builtin_trap(); LANDS.own.id = id; WHOSE[id] = &LANDS.own; } return &LANDS.own; }
// a World's own ground asks these of the land it lies on, past its grids (world.h NAT): h its Here (outer.h)
EX(hereIn) void hereIn(const nature::Here* h) { game::theNaturals() = {(uptr)h, [](uptr a, double x, double z) { return nature::hereOut((const nature::Here*)a, x, z); }, [](uptr a, double x, double z) { return nature::hereRaw((const nature::Here*)a, x, z); }, [](uptr a, double x, double z) { return nature::hereLand((const nature::Here*)a, x, z); }}; }
EX(landIn) OnePlace* landIn() { nature::landHeap(); return &LANDS; } // (as a place, for the page's calls)
// how the heap of one stands (0: the session's): pieces, their bytes, blocks in use, their bytes; where the first piece is (each: where the next is, then from 16 bytes on its blocks, up to one of none)
EX(worldUse) double* worldUse(const OnePlace* p) { static double o[5]; const Heap& h = p ? *p->mem : HOME; hCount(h, o); o[4] = (double)h.pieces; return o; }
