import json,numpy as np,shapely,struct,os
from collections import Counter
import common
SQ=__import__('os').path.expanduser('~') + '/Development/sw-loop/assets/real/lauterbrunnen/squares'; W=common.R if hasattr(common,'R') else os.path.dirname(os.path.abspath(__file__)); W+='/w'
L=np.fromfile(W+'/list.bin','<i4').reshape(-1,2); d=np.fromfile(W+'/tell.bin','<i4'); o=0; B=[]; K=Counter(); F=Counter()
for a,c in L.tolist():
    for k in range(2):
        n=d[o]; t=d[o+1:o+1+n*11].reshape(-1,11); o+=1+n*11
        if k==0:
            K.update(map(tuple,t[:,:2].tolist())); b=t[t[:,1]==18][:,2:].reshape(-1,3,3)/100.
            if len(b): B.append(b+np.array([a*400,0,c*400]))
        else: F.update(t[:,1].tolist())
B=np.concatenate(B); np.save(W+'/ballast.npy',B)
N='GROUND ROAD WALK KERB SIDE STONE DECK UNDER PIER TUBE FLOOR LAMP WHITE YELLOW WATER SAND GRAVEL PAVERS BALLAST'.split()
print({(p,N[l]):v for (p,l),v in sorted(K.items())}); print('far',{N[l]:v for l,v in sorted(F.items())})
T=shapely.STRtree(shapely.polygons(B[:,:,[0,2]]))
O=json.load(open(SQ+'/../osm.json')); z=np.load(W+'/../home/.cache/skywright-real/nyc/planimetric/city/plan/stations_base.npz'); x,y,h,r=z['x'],z['z'],z['h'],z['road']; lev,hid=z['level'],z['hidden']
q,k=T.query(shapely.points(x,y),predicate='intersects'); A=B[k]; b,c=A[:,1]-A[:,0],A[:,2]-A[:,0]; X,Z=x[q]-A[:,0,0],y[q]-A[:,0,2]; D=b[:,0]*c[:,2]-b[:,2]*c[:,0]; D[abs(D)<1e-6]=1e-6; H=A[:,0,1]+(X*c[:,2]-Z*c[:,0])/D*b[:,1]+(b[:,0]*Z-b[:,2]*X)/D*c[:,1]
off=H-h[q]; print('stations on a railway bed',len(np.unique(q)),'roads',len(np.unique(r[q]))); print('rail over road, m:',np.histogram(off,[-60,-8,-3,-1.5,-.8,-.3,.3,.8,1.5,3,8,60])); print('of those on a bridge / in a tunnel',Counter(zip(lev[q].tolist(),hid[q].tolist())))
s=np.flatnonzero((abs(off)>.3)&(abs(off)<3.5)); print([(round(float(x[q[i]])),round(float(y[q[i]])),round(float(off[i]),1),int(lev[q[i]])) for i in s[::max(1,len(s)//25)]])
