// Sound: what the page's audio plays (kern/heard.h, play.h). Its part of the border (../border.h; how to fill it in: src/link.js)
#define SOUND_SHOWS(X, R)
#define SOUND_TELLS(X, F)
#define SOUND_TAKES(X, R)
#define SOUND_HEARS(X, F)
SECTION(Sound, SOUND, 2, 0)
static void hear(Border& B, Sound::Hear what, const Rec& r) { switch (what) { default: break; } }
