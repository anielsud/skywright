import numpy as np,os
H=os.path.expanduser('~/.cache/skywright-real/lauterbrunnen/roads/'); C=H+'home/.cache/skywright-real/nyc/planimetric/city/'; z=np.load(C+'plan/stations_base.npz'); x=np.load(C+'xsec/xsec.npz'); w=np.zeros(len(z['x']))
for a,b,v in zip(x['i0'],x['i1'],x['width']): w[a:b]=v
np.save(H+'w/streets.npy',np.round(np.c_[z['road'],z['x']*100,z['z']*100,w*50]).astype(np.int32)[z['hidden']==0])
