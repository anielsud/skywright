"""New York's subway entrances: the street's stairs, escalators and lifts of its underground stations, where they really are, as placed parts (kern/parts.h), with the stations' names and their lines on them.

  python3 tools/bake/subway.py [--parts <parts>] [--out <folder>] [--before <commit>]      <parts>: tools/bake/parts.cpp, built (built here if not said)

What it reads: tools/bake/subway/entrances.json (x, z, type, station, lines, station's number, may one go in: the MTA's "Subway Entrances and Exits" and "Subway Stations", data.ny.gov i9wp-a4ja and 39hk-dx4f,
those of the stations it calls Subway; entrances inside buildings are left out), the finished squares' ground, walks and parts (assets/real/nyc/squares). What it writes: a set (parts.bin.gz and a file
a square), which `parts add` puts into the squares, taking an earlier run's out; and the library with the set's parts joined on. Then: node tools/bake/squares_index.mjs, stamps (tools/bake/SQUARES.md).

Where one stands: along its pavement, whole on it, clear of what stands there (posts, trees, columns), 1.2 m to walk past it on one side and as much before its first step; of those places the nearest to the
real one, beside the kerb. Not found within 14 m: left out, and said. The opening looks away from the station's other entrances."""
import json,struct,gzip,math,collections,subprocess,sys,tempfile,numpy as np
from scipy.ndimage import distance_transform_edt as edt
from pathlib import Path
HERE=Path(__file__).resolve().parent;ROOT=HERE.parent.parent;Q=ROOT/'assets/real/nyc/squares';TMP=Path(tempfile.mkdtemp());arg=lambda k,d:sys.argv[sys.argv.index(k)+1] if k in sys.argv else d
def sampler():
    M=Path.home()/'.cache/skywright/filament-1.82.0/src/third_party/meshoptimizer/src'
    subprocess.run(['clang++','-std=c++20','-O2','-ffp-contract=off','-w',f'-I{M}',HERE/'subway.cpp',*(M/f'{k}.cpp' for k in('vertexcodec','indexcodec','allocator')),'-lz','-o',TMP/'subway'],check=True)
def tool():
    p=arg('--parts',None)
    if not p: p=TMP/'parts';subprocess.run(['clang++','-std=c++17','-O2',HERE/'parts.cpp','-lz','-o',p],check=True)
    return p
N=201;PER=4;H=N//2
names=(Q/'p/names.txt').read_text().split('\n')[:-1]
SKIP=('panel','plate','sign_street','signal_arm','signal_head','walk_head','tree_pit','truss','deck_','tunnel_lamp','column_cap','bracket','girder','stringers','track','subway')
def square(a,c,memo={}):
    if (a,c) in memo: return memo[a,c]
    f=Q/f'p/{a}_{c}.gz';o=[]
    if f.exists():
        b=gzip.open(f).read();_,A,C,base,sets,m,tags=struct.unpack_from('<IiifIII',b);at=28;L=[]
        for k in range(sets): p,run,tg,n=struct.unpack_from('<HBBI',b,at+k*8);L.append((names[p],run,n))
        at+=sets*8;q=np.zeros((m,8),np.int64)
        for k in range(8):
            lo=np.frombuffer(b,np.uint8,m,at+k*2*m).astype(np.int64);hi=np.frombuffer(b,np.uint8,m,at+k*2*m+m).astype(np.int64);w=lo|hi<<8;d=(w>>1)^-(w&1);q[:,k]=np.cumsum(d)&65535
        i=0
        for n_,run,n in L:
            if run!=2 and not n_.startswith(SKIP):
                for r in q[i:i+n]: o.append((n_,a*400+r[0]/160,base+r[1]/160,c*400+r[2]/160,r[3]/65536*2*math.pi,r[4]/1000,r[5]/1000,r[6]/1000))
            i+=n
    memo[a,c]=o;return o
lib=gzip.open(Q/'parts.gz').read();h=struct.unpack_from('<8I',lib);EXT={}
for i in range(h[2]):
    p=32+h[1]*40+i*96;EXT[lib[p:p+24].split(b'\0')[0].decode()]=np.array(struct.unpack_from('<6h',lib,p+24))/1000
W=[dict(x=q[0],z=q[1],type=q[2],name=q[3],routes=q[4],id=q[5],entry=q[6]) for q in json.load(open(HERE/'subway/entrances.json'))]
(TMP/'pts').write_text(''.join(f"{o['x']:.2f} {o['z']:.2f}\n" for o in W));sampler();subprocess.run([TMP/'subway',Q,TMP/'pts',TMP/'env'],check=True);b=(TMP/'env').read_bytes();at=0
KIND=dict(Stair=(1.9,4.9),Escalator=(1.9,4.9),Elevator=(2.1,2.1));KIND['Stair/Escalator']=KIND['Stair']
cen=collections.defaultdict(list);[cen[o['id']].append((o['x'],o['z'])) for o in W]
g_=(np.arange(N)-H)/PER;X,Z=np.meshgrid(g_,g_);out=[];why=collections.Counter();taken=[]
for o in W:
    G=np.frombuffer(b,np.dtype([('h','<i2'),('k','u1'),('o','u1')]),N*N,at).reshape(N,N);at+=N*N*4;n=struct.unpack_from('<i',b,at)[0];legs=np.frombuffer(b,'<f4',n*5,at+4).reshape(-1,5);at+=4+n*20
    x0,z0=o['x'],o['z'];walk=(G['k']==2)|(G['k']==17);hh=G['h']/100.;free=walk.copy()
    if not walk.any(): why['no pavement within 25 m']+=1;continue
    y0=np.median(hh[walk])
    for a in {math.floor((x0+s)/400) for s in(-26,26)}:
        for c in {math.floor((z0+s)/400) for s in(-26,26)}:
            for nm,px,py,pz,t,sx,sy,sz in square(a,c):
                dx,dz=px-x0,pz-z0
                if abs(dx)>60 or abs(dz)>60: continue
                e=EXT.get(nm)
                if nm.startswith(('lamp_','sign','hydrant','post_')): r=.3;e=np.array([-r,0,-r,r,3,r]);sx=sz=1
                elif nm.startswith('tree'): e=np.array([-.6,0,-.6,.6,5,.6]);sx=sz=1
                elif e is None: raise SystemExit(nm)
                i=int(np.clip((dx+H/PER)*PER,0,N-1));j=int(np.clip((dz+H/PER)*PER,0,N-1));gy=hh[j,i]
                if py+e[1]*sy>gy+2.6 or py+e[4]*sy<gy+.15: continue
                C,S_=math.cos(t),math.sin(t);u=(X-dx)*C-(Z-dz)*S_;v=(X-dx)*S_+(Z-dz)*C
                free&=~((u>=e[0]*sx-.1)&(u<=e[3]*sx+.1)&(v>=e[2]*sz-.1)&(v<=e[5]*sz+.1))
    for q in taken:
        if abs(q[0]-x0)<30 and abs(q[1]-z0)<30:
            C,S_=math.cos(q[2]),math.sin(q[2]);dx,dz=q[0]-x0,q[1]-z0;u=(X-dx)*C-(Z-dz)*S_;v=(X-dx)*S_+(Z-dz)*C;free&=~((abs(u)<q[3]/2+.3)&(abs(v)<q[4]/2+1.2))
    if not len(legs): why['no walk line']+=1;continue
    # room from the edge of what is free, and from the edge of the pavement
    df=(edt(np.pad(free,1))[1:-1,1:-1]-.5)/PER;road=G['k']==1;dr=(edt(~road)-.5)/PER if road.any() else np.full((N,N),99.)
    w0,l0=KIND[o['type']];best=None
    a_=np.array([q[:4] for q in legs],float);mx,mz=(a_[:,0]+a_[:,2])/2-x0,(a_[:,1]+a_[:,3])/2-z0;ln=np.hypot(a_[:,2]-a_[:,0],a_[:,3]-a_[:,1]);ang=np.arctan2(a_[:,2]-a_[:,0],a_[:,3]-a_[:,1])%math.pi
    turns={round(t/(math.pi/60)) for t,l in zip(ang,ln) if l>2}
    cx,cz=np.mean(cen[o['id']],0)
    def ok(P): i=np.rint((P[...,0]+H/PER)*PER).astype(int);j=np.rint((P[...,1]+H/PER)*PER).astype(int);bad=(i<0)|(j<0)|(i>=N)|(j>=N);i=np.clip(i,0,N-1);j=np.clip(j,0,N-1);return i,j,bad
    R=np.arange(-14,14.01,.25);PX,PZ=np.meshgrid(R,R);PX=PX.ravel();PZ=PZ.ravel();D=np.hypot(PX,PZ);k=D<14;PX,PZ,D=PX[k],PZ[k],D[k];i,j,_=ok(np.stack([PX,PZ],-1));k=df[j,i]>w0*.8/2;PX,PZ,D=PX[k],PZ[k],D[k]
    if not len(PX): why['no room']+=1;continue
    for narrow in(1,.8):
        w=w0*narrow
        for t in turns:
            t*=math.pi/60;C,S_=math.cos(t),math.sin(t)
            U,V=np.meshgrid(np.linspace(-w/2-.1,w/2+.1,8),np.linspace(-l0/2-.1,l0/2+.1,int(l0/.24)+2));U,V=U.ravel(),V.ravel()
            fx=U*C+V*S_;fz=-U*S_+V*C
            i,j,bad=ok(np.stack([PX[:,None]+fx,PZ[:,None]+fz],-1));good=(free[j,i]&~bad).all(1)
            if not good.any(): continue
            PX_,PZ_,D_=PX,PZ,D;PX,PZ,D=PX[good],PZ[good],D[good];i=i[good];j=j[good];good=np.ones(len(PX),bool)
            ends=[];  # a strip to walk past: 1.2 m wide, on one side all along
            pas=[]
            for sd in(-1,1):
                U2,V2=np.meshgrid(sd*(w/2+np.array([.2,.45,.7,.95,1.2])),np.linspace(-l0/2,l0/2,int(l0/.4)+1));U2,V2=U2.ravel(),V2.ravel()
                i2,j2,b2=ok(np.stack([PX[:,None]+U2*C+V2*S_,PZ[:,None]-U2*S_+V2*C],-1));pas.append((walk[j2,i2]&~b2).all(1))
            pas=pas[0]|pas[1]
            for way in(1,-1):
                U3,V3=np.meshgrid(np.linspace(-.6,.6,4),way*(l0/2+np.array([.3,.6,.9,1.2])));U3,V3=U3.ravel(),V3.ravel()
                i3,j3,b3=ok(np.stack([PX[:,None]+U3*C+V3*S_,PZ[:,None]-U3*S_+V3*C],-1));land=(free[j3,i3]&~b3).all(1)
                m=good&land&pas
                if not m.any(): continue
                ii,jj,_=ok(np.stack([PX,PZ],-1));edge=dr[jj,ii]-w/2      # (from its side to the road)
                out_=way*(S_*(x0+PX-cx)+C*(z0+PZ-cz))
                sc=D+2*np.abs(np.minimum(edge,3)-.6)+(1.5*(edge<.4))-.8*np.sign(out_)*(len(cen[o['id']])>1)+2*(1-narrow)*5
                sc=np.where(m,sc,1e9);q=int(sc.argmin())
                if sc[q]<1e9 and (best is None or sc[q]<best[0]): best=(float(sc[q]),x0+PX[q],z0+PZ[q],(t+(0 if way>0 else math.pi))%(2*math.pi),w,l0,float(D[q]))
            PX,PZ,D=PX_,PZ_,D_
        if best: break
    if not best: why['no room']+=1;continue
    _,x,z,t,w,l,d=best;C,S_=math.cos(t),math.sin(t)
    # the ground under it as a plane along it
    v=np.linspace(-l/2,l/2,9);u=np.linspace(-w/2,w/2,5);U,V=np.meshgrid(u,v);i,j,_=ok(np.stack([x-x0+U*C+V*S_,z-z0-U*S_+V*C],-1));y=hh[j,i];r,y_=np.polyfit(V.ravel(),y.ravel(),1);off=y-(y_+r*V)
    if abs(off).max()>.35: why['uneven']+=1;continue
    taken.append((x,z,t,w,l));out.append(dict(o,X=x,Z=z,Y=float(y_),turn=t,w=w,l=l,rise=float(r),off=float(abs(off).max()),low=float(off.min()),moved=d));why['placed '+('narrow' if w<w0 else 'whole')]+=1
print(', '.join(f'{v} {k}' for k,v in why.most_common()),'; moved (m), half of them, 90%, most:',*np.percentile([o['moved'] for o in out],[50,90,100]).round(1))

# ---- the shapes. x across, z along: + where one goes in; m
class Shape:
    def __init__(s): s.q=[];s.n={}
    def quad(s,k,*p): p=np.array(p,float);n=np.cross(p[1]-p[0],p[2]-p[0]);s.q.append((k,p,n/np.linalg.norm(n)))
    def box(s,k,x0,x1,y0,y1,z0,z1,skip=''):
        P=lambda x,y,z:(x,y,z)
        for f,p in dict(r=[P(x1,y0,z1),P(x1,y0,z0),P(x1,y1,z0),P(x1,y1,z1)],l=[P(x0,y0,z0),P(x0,y0,z1),P(x0,y1,z1),P(x0,y1,z0)],t=[P(x0,y1,z1),P(x1,y1,z1),P(x1,y1,z0),P(x0,y1,z0)],b=[P(x0,y0,z0),P(x1,y0,z0),P(x1,y0,z1),P(x0,y0,z1)],f=[P(x0,y0,z1),P(x1,y0,z1),P(x1,y1,z1),P(x0,y1,z1)],k=[P(x1,y0,z0),P(x0,y0,z0),P(x0,y1,z0),P(x1,y1,z0)]).items():
            if f not in skip: s.quad(k,*p)
    def round(s,k,x,z,R,n,ball=None):      # rings (radius, y) from the bottom up
        a=np.arange(n)*2*math.pi/n
        for (r0,y0),(r1,y1) in zip(R,R[1:]):
            for i in range(n):
                j=(i+1)%n;p=lambda r,y,i:(x+r*math.sin(a[i]),y,z+r*math.cos(a[i]))
                if r1<1e-6: s.quad(k,p(r0,y0,i),p(r0,y0,j),p(1e-3,y1,j),p(1e-3,y1,i))
                elif r0<1e-6: s.quad(k,p(1e-3,y0,i),p(1e-3,y0,j),p(r1,y1,j),p(r1,y1,i))
                else: s.quad(k,p(r0,y0,i),p(r0,y0,j),p(r1,y1,j),p(r1,y1,i))
                def out(q,r=max(r0,r1),sl=(r0-r1)/max(y1-y0,1e-6)): v=np.array([q[0]-x,0,q[2]-z]);v/=max(np.linalg.norm(v),1e-9);v[1]=np.clip(sl,-3,3);return v/np.linalg.norm(v) if not ball else (np.array(q)-[x,ball[0],z])/np.linalg.norm(np.array(q)-[x,ball[0],z])
                s.n[len(s.q)-1]=[out(q) for q in s.q[-1][1]]
W2,L2,IN,CURB,TOP=.95,2.45,.77,.17,1.16
def well(s,near,globe):
    s.box('dark',-IN,IN,-.1,.012,-L2+.18,L2-.09,'b')
    for x0,x1 in((-W2,-IN),(IN,W2)): s.box('stone',x0,x1,-.3,CURB,-L2,L2,'b')
    s.box('stone',-IN,IN,-.3,CURB,-L2,-L2+.18,'brl');s.box('stone',-IN,IN,-.3,.02,L2-.09,L2,'brl');m=.86;c=.025
    bars=lambda x0,x1,z0,z1:[s.box('sub_green',x0,x1,y,y+h,z0,z1,'' if near else 'b') for y,h in((TOP-.05,.05),(CURB+.08,.035))]
    for x in(-m,m): bars(x-c,x+c,-L2+.09,L2-.09)
    bars(-m,m,-L2+.09-c,-L2+.09+c);ends=[-L2+.09,-L2/2,0,L2/2,L2-.09]
    for x in(-m,m):
        for z in ends: s.box('sub_green',x-.035,x+.035,CURB,TOP+.03,z-.035,z+.035,'b')
        if near: [s.box('sub_green',x-.01,x+.01,CURB+.115,TOP-.05,z-.01,z+.01,'bt') for z in np.arange(-L2+.09,L2-.09,.155)[1:] if min(abs(z-e) for e in ends)>.06]
        n=10 if near else 5;z=L2-.09;s.round('sub_green',x,z,[(.055,CURB),(.045,2.3),(.085,2.36),(.085,2.42)] if near else [(.055,CURB),(.05,2.42)],6 if near else 4)
        r=.19;R=[(r*math.sin(t),2.58-r*math.cos(t)) for t in np.linspace(.25,math.pi,7 if near else 5)];R[-1]=(0,2.58+r);h=len(R)//2;s.round('globe_white' if globe=='globe_green' else globe,x,z,R[:h+1],n,(2.58,r));s.round(globe,x,z,R[h:],n,(2.58,r))
    if near: [s.box('sub_green',x-.01,x+.01,CURB+.115,TOP-.05,-L2+.08,-L2+.1,'bt') for x in np.arange(-m,m,.155)[1:]]
def canopy(s,near):
    for x in(-.98,.98):
        for z in(-2.3,0,2.3): s.box('steel' if 0 else 'pole',x-.04,x+.04,0,2.75-.1*(x>0),z-.04,z+.04,'bt')
    s.box('glassdark',-1.2,1.2,2.75,2.79,-2.7,2.9);s.box('pole',-1.24,1.24,2.68,2.76,2.86,2.94);s.box('pole',-1.24,1.24,2.68,2.76,-2.74,-2.66)
def lift(s,near):
    s.box('stone',-1.05,1.05,-.3,.06,-1.05,1.05,'b');a=1.0
    for x in(-a,a):
        for z in(-a,a): s.box('pole',x-.05,x+.05,.06,3.0,z-.05,z+.05,'bt')
    s.box('glass',-a+.02,a-.02,.1,2.25,-a+.02,a-.02,'tbf');s.box('glassdark',-a+.02,a-.02,2.25,2.9,-a+.02,a-.02,'tb');s.box('pole',-1.08,1.08,2.9,3.06,-1.08,1.08)
    s.box('glass',-.9,.9,.08,2.2,.9,.96,'bk')
    if near: s.box('dark',-.01,.01,.1,2.15,.95,.965,'btk');[s.box('pole',-a,a,y,y+.05,-a,a,'tbf') for y in(1.05,)]
PARTS=dict(subway_stair=lambda s,n:well(s,n,'globe_green'),subway_exit=lambda s,n:well(s,n,'globe_red'),subway_canopy=canopy,subway_lift=lift)
KINDS=['dark','stone','sub_green','globe_green','globe_white','globe_red','pole','glassdark','glass','cap']+['route_'+k for k in('red','green','purple','blue','orange','lime','brown','grey','yellow','dark')]
def library():
    V,NN,I,ix=[],[],[],{};nv=ni=0
    for n,f in PARTS.items():
        ix[n]=[]
        for near in(True,False):
            s=Shape();f(s,near);v=[];t=[]
            for e,(k,p,nn) in enumerate(s.q): b_=len(v);N_=s.n.get(e,[nn]*4);v+=[(*np.round(c*1000),KINDS.index(k),*np.round(m*127)) for c,m in zip(p,N_)];t+=[b_,b_+1,b_+2,b_,b_+2,b_+3]
            v=np.array(v,int);V.append(v[:,:4].astype('<i2'));NN.append(np.column_stack([v[:,4:],np.zeros(len(v),int)]).astype('i1'));I.append(np.array(t,'<u2'));ix[n].append([nv,len(v),ni,len(t)]);nv+=len(v);ni+=len(t)
    h=json.dumps(dict(kinds=KINDS,vertices=nv,indexes=ni,parts=ix,**{'with':{}}),separators=(',',':')).encode();h+=b' '*(-(len(h)+4)%4);return gzip.compress(len(h).to_bytes(4,'little')+h+b''.join(v.tobytes() for v in V+NN+I),9,mtime=0)

# ---- what is written on them (boards.h: cm, y up): the station's name under a white line, and its lines' discs
DISC={**dict.fromkeys('123',0),**dict.fromkeys('456',1),'7':2,**dict.fromkeys('ACE',3),**dict.fromkeys('BDFM',4),'G':5,**dict.fromkeys('JZ',6),'L':7,**dict.fromkeys('NQRW',8),'S':9}
def board(o,w,h):
    name=o['name'].split('/')[0] if len(o['name'])>30 else o['name'];M=[('r',0,h/2-5,1.6,w-12,-1,0),('t',0,h*.14,h*.21,w-16,name,0)];r=[k for k in o['routes'].split() if k in DISC];s=min(h*.36,(w-14)/max(len(r),1)/1.12)
    return [w,h,3]+M+[('c',(i-(len(r)-1)/2)*s*1.12,-h*.25,s,s,k,DISC[k]) for i,k in enumerate(r)]
A=[]      # part, x, y, z, turn, stretches, rise, face
for o in out:
    C,S_=math.cos(o['turn']),math.sin(o['turn']);k=o['w']/(2.1 if o['type']=='Elevator' else 1.9);put=lambda n,x,y,z,t=0,s=(1,1,1),r=0,f=None:A.append((n,o['X']+x*C+z*S_,o['Y']+y+o['rise']*z,o['Z']-x*S_+z*C,o['turn']+t,s,r,f))
    if o['type']=='Elevator':
        put('subway_lift',0,o['low'],0,s=(k,1,k))
        for t in(0,math.pi/2,-math.pi/2,math.pi): put('panel_black',math.sin(t)*1.1*k,2.6+o['low'],math.cos(t)*1.1*k,t,(1.7*k,.52,1),f=board(o,round(170*k),52))
        continue
    put('subway_stair' if o['entry'] else 'subway_exit',0,0,0,s=(k,1,1),r=o['rise'])
    if 'Escalator' in o['type']: put('subway_canopy',0,0,0,s=(k,1,1),r=o['rise'])
    for t in(math.pi/2,-math.pi/2): put('panel_black',math.sin(t)*(.93*k+.03),.92,1.45,t,(1.6,.56,1),f=board(o,160,56))
    put('panel_black',0,.92,-2.43,math.pi,(1.5*k,.56,1),f=board(o,round(150*k),56))
OUT=Path(arg('--out',TMP/'set'));OUT.mkdir(parents=True,exist_ok=True);[f.unlink() for f in OUT.glob('*.bin.gz')];(OUT/'parts.bin.gz').write_bytes(library());by=collections.defaultdict(list);[by[int(a[1]//400),int(a[3]//400)].append(a) for a in A]
for (a,c),L in by.items():
    L.sort(key=lambda p:p[0]);base=float(math.floor(min(p[2] for p in L)));q=np.array([[(p[1]-a*400)*160,(p[2]-base)*160,(p[3]-c*400)*160,p[4]%(2*math.pi)/(2*math.pi)*65536%65535.6,p[5][0]*1000,p[5][1]*1000,p[5][2]*1000,p[6]*4000+32768] for p in L]).round();assert q.min()>=0 and q.max()<65536
    T,F=[],[];say=lambda s:T.index(s) if s in T else (T.append(s),len(T)-1)[1]
    for p in L:
        if p[7]: F.append(p[7][:3]+[[m[0],*(int(round(v)) for v in m[1:5]),say(m[5]) if m[0] in'tc' else -1,m[6]] for m in p[7][3:]])
    h=json.dumps(dict(base=base,sets=[[n,sum(p[0]==n for p in L)] for n in sorted({p[0] for p in L})],tags=dict(panel_black=list(range(len(F)))),faces=F,texts=T),separators=(',',':')).encode();h+=b' '*(-(len(h)+4)%4);(OUT/f'{a}_{c}.bin.gz').write_bytes(gzip.compress(len(h).to_bytes(4,'little')+h+q.astype('<u2').tobytes(),9,mtime=0))
P=tool();run=lambda *a:subprocess.run([str(k) for k in(P,*a)],check=True)
run('library',TMP/'own.gz',HERE/'parts.txt',OUT)
was=Q/'parts.gz'
if b'subway_stair\0' in lib: # (the library before them: --before's, or the newest in git that has none)
    show=lambda c:subprocess.run(['git','show',c+':assets/real/nyc/squares/parts.gz'],cwd=ROOT,stdout=subprocess.PIPE,check=True).stdout
    for c in [arg('--before',None)] if arg('--before',None) else subprocess.run(['git','log','--format=%H','--','assets/real/nyc/squares/parts.gz'],cwd=ROOT,stdout=subprocess.PIPE,check=True,text=True).stdout.split():
        z=show(c)
        if b'subway_stair\0' not in gzip.decompress(z): was=TMP/'was.gz';was.write_bytes(z);break
    else: sys.exit('no library without them in git')
run('join',TMP/'all.gz',was,TMP/'own.gz');(Q/'parts.gz').write_bytes((TMP/'all.gz').read_bytes());run('add',Q,OUT)
print(collections.Counter(a[0] for a in A),len(by),'squares')
