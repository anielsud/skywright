/* sg_native.h: what a native app asks of the core besides skygfx.h (core_native.cpp, native.inl). Not in the web's build. */
#ifndef SG_NATIVE_H
#define SG_NATIVE_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
/* Before sg_create: keep compiled programs in this file (shader_store.h), whatever build of the app made them: only another driver or another Filament
   begins it again. Null: none kept. */
void sg_native_shaders(const char* path);
/* Programs that are asked for before anything is drawn with them (MATERIAL_WARM) are made on Filament's own thread. While there are
   some still to come (making) and nobody can see the picture, call this in place of sg_frame: a picture drawn then would stand still until each program it needs is made (#1088) */
uint32_t sg_native_making(void);
void sg_native_turn(void);
/* out[0..6] since the last sg_create: programs linked from source, programs taken from their kept binary, programs in the file now, asked for and
   not there, 1 if the file was begun again, bytes cut off its end (a write that was killed), binary formats the driver has (0: it can keep none) */
void sg_native_shader_counts(uint32_t out[7]);
/* The window went away (null) or there's a new one: everything made stays. Returns once the old window isn't used any more.
   Its size is the caller's to tell by SG_OP_VIEWPORT, as on the web. The thread that called sg_create. */
void sg_native_finish(void); /* returns once all that was asked for is drawn: before the size of the window's buffers is changed (a frame still on its way would be drawn for the old one) */
void sg_native_smooth(uint32_t on); /* the next window with its edges smoothed (4 samples), or not */
int32_t sg_native_window(void* window, uint32_t width, uint32_t height);
/* The frame drawn next: when the refresh it was begun at was, and when it is to be on the screen at the earliest (0: as soon as it is done), ns of CLOCK_MONOTONIC */
void sg_native_show(int64_t refresh, int64_t show);
/* Frames that have reached the screen (or the GPU is done with: where Android tells no more) since the one called `after`, oldest first -> how many. ms after their own refresh; shown -1: not told */
struct SgShown { uint32_t frame, before; float done, shown; double at; }; /* (before: the picture drawn before it, which needn't be the number before: a turn the renderer passes over, being behind, takes a number too. 0: not known. at: ms, when it was shown) */
uint32_t sg_native_shown(uint32_t after, struct SgShown* out, uint32_t most);
/* The next frame drawn is the last of the window's buffers as big as they are: the ones after it are drawn in buffers of this size. Nothing waits. The viewport is the caller's to change, after that frame */
void sg_native_resize(void* window, uint32_t width, uint32_t height);
/* How many frames found their buffer another size than that (a driver that is a buffer ahead: then the window has to be taken again instead) */
uint32_t sg_native_misfits(void);
/* Called on the thread that draws with a picture that is about to go to the window (its display and surface, and its number: sg_native_ended was that once sg_frame had returned): what looks at pictures. Null: none */
void sg_native_swapping(void (*look)(void* display, void* surface, uint32_t number));
uint32_t sg_native_ended(void);
/* How many frames were ended with nothing drawn, and so kept from the window (sg_platform_empty) */
uint32_t sg_native_kept(void);
/* The graphics are gone for good (the chip or its driver was reset, and all that was sent with it): 1 the window said so, 2 the driver, 3 sg_native_lose, 0 they are fine. Nothing drawn after it shows, and Filament can't
   begin again on the context it has: the app starts anew (tools/native/app/Graphics.java). lose: for tests, the next picture finds them gone */
uint32_t sg_native_lost(void);
void sg_native_lose(void);
/* Samples a pixel the window has, when asked to smooth edges */
uint32_t sg_native_samples(void);
#ifdef __cplusplus
}
#endif
#endif
