// Sound: what the page's audio plays. All of it is worked out by kern/sound.h (the mixer); what makes the samples of it is kern/speaker.cpp (the page's: src/audio.js). Its part of the border (../border.h; how to fill it in: src/link.js)
//   shown: of: which flight these are of; step: which frame's; hush: the last silence the page called, as these were worked out; the rest, from ear on: a SoundRow (kern/soundRow.h), what sounds and how (kern/sound.h; NaN: leave it)
//   told: one-shots and what an engine's start and stop do, each with the flight it's of first (-1: whichever's on)
//   given: has: which clips have loaded, a bit each (24 a word); on: there is sound (the page's audio is made); calls: the voice in the cockpit is wanted (Settings); hush: how often the page has silenced all
#define SOUND_SHOWS(X, R) X(of) X(step) X(hush) R(ear, 9) X(lp) X(music) X(space) R(air, 32) R(beds, 44) R(eng, 728) R(shore, 5) R(world, 238) R(near, 4)
#define SOUND_TELLS(X, F) X(shot) X(burst) X(tone) X(sweep) X(place) X(building) X(duck) X(say) X(ui) X(start) X(stop) X(boom) X(far)
#define SOUND_TAKES(X, R) R(has, 10) X(on) X(calls) X(hush)
#define SOUND_HEARS(X, F)
SECTION(Sound, SOUND, 2, 0)
static void hear(Border& B, Sound::Hear what, const Rec& r) { switch (what) { default: break; } }
