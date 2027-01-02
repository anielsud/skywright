"""common.py : what the steps share: the map's place, and its roads (OpenStreetMap) as ways with local points"""
import json,os,math,numpy as np
GAME=__import__('os').path.expanduser('~') + '/Development/sw-loop'; M=json.load(open(GAME+'/assets/real/lauterbrunnen/meta.json')); D_=math.pi/180; R_=6371008.8; TH=math.radians(M['north']); OSM=os.path.expanduser('~/.cache/skywright-real/lauterbrunnen/osm/'); HALF=11300; BOX=(-13570,-15570,25570,23570)      # (BOX: x0, z0, x1, z1: as far as the map's fine heights go, less a little: #1069. HALF: as far as the roads went before)
CLS={'motorway','motorway_link','trunk','trunk_link','primary','primary_link','secondary','secondary_link','tertiary','tertiary_link','unclassified','residential','living_street'}
def local(la,lo): E=(lo-M['lon0'])*D_*R_*math.cos(M['lat0']*D_); N=(la-M['lat0'])*D_*R_; return np.c_[E*math.cos(TH)-N*math.sin(TH),-(E*math.sin(TH)+N*math.cos(TH))]
def latlon(P): x,mz=P[:,0],-P[:,1]; c,s=math.cos(TH),math.sin(TH); E=x*c+mz*s; N=-x*s+mz*c; return M['lat0']+N/(D_*R_),M['lon0']+E/(D_*R_*math.cos(M['lat0']*D_))
def wgs_to_lv95(la,lo):      # (swisstopo's own approximate formulas, good to a metre: as tools/realworld/swissheights.py)
    p=(np.asarray(la)*3600-169028.66)/1e4; l=(np.asarray(lo)*3600-26782.5)/1e4
    return 2600072.37+211455.93*l-10938.51*l*p-.36*l*p*p-44.54*l**3, 1200147.07+308807.95*p+3745.25*l*l+76.63*p*p-194.56*l*l*p+119.79*p**3
def inside(P,half=None): return (np.abs(P)<half).all(1) if half else (P[:,0]>BOX[0])&(P[:,1]>BOX[1])&(P[:,0]<BOX[2])&(P[:,1]<BOX[3])
def roads(half=None,service=True):
    o=[]; seen=set()
    for f in('ways.json','minor.json'):
        for e in json.load(open(OSM+f))['elements']:
            t=e.get('tags',{}); h=t.get('highway'); g=e.get('geometry')
            if e['id'] in seen or not g or len(g)<2 or t.get('area')=='yes': continue
            if not(h in CLS or service and h=='service' and not t.get('service') and t.get('access') not in('private','no') and t.get('name')): continue
            la=np.array([p['lat'] for p in g]); lo=np.array([p['lon'] for p in g]); P=local(la,lo)
            if not inside(P,half).any(): continue
            seen.add(e['id']); o.append(dict(id=e['id'],cls='residential' if h=='service' else h,tags=t,P=P,key=[(round(a*1e7),round(b*1e7)) for a,b in zip(la.tolist(),lo.tolist())]))
    return o
