// in: game.cpp (its namespace roadnet)
// The road network at a World's load (src/netK.js, kern/place.h): the baked file's columns, what is asked of all of it, the junctions' shapes, in a place of its own (here.h), which lasts as long as
// what reads its roads; and the roads into the ground's grids and the surface index: in the World's place, over the few of them those read (gather). What there is one of for each place: Held
#include "net.h"
#include "netJunc.h"
#include "netGrid.h"
#include "netOpen.h"
struct Held { Net n; iptr out[32]; Lay lay; Lanes lanes; JOut junc; Boxes boxes; Core core; Reach reach; NetFile file; const char* bad = ""; };
static inline Held& theNet();
static inline Net& nN() { return theNet().n; }
static inline iptr* nOut() { return theNet().out; }
static inline Lay& nLay() { return theNet().lay; }
static inline Lanes& nLanes() { return theNet().lanes; }
static inline JOut& nJunc() { return theNet().junc; }
static inline Boxes& nBoxes() { return theNet().boxes; }
static inline Core& nCore() { return theNet().core; }
static inline Reach& nReach() { return theNet().reach; }
static inline NetFile& nFile() { return theNet().file; }
static inline const char*& nBad() { return theNet().bad; }
