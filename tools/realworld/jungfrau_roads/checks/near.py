import sys,numpy as np; sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld'); import newroads as n
X,Z,R=map(float,sys.argv[1:4]); d=np.fromfile('w/redo.bin','<i4'); o=0
nm='GROUND ROAD WALK KERB SIDE STONE DECK UNDER PIER TUBE FLOOR LAMP WHITE YELLOW WATER SAND GRAVEL PAVERS BALLAST'.split()
for kk in map(tuple,np.fromfile('w/list2.bin','<i4').reshape(-1,2).tolist()):
    for lv in(0,1):
        if lv==0 and abs(kk[0]*400+200-X)<600 and abs(kk[1]*400+200-Z)<600:
            N=d[o+1:o+1+d[o]*11].reshape(-1,11).copy(); N[:,[2,5,8]]+=kk[0]*40000; N[:,[4,7,10]]+=kk[1]*40000; v=n.corners(N)/100.; c=v.mean(1); m=np.hypot(c[:,0]-X,c[:,2]-Z)<R
            for k in np.unique(N[m,1]): q=v[m&(N[:,1]==k)]; print(kk,nm[k],len(q),q.reshape(-1,3).min(0).round(1),q.reshape(-1,3).max(0).round(1))
        o+=1+d[o]*11
