import math, sys, io, json, urllib.request, numpy as np
from PIL import Image
lat0,lon0,th=40.7773,-73.8774,math.radians(32);d=math.pi/180;R=6371008.8
def ll(x,z):
    zp=-z;c,s=math.cos(th),math.sin(th);E=c*x+s*zp;N=-s*x+c*zp
    return lat0+N/(R*d), lon0+E/(R*d*math.cos(lat0*d))
name,x0,x1,z0,z1=sys.argv[2],*map(float,sys.argv[3:7]); out=sys.argv[1]
cs=[ll(x,z) for x in (x0,x1) for z in (z0,z1)]
la0,la1=min(c[0] for c in cs),max(c[0] for c in cs); lo0,lo1=min(c[1] for c in cs),max(c[1] for c in cs)
W=int((lo1-lo0)*d*R*math.cos(lat0*d)); H=int((la1-la0)*d*R)
tiles=[]; T=2000; img=np.full((H,W),np.nan,np.float32)
for ty in range(0,H,T):
  for tx in range(0,W,T):
    h=min(T,H-ty); w=min(T,W-tx)
    a0=la1-(ty+h)/H*(la1-la0); a1=la1-ty/H*(la1-la0); b0=lo0+tx/W*(lo1-lo0); b1=lo0+(tx+w)/W*(lo1-lo0)
    url=('https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox=%f,%f,%f,%f&bboxSR=4326&imageSR=4326&size=%d,%d&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image'%(b0,a0,b1,a1,w,h))
    b=urllib.request.urlopen(url,timeout=120).read(); a=np.array(Image.open(io.BytesIO(b)),dtype=np.float32); img[ty:ty+h,tx:tx+w]=a
img[img<-100]=np.nan
img.tofile(f'{out}/{name}.f32'); json.dump({'w':W,'h':H,'lat0':la0,'lat1':la1,'lon0':lo0,'lon1':lo1,'file':f'{name}.f32','box':[x0,z0,x1,z1]},open(f'{out}/{name}.json','w'))
print(name,W,H,np.nanmin(img),np.nanmax(img),np.isnan(img).mean())
