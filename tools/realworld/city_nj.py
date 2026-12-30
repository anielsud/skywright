"""The buildings outside the city line, added to assets/real/nyc/city.bin.gz after all it has (city.py, city_more.py), whose records keep their words and their places.

  <python with numpy, shapely> tools/realworld/city_nj.py [west|east] [--ground ground.bin] [--heights hts/] [--dry]     (then the buildings' bake, fits.mjs, farcity.mjs, the index)

Two sets, in this order: west is New Jersey, east the strip of Westchester and Nassau. (west again takes east away: run both.) Outlines: Microsoft's US Building Footprints (ODbL), NewJersey.geojson.zip and ny/NewYork.geojson.zip in ~/.cache/skywright-real/nyc/njbuildings: those on the drawn squares, and outside the five boroughs and their water. Left out: under 20 m2, and one that stands where the file has a building already. Heights: the 2014 scan's points over each outline (its bare ground
below), or by its size where the scan has too few. They stand in tiles of their own at the end of the list: a tile's square may be in it more than once.
Safe to run on its own answer (header "west", "east": how many tiles there were before the set).
"""
import argparse,glob,gzip,json,math,os,re,struct,subprocess,sys,time,zipfile
import numpy as np,shapely
HERE=os.path.dirname(os.path.abspath(__file__)); REPO=os.path.dirname(os.path.dirname(HERE)); CACHE=os.path.expanduser('~/.cache/skywright-real/nyc'); LAT0,LON0,NORTH,RE=40.77730,-73.87740,32,6371008.8
C,S,K=math.cos(math.radians(NORTH)),math.sin(math.radians(NORTH)),math.cos(math.radians(LAT0))
def game(lo,la): e=np.radians(lo-LON0)*RE*K; n=np.radians(la-LAT0)*RE; return e*C-n*S,-(e*S+n*C)
class Ground:      # (the road pipeline's: 1.25 m, cm, tiles of 1600 squares)
    def __init__(s,f): m=np.memmap(f,'u1','r'); g=np.frombuffer(m[:65536].tobytes(),'<i8'); assert g[1]==1600; s.h=np.memmap(f,'<i2','r',65536); s.at={(int(g[2+3*i]),int(g[3+3*i])):int(g[4+3*i])*1600*1600 for i in range(g[0])}
    def cell(s,x,z):
        o=np.full(len(x),np.nan); a,b=x//1600,z//1600
        for k in set(zip(a.tolist(),b.tolist())):
            if k in s.at: m=(a==k[0])&(b==k[1]); v=s.h[s.at[k]+(z[m]-k[1]*1600)*1600+x[m]-k[0]*1600].astype(float); v[v==-32768]=np.nan; o[m]=v/100
        return o
    def __call__(s,x,z): c,r=x/1.25-.5,z/1.25-.5; a,b=np.floor(c).astype(np.int64),np.floor(r).astype(np.int64); u,v=c-a,r-b; return (s.cell(a,b)*(1-u)+s.cell(a+1,b)*u)*(1-v)+(s.cell(a,b+1)*(1-u)+s.cell(a+1,b+1)*u)*v
SETS={'west':('NewJersey','hts'),'east':('ny/NewYork','htsny')}
def city_line():
    f=json.loads(gzip.open(f'{CACHE}/planimetric/city/raw/borough_water/p0000000.geojson.gz').read())['features']; g=shapely.make_valid(np.array([shapely.from_geojson(json.dumps(q['geometry'])) for q in f],object)); return shapely.union_all(shapely.transform(g,lambda c:np.stack(game(*c.T),1)))
def outlines(squares,which):
    rx=re.compile(r'"coordinates":(\[.*\])\},"prop'); o=[]
    n=SETS[which][0]
    for l in zipfile.ZipFile(f'{CACHE}/njbuildings/{n}.geojson.zip').open(n.split('/')[-1]+'.geojson'):
        i=l.find(b'[[[')
        if i<0: continue
        a,b=l[i+3:i+60].split(b',')[:2]; x,z=game(float(a),float(b.rstrip(b']')))
        if (int(x//400),int(z//400)) in squares: o.append([np.stack(game(*np.array(r).T),1)[:-1] for r in json.loads(rx.search(l.decode())[1])])
    return o
def main():
    ap=argparse.ArgumentParser(); ap.add_argument('set',nargs='?',default='west',choices=list(SETS)); ap.add_argument('--ground',default=f'{CACHE}/outside/w/in/ground.bin'); ap.add_argument('--heights'); ap.add_argument('--dry',action='store_true'); a=ap.parse_args(); a.heights=a.heights or f'{CACHE}/outside/{SETS[a.set][1]}'; t0=time.time(); say=lambda *q:print(f'{time.time()-t0:4.0f}s',*q,flush=True)
    f=f'{REPO}/assets/real/nyc/city.bin.gz'; z=gzip.open(f).read(); hl,=struct.unpack('<I',z[4:8]); H=json.loads(z[8:8+hl]); U=np.frombuffer(z,'<u2',offset=8+hl); T,x0,z0,q=H['tile'],H['x0'],H['z0'],H['q']
    if a.set in H: U=U[:H['tiles'][H[a.set]][2]]; H['tiles']=H['tiles'][:H[a.set]]
    if a.set=='west': H.pop('east',None)
    I=U.astype(np.int16) if U.dtype!=np.int16 else U; I=U.view('<i2'); old=[]; n=0
    for i,j,o,na,nl in H['tiles']:      # (what stands there already; for New Jersey west of the Hudson)
        cx,cz=x0+(i+.5)*T,z0+(j+.5)*T; west=a.set=='east' or cx<-3000
        for _ in range(na+nl):
            m=int(U[o])&4095; e=o+10+2*m
            if west: old.append(np.cumsum(I[o+10:e].reshape(-1,2).astype(float),0)/q+[cx,cz])
            for _ in range(int(U[o])>>12): e+=1+2*int(U[e])
            o=e; n+=1
    old=shapely.make_valid(np.array([shapely.Polygon(p) if len(p)>2 else shapely.Point(p[0]) for p in old],object)); tree=shapely.STRtree(old); say(n,'buildings in the file,',len(old),'to compare with')
    sq={tuple(map(int,k[:-3].split('_'))) for k in os.listdir(f'{REPO}/assets/real/nyc/squares/n')}; B=outlines(sq,a.set); say(len(B),'outlines on the squares')
    P=np.array([shapely.Polygon(b[0],b[1:]) for b in B],object); P=np.where(shapely.is_valid(P),P,shapely.buffer(P,0)); P=np.array([max(shapely.get_parts(p),key=lambda g:g.area) if p.geom_type!='Polygon' else p for p in P],object)
    if a.set=='east': g=city_line(); shapely.prepare(g); P=P[~shapely.intersects(g,shapely.centroid(P))]; say(len(P),'outside the city line')
    A=shapely.area(P); b=shapely.bounds(P); mid=np.floor(np.c_[b[:,0]+b[:,2],b[:,1]+b[:,3]]/800).astype(int).tolist(); small=(A<20)|np.array([tuple(k) not in sq for k in mid])      # (the squares of the middle of its box: fits.mjs)
    i,k=tree.query(P,'intersects'); ov=shapely.area(shapely.intersection(P[i],old[k])); m=np.bincount(i,ov,len(P)); dup=m>.25*A; keep=~small&~dup; say('left out:',int(small.sum()),'under 20 m2 or past the edge,',int((dup&~small).sum()),'where one stands'); P,A=P[keep],A[keep]
    G=Ground(a.ground); C2=shapely.get_coordinates(shapely.get_exterior_ring(P)); ix=np.repeat(np.arange(len(P)),shapely.get_num_coordinates(shapely.get_exterior_ring(P))); g=G(*C2.T); lo=np.full(len(P),np.inf); hi=-lo; ok=np.isfinite(g); np.minimum.at(lo,ix[ok],g[ok]); np.maximum.at(hi,ix[ok],g[ok]); bad=~np.isfinite(lo); say('no ground under',int(bad.sum())); P,A,lo,hi=(v[~bad] for v in(P,A,lo,hi))
    parts=[]
    def towers(b,w):      # a tall part on a low one: where the scan is near the top, by 4 m cells; the rest is as high as its middle point
        y=w[:,0]; lowq=y[(y>2)&(y<.6*top[b])]
        if len(lowq)<.3*len(y): return
        base=float(np.percentile(lowq,60)); hi_=y>max(base+7,.6*top[b])
        if top[b]-base<9 or hi_.sum()<6: return
        c=np.unique(np.floor(w[hi_,1:]/4).astype(int),axis=0); g=shapely.union_all(shapely.box(c[:,0]*4-.6,c[:,1]*4-.6,c[:,0]*4+4.6,c[:,1]*4+4.6)); q=[]
        for u in shapely.get_parts(g):
            u=shapely.oriented_envelope(u) if u.area>.6*shapely.oriented_envelope(u).area else u.simplify(3); u=shapely.intersection(shapely.buffer(u,-.6,join_style='mitre'),P[b])
            u=max(shapely.get_parts(u),key=lambda e:e.area) if u.geom_type!='Polygon' else u
            if u.is_empty or u.area<80 or (int((u.bounds[0]+u.bounds[2])//800),int((u.bounds[1]+u.bounds[3])//800)) not in sq: continue
            m=hi_&shapely.contains_xy(u,w[:,1],w[:,2])
            if m.sum()>=5: q.append((b,shapely.Polygon(u.exterior),float(np.percentile(y[m],85))))
        if q and sum(e[1].area for e in q)<.8*A[b]: parts.extend((*e,base) for e in q); top[b]=base
    top=np.full(len(P),np.nan); t2=shapely.STRtree(shapely.buffer(P,-.6)); F=glob.glob(a.heights+'/*.npz'); HP=[[] for _ in P]
    for f2 in F:
        d=np.load(f2); m=(d['cls']!=2)&(d['cls']!=9)&(d['nret']==1);      # (one echo: a roof; leaves give several)
        pt=shapely.points(d['x'][m],d['z'][m]); y=d['y'][m]; i,k=t2.query(pt,'intersects'); s=np.argsort(k,kind='stable'); k,y=k[s],np.c_[y,d['x'][m],d['z'][m]][i[s]]; u,c=np.unique(k,return_index=True)
        for b,v in zip(u,np.split(y,c[1:])): HP[b].append(v)
    for b,v in enumerate(HP):
        if v and sum(map(len,v))>=4:
            w=np.concatenate(v); w[:,0]-=lo[b]; v=np.sort(w[w[:,0]>2,0])
            if len(v)<4: continue
            top[b]=np.percentile(v,85); r=math.sqrt(A[b])      # (a roof's upper part, not a mast)
            if A[b]<260 and top[b]>.8*r+3 and np.percentile(v,75)-np.percentile(v,25)>2: top[b]=np.percentile(v,25)      # (tall for its size and not flat: a tree over a house)
            top[b]=min(top[b],5*r)
            if A[b]>700 and top[b]>18: towers(b,w)
    seen=np.isfinite(top); say(len(F),'pieces of scan: a height for',int(seen.sum()),'of',len(P)); guess=np.select([A<45,A<260,A<1200],[3.2,8.0,10.],9.); h=np.where(seen,np.clip(top,2.5,300),guess)
    if seen.any(): print('     heights, m, at 5 50 95 99.9%:',np.percentile(top[seen],[5,50,95,99.9]).round(1),' over 20 m:',int((top>20).sum()))
    mh=np.zeros(len(P)); say(len(parts),'towers on',len({e[0] for e in parts}),'lower ones')
    if parts: e=[q[0] for q in parts]; P=np.r_[P,np.array([q[1] for q in parts],object)]; h=np.r_[h,[q[2] for q in parts]]; mh=np.r_[mh,[q[3] for q in parts]]; lo,hi=np.r_[lo,lo[e]],np.r_[hi,hi[e]]; A=shapely.area(P)
    if a.dry: np.savez('/tmp/nj.npz' if 0 else f'{CACHE}/njbuildings/last.npz',h=h,A=A,x=shapely.centroid(P).__array__()); return
    c=shapely.get_coordinates(shapely.centroid(P)); ti,tj=np.floor((c[:,0]-x0)/T).astype(int),np.floor((c[:,1]-z0)/T).astype(int); by={}
    for b,k in enumerate(zip(ti.tolist(),tj.tolist())): by.setdefault(k,[]).append(b)
    tall=(h>=20)|((A>=2500)&(h>=10)); W=[U.astype(np.uint16).tobytes()]; off=len(U); H[a.set]=len(H['tiles'])
    def ring(R,cx,cz): Q=np.round((np.asarray(R.coords)[:-1]-[cx,cz])*q).astype(np.int64); Q=Q[np.r_[True,(np.diff(Q,axis=0)!=0).any(1)]]; d=Q.copy(); d[1:]=Q[1:]-Q[:-1]; assert abs(d).max()<32768; return d
    for (i,j),L in sorted(by.items()):
        cx,cz=x0+(i+.5)*T,z0+(j+.5)*T; L.sort(key=lambda b:(not tall[b],-h[b] if tall[b] else -A[b])); w=[]
        for b in L:
            p=shapely.orient_polygons(P[b]); ex=ring(p.exterior,cx,cz); hs=[ring(r,cx,cz) for r in p.interiors if shapely.Polygon(r).area>8][:15]
            w+=[len(ex)|len(hs)<<12,(2 if tall[b] else 0)|(1 if mh[b] else 0),round(h[b]*4),round(mh[b]*4),round(lo[b]*4),min(65535,round((hi[b]-lo[b])*4)),2 if A[b]<45 else 7,-4,0,0,*ex.ravel().tolist()]
            for r in hs: w+=[len(r),*r.ravel().tolist()]
        W.append((np.array(w,np.int64)&0xffff).astype('<u2').tobytes()); H['tiles'].append([i,j,off,int(tall[L].sum()),len(L)-int(tall[L].sum())]); off+=len(w)
    hd=json.dumps(H,separators=(',',':')).encode(); hd+=b' '*(-len(hd)%4); r=b'SKC1'+struct.pack('<I',len(hd))+hd+b''.join(W); open(f+'.new','wb').write(gzip.compress(r,1,mtime=0)); os.replace(f+'.new',f)
    dbl=len(set(by)&{(t[0],t[1]) for t in H['tiles'][:H['west']]}); say(len(P),'added,',int(tall.sum()),'tall, in',len(by),'tiles,',dbl,'of them squares the file has a tile for'); subprocess.check_call(['node','--import','./tools/test/node/setup.mjs','tools/bake/pieces.mjs','nyc'],cwd=REPO); say(os.path.getsize(f),'bytes')
if __name__=='__main__': main()
