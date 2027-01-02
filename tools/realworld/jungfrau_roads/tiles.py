"""tiles.py : the ground as the street step and the drawer read it: 2 km tiles of 1.25 m, in steps of 5 cm over 1,300 m (0 .. 2,900 m; the two places that read them are changed alike). The GAME's own, of its squares (w/game.i16: lowest.cpp) and, where none is stored, of its grid: outside the valley that is a smoothed model, 7.5 m off the survey half the time and 26 m on a tenth of the land, and houses, railways and rivers stand on it"""
import os,sys,json,struct,numpy as np
sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld')
from multiprocessing import Pool
from common import *; import swissheights as SH
W_=os.path.expanduser('~/.cache/skywright-real/lauterbrunnen/roads/w/game.i16')
H=os.path.expanduser('~/.cache/skywright-real/lauterbrunnen/roads/home/.cache/skywright-real/nyc/planimetric/city'); D=H+'/ground/checked'; os.makedirs(D,exist_ok=True); MM,G=SH.load_hi('lauterbrunnen',GAME); q=MM['hi']; st=q['size']/(q['n']-1)
def coarse(x,z):
    a=np.clip((x-q['x0'])/st,0,q['n']-1.001); b=np.clip((z-q['z0'])/st,0,q['n']-1.001); i,j=a.astype(int),b.astype(int); a-=i; b-=j; return (G[j,i]*(1-a)+G[j,i+1]*a)*(1-b)+(G[j+1,i]*(1-a)+G[j+1,i+1]*a)*b
def one(k):
    c=(np.arange(1600)+.5)*1.25; X,Z=np.meshgrid(k[0]*2000+c,k[1]*2000+c); g=np.memmap(W_,'<i2','r',shape=(32000,32000))[(k[1]+8)*1600:(k[1]+9)*1600,(k[0]+7)*1600:(k[0]+8)*1600]; no=g==32767; h=g/20.+1300; h[no]=coarse(X[no],Z[no]) if no.any() else 0; np.savez_compressed(f'{D}/t_{k[0]}_{k[1]}.npz',h=np.clip(np.round((h-1300)*20),-32767,32767).astype(np.int16),s=np.ones((1600,1600),np.uint8)); return no.mean()
if __name__=='__main__':
    K=[(a,b) for a in range(-7,13) for b in range(-8,12)]
    with Pool(5) as p: r=p.map(one,K,chunksize=4)
    x=np.arange(-14000,26001,40.); X,Z=np.meshgrid(x,np.arange(-16000,24001,40.)); open(H+'/beyond.bin','wb').write(struct.pack('<5d',-14000,-16000,40,*X.shape[::-1])+coarse(X,Z).astype('<f4').tobytes()); print(len(r),'tiles, of the game\'s own ground %.0f%%'%(100*np.mean(r)))
