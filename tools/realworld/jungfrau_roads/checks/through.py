"""ground that shows through the roads: points a metre apart on every road, path and walk, and ground above them there (bridges too; 1 cm to 25 m), near and far; and near's roads under far's ground"""
import sys,os,numpy as np,shapely; sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld'); import newroads as n; from multiprocessing import Pool
W=os.path.expanduser('~/.cache/skywright-real/lauterbrunnen/roads/w'); SOFTS=(n.GROUND,n.SAND,n.GRAVEL)
def one(a):
    k,was,now=a; out=[]
    X,Z=np.meshgrid(np.arange(50,40000,100)+k[0]*40000,np.arange(50,40000,100)+k[1]*40000); P=shapely.points(X.ravel().astype(float),Z.ravel().astype(float))
    for L in(was,now):
        for lv in(0,1):
            t=L[lv]; f=t[(n.area2(t)!=0)&(t[:,0]!=2)]; r=t[(n.area2(t)!=0)&(np.isin(t[:,1],(1,2))&(t[:,0]!=2)|(t[:,1]==n.DECK))]; g=f[np.isin(f[:,1],SOFTS)]
            if not len(r) or not len(g): out.append((0,0,0,[])); continue
            T=shapely.STRtree(P); i,j=T.query(n.plan(r),predicate='contains'); 
            if not len(j): out.append((0,0,0,[])); continue
            p=np.unique(j); xy=shapely.get_coordinates(P[p]); hr=np.full(len(P),-1e9); v=n.corners(r).astype(float)
            def hs(t,tri,pt,xy):
                A=n.corners(t[tri]).astype(float); b,c=A[:,1]-A[:,0],A[:,2]-A[:,0]; x,z=xy[:,0]-A[:,0,0],xy[:,1]-A[:,0,2]; d=b[:,0]*c[:,2]-b[:,2]*c[:,0]; return A[:,0,1]+(x*c[:,2]-z*c[:,0])/d*b[:,1]+(b[:,0]*z-b[:,2]*x)/d*c[:,1]
            C=shapely.get_coordinates(P); np.maximum.at(hr,j,hs(r,i,j,C[j])); T2=shapely.STRtree(n.plan(g)); q,m=T2.query(P[p],predicate='within'); d=hs(g,m,None,C[p[q]])-hr[p[q]]; bad=(d>1)&(d<2500); b=np.unique(p[q[bad]]); w=np.argsort(-d[bad])[:2]
            out.append((len(p),len(b),len(np.unique(p[q[(d>10)&(d<2500)]])),[(round(float(d[bad][z])),(C[p[q[bad][z]]]/100).round().astype(int).tolist()) for z in w]))
    return k,out
if __name__=='__main__':
    Q=n.told(W); d=np.fromfile(W+'/redo.bin','<i4'); o=0; J=[]
    for k in map(tuple,np.fromfile(W+'/list2.bin','<i4').reshape(-1,2).tolist()):
        L=[]
        for lv in(0,1): t=d[o+1:o+1+d[o]*11].reshape(-1,11).copy(); o+=1+d[o]*11; t[:,[2,5,8]]+=k[0]*40000; t[:,[4,7,10]]+=k[1]*40000; L.append(t)
        J.append((k,Q[k],L))
    with Pool(4) as X: R=X.map(one,J,chunksize=8)
    for z,nm in enumerate(('old near','old far','new near','new far')): print(nm,'m2 of road',sum(r[1][z][0] for r in R),'with ground over it',sum(r[1][z][1] for r in R),'by over 10 cm',sum(r[1][z][2] for r in R),'squares',sum(r[1][z][1]>3 for r in R),[(r[0],r[1][z][1],r[1][z][3]) for r in sorted(R,key=lambda r:-r[1][z][1])[:6]])
