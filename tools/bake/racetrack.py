"""The race circuit at Floyd Bennett Field, New York (#1003): its road, its dirt and its hills cut into the squares' ground.

The plan's numbers are here and nowhere else. Three laps over the same ground: the full one, a short one (a link from after corner 4 to corner 10), and rallycross (off the road after corner 3, over dirt, back on before corner 12).
The field is flat at about 4 m; the hills are land: each road at its own height, and between them and the flat ground round them a surface as smooth as it can be (solved on a 5 m grid).

  sh tools/bake/squares.sh assets/real/nyc/squares --soft W/soft.bin --of W/list.bin            (W: any folder. `racetrack.py W list` first)
  <python> tools/bake/racetrack.py W clear           cover.png, lots.bin.gz: no woods by the track, no parked cars on it (again after lots.py; then canopy.py nyc)
  <python> tools/bake/racetrack.py W list            W/list.bin: which squares
  <python> tools/bake/racetrack.py W lay             W/lay.bin: the triangles that go and those that come; W/track.json: the laps' lines, for looking and for the checks
                                                     and assets/real/nyc/track.bin.gz: the same road, dirt and gravel again, near by, with what the close look needs at each corner (skin; drawn over the squares by kern/track.h)
  sh tools/bake/squares.sh assets/real/nyc/squares --lay W/lay.bin --of W/list.bin --to W/s     (then copy W/s over assets/real/nyc/squares, and squares_index.mjs as lots.py says)

It starts from squares without a circuit: `git show` the ones before it to make it again. Python: with numpy, scipy and shapely 2.1.
"""
import json,os,sys,time
import numpy as np,shapely
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter,gaussian_filter1d
from scipy.sparse import csr_matrix
from scipy.sparse.linalg import cg
from scipy.spatial import Delaunay,cKDTree
REPO=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..')); SIDE=400
# ---- the plan. Its frame: metres from MID on the map, u to the right along (cos TURN, sin TURN), v down along (-sin TURN, cos TURN)
MID,TURN=(10000.,18050.),np.radians(32)
C12,C1,C2,C3,C4=(-615,440,55),(-852,-610,34),(-690,-490,48),(-540,-610,85),(-50,-540,105)
C10,C11=(-120,200,125),(-330,375,130)
FULL=[C12,C1,C2,C3,C4,(92,15,38),(645,-430,24),(605,105,95),(300,95,110),(130,290,100),C10,C11]    # corners: where the straights either side would meet, and the bend's radius
SHORT=[C12,C1,C2,C3,C4,(45,-200,70),C10,C11]
RALLY=[C12,C1,C2,C3,(-335,-581,42),(-120,-262,78),(-455,-95,68),(-170,95,72),(-245,262,60),(-415,394,70)]
BASE=4.45                                                                                               # the lowest the road lies, m over the sea (the field about it: 3.5 to 4.3)
HIGH=[(0,0,2.6),(0,130,2.6),(0,260,2.6),(0,400,2.6),(0,540,2.6),(1,-190,0),(1,0,3),(2,0,16.5),(3,20,25.5),(3,200,21.5),(4,0,12),(4,250,7.5),(5,0,4),(5,330,7.5),(6,-10,18),(6,100,16.5),(7,-60,3),(8,-60,0),(8,40,1),(9,0,17),(10,-25,33),(10,110,32),(11,0,16.5)]  # over BASE: (corner of FULL, metres past it, m)
LINK=[(5,140,14.5),(5,260,23.5),(5,345,29.8),(5,400,32.4)]                                                   # of SHORT's link
DIRTY=[(4,110,15),(5,0,4),(5,170,2),(6,0,5),(6,140,1.5),(7,0,4),(8,0,14.5)]                              # the same of RALLY's dirt
OPEN=[[(-800,-420),(-600,-420),(-490,250),(-640,250)],[(-960,-330),(-840,-330),(-700,360),(-800,360)],[(-1010,-760),(-800,-760),(-780,-640),(-1010,-600)]]   # open grass besides: the pits and paddock, the main stand, the first corner's stand
ROAD_W,DIRT_W,TILT=7.,6.5,(8.,1/38)                                                                    # half widths; how much a bend is banked: percent at most, reached at this curvature (1/m)
LINE_W=15                                                                                               # cm: the white lines along the edges
VERGE=5.                                                                                                # m beside a road that keep its slope
# beside the start's straight, which is level there: (metres round the full lap, from and to; metres right of its middle, from and to). kern/raceway.h stands the buildings on them
LEVEL=BASE+2.6; PADS=[(203,522,7,96),(283,477,-62,-7)]                                                     # level ground: the pits and paddock; the main stand
LANE=[(118,6.4),(150,9.),(205,18.5),(522,18.5),(600,12.),(660,6.4)]; LANE_W=5.                          # the pit lane, as the outer edge of its asphalt: (metres round, metres right); how wide it is, but where it leaves and joins
APRON,PADDOCK,UNDER,STRIP=(212,512,18.5,30.6),(212,512,30.6,92),(290,470,-56,-12.5),(205,522,6.6,13.5)  # concrete before the garages; behind them, under them; under the stand; between track and lane
ROAD,GROUND,DIRT,GRAVEL=1,0,20,16                                                                              # (kern/squares.h's kinds)

def to_map(p): p=np.asarray(p,float); c,s=np.cos(TURN),np.sin(TURN); return np.stack([MID[0]+p[...,0]*c-p[...,1]*s,MID[1]+p[...,0]*s+p[...,1]*c],-1)
def line(P,step=2.):          # a lap: its middle line, a point about every `step` m -> x, z (plan frame), how much it bends (1/m, to the right > 0), metres from its start
    P=np.array(P,float); n=len(P); S=[]
    for i in range(n):
        a,b,c=P[i-1,:2],P[i,:2],P[(i+1)%n,:2]; r=P[i,2]; e,f=(b-a)/np.hypot(*(b-a)),(c-b)/np.hypot(*(c-b)); w=np.arccos(np.clip(e@f,-1,1)); t=r*np.tan(w/2); s=np.sign(e[0]*f[1]-e[1]*f[0]); S.append((b-e*t,b+f*t,b-e*t+s*r*np.array([-e[1],e[0]]),r,w,s,t))
    o=[]
    for i in range(n):
        p,q,m,r,w,s,t=S[i]; x=S[(i+1)%n]; assert t+x[6]<np.hypot(*(P[(i+1)%n,:2]-P[i,:2])),(i,'its bends overlap'); a=np.arctan2(*(p-m)[::-1]); k=max(3,round(r*w/step)); o+=[(*(m+r*np.array([np.cos(a+s*w*j/k),np.sin(a+s*w*j/k)])),s/r) for j in range(k)]; k=max(1,round(np.hypot(*(x[0]-q))/step)); o+=[(*(q+(x[0]-q)*j/k),0) for j in range(k)]
    o=np.array(o); d=np.hypot(*(np.roll(o[:,:2],-1,0)-o[:,:2]).T); return o[:,:2],o[:,2],np.cumsum(d)-d,d.sum()
def heights(L,P,knots,soft=55):
    p,_,s,T=L; k=[]
    for c,off,h in knots: k.append(((s[np.hypot(*(p-P[c][:2]).T).argmin()]+off)%T,h))
    k.sort(); a,b=np.array(k).T; u=np.arange(0,T,2.); h=PchipInterpolator(np.r_[a-T,a,a+T],np.r_[b,b,b])(u); return np.interp(s,np.r_[u,T],np.r_[(h:=gaussian_filter1d(h,soft/2/2.4,mode='wrap')),h[0]])
def laps():                   # -> name: middle line on the plan, its heights (m over the sea), how it is banked (rise per metre to the right), dirt or not, metres, whole length
    o={}; F=line(FULL); h=heights(F,FULL,HIGH); tree=cKDTree(F[0])
    def bank(L): return -np.clip(gaussian_filter1d(L[1],12,mode='wrap')/TILT[1],-1,1)*TILT[0]/100     # (the outside of a bend is the higher)
    o['full']=dict(p=F[0],h=h,b=bank(F),dirt=np.zeros(len(h),bool),s=F[2],T=F[3])
    for name,P in (('short',SHORT),('rally',RALLY)):
        L=line(P); d,i=tree.query(L[0]); on=d<1.2; q=h[i].copy(); b=bank(L); b[on]=o['full']['b'][i[on]]; s,T=L[2],L[3]
        ks=[(s[np.hypot(*(L[0]-P[c][:2]).T).argmin()]+off,m) for c,off,m in (DIRTY if name=='rally' else LINK)]; a=np.r_[s[on],[k[0] for k in ks]]; v=np.r_[h[i[on]],[k[1] for k in ks]]; j=a.argsort(); a,v=a[j],v[j]; q[~on]=PchipInterpolator(np.r_[a-T,a,a+T],np.r_[v,v,v])(s[~on])
        g=gaussian_filter1d(q,6,mode='wrap'); near=np.clip(d/8,0,1); q=np.where(on,q,q+(g-q)*near)
        # where the two roads still overlap, this one lies in the other's surface
        w=np.clip((d-14)/18,0,1); w=w*w*(3-2*w); n=np.stack([np.gradient(F[0][:,0]),np.gradient(F[0][:,1])],-1); n/=np.hypot(*n.T)[:,None]; side=((L[0]-F[0][i])*np.stack([-n[i,1],n[i,0]],-1)).sum(1); q=q*w+(h[i]+side*o['full']['b'][i])*(1-w); r=right(L[0]); lie=lambda e:(lambda x:(lambda j:h[j]+((x-F[0][j])*right(F[0])[j]).sum(1)*o['full']['b'][j])(tree.query(x)[1]))(L[0]+r*e); b=b*w+(lie(5.)-lie(-5.))/10*(1-w)
        o[name]=dict(p=L[0],h=q,b=b,dirt=(~on)&(name=='rally'),s=s,T=T)
    for l in o.values(): l['h']=l['h']+BASE
    for n,P in (('full',FULL),('short',SHORT),('rally',RALLY)): o[n]['k']=line(P)[1]
    return o
def right(p): t=np.roll(p,-1,0)-np.roll(p,1,0); t/=np.hypot(*t.T)[:,None]; return np.stack([-t[:,1],t[:,0]],-1)   # (z runs down: right of the way it goes)

class Land:                   # the ground there is: the squares' open land, near make
    def __init__(s,T): s.t=T; s.tree=shapely.STRtree(shapely.polygons(T[:,:,[0,2]]))
    def at(s,p):
        i,j=s.tree.query(shapely.points(p),predicate='intersects'); h=np.full(len(p),np.nan); A,B,C=(s.t[j,k] for k in range(3)); q=p[i]; d=(B[:,0]-A[:,0])*(C[:,2]-A[:,2])-(B[:,2]-A[:,2])*(C[:,0]-A[:,0]); d=np.where(d==0,1e-9,d)
        u=((q[:,0]-A[:,0])*(C[:,2]-A[:,2])-(q[:,1]-A[:,2])*(C[:,0]-A[:,0]))/d; v=((B[:,0]-A[:,0])*(q[:,1]-A[:,2])-(B[:,2]-A[:,2])*(q[:,0]-A[:,0]))/d; h[i]=A[:,1]+u*(B[:,1]-A[:,1])+v*(C[:,1]-A[:,1]); return h

GRID=5.
class Field:                  # the land as it will be: h(x, z) on the map
    def __init__(s,L,land):
        s.L=L; P=[];H=[];B=[];R=[];W=[];U=[];K=[]
        for l in L.values(): m=to_map(l['p']); P.append(m); H.append(l['h']); B.append(l['b']); R.append(right(m)); W.append(np.where(l['dirt'],DIRT_W,ROAD_W)); f=lambda v,k:np.roll(v,-k,0); e=np.hypot(*(f(m,1)-f(m,-1)).T); U.append((f(l['h'],1)-f(l['h'],-1))/e); g=R[-1]; K.append(-((f(g,1)-f(g,-1))*np.stack([g[:,1],-g[:,0]],-1)).sum(1)/e)
        s.P,s.H,s.B,s.R,s.W,s.UP,s.K=(np.concatenate(q) for q in (P,H,B,R,W,U,K)); s.tree=cKDTree(s.P)
        lo=s.P.min(0)-160; hi=s.P.max(0)+160; s.x=np.arange(lo[0],hi[0],GRID); s.z=np.arange(lo[1],hi[1],GRID); X,Z=np.meshgrid(s.x,s.z); q=np.stack([X.ravel(),Z.ravel()],-1); g=land.at(q); d,i=s.tree.query(q)
        reach=s.W[i]+VERGE+4+5.5*np.maximum(0,s.H[i]-BASE+.6)                                             # (how far a bank may run out: 1 in 5.5 on the whole, steeper in the middle)
        # a bank runs out by the highest road near enough to matter, not only by the nearest
        for r in (40,80,120): k=s.tree.query_ball_point(q,r); m=np.array([s.H[a].max() if a else 0 for a in k]); reach=np.maximum(reach,np.where(m>0,np.minimum(r+20,ROAD_W+VERGE+4+5.5*(m-BASE+.6)),0)*(d<140))
        lane=beside(L,LANE[0][0],LANE[-1][0],0,[(a,b+4) for a,b in LANE]); pads=shapely.union_all([beside(L,*a) for a in PADS]); s.pads=pads; pt=shapely.points(q); far=shapely.distance(pads,pt); reach=np.maximum(reach,d+(far<5.5*(LEVEL-BASE+.6)+3)*1e4*(far>0)); level=(far==0)&(d>s.W[i]+VERGE)
        fixed=(d<=s.W[i]+VERGE)|level|shapely.contains(lane,pt); free=(~fixed)&(d<reach)&np.isfinite(g); h=np.where(level,LEVEL,np.where(fixed,s.road(q),g)); s.bad=int((~np.isfinite(h)&(d<reach)).sum())
        N=len(q); nx=len(s.x); idx=np.flatnonzero(free); at=np.full(N,-1); at[idx]=np.arange(len(idx)); h0=np.nan_to_num(h,nan=BASE-.5)
        rows=[];cols=[];val=[];b=np.zeros(len(idx))
        for o in (1,-1,nx,-nx): j=idx+o; f=at[j]>=0; rows.append(np.flatnonzero(f)); cols.append(at[j[f]]); val.append(-np.ones(f.sum())); np.add.at(b,np.flatnonzero(~f),h0[j[~f]])
        A=csr_matrix((np.r_[np.concatenate(val),np.full(len(idx),4.)],(np.r_[np.concatenate(rows),np.arange(len(idx))],np.r_[np.concatenate(cols),np.arange(len(idx))])),shape=(len(idx),)*2); y,e=cg(A,b,x0=np.maximum(h0[idx],s.road(q[idx])*0+BASE),rtol=1e-7,maxiter=4000); assert e==0
        h0[idx]=y; G=h0.reshape(X.shape); F=free.reshape(X.shape); soft=G.copy()
        for _ in range(6): g2=gaussian_filter(soft,1.6); soft=np.where(F,g2,G)                             # (no crease where a verge ends)
        s.G=soft; s.F=F; s.free=free.reshape(X.shape)|fixed.reshape(X.shape)
    def road(s,q,near=None):  # the nearest road's surface, carried on past its edge
        i=s.tree.query(q)[1] if near is None else near; v=q-s.P[i]; R=s.R[i]; a=v[:,0]*R[:,1]-v[:,1]*R[:,0]; b=(v*R).sum(1)     # (a: how far on from that point of the middle line, b: how far to its right)
        return s.H[i]+a*s.UP[i]/np.maximum(.3,1-b*s.K[i])+b*s.B[i]
    def at(s,q):
        q=np.asarray(q,float); d,i=s.tree.query(q); fx=(q[:,0]-s.x[0])/GRID; fz=(q[:,1]-s.z[0])/GRID; i0=np.clip(fx.astype(int),0,len(s.x)-2); j0=np.clip(fz.astype(int),0,len(s.z)-2); a,b=fx-i0,fz-j0; G=s.G; g=(G[j0,i0]*(1-a)+G[j0,i0+1]*a)*(1-b)+(G[j0+1,i0]*(1-a)+G[j0+1,i0+1]*a)*b
        t=np.clip((d-s.W[i]-VERGE*.4)/(VERGE*.6),0,1); return s.road(q)*(1-t)+g*t

def beside(L,s0,s1,o0,o1,step=5.): # a stretch beside the full lap as an outline on the map
    m,n,u=along(L['full'],s0,s1,step); f=lambda o:m+n*(np.interp(u,*np.array(o).T) if isinstance(o,list) else np.full(len(u),float(o)))[:,None]; return shapely.Polygon(np.r_[f(o0),f(o1)[::-1]]).buffer(0)
def paving(L):                # -> what is paved beside the track: asphalt (lane, paddock), concrete (apron, under the stand)
    lane=shapely.union(beside(L,LANE[0][0],LANE[-1][0],5.,LANE),beside(L,*STRIP)); tar=shapely.union(lane,beside(L,*PADDOCK)); con=shapely.union(beside(L,*APRON),beside(L,*UNDER)); return tar.difference(con).simplify(.02),con.simplify(.02)
def shapes(L):                # the road's, the dirt's outlines on the map
    def strip(l,on,w):
        m=to_map(l['p']); o=[]; n=len(m); i=0; on=np.asarray(on)
        if on.all(): return shapely.LineString(np.r_[m,m[:1]]).buffer(w,quad_segs=6,cap_style='flat')
        r=int(np.flatnonzero(~on)[0]); m=np.roll(m,-r,0); on=np.roll(on,-r); e=np.flatnonzero(np.diff(np.r_[0,on.astype(int),0])); return shapely.union_all([shapely.LineString(m[max(a-1,0):b+1]).buffer(w,quad_segs=6,cap_style='flat') for a,b in zip(e[::2],e[1::2]) if b-a>2])
    road=shapely.union_all([strip(L['full'],np.ones(len(L['full']['p']),bool),ROAD_W),strip(L['short'],np.ones(len(L['short']['p']),bool),ROAD_W)]); dirt=strip(L['rally'],L['rally']['dirt'],DIRT_W)
    road=road.buffer(3).buffer(-3).simplify(.03); both=shapely.union(road,dirt).buffer(4).buffer(-4); part=[p for p in shapely.get_parts(both.difference(road).buffer(-.05).buffer(.05)) if p.geom_type=='Polygon']; own=dirt.difference(road.buffer(.5)); road=shapely.union_all([road,*(p.buffer(.06,join_style='mitre') for p in part if not p.intersects(own))]); dirt=shapely.union_all([p for p in part if p.intersects(own)]).difference(road).simplify(.03); K=kerbs(L,road,dirt); under=shapely.union_all([road,*(k['shape'] for k in K)]); return under,dirt.difference(under),traps(L,road,dirt,under),road,K   # (where two meet, the corner between them is filled a little)

KERB_W=1.25; BEND=1/135                                                                                 # a kerb's width; what is a bend (1/m)
TRAPS={1:(16,30,75),3:(12,10,60),5:(13,25,45),6:(16,35,40),7:(17,30,70),8:(12,20,40),10:(17,30,70),11:(12,10,50),0:(13,15,60)}   # gravel outside a corner of FULL: how wide, how far before and after its bend, m
START=420.; GRID_N=20; ROW=8.                                                                           # the start line, metres round the full lap; places on the grid, metres apart
def bends(l):                 # -> first and last sample, + to the right
    k=l['k']; n=len(k); on=np.abs(k)>BEND; r=int(np.flatnonzero(~on)[0]); o=[]; at=(np.arange(n)+r)%n; q=np.r_[0,on[at].astype(int),0]; e=np.flatnonzero(np.diff(q)); return [(at[a],at[b-1],np.sign(k[at[a]])) for a,b in zip(e[::2],e[1::2])]
def along(l,s0,s1,step):      # points of a lap from metre s0 to s1: place on the map, right of its way, metres
    u=np.linspace(s0,s1,max(2,int(round((s1-s0)/step))+1)); s=np.r_[l['s'],l['T']]; f=lambda v:np.stack([np.interp(u%l['T'],s,np.r_[v[:,k],v[0,k]]) for k in (0,1)],-1); m=f(to_map(l['p'])); n=f(right(to_map(l['p']))); return m,n/np.hypot(*n.T)[:,None],u
def kerbs(L,road,dirt):       # inside each bend, outside where one turns in and where one runs out
    o=[]; inner=shapely.union(road,dirt).buffer(-.2); shapely.prepare(inner); done=[]
    for name in ('full','short'):
        l=L[name]
        for a,b,way in bends(l):
            s0,s1=l['s'][a],l['s'][b]; s1+=l['T']*(s1<s0)
            for side,u0,u1 in ((way,s0-9,s1+9),(-way,s0-42,s0-4),(-way,max(s0+6,s1-14),s1+46)):
                m,n,u=along(l,u0,u1,1.4); q=m+n*side*(ROAD_W+KERB_W/2); ok=~shapely.contains_xy(inner,q[:,0],q[:,1])
                if name=='short': ok&=cKDTree(L['full']['p']).query(((q-MID)@np.array([[np.cos(TURN),-np.sin(TURN)],[np.sin(TURN),np.cos(TURN)]])))[0]>ROAD_W+KERB_W+.3
                e=np.flatnonzero(np.diff(np.r_[0,ok.astype(int),0]))
                for i,j in zip(e[::2],e[1::2]):
                    if j-i<6: continue
                    A=m[i:j]+n[i:j]*side*(ROAD_W-.04); B=m[i:j]+n[i:j]*side*(ROAD_W+KERB_W); g=shapely.Polygon(np.r_[A,B[::-1]]).buffer(0)
                    if any(g.intersection(d).area>.5 for d in done): continue
                    done.append(g); o.append(dict(shape=g,m=m[i:j],n=n[i:j],side=side,u=u[i:j],T=l['T']))
    return o
def traps(L,road,dirt,under):
    l=L['full']; o=[]; at=[l['s'][np.hypot(*(l['p']-c[:2]).T).argmin()] for c in FULL]; B=bends(l)
    for c,(wide,before,after) in TRAPS.items():
        a,b,way=min(B,key=lambda b:abs((((l['s'][b[0]]+((l['s'][b[1]]-l['s'][b[0]])%l['T'])/2)-at[c]+l['T']/2)%l['T'])-l['T']/2)); s0=l['s'][a]; s1=s0+(l['s'][b]-s0)%l['T']; m,n,u=along(l,s0-before,s1+after,2.); t=np.clip(np.minimum(u-u[0],u[-1]-u)/28,0,1); t=t*t*(3-2*t)
        o.append(shapely.Polygon(np.r_[m-n*way*(ROAD_W+KERB_W+.5),(m-n*way*(ROAD_W+KERB_W+.5+wide*t[:,None]))[::-1]]).buffer(0))
    g=shapely.union_all(o).difference(shapely.union_all([road.buffer(2.6),dirt.buffer(2.5),under.buffer(.35)])).buffer(-1.5).buffer(1.5); return shapely.union_all([p for p in shapely.get_parts(g) if p.area>140]).simplify(.05)
def best(l,w):                # the line a racing car takes, metres right of the middle: as little bend as there is room for; and where it brakes, how hard it corners (0 to 1)
    from scipy.sparse import coo_matrix,diags,vstack
    from scipy.sparse.linalg import spsolve
    n=len(l['p']); m=l['p']; r=right(m); i=np.arange(n); j=(i+1)%n; k=(i-1)%n; ds=(np.roll(l['s'],-1)-l['s'])%l['T']; dq=np.roll(ds,1); ca=2/(ds*(ds+dq)); cb=2/(dq*(ds+dq)); D=coo_matrix((np.r_[ca,cb,-(ca+cb)],(np.r_[i,i,i],np.r_[j,k,i])),shape=(n,n)).tocsr()
    A=vstack([D@diags(r[:,0]),D@diags(r[:,1]),diags(np.full(n,2e-5))]).tocsr(); y=np.r_[-(D@m[:,0]),-(D@m[:,1]),np.zeros(n)]; M=(A.T@A).tocsc(); y=A.T@y; hold=np.zeros(n); at=np.zeros(n)
    for _ in range(80):      # (held to the edge wherever it would leave the road, a little more firmly each time)
        o=spsolve(M+diags(hold),y+hold*at); out=np.abs(o)>w; at=np.where(out,np.sign(o)*w,at); hold=np.where(out,np.minimum(hold*2+1e-5,.1),hold*.8)
    o=np.clip(o,-w,w); o=gaussian_filter1d(o,2,mode='wrap')
    q=m+r*o[:,None]; bend=np.hypot(D@q[:,0],D@q[:,1]); g=13.; v=np.minimum(75,np.sqrt(g/np.maximum(gaussian_filter1d(bend,2,mode='wrap'),1e-4))); lim=v.copy()
    for _ in 0,1:
        for a in range(n-1,-1,-1): v[a]=min(v[a],np.sqrt(v[(a+1)%n]**2+2*g*ds[a]))
        for a in range(n): v[a]=min(v[a],np.sqrt(v[a-1]**2+2*6*ds[a-1]))
    a=(v**2-np.roll(v,-1)**2)/(2*ds); return o,np.clip(gaussian_filter1d(np.clip(a,0,None),4,mode='wrap')/g,0,1),np.clip(v**2*gaussian_filter1d(bend,3,mode='wrap')/g,0,1)

MAST=(52.,5.5,42.)                                                                                      # floodlights: one about every so many metres of each lap, at least so far off what is driven on, from one to the next
def masts(L,F,ground):        # -> x, y, z, and which way across (kern/raceway.h: a piece's own x; it looks at the road)
    keep=shapely.union_all([ground,*(beside(L,*a) for a in PADS),beside(L,150,560,-70,100)]); shapely.prepare(keep); o=[]
    for l in L.values():
        m,n,u=along(l,0,l['T'],2.); k=np.interp(u%l['T'],np.r_[l['s'],l['T']],np.r_[l['k'],l['k'][0]])
        for c in np.arange(0,l['T']-20,MAST[0]):
            best_=None
            for d in (0,4,-4,8,-8,12,-12,16,-16):
                i=int(round(((c+d)%l['T'])/2)); way=-1 if k[i]>1e-4 else 1       # (outside of a bend)
                for side in (way,-way):
                    for off in np.arange(13,40,1.5):
                        q=m[i]+n[i]*side*off
                        if shapely.distance(keep,shapely.Point(q))<MAST[1] or any(np.hypot(*(q-w[0]))<MAST[2] for w in o): continue
                        r=off+abs(d)*.3+(side!=way)*4
                        if best_ is None or r<best_[0]: best_=(r,q,-n[i]*side)
                        break
            if best_: o.append(best_[1:])
    q=np.array([a for a,_ in o]); y=F.at(q); print(len(o),'floodlights'); return [(a[0],h-.45,a[1],d[0],-d[1]) for (a,d),h in zip(o,y)]
def ways(L):                  # the middle of each lap from the start line round to it again, a point about every 6 m (kern/track.h Way)
    import struct; o=[]
    for name,w in (('full',ROAD_W),('short',ROAD_W),('rally',DIRT_W)):
        l=L[name]; p0=along(L['full'],START,START,1.)[0][0]; s0=l['s'][np.hypot(*(to_map(l['p'])-p0).T).argmin()]; n=round(l['T']/6); u=s0+np.linspace(0,l['T'],n+1); s=np.r_[l['s'],l['T']]; m=to_map(l['p']); q=np.stack([np.interp(u%l['T'],s,np.r_[v,v[0]]) for v in (m[:,0],l['h'],m[:,1])],-1); assert np.hypot(*(q[0]-q[-1])[[0,2]])<.1; o+=[struct.pack('<I2f',n+1,l['T'],w),q.astype('<f4').tobytes()]
    return o
def skin(L,F,tris,tar,dirt,gravel,K,tarmac,con):   # -> assets/real/nyc/track.bin.gz (kern/track.h). tris: {square: [(kind, 3 corners x y z in cm of it)]}
    import gzip,struct
    V=56.; both=shapely.union(tar,dirt).buffer(.1).buffer(-.1); edge={ROAD:both.boundary,DIRT:both.boundary,GRAVEL:gravel.boundary}; [shapely.prepare(g) for g in (*edge.values(),tar,dirt,both,tarmac,con)]; out_=shapely.union(tarmac,con).buffer(.05).buffer(-.05).boundary; shapely.prepare(out_)
    lap={}; t0=time.time()
    for name in ('full','short','rally'):
        l=L[name]; o,brake,turn=best(l,(ROAD_W if name!='rally' else DIRT_W)-1.45); m=to_map(l['p']); lap[name]=dict(m=m,r=right(m),t=cKDTree(m),o=o,brake=brake,turn=turn,s=l['s'],T=l['T'],k=V*round(l['T']/V)/l['T'],dirt=l['dirt'])
    def on(q,l): d,i=l['t'].query(q); r=l['r'][i]; g=q-l['m'][i]; return i,(g*r).sum(1),l['s'][i]+(g*np.stack([r[:,1],-r[:,0]],-1)).sum(1)      # (the way it goes is a quarter turn left of its right)
    print('lines',round(time.time()-t0,1)); out={}
    def add(sq,part,xyz,nrm,kind,u,v,line,e,rub,skid,dust,way):       # corners n x 3 of triangles
        k=np.round(np.concatenate([xyz,np.clip(np.round(nrm[...,[0,2]]*127),-127,127),np.clip(np.round(way*127),-127,127),np.broadcast_to(np.asarray(kind)[...,None],xyz.shape[:2]+(1,)),np.clip(np.stack([u*100,v*100,line*100,e*100],-1),-32000,32000),np.clip(np.stack([rub,skid,dust],-1)*255,0,255)],-1)).astype(int); out.setdefault(sq,([],[]))[part].append(k)
    up=lambda q:(lambda gx,gz:(lambda n:n/np.linalg.norm(n,axis=-1,keepdims=True))(np.stack([-gx,np.ones(len(q)),-gz],-1)))(*[(F.at(q+d)-F.at(q-d))/2. for d in (np.array([1.,0]),np.array([0,1.]))])
    for sq,t in tris.items():
        if not t: continue
        o=np.array(sq)*SIDE; t=np.array(t); kind=t[:,0]; P=t[:,1:].reshape(-1,3,3); q=(P[:,:,[0,2]]/100+o).reshape(-1,2); mid=P[:,:,[0,2]].mean(1)/100+o; who=np.zeros(len(t),int); names=list(lap)
        near=np.full((3,len(t)),1e9)
        for j,name in enumerate(names):
            i,u,_=on(mid,lap[name]); a=np.abs(u-lap[name]['o'][i]); near[j]=np.where((np.abs(u)<9.5)|(kind==GRAVEL),a,1e6+np.abs(u))
            if name=='rally': near[j]=np.where(kind==DIRT,a-1e7,1e8)
            if name=='short': near[j]=np.where(kind==GRAVEL,1e8,near[j]+.4)
        who=near.argmin(0); n=len(t); u=np.zeros((n,3)); v=np.zeros((n,3)); ln=np.zeros((n,3)); rub=np.zeros((n,3)); sk=np.zeros((n,3)); way=np.zeros((n,3,2)); q3=q.reshape(-1,3,2)
        for j,name in enumerate(names):
            w=who==j
            if not w.any(): continue
            l=lap[name]; i,a,b=on(q3[w].reshape(-1,2),l); b=b.reshape(-1,3); far=np.ptp(b,axis=1)>l['T']/2; b[far]+=np.where(b[far]<l['T']/2,l['T'],0); b=b*l['k']; b-=np.floor(b.min(1,keepdims=True)/V)*V; u[w]=a.reshape(-1,3); v[w]=b; ln[w]=l['o'][i].reshape(-1,3); rub[w]=np.clip(.42+.4*l['turn'][i]+.35*l['brake'][i],0,1).reshape(-1,3); sk[w]=np.clip(l['brake'][i]*1.1+.15*l['turn'][i],0,1).reshape(-1,3); r=l['r'][i]; way[w]=np.stack([r[:,1],-r[:,0]],-1).reshape(-1,3,2)
        pt=shapely.points(q); e=np.zeros(len(q)); kk=np.repeat(kind,3)
        for a in (ROAD,DIRT,GRAVEL):
            w=kk==a
            if w.any(): e[w]=shapely.distance(pt[w],edge[a])*np.where(shapely.intersects(both if a!=GRAVEL else gravel.buffer(.02),pt[w]),1,-1)
        c=shapely.points(mid); lane=(kind==ROAD)&shapely.contains(tarmac,c); hard=(kind==ROAD)&shapely.contains(con,c); w=np.repeat(lane|hard,3); e[w]=np.minimum(3,.32+shapely.distance(pt[w],out_)); w=lane|hard; ln[w]=30; rub[w]=.0; sk[w]=0; i,a,b=on(q3[w].reshape(-1,2),lap['full']); b=(b*lap['full']['k']).reshape(-1,3); u[w]=a.reshape(-1,3); v[w]=b-np.floor(b.min(1,keepdims=True)/V)*V; way[w]=np.stack([lap['full']['r'][i][:,1],-lap['full']['r'][i][:,0]],-1).reshape(-1,3,2)
        dust=np.clip(1-shapely.distance(pt,dirt)/16,0,1)*(kk==ROAD); add(sq,0,P.astype(float),up(q).reshape(-1,3,3),np.repeat(np.select([hard,kind==ROAD,kind==DIRT],[5,0,1],2)[:,None],3,1),u,v,ln,e.reshape(-1,3),rub,sk,dust.reshape(-1,3),way)
    def sheet(P,N,U,Vv,kind,rub,dust,W):  # rows x columns of points, as triangles, each in the square its middle is in
        a,b=P.shape[:2]; I=np.arange(a*b).reshape(a,b); T=np.concatenate([np.stack([I[:-1,:-1],I[1:,:-1],I[:-1,1:]],-1).reshape(-1,3),np.stack([I[1:,:-1],I[1:,1:],I[:-1,1:]],-1).reshape(-1,3)]); f=lambda A:A.reshape((a*b,)+A.shape[2:])[T]; p=f(P); n_=f(N); c=np.cross(p[:,1]-p[:,0],p[:,2]-p[:,0]); bad=c[:,1]<0; T[bad]=T[bad][:,::-1]; p=f(P)
        at=np.floor(p[:,:,[0,2]].mean(1)/SIDE).astype(int)
        for sq in {tuple(x) for x in at.tolist()}:
            w=(at==sq).all(1); q=p[w].copy(); q[...,0]-=sq[0]*SIDE; q[...,2]-=sq[1]*SIDE; vv=f(Vv)[w]; vv=vv-np.floor(vv.min(1,keepdims=True)/V)*V; z=np.zeros(vv.shape); add(tuple(sq),1,q*100,f(N)[w],np.full(vv.shape,kind),f(U)[w],vv,z,z,f(rub)[w],z,f(dust)[w],f(W)[w])
    PRO=np.array([(-.05,-.04),(.03,.012),(.55,.034),(.98,.055),(1.2,.05),(1.25,-.12)])     # a kerb across, from the road's edge out: m, how high
    for k in K:
        m,n,side,u=k['m'],k['n'],k['side'],k['u']; end=np.clip(np.minimum(u-u[0],u[-1]-u)/2.2,0,1)[:,None]; w=PRO[:,0]; q=m[:,None]+n[:,None]*(side*(ROAD_W+w))[None,:,None]; y=F.at(q.reshape(-1,2)).reshape(len(m),-1)+np.where(PRO[:,1]>0,PRO[:,1]*(.15+.85*end),PRO[:,1]); g=np.gradient(PRO[:,1],w)[None]*np.where(PRO[:,1]>0,1,1); g=np.clip(np.broadcast_to(g,y.shape),-1.2,.12)
        N=up(q.reshape(-1,2)).reshape(len(m),-1,3); N=N+np.stack([-g*n[:,None,0]*side,g*0,-g*n[:,None,1]*side],-1); N/=np.linalg.norm(N,axis=-1,keepdims=True); scale=V*round(k['T']/V)/k['T']; one=np.ones(y.shape); sheet(np.stack([q[...,0],y,q[...,1]],-1),N,w[None]*one,(u*scale)[:,None]*one,3,one*.5,one*0,np.broadcast_to(np.stack([n[:,1],-n[:,0]],-1)[:,None],y.shape+(2,)))
    l=L['full']               # the start line and the places behind it
    def paint(s0,s1,a,b,kind=4):
        m,n,u=along(l,s0,s1,2.5); w=np.linspace(a,b,max(2,int(np.ceil((b-a)/2.5))+1)); q=m[:,None]+n[:,None]*w[None,:,None]; y=F.at(q.reshape(-1,2)).reshape(len(m),-1)+.006; one=np.ones(y.shape); sheet(np.stack([q[...,0],y,q[...,1]],-1),up(q.reshape(-1,2)).reshape(len(m),-1,3),w[None]*one,u[:,None]*one,kind,one*.5,one*0,np.broadcast_to(np.stack([n[:,1],-n[:,0]],-1)[:,None],y.shape+(2,)))
    paint(START,START+.9,-ROAD_W+.25,ROAD_W-.25)
    for i in range(GRID_N):
        s,c=START-4.-ROW*i,(-3.1,3.1)[i%2]; paint(s,s+.16,c-1.35,c+1.35); [paint(s-1.1,s,c+a,c+a+.16) for a in (-1.35,1.19)]
    a,b,near_edge=LANE[2][0],LANE[3][0],LANE[2][1]-LANE_W
    paint(a,b,near_edge,near_edge+.15); paint(a,b,LANE[2][1]-.02,LANE[2][1]+.13); [paint(s,s+.4,near_edge+.15,LANE[2][1]-.05) for s in (a,b-.4)]
    for i in range(33): s=265+6.*i; [paint(s-w,s+w,x,y) for w,x,y in ((.06,19.3,25.),)]; i<32 and [paint(s+.06,s+5.94,x,x+.12) for x in (19.3,24.9)]
    for i in range(22): s=270+9.*i; [paint(s,s+.1,x,x+5) for x in (56,82)]
    print('looks',round(time.time()-t0,1)); o=b''; tally=[0,0,0]; order=sorted(out)
    for sq in order:
        A=[np.concatenate(p).reshape(-1,15) if p else np.zeros((0,15),int) for p in out[sq]]; n0,n1=len(A[0]),len(A[1]); a=np.concatenate(A); lo=int(a[:,1].min()); hi=int(a[:,1].max()); a[:,1]-=lo; a[:,[0,2]]+=1000; v_,ix=np.unique(a,axis=0,return_inverse=True); ix=ix.reshape(-1); seen,first=np.unique(ix,return_index=True); rank=np.empty(len(v_),int); rank[seen[first.argsort()]]=np.arange(len(v_)); w=np.empty_like(v_); w[rank]=v_; ix=rank[ix]; nv=len(w); assert nv<65536 and w[:,:3].min()>=0 and w[:,:3].max()<65536,(sq,nv,w[:,:3].min(0),w[:,:3].max(0))
        o+=struct.pack('<2h4I2i',*sq,nv,n0,n1,0,lo,hi)
        o+=np.c_[w[:,:3],np.zeros(nv,int)].astype('<u2').tobytes()+w[:,[3,4,5,7]].astype('i1').tobytes()+w[:,8:12].astype('<i2').tobytes()+np.c_[w[:,12:15],w[:,6]+127].astype('u1').tobytes(); i=ix.astype('<u2').tobytes(); o+=i+b'\0'*(-len(i)%4); tally=[tally[0]+nv,tally[1]+n0//3,tally[2]+n1//3]
    f=REPO+'/assets/real/nyc/track.bin.gz'; open(f,'wb').write(gzip.compress(b'SKT1'+struct.pack('<I',len(order))+o+b''.join([struct.pack('<I',len(M:=masts(L,F,shapely.union_all([tar,dirt,gravel,tarmac,con])))),*(struct.pack('<5f',*v) for v in M)]+ways(L)),9,mtime=0)); print(f'skin: {len(order)} squares, {tally[0]} corners, {tally[1]} + {tally[2]} triangles, {os.path.getsize(f)} bytes; {len(K)} kerbs, {gravel.area:.0f} m2 of gravel')

def read_soft(W):
    L=np.fromfile(W+'/list.bin','<i4').reshape(-1,2).tolist(); d=np.fromfile(W+'/soft.bin','<i4'); at=0; T={}
    for a,c in L:
        T[a,c]=[]
        for _ in 0,1: n=int(d[at]); T[a,c].append(d[at+1:at+1+n*10].reshape(n,10)); at+=1+n*10
    assert at==len(d),'soft.bin is of another list'; return L,T
def dense(g,step):            # an outline's points, no two further apart than `step`
    return shapely.segmentize(g,step)
def rings(g): return [np.array(r.coords) for p in shapely.get_parts(g) for r in ((p.exterior,*p.interiors) if p.geom_type=='Polygon' else (p,) if p.geom_type in ('LineString','LinearRing') else ())]

def main():
    W,how=sys.argv[1:3]; t0=time.time(); L=laps()
    if how=='clear':
        road,dirt,gravel,_,_=shapes(L); road=shapely.union(road,gravel.buffer(-8)); from PIL import Image,ImageDraw; f=REPO+'/assets/real/nyc/cover.png'; A=np.asarray(Image.open(f)).copy(); n=len(A); k=n/28000; I=Image.new('1',(n,n)); D=ImageDraw.Draw(I); u=lambda P:shapely.Polygon(to_map(np.array(P,float)))
        for g in shapely.get_parts(shapely.union_all([road.buffer(30),dirt.buffer(24),*(u(P) for P in OPEN)])): D.polygon([((x+17000)*k,(z+8500)*k) for x,z in g.exterior.coords],fill=1)
        for g in shapely.get_parts(shapely.union_all([road.buffer(30),dirt.buffer(24),*(u(P) for P in OPEN)])):
            for h in g.interiors: D.polygon([((x+17000)*k,(z+8500)*k) for x,z in h.coords],fill=0)
        M=np.asarray(I)&(A>2); A[M]=1; J=Image.new('1',(n,n)); D=ImageDraw.Draw(J); mow=shapely.union_all([road.buffer(15),dirt.buffer(9),gravel.buffer(9),*(u(P) for P in OPEN)])
        for g in shapely.get_parts(mow): D.polygon([((x+17000)*k,(z+8500)*k) for x,z in g.exterior.coords],fill=1); [D.polygon([((x+17000)*k,(z+8500)*k) for x,z in h.coords],fill=0) for h in g.interiors]
        A[A==2]=1; A[np.asarray(J)&(A==1)]=2; # (2: mown, kern/woods.h grass)
        Image.fromarray(A).save(f,optimize=True); print(M.sum(),'places of woods are grass')
        import gzip,struct; f=REPO+'/assets/real/nyc/lots.bin.gz'; b=gzip.open(f).read(); ns,nr=struct.unpack('<2I',b[4:12]); Q=np.frombuffer(b,np.dtype([('a','<i2'),('c','<i2'),('n','<u4')]),ns,12).copy(); raw=np.frombuffer(b,'u1',offset=12+ns*8); assert len(raw)==nr*7; X,Z,Y=(raw[nr*2*i:nr*2*(i+1)].view('<u2') for i in range(3)); N=raw[nr*6:]
        who=np.repeat(np.arange(ns),Q['n']); x0=Q['a'][who]*400-100+X/100; z0=Q['c'][who]*400-100+Z/100; t=Y/65536*2*np.pi; m=(N&127)*2.65; near=shapely.union_all([road.buffer(14),dirt.buffer(12),*(u(P) for P in OPEN)]); keep=~shapely.intersects(shapely.linestrings(np.stack([np.stack([x0,z0],-1),np.stack([x0+np.cos(t)*m,z0+np.sin(t)*m],-1)],1)),near)
        Q['n']=np.bincount(who[keep],minlength=ns); q=Q[Q['n']>0]; o=b'SKL1'+struct.pack('<2I',len(q),int(keep.sum()))+q.tobytes()+X[keep].tobytes()+Z[keep].tobytes()+Y[keep].tobytes()+N[keep].tobytes(); open(f,'wb').write(gzip.compress(o,9,mtime=0)); print((~keep).sum(),'rows of parked cars gone of',nr); return
    if how=='list':
        b=np.concatenate([to_map(l['p']) for l in L.values()]); lo=((b.min(0)-160)//SIDE).astype(int); hi=((b.max(0)+160)//SIDE).astype(int); q=[(a,c) for a in range(lo[0],hi[0]+1) for c in range(lo[1],hi[1]+1) if os.path.exists(f'{REPO}/assets/real/nyc/squares/n/{a}_{c}.gz')]; np.array(q,'<i4').tofile(W+'/list.bin'); print(len(q),'squares'); return
    sq,T=read_soft(W); sq=[tuple(q) for q in sq]; tri=np.concatenate([T[k][0][:,1:].reshape(-1,3,3)/100+np.array([k[0]*SIDE,0,k[1]*SIDE]) for k in sq if len(T[k][0])]); land=Land(tri); F=Field(L,land); road,dirt,gravel,tar,K=shapes(L); tarmac,con=paving(L); own=shapely.union_all([road,dirt]); tarmac,con=tarmac.difference(own),con.difference(own); gravel=gravel.difference(shapely.union(tarmac,con).buffer(.5)); rim_=shapely.union_all([tar.boundary.intersection(shapely.union_all([k['shape'] for k in K]).buffer(.02)),road.boundary.intersection(tarmac.buffer(.02)),tarmac.boundary.intersection(con.buffer(.02))]); road=shapely.union_all([road,tarmac.buffer(.01),con.buffer(.01)]); near_=shapely.union_all([road,dirt,gravel]); tris={}; print('land solved',round(time.time()-t0,1),'s;',F.bad,'places of the banks with no open land under them')
    # what changes: wherever the new land is not the old
    M=F.free; from scipy.ndimage import binary_dilation; M=binary_dilation(M,iterations=1); jj,ii=np.nonzero(M); cells=shapely.box(F.x[ii]-GRID/2,F.z[jj]-GRID/2,F.x[ii]+GRID/2,F.z[jj]+GRID/2); area=shapely.union_all(cells).buffer(12).buffer(-20).buffer(9).simplify(1.); area=shapely.union_all([p for p in shapely.get_parts(area) if p.area>500])
    out=[]; out_lines=[]; painted=shapely.union_all([shapely.LineString(v) for v in rings(shapely.union(tar,dirt).buffer(.1).buffer(-.28))]); tally=np.zeros((2,3),int); missing=0
    for a,c in sq:
        o=[a*SIDE,c*SIDE]; box=shapely.box(o[0],o[1],o[0]+SIDE,o[1]+SIDE)
        for make in (0,1):
            t=T[a,c][make]; go=[]; come=[]
            if len(t) and box.intersects(area):
                step=5. if make==0 else 14.; cell=9. if make==0 else 26.
                cm=lambda g:shapely.set_precision(shapely.transform(g,lambda q:np.rint((q-o)*100)),1); A=cm(dense(area.simplify(0 if make==0 else 1.5),step).intersection(box)); shapely.prepare(A)
                x=t[:,[1,3,4,6,7,9]].reshape(-1,3,2).astype(float); P=shapely.polygons(x); hit=np.flatnonzero(shapely.intersects(A,P)&(shapely.area(P)>0)); keepY={}; inside=[]
                for k in hit:
                    i=shapely.intersection(P[k],A,grid_size=1); i=shapely.union_all([q for q in shapely.get_parts(shapely.get_parts([i])) if q.geom_type=='Polygon'])
                    if i.area<1: continue
                    inside.append(i); go.append(int(t[k,0])); p3=t[k,1:].reshape(3,3); left=shapely.difference(P[k],i,grid_size=1); ccw=(x[k,1,0]-x[k,0,0])*(x[k,2,1]-x[k,0,1])-(x[k,1,1]-x[k,0,1])*(x[k,2,0]-x[k,0,0])>0
                    H=lambda q:tri_height(p3,q)
                    for r in rings(i): 
                        for q,y in zip(np.rint(r).astype(int),H(np.rint(r))): keepY[tuple(q)]=y
                    for g in shapely.get_parts(left):
                        if g.geom_type!='Polygon' or g.area<1: continue
                        for d in shapely.get_parts(shapely.constrained_delaunay_triangles(g)):
                            q=np.rint(shapely.get_coordinates(d)[:3]).astype(int); s=(q[1,0]-q[0,0])*(q[2,1]-q[0,1])-(q[1,1]-q[0,1])*(q[2,0]-q[0,0])
                            if s==0: continue
                            q=q if (s>0)==ccw else q[::-1]; y=H(q); come.append([int(t[k,0]),0,*[v for (qx,qz),h in zip(q,y) for v in (qx,int(h),qz)]])
                if inside:
                    U=shapely.union_all(inside,grid_size=1); rim=shapely.transform(area.simplify(0 if make==0 else 1.5).boundary,lambda q:(q-o)*100); new=fill(U,*(cm(g if make==0 else g.simplify(.3)) for g in (road,dirt,gravel)),cm(rim_) if make==0 else shapely.LineString(),F,o,step,cell,keepY,rim,L,ccw); come+=new; tris.setdefault((a,c),[]).extend(t_[1:] for t_ in new if not make and t_[1] in (ROAD,DIRT,GRAVEL)); tally[make]+=[len(go),len(new),len(come)-len(new)]; missing+=A.area/1e4-U.area/1e4 if make==0 else 0
            out+=[len(go),*go,len(come)]; [out.extend(r) for r in come]
        n=[]                  # the white lines along the road's edges, near only
        if box.intersects(tar):
            for g in shapely.get_parts(shapely.intersection(painted.intersection(tar.buffer(.02)),box)):
                for g in ([g] if g.geom_type=='LineString' else shapely.get_parts(shapely.line_merge(g)) if g.geom_type.startswith('Multi') else []):
                    if g.length<.5: continue
                    q=np.array(shapely.segmentize(g,2.5).coords); y=F.at(q); q=np.rint((q-o)*100).astype(int); n+=[1]; at_=[len(q),0,LINE_W]
                    for (x_,z_),h in zip(q,y): at_+=[int(x_),int(round(h*100)),int(z_)]
                    out_lines.append(at_)
        out+=[len(out_lines)]; [out.extend(v) for v in out_lines]; out_lines=[]
    np.array(out,'<i4').tofile(W+'/lay.bin'); print('near: %d go, %d new, %d pieces; far: %d, %d, %d; %d m2 of the area are not open land; %.0f s'%(*tally[0],*tally[1],missing,time.time()-t0))
    skin(L,F,tris,tar,dirt,gravel,K,tarmac,con); print(round(time.time()-t0),'s')
    json.dump({n:{'x':to_map(l['p']).round(2).tolist(),'h':l['h'].round(3).tolist(),'bank':l['b'].round(4).tolist(),'dirt':l['dirt'].astype(int).tolist(),'s':l['s'].round(2).tolist(),'T':round(l['T'],2)} for n,l in L.items()},open(W+'/track.json','w'))
def tri_height(p,q):          # of triangle p (x y z, cm) at q: along an edge by that edge alone, so that both its sides agree (squares.cpp heightOn)
    o=[]
    for x,z in np.asarray(q,float):
        y=None
        for v in p:
            if v[0]==x and v[2]==z: y=int(v[1])
        if y is None:
            for e in range(3):
                a,b=p[e],p[(e+1)%3]
                if (b[0],b[2])<(a[0],a[2]): a,b=b,a
                dx,dz=float(b[0]-a[0]),float(b[2]-a[2]); l=np.hypot(dx,dz)
                if l>0 and abs((x-a[0])*dz-(z-a[2])*dx)/l<1.5: y=int(np.floor(a[1]+(b[1]-a[1])*((x-a[0])*dx+(z-a[2])*dz)/(l*l)+.5)); break
        if y is None:
            A,B,C=p.astype(float); d=(B[0]-A[0])*(C[2]-A[2])-(B[2]-A[2])*(C[0]-A[0]); u=((x-A[0])*(C[2]-A[2])-(z-A[2])*(C[0]-A[0]))/d; v=((B[0]-A[0])*(z-A[2])-(B[2]-A[2])*(x-A[0]))/d; y=int(np.floor(A[1]+u*(B[1]-A[1])+v*(C[1]-A[1])+.5))
        o.append(y)
    return o
def fill(U,road,dirt,gravel,tar,F,o,step,cell,keepY,rim,L,ccw):   # new triangles over U (cm in the square), each wholly road, dirt or land; their corners along U's edge as the pieces beside them have them
    R=shapely.intersection(road,U,grid_size=1); D=shapely.difference(shapely.intersection(dirt,U,grid_size=1),R,grid_size=1); V=shapely.difference(shapely.intersection(gravel,U,grid_size=1),shapely.union(R,D),grid_size=1); lines=[]
    for g in (R,D,V,shapely.intersection(tar,U)):
        for r in rings(g): lines.append(np.rint(np.array(shapely.segmentize(shapely.LineString(r),step*100).coords)))
    for r in rings(U): lines.append(np.rint(r))
    P={}; seg=set()
    def pt(q): q=(int(q[0]),int(q[1])); return P.setdefault(q,len(P))
    for r in lines:
        for a,b in zip(r[:-1],r[1:]):
            i,j=pt(a),pt(b)
            if i!=j: seg.add((min(i,j),max(i,j)))
    # along the square's sides the points go by the place alone, so that the square beside this one has the same
    for k in (0,1):
        for side in (0,SIDE*100):
            names=list(P); e=[(i,j) for i,j in seg if names[i][k]==side and names[j][k]==side]
            if not e: continue
            seg-=set(e); on=sorted({n[1-k] for n in names if n[k]==side}|set(range(0,SIDE*100+1,round(step*100))))
            for i,j in e:
                a,b=sorted((names[i][1-k],names[j][1-k])); q=[v for v in on if a<=v<=b]; q=[v for t,v in enumerate(q) if v in (a,b) or (side,v)[::1 if k==0 else -1] in P or min(abs(v-w) for w in [*(n[1-k] for n in names if n[k]==side)])>120]
                for u,v in zip(q[:-1],q[1:]): x,y=(pt((side,u)),pt((side,v))) if k==0 else (pt((u,side)),pt((v,side))); seg.add((min(x,y),max(x,y)))
    pts=np.array(list(P),float); add=[]
    for l in L.values():      # across the roads: the middle, and rows either side
        m=to_map(l['p']); n=right(m); near=np.hypot(*(m-(np.array(o)+SIDE/2)).T)<SIDE; k=max(1,round(step/2)); idx=np.flatnonzero(near)[::1]; idx=idx[idx%k==0]
        for w in ((0,-3.5,3.5,-11,11) if step<10 else (0,-12,12)): add.append(m[idx]+n[idx]*w)
    gx,gz=np.meshgrid(np.arange(cell/2,SIDE,cell),np.arange(cell/2,SIDE,cell)); add.append(np.stack([gx.ravel(),gz.ravel()],-1)+o); shapely.prepare(U); used=[pts]
    for q in add:
        q=np.rint((q-o)*100); q=np.unique(q,axis=0); q=q[shapely.contains_xy(U,q[:,0],q[:,1])]
        if not len(q): continue
        d,_=cKDTree(np.concatenate(used)).query(q); q=q[d>step*100*.52]
        if len(q):            # thin them among themselves
            tr=cKDTree(q); ok=np.ones(len(q),bool)
            for i in range(len(q)):
                if ok[i]: j=[k for k in tr.query_ball_point(q[i],step*100*.52) if k>i]; ok[j]=False
            used.append(q[ok])
    pts=np.concatenate(used); have={tuple(p.astype(int)):i for i,p in enumerate(pts)}; pts=[tuple(p.astype(int)) for p in pts]
    for turn in range(40):    # a line that is no edge of the triangles gets a point in its middle, till all are
        A=np.array(pts,float); DT=Delaunay(A); S=DT.simplices; E=np.sort(np.concatenate([S[:,[0,1]],S[:,[1,2]],S[:,[2,0]]]),1); E=set(map(tuple,E.tolist())); miss=[s for s in seg if s not in E]
        if not miss: break
        for i,j in miss:
            m=((pts[i][0]+pts[j][0])//2,(pts[i][1]+pts[j][1])//2)
            if m in (pts[i],pts[j]): seg.discard((i,j)); continue
            k=have.get(m)
            if k is None: k=have[m]=len(pts); pts.append(m); 
            if pts[i] in keepY and pts[j] in keepY and m not in keepY and rim.distance(shapely.Point(m))<2: keepY[m]=(keepY[pts[i]]+keepY[pts[j]])//2
            seg.discard((i,j)); seg|={(min(i,k),max(i,k)),(min(k,j),max(k,j))}
    else: raise SystemExit('lines that never become edges')
    A=np.array(pts); y=np.rint(F.at(A/100+o)*100).astype(int); edge=shapely.distance(shapely.points(A.astype(float)),rim)<3; y=np.array([keepY.get(tuple(p.tolist()),v) if e else v for p,v,e in zip(A,y,edge)]); c=A[S].mean(1); s=A[S]; area=(s[:,1,0]-s[:,0,0])*(s[:,2,1]-s[:,0,1])-(s[:,1,1]-s[:,0,1])*(s[:,2,0]-s[:,0,0]); ok=shapely.contains_xy(U,c[:,0],c[:,1])&(area!=0); shapely.prepare(R); shapely.prepare(D); shapely.prepare(V); f=shapely.contains_xy(V,c[:,0],c[:,1]) if not V.is_empty else np.zeros(len(c),bool); r=shapely.contains_xy(R,c[:,0],c[:,1]) if not R.is_empty else np.zeros(len(c),bool); d=shapely.contains_xy(D,c[:,0],c[:,1]) if not D.is_empty else np.zeros(len(c),bool); out=[]
    for t,k,g,ro,di,gr in zip(S,ok,area,r,d,f):
        if not k: continue
        if (g>0)!=ccw: t=t[::-1]
        out.append([-1,ROAD if ro else DIRT if di else GRAVEL if gr else GROUND,*[int(v) for i in t for v in (A[i][0],y[i],A[i][1])]])
    return out
if __name__=='__main__': main()
