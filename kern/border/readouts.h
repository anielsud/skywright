// Readouts: speed, height, lamps, the minimap (kern/readouts.h, to come). Its part of the border (../border.h; how to fill it in: src/link.js)
#define READOUTS_SHOWS(X, R)
#define READOUTS_TELLS(X, F)
#define READOUTS_TAKES(X, R)
#define READOUTS_HEARS(X, F)
SECTION(Readouts, READOUTS, 3, 100)
static void hear(Border& B, Readouts::Hear what, const Rec& r) { switch (what) { default: break; } }
