"""old streets, and the network's, with no DRAWN road within 6 m of them"""
import numpy as np,side,sys,shapely; sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld'); import newroads as n
D=n.drawn('w'); T=np.concatenate([v[0][np.isin(v[0][:,1],(1,6,10))&(n.area2(v[0])!=0)] for v in D.values()]); T=shapely.STRtree(n.plan(T))
def show(name,L,step):
    Q=np.concatenate([q for q,_ in L]); w=np.repeat(np.arange(len(L)),[len(q) for q,_ in L]); far=np.ones(len(Q),bool); far[T.query(shapely.points(Q*100),predicate='dwithin',distance=600)[0]]=False; c=np.bincount(w,far,len(L))*step; o=np.argsort(-c)[:25]; print(name,'without a drawn one: %.1f km'%(c[c>=15].sum()/1000)); print([(round(c[i]),L[i][1],*Q[(w==i)&far][0].round().astype(int).tolist()) for i in o if c[i]>=15])
h,P=side.read('w/roadside.was.gz'); x,y=side.co(P['px'])/100,side.co(P['pz'])/100; s=np.r_[0,np.cumsum(P['n'])]; L=[]
for k in range(h['roads']):
    if P['how'][k]&8: continue
    p=np.c_[x[s[k]:s[k+1]],y[s[k]:s[k+1]]]; l=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]
    if l[-1]>=1: q=np.arange(0,l[-1],5.); L.append((np.c_[np.interp(q,l,p[:,0]),np.interp(q,l,p[:,1])],k))
show('old streets',L,5)
a=np.load('w/streets.npy'); show('the network',[(p[::2,1:3]/100.,int(p[0,0])) for p in np.split(a,np.flatnonzero(np.diff(a[:,0]))+1)],5)
