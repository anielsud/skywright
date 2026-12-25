#!/usr/bin/env python3
"""sea_heights.py : New York's coarse heights (assets/real/nyc/far.bin.gz, a sample every 117 m) put right where they have land in the sea: the source has shoals a metre or three high in the harbour, Raritan Bay, Jamaica Bay
and Long Island Sound, which stood as islands with trees and foam against the water of the squares, and others just under the surface. Near the squares nyc_sea.png says what is sea (255) and what land (128), from the drawn
shoreline; elsewhere the aerial photograph (far.jpg) does, where the height is under 6 m. The sea is put at 0: src/realworld.js carveFlatSea makes a bed of it. A bed over 3 m deep stays as it is; lone samples and narrow
creeks, which carving leaves alone, lie 3 m under; land by the shore is never under water. Under the older roads' tiles (layout/index.json; KEEP m round them) nothing changes: their ground is baked on it (its `ground` is plain ground, and may). Always from the files as first committed, so it may be run again. Needs PIL, numpy, scipy."""
import gzip,io,json,subprocess
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import label,zoom
FIRST='4a9beba3a'; D='assets/real/nyc/'; R=Path(__file__).resolve().parents[2]; N=1024; SIZE=120000; KEEP=200
was=lambda f:subprocess.run(['git','show',f'{FIRST}:{D}{f}'],cwd=R,capture_output=True,check=True).stdout
u=np.frombuffer(gzip.decompress(was('far.bin.gz')),'<u2').reshape(N,N); H=(np.cumsum(u.astype(np.int64),1)&0xffff)/8-200
a=np.asarray(Image.open(io.BytesIO(was('far.jpg'))).convert('RGB'),float); r,g,b=a[...,0],a[...,1],a[...,2]; t=a.sum(2); wet=((b>r*1.15)&(b>=g*.97)&(t<230)|(b>r*1.05)&(b>=g*.9)&(t<180)).astype(float); n=len(wet)
p=np.clip((np.arange(N)*n/(N-1)-.5),0,n-1.001); i=p.astype(int); t=p-i; m=lambda w:(w[i]*(1-t)[:,None]+w[i+1]*t[:,None]); share=m(m(wet).T).T      # (the photograph's pixels round each sample)
K=np.asarray(Image.open(Path(__file__).with_name('nyc_sea.png'))); near=K==255; land=K==128
sea=((share>.5)&(H<6)&~land|near)&(H>-3); H0=np.where(land&(H<.25),.25,H); on=sea|(abs(H0)<.07); k,_=label(on); big=np.bincount(k.ravel()); small=sea&(big[k]<64)
new=np.where(sea,0,H0); new[small]=-3; km=(SIZE/(N-1))**2/1e6; print('put to sea %d samples (%.0f km2), of them in small waters %d; shoals under the surface %d; shore land raised %d'%((sea&(H>.07)).sum(),(sea&(H>.07)).sum()*km,small.sum(),(sea&(H<-.07)).sum(),(land&(H<.25)).sum()))
L=json.loads((R/D/'layout/index.json').read_text()); T=L['size']; x=-SIZE/2+np.arange(N)*SIZE/(N-1); keep=np.zeros((N,N),bool)
for i,j in [(c['ix'],c['iz']) for c in L['chunks']]: keep[np.ix_((x>j*T-KEEP)&(x<(j+1)*T+KEEP),(x>i*T-KEEP)&(x<(i+1)*T+KEEP))]=True
print('left alone under the older tiles: %d samples'%(keep&(new!=H)).sum()); new[keep]=H[keep]
q=np.rint((new+200)*8).astype(np.int64); d=np.diff(q,axis=1,prepend=0)&0xffff; assert (((np.cumsum(d,1)&0xffff)/8-200)==np.rint(new*8)/8).all()
(R/D/'far.bin.gz').write_bytes(gzip.compress(d.astype('<u2').tobytes(),9,mtime=0)); print((R/D/'far.bin.gz').stat().st_size)
