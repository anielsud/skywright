"""New York's sidewalks go up to the shops' walls (#1008): the strip of ground between the two was a lawn wherever a street tree hangs over it in the photograph.

The squares' sidewalks are as the city's survey drew them, the houses stand where the map has them, and 0 to 7 m of a block's ground can lie between. Before each street wall of a building with shops, from the wall straight out to the
first paved thing within REACH metres, that ground is cut out and becomes sidewalk: to look at, to walk on, nothing grows there. A wall with no street so near keeps what is before it, and so does every house without a shop.

  node --import ./tools/test/node/setup.mjs tools/bake/shopfronts.mjs assets/real/nyc/squares W/fronts.bin        the walls (W: any folder)
  <python> tools/bake/shopwalk.py W list                                                                          W/list.bin: which squares
  sh tools/bake/squares.sh assets/real/nyc/squares --soft W/soft.bin --of W/list.bin
  <python> tools/bake/shopwalk.py W cut                                                                           W/cut.bin: their triangles in pieces (near only: from afar the strips are too narrow to see)
  sh tools/bake/squares.sh assets/real/nyc/squares --cut W/cut.bin --of W/list.bin --to W/s                       (then W/s over assets/real/nyc/squares, and the index, SQUARES.md)

After the squares have been baked anew, and after the shops (shops.mjs): these again, before lamps.py. Once cut, a second run finds almost nothing. Python: with numpy and shapely 2.1.
"""
import os,sys,time
from multiprocessing import Pool
import numpy as np,shapely
from shapely import STRtree
REPO=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); SQ=REPO+'/assets/real/nyc/squares'; SIDE=400; REACH=7.; STEP=.5; RIM=12.; CORNER=4.; LEAST=3000   # (LEAST: cm2, as lotpave's: what is smaller stays as it was)
polys=lambda g: [p for p in shapely.get_parts(g) if p.geom_type=='Polygon' and p.area>1]
def strips(F,T):      # the ground before these walls (m), T: soft triangles round them
    soft=shapely.union_all(shapely.polygons(T),grid_size=.01); shapely.prepare(soft); P,D,N,W=[],[],[],[]
    for i,(x0,z0,x1,z1,way,turn) in enumerate(F.tolist()):
        L=np.hypot(x1-x0,z1-z0)
        if L<1: continue
        d=np.array([x1-x0,z1-z0])/L; n=np.array([d[1],-d[0]])*way; s=np.linspace(0,L,max(2,int(np.ceil(L/STEP))+1)); e=np.arange(STEP,CORNER+.01,STEP); s=np.r_[-e[::-1] if int(turn)&1 else [],s,L+e if int(turn)&2 else []]; P.append([x0,z0]+d*s[:,None]); N.append(np.tile(n,(len(s),1))); W.append(np.full(len(s),i))
    if not P: return None
    P,N,W=map(np.concatenate,(P,N,W)); o=np.arange(.25,REACH+.3,.25); q=P[:,None]+N[:,None]*o[:,None]; on=shapely.contains_xy(soft,q[...,0],q[...,1]); k=np.argmin(on,1); ok=~on.all(1)&(k>0); far=o[k]+.15
    a,b=np.flatnonzero((W[1:]==W[:-1])&ok[1:]&ok[:-1]),None; b=a+1; f=np.maximum(far[a],far[b]); Q=np.stack([P[a]-N[a]*.25,P[b]-N[b]*.25,P[b]+N[b]*f[:,None],P[a]+N[a]*f[:,None]],1)
    return shapely.union_all(shapely.polygons(Q),grid_size=.01).buffer(.3,join_style='mitre').buffer(-.3,join_style='mitre').simplify(.12) if len(Q) else None
def pieces(p,ccw,kind):
    o=[]
    for q in shapely.get_parts(shapely.constrained_delaunay_triangles(p)):
        c=np.rint(shapely.get_coordinates(q)[:3]).astype(int); a=(c[1,0]-c[0,0])*(c[2,1]-c[0,1])-(c[1,1]-c[0,1])*(c[2,0]-c[0,0])
        if a: o+=[kind,*(c if (a>0)==ccw else c[::-1]).ravel().tolist()]
    return o
def one(j):
    (a,c),t,F,T=j; n=0; o=[]; u=strips(F,T) if len(F) else None; m2=0
    if u is not None:
        u=shapely.set_precision(shapely.transform(u,lambda q:(q-[a*SIDE,c*SIDE])*100),1); shapely.prepare(u); x=t[:,[1,3,4,6,7,9]].reshape(-1,3,2); s=shapely.polygons(x.astype(float))
        for k in np.flatnonzero(shapely.intersects(u,s)):
            A=shapely.area(s[k]); i=polys(shapely.intersection(s[k],u,grid_size=1)); I=sum(p.area for p in i)
            if I<min(LEAST,A*.5) or A<1: continue
            q=x[k]; ccw=(q[1,0]-q[0,0])*(q[2,1]-q[0,1])-(q[1,1]-q[0,1])*(q[2,0]-q[0,0])>0; r=[2,*q.ravel().tolist()] if A-I<LEAST/3 else pieces(shapely.MultiPolygon(i),ccw,2)+pieces(shapely.MultiPolygon(polys(shapely.difference(s[k],u,grid_size=1))),ccw,0); o+=[int(t[k,0]),len(r)//7,*r]; n+=1; m2+=I/1e4
    return np.array([n,*o,0],'<i4').tobytes(),m2
def main():
    W,how=sys.argv[1:3]; t=time.time(); F=np.fromfile(W+'/fronts.bin','<f4').reshape(-1,6).astype(float); m=(F[:,:2]+F[:,2:4])/2; h=np.hypot(F[:,2]-F[:,0],F[:,3]-F[:,1])/2+REACH+1; lo,hi=((m+s*h[:,None])//SIDE for s in (-1,1)); at={}
    for i in range(len(F)):
        for a in range(int(lo[i,0]),int(hi[i,0])+1):
            for c in range(int(lo[i,1]),int(hi[i,1])+1): at.setdefault((a,c),[]).append(i)
    if how=='list':
        only=[tuple(map(int,k.split('_'))) for k in sys.argv[3:]]; have={tuple(map(int,f[:-3].split('_'))) for f in os.listdir(SQ+'/n') if f.endswith('.gz')}; L=sorted((set(only) or set(at))&have); np.array(L,'<i4').tofile(W+'/list.bin'); print(len(F),'walls in',len(L),'squares'); return
    L=[tuple(k) for k in np.fromfile(W+'/list.bin','<i4').reshape(-1,2).tolist()]; d=np.fromfile(W+'/soft.bin','<i4'); o=0; S={}
    for k in L: n=int(d[o]); S[k]=d[o+1:o+1+n*10].reshape(n,10); o+=1+n*10; o+=1+int(d[o])*10
    assert o==len(d),'soft.bin is of another list'; G={k:s[:,[1,3,4,6,7,9]].reshape(-1,3,2)/100.+np.array(k)*SIDE for k,s in S.items()}
    def jobs():
        for k in L:
            T=[G[k]]; lo=np.array(k)*SIDE-RIM; hi=lo+SIDE+2*RIM
            for i in (-1,0,1):
                for j in (-1,0,1):
                    g=G.get((k[0]+i,k[1]+j)) if i or j else None
                    if g is not None and len(g): T.append(g[((g.max(1)>lo)&(g.min(1)<hi)).all(1)])
            yield k,S[k],F[at.get(k,[])],np.concatenate(T)
    with Pool(int(os.environ.get('JOBS',5))) as Q: R=list(Q.imap(one,jobs(),chunksize=8))
    open(W+'/cut.bin','wb').write(b''.join(r[0] for r in R)); print(len(L),'squares,',round(sum(r[1] for r in R)),'m2 of sidewalk,',round(time.time()-t),'s')
if __name__=='__main__': main()
