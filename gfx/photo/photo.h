/* A stored picture (.ktx2, made by gfx/photo/encode.cpp: XUASTC blocks, Basis Universal 2.1) opened, and its levels turned into
   the blocks a device samples: its own ASTC blocks unpacked, or BC7 / ETC2 made of them. Plain C++, no page and no GPU: the
   page runs it in a worker (photo.cpp, src/photoWorker.js), a native build can call it on a thread of its own. Which format:
   sg_picture_format (gfx/core/skygfx.h), asked with blockWidth and blockHeight. */
#pragma once
#include "../core/skygfx.h"
#include "transcoder/basisu_transcoder.h"

struct Photo {
    basist::ktx2_transcoder t;
    /* the file's bytes stay the caller's, there until the last level is made */
    bool open(const uint8_t* bytes, uint32_t n) {
        static const bool once = (basist::basisu_transcoder_init(), true); (void)once;
        return t.init(bytes, n) && t.is_xuastc_ldr() && t.is_srgb() && t.start_transcoding();
    }
    uint32_t width() const { return t.get_width(); }
    uint32_t height() const { return t.get_height(); }
    uint32_t levels() const { return t.get_levels() ? t.get_levels() : 1; }
    uint32_t layers() const { return t.get_layers() ? t.get_layers() : 1; } /* (of an array: the building walls', a layer a kind of wall) */
    uint32_t blockWidth() const { return t.get_block_width(); }
    uint32_t blockHeight() const { return t.get_block_height(); }
    /* the transcoder's name for an SG_TEX_*; false: not one this file can become */
    bool target(uint32_t format, basist::transcoder_texture_format& f) const {
        using F = basist::transcoder_texture_format; const uint32_t w = blockWidth(), h = blockHeight();
        switch (format) {
            case SG_TEX_SRGB_ASTC_6X6: f = F::cTFASTC_LDR_6x6_RGBA; return w == 6 && h == 6;
            case SG_TEX_SRGB_ASTC_8X8: f = F::cTFASTC_LDR_8x8_RGBA; return w == 8 && h == 8;
            case SG_TEX_SRGB_BC7: f = F::cTFBC7_RGBA; return true;
            case SG_TEX_SRGB_ETC2: f = F::cTFETC1_RGB; return true;
            case SG_TEX_SRGB8_A8: f = F::cTFRGBA32; return true; /* (plain pixels: what the page reads colours of) */
            default: return false;
        }
    }
    uint32_t blocks(uint32_t level, basist::transcoder_texture_format f) const {
        const uint32_t w = std::max(1u, width() >> level), h = std::max(1u, height() >> level); if (basist::basis_transcoder_format_is_uncompressed(f)) return w * h; /* (pixels, not blocks) */
        const uint32_t bw = basist::basis_get_block_width(f), bh = basist::basis_get_block_height(f);
        return ((w + bw - 1) / bw) * ((h + bh - 1) / bh);
    }
    uint32_t bytes(uint32_t level, uint32_t format) const {
        basist::transcoder_texture_format f; return level < levels() && target(format, f) ? blocks(level, f) * basist::basis_get_bytes_per_block_or_pixel(f) : 0;
    }
    bool make(uint32_t level, uint32_t format, uint8_t* out, uint32_t layer = 0) {
        basist::transcoder_texture_format f; return level < levels() && target(format, f) && t.transcode_image_level(level, layer, 0, out, blocks(level, f), f);
    }
};
