import sys; sys.path.insert(0,__import__('os').path.expanduser('~') + '/.cache/skywright-real/lauterbrunnen/roads'); from holes import *; import collections
Q=n.told(W); D=n.drawn(W); d=np.fromfile(W+'/redo.bin','<i4'); o=0; N='GROUND ROAD WALK KERB SIDE STONE DECK UNDER PIER TUBE FLOOR LAMP WHITE YELLOW WATER SAND GRAVEL PAVERS BALLAST'.split(); S=[collections.Counter() for _ in range(6)]; thin=[0,0]; tiny=[0,0]
for k in map(tuple,np.fromfile(W+'/list2.bin','<i4').reshape(-1,2).tolist()):
    for lv in(0,1):
        t=d[o+1:o+1+d[o]*11].reshape(-1,11); o+=1+d[o]*11; S[lv*3].update(Q[k][lv][:,1].tolist()); S[lv*3+1].update(t[:,1].tolist()); S[lv*3+2].update(D[k][lv][:,1].tolist())
        v=n.corners(t[t[:,0]!=2]).astype(float); a=np.abs(n.area2(t[t[:,0]!=2]))/2; e=np.sqrt(((v-np.roll(v,1,1))**2).sum(2)).max(1); thin[lv]+=(2*a/np.maximum(e,1)<5).sum(); tiny[lv]+=(a<1e4).sum()
for lv in(0,1): print(['near','far'][lv],'under 5 cm high',thin[lv],'under 1 m2',tiny[lv]); [print('  %-8s was %6d now %6d drawn %6d'%(N[l],S[lv*3][l],S[lv*3+1][l],S[lv*3+2][l])) for l in range(19) if S[lv*3][l]+S[lv*3+1][l]]
