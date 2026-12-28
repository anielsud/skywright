// The way out to whoever has the network and the workers (the page: src/groundDoor.js; the app: its own). What streams the ground (squareRun.h) says through one call
// what has come of it to those that listen.
//   who    which of them asks: the number it was opened with
//   what   each has a list of its own (DS_*), in the order of its page's side
// The page may call back in here while it is asked: the arena of what was running is set aside for it (world.h Aside), and what was running looks again at whatever it kept in a variable.
#pragma once
#include "world.h"
#include "queue.h"
#include "jobKinds.h"
#ifdef __wasm__
IMPORT(door) double p_door(int who, int what, double a, double b, double c, double d);
#else
extern "C" double p_door(int, int, double, double, double, double) __attribute__((weak));
double p_door(int, int, double, double, double, double) { return 0; }
#endif
namespace game {
static double door(int who, int what, double a = 0, double b = 0, double c = 0, double d = 0) { Aside s; return p_door(who, what, a, b, c, d); }
// a job's bytes, put together as jobsK.js block() has them: a pair { where, how many } a slot, then each at a multiple of 16
struct Parcel {
  u8* b; int at; void open(int slots, int bytes) { at = (slots * 8 + 15) & ~15; const int all = at + bytes + slots * 16; b = (u8*)aalloc(all); memset(b, 0, all); }
  template <class T> T* put(int slot, const T* v, int n) { if (!n) return 0; i32* h = (i32*)b + slot * 2; h[0] = at; h[1] = n; T* o = (T*)(b + at); if (v) memcpy(o, v, n * sizeof(T)); at = (at + n * (int)sizeof(T) + 15) & ~15; return o; }
};
}
