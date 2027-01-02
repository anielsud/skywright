/* photo.h for the page's worker (src/photoWorker.js): vendor/gfx/photo.wasm, built by gfx/build/06_photo.sh. One picture at a time. */
#include "photo.h"
#include <cstdlib>
#include <new>
static Photo* P = nullptr;
extern "C" {
uint8_t* photo_room(uint32_t n) { return static_cast<uint8_t*>(malloc(n)); }
void photo_free(uint8_t* p) { free(p); }
int photo_open(const uint8_t* bytes, uint32_t n) { delete P; P = new Photo(); return P->open(bytes, n) ? 1 : 0; }
uint32_t photo_width() { return P->width(); }
uint32_t photo_height() { return P->height(); }
uint32_t photo_levels() { return P->levels(); }
uint32_t photo_layers() { return P->layers(); }
uint32_t photo_block_width() { return P->blockWidth(); }
uint32_t photo_block_height() { return P->blockHeight(); }
uint32_t photo_bytes(uint32_t level, uint32_t format) { return P->bytes(level, format); }
int photo_make(uint32_t level, uint32_t format, uint8_t* out, uint32_t layer) { return P->make(level, format, out, layer) ? 1 : 0; }
}
