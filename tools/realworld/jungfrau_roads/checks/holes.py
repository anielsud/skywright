"""ground missing or doubled in the cut squares, against the same squares before: by a 1 m raster of what lies flat; and ground under the lake's level that was not"""
import os,sys,numpy as np,shapely
from multiprocessing import Pool
sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld'); import newroads as n
W=os.path.dirname(os.path.abspath(__file__))+'/w'
def miss(t):
    f=t[(t[:,0]!=2)]; f=f[n.area2(f)!=0]; T=shapely.STRtree(n.plan(f)); c=np.arange(200)*200+100.37; X,Z=np.meshgrid(c,c); p=shapely.points(X.ravel(),Z.ravel()); hit=np.zeros(40000,bool); hit[T.query(p,predicate='intersects')[0]]=True; return ~hit
def one(a):
    k,o,t=a; r=[k]
    for lv in(0,1):
        b=o[lv].copy(); b[:,2:]-=np.tile([k[0]*n.SQ,0,k[1]*n.SQ],3); A,B=miss(b),miss(t[lv]); w=np.flatnonzero(B&~A); r.append((int(A.sum())*4,int(B.sum())*4,len(w)*4,[(k[0]*400+(i%200)*2+1,k[1]*400+(i//200)*2+1) for i in w[::max(1,len(w)//3)][:3]]))
    return r
if __name__=='__main__':
    Q=n.told(W); d=np.fromfile(W+'/redo.bin','<i4'); o=0; J=[]
    for k in map(tuple,np.fromfile(W+'/list2.bin','<i4').reshape(-1,2).tolist()):
        L=[]
        for _ in(0,1): L.append(d[o+1:o+1+d[o]*11].reshape(-1,11)); o+=1+d[o]*11
        J.append((k,Q[k],L))
    with Pool(6) as p: R=p.map(one,J,chunksize=8)
    for lv,nm in((1,'near'),(2,'far')):
        print(nm,'missing before %d m2, after %d, new %d in %d squares'%(sum(r[lv][0] for r in R),sum(r[lv][1] for r in R),sum(r[lv][2] for r in R),sum(r[lv][2]>0 for r in R)))
        for r in sorted(R,key=lambda r:-r[lv][2])[:14]: print('  ',r[0],r[lv][2],r[lv][3])
