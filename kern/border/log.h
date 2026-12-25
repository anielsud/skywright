// The log: flight summary, the last two minutes, frame times (kern/logbook.h, to come). Its part of the border (../border.h; how to fill it in: src/link.js)
#define LOG_SHOWS(X, R)
#define LOG_TELLS(X, F)
#define LOG_TAKES(X, R)
#define LOG_HEARS(X, F)
SECTION(Log, LOG, 5, 0)
static void hear(Border& B, Log::Hear what, const Rec& r) { switch (what) { default: break; } }
