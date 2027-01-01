import sys,numpy as np; sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld'); import newroads as n
Q=n.told('w'); D=n.drawn('w'); d=np.fromfile('w/redo.bin','<i4'); o=0; tot=[0,0]; L=[]
for k in map(tuple,np.fromfile('w/list2.bin','<i4').reshape(-1,2).tolist()):
    for lv in(0,1):
        t=d[o+1:o+1+d[o]*11].reshape(-1,11); o+=1+d[o]*11; f=(t[:,0]!=2); a=n.area2(t); sg=np.sign(np.median(np.sign(a[f&(t[:,1]==0)&(a!=0)]))) if (f&(t[:,1]==0)).any() else -1
        b=f&(np.sign(a)==1); m=abs(a[b]).sum()/2e4
        w=Q[k][lv]; fw=w[:,0]!=2; aw=n.area2(w); mw=abs(aw[fw&(aw>0)]).sum()/2e4
        tot[lv]+=m
        if m>5: L.append((round(m),round(mw),k,lv,sg,np.bincount(t[b,1]).tolist()))
L.sort(reverse=True); print(tot,len(L)); [print(x) for x in L[:20]]
