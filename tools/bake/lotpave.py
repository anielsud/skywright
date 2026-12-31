"""New York's car parks past the land cover's picture are tarmac (#984).

A car park's ground is paved where assets/real/nyc/cover.png says nothing grows. That picture ends at x 11,000 and z 19,500: in eastern Queens, the Rockaways and southern Staten Island the parked cars stood on
lawn. There the car parks' outlines (lots.py says whose) are cut into the squares' ground, and what is inside becomes road surface: to look at, to drive on, and lit at night as the streets are.

  sh tools/bake/squares.sh assets/real/nyc/squares --soft W/soft.bin --of W/list.bin              (W: any folder. `lotpave.py W list` first)
  <python> tools/bake/lotpave.py W list                         W/list.bin: which squares
  <python> tools/bake/lotpave.py W cut                          W/cut.bin: their triangles in pieces, from W/soft.bin
  sh tools/bake/squares.sh assets/real/nyc/squares --cut W/cut.bin --of W/list.bin --to W/s       (then copy W/s over assets/real/nyc/squares, and squares_index.mjs as lots.py says)

After the squares have been baked anew: lots.py's steps, then these. Once cut, a second run finds nothing left to cut. Python: with numpy and shapely 2.1.
"""
import os,sys,time
from multiprocessing import Pool
import numpy as np,shapely
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import lots
COVER=(-17000,-8500,11000,19500); SIDE=400; FAR_M2=1500
def parks():
    g=lots.load(); b=shapely.bounds(g); return g[(b[:,0]<COVER[0])|(b[:,1]<COVER[1])|(b[:,2]>COVER[2])|(b[:,3]>COVER[3])]
def pieces(p,ccw,inside):   # a shape (cm) as triangles that turn as the one they were cut from
    o=[]
    for q in shapely.get_parts(shapely.constrained_delaunay_triangles(p)):
        c=np.rint(shapely.get_coordinates(q)[:3]).astype(int); a=(c[1,0]-c[0,0])*(c[2,1]-c[0,1])-(c[1,1]-c[0,1])*(c[2,0]-c[0,0])
        if a: o+=[inside,*(c if (a>0)==ccw else c[::-1]).ravel().tolist()]
    return o
def polys(g):        # what of a cut is a shape (it may also have left points and lines)
    q=[q for q in shapely.get_parts(shapely.get_parts([g])) if shapely.get_type_id(q)==3]; return shapely.multipolygons(q) if q else shapely.from_wkt('POLYGON EMPTY')
def one(j):
    (a,c),P,T=j; out=[]
    for far in (0,1):
        t=T[far]; o=[]; n=0; p=P[far]
        if len(p) and len(t):
            u=shapely.set_precision(shapely.transform(shapely.union_all(p),lambda q:(q-[a*SIDE,c*SIDE])*100),1); shapely.prepare(u); x=t[:,[1,3,4,6,7,9]].reshape(-1,3,2); s=shapely.polygons(x.astype(float))
            for k in np.flatnonzero(shapely.intersects(u,s)):
                A=shapely.area(s[k]); i=polys(shapely.intersection(s[k],u,grid_size=1)); I=shapely.area(i)
                if I<1e4: continue                                                       # (under a square metre: as it was)
                q=x[k]; ccw=(q[1,0]-q[0,0])*(q[2,1]-q[0,1])-(q[1,1]-q[0,1])*(q[2,0]-q[0,0])>0
                r=[1,*q.ravel().tolist()] if A-I<1e4 else pieces(i,ccw,1)+pieces(polys(shapely.difference(s[k],u,grid_size=1)),ccw,0); o+=[int(t[k,0]),len(r)//7,*r]; n+=1
        out+=[n,*o]
    return np.array(out,'<i4').tobytes()
def main():
    W,how=sys.argv[1:3]; t=time.time(); g=parks(); near=shapely.simplify(g,.4); near=shapely.make_valid(near); big=near[shapely.area(near)>FAR_M2]; big=shapely.make_valid(shapely.simplify(big,1.5))
    if how=='list':
        have={tuple(map(int,f[:-3].split('_'))) for f in os.listdir(f'{lots.REPO}/assets/real/nyc/squares/n') if f.endswith('.gz')}; L=set()
        for x0,z0,x1,z1 in shapely.bounds(near): L|={(a,c) for a in range(int(x0//SIDE),int(x1//SIDE)+1) for c in range(int(z0//SIDE),int(z1//SIDE)+1)}
        L=sorted(L&have); np.array(L,'<i4').tofile(W+'/list.bin'); print(len(near),'car parks in',len(L),'squares'); return
    L=np.fromfile(W+'/list.bin','<i4').reshape(-1,2).tolist(); d=np.fromfile(W+'/soft.bin','<i4'); at=0; J=[]; R=[shapely.STRtree(near),shapely.STRtree(big)]
    for a,c in L:
        T=[]
        for _ in 0,1: n=int(d[at]); T.append(d[at+1:at+1+n*10].reshape(n,10)); at+=1+n*10
        b=shapely.box(a*SIDE,c*SIDE,(a+1)*SIDE,(c+1)*SIDE); J.append(((a,c),[near[R[0].query(b)],big[R[1].query(b)]],T))
    assert at==len(d),'soft.bin is of another list'
    with Pool(int(os.environ.get('JOBS',4))) as Q: B=Q.map(one,J,chunksize=20)
    open(W+'/cut.bin','wb').write(b''.join(B)); print(len(J),'squares,',sum(map(len,B)),'bytes,',round(time.time()-t),'s')
if __name__=='__main__': main()
