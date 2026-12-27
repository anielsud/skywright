/* sg_platform.h: internal glue from a platform layer (core_web.cpp on the web; a native shell later) into the core.
   Not part of the game's interface (skygfx.h) and not exported to JS: the game sees the results as events
   (SG_EV_CONTEXT) and stats (SgStats.programs, contextLost). */
#ifndef SG_PLATFORM_H
#define SG_PLATFORM_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* The platform saw the GL context lost (1) or restored (0). While lost, sg_frame applies packets and runs
   Filament's command stream but does not begin frames. */
void sg_platform_context(int lost);
/* A counter of GL programs linked since the context was made (the core has no other way to see them). */
void sg_platform_program_counter(uint32_t (*fn)(void));
/* A GPU timer the platform owns (WebGL: EXT_disjoint_timer_query_webgl2, which Filament's GL backend does not
   detect on the web). begin() returns 0 if there is no timer; lastMs() is the newest finished frame's GPU time,
   -1 if none yet. The core brackets each frame's GL work (render + execute) with begin/end. */
void sg_platform_gpu_timer(int (*begin)(void), void (*end)(void), float (*lastMs)(void));

#ifndef __EMSCRIPTEN__
/* The core has ended a frame of Filament's: one more picture is on its way to the window */
void sg_platform_ended(void);
/* The core is about to end a frame it drew nothing in (frame_policy.inl): it must not go to the window. Told before
   Filament's endFrame, which hands the swap to the thread that draws */
void sg_platform_empty(void);
#endif

#ifdef __cplusplus
}
#endif
#endif
