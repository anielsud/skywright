// The game's place in the frame, for now a colour: red and green where the last touch was, blue the page's first number.
#include "frame.h"
#include "skygfx.h"
static float X = 0, Y = 0; static uint32_t events;
void gameMake(AAssetManager*) {}
void gameEvent(uint32_t, const uint8_t*, uint32_t) { events++; }
void gameFrame(const Frame& f) {
    for (int i = 0; i < f.nTouches; i++) if (f.touches[i].what < 3) { X = f.touches[i].x / float(f.w); Y = f.touches[i].y / float(f.h); }
    struct { SgRecordHeader r; SgClear c; } q{ { SG_OP_CLEAR, 0, sizeof(SgClear) }, { 0, 1, { X, Y, float(f.in[0]), 1 } } }; sg_tape((const uint8_t*)&q, sizeof q, 1); f.out[0] = f.t; f.out[1] = X; f.out[2] = Y;
}
std::string gameSays() { return "{\"events\":" + std::to_string(events) + "}"; }
