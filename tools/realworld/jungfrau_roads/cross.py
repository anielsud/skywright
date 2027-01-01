"""where roads cross railways on one level: w/cross.json [[road station index, rail height, how far off now]]"""
import json,numpy as np,shapely,os
from scipy.spatial import cKDTree
W=os.path.dirname(os.path.abspath(__file__))+'/w'; B=np.load(W+'/ballast.npy'); C=B.mean(1); T=cKDTree(C[:,[0,2]])
O=json.load(open(__import__('os').path.expanduser('~') + '/Development/sw-loop/assets/real/lauterbrunnen/osm.json')); z=np.load(W+'/../home/.cache/skywright-real/nyc/planimetric/city/plan/stations_base.npz'); x,y,h,r,lev,hid=(z[k] for k in('x','z','h','road','level','hidden'))
O['rails']=[q for q in O['rails'] if not q[4]]; S=[np.reshape(q[2],(-1,2)) for q in O['rails']]; seg=np.concatenate([np.c_[p[:-1],p[1:]] for p in S]); kind=np.concatenate([[q[0]*10+q[1]]*(len(p)-1) for q,p in zip(O['rails'],S)]); tree=shapely.STRtree(shapely.linestrings(seg.reshape(-1,2,2)))
k=np.flatnonzero(r[1:]==r[:-1]); g=shapely.linestrings(np.stack([np.c_[x[k],y[k]],np.c_[x[k+1],y[k+1]]],1)); a,b=tree.query(g,predicate='intersects'); out=[]; n=[]
for i,j in zip(a,b):
    s=k[i]; d,q=T.query([x[s],y[s]],k=12); q=q[d<16]
    if not len(q): n.append((round(x[s]),round(y[s]),int(kind[j]))); continue
    H=B[q].reshape(-1,3); w=1/(np.hypot(H[:,0]-x[s],H[:,2]-y[s])+1)**2; out.append((int(s),float((H[:,1]*w).sum()/w.sum()),int(lev[s]),int(hid[s]),int(kind[j])))
o=np.array([(v[1]-h[v[0]]) for v in out]); print(len(a),'crossings;',len(n),'with no bed near',n[:12]); L=np.array([[v[2],v[3]] for v in out]); fl=(L==0).all(1); print('on the ground',fl.sum(),np.histogram(o[fl],[-50,-8,-3,-1.5,-.5,.5,1.5,3,8,50]))
OR=np.concatenate([np.load(f'{W}/old_{q}.npy') for q in (1,6,10)]); OC=OR.reshape(-1,3); OT=cKDTree(OC[:,[0,2]]); pin=[]
for v,e in zip(out,o):
    s=v[0]; d,q=OT.query([x[s],y[s]],k=24); H=OC[q[d<14],1]; was=H[np.argmin(abs(H-v[1]))]-v[1] if len(H) else np.nan
    how=''
    if not hid[s] and v[4]%10==0:
        if v[2]==0 and abs(was)<1.2 and abs(e)<22: how='level'; to=v[1]
        elif v[2]==2 and was>1.5 and e>-5: how='over'; to=v[1]+5.3
        elif v[2]==2 and abs(was)<1 and e>-5: how='level'; to=v[1]
    if how: pin.append([v[0],to])
    if abs(e)>.5 or how: print(round(x[s]),round(y[s]),'rail - road now %6.1f'%e,'old road - rail %6.1f'%was,'rail kind',v[4],'road level',v[2],v[3],how)
json.dump(pin,open(W+'/cross.json','w')); print(len(pin),'places where a road is tied to a railway')
