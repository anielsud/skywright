#!/usr/bin/env python3
"""The same place, from the same camera, drawn by the rules for far off and by the rules for near by, side by side: whether what is far looks like what comes in its stead as one gets closer.

    python3 tools/test/nearfar.py OUT_DIR city 17.25,12           (New York's blocks, at these hours)
    python3 tools/test/nearfar.py OUT_DIR city 21 --only queens --weather rain --tier high

Prints the mean colours of both and far / near for each; OUT_DIR/sheet.png has all the pairs. To look at and tune by, not a check: it fails nothing.
A place: map, x, z, heading, how far off the camera is (m), its angle down, the field of view. The near picture's rules go by a point 300 m over the place (goto.py `eye`).
Not for trees: their programs choose by the camera itself."""
import argparse, json, math, os, subprocess
from PIL import Image, ImageDraw, ImageStat
PLACES = {
    'city': {'midtown': ('nyc', -6000, 7000, 50, 5000, 20, 9), 'queens': ('nyc', -500, 3500, 300, 5000, 20, 9), 'brooklyn': ('nyc', -3000, 13000, 30, 5000, 20, 9), 'harlem': ('nyc', -5500, 0, 200, 5000, 20, 9)},
}
HIDE = "(()=>{document.querySelectorAll('#flight-ui,#hud,#touch-ui').forEach(e=>e.style.visibility='hidden');return 1})()"
A = argparse.ArgumentParser(); A.add_argument('out'); A.add_argument('set', choices=PLACES); A.add_argument('hours'); A.add_argument('--weather', default='clear'); A.add_argument('--tier', default='medium'); A.add_argument('--only'); A.add_argument('--wait', default='14', help='s a picture: 40 on a busy machine, or the far trees are missing and it comes out too light'); A.add_argument('--at', help='a place of your own: map,x,z,heading,distance,down,fov'); a = A.parse_args()
P = {'here': (lambda v: (v[0], *map(float, v[1:])))(a.at.split(','))} if a.at else {k: v for k, v in PLACES[a.set].items() if not a.only or k in a.only.split(',')}
hours, names, HERE = [float(h) for h in a.hours.split(',')], list(P), os.path.dirname(os.path.abspath(__file__)); os.makedirs(a.out, exist_ok=True)
poses = {n: [] for n in names}
for n, (place, x, z, hd, D, down, fov) in P.items():
    r, e = math.radians(hd), math.radians(down); cx, cz = x - math.sin(r) * math.cos(e) * D, z + math.cos(r) * math.cos(e) * D
    for h in hours:
        for k, eye in (('far', [cx, cz, D * math.sin(e)]), ('near', [x, z, 300])):
            poses[n].append(dict(name=f'{n.replace(" ", "_")}_{h:g}_{k}', location=place, at=[x, z], dist=D, elev=down, heading=hd, fov=fov, eye=eye, time_of_day=h, weather=a.weather, tier=a.tier, noLift=True, eval=HIDE))
jobs = [] # (two browsers at once, no more: the machine is shared)
for i in (0, 1):
    q = [p for n in names[i::2] for p in poses[n]]
    if q: f = f'{a.out}/poses{i}.json'; json.dump(q, open(f, 'w')); jobs.append(subprocess.Popen(['python3', f'{HERE}/goto.py', f, '--out', a.out + '/', '--size', '900x600', '--wait', a.wait], stdout=open(f'{a.out}/log{i}.txt', 'w'), stderr=subprocess.STDOUT))
bad = [j.wait() for j in jobs]
W, H = 480, 320; sheet = Image.new('RGB', (len(hours) * 2 * W, len(P) * H)); d = ImageDraw.Draw(sheet); lum = lambda m: .2126 * m[0] + .7152 * m[1] + .0722 * m[2]
for j, n in enumerate(names):
    for i, h in enumerate(hours):
        m = []
        for k, s in enumerate(('far', 'near')):
            im = Image.open(f'{a.out}/{n.replace(" ", "_")}_{h:g}_{s}.png').convert('RGB'); w, t = im.size; m.append(ImageStat.Stat(im.crop((w // 6, t // 6, w * 5 // 6, t * 5 // 6))).mean)
            sheet.paste(im.resize((W, H)), ((i * 2 + k) * W, j * H)); d.text(((i * 2 + k) * W + 6, j * H + 4), f'{n} {h:g} {s}', fill='yellow')
        f, g = m; print(f'{n:12} {h:5g}  far {lum(f):5.1f} {[round(v) for v in f]}  near {lum(g):5.1f} {[round(v) for v in g]}  far/near {lum(f) / lum(g):.2f}')
sheet.save(f'{a.out}/sheet.png'); print(f'{a.out}/sheet.png')
