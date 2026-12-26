// The run of the game: what the page needs to show the right screen from nothing (kern/run.h, to come). Its part of the border (../border.h; how to fill it in: src/link.js)
#define RUN_SHOWS(X, R)
#define RUN_TELLS(X, F)
#define RUN_TAKES(X, R)
#define RUN_HEARS(X, F)
SECTION(Run, RUN, 0, 0)
static void hear(Border& B, Run::Hear what, const Rec& r) { switch (what) { default: break; } }
