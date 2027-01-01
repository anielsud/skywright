# every kept old piece: area, how much of it lies over 10 m from a new road, its mean width, where; those mostly beside one first
import sys,numpy as np,shapely; sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld'); import newroads as n
n.lines('w'); Q,D=n.told('w'),n.drawn('w'); out=[]
for k in D:
    if k not in Q: continue
    near=Q[k][0]; t=D[k][0]; look=near[:,1]; m=n.corners(near)[:,:,[0,2]].mean(1); f=(near[:,0]!=2)&(look==1)&~n.raised(near); st=n.past('street',m); pa=n.past('path',m); lot=f&(st>250)&~(pa<np.minimum(st,150))
    if not lot.any(): continue
    by=n.joined(t[(t[:,0]==1)&(t[:,1]!=18)]); b2=by.buffer(1000,quad_segs=2)
    for q in n.polys(n.joined(near[lot]).buffer(-100).buffer(110)):
        if q.area<4e5: continue
        a=q.area/1e4; far=q.difference(b2).area/1e4; w=2*q.area/q.length/100; c=q.representative_point(); r=[k[0]*40000+50,k[1]*40000+50]; rim=not shapely.box(*r,r[0]+39900,r[1]+39900).contains(q); out.append((far/a,a,far,w,rim,round(c.x/100),round(c.y/100),q.distance(by)/100))
out.sort(); print(len(out),'pieces'); 
for o in out:
    if o[0]<.6 and o[2]>40 or (o[4] and o[2]<40): print('%.2f far, %.0f m2, %.0f far, width %.1f rim %d at %d %d, %.1f m off'%o)
