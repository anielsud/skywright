// Online play: the others' states in, our own out (kern/peers.h, to come). Its part of the border (../border.h; how to fill it in: src/link.js)
#define ONLINE_SHOWS(X, R)
#define ONLINE_TELLS(X, F)
#define ONLINE_TAKES(X, R)
#define ONLINE_HEARS(X, F)
SECTION(Online, ONLINE, 4, 0)
static void hear(Border& B, Online::Hear what, const Rec& r) { switch (what) { default: break; } }
