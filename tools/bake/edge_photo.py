#!/usr/bin/env python3
"""edge_photo.py : New York's aerial photographs (assets/real/nyc/hi.jpg, far.jpg) near the edge of the drawn city. The squares colour open land green (gfx/materials/squares_low.mat land()); the terrain past
them shows the photograph as it is, pale and blurred, so the last square ended in a line. Here the photograph takes the squares' green at their edge and is itself again FADE metres out.
Always from the photographs as first committed, so it may be run again (after a new city: assets/real/nyc/squares.json). Needs PIL, numpy, scipy."""
import json,subprocess,io,gzip
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt as edt
FIRST='4a9beba3a'; FADE=2600; GREEN=np.array([.065,.088,.040]); D='assets/real/nyc/'; R=Path(__file__).resolve().parents[2]
q=json.loads((R/D/'squares.json').read_text()); land={tuple(q['land'][i:i+2]) for i in range(0,len(q.get('land',[])),2)}; S,ALL=({tuple(q[k][i:i+2]) for i in range(0,len(q[k]),2)}-land for k in 'tn')      # (measured from the city's own squares with streets, not the land round it, which shows the photograph as it is: open water has no edge to hide. Inside any square the photograph stays: an airport's concrete is its own)
for f,x0,z0,size in(('hi',-17000,-8500,28000),('far',-60000,-60000,120000)):
    im=Image.open(io.BytesIO(subprocess.run(['git','show',f'{FIRST}:{D}{f}.jpg'],cwd=R,capture_output=True,check=True).stdout)).convert('RGB'); a=np.asarray(im,float)/255; n=len(a); m=size/n
    c=(np.arange(n)+.5)*m; sx=np.floor((x0+c)/400).astype(int); sz=np.floor((z0+c)/400).astype(int); at=np.ix_(sz+200,sx+200)
    def where(s): g=np.zeros((400,400),bool); g[tuple(np.array([(v+200,u+200) for u,v in s]).T)]=True; return g[at]
    on,all_=where(S),where(ALL); k=max(1,round(24/m)); out=edt(~on[::k,::k])*m*k; out=np.asarray(Image.fromarray(out.astype('f4')).resize((n,n),Image.BILINEAR)) if k>1 else out; into=edt(all_)*m if m>30 else np.where(all_,1e9,0)
    t=np.clip(out/FADE,0,1); w=.88*(1-t*t*(3-2*t)); w[all_&(into>m*1.5)]=0; l=np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4); y=l@[.2126,.7152,.0722]; q=np.frombuffer(gzip.decompress((R/D/f'{f}.bin.gz').read_bytes()),'<u2'); k=int(len(q)**.5); h=(np.cumsum(q.reshape(k,k).astype(np.int64),1)&0xffff)/8-200; w*=np.asarray(Image.fromarray(np.clip((h-.3)/.7,0,1).astype('f4')).resize((n,n),Image.BILINEAR))      # (not the water: by the game's own heights)
    X,Z=x0+c,z0+c; w[np.ix_(Z<22000,X<-8600)]=0      # (nor New Jersey across the Hudson, which keeps its own streets and houses, and the river between)
    p=GREEN*(.75+.9*y)[...,None]; l+=(p-l)*w[...,None]; Image.fromarray((np.where(l<=.0031308,l*12.92,1.055*np.maximum(l,1e-9)**(1/2.4)-.055)*255+.5).clip(0,255).astype('u1')).save(R/D/f'{f}.jpg',quality=88 if f=='hi' else 90,subsampling=0 if f=='far' else 2,optimize=True)
    print(f,'pixels changed %.1f%%'%(100*(w>.02).mean()),(R/D/f'{f}.jpg').stat().st_size)
