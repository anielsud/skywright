"""the old squares' triangles by kind over the whole map: w/old_<KIND>.npy (m, world)"""
import numpy as np,os
W=os.path.dirname(os.path.abspath(__file__))+'/w'; L=np.fromfile(W+'/list.bin','<i4').reshape(-1,2); d=np.fromfile(W+'/tell.bin','<i4'); o=0; K={1:[],2:[],6:[],10:[],3:[]}
for a,c in L.tolist():
    for k in range(2):
        n=d[o]; t=d[o+1:o+1+n*11].reshape(-1,11); o+=1+n*11
        if k==0:
            for q in K: b=t[t[:,1]==q][:,2:].reshape(-1,3,3)/100.; K[q].append(b+np.array([a*400,0,c*400]))
for q in K: np.save(f'{W}/old_{q}.npy',np.concatenate(K[q]))
