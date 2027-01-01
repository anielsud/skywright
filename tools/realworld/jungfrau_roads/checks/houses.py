"""houses over the drawn roads from above: python houses.py OUT.png X,Z ... (60 m wide each)"""
import sys,os,json,numpy as np; sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld'); import newroads as n
from PIL import Image,ImageDraw
W=os.path.expanduser('~/.cache/skywright-real/lauterbrunnen/roads/w'); D=n.drawn(W); z=np.load(W+'/../home/.cache/skywright-real/nyc/planimetric/city/plan/stations_base.npz'); import pickle,shapely; B=[np.asarray(g.exterior.coords) for g in shapely.from_wkb(pickle.load(open(W+'/homes.pkl','rb')))]; bc=np.array([b.mean(0) for b in B]); S=480; H=40.; P=[tuple(map(float,a.split(','))) for a in sys.argv[2:]]; im=Image.new('RGB',(S*4,S*((len(P)+3)//4)),'#fff')
for i,(X,Z) in enumerate(P):
    t=Image.new('RGB',(S,S),'#9c6'); d=ImageDraw.Draw(t,'RGBA'); q=lambda a:[((x-X+H)/2/H*S,(y-Z+H)/2/H*S) for x,y in a]
    for k in {(int((X+a)//400),int((Z+b)//400)) for a in(-H,H) for b in(-H,H)}:
        if k in D:
            T=D[k][0]; T=T[np.isin(T[:,1],(1,2,6))]; v=n.corners(T)[:,:,[0,2]]/100.
            for x,c in zip(v,T[:,1]): d.polygon(q(x),fill={1:'#777',2:'#ccc',6:'#559'}[int(c)])
    for j in np.flatnonzero(np.hypot(*(bc-(X,Z)).T)<H*2): d.polygon(q(B[j]),fill=(200,60,40,110),outline='#700')
    m=np.flatnonzero((abs(z['x']-X)<H)&(abs(z['z']-Z)<H)); [d.ellipse((a-2,b-2,a+2,b+2),fill='#00f') for a,b in q(np.c_[z['x'][m],z['z'][m]])]; d.text((5,5),'%d %d'%(X,Z),fill='#000'); im.paste(t,(i%4*S,i//4*S))
im.save(sys.argv[1])
