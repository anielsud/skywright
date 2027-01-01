import os
os.makedirs('sel',exist_ok=True)
for f in os.listdir('sel'): os.remove('sel/'+f)
for k in open('sel.txt').read().split():
    if os.path.exists(f'all/{k}.bin.gz'): os.link(f'all/{k}.bin.gz',f'sel/{k}.bin.gz')
