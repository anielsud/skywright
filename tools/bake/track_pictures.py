"""The race circuit's surfaces (#1003): tex/track_d.webp, track_n.webp, track_m.webp. What lies where is the shader's (gfx/materials/squares_low.mat SQ_TRACK).

  <python with numpy, scipy, PIL> tools/bake/track_pictures.py DIR
DIR holds Poly Haven's CC0 scans (https://polyhaven.com, 1k jpg): asphalt_pit_lane, red_dirt_mud_01, gravel_floor_02, granular_concrete, each NAME_d.jpg, NAME_nor_gl.jpg, NAME_Rough.jpg.

  track_d  four squares, one under the other: asphalt, dirt, gravel, concrete (kerbs, paint); then a white one (kern/stage.h Pic layers). sRGB, each brought to a colour of its own
  track_n  the same four: red, green how far a dot leans across and along (0.5: not at all), blue how rough
  track_m  the marks on the road, 14 m across by 56 m along, over and over: red the rubber's streaks along it, green new and old patches, seams and tar (0.5: none), blue tyre marks
"""
import os,sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter,gaussian_filter1d
D=sys.argv[1]; OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','tex'); N=512; rng=np.random.default_rng(1003)
lin=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4); enc=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.clip(c,1e-9,None)**(1/2.4)-.055)
def img(f,mode='RGB'): return np.asarray(Image.open(os.path.join(D,f)).convert(mode).resize((N,N),Image.LANCZOS),float)/255
# name, its mean colour here (linear), how much of its own differences in colour it keeps, how strong its light and dark are, its relief
SURF=[('asphalt_pit_lane',(.082,.080,.078),.35,1.15,1.),('red_dirt_mud_01',(.200,.128,.076),.7,.95,1.),('gravel_floor_02',(.345,.300,.232),.8,1.25,1.2),('granular_concrete',(.50,.495,.48),.3,.8,.8)]
d=[];n=[]
for f,mean,own,deep,up in SURF:
    c=lin(img(f+'_d.jpg')); low=np.stack([gaussian_filter(c[...,k],70,mode='wrap') for k in range(3)],-1); c=c/low; g=c@np.array([.2126,.7152,.0722]); c=(g[...,None]*(1-own)+c*own)**deep; c=c/c.mean((0,1))*np.array(mean); d.append(c)
    v=img(f+'_nor_gl.jpg')*2-1; r=img(f+'_Rough.jpg','L'); s=v[...,:2]/np.clip(v[...,2:],.2,1)*up; s-=s.mean((0,1)); s=np.clip(s,-1,1); n.append(np.stack([.5+.5*s[...,0],.5-.5*s[...,1],np.clip(r,0,1)],-1))
d.append(np.ones((N,N,3))); n.append(np.ones((N,N,3)))
def save(a,f,q): p=os.path.join(OUT,f); Image.fromarray((np.clip(a,0,1)*255+.5).astype(np.uint8)).save(p,quality=q,method=6); print(f,os.path.getsize(p))
save(enc(np.clip(np.concatenate(d),0,1)),'track_d.webp',86); save(np.concatenate(n),'track_n.webp',88)
# ---- the marks: w across (14 m), h along (56 m)
w,h=512,2048; mx,my=14/w,56/h; x=(np.arange(w)+.5)*mx-7; y=(np.arange(h)+.5)*my
def noise(sx,sy): a=gaussian_filter(rng.standard_normal((h,w)),(sy/my,sx/mx),mode='wrap'); return a/a.std()
st=.55*noise(.035,9)+.45*noise(.10,14)+.35*noise(.3,18)+.2*noise(.03,1.2); streak=np.clip(.5+.23*st,0,1)
p=.5+.035*noise(1.2,5)+.02*noise(.25,.25)
def soft(a,e): return np.clip(.5-a/e,0,1)
X,Y=np.meshgrid(x,y); wrap=lambda a:(a+28)%56-28
for cx,cy,a,b,t in ((-3.4,9,3.35,5.5,-.10),(3.5,24,3.3,9,.055),(-4.6,33.5,1.3,3.2,-.13),(1.2,47,1.1,1.6,-.12),(4.8,51,1.5,2.4,.07),(-1.8,20,.45,4.5,-.09)):   # new squares of tarmac, darker; old ones, paler; a tarred joint round each
    j=.03*noise(.4,.4); q=np.maximum(np.abs(X-cx)-a,np.abs(wrap(Y-cy))-b)+j; p=p+t*soft(q,.06); p-=.16*np.exp(-(q/.035)**2)
p-=.15*np.exp(-((X-.02-.015*noise(.01,2)[:,:1])/.028)**2)*(.6+.4*(noise(.02,1)>-.5)); p-=.09*np.exp(-((np.abs(X)-3.52)/.03)**2)          # the seams between the paver's lanes
for _ in range(9):            # cracks sealed with tar: wandering dark lines, 5 cm wide
    a=rng.uniform(-6.3,6.3); y0=rng.uniform(0,56); L=rng.uniform(3,10); t=np.abs(wrap(y-y0)); way=a+np.cumsum(gaussian_filter1d(rng.standard_normal(h),10,mode='wrap'))*.028; way-=way[int(y0/my)%h]-a; p-=.19*np.exp(-((X-way[:,None])/.035)**2)*soft(t-L/2,.8)[:,None]*(np.abs(X)<6.7)
for _ in range(5):            # and across it
    c=rng.uniform(0,56); a=rng.uniform(-6,1); L=rng.uniform(2.5,6); way=c+gaussian_filter1d(rng.standard_normal(w),8)*.5; p-=.17*np.exp(-(wrap(Y-way[None,:])/.035)**2)*soft(np.abs(X-a-L/2)-L/2,.3)
s=np.zeros((h,w))
for _ in range(17):           # tyre marks: pairs, 1.6 m apart, 26 cm wide, darkening as the wheels lock, some bending away
    a=rng.normal(0,1.9); y0=rng.uniform(0,56); L=rng.uniform(9,26); t=(y-y0)%56; on=np.clip(t/L,0,1); on=np.where(t<L,np.clip(on*2.2,0,1)*np.clip((1-on)*9,0,1),0); bend=rng.normal(0,.0035)*t**2*(t<L); k=rng.uniform(.35,1)
    for e in (-.8,.8):
        q=np.abs(X-a-e-bend[:,None]); s=np.maximum(s,k*on[:,None]*soft(q-.12,.05)*(.72+.28*np.cos(q/.13*np.pi*1.5)**2)*(1 if e<0 else rng.uniform(.6,1)))
s*=np.clip(.8+.25*noise(.02,.5),0,1)
save(np.stack([streak,np.clip(p,0,1),np.clip(s,0,1)],-1),'track_m.webp',90)
