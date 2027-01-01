"""houses' outlines that lie on a road, the old ones and the new"""
import sys,os,json,pickle,numpy as np,shapely; sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld'); import newroads as n
W=os.path.expanduser('~/.cache/skywright-real/lauterbrunnen/roads/w'); B=shapely.transform(shapely.from_wkb(pickle.load(open(W+'/homes.pkl','rb'))),lambda c:c*100); Q=n.told(W); D=n.drawn(W)
G=pickle.load(open(W+'/gap.bin','rb')); NP=[shapely.from_wkb(g[5]) for g in G]
def over(polys):
    T=shapely.STRtree(B); a=np.zeros(len(B)); q,j=T.query(polys,predicate='intersects'); np.add.at(a,j,shapely.area(shapely.intersection(polys[q],B[j]))/1e4); return a
new=over(np.concatenate([n.plan(v[0][np.isin(v[0][:,1],(1,))&(n.area2(v[0])!=0)]) for v in D.values()])); old=over(np.concatenate([n.plan(v[0][np.isin(v[0][:,1],(1,))&(n.area2(v[0])!=0)&~n.raised(v[0])]) for k,v in Q.items() if k in D]))
A=shapely.area(B)/1e4; 
for nm,a in(('old roads',old),('new',new)): print(nm,'houses with over 2 m2 on the road',(a>2).sum(),'over 10',(a>10).sum(),'over a fifth of it',(a>A*.2).sum(),'m2',round(a.sum()))
c=shapely.centroid(B); i=np.argsort(-(new-old))[:25]; print([(round(new[k]),round(old[k]),round(A[k]),round(c[k].x/100),round(c[k].y/100)) for k in i]); np.save(W+'/onroad.npy',np.c_[old,new,A])
