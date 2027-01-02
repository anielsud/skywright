"""the street lamps anew along the new main roads, as the old ones stood: one every 41 m, by turns left and right, 1.7 m off the edge, looking at the road; none in a tunnel, on a bridge, on another road, by a track or in a house -> w/p/ (squares' placed parts, the rest of each as it is)"""
import os,sys,gzip,struct,json,numpy as np,shapely
sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld'); import newroads as n; from scipy.spatial import cKDTree
W=os.path.dirname(os.path.abspath(__file__))+'/w'; C=W+'/../home/.cache/skywright-real/nyc/planimetric/city/'; SQ=W+'/was'; os.makedirs(W+'/p',exist_ok=True); names=open(SQ+'/p/names.txt').read().split('\n'); me=names.index('road_lamp')
z=np.load(C+'plan/stations_base.npz'); q=np.load(C+'xsec/xsec.npz'); w=np.zeros(len(z['x']))
for a,b,v in zip(q['i0'],q['i1'],q['width']): w[a:b]=v
RB=json.load(open(C+'plan/roads_base.json')); X=np.c_[z['x'],z['z']]; lv=z['level']; L=[]
for r in RB:
    if r['cls'].split('_')[0] not in('primary','secondary','tertiary'): continue
    a,b=r['i0'],r['i1']; s=z['s'][a:b]; side=1
    for d in np.arange(20,s[-1]-8,41.):
        k=a+int(np.abs(s-d).argmin())
        if lv[max(a,k-3):k+4].any(): continue
        t=X[min(k+1,b-1)]-X[max(k-1,a)]; t/=np.hypot(*t); nr=np.array([-t[1],t[0]])*side; side=-side; L.append([*(X[k]+nr*(w[k]/2+1.7)),np.arctan2(-nr[0],-nr[1]),k])
L=np.array(L); T=cKDTree(X[lv<3]); ww=w[lv<3]; near=T.query_ball_point(L[:,:2],9); ok=np.array([all(np.hypot(*(X[lv<3][j]-p[:2]))>ww[j]/2+1. for j in v) for v,p in zip(near,L)]); B=np.load(W+'/ballast.npy').reshape(-1,3)[:,[0,2]]; ok&=cKDTree(B).query(L[:,:2])[0]>2.5
H=[np.reshape(b[6],(-1,2)) for b in json.load(open(__import__('os').path.expanduser('~') + '/Development/sw-loop/assets/real/lauterbrunnen/osm.json'))['buildings'] if len(b[6])>=6]; HT=shapely.STRtree(shapely.make_valid(shapely.polygons([shapely.linearrings(h) for h in H]))); i,_=HT.query(shapely.points(L[:,:2]),predicate='dwithin',distance=.6); ok[i]=False; L=L[ok]; print(len(ok),'places,',len(L),'lamps')
d=np.fromfile(W+'/redo.bin','<i4',); cell=np.floor(L[:,:2]/400).astype(int); put=0
def one(j):
    a,c,o=j; t=d[o+1:o+1+d[o]*11].reshape(-1,11); m=(cell==(a,c)).all(1); g=t[t[:,0]!=2]; h=n.Sheet(g).at((L[m,0]-a*400)*100,(L[m,1]-c*400)*100)/100; return (a,c),np.c_[L[m,0],h,L[m,1],L[m,2]][np.isfinite(h)]
J=[]; o=0; some=set(map(tuple,cell.tolist()))
for a,c in np.fromfile(W+'/list2.bin','<i4').reshape(-1,2).tolist():
    if (a,c) in some: J.append((a,c,o))
    o+=1+d[o]*11; o+=1+d[o]*11
import multiprocessing; by=dict(multiprocessing.get_context('fork').Pool(5).map(one,J,chunksize=8))
have={tuple(map(int,f[:-3].split('_'))) for f in os.listdir(SQ+'/p') if f.endswith('.gz')}; nw=0
for a,c in sorted(have|set(by)):
    f=f'{SQ}/p/{a}_{c}.gz'; P=by.get((a,c),np.zeros((0,4)))
    if (a,c) in have:
        b=gzip.decompress(open(f,'rb').read()); mark,_,_,base,ns,m,nt=struct.unpack_from('<IiifIII',b); sets=[list(struct.unpack_from('<HBBI',b,28+8*k)) for k in range(ns)]; at=28+8*ns; v=np.frombuffer(b,np.uint8,16*m,at).reshape(8,2,m).astype(np.uint16); v=v[:,0]|v[:,1]<<8; q_=np.cumsum((v>>1)^(0-(v&1)).astype(np.uint16),1,dtype=np.uint16); tail=b[at+16*m:]; keep=np.ones(m,bool); e=0; was=False
        for s in sets:
            if s[0]==me: keep[e:e+s[3]]=False; was=True
            e+=s[3]
        sets=[s for s in sets if s[0]!=me]; q_=q_[:,keep]
        if not was and not len(P): continue
        if len(P) and not len(sets): base=float(np.float32(np.floor(P[:,1].min())))
        elif len(P) and P[:,1].min()<base: low=float(np.float32(np.floor(P[:,1].min()))); q_[1]=(q_[1].astype(int)+round((base-low)*160)).astype(np.uint16); base=low
    else: mark_=None; base=float(np.float32(np.floor(P[:,1].min()))); sets=[]; q_=np.zeros((8,0),np.uint16); tail=b''; nt=0
    assert nt==0 or not len(tail)==0
    if len(P):
        y=(P[:,1]-base)*160
        if y.min()<0 or y.max()>65535: print('too high for its square',a,c,y.min(),y.max()); P=P[(y>=0)&(y<65535)]; y=(P[:,1]-base)*160
        o_=np.argsort(P[:,0]); P=P[o_]; y=y[o_]; k=len(P); new=np.stack([np.round((P[:,0]-a*400)*160),np.round(y),np.round((P[:,2]-c*400)*160),np.round(P[:,3]/(2*np.pi)*65536)%65536,np.full(k,1000),np.full(k,1000),np.full(k,1000),np.full(k,32768)]).astype(np.int64).astype(np.uint16); q_=np.c_[q_,new]; sets.append([me,0,0,k]); put+=k
    if not sets: nw+=1; open(f'{W}/p/{a}_{c}.none','w').close(); continue
    dd=np.diff(q_,axis=1,prepend=np.zeros((8,1),np.uint16)).astype(np.uint16); zz=(dd<<1).astype(np.uint16)^(dd.astype(np.int16)>>15).astype(np.uint16); M=struct.unpack('<I',gzip.decompress(open(f'{SQ}/p/'+sorted(x for x in os.listdir(SQ+"/p") if x.endswith(".gz"))[0],'rb').read())[:4])[0]
    b=struct.pack('<IiifIII',M,a,c,base,len(sets),q_.shape[1],nt)+b''.join(struct.pack('<HBBI',*t) for t in sets)+b''.join((v&255).astype(np.uint8).tobytes()+(v>>8).astype(np.uint8).tobytes() for v in zz)+tail; open(f'{W}/p/{a}_{c}.gz','wb').write(gzip.compress(b,9,mtime=0))
print(put,'put,',nw,'squares with none left')
