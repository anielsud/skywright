"""The buildings of the five boroughs outside the detailed square, added to assets/real/nyc/city.bin.gz (city.py packs those inside it).

  <python> tools/realworld/city_more.py [--ground ground.bin]     (~20 s; then tools/bake/farcity.mjs and the other files keyed to city.bin.gz)

NYC Open Data's footprints as city.py takes them, from ~/.cache/skywright-real/nyc/nycbf (its query's box) and nycbf_more (the rest of the city: the same
fields, by objectid); what is left out, which are tall, their order: city.py's rules, in citymore/main.cpp (C++: a million records). Every record already in
the file keeps its words and its place, from which the game picks a building's looks. New ones stand in 1 km tiles numbered on past the square, after the
old ones. Safe to run on its own answer. After city.py or demground.py, which write the square's buildings only, run it again.
No building:parts out there (OSM's were asked for in the square's box only): each building one height.
The ground: measured from the air, the road pipeline's (tools/proto/plan/draw/export.py: ground.bin).
"""
import argparse, gzip, os, re, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bake import LOCS, R_EARTH

HERE = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.dirname(os.path.dirname(HERE)); CACHE = os.path.expanduser('~/.cache/skywright-real/nyc')

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--ground', default=os.path.join(CACHE, 'ground.bin')); a = ap.parse_args(); L = LOCS['nyc']; t = time.time()
    if not os.path.exists(a.ground): sys.exit(f'no {a.ground}: give the road pipeline\'s with --ground')
    work = os.path.join(REPO, '.cache', 'citymore'); os.makedirs(work, exist_ok=True); exe, src = os.path.join(work, 'citymore'), os.path.join(HERE, 'citymore', 'main.cpp')
    if not os.path.exists(exe) or os.path.getmtime(exe) < os.path.getmtime(src): subprocess.check_call(['clang++', '-std=c++20', '-O3', '-Wall', src, '-lz', '-o', exe])
    pages = [os.path.join(CACHE, d, f) for d in ('nycbf', 'nycbf_more') for f in sorted(os.listdir(os.path.join(CACHE, d)), key=lambda f: int(re.sub(r'\D', '', f) or -1)) if re.fullmatch(r'page_\d+\.json', f)]
    out, new = os.path.join(REPO, 'assets/real/nyc/city.bin.gz'), os.path.join(work, 'city.bin')
    subprocess.check_call([exe, out, new, a.ground, *map(str, (L['lat0'], L['lon0'], L['north'], R_EARTH)), *pages])
    # (put there whole first: pieces.mjs then finds the files keyed to the old one stale, and leaves their keys)
    with open(new, 'rb') as f, open(out + '.new', 'wb') as g: g.write(gzip.compress(f.read(), 1, mtime=0))
    os.replace(out + '.new', out); os.remove(new); subprocess.check_call(['node', '--import', './tools/test/node/setup.mjs', 'tools/bake/pieces.mjs', 'nyc'], cwd=REPO)
    print(f'{time.time() - t:.0f} s')

if __name__ == '__main__': main()
