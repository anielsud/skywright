#!/usr/bin/env python3
"""Compose a contact sheet from ground_sheet.py's panels (needs Pillow, which the city venv lacks: run with the system python3).

    python3 ground_sheet_draw.py ~/.cache/skywright-real/nyc/planimetric/city/ground/sheets/NAME.npz [cols]
One row per cluster: NOAA | game | checked (or raw 3DEP), then the record. Legend at the top.
"""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont


def font(sz):
    for p in ('/System/Library/Fonts/SFNS.ttf', '/System/Library/Fonts/Helvetica.ttc', '/Library/Fonts/Arial.ttf'):
        try: return ImageFont.truetype(p, sz)
        except Exception: pass
    return ImageFont.load_default()


def main(p, cols=2, per=16):
    d = np.load(p); IMG = d['img']; CAPS = json.loads(bytes(d['caps']).decode())
    pages = [(IMG[a:a + per], CAPS[a:a + per]) for a in range(0, len(CAPS), per)]
    for q, (img, caps) in enumerate(pages, 1): page(p, img, caps, cols, f'_p{q}' if len(pages) > 1 else '', f' (page {q}/{len(pages)})' if len(pages) > 1 else '')


def page(p, img, caps, cols, suf, ptxt):
    n, _, H, W, _ = img.shape; TXT = 330; cw = 3 * W + 8 + TXT; rh = H + 10; rows = (n + cols - 1) // cols; top = 46
    sheet = Image.new('RGB', (cols * cw + 10, top + rows * rh + 10), (18, 18, 17)); dr = ImageDraw.Draw(sheet)
    f1, f2, f3 = font(13), font(11), font(10)
    leg = [((235, 235, 235), 'building'), ((40, 230, 240), 'transport structure'), ((255, 150, 30), 'railroad structure'), ((230, 60, 200), 'retaining wall'),
           ((60, 110, 255), 'OSM bridge'), ((150, 100, 60), 'OSM surface rail'), ((255, 230, 0), '> 2 m cells')]
    x = 10
    dr.text((10, 6), f'{Path(p).stem}{ptxt}: NOAA 2017 | game ground today | {caps[0]["third"] if caps else ""}  (same colour ramp per row: lo..hi m)', fill=(240, 239, 236), font=f1)
    for col, t in leg:
        dr.rectangle([x, 26, x + 12, 36], fill=col); dr.text((x + 16, 24), t, fill=(195, 194, 183), font=f2); x += 26 + int(dr.textlength(t, font=f2))
    for k, c in enumerate(caps):
        r, q = divmod(k, cols); ox, oy = 10 + q * cw, top + r * rh
        for j in range(3): sheet.paste(Image.fromarray(img[k, j]), (ox + j * (W + 4), oy))
        tx = ox + 3 * W + 14; y = oy
        dr.text((tx, y), f"#{c['id']}  {c['label']}", fill=(240, 239, 236), font=f1); y += 17
        if c['sub']: dr.text((tx, y), f"({c['sub']})", fill=(195, 194, 183), font=f2); y += 14
        for line in (f"{c['boro']}  x {c['x']:.0f}  z {c['z']:.0f}  {c['area']} m2  view {c['S']} m",
                     f"d = N - G mean {c['d']:+.1f}, extreme {c['dext']:+.1f} m; u_N {c['uN'] if c['uN'] is not None else '–'}, u_T {c['uT'] if c['uT'] is not None else '–'}",
                     f"ramp {c['lo']} .. {c['hi']} m"):
            dr.text((tx, y), line, fill=(195, 194, 183), font=f2); y += 14
        for w in c['why']:
            words, line = w.split(' '), ''
            for wd in words:
                if dr.textlength(line + ' ' + wd, font=f3) > TXT - 10: dr.text((tx, y), line, fill=(138, 137, 127), font=f3); y += 12; line = wd
                else: line = (line + ' ' + wd).strip()
            dr.text((tx, y), line, fill=(138, 137, 127), font=f3); y += 12
            if y > oy + H - 12: break
    out = Path(p).with_name(Path(p).stem + suf + '.png'); sheet.save(out); print(out)


if __name__ == '__main__':
    main(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 2)
