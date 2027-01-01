"""from a camera: where a ray that should meet the ground meets nothing that faces it: python eye.py X Y Z LX LY LZ"""
import sys,numpy as np; sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld'); import newroads as n
C=np.array(list(map(float,sys.argv[1:4]))); L=np.array(list(map(float,sys.argv[4:7]))); L/=np.linalg.norm(L); d=np.fromfile('w/redo.bin','<i4'); o=0; T=[]
K=(int(np.floor(C[0]/400)),int(np.floor(C[2]/400)))
for kk in map(tuple,np.fromfile('w/list2.bin','<i4').reshape(-1,2).tolist()):
    for lv in(0,1):
        if lv==0 and max(abs(kk[0]-K[0]),abs(kk[1]-K[1]))<2: N=d[o+1:o+1+d[o]*11].reshape(-1,11).copy(); N[:,[2,5,8]]+=kk[0]*40000; N[:,[4,7,10]]+=kk[1]*40000; T.append(N)
        o+=1+d[o]*11
t=np.concatenate(T); v=n.corners(t)/100.; m=np.hypot(*(v.mean(1)-C)[:,[0,2]].T)<120; t,v=t[m],v[m]; A=v[:,0]; e1=v[:,1]-A; e2=v[:,2]-A; nr=np.cross(e1,e2)
nm=['GROUND','ROAD','WALK','KERB','SIDE','STONE','DECK','UNDER','PIER','TUBE','FLOOR','LAMP','WHITE','YELLOW','WATER','SAND','GRAVEL','PAVERS','BALLAST']
R=np.array([-L[2],0,L[0]]); R/=np.linalg.norm(R); U=np.cross(R,L)
W,H=100,58; f=.5*H/np.tan(np.radians(60)/2); rows=[]; seen={}
for y in range(H):
    s=''
    for x in range(W):
        D=L*f+R*(x-W/2+.5)-U*(y-H/2+.5); D/=np.linalg.norm(D); den=nr@D; ok=den<-1e-9; p=np.cross(np.broadcast_to(D,e2.shape),e2); det=(e1*p).sum(1); det=np.where(abs(det)<1e-12,1e-12,det); s_=C-A; u=(s_*p).sum(1)/det; q=np.cross(s_,e1); w=(q@D)/det; tt=(e2*q).sum(1)/det; h=ok&(u>=-1e-6)&(w>=-1e-6)&(u+w<=1+1e-6)&(tt>.05)
        if h.any(): j=np.flatnonzero(h)[tt[h].argmin()]; s+='grwkSTDup=f*..~,o%b'[t[j,1]]
        else:
            s+=' '
            if D[1]<-.03: seen[(x,y)]=np.round(C+D*((568.1-C[1])/D[1]),1).tolist()
    rows.append(s)
print('\n'.join(rows)); print(list(seen.items())[:12],len(seen))
