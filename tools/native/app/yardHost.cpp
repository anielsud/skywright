// What the hangar's session asks of the vehicle on its bench (kern/yard.h Ask): on the website src/hangar.js builds, moves and measures it. Here nothing is built yet, and that is what is answered: the design itself, what it
// amounts to and every change to it by a button are C++'s already and go on without; a part can't be touched, aimed at or put on another till the vehicle is built here (RAY, BOX, BOUNDS), and the camera doesn't frame it.
#include <stdint.h>
extern "C" int p_yard(int /* what */, uintptr_t /* at */) { return 0; }
