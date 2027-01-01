"""fetch.py : swissALTI3D's 2 m tiles (1 km each) under every road of the map within the roads' part of it (HALF m from the middle), into ../swissalti3d"""
import json,os,sys,math,urllib.request,numpy as np
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld'); from common import *
need=set()
for w in roads():
    la,lo=latlon(w['P'])
    E,N=wgs_to_lv95(la,lo)
    for a in(-90,0,90):
        for b in(-90,0,90): need|=set(zip(((E+a)//1000).astype(int).tolist(),((N+b)//1000).astype(int).tolist()))
d=os.path.expanduser('~/.cache/skywright-real/lauterbrunnen/swissalti3d'); have=lambda k:os.path.exists(f'{d}/{k[0]}-{k[1]}.tif'); todo=[k for k in sorted(need) if not have(k)]; print('tiles',len(need),'to fetch',len(todo),flush=True)
def get(k):
    for y in range(2026,2016,-1):
        try: b=urllib.request.urlopen(urllib.request.Request(f'https://data.geo.admin.ch/ch.swisstopo.swissalti3d/swissalti3d_{y}_{k[0]}-{k[1]}/swissalti3d_{y}_{k[0]}-{k[1]}_2_2056_5728.tif',headers={'User-Agent':'python'}),timeout=60).read()
        except urllib.error.HTTPError: continue
        except Exception as e: return k,str(e)
        open(f'{d}/{k[0]}-{k[1]}.tif.part','wb').write(b); os.replace(f'{d}/{k[0]}-{k[1]}.tif.part',f'{d}/{k[0]}-{k[1]}.tif'); return k,len(b)
    return k,'none'
with ThreadPoolExecutor(8) as p: r=list(p.map(get,todo))
print('MB',sum(v for _,v in r if isinstance(v,int))/1e6,'not had',[q for q in r if not isinstance(q[1],int)][:10])
