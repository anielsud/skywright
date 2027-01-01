import numpy as np,os,sys
z=np.load('home/.cache/skywright-real/nyc/planimetric/city/plan/stations_base.npz'); x,y=z['x'],z['z']
s={(int(a),int(c)) for i in(-24,24) for j in(-24,24) for a,c in set(zip(((x+i)//400).astype(int).tolist(),((y+j)//400).astype(int).tolist()))}
SQ=__import__('os').path.expanduser('~') + '/Development/sw-loop/assets/real/lauterbrunnen/squares'; n={tuple(map(int,f[:-3].split('_'))) for f in os.listdir(SQ+'/n')}; t={tuple(map(int,f.split('.')[0].split('_'))) for f in os.listdir(SQ+'/t')}
print('with road',len(s),'of them not stored',len(s-n),'old ways',len(t),'old ways without new road',len(t-s),'stored',len(n))
on=sorted(s|(t&n)); open('sel.txt','w').write(' '.join(f'{a}_{c}' for a,c in on)); np.array(on,'<i4').tofile('w/on.bin'); np.array(sorted(s-n),'<i4').tofile('w/missing.bin'); print(len(on),'chosen')
