#!/usr/bin/env python3
"""The download manifest (assets/manifest.json) and its packs (assets/packs/): every file the game pre-downloads at
launch (src/predownload.js), with its size and a hash of its bytes, so a device fetches only what it lacks or what a
release changed; and the files themselves concatenated into packs of about PACK_MB, which is what the game downloads.

  python3 tools/manifest.py [ROOT] [--site]
  python3 tools/manifest.py [ROOT] --seed DIR [--stamp COMMIT,BUILT]

--seed (the Android app's build, tools/native/app/build.sh --real): nothing in ROOT is written. DIR gets the manifest, the page's own files and
those a first start needs (FIRST), the copy of the site packed with the app; --stamp puts that in src/version.js as the deploy does.

--site (the deploy's): the files of ONLY_PACKED, which the game reads through src/packs.js, are then taken off the site by themselves:
without it every byte is there twice, and the site has a limit of 1 GB. NEVER in a checkout: it deletes them.

Why packs: ~12k files, one request each, ran into GitHub Pages' rate limits (it serves HTTP/2, not HTTP/3). Now it's a
few dozen requests. A file's pack: its group (a real place's files, each other folder of assets/, tex/) and, within the
group, a bucket by a hash of its path, so a release that changes a few files changes only the packs they're in (and a
pack's name has its bytes' hash: a changed pack is a new file, never a stale cached one).

Later: files that aren't wanted before the hangar opens (LATER: the near ground, the placed parts and the traffic of the new roads' squares, and PHOTO: a sharp photograph's tiles): in packs of
their own, a pack a block of BLOCK x BLOCK squares (tools/bake/SQUARES.md), so that the game can fetch those near the player first; but the
block the place's own coordinates start in, where the airfield is, comes with the rest.

Zipped: a file that gzip makes at least a ZIP_SHARE smaller, and ZIP_LEAST bytes, is in its pack gzipped (the packs are sent as they are, with no
HTTP compression); src/packs.js and the app's store unzip it, and the device keeps the file as ever, under the size and hash of its own bytes. Not the
files of ONLY_PACKED. Such files have packs of their own (their group's name + .z), and for code from before this (a cached page, an installed app: it
must never keep zipped bytes as the file) their entry in files still names a pack that is the file itself, by itself on the site, at place 0; where it
really is, is in the manifest's "zip": {path: [pack, offset, size in the pack]}, which that code passes over. A .z pack no entry in files names, so
that code never fetches one. The manifest's "total" is what is downloaded: the packs' bytes, not those of the packs that stand for a file.

Early: what the page reads as its code starts, before the download does (EARLY), comes by itself then; so each is a "pack" that is the file, last of those
of the launch, and src/packs.js keeps the copy that is there by then, if it is the file of this manifest, in place of a second download.

Run by the deploy (.github/workflows/deploy.yml) after everything under assets/ is in place (assets/boot/ is made
there), never committed. The other loose files are still served (the game's fetch for a file it lacks, a local server).
Covers assets/ and tex/, but not the music (streamed with range requests, sw.js leaves it to the network) nor NOT_AHEAD.

The page's own files (index.html, src/ and vendor/ but tools/bake-only.json's, the core's materials) and those of NOT_AHEAD are named too, in a list of their own that only the Android app reads
(tools/native/app/store.h: it keeps the whole site): in no pack, nor in the total. The browser's are sw.js's work. Last in the file:
src/predownload.js compares what is before it, so a release that changes only code has no player look through what they have.

manifest.json: { v: 2, core (the C++ interface version this page and these places need: tools/native/app/core.txt), total (all files' bytes), files: [[path, size, hash, pack, offset], ...],
                 packs: [[path, size, hash, later (0, 1), x, z (the middle of a pack's block, m; 0, 0: none)], ...],
                 page: [[path, size, hash], ...] }
"""
import hashlib, json, os, re, shutil, sys, zlib
from concurrent.futures import ThreadPoolExecutor

SITE = '--site' in sys.argv
def option(name):
    return sys.argv.pop(sys.argv.index(name) + 1) if name in sys.argv else None


SEED, STAMP = option('--seed'), option('--stamp')
ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
ROOT = os.path.abspath(ARGS[0] if ARGS else os.path.join(os.path.dirname(__file__), '..'))
DIRS = ['assets', 'tex']
SKIP = ('assets/music/', 'assets/manifest.json', 'assets/packs/', 'assets/gfx/')  # assets/gfx/: the render core's compiled materials (#642); not loaded by the game yet, so not in the launch download until the core ships
# a place that has let go of its old roads (kern/roadside.h): their files are for the bakes and the tests, no game opens them; and what stands on its squares, street lamps only, is seen from afar: with the rest of the place, not when one comes near
ASIDE = tuple(f'assets/real/{p}/' for p in sorted(os.listdir(os.path.join(ROOT, 'assets/real'))) if os.path.exists(os.path.join(ROOT, 'assets/real', p, 'roadside.bin.gz'))) if os.path.isdir(os.path.join(ROOT, 'assets/real')) else ()
LAMPS = tuple(d for d in ASIDE if 'bed' in json.load(open(os.path.join(ROOT, d, 'squares.json'))))  # (a city's have all that stands in its streets)
SKIP += tuple(d + f for d in ASIDE for f in ('net.bin.gz', 'roads.bin.gz', 'lanes.bin.gz', 'setbacks.bin.gz', 'layout/'))


def left(place):
    """what is still opened of a place's old layout besides its index: all of it (0); nothing (1): its squares are made of all of it (`bed`); or (2), a city whose index has all the land round it too
    (tools/bake/squares_index.mjs --round --all), its chunks for their streets' lines, which the buildings no bake has fitted stand back from (kern/cityHost.h stripAsk): not their fine points; and not those
    either where every building is fitted (`every`)"""
    f = os.path.join(ROOT, 'assets/real', place, 'squares.json')
    X = json.load(open(f)) if os.path.exists(f) else {}
    round_ = X.get('round', {}).get('all') is True
    return 1 if X.get('bed') and X.get('n') or round_ and X.get('every') else 2 if round_ else 0


# (the rest of its old roads' chunks are opened by nobody: the bakes read them; their index is still asked which there were)
PLACES = sorted(os.listdir(os.path.join(ROOT, 'assets/real'))) if os.path.isdir(os.path.join(ROOT, 'assets/real')) else []
CHUNKS = re.compile('assets/real/(?:(?:%s)/layout/(?!index\\.json$)|(?:%s)/layout/.*\\.p[0-9a-f]+\\.bin\\.gz$)' % tuple('|'.join(p for p in PLACES if left(p) == k) or '(?!)' for k in (1, 2)))


def baked_in(p):
    """has a place its fine cliffs in its squares (tools/bake/SQUARES.md, rugged ground)? Then its cliff.bin.gz is for the bakes only"""
    f = os.path.join(ROOT, 'assets/real', p, 'squares.json')
    return os.path.exists(f) and bool(json.load(open(f)).get('g'))


SKIP += tuple(f'assets/real/{p}/cliff.bin.gz' for p in (sorted(os.listdir(os.path.join(ROOT, 'assets/real'))) if os.path.isdir(os.path.join(ROOT, 'assets/real')) else ()) if baked_in(p))
PAGE_DIRS, PAGE_TOP = ['src', 'vendor', 'assets/gfx'], re.compile(r'(?!sw\.js$).+\.(html|js|css|svg|webmanifest)$')  # (sw.js: the app has no service worker)
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bake-only.json')) as f:
    BAKE = set(json.load(f))  # the game never loads these (the bakes and tests do): suite pagefiles
CORE = int(os.environ.get('SKY_CORE') or open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'native', 'app', 'core.txt')).read())
OUT = os.path.join(SEED or ROOT, 'assets', 'manifest.json')
PACKS = os.path.join(ROOT, 'assets', 'packs')
PACK_MB = 8
ZIP_SHARE, ZIP_LEAST = 0.1, 4096  # (less is not worth unzipping; and each zipped file is a request of its own to code from before)
# not downloaded ahead: what only a device whose graphics chip has no compressed format reads (src/photos.js), as it needs it; every other has these pictures in the .ktx2 files
NOT_AHEAD = re.compile(r'assets/real/\w+/(hi\.jpg|hi-4k\.jpg|hi-2k\.jpg|far\.jpg|groundmap\.png)$')
# asked for by the page before its download starts: index.html (preload), src/partModels.js, hangarEnv.js, plantModels.js, placeModels.js, crew.js, crowd.js, pictures.js (the hangar's), main.js
EARLY = re.compile(r'assets/(models/(parts|rooms|plants|places)\.bin\.gz|people/((body|helmets|crowd)\.(json|bin)|targets\.bin|gait\.json)|pictures/hangar-(signs|hills)\.webp|boot/(postures|parts)\.json)$')
ONLY_PACKED = re.compile(r'assets/real/\w+/(squares|round|photo)/')
# packed with the Android app besides the page's own: without these a first start with no network doesn't get to the hangar
FIRST = re.compile(r'assets/(models|people|hangar|pictures|boot)/')
LATER, SIDE, BLOCK = re.compile(r'(assets/real/\w+/(?:squares|round))/[nptd]/(-?\d+)_(-?\d+)\.(?:gz|bin)$'), 400, 10
PHOTO, TILE = re.compile(r'(assets/real/\w+/photo)/(-?\d+)_(-?\d+)\.avif$'), 3  # (the sharp photo's tiles, each this many squares a side: tools/realworld/phototiles.py)


def block_of(rel):
    """the block of a file that comes later: (group, i, j), squares -BLOCK / 2 to BLOCK / 2 - 1 in block 0; None: it doesn't"""
    m = LATER.match(rel)
    p = None if m else PHOTO.match(rel)
    if p:
        m = (p[0], p[1], int(p[2]) * TILE + 1, int(p[3]) * TILE + 1)  # (the square in its middle)
    b = m and (m[1], (int(m[2]) + BLOCK // 2) // BLOCK, (int(m[3]) + BLOCK // 2) // BLOCK)
    return b if b and b[1:] != (0, 0) and not (rel.startswith(LAMPS) and '/p/' in rel) else None


def group_of(rel):
    p = rel.split('/')
    return '/'.join(p[:3]) if rel.startswith('assets/real/') else '/'.join(p[:2]) if rel.startswith('assets/') else p[0]


def read(dirs, skip=()):
    """[path, size, hash, bytes] of every file under dirs"""
    files = []
    for d in dirs:
        for dp, dns, fns in os.walk(os.path.join(ROOT, d)):
            dns.sort()
            for fn in sorted(fns):
                p = os.path.join(dp, fn)
                rel = os.path.relpath(p, ROOT).replace(os.sep, '/')
                if rel.startswith(skip) or fn.startswith('.') or CHUNKS.match(rel):
                    continue
                files.append(one(rel))
    return sorted(files, key=lambda f: f[0])


def one(rel):
    with open(os.path.join(ROOT, rel), 'rb') as f:
        b = f.read()
    return [rel, len(b), hashlib.sha1(b).hexdigest()[:12], b]


def zipped(b):
    """b gzipped, the same bytes every time (no time or system in the header), or None: not worth it"""
    if len(b) < ZIP_LEAST:
        return None
    c = zlib.compressobj(9, zlib.DEFLATED, 31)
    z = bytearray(c.compress(b) + c.flush())
    z[9] = 255  # (which system wrote it: unknown)
    return bytes(z) if len(b) - len(z) >= max(ZIP_LEAST, len(b) * ZIP_SHARE) else None


def zip_apart(groups):
    """the files worth gzipping, out of their groups into groups of their own, with their bytes gzipped (size and hash: still the file's) -> {path: gzipped}"""
    fs = [f for g in groups.values() for f in g if not ONLY_PACKED.match(f[0])]
    with ThreadPoolExecutor() as ex:  # (most of this script's time; zlib lets the others run)
        Z = {f[0]: z for f, z in zip(fs, ex.map(lambda f: zipped(f[3]), fs)) if z}
    for g in list(groups):
        groups[g + '.z'] = [[*f[:3], Z[f[0]]] for f in groups[g] if f[0] in Z]
        groups[g] = [f for f in groups[g] if f[0] not in Z]
    return Z


def stand_ins(files, packs, where, Z):
    """for each zipped file, a pack that is the file itself, which its entry in files then names -> (the manifest's zip, the bytes to download)"""
    total, zat = sum(p[1] for p in packs), {}
    for f in files:
        if f[0] in Z:
            zat[f[0]] = [*where[f[0]], len(Z[f[0]])]
            where[f[0]] = (len(packs), 0)
            packs.append([f[0], f[1], f[2], 0, 0, 0])
    return zat, total


def main():
    files, alone = [], []
    for f in read(DIRS, SKIP):
        (alone if NOT_AHEAD.match(f[0]) else files).append(f)
    page = [one(n) for n in sorted(os.listdir(ROOT)) if PAGE_TOP.match(n) and os.path.isfile(os.path.join(ROOT, n))] + [f for f in read(PAGE_DIRS) if not f[0].endswith('.md') and f[0] not in BAKE] + alone
    if STAMP:
        commit, built = STAMP.split(',')
        for f in files:  # (baked here, not by a deploy: the pictures are of this build)
            if f[0] == 'assets/boot/parts.json' and f[3].startswith(b'{"key":"dev"'):
                f[3] = f[3].replace(b'"dev"', f'"{commit}"'.encode(), 1); f[1], f[2] = len(f[3]), hashlib.sha1(f[3]).hexdigest()[:12]
        for f in page:
            if f[0] == 'src/version.js':
                for name, value in (('COMMIT', commit), ('BUILT', built)):
                    f[3] = re.sub(rf"(?m)^export const {name} = .*$".encode(), f"export const {name} = '{value}';".encode(), f[3])
                f[1], f[2] = len(f[3]), hashlib.sha1(f[3]).hexdigest()[:12]
    groups, blocks = {}, {}
    early = [f for f in files if EARLY.match(f[0])]
    for f in files:
        if EARLY.match(f[0]):
            continue
        b = block_of(f[0])
        (blocks if b else groups).setdefault(b or group_of(f[0]), []).append(f)
    if not SEED:
        shutil.rmtree(PACKS, ignore_errors=True); os.makedirs(PACKS)
    packs, where = [], {}
    Z = zip_apart(groups)

    def pack(name, bf, later=0, x=0, z=0):
        blob, off = bytearray(), {}
        for f in bf:
            off[f[0]] = len(blob); blob += f[3]
        h = hashlib.sha1(blob).hexdigest()[:12]
        path = f"assets/packs/{name}.{h}.pack"
        if not SEED:
            with open(os.path.join(ROOT, path), 'wb') as out:
                out.write(blob)
        for f in bf:
            where[f[0]] = (len(packs), off[f[0]])
        packs.append([path, len(blob), h, later, x, z])

    for g, fs in sorted(groups.items()):
        nb = max(1, round(sum(f[1] for f in fs) / (PACK_MB * 1e6)))
        buckets = [[] for _ in range(nb)]
        for f in fs:
            buckets[int(hashlib.sha1(f[0].encode()).hexdigest()[:8], 16) % nb].append(f)
        for bi, bf in enumerate(buckets):
            if not bf:
                continue
            pack(f"{g.replace('/', '_')}.{bi}", bf)
    for (g, i, j), fs in sorted(blocks.items()):
        pack(f"{g.replace('/', '_')}.{i}_{j}", fs, 1, i * BLOCK * SIDE, j * BLOCK * SIDE)
    for f in early:
        where[f[0]] = (len(packs), 0)
        packs.append([f[0], f[1], f[2], 0, 0, 0])
    zat, total = stand_ins(files, packs, where, Z)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w') as f:
        json.dump({'v': 2, 'core': CORE, 'total': total, 'files': [[f[0], f[1], f[2], *where[f[0]]] for f in files], 'packs': packs, 'zip': zat, 'page': [f[:3] for f in page]}, f, separators=(',', ':'))
    if SEED:
        ahead = [f for f in page if not f[0].startswith(('assets/real/', 'tex/'))] + [f for f in files if FIRST.match(f[0])]  # (not NOT_AHEAD's pictures: fetched like any place file)
        for f in ahead:
            p = os.path.join(SEED, f[0]); os.makedirs(os.path.dirname(p), exist_ok=True)
            with open(p, 'wb') as out:
                out.write(f[3])
        print(f'seed: {len(ahead)} files, {sum(f[1] for f in ahead) / 1e6:.1f} MB, core {CORE} -> {SEED}')
        return
    if SITE:
        alone = [f for f in files if ONLY_PACKED.match(f[0])]
        for f in alone:
            os.remove(os.path.join(ROOT, f[0]))
        print(f'by themselves no more: {len(alone)} files, {sum(f[1] for f in alone) / 1e6:.1f} MB')
    del packs[len(packs) - len(zat):]  # (what is said below is of the real ones)
    print(f"zipped: {len(zat)} files, {sum(f[1] for f in files if f[0] in zat) / 1e6:.1f} MB as {sum(v[2] for v in zat.values()) / 1e6:.1f} MB")
    first = sum(p[1] for p in packs if not p[3])
    print(f'at launch {first / 1e6:.1f} MB in {sum(not p[3] for p in packs)} packs ({len(early)} of them a file the page asks for first, {sum(f[1] for f in early) / 1e6:.1f} MB), later {(total - first) / 1e6:.1f} MB in {sum(p[3] for p in packs)}')
    print(f'the page: {len(page)} files, {sum(f[1] for f in page) / 1e6:.1f} MB')
    print(f'manifest: {len(files)} files, {sum(f[1] for f in files) / 1e6:.1f} MB, {total / 1e6:.1f} MB to download, in {len(packs)} packs (largest {max(p[1] for p in packs) / 1e6:.1f} MB) -> {os.path.relpath(OUT, ROOT)}')


if __name__ == '__main__':
    main()
