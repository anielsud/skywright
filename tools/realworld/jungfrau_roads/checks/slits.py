"""steps in the ground with no wall in them: a lone edge of what lies flat, and beside it (2 cm) the ground over 30 cm off its height, with nothing standing there"""
import sys,os; sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld'); import newroads as n,numpy as np,shapely; from multiprocessing import Pool
W=os.path.expanduser('~/.cache/skywright-real/lauterbrunnen/roads/w')
def one(a):
    k,was,now=a; out=[]
    for t in(was,now):
        flat=(t[:,0]!=2)&(n.area2(t)!=0); g=t[flat]; v,q=np.unique(n.corners(g).reshape(-1,3),axis=0,return_inverse=True); q=q.reshape(-1,3); e=np.concatenate([q[:,[0,1]],q[:,[1,2]],q[:,[2,0]]]); s=np.sort(e,1); u,c=np.unique(s[:,0].astype(np.int64)*len(v)+s[:,1],return_counts=True); lone=e[np.isin(s[:,0].astype(np.int64)*len(v)+s[:,1],u[c==1])]
        A,B=v[lone[:,0]].astype(float),v[lone[:,1]].astype(float); l=np.hypot(*(B-A)[:,[0,2]].T); i=(l>20); A,B,l=A[i],B[i],l[i]; M=(A+B)/2; N=np.c_[-(B-A)[:,2],(B-A)[:,0]]/l[:,None]; best=np.full(len(M),np.nan); S=n.Sheet(g); tr=S.tree
        o=np.zeros((len(M),2)); 
        for z,sd in enumerate((1,-1)): p=M[:,[0,2]]+N*3*sd; h=S.at(p[:,0],p[:,1]); o[:,z]=np.where(np.isfinite(h),h,np.nan)
        d=np.nanmax(np.abs(o-M[:,1:2]),1) if len(M) else np.zeros(0); brd=((M[:,[0,2]]%40000<8)|(M[:,[0,2]]%40000>39992)).any(1); bad=(d>30)&~brd; b=t[(t[:,0]==2)|(n.area2(t)==0)]
        if len(b) and bad.any():
            w=n.corners(b).astype(float); L=shapely.linestrings(np.concatenate([w,w[:,:1]],1)[:,:,[0,2]]); T=shapely.STRtree(L); j=np.flatnonzero(bad); hit=T.query(shapely.points(M[j][:,[0,2]]),predicate='dwithin',distance=6)[0]; bad[j[hit]]=False
        out.append((int((l*d)[bad].sum()/1e4),[(int((l*d)[x]/1e4*10)/10,round(float(d[x])),(M[x]/100).round(1).tolist()) for x in np.flatnonzero(bad)[np.argsort(-(l*d)[bad])[:3]]]))
    return k,out
if __name__=='__main__':
    Q=n.told(W); d=np.fromfile(W+'/redo.bin','<i4'); o=0; J=[]
    for k in map(tuple,np.fromfile(W+'/list2.bin','<i4').reshape(-1,2).tolist()):
        for lv in(0,1):
            t=d[o+1:o+1+d[o]*11].reshape(-1,11).copy(); o+=1+d[o]*11; t[:,[2,5,8]]+=k[0]*40000; t[:,[4,7,10]]+=k[1]*40000
            if lv==0 and(len(sys.argv)<2 or '%d_%d'%k in sys.argv): J.append((k,Q[k][0],t))
    with Pool(5) as X: L=X.map(one,J,chunksize=4)
    print('open steps, m2 of wall missing: before %d, now %d, in %d squares'%(sum(r[1][0][0] for r in L),sum(r[1][1][0] for r in L),sum(r[1][1][0]>r[1][0][0] for r in L)))
    for k,(a,b) in sorted(L,key=lambda r:r[1][0][0]-r[1][1][0])[:14]: print(k,a[0],'->',b[0],b[1])
