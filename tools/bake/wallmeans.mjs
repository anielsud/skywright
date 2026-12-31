// What the walls' cells look like from afar, of the near walls' own layers (kern/atlas.cpp lean): the mean colour of what the building's tint leaves as it is, and of what it tints. farcity.mjs
// MEANS has them for the far city's walls: print them again when assets/walls changes, and bake that file again.
//   node --import ./tools/test/node/setup.mjs tools/bake/wallmeans.mjs
import { execFileSync } from 'node:child_process';
import { bakeWalls } from '../../src/gfx/walls.js';
import { C, NCELL } from '../../src/facades.js';
const raw = (n) => new Uint8Array(execFileSync('python3', ['-c', `import sys; from PIL import Image, ImageOps; sys.stdout.buffer.write(ImageOps.flip(Image.open('assets/walls/medium-${n}.webp').convert('RGBA')).tobytes())`], { maxBuffer: 1 << 26 })); // (its bottom row first)
const map = raw('colour'), { lean, n } = bakeWalls({ px: Math.sqrt(map.length / 4 / NCELL), map, data: raw('masks'), nrm: raw('relief') }), N = n * n, lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
for (const k of ['APT', 'GLASS', 'METAL', 'BRICK', 'CONCRETE', 'GARAGE', 'BRICK_WIN', 'CLAP_WIN', 'WIN_TALL', 'LIME_WIN', 'BROWN_WIN', 'WHITE_WIN', 'POST_WIN', 'IRON_WIN', 'LOFT_WIN', 'RIBBON', 'SLEEK', 'BRONZE', 'SLAB']) {
  const s = [0, 0, 0, 0, 0, 0]; for (let q = 0, o = C[k] * N * 4; q < N; q++, o += 4) { const w = Math.max(0, (2 * lean[o + 3]) / 255 - 1); for (let c = 0; c < 3; c++) { const v = lin(lean[o + c] / 255) / N; s[c] += v * (1 - w); s[3 + c] += v * w; } }
  console.log(`${k}: [${s.map((v) => +v.toFixed(3)).join(', ')}],`);
}
