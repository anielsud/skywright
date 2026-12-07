import json, sys, numpy as np
P=sys.argv[1]; B=json.load(open(P+'/area-before.json')); A=json.load(open(P+'/area-after.json'))
def m(rows, key, thr, filt=lambda r: True, absol=True):
    v=np.array([r[key] for r in rows if key in r and r[key]==r[key] and filt(r)])
    if not len(v): return '-'
    a=np.abs(v) if absol else v
    return f"n{len(v):5d} med {np.median(a):5.2f} p90 {np.percentile(a,90):5.2f} p99 {np.percentile(a,99):5.2f} >{thr}: {100*np.mean(a>thr):5.1f}%"
for an in B:
    print('=== ', an)
    for title,key,thr,f in [('cross-slope (game)','cs',0.04,lambda r:True),('cross-slope (real)','cst',0.04,lambda r:True),('height vs measured roadbed, streets+main','dz',1.0,lambda r:r['cls']!='highway'),('height vs measured roadbed, highways','dz',1.0,lambda r:r['cls']=='highway'),('traffic - deck, at grade','traffic',0.5,lambda r:r['st']=='grade'),('traffic - deck, tunnels','traffic',0.5,lambda r:r['st']=='tunnel'),('traffic - deck, bridges','traffic',0.5,lambda r:r['st']=='elevated')]:
        print(f"  {title:42s} before {m(B[an],key,thr,f)}\n  {'':42s} after  {m(A[an],key,thr,f)}")
    kb=[x for r in B[an] for x in r.get('kerb',[])]; ka=[x for r in A[an] for x in r.get('kerb',[])]
    print('  kerb step |x-0.15|>0.3: before', round(100*np.mean([abs(x-0.15)>0.3 for x in kb]),1),'% after', round(100*np.mean([abs(x-0.15)>0.3 for x in ka]),1),'%')
