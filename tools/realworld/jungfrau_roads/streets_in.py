"""the new streets' lines into roadside.bin.gz, in place of the old ones (paths and railways stay)"""
import side,gzip,sys,numpy as np,shapely,os
G=__import__('os').path.expanduser('~') + '/Development/sw-loop/assets/real/lauterbrunnen/roadside.bin.gz'; W=os.path.dirname(os.path.abspath(__file__))+'/w'; src=W+'/was/../roadside.was.gz'
if not os.path.exists(src): open(src,'wb').write(open(G,'rb').read())
h,P=side.read(src); C=W+'/../home/.cache/skywright-real/nyc/planimetric/city/'; z=np.load(C+'plan/stations_base.npz'); q=np.load(C+'xsec/xsec.npz'); w=np.zeros(len(z['x']))
for a,b,v in zip(q['i0'],q['i1'],q['width']): w[a:b]=v
x,y=side.co(P['px']),side.co(P['pz']); s=np.r_[0,np.cumsum(P['n'])]; up=np.zeros(h['points'],bool); up[P['up']]=True; L=[]
for k in range(h['roads']):
    if P['how'][k]&8: a,b=s[k],s[k+1]; L.append((np.c_[x[a:b],y[a:b]],int(P['wide'][k]),int(P['how'][k]),up[a:b]))
old=len(L); ro=z['road']; e=np.r_[0,np.flatnonzero(np.diff(ro))+1,len(ro)]; import json; RB=json.load(open(C+'plan/roads_base.json')); deg=np.zeros(1+max(n for r in RB for n in r['nodes']),int)
for r in RB:
    for n in r['nodes']: deg[n]+=1
for a,b in zip(e[:-1],e[1:]):
    lv=z['level'][a:b]>0; cutw=np.flatnonzero((np.diff(w[a:b])!=0))+1; r=RB[ro[a]]
    for i,j in zip(np.r_[0,cutw],np.r_[cutw,b-a]):
        j1=min(j+1,b-a); p=np.c_[z['x'][a+i:a+j1],z['z'][a+i:a+j1]]; u=lv[i:j1]
        if len(p)<2: continue
        keep=np.zeros(len(p),bool); brk=np.r_[0,np.flatnonzero(np.diff(u.astype(int)))+1,len(p)-1]
        for m,n in zip(brk[:-1],brk[1:]):
            if n<=m: continue
            l=shapely.simplify(shapely.linestrings(p[m:n+1]),.12); c=np.asarray(l.coords); t=0
            for v in c:
                while np.abs(p[m+t]-v).max()>1e-9: t+=1
                keep[m+t]=True
        k=np.flatnonzero(keep); how=(1 if r['ring'] and i==0 and j==b-a else 0)|(2 if i==0 and deg[r['nodes'][0]]==1 and not r['ring'] else 0)|(4 if j==b-a and deg[r['nodes'][-1]]==1 and not r['ring'] else 0)
        c=np.round(p[k]*100).astype(int)
        if how&1: c=c[:-1] if (c[0]==c[-1]).all() else c; k=k[:len(c)]
        L.append((c,int(round(w[a+i]*100)),how,u[k]))
A=np.concatenate([l[0] for l in L]); P['n']=np.array([len(l[0]) for l in L],'<u2'); P['wide']=np.array([l[1] for l in L],'<u2'); P['how']=np.array([l[2] for l in L],np.uint8); P['px'],P['pz']=side.oc(A[:,0]),side.oc(A[:,1]); U=np.concatenate([l[3] for l in L]); P['up']=np.flatnonzero(U).astype('<u4'); print('streets',h['roads']-old,'->',len(L)-old,'points',h['points'],'->',len(A),'up',h['up'],'->',int(U.sum()))
h.update(roads=len(L),points=len(A),up=int(U.sum())); X=np.array([h['start'][:2]]); d=np.hypot(z['x']-X[0,0],z['z']-X[0,1]); k=int(d.argmin()); print('start',h['start'],'nearest new road %.1f m'%d[k],z['x'][k],z['z'][k],'dir',z['tx'][k],z['tz'][k],'width',w[k])
t=np.array([z['tx'][k],z['tz'][k]],float); t*=np.sign(t@np.array(h['start'][2:4])); nr=np.array([-t[1],t[0]]); off=w[k]/4; h['start']=[float(z['x'][k]+nr[0]*off),float(z['z'][k]+nr[1]*off),float(t[0]),float(t[1]),float(off),h['start'][5]]; print('start now',h['start'])
b=side.write(h,P); open(G,'wb').write(gzip.compress(b,9,mtime=0)); print(len(open(src,'rb').read()),'->',len(open(G,'rb').read()),'bytes')
