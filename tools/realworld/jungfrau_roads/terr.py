import numpy as np,sys,os
sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld'); import newroads as n; from alti import at; from scipy.spatial import cKDTree
W=os.path.dirname(os.path.abspath(__file__))+'/w'; Q=n.told(W); rng=np.random.default_rng(1); s=np.load(W+'/streets.npy')[:,1:3]; T=cKDTree(s/100)
V=[]
for k,(N,F) in Q.items():
    g=N[(N[:,0]==0)&(N[:,1]==0)]; v=g[:,2:5]
    if len(v): V.append(v[rng.integers(0,len(v),60)])
V=np.concatenate(V)/100.; V=V[(abs(V[:,[0,2]])<11200).all(1)]; d=T.query(V[:,[0,2]])[0]
def err(dx,dz,m): h=at(V[m,0]+dx,V[m,2]+dz); return V[m,1]-h
m=d>20; e=err(0,0,m); ok=np.isfinite(e); print('points',ok.sum(),'game minus survey, m: median %.1f'%np.median(e[ok]),'abs quantiles 50 75 90 95 99',np.quantile(abs(e[ok]),[.5,.75,.9,.95,.99]).round(1))
h0=at(V[m,0],V[m,2]); gx=(at(V[m,0]+5,V[m,2])-at(V[m,0]-5,V[m,2]))/10; gz=(at(V[m,0],V[m,2]+5)-at(V[m,0],V[m,2]-5))/10; o=ok&np.isfinite(gx+gz)&(np.hypot(gx,gz)<1.5)&(abs(e)<60)
A=np.c_[gx[o],gz[o],np.ones(o.sum())]; c,*_=np.linalg.lstsq(A,e[o],rcond=None); print('best single shift: dx %.1f dz %.1f up %.1f'%tuple(c),'left',np.quantile(abs(e[o]-A@c),[.5,.9,.95]).round(1),'of',np.quantile(abs(e[o]),[.5,.9,.95]).round(1))
for x0 in range(-3,3):
    print([ (lambda w:(len(w) and round(float(np.median(abs(e[o][w]))),1)))(np.flatnonzero((V[m][o][:,0]//3800==x0)&(V[m][o][:,2]//3800==z0))) for z0 in range(-3,3)])
w=np.flatnonzero(np.hypot(V[m,0]+1901,V[m,2]+806)<350); print('round the sample',np.c_[V[m][w],h0[w]].round(0)[:25].tolist())
