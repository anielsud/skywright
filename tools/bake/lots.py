"""New York's car parks: assets/real/nyc/lots.bin.gz, the rows of bays in them (kern/lots.h fills the ones near you with parked cars).

  sh tools/bake/squares.sh assets/real/nyc/squares --looks W/looks.bin                 (20 s: what lies on the ground; W: any folder. After the squares have been baked anew, all of these again)
  <python> tools/bake/lots.py --looks W/looks.bin --mask W/mask.bin                    (python: with numpy and shapely, and PIL for --cover)
  sh tools/bake/squares.sh assets/real/nyc/squares --lots W/mask.bin --to W/s          (the open land in car parks becomes ground that can be paved; copy W/s over assets/real/nyc/squares)
  node tools/bake/squares_index.mjs assets/real/nyc/squares --water --off 'sign_*' --land assets/real/nyc/squares.json          (the squares' index, always after they change)
  sh tools/bake/squares.sh assets/real/nyc/squares --looks W/looks2.bin
  <python> tools/bake/lots.py --looks W/looks2.bin --cover W/looks.bin                 (cover.png: nothing grows in a car park, and a lawn beside one stays a lawn)
  tools/bake/lotpave.py: its four steps (past that picture the car parks are cut into the squares as tarmac; --looks once more after it)
  <python> tools/bake/lots.py --looks W/looks2.bin                                     (a minute: the rows. After the buildings change, this one: a bay under one is left out)

Outlines: NYC Open Data "NYC Planimetric Database: Parking Lot" (7cgt-uhhz), 20,429 of them, in ~/.cache/skywright-real/nyc/parking/raw (fetched from
https://data.cityofnewyork.us/resource/7cgt-uhhz.geojson?$limit=10000&$offset=N&$order=:id when they are not there). They say where a car park is, not which way its rows go: of the two ways its
longest side allows, and of a few places to begin, the one with the most bays. A bay has its whole box and the way in front of it inside the outline.

  gzip of: "SKL1", u32 squares, u32 rows; of each square: a, c (i16), rows (u32); then of all rows, square after square, each a run of its own: x, z of the first bay's middle (u16, cm from 100 m before the
  square's corner), the way the row runs (u16, 65536 a turn: along x cos, z sin), how many bays (u8, 128 more: they face the other way)
"""
import argparse,glob,gzip,json,math,os,struct,time,urllib.request
from multiprocessing import Pool
import numpy as np,shapely
REPO=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); CACHE=os.path.expanduser('~/.cache/skywright-real/nyc'); LAT0,LON0,NORTH,RE,SIDE=40.77730,-73.87740,32,6371008.8,400
C,S,K=math.cos(math.radians(NORTH)),math.sin(math.radians(NORTH)),math.cos(math.radians(LAT0))
def game(lo,la): e=np.radians(lo-LON0)*RE*K; n=np.radians(la-LAT0)*RE; return e*C-n*S,-(e*S+n*C)
W,L,AISLE=2.65,5.1,6.4; MOD=2*L+AISLE
def buildings():
    z=gzip.open(f'{REPO}/assets/real/nyc/city.bin.gz').read(); hl,=struct.unpack('<I',z[4:8]); H=json.loads(z[8:8+hl]); U=np.frombuffer(z,'<u2',offset=8+hl); I=U.view('<i2'); T,x0,z0,q=H['tile'],H['x0'],H['z0'],H['q']; old=[]
    for i,j,o,na,nl in H['tiles']:
        cx,cz=x0+(i+.5)*T,z0+(j+.5)*T
        for _ in range(na+nl):
            m=int(U[o])&4095; e=o+10+2*m; p=np.cumsum(I[o+10:e].reshape(-1,2).astype(float),0)/q+[cx,cz]
            for _ in range(int(U[o])>>12): e+=1+2*int(U[e])
            o=e
            if m>2: old.append(shapely.Polygon(p))
    return shapely.make_valid(np.array(old,object))
# rows of bays in one lot: [x, z of the first bay's middle, the way along (angle), how many, which way they face (+-1)]
def lay(p):
    p=p.buffer(-.35)
    if p.is_empty: return []
    r=np.array(p.minimum_rotated_rectangle.exterior.coords); e=np.diff(r,axis=0); l=np.hypot(*e.T); a0=math.atan2(*e[l.argmax()][::-1]); shapely.prepare(p); best=(0,None); xy=shapely.get_coordinates(p)
    def rows(a,off,st):
        c,s=math.cos(a),math.sin(a); u=xy@[c,s]; v=xy@[-s,c]; us=np.arange(u.min()+st/2,u.max(),st); base=np.arange(math.floor((v.min()-off)/MOD)-1,math.ceil((v.max()-off)/MOD)+1)*MOD+off
        vb=np.r_[base,base+2*L+AISLE]; f=np.r_[np.ones(len(base)),-np.ones(len(base))]; o=(vb+f*L>v.min()-1)&(vb+f*L<v.max()+1); vb,f=vb[o],f[o]          # (the back of the row, and the way it faces: the aisle)
        if not len(vb) or not len(us): return None
        q=np.stack([vb+f*d for d in (0,L*.5,L,L+AISLE*.45,L+AISLE*.85)],1); X=us[None,:,None]*c-q[:,None,:]*s; Z=us[None,:,None]*s+q[:,None,:]*c; return us,vb,f,shapely.contains_xy(p,X,Z).all(2)
    for a in (a0,a0+math.pi/2):
        for off in np.arange(0,MOD,1.2):
            g=rows(a,off,W)
            if g is not None and (n:=int(g[3].sum()))>best[0]: best=(n,(a,off))
    if best[0]<4: return []
    a,off=best[1]; us,vb,f,ok=rows(a,off,W/4); c,s=math.cos(a),math.sin(a); out=[]
    for i in range(len(vb)):
        d=np.diff(np.r_[0,ok[i].astype(int),0]); 
        for b,e in zip(np.flatnonzero(d==1),np.flatnonzero(d==-1)):
            n=int((e-b)//4)
            if n<2: continue
            u0=us[b]+W*3/8+((e-b)-4*n)*W/8; k=0
            while k<n:                                  # (a long row: a way through it now and then)
                m=min(n-k,26); vm=vb[i]+f[i]*L/2; u=u0+k*W
                if m>=2: out.append((u*c-vm*s,u*s+vm*c,a,m,f[i]))
                k+=m+3
    return out
def load():
    A=[]; D=CACHE+'/parking/raw'; os.makedirs(D,exist_ok=True)
    for o in (0,10000,20000):
        f=f'{D}/p{o}.geojson'
        if not os.path.exists(f): urllib.request.urlretrieve(f'https://data.cityofnewyork.us/resource/7cgt-uhhz.geojson?$limit=10000&$offset={o}&$order=:id',f)
    for f in sorted(glob.glob(CACHE+'/parking/raw/*.geojson')):
        for q in json.load(open(f))['features']:
            if q['geometry']: A.append(shapely.from_geojson(json.dumps(q['geometry'])))
    g=shapely.make_valid(np.array(A,object)); g=shapely.transform(g,lambda p:np.stack(game(*p.T),1)); g=shapely.get_parts(g); g=g[shapely.get_type_id(g)==3]; return g[shapely.area(g)>150]
def ground(f):       # squares.cpp --looks: what lies at every 2 m
    b=np.fromfile(f,'u1'); n=int(b[:4].view('<i4')[0]); q=b[4:].reshape(n,40008); at=q[:,:8].copy().view('<i4'); ix={tuple(k):i for i,k in enumerate(at.tolist())}
    def look(x,z):
        a,c=np.floor(x/SIDE).astype(int),np.floor(z/SIDE).astype(int); u,inv=np.unique(np.stack([a,c],1),axis=0,return_inverse=True); s=np.array([ix.get(tuple(k),-1) for k in u.tolist()])[inv.ravel()]
        return np.where(s<0,0,q[s,8+np.minimum((z-c*SIDE)/2,199).astype(int)*200+np.minimum((x-a*SIDE)/2,199).astype(int)])
    return look,at
def mask(g,at,f):    # 1 where a square's 2 m cell is in a car park; the squares with any
    t=shapely.STRtree(g); m=(np.arange(200)+.5)*2; X,Z=np.meshgrid(m,m); o=[]
    for a,c in at.tolist():
        i=t.query(shapely.box(a*SIDE,c*SIDE,(a+1)*SIDE,(c+1)*SIDE))
        if not len(i): continue
        p=shapely.union_all(g[i]); shapely.prepare(p); v=shapely.contains_xy(p,X+a*SIDE,Z+c*SIDE)
        if v.any(): o.append(np.array([a,c],'<i4').tobytes()+v.astype('u1').tobytes())
    open(f,'wb').write(struct.pack('<i',len(o))+b''.join(o)); print(len(o),'squares with a car park')
def cover(g,look,was):   # the land cover: nothing grows in a car park; and what else a changed triangle holds that was open land stays a lawn (was: the looks from before the squares were changed)
    from PIL import Image
    f=f'{REPO}/assets/real/nyc/cover.png'; A=np.asarray(Image.open(f)).copy(); n=len(A); x0,z0,size=-17000,-8500,28000; s=size/n; k=3; b=shapely.bounds(g); g=g[(b[:,2]>x0)&(b[:,0]<x0+size)&(b[:,3]>z0)&(b[:,1]<z0+size)]; H=np.zeros((n,n),'u1'); near=np.zeros((n,n),bool)
    for p in g:
        i0,j0,i1,j1=(int(v) for v in ((p.bounds[0]-x0)//s,(p.bounds[1]-z0)//s,(p.bounds[2]-x0)//s,(p.bounds[3]-z0)//s)); i0,j0,i1,j1=max(i0,0),max(j0,0),min(i1,n-1),min(j1,n-1); shapely.prepare(p)
        X,Z=np.meshgrid((np.arange(i0*k,(i1+1)*k)+.5)*s/k+x0,(np.arange(j0*k,(j1+1)*k)+.5)*s/k+z0); H[j0:j1+1,i0:i1+1]+=shapely.contains_xy(p,X,Z).reshape(j1-j0+1,k,i1-i0+1,k).sum((1,3)).astype('u1'); near[max(j0-12,0):j1+13,max(i0-12,0):i1+13]=True
    lot=H*2>=k*k; j,i=np.nonzero(near&~lot&(A==0)); v=sum(((was((i+u)*s+x0,(j+w)*s+z0)==1)&(look((i+u)*s+x0,(j+w)*s+z0)==2)).astype(int) for u in (.25,.75) for w in (.25,.75)); lawn=v>=2; A[j[lawn],i[lawn]]=1; print('paved',int((lot&(A>0)).sum()),'cells that were green; kept a lawn',int(lawn.sum())); A[lot]=0; Image.fromarray(A).save(f,optimize=True)
def main():
    ap=argparse.ArgumentParser(); ap.add_argument('--out',default=f'{REPO}/assets/real/nyc/lots.bin.gz'); ap.add_argument('--looks',required=True); ap.add_argument('--mask'); ap.add_argument('--cover',metavar='LOOKS_BEFORE'); q=ap.parse_args(); t=time.time(); look,at=ground(q.looks); g=load()
    if q.mask: mask(g,at,q.mask); return
    if q.cover: cover(g,look,ground(q.cover)[0]); return
    B=buildings(); print(len(g),'car parks,',len(B),'buildings',flush=True)
    i,k=shapely.STRtree(B).query(g,'intersects'); o=np.argsort(i,kind='stable'); i,k=i[o],k[o]
    for u in np.unique(i): g[u]=shapely.difference(g[u],shapely.buffer(shapely.union_all(B[k[np.searchsorted(i,u):np.searchsorted(i,u,'right')]]),.5))
    g=shapely.get_parts(g); g=g[(shapely.get_type_id(g)==3)&(shapely.area(g)>150)]
    with Pool(5) as P: R=np.array([r for q_ in P.map(lay,list(g),chunksize=50) for r in q_])
    # only bays on a block's ground (looks 2): a row is cut where one of the bay's middle, its nose or its tail is on a road, in a park, in the water (past the land cover's picture a car park is a road's tarmac: lotpave.py)
    w=R[:,3].astype(int); r=np.repeat(np.arange(len(R)),w); k=np.arange(len(r))-np.repeat(np.cumsum(w)-w,w); co,si=np.cos(R[r,2]),np.sin(R[r,2]); x,z=R[r,0]+k*W*co,R[r,1]+k*W*si; past=(x<-17000)|(z<-8500)|(x>11000)|(z>19500); ok=np.logical_and.reduce([(v==2)|(past&(v==3)) for v in (look(x-si*d,z+co*d) for d in (-2.2,0,2.2))]); print(f'{1-ok.mean():.1%} of the bays are not on a block\'s ground: left out')
    was=np.r_[False,ok[:-1]&(r[1:]==r[:-1])]; first=np.flatnonzero(ok&~was); run=np.cumsum(ok&~was)-1; n=np.bincount(run[ok],minlength=len(first)); R=np.stack([x[first],z[first],R[r[first],2],n,R[r[first],4]],1)
    mid=(R[:,3]-1)*W/2; a=np.floor((R[:,0]+mid*np.cos(R[:,2]))/SIDE).astype(int); c=np.floor((R[:,1]+mid*np.sin(R[:,2]))/SIDE).astype(int); have={tuple(map(int,f[:-3].split('_'))) for f in os.listdir(f'{REPO}/assets/real/nyc/squares/n')}
    m=np.array([w in have for w in zip(a.tolist(),c.tolist())]); R,a,c=R[m],a[m],c[m]; o=np.lexsort((c,a)); R,a,c=R[o],a[o],c[o]; key=np.stack([a,c],1); u,n=np.unique(key,axis=0,return_counts=True)
    z=b'SKL1'+struct.pack('<II',len(u),len(R))+b''.join(struct.pack('<hhI',*map(int,s),int(k)) for s,k in zip(u,n))
    x=np.round((R[:,0]-a*SIDE+100)*100); y=np.round((R[:,1]-c*SIDE+100)*100); assert min(x.min(),y.min())>=0 and max(x.max(),y.max())<65536
    z+=x.astype('<u2').tobytes()+y.astype('<u2').tobytes()+(np.round(R[:,2]/(2*math.pi)*65536).astype(int)&65535).astype('<u2').tobytes()+(R[:,3].astype(int)|(R[:,4]<0)*128).astype('u1').tobytes()
    z=gzip.compress(z,9,mtime=0); open(q.out,'wb').write(z); print(len(R),'rows,',int(R[:,3].sum()),'bays in',len(u),'squares, at most',int(np.bincount(np.repeat(np.arange(len(u)),n),R[:,3]).max()),'in one;',len(z),'bytes,',round(time.time()-t),'s')
if __name__=='__main__': main()
