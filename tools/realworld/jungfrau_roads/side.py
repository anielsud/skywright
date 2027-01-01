"""roadside.bin.gz taken apart and put together (kern/roadside.h)"""
import gzip,json,struct,numpy as np
ORDER=[]
def read(f):
    b=gzip.open(f).read(); n=struct.unpack('<I',b[:4])[0]; h=json.loads(b[4:4+n]); o=4+n; P={}
    def part(k,t,c):
        nonlocal o; P[k]=np.frombuffer(b,t,c,o).copy(); o+=(c*np.dtype(t).itemsize+3)&~3
    for i,t in enumerate(h['tiers']):
        for g in(0,1): part(f'at{i}{g}','<u4',t[2+g]); part(f'y{i}{g}','<f4',t[2+g])
    for i,c in enumerate(h['houses']): part(f'hh{i}','<u4',c); part(f'hy{i}','<f8',c*2)
    for k,t,c in(('n','<u2',h['roads']),('wide','<u2',h['roads']),('how','u1',h['roads']),('px','u1',h['points']*3),('pz','u1',h['points']*3),('up','<u4',h['up']),('cls','u1',h['plazas']),('surf','u1',h['plazas']),('count','<u4',h['plazas']),('cx','<f4',h['corners']),('cz','<f4',h['corners'])): part(k,t,c)
    assert o==len(b); return h,P
def write(h,P):
    j=json.dumps(h,separators=(',',':')).encode(); j+=b' '*(-len(j)%4); return struct.pack('<I',len(j))+j+b''.join(v.tobytes()+b'\0'*(-v.nbytes%4) for v in P.values())
def co(p): a=len(p)//3; v=p[:a].astype(int)|p[a:2*a].astype(int)<<8|p[2*a:].astype(int)<<16; return np.cumsum(np.where(v>=1<<23,v-(1<<24),v))
def oc(c): v=np.diff(c,prepend=0)&0xffffff; return np.concatenate([v&255,v>>8&255,v>>16]).astype(np.uint8)
