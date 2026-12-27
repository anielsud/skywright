// The launch pad's stand, drawn with the flight's vehicle (kern/padStand.h says what stands there and where, and starts a launcher on it). In the World's place
#pragma once
extern "C" { const double* game_ogPad(Flying*, void* V); double game_ogArm(const Flying*); }
static struct { Figure* f = nullptr; double at[16]; } PAD_;
static void padUp(Flying* F, Figure* own) { const double* r = game_ogPad(F, const_cast<void*>(figBuilt(own))); if (!r) return; memcpy(PAD_.at, r, sizeof PAD_.at); if ((PAD_.f = figStand(r + 16))) { figPadStand(PAD_.f, PAD_.at, 0); figWith(own, PAD_.f); } }
static void padNow(const Flying* F) { if (PAD_.f) figPadStand(PAD_.f, PAD_.at, game_ogArm(F)); }
static void padDown(Figure* own) { if (!PAD_.f) return; figWithout(own, PAD_.f); figEnd(PAD_.f, nullptr); PAD_.f = nullptr; }
