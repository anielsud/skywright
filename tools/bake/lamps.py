"""New York's streets as their lamps light them, from far off: assets/real/nyc/lamps.bin.gz (kern/lamps.h, #948). Past a few kilometres the streets themselves are not drawn; at night the ground and the far blocks there are
lit by this picture. A pixel says how brightly its 16 m square shines, by how much of it is road, walk or bridge deck: so a wide road is a bright line and a lane a faint one.

  sh tools/bake/squares.sh assets/real/nyc/squares --looks W/looks.bin --decks         (half a minute: what lies on the ground; W: any folder. After the squares have been baked anew, both again)
  <python> tools/bake/lamps.py W/looks.bin                                             (python: with numpy)

  gzip of: "SKN1", x, z of its corner (i32, m), metres a pixel, across, down (u32); then its pixels, 0 .. 63, a byte each, row after row, each less the one before it (mod 256). In pieces of ROWS rows (tools/bake/pieces.mjs has how), each begun anew, after one of the head alone
"""
import gzip, os, struct, sys, zlib
import numpy as np
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); SIDE, M, OUT = 400, 16, f'{REPO}/assets/real/nyc/lamps.bin.gz'; K = SIDE // M; W, H, ROWS = 2560, 3712, 128 # (kern/lamps.h has the same)
b = np.fromfile(sys.argv[1], 'u1'); q = b[4:].reshape(int(b[:4].view('<i4')[0]), 40008); at = q[:, :8].copy().view('<i4')
lit = np.isin(q[:, 8:], (3, 5)).reshape(-1, K, 200 // K, K, 200 // K).mean((2, 4)) ** 1.7 # (what is all road shines out over what is half: the lines stay narrow)
a0, c0 = at.min(0); a1, c1 = at.max(0) + 1; w, h = (a1 - a0) * K, (c1 - c0) * K; A = np.zeros((h, w), 'u1')
for (a, c), v in zip(at.tolist(), np.round(lit * 63).astype('u1')): A[(c - c0) * K:(c - c0 + 1) * K, (a - a0) * K:(a - a0 + 1) * K] = v
if w > W or h > H: sys.exit(f'{w} x {h}: more than the {W} x {H} kern/lamps.h has room for')
A = np.pad(A, ((0, H - h), (0, W - w))); parts = [b'SKN1' + struct.pack('<iiIII', a0 * SIDE, c0 * SIDE, M, W, H)] + [np.diff(A[r:r + ROWS].ravel(), prepend=np.uint8(0)).astype('u1').tobytes() for r in range(0, H, ROWS)]
Z = [gzip.compress(p, 9, mtime=0) for p in parts]; n = len(Z); at = lambda k: len(Z[k]) + (n * 12 + 6 if k == 0 else 0); x = struct.pack('<H2sH', n * 12 + 4, b'SK', n * 12) + b''.join(struct.pack('<III', at(k), len(parts[k]), zlib.crc32(parts[k])) for k in range(n))
Z[0] = Z[0][:3] + bytes([Z[0][3] | 4]) + Z[0][4:10] + x + Z[0][10:]; z = b''.join(Z); assert gzip.decompress(z) == b''.join(parts); open(OUT, 'wb').write(z); print(f'{w} x {h}, {(A[:h, :w] > 0).mean():.0%} with any street, {len(z)} bytes')
if len(sys.argv) > 2: from PIL import Image; Image.fromarray(A * 4).save(sys.argv[2])
