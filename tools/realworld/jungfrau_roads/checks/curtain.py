# new upright stone/concrete over 2 m high right on a new road, its top on a railway's bed
import sys,numpy as np,shapely; sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld'); import newroads as n
Q=n.told('w'); d=np.fromfile('w/redo.bin','<i4'); o=0; tot=0
for k in map(tuple,np.fromfile('w/list2.bin','<i4').reshape(-1,2).tolist()):
    for lv in(0,1):
        if lv==0:
            t=d[o+1:o+1+d[o]*11].reshape(-1,11).copy(); t[:,[2,5,8]]+=k[0]*40000; t[:,[4,7,10]]+=k[1]*40000; old=set(map(bytes,Q[k][0][:,:11].astype('<i4')))
            w=t[(t[:,0]==2)&np.isin(t[:,1],(4,5))&(n.area2(t)==0)]; r=t[(t[:,1]==1)&(n.area2(t)!=0)]
            b=t[t[:,1]==18]; B=set(map(tuple,n.corners(b).reshape(-1,3).tolist()))
            if len(w) and len(b) and len(r):
                v=n.corners(w); hit=np.array([sum(tuple(p) in B for p in q.tolist())>=1 for q in v]); h=np.ptp(v[:,:,1],axis=1)>200; w=v[hit&h]
                if len(w):
                    R=n.joined(r).buffer(-90); m=w.mean(1)[:,[0,2]]; on=shapely.contains_xy(R,m)
                    for q in w[on]: tot+=1; print(k,(q.mean(0)/100).round(1).tolist(),'high',np.ptp(q[:,1])/100)
        o+=1+d[o]*11
print(tot)
