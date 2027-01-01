"""jnet.py : the Jungfrau's roads into the tables New York's street step reads (plan/stations_base.npz, plan/roads_base.json, xsec/xsec.npz under home/). Lines: the map's (OpenStreetMap), each moved sideways onto the level bench the
survey shows it on, 4 m at most. Heights: on the ground the survey's (2 m); a bridge or a tunnel evenly between its two ends. Lanes: the map's, else two; widths: the map's, else by class, as such roads are built there."""
import json,os,sys,time,collections,numpy as np
from scipy.ndimage import gaussian_filter1d
sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld'); from common import *; from alti import at as survey
H=os.path.expanduser('~/.cache/skywright-real/lauterbrunnen/roads/home/.cache/skywright-real/nyc/planimetric/city'); STEP=2.55; T0=time.time(); say=lambda *a:print('%4.0fs'%(time.time()-T0),*a,flush=True)
WIDE={'motorway':7.5,'motorway_link':5,'trunk':7.6,'trunk_link':5,'primary':7.2,'primary_link':5,'secondary':6.8,'secondary_link':4.6,'tertiary':6.2,'tertiary_link':4.6,'unclassified':5.,'residential':5.4,'living_street':5.}
W=roads(); ids={}; say('ways',len(W))
for w in W: w['n']=[ids.setdefault(k,len(ids)) for k in w['key']]; w['one']=w['tags'].get('oneway') in('yes','1','true','-1') or w['tags'].get('junction')=='roundabout' or w['cls'] in('motorway','motorway_link') and w['tags'].get('oneway')!='no'
for w in W:
    if w['tags'].get('oneway')=='-1': w['P']=w['P'][::-1]; w['n']=w['n'][::-1]
deg=collections.Counter(n for w in W for n in w['n']); ends=collections.defaultdict(list)
for i,w in enumerate(W):
    for e in(0,-1): ends[w['n'][e]].append((i,e))
# ways that carry on as one road
name=lambda w:w['tags'].get('name') or ''
used=set(); roads_=[]
def nxt(i,e):      # (the way that goes on from way i's end e: -> (way, runs forward when walked away from there))
    n=W[i]['n'][e]; v=ends[n]
    if deg[n]!=2 or len(v)!=2: return None
    j,f=v[0] if v[1]==(i,e) else v[1]; a,b=W[i],W[j]
    if j==i or a['cls']!=b['cls'] or a['one']!=b['one'] or name(a)!=name(b) or a['one'] and (e==-1)==(f==-1): return None
    return j,f==0
for i in range(len(W)):
    if i in used: continue
    chain=[(i,True)]; used.add(i)
    for side in(1,0):
        while True:
            j,f=chain[-1] if side else chain[0]; q=nxt(j,(-1 if f else 0) if side else (0 if f else -1))
            if not q or q[0] in used: break
            used.add(q[0]); chain.append((q[0],q[1])) if side else chain.insert(0,(q[0],not q[1]))
    roads_.append(chain)
say('roads',len(roads_))
cols=collections.defaultdict(list); RB=[]; Y=collections.defaultdict(list); n0=0; top=len(ids); moved=[]; tight=[]
def lanes(w):
    try: return int(float(w['tags'].get('lanes','0').split(';')[0]))
    except ValueError: return 0
def width(w,n):
    try: v=float(w['tags'].get('width','').replace('m','').strip()); 
    except ValueError: v=0
    d=WIDE[w['cls']]; d+=max(n-(1 if w['one'] else 2),0)*3.2; d=d if not w['one'] or 'link' in w['cls'] or w['cls']=='motorway' else 4.4+max(n-1,0)*3.1
    return v if d*.7<v<d*1.5 else d
import shapely
from scipy.ndimage import maximum_filter1d
import pickle; HO=shapely.from_wkb(pickle.load(open(os.path.expanduser('~/.cache/skywright-real/lauterbrunnen/roads/w/homes.pkl'),'rb'))); HT=shapely.STRtree(HO); HB=shapely.boundary(HO); AIR=.6
def room(Q):      # (how far each point is from the nearest house's wall, less than 0 inside one; 99 where none is near)
    p=shapely.points(Q); d=np.full(len(p),99.); q,j=HT.query(p,predicate='dwithin',distance=9); e=shapely.distance(p[q],HB[j]); e=np.where(shapely.intersects(p[q],HO[j]),-e,e); np.minimum.at(d,q,e); return d
LAKE=562.1
def bench(P,T,free,fast,half=0):      # (how far each point is moved to its left, so that the survey is level across the road there)
    n=len(P); O=np.arange(-4,4.01,.5); N=np.c_[T[:,1],-T[:,0]]; Q=P[:,None]+N[:,None]*np.arange(-6.5,6.51,.5)[None,:,None]; h=survey(Q[...,0].ravel(),Q[...,1].ravel()).reshape(n,-1)
    if not np.isfinite(h).all(): return np.zeros(n)
    k=5; c=np.abs(h[:,2*k:]-h[:,:-2*k])/5.; c=gaussian_filter1d(c,3,axis=0)*10+.22*np.abs(O)+(4*maximum_filter1d(np.maximum(half+AIR-room((P[:,None]+N[:,None]*O[None,:,None]).reshape(-1,2)).reshape(n,-1),0),3,axis=0) if half else 0); c[~free]=np.where(O==0,0,1e3); best=c[0].copy(); back=np.zeros((n,len(O)),int)
    for i in range(1,n):
        J=np.stack([np.r_[np.inf,best[:-1]]+.35,best,np.r_[best[1:],np.inf]+.35]); q=J.argmin(0); back[i]=np.arange(len(O))+q-1; best=J.min(0)+c[i]
    j=int(best.argmin()); o=np.zeros(n)
    for i in range(n-1,-1,-1): o[i]=O[j]; j=back[i][j] if i else j
    return gaussian_filter1d(o,5,mode='nearest')*np.minimum(1,gaussian_filter1d(free.astype(float),4,mode='nearest')) if fast else o
FIELD=[(-310,155,-955,955),(-310,475,-955,325),(-230,30,930,1235),(-230,30,-1120,-930)]      # (the game's own airfield, kern/airportPlan.h: streets end at its fence)
def field(P):
    m=11; return np.any([(P[:,0]>a-m)&(P[:,0]<b+m)&(P[:,1]>c-m)&(P[:,1]<d+m) for a,b,c,d in FIELD],0)
def aside(P):      # (a road along the airfield's east fence, a few m too near it: moved that much out, not cut in pieces)
    i=(P[:,0]>465)&(P[:,0]<488)&(P[:,1]>-960)&(P[:,1]<330); j=np.flatnonzero(i)
    if len(j)<2 or np.ptp(P[j,1])<40: return P
    P=P.copy(); P[j,0]=488; d=np.r_[True,np.hypot(*np.diff(P,axis=0).T)>.5]; return P if d.all() else np.c_[gaussian_filter1d(P[:,0],3,mode='nearest'),P[:,1]]
def nodes():      # (a junction with a house on it: to where there is most room, 5 m at most -> how far each is moved)
    at={}; hw=collections.defaultdict(float)
    for w in W:
        for n,p in zip(w['n'],w['P']):
            if deg[n]>1: at[n]=p; hw[n]=max(hw[n],width(w,max(lanes(w),1 if w['one'] else 2))/2)
    K=list(at); P=np.array([at[k] for k in K]); h=np.array([hw[k] for k in K])+1.; i=np.flatnonzero(room(P)<h); g=np.arange(-5,5.01,.5); G=np.stack(np.meshgrid(g,g),-1).reshape(-1,2); G=G[np.hypot(*G.T)<=5]
    r=room((P[i][:,None]+G[None]).reshape(-1,2)).reshape(len(i),-1); c=4*np.maximum(h[i][:,None]-r,0)+.5*np.hypot(*G.T); j=c.argmin(1); D={K[k]:G[q] for k,q in zip(i,j) if np.hypot(*G[q])>.3}; say('junctions with a house on them',len(i),'moved',len(D)); return D
MOVE=nodes()
def shifted(P,s,S,nn):
    P=P.copy()
    for n,v in zip(nn,S):
        if n in MOVE: u=np.clip(1-np.abs(s-v)/22,0,1); P+=MOVE[n]*(u*u*(3-2*u))[:,None]
    return P
for chain in roads_:
    X=[];nn=[];wi=[]
    for k,(i,f) in enumerate(chain):
        p,n=W[i]['P'],W[i]['n']; p,n=(p,n) if f else (p[::-1],n[::-1]); p,n=(p[1:],n[1:]) if k else (p,n); X.append(p);nn+=list(n);wi+=[k]*len(p)
    X=np.concatenate(X); wi=np.array(wi); S=np.r_[0,np.cumsum(np.hypot(*np.diff(X,axis=0).T))]; L=S[-1]; ins=(np.abs(X)<HALF).all(1)
    if L<2: continue
    s=np.linspace(0,L,max(int(round(L/STEP)),1)+1); P=np.c_[np.interp(s,S,X[:,0]),np.interp(s,S,X[:,1])]; k=wi[np.clip(np.searchsorted(S,s-1e-9,'right'),1,len(S)-1)]; P=aside(shifted(P,s,S,nn)); g=(np.abs(P)<HALF).all(1)&~field(P); e=np.flatnonzero(np.diff(np.r_[0,g.astype(int),0]))
    lev=np.zeros(len(s),np.int8)
    for j,(i,f) in enumerate(chain):
        t=W[i]['tags']; lev[k==j]=3 if t.get('tunnel','no')!='no' or t.get('covered')=='yes' else 2 if t.get('bridge','no')!='no' else 0
    for a,b in zip(e[::2],e[1::2]):
        if (b-a)*STEP<12 and not(a==0 and b==len(s)): continue
        m=b-a; s0=s[a]; row=len(RB); c=slice(a,b); z=[(n,float(v)-s0) for n,v in zip(nn,S) if s0-1e-6<=v<=s[b-1]+1e-6]
        if a: z.insert(0,(top,0.)); top+=1
        if b<len(s): z.append((top,float(s[b-1]-s0))); top+=1
        p=P[c]; t=np.gradient(p,axis=0) if m>1 else np.array([[1.,0]]); t/=np.maximum(np.hypot(*t.T),1e-9)[:,None]; free=np.ones(m,bool); lv=lev[c]
        for n,v in z:
            if deg[n]>1 and sum(q==n for q in nn)<deg[n]: free[np.abs(s[c]-s0-v)<STEP*.6]=False
        for q in np.flatnonzero(lv>0): free[max(0,q-2):q+3]=False
        cls=W[chain[0][0]]['cls']
        if m>8: w_=W[chain[0][0]]; o=bench(p,t,free,True,width(w_,max(lanes(w_),1 if w_['one'] else 2))/2); moved.append(np.abs(o)); p=p+np.c_[t[:,1],-t[:,0]]*o[:,None]
        sn=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; z=[(n,float(np.interp(v,s[c]-s0,sn))) for n,v in z]; t=np.gradient(p,axis=0) if m>1 else t; t/=np.maximum(np.hypot(*t.T),1e-9)[:,None]
        w0=W[chain[0][0]]; RB.append(dict(row=row,net_id=row,key=str(w0['id']),ways=[W[i]['id'] for i,_ in chain],name=name(w0),ref=w0['tags'].get('ref',''),cls=cls,oneway=bool(w0['one']),ring=bool(nn[0]==nn[-1] and m==len(s)),length=round(float(sn[-1]),2),boro='outside',i0=int(n0),i1=int(n0+m),nodes=[int(n) for n,_ in z],node_s=[round(v,2) for _,v in z],node_ll=[],jcut_nodes=[],cuts=[]))
        sg=np.array([1 if f else -1 for _,f in chain])[k[c]]*np.array([W[i]['id'] for i,_ in chain])[k[c]]
        for key,v in(('road',np.full(m,row)),('s',sn),('x',p[:,0]),('z',p[:,1]),('tx',t[:,0]),('tz',t[:,1]),('way',sg),('s_way',sn),('level',lv),('hidden',(lv==3).astype(np.int8)),('boro',np.full(m,5))): cols[key].append(v)
        kk=k[c]; q=np.r_[0,np.flatnonzero(np.diff(kk))+1,m]
        rm=room(p); cutt=[]      # (between houses a road is as wide as they leave room for, 3.6 m at least, the whole stretch through)
        for u,v in zip(q[:-1],q[1:]):
            w=W[chain[kk[u]][0]]; l_=lanes(w); wd=width(w,max(l_,1 if w['one'] else 2)); al=np.where(lv[u:v]>0,99,2*(rm[u:v]-.35)); i=np.flatnonzero(al<wd-.3)
            if not len(i) or wd<4: cutt.append((u,v,None)); continue
            g=np.split(i,np.flatnonzero(np.diff(i)>20)+1); at=u
            for x in g:
                a_,b_=u+max(x[0]-4,0),min(u+x[-1]+5,v); a_=u if a_-u<12 else a_; b_=v if v-b_<12 else b_
                if a_>at: cutt.append((at,a_,None))
                elif cutt and a_<at: a_=at
                nw=float(np.clip(np.floor(np.quantile(al[x],.15)*5)/5,3.6,wd)); cutt.append((a_,b_,nw)) if b_>a_ else None; at=max(at,b_)
            if at<v: cutt.append((at,v,None))
        for u,v,nw in cutt:
            w=W[chain[kk[u]][0]]; n=lanes(w); src=0 if n else 2; n=n or (2 if w['cls']=='motorway' else 1 if w['one'] else 2); n=max(n,1 if w['one'] else 2); wd=width(w,n); wd=wd if nw is None else nw; tight.append((v-u)*STEP) if nw else None
            for key,val in(('road',row),('i0',n0+u),('i1',n0+v),('s0',sn[u]),('s1',sn[v-1]),('level',int(np.bincount(lv[u:v]).argmax())),('lanes',n),('lanes_src',src),('oneway',bool(w['one'])),('width',wd),('w_meas',wd),('n_meas',9),('n_st',v-u),('key',str(w['id'])),('name',name(w)),('cls',w['cls'])): Y[key].append(val)
        n0+=m
A={k:np.concatenate(v) for k,v in cols.items()}; mv=np.concatenate(moved); say('roads',len(RB),'%.0f km'%(sum(r['length'] for r in RB)/1000),'stations',n0,'moved onto the bench over 1 m: %.0f%%, over 2 m: %.0f%%'%(100*np.mean(mv>1),100*np.mean(mv>2)))
# ---- heights
from game import at as ground; h=ground(A['x'],A['z']).astype(float); lv=A['level']; ro=A['road']; say('no survey under',int((~np.isfinite(h)).sum())); say('lifted clear of the lakes (561): %.1f km'%((h<LAKE).sum()*STEP/1000)); h=np.where(h<LAKE,LAKE,h); h[lv>0]=np.nan
for d in(1,2): q=np.flatnonzero((ro[d:]==ro[:-d])&((lv[d:]>0)!=(lv[:-d]>0))); [h.__setitem__(j,np.nan) for i in q for j in(i,i+d) if lv[j]==3]
from scipy.sparse import coo_matrix,diags; from scipy.sparse.linalg import spsolve; from scipy.sparse.csgraph import connected_components
AT=collections.defaultdict(list)
for r in RB:
    a,b=r['i0'],r['i1']
    for n,sn in zip(r['nodes'],r['node_s']): AT[n].append(a+int(np.abs(A['s'][a:b]-sn).argmin()))
I=np.flatnonzero(ro[1:]==ro[:-1]); J=I+1; V=np.full(len(I),1/STEP); a_=[(v[0],k) for v in AT.values() for k in v[1:]]; I=np.r_[I,[q[0] for q in a_]].astype(int); J=np.r_[J,[q[1] for q in a_]].astype(int); V=np.r_[V,np.full(len(a_),20.)]; n=len(h)
Mx=coo_matrix((np.r_[V,V],(np.r_[I,J],np.r_[J,I])),shape=(n,n)).tocsr(); un=np.flatnonzero(~np.isfinite(h)); Dg=np.asarray(Mx.sum(1)).ravel(); kn=np.where(np.isfinite(h),h,0.); nc,cc=connected_components(Mx,directed=False); ok=np.zeros(nc,bool); ok[cc[np.isfinite(h)]]=True; un=un[ok[cc[un]]]; h[un]=spsolve((diags(Dg)-Mx)[un][:,un].tocsc(),(Mx@kn)[un]); say('laid between known ends: %.1f km'%(len(un)*STEP/1000),'none',int((~np.isfinite(h)).sum()))
E_=np.r_[0,np.flatnonzero(np.diff(ro))+1,n]
for turn in range(3):      # (every road evened along itself; where roads meet, one height)
    for a,b in zip(E_[:-1],E_[1:]): h[a:b]=gaussian_filter1d(h[a:b],3 if turn else 4,mode='nearest')
    for v in AT.values():
        if len(v)>1:
            t=np.mean(h[v])
            for k in v:
                d=t-h[k]; a,b=E_[ro[k]],E_[ro[k]+1]; q=np.arange(max(a,k-10),min(b,k+11)); h[q]+=d*np.clip(1-np.abs(q-k)/10.5,0,1)
# no steeper than such roads are: where a stretch is, both its ends give way, over and over, whatever is joined to them too (the game's ground has steps where an old road's wall stood)
def eased(h,turns=6000):
    big=np.isin([r['cls'] for r in RB],['motorway','motorway_link','trunk','trunk_link','primary','secondary'])[ro]; p=np.flatnonzero(ro[1:]==ro[:-1]); most=np.where(big[p],.14,.22)*STEP; cnt=np.maximum(np.bincount(np.r_[p,p+1],minlength=n),1); N_=[v for v in AT.values() if len(v)>1]; jn=np.concatenate(N_); gi=np.repeat(np.arange(len(N_)),[len(v) for v in N_]); gc=np.bincount(gi); h=h.copy()
    for t in range(turns):
        d=h[p+1]-h[p]; o=np.sign(d)*np.maximum(np.abs(d)-most,0)
        if t%50==0 and np.abs(o).max()<.01: break
        h+=(np.bincount(p,o,n)-np.bincount(p+1,o,n))/cnt*.9; h[jn]=(np.bincount(gi,h[jn])/gc)[gi]
    say('eased in',t,'turns'); return h
was=h.copy(); h=eased(h)
for a,b in zip(E_[:-1],E_[1:]): h[a:b]=gaussian_filter1d(h[a:b],2.5,mode='nearest')
for v in AT.values():
    if len(v)>1:
        t=np.mean(h[v])
        for k in v: d=t-h[k]; a,b=E_[ro[k]],E_[ro[k]+1]; q=np.arange(max(a,k-10),min(b,k+11)); h[q]+=d*np.clip(1-np.abs(q-k)/10.5,0,1)
say('off the ground by the easing: over 1 m %.1f km, over 3 m %.1f km, most %.1f m'%(*[(np.abs(h-was)>q).sum()*STEP/1000 for q in(1,3)],np.abs(h-was).max())); W8=np.argsort(-np.abs(h-was))[::400][:12]; say('  at',[(round(A['x'][k]),round(A['z'][k]),round(float(h[k]-was[k]),1)) for k in W8])
TIE=os.path.expanduser('~/.cache/skywright-real/lauterbrunnen/roads/w/cross.json')      # (cross.py: where a road crosses a railway on one level, or must clear one: the network round it bends to that, the further the more it is off)
if os.path.exists(TIE):
    from scipy.spatial import cKDTree
    tie=json.load(open(TIE)); k=np.array([t[0] for t in tie]); e=np.array([t[1] for t in tie])-h[k]; X=np.c_[A['x'],A['z']]; d,q=cKDTree(X[k]).query(X); ell=np.clip(9*np.abs(e[q]),25,170); w=np.zeros(n); w[k]=1e4; hold=(STEP/ell)**2/STEP
    c=spsolve((diags(Dg)-Mx+diags(hold+w)).tocsc(),w*np.bincount(k,e,n)/np.maximum(np.bincount(k,minlength=n),1)); h+=c; say('tied to railways',len(tie),'moved over 10 cm: %.1f km, most %.1f m'%((np.abs(c)>.1).sum()*STEP/1000,np.abs(c).max()),'left at the ties, m: %.2f'%np.abs(h[k]-[t[1] for t in tie]).max())
g=np.abs(np.diff(h))[ro[1:]==ro[:-1]]/STEP; bad=np.flatnonzero((np.abs(np.diff(h))/STEP>.3)&(ro[1:]==ro[:-1])); say('over 30%% at'%(),[(round(A['x'][k]),round(A['z'][k])) for k in bad[::max(1,len(bad)//12)]]); say('grade: median %.1f%%, 99%% %.1f%%, most %.0f%%'%(100*np.median(g),100*np.quantile(g,.99),100*g.max()))
f=np.zeros(n,np.int8); os.makedirs(H+'/plan',exist_ok=True); os.makedirs(H+'/xsec',exist_ok=True)
np.savez(H+'/plan/stations_base.npz',road=ro.astype(np.int32),s=A['s'].astype(np.float32),x=A['x'],z=A['z'],tx=A['tx'].astype(np.float32),tz=A['tz'].astype(np.float32),way=A['way'].astype(np.int64),s_way=A['s_way'].astype(np.float32),level=lv.astype(np.int8),hidden=A['hidden'].astype(np.int8),boro=A['boro'].astype(np.int8),h=h.astype(np.float32),h_src=f,h_kind=f,smp=np.zeros(n,np.int64),on_smp=f.astype(bool),cut_after=f.astype(bool),in_scope=np.ones(n,bool))
json.dump(RB,open(H+'/plan/roads_base.json','w')); m=len(Y['i0']); F=np.float32; z8=np.zeros(m,np.int8); zf=np.zeros(m,F); T=dict(road=np.int32,i0=np.int64,i1=np.int64,s0=F,s1=F,level=np.int8,lanes=F,lanes_src=np.int8,oneway=bool,width=F,w_meas=F,n_meas=np.int32,n_st=np.int32)
o={k:np.array(v,T[k]) if k in T else np.array(v) for k,v in Y.items()}; o.update(kind=z8,level_mix=zf,park_r=z8,park_l=z8,park_src=z8,median=zf,median_off=zf,median_src=z8,w_src=z8,w_why=z8,offset=zf,taper_next=zf,taper_s0=zf,taper_s1=zf,rule=z8,w_first=zf,cut_meet=z8,w_meas_iqr=zf,shared=zf,bend=zf,beside=zf); np.savez(H+'/xsec/xsec.npz',**o); say('pieces',m,'narrowed between houses: %d, %.1f km'%(len(tight),sum(tight)/1000))
