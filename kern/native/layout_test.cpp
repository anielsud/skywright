// The ground kernel built for this machine (arm64, as a phone's) against what the browser's build made of the same pieces
// (tools/test/native.js writes them): every array byte for byte. native/layout_test FILE...
#include "../layout.cpp"
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
static const int SIZE[80] = { 4, 4, 4, 4, 1, 0, 4, 4, 4, 4, 4, 8, 8, 0, 0, 0, 0, 0, 0, 0, 4, 4, 4, 4, 8, 4, 4, 4, 2, 0, 4, 4, 4, 2, 0, 0, 0, 0, 4, 0,
  4, 4, 4, 0, 0, 0, 2, 8, 4, 4, 4, 4, 4, 0, 2, 8, 4, 4, 4, 4, 4, 0, 2, 8, 4, 4, 2, 4, 4, 2, 4, 4, 2, 4, 4, 2, 4, 4, 2, 8 }; /* (a slot's number size, layoutK.js; 0: not read) */
int main(int argc, char** argv) {
  int bad = 0, arrays = 0; double ms = 0;
  for (int a = 1; a < argc; a++) {
    FILE* f = fopen(argv[a], "rb"); if (!f) return 2; fseek(f, 0, SEEK_END); const long n = ftell(f); rewind(f); u8* d = (u8*)malloc(n); if (fread(d, 1, n, f) != (size_t)n) return 2; fclose(f);
    u32 at, size; memcpy(&at, d, 4); memcpy(&size, d + 4, 4); static_assert(sizeof job == 576); u8* img = (u8*)halloc(size); memcpy(&job, d + 8, 576); memcpy(img, d + 584, size);
    double* A[] = { &job.rk, &job.rn, &job.r0, &job.rd, &job.rh, &job.su, &job.jx, &job.jg, &job.jp, &job.G, &job.eg, &job.PX, &job.PZ, &job.kinds, &job.E, &job.ks, &job.kf, &job.bis, &job.walls, &job.eW, &job.eE, &job.eS, &job.eN, &job.clR, &job.trig };
    for (double* p : A) if (*p) *p = (double)(uptr)(img + ((u32)*p - at));
    areset(); timespec t0, t1; clock_gettime(CLOCK_MONOTONIC, &t0); const int ok = layoutRun(); clock_gettime(CLOCK_MONOTONIC, &t1); ms += (t1.tv_sec - t0.tv_sec) * 1e3 + (t1.tv_nsec - t0.tv_nsec) / 1e6;
    const u8* w = d + 584 + size; if (!ok) { printf("%s: not made\n", argv[a]); bad++; }
    for (int s = 0; s < 80; s++) { u32 c; memcpy(&c, w, 4); w += 4; const u32 b = c * SIZE[s]; if (SIZE[s] && ok) { arrays += c > 0; if ((u32)OUT[s * 2 + 1] != c) { printf("%s: slot %d: %d, not %u\n", argv[a], s, (int)OUT[s * 2 + 1], c); bad++; } else if (c && memcmp((void*)OUT[s * 2], w, b)) { u32 k = 0; while (((u8*)OUT[s * 2])[k] == w[k]) k++; printf("%s: slot %d differs at %u of %u\n", argv[a], s, k / SIZE[s], c); bad++; } } w += b; }
    hfree(img); free(d);
  }
  printf("%d pieces, %d arrays, %d differ, %.2f ms a piece\n", argc - 1, arrays, bad, ms / (argc - 1)); return bad ? 1 : 0;
}
