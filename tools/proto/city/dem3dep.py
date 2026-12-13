#!/usr/bin/env python3
"""Stage 0 for the ground check outside the game's hi square: raw USGS 3DEP tiles, the same product and tiling the game's
ground was built from (tools/realworld/demground.py: the National Map 3DEPElevation ImageServer exportImage, 0.02 x 0.025 deg
tiles at 0.00002 deg, bilinear, F32), so that NOAA 2017 can be compared with an independent survey there too.

Tiles already in the main checkout's cache (~/Development/skywright/.cache/dem/nyc/tiles, read-only here) are reused; the
missing ones over the city's land outside the hi square's core (hi shrunk 200 m; land + 60 m) are fetched one at a time
(generic User-Agent, retries with backoff) into the city cache as dem3dep/<a>_<b>.npz (h int16 cm, -32768 = none; the same
1000 x 1250 pixel layout). ground_grids.sample3 reads both.

    <venv python> -I dem3dep.py plan | fetch
"""
import io, json, os, subprocess, sys, time
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent / 'surface'))
import city  # noqa: E402

OUT = city.ROOT / 'dem3dep'
DLAT, DLON, RES = 0.02, 0.025, 0.00002
UA = 'Mozilla/5.0 (compatible; geodata-fetch/1.0)'
URL = ('https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox={b0},{a0},{b1},{a1}'
       '&bboxSR=4326&imageSR=4326&size={w},{h}&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image')


def region():
    import shapely
    import ground_grids as GG
    core = shapely.box(GG.X0 + 200, GG.Z0 + 200, GG.X0 + GG.SIZE - 200, GG.Z0 + GG.SIZE - 200)
    return city.scope(False).buffer(60).difference(core.buffer(-60))


def wanted():
    import shapely
    import ground_grids as GG
    land = region(); b = land.bounds
    X, Z = np.meshgrid(np.arange(b[0], b[2], 50.0), np.arange(b[1], b[3], 50.0)); m = shapely.contains_xy(land, X, Z)
    la, lo = GG.to_latlon(X[m], Z[m])
    ks = sorted(set(zip(np.floor(la / DLAT).astype(int).tolist(), np.floor(lo / DLON).astype(int).tolist())))
    have = {tuple(map(int, p[:-4].split('_'))) for p in os.listdir(GG.TILES3) if p.endswith('.f32')}
    return ks, [k for k in ks if k not in have], land


def fetch():
    import tifffile
    sys.path.insert(0, str(HERE)); import fetch_city as FC
    ks, need, land = wanted(); OUT.mkdir(parents=True, exist_ok=True); t0 = time.time(); nb = 0
    print(f'{len(ks)} tiles over the region ({land.area / 1e6:.1f} km2), {len(ks) - len(need)} in the main cache, {len(need)} to fetch', flush=True)
    h, w = int(round(DLAT / RES)), int(round(DLON / RES))
    for q, k in enumerate(need):
        p = OUT / f'{k[0]}_{k[1]}.npz'
        if p.exists(): continue
        a0, b0 = k[0] * DLAT, k[1] * DLON
        url = URL.format(b0=f'{b0:.6f}', a0=f'{a0:.6f}', b1=f'{b0 + DLON:.6f}', a1=f'{a0 + DLAT:.6f}', w=w, h=h)
        for t in range(6):
            try:
                r = subprocess.run(['curl', '-sSf', '-m', '300', '--connect-timeout', '30', '-A', UA, url], capture_output=True)
                if r.returncode: raise RuntimeError(f'curl {r.returncode} {r.stderr[:150]!r}')
                a = tifffile.imread(io.BytesIO(r.stdout)).astype(np.float32)
                if a.shape != (h, w): raise ValueError(f'shape {a.shape}')
                a[a < -100] = np.nan; nb += len(r.stdout)
                FC.save_npz(p, h=np.where(np.isfinite(a), np.clip(np.round(a * 100), -32767, 32767), -32768).astype(np.int16)); break
            except Exception as e:  # noqa: BLE001
                print(f'  tile {k}: {e}; retry {t + 1}', flush=True); time.sleep(min(120, 5 * 2 ** t))
        else: raise RuntimeError(f'tile {k} failed')
        print(f'PROGRESS 3dep {q + 1}/{len(need)} {k} {nb / 1e6:.0f} MB {time.time() - t0:.0f}s', flush=True)
    FC.man_update('dem3dep', dict(source='USGS 3DEP via the National Map 3DEPElevation ImageServer exportImage (as tools/realworld/demground.py)', url_template=URL,
                                  tiling='0.02 x 0.025 deg, 0.00002 deg pixels (1000 x 1250), bilinear', region='city land + 60 m outside the hi square core (hi - 200 m)',
                                  tiles_region=len(ks), tiles_from_main_cache=len(ks) - len(need), tiles_fetched=len(need), bytes_downloaded_this_run=nb,
                                  storage='dem3dep/<a>_<b>.npz h int16 cm (-32768 none)', bytes_stored=FC.du(OUT),
                                  fetched_at=time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), complete=all((OUT / f'{a}_{b}.npz').exists() for a, b in need)))
    print('done', FC.du(OUT) / 1e6, 'MB stored')


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'plan'
    if cmd == 'plan':
        ks, need, land = wanted(); print(len(ks), 'tiles', len(need), 'to fetch, about', len(need) * 5, 'MB download')
    else: fetch()
