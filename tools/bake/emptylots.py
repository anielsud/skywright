"""New York's empty lots: where nobody mows (#1032). Written into assets/real/nyc/cover.png as 3, "long grass" (kern/woods.h LONG), on ground that is green there already (1: yardgrass.py).

  <python> tools/bake/emptylots.py          (half a minute the first time. python: with numpy, PIL. After yardgrass.py, and before or after racetrack.py clear)

From: the city's lots (PLUTO, open data): those of land use 11, vacant land, with no building on them. Of each it gives the middle, the front and the depth, not its outline: a square as large as it is, a little smaller, is taken.
"""
import json, math, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shops
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); COVER = f'{REPO}/assets/real/nyc/cover.png'; N, X0, Z0, SIZE = 4096, -17000, -8500, 28000; LONG = 3
if __name__ == '__main__':
    Image.MAX_IMAGE_PIXELS = None; to = os.path.expanduser('~/.cache/skywright-real/nyc/lots'); os.makedirs(to, exist_ok=True)
    L = shops.table(to, 'vacant', 'data.cityofnewyork.us', '64uk-42ks', select='latitude,longitude,lotarea,numbldgs', where="landuse='11' AND latitude IS NOT NULL", order='bbl')
    A = np.asarray(Image.open(COVER)).copy(); A[A == LONG] = 1; px = SIZE / N; n = 0
    for q in L:
        if float(q.get('numbldgs') or 0) > 0: continue
        x, z = (v / 10 for v in shops.local(float(q['latitude']), float(q['longitude']))); half = .42 * math.sqrt(max(float(q.get('lotarea') or 0), 200) * .0929); half = min(half, 90)
        i0, i1, j0, j1 = (int(round(v)) for v in ((x - half - X0) / px, (x + half - X0) / px, (z - half - Z0) / px, (z + half - Z0) / px)); i1, j1 = max(i1, i0 + 1), max(j1, j0 + 1)
        if i0 < 0 or j0 < 0 or i1 > N or j1 > N: continue
        c = A[j0:j1, i0:i1]; c[c == 1] = LONG; n += 1
    Image.fromarray(A).save(COVER, optimize=True); print(f'{len(L)} vacant lots, {n} here; {int((A == LONG).sum())} cells of {px:.1f} m are long grass')
    D = (A == LONG).astype(int); from scipy import ndimage; d = ndimage.distance_transform_edt(D)
    for _ in range(4): k = np.unravel_index(d.argmax(), d.shape); print('a large one:', round(X0 + k[1] * px), round(Z0 + k[0] * px), round(d[k] * px)); d[max(0, k[0] - 60):k[0] + 60, max(0, k[1] - 60):k[1] + 60] = 0
