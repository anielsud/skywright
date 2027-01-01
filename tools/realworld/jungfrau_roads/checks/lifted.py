"""how far the drawn road is off the height the network gave it"""
import numpy as np,sys,os,shapely,collections; sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld'); import newroads as n
H=__import__('os').path.expanduser('~') + '/.cache/skywright-real/lauterbrunnen/roads/'; z=np.load(H+'home/.cache/skywright-real/nyc/planimetric/city/plan/stations_base.npz'); D=n.drawn(H+'w'); x,y=z['x'],z['z']; kk=np.c_[np.floor(x/400),np.floor(y/400)].astype(int); d=np.full(len(x),np.nan)
by=collections.defaultdict(list); [by[tuple(k)].append(i) for i,k in enumerate(kk.tolist())]
for k,I in by.items():
    if k not in D: continue
    a=D[k][0]; a=a[np.isin(a[:,1],(1,6,10))]; I=np.array(I); I=I[z['level'][I]==0]
    if len(I) and len(a):
        v=n.corners(a).astype(float); T=shapely.STRtree(n.plan(a)); q,j=T.query(shapely.points(x[I]*100.,y[I]*100.),predicate='intersects'); A=v[j]; b,c=A[:,1]-A[:,0],A[:,2]-A[:,0]; X,Z=x[I[q]]*100-A[:,0,0],y[I[q]]*100-A[:,0,2]; dd=b[:,0]*c[:,2]-b[:,2]*c[:,0]; ok=dd!=0; h=A[:,0,1]+(X*c[:,2]-Z*c[:,0])/np.where(ok,dd,1)*b[:,1]+(b[:,0]*Z-b[:,2]*X)/np.where(ok,dd,1)*c[:,1]; e=h/100-z['h'][I[q]]
        for i,w,o in zip(I[q],e,ok):
            if o and not abs(w)>abs(d[i]): d[i]=w
ok=np.isfinite(d); print('stations',ok.sum(),'off by over .3 m',(abs(d[ok])>.3).sum(),'1 m',(abs(d[ok])>1).sum(),'2 m',(abs(d[ok])>2).sum(),'3 m',(abs(d[ok])>3).sum())
b=np.flatnonzero(ok&(abs(d)>1.5)); s=collections.Counter((int(z['road'][i]),round(x[i]/60)*60,round(y[i]/60)*60) for i in b); print(len(s),s.most_common(25)); np.save(H+'w/lifted.npy',d)
