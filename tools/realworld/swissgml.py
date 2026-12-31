#!/usr/bin/env python3
"""A Swiss place's houses out of the survey's own files (swissBUILDINGS3D 3.0, CityGML, a zip a sheet, kept in ~/.cache/skywright-real/<id>/buildings3d/gml_*.zip): each one's roofs, walls and floors as
polygons in the place's metres, for swisshomes.py.

  python3 tools/realworld/swissgml.py lauterbrunnen HOMES.pkl"""
import glob, json, os, pickle, re, sys, zipfile, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from swissheights import lv95_to_wgs, to_local
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
def rings(M, b, kind):
    o = []
    for s in re.findall(rf'<bldg:{kind} .*?</bldg:{kind}>', b, re.S):
        for q in re.findall(r'<gml:exterior>.*?<gml:posList[^>]*>([^<]+)<', s, re.S): p = np.array(q.split(), float).reshape(-1, 3); x, z = to_local(M, *lv95_to_wgs(p[:, 0], p[:, 1])); o.append(np.stack([x, p[:, 2], z], 1)[:-1])
    return o
def main():
    id_, to = sys.argv[1:3]; M = json.load(open(f'{ROOT}/assets/real/{id_}/meta.json')); O = []
    for f in sorted(glob.glob(os.path.expanduser(f'~/.cache/skywright-real/{id_}/buildings3d/gml_*.zip'))):
        z = zipfile.ZipFile(f); t = z.read(z.namelist()[0]).decode()
        for b in re.split(r'<(?:\w+:)?cityObjectMember>', t)[1:]:
            a = lambda n: (re.search(rf'name="{n}">\s*<gen:value>([^<]*)', b) or [0, ''])[1]
            O.append(dict(kind=a('OBJEKTART'), egid=a('EGID'), ground=a('GELAENDEPUNKT'), roof=rings(M, b, 'RoofSurface'), wall=rings(M, b, 'WallSurface'), floor=rings(M, b, 'GroundSurface')))
    pickle.dump(O, open(to, 'wb')); print(len(O), 'houses')
if __name__ == '__main__': main()
