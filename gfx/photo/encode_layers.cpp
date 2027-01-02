/* The encoder of pictures in layers, as the near building walls' are (tools/bake/leanwalls.mjs runs it; built by gfx/build/06_photo.sh for this computer).
     layers_encode <texels> <key> <out.ktx2>     texels: i32 side, levels, layers, then a level after another, in it a layer after another: RGBA, sRGB
   Every level as it is given: none is made here. Blocks of 6 x 6. key: kept in the file ("from"). Says how big it is and how far off. */
#include "encoder/basisu_comp.h"
#include <cstdio>
#include <string>
#include <thread>
using namespace basisu;
int main(int argc, char** argv) {
    if (argc != 4) { fprintf(stderr, "layers_encode <texels> <key> <out.ktx2>\n"); return 2; }
    FILE* f = fopen(argv[1], "rb"); int32_t h[3]; if (!f || fread(h, 4, 3, f) != 3 || h[0] < 1 || h[1] < 1 || h[2] < 1) { fprintf(stderr, "%s: short\n", argv[1]); return 1; }
    basisu_encoder_init(); job_pool pool(std::min(6u, std::max(1u, std::thread::hardware_concurrency()))); basis_compressor_params p;
    p.set_format_mode(basist::basis_tex_format::cXUASTC_LDR_6x6); p.set_srgb_options(true); p.m_tex_type = basist::cBASISTexType2DArray; p.m_xuastc_ldr_effort_level = LAYERS_EFFORT; p.m_create_ktx2_file = true; p.m_pJob_pool = &pool; p.m_multithreading = true; p.m_status_output = false; p.m_compute_stats = false;
    p.m_source_mipmap_images.resize(h[2]);
    for (int k = 0; k < h[1]; k++) for (int l = 0; l < h[2]; l++) {
        const uint32_t s = std::max(1, h[0] >> k); image im(s, s); if (fread(im.get_ptr(), 4, size_t(s) * s, f) != size_t(s) * s) { fprintf(stderr, "%s: short\n", argv[1]); return 1; }
        if (k) p.m_source_mipmap_images[l].push_back(im); else p.m_source_images.push_back(im);
    }
    fclose(f);
    { basist::ktx2_transcoder::key_value kv; for (const char* c = "from"; ; c++) { kv.m_key.push_back(uint8_t(*c)); if (!*c) break; } for (const char* c = argv[2]; ; c++) { kv.m_value.push_back(uint8_t(*c)); if (!*c) break; } p.m_ktx2_key_values.push_back(kv); }
    basis_compressor C; if (!C.init(p) || C.process() != basis_compressor::cECSuccess) { fprintf(stderr, "%s: not encoded\n", argv[3]); return 1; }
    const auto& b = C.get_output_ktx2_file(); f = fopen(argv[3], "wb"); if (!f || fwrite(b.data(), 1, b.size(), f) != b.size()) { fprintf(stderr, "%s: not written\n", argv[3]); return 1; } fclose(f);
    printf("%s: %.2f MB\n", argv[3], b.size() / 1e6); return 0;
}
