"""kerbs with a hole behind them: the ground beside one over 10 cm lower 3 cm off it than its top and no wall there: python kerbs.py [A_C ...] (drawn and now)"""
import sys,os,numpy as np,shapely; sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld'); import newroads as n; from multiprocessing import Pool
def one(a):
    k,t=a; c=n.corners(t).astype(float); ar=n.area2(t); flat=(t[:,0]!=2)&(ar!=0)|(t[:,1]==6)&(ar!=0); K=np.flatnonzero((t[:,1]==3)&(ar==0))
    if not len(K): return k,0,[]
    E=[]
    for i in K:
        v=c[i]; o=np.argsort(-v[:,1]); p,q=v[o[0]],v[o[1]]
        if np.hypot(*(p-q)[[0,2]])>30 and abs(p[1]-q[1])<40: E.append((*p,*q))      # (its top edge)
    if not E: return k,0,[]
    E=np.array(E); E=np.unique(np.round(E),axis=0); p,q=E[:,:3],E[:,3:]; L=np.hypot(*(q-p)[:,[0,2]].T); N=np.c_[-(q-p)[:,2],(q-p)[:,0]]/L[:,None]; S=t[flat]; P=n.plan(S); T=shapely.STRtree(P); V=n.corners(S).astype(float); w=t[(t[:,0]==2)&(ar==0)|(t[:,0]==2)&np.isin(t[:,1],(4,5))]; W=shapely.STRtree(shapely.linestrings(np.concatenate([n.corners(w),n.corners(w)[:,:1]],1)[:,:,[0,2]].astype(float))) if len(w) else None; bad=np.zeros(len(E)); at=(p+q)/2
    for f in(.2,.5,.8):
        m=p+(q-p)*f; low=np.full((len(E),2),-1e9)
        for s,sd in enumerate((1,-1)):
            x=m[:,[0,2]]+N*3*sd; a_,b=T.query(shapely.points(x),predicate='intersects'); v=V[b]; nr=np.cross(v[:,1]-v[:,0],v[:,2]-v[:,0]); h=v[:,0,1]-((x[a_,0]-v[:,0,0])*nr[:,0]+(x[a_,1]-v[:,0,2])*nr[:,2])/nr[:,1]; g=h<m[a_,1]+15; np.maximum.at(low[:,s],a_[g],h[g])
        d=m[:,1]-low.max(1); no=(d>10)&~((m[:,[0,2]]%40000<15)|(m[:,[0,2]]%40000>39985)).any(1)
        if W is not None and no.any(): j=np.flatnonzero(no); no[j[W.query(shapely.points(m[j][:,[0,2]]),predicate='dwithin',distance=5)[0]]]=False
        bad+=no*L/3
    o=np.argsort(-bad)[:4]; return k,bad.sum()/100,[(round(bad[i]/100,1),round(at[i,0]/100,1),round(at[i,2]/100,1)) for i in o if bad[i]>0]
if __name__=='__main__':
    want=sys.argv[1:]; d=np.fromfile('w/redo.bin','<i4'); o=0; J=[]; D=n.drawn('w'); J2=[]
    for kk in map(tuple,np.fromfile('w/list2.bin','<i4').reshape(-1,2).tolist()):
        for lv in(0,1):
            if lv==0 and(not want or '%d_%d'%kk in want): t=d[o+1:o+1+d[o]*11].reshape(-1,11).copy(); t[:,[2,5,8]]+=kk[0]*40000; t[:,[4,7,10]]+=kk[1]*40000; J.append((kk,t)); J2.append((kk,D[kk][0])) if kk in D else None
            o+=1+d[o]*11
    with Pool(5) as X:
        for nm,j in(('drawn',J2),('now',J)):
            R=X.map(one,j,chunksize=6); print(nm,'%.0f m of kerb with a hole behind, in %d squares'%(sum(r[1] for r in R),sum(r[1]>0 for r in R))); [print('  ',k,round(l,1),e) for k,l,e in sorted(R,key=lambda r:-r[1])[:8]]
