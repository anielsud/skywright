#!/usr/bin/env python3
"""Road parity (#642 roads): every markings form (road_low.mat MARKS_FORM a-d) against renderer A (the game's
programs) at every snapshot pose, road meshes only and the whole scene. Runs the page through run_page.py (serve.py
must be running on --port), then measures from the saved screenshots:
  meanAbs / pctOver8   the whole canvas (as the page computes them)
  road.meanAbs / road.pctOver8   only road pixels: where A's road-only frame is not the clear colour

  python3 gfx/test/materials/tools/road_parity.py [--forms a,b,c,d] [--port 8990]
"""
import argparse, json, os, re, subprocess, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
RES = os.path.join(HERE, '..', 'results')


def run(query, port):
    out = subprocess.run([sys.executable, os.path.join(HERE, 'run_page.py'), '--port', str(port), '--query', query, '--timeout', '300'], capture_output=True, text=True).stdout
    m = re.search(r'^(\S+\.json)$', out, re.M)
    if not m: sys.exit(f'page run failed ({query}):\n{out}')
    return json.load(open(os.path.join(RES, m.group(1))))


def img(f): return np.asarray(Image.open(os.path.join(RES, f)).convert('RGB')).astype(np.float64)


def stats(a, b, mask=None):
    d = np.abs(a - b).mean(2)
    if mask is not None: d = d[mask]
    return {'meanAbs': round(float(d.mean()), 3), 'pctOver8': round(100 * float((d > 8).mean()), 3), 'pixels': int(d.size)}


def main(a):
    out = {}
    for f in a.forms.split(','):
        for layer in ('roads', 'all'):
            r = run(f'runs=A,B&roads={f}' + ('&layer=roads' if layer == 'roads' else ''), a.port)
            for pose in sorted({x['pose'] for x in r['runs']}):
                A = next(x for x in r['runs'] if x['pose'] == pose and x['label'] == 'A1'); B = next(x for x in r['runs'] if x['pose'] == pose and x['label'] == 'B1')
                out.setdefault(pose, {}).setdefault(f, {})[layer] = {'A': A['screenshotFile'], 'B': B['screenshotFile'], 'whole': stats(img(A['screenshotFile']), img(B['screenshotFile']))}
    for pose, P in out.items():
        for f, L in P.items():
            mA = img(L["roads"]["A"])
            # road pixels: A's road-only frame not the clear colour (the most common colour of its top row is the clear)
            top = mA[0].reshape(-1, 3); vals, cnt = np.unique(top, axis=0, return_counts=True); clear = vals[cnt.argmax()]
            mask = np.abs(mA - clear).sum(2) > 6
            L['roadPixelShare'] = round(float(mask.mean()), 3)
            for layer in ('roads', 'all'):
                L[layer]['road'] = stats(img(L[layer]['A']), img(L[layer]['B']), mask)
            print(f"{pose:9s} form {f}: road pixels {100 * L['roadPixelShare']:.1f}% | roads only: whole {L['roads']['whole']}, road px {L['roads']['road']} | whole scene: whole {L['all']['whole']}, road px {L['all']['road']}")
    json.dump(out, open(os.path.join(RES, 'road_parity.json'), 'w'), indent=1)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--forms', default='a,b,c,d'); ap.add_argument('--port', type=int, default=8990)
    main(ap.parse_args())
