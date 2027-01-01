"""New York's rivers that were drawn as lawn (#1023): cut into the finished squares, with banks.

The drawer takes the sea from the city's borough outlines, and those count a few tidal rivers as land (the Hutchinson above Pelham Bridge, Flushing Creek, the Arthur Kill behind Prall's Island). The city's land cover of 2017
(landcover.py's) has them, to 1.2 m. RIVERS below names them, each a box on the map: what is water in it there, joined to the water the squares have, becomes water; the land falls to it over BANK metres. What is built stays:
under a bridge the water goes on, and beside a road or a railway that lies on the land it ends.

  <python> tools/bake/rivercut.py W list                                                            W/list.bin: which squares (W: any folder)
  sh tools/bake/squares.sh assets/real/nyc/squares --tell W/tell.bin --of W/list.bin
  <python> tools/bake/rivercut.py W cut                                                             W/redo.bin, W/list2.bin: those squares again; W/water.json: the water's outlines
  sh tools/bake/squares.sh assets/real/nyc/squares --kerbs --redo W/redo.bin --of W/list2.bin --to W/s      (then W/s over assets/real/nyc/squares)
  <python> tools/bake/rivercut.py W sea                                                             the same in tools/bake/nyc_sea.png; then tools/bake/sea_heights.py (the coarse heights), and the index: SQUARES.md

After the squares have been baked anew: these first, before the car parks (lots.py). A second run finds nothing to cut. Python: with numpy, scipy, rasterio and shapely 2.1.
"""
import json,os,struct,sys,time
from multiprocessing import Pool
import numpy as np,shapely
from shapely import STRtree
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import yardtrees as Y
RIVERS={'Hutchinson River':(-3200,-13200,-400,-10000),'Flushing Creek':(3400,-700,4150,620),"Arthur Kill behind Prall's Island and the Isle of Meadows, Fresh Kills":(-14000,28800,-10000,34300)}
SIDE=400; CELL=1.25; BANK=7.; RIM=8; LEAST=900       # (m; cm: the water's edge, as the drawer has it; m2: no puddles)
GROUND,ROAD,SIDEW,DECK,UNDER,WATER,LOT=0,1,4,6,7,14,19; SOFT,HARD,BUILT,SEA=0,1,2,3; SQ=f'{Y.REPO}/assets/real/nyc/squares'
B=lambda g,d:shapely.buffer(g,d,join_style='mitre',mitre_limit=2); U=lambda g:shapely.union_all(g,grid_size=.01)
def polys(g,least=.02): return [p for p in shapely.get_parts(g,return_index=False) if p.geom_type=='Polygon' and p.area>least] if g is not None and not g.is_empty else []
def flatten(g): return shapely.union_all(polys(shapely.make_valid(g)))
def square(j):        # a square's water by the land cover, with its rim, so that outlines go on over the border
    import rasterio; from rasterio.features import shapes; from rasterio.transform import Affine; from scipy.ndimage import gaussian_filter
    if 'lc' not in Y.G: Y.G['lc']=rasterio.open(f'{Y.CACHE}/landcover/NYC_2017_LiDAR_LandCover.img',overview_level=2)
    a,c=j; M=16; n=int(SIDE/CELL); g=(np.arange(-M,n+M)+.5)*CELL; x,z=np.meshgrid(a*SIDE+g,c*SIDE+g); k=Y.classes(x,z); k=[gaussian_filter(m.astype('f4'),1.3)[M:-M,M:-M]>.5 for m in (k==4,(k==6)|(k==8))]
    return [[shapely.Polygon(s['coordinates'][0],s['coordinates'][1:]) for s,v in shapes(w.astype('u1'),mask=w,transform=Affine(CELL,0,a*SIDE,0,CELL,c*SIDE)) if v] for w in k]
def told(W):
    d=np.fromfile(W+'/tell.bin','<i4'); o=0; Q={}
    for a,c in np.fromfile(W+'/list.bin','<i4').reshape(-1,2).tolist():
        L=[]
        for _ in 0,1: n=int(d[o]); L.append(d[o+1:o+1+n*11].reshape(-1,11).copy()); o+=1+n*11
        Q[a,c]=L
    assert o==len(d),'tell.bin is of another list'; return Q
def plan(t): return shapely.polygons(t[:,2:].reshape(-1,3,3)[:,:,[0,2]]/100.)
def shift(g,a,c): return shapely.transform(g,lambda q:q+[a*SIDE,c*SIDE])
def outline(j):       # a river's new water, and what is hard and crosses it
    Q,L,box=j; new=shapely.union_all([p for l in L for p in l[0]],grid_size=.01); new=shapely.union_all(polys(shapely.intersection(new,box),60)).simplify(.9); q=new.simplify(4).buffer(34,quad_segs=2); shapely.prepare(q); way=shapely.union_all([shapely.intersection(p,shapely.clip_by_rect(q,*shapely.bounds(p.buffer(1)))) for l in L for p in l[1] if shapely.intersects(q,p)],grid_size=.01); shapely.prepare(new); Q={k:T for k,T in Q.items() if shapely.intersects(new,shapely.box(k[0]*SIDE-60,k[1]*SIDE-60,(k[0]+1)*SIDE+60,(k[1]+1)*SIDE+60))}
    near=new.simplify(3).buffer(45,quad_segs=2); shapely.prepare(near)
    def kind(f):      # (only what is near the water)
        o=[]
        for (a,c),(N,_) in Q.items():
            g=shift(plan(N[f(N)]),a,c); g=g[shapely.intersects(near,g)&(shapely.area(g)>0)]
            if len(g): o.append(shapely.union_all(g))
        return shapely.union_all(o)
    sea=flatten(kind(lambda N:N[:,0]==SEA)); hard=flatten(kind(lambda N:N[:,0]==HARD))
    new=new.buffer(1.5,quad_segs=3).buffer(-3,quad_segs=3).buffer(1.5,quad_segs=3).simplify(.5); new=flatten(new)
    deck=kind(lambda N:(N[:,0]==BUILT)&np.isin(N[:,1],(DECK,UNDER))); wet=shapely.union_all([new,sea])
    def under(d,g):   # (what of g the water reaches across, being within d of it on both sides: a piece of g at a time)
        w=wet.simplify(.6); o=[]
        for p in polys(g):
            x0,z0,x1,z1=p.bounds; n=max(1,int(max(x1-x0,z1-z0)//150)+1)
            for i in range(n):
                for k in range(n if z1-z0>150 else 1):
                    dx=(x1-x0)/n; dz=(z1-z0)/n if z1-z0>150 else z1-z0; q=shapely.clip_by_rect(p,x0+i*dx-.05,z0+k*dz-.05,x0+(i+1)*dx+.05,z0+(k+1)*dz+.05)
                    if q.is_empty: continue
                    a,b,c,e=q.bounds; near_=shapely.union_all(polys(shapely.make_valid(shapely.clip_by_rect(w,a-3*d,b-3*d,c+3*d,e+3*d)),40)); 
                    if not near_.is_empty: o.append(shapely.intersection(B(B(near_,d),-d),q))
        return flatten(shapely.union_all(o,grid_size=.01)) if o else shapely.Polygon()
    new=flatten(shapely.union_all([new,shapely.intersection(shapely.difference(under(24,shapely.union_all([deck.buffer(3),flatten(shapely.difference(way.buffer(2),hard))])),sea),box)]))      # (the land cover says what it sees from above: under a bridge the water goes on)
    new=shapely.difference(new,hard.buffer(1.5,quad_segs=2)); new=B(B(shapely.union_all([new,sea]),2.5),-2.5); new=flatten(shapely.difference(flatten(shapely.difference(new,sea)),hard)); new=shapely.intersection(new,box); new=flatten(B(B(new,-.6),.6)).simplify(.3)
    new=shapely.union_all([shapely.Polygon(p.exterior,[h for h in p.interiors if shapely.Polygon(h).area>150 or shapely.intersects(hard,shapely.Polygon(h))]) for p in polys(new,LEAST)])
    grown=sea.simplify(1).buffer(12,quad_segs=2); shapely.prepare(grown); wide=shapely.union_all([new,sea]).simplify(1).buffer(9,quad_segs=2); K=[q for q in polys(wide) if shapely.intersects(sea,q)]; K=STRtree(K)      # (a pond by itself isn't at the sea's level; a creek goes on past a road through a culvert; and a shore that is there already stays as it is)
    new=shapely.union_all([p for p in polys(new,LEAST) if len(K.query(p.representative_point(),predicate='intersects')) and shapely.intersection(p,grown).area<.7*p.area])
    return flatten(shapely.set_precision(new,.01)),hard
def outlines(Q):
    with Pool(5) as P:
        K=list(Q); L=dict(zip(K,P.map(square,K,chunksize=4))); J=[]
        for b in RIVERS.values(): k=[q for q in K if shapely.box(q[0]*SIDE,q[1]*SIDE,(q[0]+1)*SIDE,(q[1]+1)*SIDE).intersects(shapely.box(*b))]; J.append(({q:Q[q] for q in k},[L[q] for q in k],shapely.box(*b)))
        R=P.map(outline,J,chunksize=1)
    return [flatten(shapely.union_all([r[i] for r in R])) for i in range(2)]
def job(j):
    (a,c),T,new,hard=j; move=lambda g:shapely.transform(g,lambda q:q-[a*SIDE,c*SIDE]); new,hard=(flatten(move(g)) for g in (new,hard)); shore=new; b=shapely.box(0,0,SIDE,SIDE); new=flatten(shapely.set_precision(shapely.intersection(new,b),.01)); out=[]
    top=flatten(shapely.set_precision(shapely.intersection(shore.buffer(BANK,quad_segs=2).simplify(.4),b),.01)); ring=flatten(shapely.difference(top,new,grid_size=.01)); shapely.prepare(new); r=lambda v:np.rint(np.asarray(v)*100).astype(int)
    for t in T:
        q=plan(t); soft=t[:,0]==SOFT; hit=soft&shapely.intersects(q,top)&(shapely.area(q)>0); L=[t[~hit]]; S=t[soft]; A=S[:,2:].reshape(-1,3,3).astype(np.int64)
        turn=np.sign(np.median((A[:,1,0]-A[:,0,0])*(A[:,2,2]-A[:,0,2])-(A[:,1,2]-A[:,0,2])*(A[:,2,0]-A[:,0,0]))) if len(A) else 1; even=2 if (t[:,[3,6,9]]%2==0).all() else 1
        fixed={tuple(v) for v in t[~soft][:,2:].reshape(-1,3).tolist()}; sea={(x,z) for x,y,z in t[t[:,0]==SEA][:,2:].reshape(-1,3).tolist()}; H={}; W=[]
        def put(C,y,part,look):
            k=(C[1][0]-C[0][0])*(C[2][1]-C[0][1])-(C[1][1]-C[0][1])*(C[2][0]-C[0][0])
            if k: o=[0,1,2] if np.sign(k)==turn else [0,2,1]; L.append(np.array([[part,look]+[v for i in o for v in (C[i][0],int(round(y[i]/even))*even,C[i][1])]]))
        def plane(f):
            v=f[2:].reshape(3,3).astype(float); e,g=v[1]-v[0],v[2]-v[0]; d=e[0]*g[2]-e[2]*g[0]
            def y(x,z):
                for p in v:
                    if p[0]==x and p[2]==z: return p[1]
                X,Z=x-v[0,0],z-v[0,2]; return float(np.clip(v[0,1]+((X*g[2]-Z*g[0])*e[1]+(e[0]*Z-e[2]*X)*g[1])/d,v[:,1].min(),v[:,1].max()))
            return y
        def lie(x,z,y):   # the land's height by the water: RIM at its edge, its own BANK metres off or where something built begins
            if (x,z) in H: return H[x,z]
            if (x,int(round(y)),z) in fixed and not (x,z) in sea: h=y
            else:
                p=shapely.Point(x/100,z/100); s=shapely.distance(shore,p); k=shapely.distance(hard,p) if not hard.is_empty else 99.; h=y if (x,z) in sea else RIM+(y-RIM)*min(1,max(s/BANK,s/(s+k) if s+k>0 else 1)) if s>.015 else RIM
            H[x,z]=h; return h
        for i in np.flatnonzero(hit):
            y=plane(t[i]); w=polys(shapely.intersection(q[i],new,grid_size=.01),1e-4); W+=w
            for g in (ring,None):
                P=shapely.intersection(q[i],g,grid_size=.01) if g is not None else shapely.difference(q[i],top,grid_size=.01)
                for p in polys(P,1e-4):
                    for u in shapely.get_parts(shapely.constrained_delaunay_triangles(p)):
                        C=r(shapely.get_coordinates(u)[:3]).tolist(); put(C,[lie(*v,y(*v)) for v in C],t[i,0],t[i,1])
        for p in polys(U(W),1e-3) if W else []:
            for u in shapely.get_parts(shapely.constrained_delaunay_triangles(p)):
                C=r(shapely.get_coordinates(u)[:3]).tolist(); put(C,[H.get(tuple(v),0) if tuple(v) in H and H[tuple(v)]<=40 else 0 for v in C],SEA,WATER)
        out.append(np.concatenate(L).astype('<i4'))
    return (a,c),out
def main():
    W,how=sys.argv[1:3]; t=time.time(); os.makedirs(W,exist_ok=True)
    if how=='list':
        have={tuple(map(int,f[:-3].split('_'))) for f in os.listdir(SQ+'/n') if f.endswith('.gz')}; L=sorted(have&{(a,c) for x0,z0,x1,z1 in RIVERS.values() for a in range(int(x0//SIDE),int(x1//SIDE)+1) for c in range(int(z0//SIDE),int(z1//SIDE)+1)}); np.array(L,'<i4').tofile(W+'/list.bin'); print(len(L),'squares'); return
    if how=='sea':
        from PIL import Image
        f=os.path.join(os.path.dirname(os.path.abspath(__file__)),'nyc_sea.png'); K=np.asarray(Image.open(f)).copy(); g=shapely.union_all([shapely.Polygon(p[0],p[1:]) for p in json.load(open(W+'/water.json'))]); x=-60000+np.arange(1024)*120000/1023; X,Z=np.meshgrid(x,x); m=shapely.contains_xy(g,X,Z); print(int((m&(K!=255)).sum()),'samples of the coarse heights become sea'); K[m]=255; Image.fromarray(K).save(f,optimize=True); return
    Q=told(W); new,hard=outlines(Q); print('water',round(new.area),'m2',round(time.time()-t),'s',flush=True)
    J=[]
    for (a,c),T in Q.items():
        b=shapely.box(a*SIDE,c*SIDE,(a+1)*SIDE,(c+1)*SIDE); k=b.buffer(40)
        if shapely.distance(new,b)<BANK: J.append(((a,c),T,*(shapely.intersection(g,k) for g in (new,hard))))
    with Pool(5) as P: R=P.map(job,J,chunksize=1)
    with open(W+'/redo.bin','wb') as f:
        for _,o in R:
            for T in o: f.write(struct.pack('<i',len(T))); f.write(T.tobytes())
    np.array([k for k,_ in R],'<i4').tofile(W+'/list2.bin'); json.dump([[np.round(shapely.get_coordinates(h),2).tolist() for h in (p.exterior,*p.interiors)] for p in polys(new)],open(W+'/water.json','w'))
    for i in 0,1: print('near far'.split()[i],sum(len(j[1][i]) for j in J),'->',sum(len(o[i]) for _,o in R),'triangles')
    print(len(R),'squares',round(time.time()-t),'s')
if __name__=='__main__': main()
