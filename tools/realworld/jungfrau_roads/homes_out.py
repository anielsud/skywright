"""what stands where, for the roads to keep off: each footprint of the map as the game builds it (surveyed: under its roofs, half a metre in from the eaves; else the map's outline; nothing where the file says so)
-> w/homes.pkl (polygons, m) and b_out/ (the squares' houses as New York's drawing step reads them)"""
import sys,os,json,gzip,struct,pickle,collections,glob,numpy as np,shapely
R=os.path.expanduser('~/.cache/skywright-real/lauterbrunnen/roads/'); Q=__import__('os').path.expanduser('~') + '/Development/sw-loop/assets/real/lauterbrunnen/'; sys.path.insert(0,R); from game import at as ground
B=json.load(open(Q+'osm.json'))['buildings']; b=gzip.open(Q+'homes.bin.gz').read(); n,nf,nc=struct.unpack('<3I',b[4:16]); H=list(struct.iter_unpack('<IfffIHH4B',b[16:16+28*n])); F=np.frombuffer(b,np.uint8,nf*4,16+28*n).reshape(-1,4)[:,0]; C=np.frombuffer(b,'<i2',nc*3,16+28*n+4*nf).reshape(3,-1)*.02; at=np.r_[0,np.cumsum(F.astype(int))]
P={i:(shapely.make_valid(shapely.polygons(np.array(q[6]).reshape(-1,2))),9.) for i,q in enumerate(B)}; new=0
for h in H:
    of,x,z,_,f,r=h[:6]
    if not r: P.pop(of,None); continue
    g=[shapely.make_valid(shapely.polygons(np.c_[C[0,at[k]:at[k+1]]+x,C[2,at[k]:at[k+1]]+z])) for k in range(f,f+r)]; u=shapely.union_all(g,grid_size=.02).buffer(.05).buffer(-.55,join_style='mitre'); top=C[1,at[f]:at[f+r]].max()
    if u.is_empty: continue
    P[of]=(shapely.simplify(u,.15),float(top)); new+=1
L=[(p,t) for g,t in P.values() for p in shapely.get_parts(g) if p.geom_type=='Polygon' and p.area>4]; G=np.array([p for p,_ in L]); pickle.dump(shapely.to_wkb(G),open(R+'w/homes.pkl','wb')); c=shapely.get_coordinates(shapely.centroid(G)); y=ground(c[:,0],c[:,1]); S=collections.defaultdict(list); [S[tuple(k)].append(i) for i,k in enumerate(np.floor(c/400).astype(int).tolist())]
for f in glob.glob(R+'b_out/*.gz'): os.remove(f)
for (a,d),I in S.items():
    v=[len(I)]
    for i in I: q=np.asarray(G[i].exterior.coords)[:-1]-[(a+.5)*400,(d+.5)*400]; v+=[1,int(y[i]*10)-10,int((y[i]+L[i][1])*10),len(q),*np.clip(np.round(q*10),-32000,32000).astype(int).ravel().tolist()]
    gzip.open(R+f'b_out/{a}_{d}.gz','wb').write(np.clip(v,-32768,32767).astype('<i2').tobytes())
print('houses',len(G),'surveyed',new,'squares',len(S),'highest',int(y.max()))
