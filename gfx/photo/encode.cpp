/* The stored pictures' encoder (tools/bake/photos.py runs it; built by gfx/build/06_photo.sh for this computer).
     photo_encode <picture> <size> <block> <smallest> <key> <out>     picture: size x size texels, 3 bytes each (sRGB), rows top first
   Files <out>-8k.ktx2, -4k ...: one of each size from <size> down to <smallest>, a level each, the smallest with all the levels under it: a
   tier that starts lower reads no more than it draws. Levels: each the mean of 2 x 2 texels of the one above, in linear light, as
   the GPU makes them of an sRGB texture (glGenerateMipmap); nothing moved, turned over or cut. key: kept in each file ("from"). */
#include "encoder/basisu_comp.h"
#include <cmath>
#include <cstdio>
#include <string>
#include <thread>
using namespace basisu;
static float LIN[256];
static uint8_t srgb(float v) { v = v <= 0.0031308f ? v * 12.92f : 1.055f * powf(v, 1 / 2.4f) - 0.055f; return uint8_t(std::min(255.f, std::max(0.f, v * 255.f + 0.5f))); }
/* the next level, from linear values so that rounding doesn't add up */
static std::vector<float> half(const std::vector<float>& a, uint32_t n) {
    const uint32_t m = n / 2; std::vector<float> b(size_t(m) * m * 3);
    for (uint32_t y = 0; y < m; y++) for (uint32_t x = 0; x < m; x++) for (int c = 0; c < 3; c++) {
        const size_t p = (size_t(2 * y) * n + 2 * x) * 3 + c; b[(size_t(y) * m + x) * 3 + c] = (a[p] + a[p + 3] + a[p + n * 3] + a[p + n * 3 + 3]) * 0.25f;
    }
    return b;
}
int main(int argc, char** argv) {
    if (argc != 7) { fprintf(stderr, "photo_encode <picture> <size> <block> <smallest> <key> <out>\n"); return 2; }
    const uint32_t n = atoi(argv[2]), block = atoi(argv[3]), smallest = atoi(argv[4]); const std::string key = argv[5], out = argv[6];
    if ((block != 6 && block != 8) || !n || (n & (n - 1)) || smallest > n) { fprintf(stderr, "a size that is a power of two, and blocks of 6 or 8\n"); return 2; }
    std::vector<uint8_t> px(size_t(n) * n * 3); FILE* f = fopen(argv[1], "rb"); if (!f || fread(px.data(), 1, px.size(), f) != px.size()) { fprintf(stderr, "%s: short\n", argv[1]); return 1; } fclose(f);
    for (int i = 0; i < 256; i++) { const float v = i / 255.f; LIN[i] = v <= 0.04045f ? v / 12.92f : powf((v + 0.055f) / 1.055f, 2.4f); }
    basisu_encoder_init(); std::vector<image> L; std::vector<float> lin;
    for (uint32_t s = n; s; s /= 2) {
        image im(s, s);
        if (s == n) for (size_t i = 0; i < size_t(n) * n; i++) im.get_ptr()[i].set(px[i * 3], px[i * 3 + 1], px[i * 3 + 2], 255);
        else { if (s == n / 2) { lin.resize(px.size()); for (size_t i = 0; i < px.size(); i++) lin[i] = LIN[px[i]]; } lin = half(lin, s * 2); for (size_t i = 0; i < size_t(s) * s; i++) im.get_ptr()[i].set(srgb(lin[i * 3]), srgb(lin[i * 3 + 1]), srgb(lin[i * 3 + 2]), 255); }
        L.push_back(std::move(im));
    }
    const uint32_t threads = std::min(6u, std::max(1u, std::thread::hardware_concurrency()));
    for (uint32_t s = n, k = 0; s >= smallest; s /= 2, k++) {
        job_pool pool(threads); basis_compressor_params p;
        p.set_format_mode(block == 6 ? basist::basis_tex_format::cXUASTC_LDR_6x6 : basist::basis_tex_format::cXUASTC_LDR_8x8); p.set_srgb_options(true);
        p.m_xuastc_ldr_effort_level = PHOTO_EFFORT; p.m_create_ktx2_file = true; p.m_pJob_pool = &pool; p.m_multithreading = true; p.m_status_output = false; p.m_compute_stats = false;
        p.m_source_images.push_back(L[k]);
        if (s == smallest) { p.m_source_mipmap_images.resize(1); for (size_t q = k + 1; q < L.size(); q++) p.m_source_mipmap_images[0].push_back(L[q]); }
        { basist::ktx2_transcoder::key_value kv; const char* name = "from"; for (const char* c = name; ; c++) { kv.m_key.push_back(uint8_t(*c)); if (!*c) break; } for (char c : key) kv.m_value.push_back(uint8_t(c)); kv.m_value.push_back(0); p.m_ktx2_key_values.push_back(kv); }
        basis_compressor C; if (!C.init(p) || C.process() != basis_compressor::cECSuccess) { fprintf(stderr, "%s: %u not encoded\n", out.c_str(), s); return 1; }
        const auto& b = C.get_output_ktx2_file(); const std::string to = out + "-" + std::to_string(s / 1024) + "k.ktx2";
        f = fopen(to.c_str(), "wb"); if (!f || fwrite(b.data(), 1, b.size(), f) != b.size()) { fprintf(stderr, "%s: not written\n", to.c_str()); return 1; } fclose(f);
        printf("%s: %.2f MB\n", to.c_str(), b.size() / 1e6); fflush(stdout);
    }
    return 0;
}
