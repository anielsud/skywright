// A place's files in the app: what src/realworld.js and src/photos.js are on the page. C++ has the list, the order and the readers (kern/placeFiles.h); the store brings the bytes (store_app.cpp).
// Here: the photographs, opened from their stored form (gfx/photo/photo.h) on a thread of the load's own into the blocks this device samples and the plain pixels the C++ reads colours of.
#pragma once
#include <functional>
#include <memory>
#include <stdint.h>
#include <string>
#include <vector>
struct PlaceData;
struct PhotoBlocks { uint32_t size = 0, format = 0; std::vector<std::vector<uint8_t>> levels; }; // (format: SG_TEX_*, largest level first)
struct Place { std::string id; int tier = 0; PlaceData* data = nullptr; PhotoBlocks photo[2]; double at[2] = {}, ms = 0, photosMs = 0; std::string why; ~Place(); }; // (photo: the detailed square's, the coarse one's; why: what stopped it, "": it is in; ms: from the asking)
// tier: 0 Low .. 3 Ultra. share: 0..1 of its files are in. done: once, on the game's thread, not from within this call
void placeLoad(const std::string& id, int tier, std::function<void(double share)> share, std::function<void(std::unique_ptr<Place>)> done);
bool placeHas(uint32_t id); // a file the loader asks for that isn't fetched: the photographs' plain pictures, whose pixels come of the stored ones. True: answered
void placeFrame(); // once a frame: what has come since is taken in
