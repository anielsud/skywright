// Input: held keys, the gamepad, tilt; presses; where the knobs are (kern/controls.h, to come). Its part of the border (../border.h; how to fill it in: src/link.js)
#define INPUT_SHOWS(X, R)
#define INPUT_TELLS(X, F)
#define INPUT_TAKES(X, R)
#define INPUT_HEARS(X, F)
SECTION(Input, INPUT, 1, 0)
static void hear(Border& B, Input::Hear what, const Rec& r) { switch (what) { default: break; } }
