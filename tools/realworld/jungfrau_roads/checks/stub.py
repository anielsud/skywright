# old road pieces beside a track's end that are gone: which, and what the lines say there
import sys,numpy as np,shapely; sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld'); import newroads as n
from shapely.strtree import STRtree
from shapely.ops import unary_union
W='w'; n.lines(W); Q,D=n.told(W),n.drawn(W); d=np.fromfile('w/redo.bin','<i4'); o=0; now={}
for kk in map(tuple,np.fromfile('w/list2.bin','<i4').reshape(-1,2).tolist()):
    for lv in(0,1):
        if lv==0: now[kk]=d[o+1:o+1+d[o]*11].reshape(-1,11)
        if lv==0: now[kk]=now[kk].copy(); now[kk][:,[2,5,8]]+=kk[0]*40000; now[kk][:,[4,7,10]]+=kk[1]*40000
        o+=1+d[o]*11
tot=0
for k,t in now.items():
    old=Q[k][0]; g=lambda t,ks: n.joined(t[(t[:,0]!=2)&np.isin(t[:,1],ks)])
    r0=g(old,(1,)); r1=g(t,(1,2,3)); tr=g(t,(15,16)); wet=old[(old[:,0]==1)&(old[:,1]==16)]
    if k==(23,11): print(r0.bounds,r1.bounds,tr.bounds,len(tr.wkb))
    gone=r0.difference(r1.buffer(60)).difference(tr).buffer(-60).buffer(60)
    for p in n.polys(gone):
        if p.area<4e4 or p.buffer(150).intersection(tr).area<2e4 or p.distance(r1)>300 : continue
        q=p.buffer(150).intersection(tr).representative_point(); c=p.representative_point(); m=np.array([[c.x,c.y]])
        bed=n.past('bed',np.array([[q.x,q.y]]))[0]
        if bed<300: continue
        tot+=1; print(k,round(p.area/1e4),'m2 at',round(c.x/100+k[0]*0,1),round(c.y/100,1),'street',round(n.past('street',m)[0]),'path',round(n.past('path',m)[0]))
print(tot)
