"""Authored peak shapes on a place's hi grid (#567): where the open elevation models are too smooth to hold a real summit.

Bora Bora's Mount Otemanu (727 m) and Pahia (661 m) are basalt towers: jungle slopes up to shoulders at ~450-520 m, then
walls sheer for 200-300 m to a narrow top (photos: Wikimedia Commons 'Mount Otemanu, Bora Bora - French Polynesia',
'Bora Bora' aerial). The only open models there (SRTM / Copernicus GLO-30, through AWS Terrarium) are 30 m and smoothed:
the right heights, but each summit a rounded dome ~150 m across its top 50 m. No finer open data covers the island
(IGN's Litto3D Polynésie is lidar of the coasts only).

The patch keeps every summit's height and position and reshapes only the massif above each peak's shoulder:
  1. above the shoulder h0, the height over it is remapped by 0.2 t + 0.8 t^p (t the share of the way from h0 to the
     top): the top narrows and the walls under it steepen, the shoulder flattens a little: the tower on its plinth of
     the photos;
  2. relief over the whole massif (above `base`) is sharpened by an unsharp mask (sigma in cells), so ridges and gullies
     read as rock, not pillows.
Both fade in by height and fade out by distance from the peaks, so the coast, its roads and the villages keep their ground.
Deterministic: same input, same bytes. The input is the hi grid before the patch (git: the commit before #567's), e.g.
  git show <rev>:assets/real/islands/hi.bin.gz > /tmp/hi0.bin.gz
  python3 tools/realworld/peaks.py islands /tmp/hi0.bin.gz assets/real/islands/hi.bin.gz
then re-bake the canopy (canopy.py islands) and its squares (tools/bake/SQUARES.md, the tag old-roads)."""
import os, sys, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bake import LOCS, read_heights, write_heights, to_local

# per place: peaks { name: (lat, lon, shoulder h0 m, power p, reach m) }, massif sharpening (base m, sigma cells, amount, reach m)
PEAKS = {
    'islands': dict(
        peaks={
            'Otemanu': (-16.500854, -151.734818, 470, 6.0, 600),
            'Pahia': (-16.500123, -151.740566, 520, 4.0, 400),
        },
        massif=dict(base=200, sigma=2.5, amount=0.8, reach=1800),
    ),
}

def blur(H, s):
    r = int(3 * s); k = np.exp(-0.5 * (np.arange(-r, r + 1) / s) ** 2); k /= k.sum()
    P = np.pad(H, r, mode='edge')
    P = np.apply_along_axis(lambda v: np.convolve(v, k, 'valid'), 1, P)
    return np.apply_along_axis(lambda v: np.convolve(v, k, 'valid'), 0, P)

def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def patch(loc, H):
    L, C = LOCS[loc], PEAKS[loc]; x0, z0, size = L['hi']; n = H.shape[0]; sp = size / (n - 1)
    X = x0 + np.arange(n) * sp; Z = z0 + np.arange(n) * sp; XX, ZZ = np.meshgrid(X, Z)
    out = H.astype(np.float64).copy(); near = np.zeros_like(out); tower = np.zeros_like(out)
    for name, (lat, lon, h0, p, reach) in C['peaks'].items():
        px, pz = to_local(L, lat, lon); d = np.hypot(XX - px, ZZ - pz)
        r, c = np.unravel_index(np.argmax(np.where(d < 120, H, -1e9)), H.shape); top = H[r, c]
        w = 1 - smooth(reach * 0.6, reach, d); near = np.maximum(near, 1 - smooth(C['massif']['reach'] * 0.7, C['massif']['reach'], d))
        t = np.clip((out - h0) / (top - h0), 0, 1); m = (out > h0) & (w > 0); tower = np.maximum(tower, w * smooth(h0 - 60, h0, out))
        f = 0.2 * t[m] + 0.8 * t[m] ** p; out[m] = out[m] + (h0 + (top - h0) * f - out[m]) * w[m] # (slope 0.2x at the shoulder, not 0: no terrace)
        print(f'  {name}: top {top:.1f} m at ({X[c]:.0f}, {Z[r]:.0f}), shoulder {h0}, p {p}')
    M = C['massif']; detail = out - blur(out, M['sigma'])
    k = M['amount'] * smooth(M['base'], M['base'] + 120, out) * near * (1 - tower) # (not on the towers: they keep their tops)
    out = out + detail * k
    return out.astype(np.float32)

def slopes(H, sp, land):
    gy, gx = np.gradient(H, sp); s = np.degrees(np.arctan(np.hypot(gx, gy)))
    return {t: round(float((s[land] > t).mean() * 100), 2) for t in (45, 55, 65, 75)}

def main():
    loc, src, dst = sys.argv[1:4]; L = LOCS[loc]; n = L['hiN']
    H = read_heights(src, n); P = patch(loc, H); sp = L['hi'][2] / (n - 1); land = H > 150
    print('  slope share > 45/55/65/75 deg above 150 m: before', slopes(H, sp, land), 'after', slopes(P, sp, land))
    print('  max change', float(np.abs(P - H).max()), 'm; cells changed', int((np.abs(P - H) > 0.07).sum()), '; max', float(H.max()), '->', float(P.max()))
    print('  ', dst, write_heights(dst, P))

if __name__ == '__main__':
    main()
