import json, math, sys, os, io, urllib.request, concurrent.futures as cf
import numpy as np
from PIL import Image
P = sys.argv[1]; j = json.load(open(P + '/sample.json'))
lat0, lon0, north = 40.7773, -73.8774, 32
th = math.radians(north); d = math.pi / 180; R = 6371008.8
def ll(x, z):
    zp = -z; c, s = math.cos(th), math.sin(th)
    E = c * x + s * zp; N = -s * x + c * zp
    return lat0 + N / (R * d), lon0 + E / (R * d * math.cos(lat0 * d))
def fetch(i, smp):
    fn = f'{P}/dem/{i}.npy'
    lat, lon = ll(smp['x'], smp['z']); dl = 25 / (R * d); dn = 25 / (R * d * math.cos(lat0 * d))
    bb = (lon - dn, lat - dl, lon + dn, lat + dl)
    if not os.path.exists(fn):
        url = ('https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox=%f,%f,%f,%f&bboxSR=4326&imageSR=4326&size=100,100&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image' % bb)
        for _ in range(3):
            try:
                b = urllib.request.urlopen(url, timeout=40).read(); a = np.array(Image.open(io.BytesIO(b)), dtype=np.float32); np.save(fn, a); break
            except Exception as e: err = e
        else: return i, None
    a = np.load(fn)
    def at(x, z):
        la, lo = ll(x, z); u = (lo - bb[0]) / (bb[2] - bb[0]) * 100 - 0.5; v = (bb[3] - la) / (bb[3] - bb[1]) * 100 - 0.5
        i0, j0 = int(math.floor(v)), int(math.floor(u)); fv, fu = v - i0, u - j0
        if not (0 <= i0 < 99 and 0 <= j0 < 99): return None
        q = a[i0:i0+2, j0:j0+2]
        if (q < -100).any(): return None
        return float(q[0,0]*(1-fv)*(1-fu) + q[0,1]*(1-fv)*fu + q[1,0]*fv*(1-fu) + q[1,1]*fv*fu)
    t = {}
    for k in ['C', 'Lf', 'Rt', 'paveL', 'paveR']:
        if smp.get(k): t[k] = at(smp[k]['x'], smp[k]['z'])
    return i, t
todo = [(i, s) for i, s in enumerate(j['samples']) if s['st'] not in ('tunnel', 'elevated')]
with cf.ThreadPoolExecutor(8) as ex:
    for i, t in ex.map(lambda a: fetch(*a), todo): j['samples'][i]['truth'] = t
json.dump(j, open(P + '/sample_t.json', 'w'))
print('done', sum(1 for s in j['samples'] if s.get('truth')))
