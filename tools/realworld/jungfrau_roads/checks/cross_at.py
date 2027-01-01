"""what a line across a road cuts, was / drawn / now: python cross_at.py X Z HALF  (across the nearest road there)"""
import sys,os,numpy as np; sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld'); import newroads as n
W=os.path.expanduser('~/.cache/skywright-real/lauterbrunnen/roads/w'); X,Z,H=map(float,sys.argv[1:4]); z=np.load(W+'/../home/.cache/skywright-real/nyc/planimetric/city/plan/stations_base.npz'); i=int(np.hypot(z['x']-X,z['z']-Z).argmin()); c=np.array([z['x'][i],z['z'][i]]); t=np.array([z['tx'][i],z['tz'][i]]); u=np.array([t[1],-t[0]]); print('station',c,'height',z['h'][i],'level',z['level'][i],'across',u)
k=tuple(int(v) for v in np.floor(c/400)); D=n.drawn(W)[k][0]; Q=n.told(W)[k][0]; d=np.fromfile(W+'/redo.bin','<i4'); o=0
for kk in map(tuple,np.fromfile(W+'/list2.bin','<i4').reshape(-1,2).tolist()):
    for lv in(0,1):
        if kk==k and lv==0: N=d[o+1:o+1+d[o]*11].reshape(-1,11).copy(); N[:,[2,5,8]]+=k[0]*40000; N[:,[4,7,10]]+=k[1]*40000
        o+=1+d[o]*11
nm=['GROUND','ROAD','WALK','KERB','SIDE','STONE','DECK','UNDER','PIER','TUBE','FLOOR','LAMP','WHITE','YELLOW','WATER','SAND','GRAVEL','PAVERS','BALLAST']
for what,a in(('was',Q),('drawn',D),('now',N)):
    v=n.corners(a)/100.; s=(v[:,:,[0,2]]-c)@t; w=(v[:,:,[0,2]]-c)@u; y=v[:,:,1]; L=[]
    for j in np.flatnonzero((s.min(1)<0)&(s.max(1)>0)&(w.min(1)<H)&(w.max(1)>-H)):
        p=[]
        for a_,b_ in((0,1),(1,2),(2,0)):
            if s[j,a_]*s[j,b_]<0: f=s[j,a_]/(s[j,a_]-s[j,b_]); p.append((w[j,a_]+(w[j,b_]-w[j,a_])*f,y[j,a_]+(y[j,b_]-y[j,a_])*f))
        if len(p)==2: p.sort(); L.append((p[0][0],p[0][1],p[1][0],p[1][1],nm[a[j,1]]))
    print(what); [print('   %6.1f %7.1f  -> %6.1f %7.1f %s'%q) for q in sorted(set((round(q[0],1),round(q[1],1),round(q[2],1),round(q[3],1),q[4]) for q in L)) if -H<q[2] and q[0]<H]
