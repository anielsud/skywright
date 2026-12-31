// A frame's numbers of all that sounds, as they lie in the border's Sound section from `ear` on (border/sound.h): written by the mixer's rules (sound.h), read by what makes the sound (speaker.cpp).
#pragma once
struct SoundRow {
  enum { KINDS = 14, ENG = 52, CARS = 6, PLANES = 4, TRAINS = 2, VOICES = CARS + PLANES + 2 + TRAINS, VOICE = 15, WBEDS = 7, WBED = 4, BEDS = 22, WORLD = VOICES * VOICE + WBEDS * WBED };
  static constexpr float DEEP = 650; // (lp with the ears under water, Hz)
  float ear[9], lp, music, space, air[32], beds[BEDS * 2], eng[KINDS * ENG], shore[5], world[WORLD], near[4]; // (shore: where the nearest bit of it is, the low-pass of the air between, and how wide it's heard, 0 a point .. 1 all round; near: under a roof, between walls (0 .. 1 each), how far the walls to the left and right are, 0 none: enclosed.h)
};
