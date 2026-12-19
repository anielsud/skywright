#!/usr/bin/env python3
"""Side-by-side of two screenshots from a page run, with the per-pixel difference (x4) as a third panel, plus the
same two numbers the page computes (mean absolute difference of the RGB mean, share of pixels over 8/255).

  python3 gfx/test/materials/tools/compare.py A.png B.png out.png [--crop x,y,w,h] [--scale 0.5]
"""
import argparse
from PIL import Image, ImageChops


def main(a):
    A, B = Image.open(a.a).convert('RGB'), Image.open(a.b).convert('RGB')
    if a.crop:
        x, y, w, h = map(int, a.crop.split(',')); A, B = A.crop((x, y, x + w, y + h)), B.crop((x, y, x + w, y + h))
    D = ImageChops.difference(A, B)
    px = list(D.getdata()); n = len(px)
    m = [sum(p) / 3 for p in px]
    print(f'meanAbs {sum(m) / n:.2f}  pctOver8 {100 * sum(1 for v in m if v > 8) / n:.2f}')
    D = D.point(lambda v: min(255, v * 4))
    w, h = A.size
    out = Image.new('RGB', (w * 3, h)); out.paste(A, (0, 0)); out.paste(B, (w, 0)); out.paste(D, (2 * w, 0))
    if a.scale != 1: out = out.resize((int(out.width * a.scale), int(out.height * a.scale)))
    out.save(a.out)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('a'); ap.add_argument('b'); ap.add_argument('out'); ap.add_argument('--crop'); ap.add_argument('--scale', type=float, default=0.5)
    main(ap.parse_args())
