# everything that lies over X,Z within R of 3 m up, as it is now and as it was
import sys,numpy as np; sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld'); import newroads as n
X,Z,R=map(float,sys.argv[1:4]); k=(int(X//400),int(Z//400)); d=np.fromfile('w/redo.bin','<i4'); o=0
for kk in map(tuple,np.fromfile('w/list2.bin','<i4').reshape(-1,2).tolist()):
    for lv in(0,1):
        if kk==k and lv==0: N=d[o+1:o+1+d[o]*11].reshape(-1,11).copy(); N[:,[2,5,8]]+=k[0]*40000; N[:,[4,7,10]]+=k[1]*40000
        o+=1+d[o]*11
import shapely
for w,t in(('was',n.told('w')[k][0]),('now',N)):
    v=n.corners(t)/100.; g=shapely.convex_hull(shapely.multipoints([q for q in v[:,:,[0,2]]])); m=shapely.distance(g,shapely.Point(X,Z))<R
    for q,c in zip(t[m],v[m]): print(w,q[:2].tolist(),c.round(2).tolist())
