"""Kerb position check against the points, for the outlines rm9 used (rm9_A_outlines.pkl) or the city's originals (--orig)."""
import sys, json, pickle, numpy as np, shapely
from pathlib import Path
from shapely.geometry import Polygon, Point
from shapely.ops import unary_union
from shapely.prepared import prep
from scipy.spatial import cKDTree
from scipy import ndimage
sys.path.insert(0, str(Path.home()/'Development/sw-lidarproto/tools/proto/surface')); import common as C
A=(sys.argv[2] if len(sys.argv)>2 else 'A'); x0,z0,X1,Z1=C.box(A)
if '--orig' in sys.argv:
    def layer(n):
        ps=[]
        for f in C.fetch_layer(n,A)['features']:
            for k,rs in C.rings(f['geometry']):
                if k=='poly': ps.append(Polygon(rs[0],rs[1:]).buffer(0))
        return unary_union(ps).intersection(shapely.box(x0,z0,X1,Z1))
    rb,sw=layer('roadbed'),layer('sidewalk'); sw=sw.difference(rb)
else:
    import os; o=pickle.loads((Path(os.environ.get('RM_OUT',Path(__file__).parent/'out'))/f'rm9_{A}_outlines.pkl').read_bytes()); rb,sw=o['rb'],o['sw']
prb,psw=prep(rb),prep(sw)
p=np.load(Path.home()/f'.cache/skywright-real/nyc/planimetric/2017/{A}_pts.npz')
x,z,y,c=p['x'].astype(float),p['z'].astype(float),p['y'].astype(float),p['cls']
g=c==2; I=(x-x0).astype(int).clip(0,599); J=(z-z0).astype(int).clip(0,599)
key=J*600+I; o_=np.lexsort((y[g],key[g])); ks=key[g][o_]; ys=y[g][o_]; u,st,cn=np.unique(ks,return_index=True,return_counts=True)
S=np.full(360000,np.nan); S[u]=ys[st+cn//2]; S=S.reshape(600,600)
hi=ndimage.maximum_filter(np.nan_to_num(S,nan=-99),size=3)[J,I]; lo=-ndimage.maximum_filter(np.nan_to_num(-S,nan=-99),size=3)[J,I]
surf=(g|(c==1))&(y<hi+0.10)&(y>lo-0.10); px,pz,py=x[surf],z[surf],y[surf]; tree=cKDTree(np.c_[px,pz])
kerb=rb.boundary.intersection(sw.buffer(0.3)); offs=[]; tot=0
for gm in getattr(kerb,'geoms',[kerb]):
    if gm.length<2: continue
    for s in np.arange(0.5,gm.length,2.0):
        a=np.array(gm.interpolate(s).coords[0]); b=np.array(gm.interpolate(min(s+0.2,gm.length)).coords[0]); t=b-a; L=np.hypot(*t)
        if L<1e-6: continue
        t/=L; n=np.array([-t[1],t[0]])
        if prb.contains(Point(*(a+n))) and psw.contains(Point(*(a-n))): n=-n
        elif not (prb.contains(Point(*(a-n))) and psw.contains(Point(*(a+n)))): continue
        tot+=1; idx=tree.query_ball_point(a,2.6)
        if len(idx)<20: continue
        rel=np.c_[px[idx]-a[0],pz[idx]-a[1]]; uu=rel@n; ww=rel@t; m=(np.abs(ww)<0.5)&(np.abs(uu)<2.5); uu,hh=uu[m],py[idx][m]; best=None
        for u0 in np.arange(-2.0,2.01,0.05):
            L_=hh[(uu<u0-0.1)&(uu>u0-1.0)]; R_=hh[(uu>u0+0.1)&(uu<u0+1.0)]
            if len(L_)<4 or len(R_)<4: continue
            d=np.median(R_)-np.median(L_)
            if 0.06<=d<=0.35:
                sc=d-0.5*(np.std(L_)+np.std(R_))
                if best is None or sc>best[0]: best=(sc,u0)
        if best: offs.append(best[1])
offs=np.array(offs)
print(json.dumps({'which':'city original' if '--orig' in sys.argv else 'snapped','samples':tot,'with_step':len(offs),'signed_median_m':round(float(np.median(offs)),2),'abs_median_m':round(float(np.median(np.abs(offs))),2),'abs_p90_m':round(float(np.percentile(np.abs(offs),90)),2),'within_0.15m':round(float(np.mean(np.abs(offs)<=0.15)),2),'within_0.3m':round(float(np.mean(np.abs(offs)<=0.3)),2),'over_1m':round(float(np.mean(np.abs(offs)>1)),2)}))
