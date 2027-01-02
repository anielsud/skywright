"""The insides of New York's road tunnels (#1026): tex/tunnel.webp. What lies where is the shader's (gfx/materials/tube_low.mat), the mesh is kern/tubes.h's.

  <python with numpy, scipy, PIL> tools/bake/tunnel_pictures.py

Drawn after photographs of the Holland, Lincoln, Queens-Midtown and Brooklyn-Battery tunnels (Wikimedia Commons: "Dog in Holland Tunnel", "Inside Lincoln Tunnel", "B&T 3164", "B&T 3626"): glazed cream tiles gone
uneven with age, an ochre course at their foot, a ledge of cast concrete with slots and a railing on it, soot run down, a ceiling of panels. Three pictures, one under the other, 1024 x 1024 each, then a white one (kern/stage.h Pic layers):

  0  a wall: 7 m along (the lamps hang 7 m apart, one over its left edge: its light is in the picture) by 4.78 m, its foot at the bottom
  1  the ceiling: 7 m by 7 m
  2  dirt, 49 m along, over the wall's height: red how black with soot, green where water has come through (lime, rust), blue how dull the glaze has gone
"""
import os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter,gaussian_filter1d
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','tex','tunnel.webp'); W,H=1024,1024; S=2; w,h=W*S,H*S; rng=np.random.default_rng(1026); LEN,UP=7.,4.78
enc=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.clip(c,1e-9,None)**(1/2.4)-.055)
x=(np.arange(w)+.5)/w*LEN; y=(1-(np.arange(h)+.5)/h)*UP; X,Y=np.meshgrid(x,y); soft=lambda d,e:np.clip(.5-d/e,0,1)
def noise(sx,sy,lx=LEN,ly=UP): a=gaussian_filter(rng.standard_normal((h,w)),(sy/ly*h,sx/lx*w),mode=('nearest','wrap')); return (a-a.mean())/a.std()
def near(a,p): return np.abs((a+p/2)%p-p/2)
# ---- 0: the wall
T=7/60; i,j=np.floor(X/T).astype(int),np.floor(Y/T).astype(int); R=rng.random((60,60)); R2=rng.random((60,60)); one=R[j%60,i%60]; two=R2[j%60,i%60]
c=np.ones((h,w,3))*np.array([.60,.565,.47])*(.90+.16*one)[...,None]; c[two>.982]*=np.array([.80,.76,.66]); c[two<.005]=np.array([.30,.28,.24])        # tiles: each its own shade, some darker ones put in later, a few lost
band=(Y>1.05)&(Y<1.05+3*T+.01); c[band]=np.array([.46,.235,.062])*(.85+.3*one[band])[...,None]
joint=np.maximum(soft(near(X,T)-.0028,.005),soft(near(Y,T)-.0028,.005)); c=c*(1-.50*joint[...,None])
lean=.5+.5*np.clip(near(Y+.02,T)/T,0,1); c*=(.94+.08*lean)[...,None]
# the ledge: cast concrete, 1.05 m high, in lengths of 3.5 m, two slots each, worn black along its foot, its coping light where sleeves and dust have rubbed
led=Y<1.05; g=.235+.018*noise(.25,.2)+.010*noise(.02,.02); con=np.stack([g,g*.965,g*.88],-1); c=np.where(led[...,None],con,c)
slot=soft(np.maximum(np.abs(near(X-.875,1.75))-.27,np.abs(Y-.60)-.036),.012); c*=(1-.9*slot)[...,None]; lip=soft(np.maximum(np.abs(near(X-.875,1.75))-.29,np.abs(Y-.545)-.008),.01); c*=(1+.35*lip)[...,None]
c*=(1-.75*soft(near(X-1.75,3.5)-.006,.012)*led)[...,None]; cope=(Y>.95)&led; c[cope]*=1.28; c*=(1-.55*soft(np.abs(Y-.94)-.012,.02))[...,None]
c*=(1-.62*np.exp(-np.clip(Y,0,9)/.16)*led)[...,None]                                                # road dirt thrown up
# the railing on it: a shadow on the tiles, then posts and three pipes, dark green gone nearly black
def rail(dx,dy): q=soft(np.abs(near(X-dx-.875,1.75))-.024,.014)*(Y>1.0)*(Y<2.02-dy); return np.maximum(q,np.maximum.reduce([soft(np.abs(Y+dy-t)-.019,.014) for t in (1.34,1.66,1.99)]))
c*=(1-.42*gaussian_filter(rail(.05,.10)*(Y>1.05),(6,3),mode=('nearest','wrap')))[...,None]; r=rail(0,0); hi=np.maximum.reduce([soft(np.abs(Y-t-.010)-.004,.01) for t in (1.34,1.66,1.99)]); c=c*(1-r[...,None])+r[...,None]*(np.array([.022,.028,.024])+.10*hi[...,None])
# a door in its niche, a call box, a pipe and its brackets under the ceiling
d=np.maximum(np.abs(X-5.25)-.42,np.abs(Y-2.02)-.98); q=soft(d,.01); pan=np.array([.115,.125,.118])*(1+.05*noise(.3,.5))[...,None]; c=c*(1-q[...,None])+pan*q[...,None]; c*=(1-.7*soft(np.abs(d)-.018,.015))[...,None]; c*=(1-.8*soft(np.maximum(np.abs(X-5.55)-.018,np.abs(Y-1.95)-.07),.01))[...,None]
d=np.maximum(np.abs(X-2.62)-.17,np.abs(Y-2.55)-.22); q=soft(d,.01); c=c*(1-q[...,None])+np.array([.30,.035,.025])*q[...,None]; c*=(1-.6*soft(np.abs(d)-.012,.012))[...,None]; q=soft(np.maximum(np.abs(X-2.62)-.11,np.abs(Y-2.62)-.05),.01); c=c*(1-q[...,None])+.62*q[...,None]
for t,e in ((4.50,.035),(4.40,.018)): q=soft(np.abs(Y-t)-e,.012); up=np.clip((Y-t)/e,-1,1); c=c*(1-q[...,None])+(np.array([.16,.155,.145])*(1+.5*up)[...,None])*q[...,None]; c*=(1-.35*soft(np.abs(Y-t+e*2.2)-e*.6,.05)*(1-q))[...,None]
q=soft(np.maximum(near(X-.7,1.4)-.03,np.abs(Y-4.46)-.10),.01); c=c*(1-q[...,None])+.10*q[...,None]
# dirt that goes with the shape: soot under every ledge of it, run down; the tiles duller towards the road
run=gaussian_filter(rng.standard_normal((1,w)),(0,5),mode='wrap')[0]; run/=run.std(); run=np.clip(run-.3,0,3)
c*=(1-np.clip(.11*run[None,:]*np.exp(-np.clip(4.36-Y,0,9)/1.1),0,.5)*(Y<4.38)*(~led))[...,None]; c*=(1-np.clip(.20*run[None,::-1]*np.exp(-np.clip(.95-Y,0,9)/.5),0,.55)*led)[...,None]
c*=(1-.30*np.exp(-np.clip(Y-1.05,0,9)/.55)*(~led))[...,None]; c*=(1+.035*noise(.5,.35))[...,None]
# the lamps' light: one over the left edge, over and over; strongest high up under it
n=near(X,LEN); pool=.62+.50*np.exp(-(n/1.5)**2)*np.exp(-((4.55-Y)/2.3)**2)+.16*np.exp(-((4.6-Y)/1.5)**2)-.10*np.exp(-Y/.8); wall=c*pool[...,None]
# ---- 1: the ceiling, panels of 1.4 x .7 m, glazed too, sooty down their middle; vents
Yc=(1-(np.arange(h)+.5)/h)*7; Xc,Yc=np.meshgrid(x,Yc); a,b=np.floor(Xc/.35).astype(int),np.floor(Yc/.7).astype(int); k=rng.random((10,20))[b%10,a%20]
c=np.ones((h,w,3))*np.array([.33,.315,.275])*(.86+.24*k)[...,None]; c*=(1+.07*noise(.5,.5,7,7)+.03*noise(.03,.5,7,7))[...,None]; c*=(1-.6*np.maximum(soft(near(Xc,.35)-.006,.012),soft(near(Yc,.7)-.007,.014)))[...,None]
m=gaussian_filter(rng.standard_normal((h,w)),(110,55),mode='wrap'); m/=m.std(); c*=(1-.26*np.clip(m-.2,0,1.6)/1.6)[...,None]; q=soft(np.maximum(np.abs(Xc-3.5)-.62,np.abs(Yc-3.5)-.13),.012); bars=.5+.5*np.sign(np.sin(Xc*2*np.pi/.07)); c=c*(1-q[...,None])+(.02+.05*bars)[...,None]*q[...,None]
roof=c*(.80+.34*np.exp(-(near(Xc,LEN)/1.7)**2))[...,None]
# ---- 2: dirt over 49 m
X2=X/LEN*49; soot=np.clip(.30+.20*noise(2.5,.9,49,4.78)+.10*noise(.25,.9,49,4.78),0,1)*(.55+.45*np.exp(-((Y-4.8)/1.6)**2)+.35*np.exp(-Y/.9)); wet=np.zeros((h,w))
for _ in range(15):
    a=rng.uniform(0,49); top=rng.uniform(2.6,4.75); wid=rng.uniform(.10,.55); e=((X2-a+24.5)%49-24.5)+.10*gaussian_filter1d(rng.standard_normal(h),50)[:,None]*7; f=np.exp(-(e/wid)**2)*soft(Y-top,.12)*np.exp(-np.clip(top-Y,0,9)/rng.uniform(1.,3.5)); wet=np.maximum(wet,f*rng.uniform(.4,1)*np.clip(.75+.4*noise(.05,1.2,49,4.78),0,1.3))
dull=np.clip(.35+.18*noise(1.6,.7,49,4.78)+.5*soot+.6*wet,0,1); dirt=np.stack([soot,np.clip(wet,0,1),dull],-1)
small=lambda a:a.reshape(H,S,W,S,3).mean((1,3)); out=np.concatenate([enc(small(wall)),enc(small(roof)),enc(small(dirt)),np.ones((H,W,3))]); Image.fromarray((np.clip(out,0,1)*255+.5).astype(np.uint8)).save(OUT,quality=86,method=6); print(os.path.getsize(OUT),'bytes; mean wall',small(wall).mean((0,1)).round(3),'roof',small(roof).mean((0,1)).round(3))
