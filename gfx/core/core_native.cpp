/* What the core asks of its platform where there is no browser (skygfx.h, the hooks core_web.cpp answers on the web). Filament makes the
   context, on a thread of its own, so what a device can do is what every OpenGL ES 3.1 one the game runs on can. */
#include "skygfx.h"
extern "C" void sg_platform_caps(SgPlatformCaps* out) { *out = SgPlatformCaps{ SG_CAP_FLOAT_LINEAR | SG_CAP_COLOR_FLOAT | SG_CAP_ANISOTROPY, 4, 4, 16.0f }; }
