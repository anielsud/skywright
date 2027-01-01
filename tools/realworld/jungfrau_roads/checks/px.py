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
W,H=1400,813; f=.5*H/np.tan(np.radians(60)/2); nn=['GROUND','ROAD','WALK','KERB','SIDE','STONE','DECK','UNDER','PIER','TUBE','FLOOR','LAMP','WHITE','YELLOW','WATER','SAND','GRAVEL','PAVERS','BALLAST']
for a in sys.argv[7:]:
    x,y=map(float,a.split(',')); D=L*f+R*(x-W/2)-U*(y-H/2); D/=np.linalg.norm(D); den=nr@D; p=np.cross(np.broadcast_to(D,e2.shape),e2); det=(e1*p).sum(1); det=np.where(abs(det)<1e-12,1e-12,det); s_=C-A; u=(s_*p).sum(1)/det; q=np.cross(s_,e1); w=(q@D)/det; tt=(e2*q).sum(1)/det; h=np.flatnonzero((u>=0)&(w>=0)&(u+w<=1)&(tt>.05)); h=h[np.argsort(tt[h])][:5]
    print(a,' ; '.join('%s%s %.1fm at %s'%(nn[t[j,1]],'' if den[j]<0 else '(back)',tt[j],np.round(C+D*tt[j],2).tolist()) for j in h))
