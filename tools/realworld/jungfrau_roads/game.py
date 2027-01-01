"""game.py : the game's own ground at x, z (w/game.i16, 1.25 m; else its grid)"""
import numpy as np; from tiles import W_,coarse
g=np.memmap(W_,'<i2','r',shape=(19200,19200))
def at(x,z):
    x,z=np.ravel(x).astype(float),np.ravel(z).astype(float); a=np.clip((x+12000)/1.25-.5,0,19198); b=np.clip((z+12000)/1.25-.5,0,19198); i,j=a.astype(int),b.astype(int); a-=i; b-=j; q=np.stack([g[j,i],g[j,i+1],g[j+1,i],g[j+1,i+1]]).astype(float); no=(q==32767).any(0); h=((q[0]*(1-a)+q[1]*a)*(1-b)+(q[2]*(1-a)+q[3]*a)*b)/20+1300
    if no.any(): h[no]=coarse(x[no],z[no])
    return h
