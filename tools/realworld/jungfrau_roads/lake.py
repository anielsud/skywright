import sys; sys.path.insert(0,__import__('os').path.expanduser('~') + '/.cache/skywright-real/lauterbrunnen/roads'); from holes import *; import shapely
Q=n.told(W); d=np.fromfile(W+'/redo.bin','<i4'); o=0; tot=[]
for k in map(tuple,np.fromfile(W+'/list2.bin','<i4').reshape(-1,2).tolist()):
    for lv in(0,1):
        t=d[o+1:o+1+d[o]*11].reshape(-1,11).copy(); o+=1+d[o]*11; t[:,[2,5,8]]+=k[0]*40000; t[:,[4,7,10]]+=k[1]*40000
        if lv: continue
        w=Q[k][0]; wt=w[w[:,1]==14]; nw=t[t[:,1]==14]
        if not len(wt): continue
        X,Z=np.meshgrid(np.arange(100,40000,200)+k[0]*40000,np.arange(100,40000,200)+k[1]*40000); x,z=X.ravel(),Z.ravel()
        land=np.isin(t[:,1],(0,1,2,15,16,17,18)); lo=np.isin(w[:,1],(0,1,2,15,16,17,18)); a=n.Sheet(w[lo]).at(x,z); b=n.Sheet(t[land]).at(x,z); h=n.Sheet(wt).at(x,z); hy=h[np.isfinite(h)]; lev=np.median(hy) if len(hy) else np.median(n.corners(wt)[:,:,1]); print(k,'water tris',len(wt),len(nw),'level',lev,'water heights',np.unique(n.corners(wt)[:,:,1])[:6]); 
        over=np.isfinite(h); m=over&(a>h)&(b<h); print('  under water now, dry before: %d m2'%(m.sum()*4), 'deepest cm',(h-b)[m].max() if m.any() else 0, list(zip((x[m]/100).round()[:4],(z[m]/100).round()[:4])),'| near water: change cm',np.nanpercentile((b-a)[over],[1,50,99]).round() if (np.isfinite(b-a)&over).any() else '')
