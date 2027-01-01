# road stations near X Z: each road's heights along it
import sys,numpy as np
X,Z,R=map(float,sys.argv[1:4]); z=np.load('home/.cache/skywright-real/nyc/planimetric/city/plan/stations_base.npz'); print({k:z[k].shape for k in z.files} if len(sys.argv)>4 else '')
m=np.hypot(z['x']-X,z['z']-Z)<R; i=np.flatnonzero(m)
for g in np.split(i,np.flatnonzero(np.diff(i)>1)+1):
    h=z['h'][g]; s=np.r_[0,np.cumsum(np.hypot(np.diff(z['x'][g]),np.diff(z['z'][g])))]; gr=np.gradient(h,s) if len(g)>2 else h*0; print('from',(round(float(z['x'][g[0]])),round(float(z['z'][g[0]]))),'to',(round(float(z['x'][g[-1]])),round(float(z['z'][g[-1]]))),'%.0f m'%s[-1],'h',h[::4].round(1).tolist(),'steepest %.0f%%'%(abs(gr).max()*100),'levels',sorted(set(z['level'][g].tolist())))
