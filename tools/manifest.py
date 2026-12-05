#!/usr/bin/env python3
"""The download manifest (assets/manifest.json): every file the game pre-downloads at launch (src/predownload.js), each
with its size and a hash of its bytes, so a device fetches only what it lacks or what a release changed.

  python3 tools/manifest.py [ROOT]

Run by the deploy (.github/workflows/deploy.yml) after everything under assets/ is in place (assets/boot/ is made
there), never committed: a local server has no manifest, and the game then downloads nothing up front (the tests).
Covers assets/ and tex/, but not the music (streamed with range requests, sw.js leaves it to the network).
"""
import hashlib, json, os, sys

ROOT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..'))
DIRS = ['assets', 'tex']
SKIP = ('assets/music/', 'assets/manifest.json')
OUT = os.path.join(ROOT, 'assets', 'manifest.json')


def main():
    files = []
    for d in DIRS:
        for dp, dns, fns in os.walk(os.path.join(ROOT, d)):
            dns.sort()
            for fn in sorted(fns):
                p = os.path.join(dp, fn)
                rel = os.path.relpath(p, ROOT).replace(os.sep, '/')
                if rel.startswith(SKIP) or fn.startswith('.'):
                    continue
                with open(p, 'rb') as f:
                    b = f.read()
                files.append([rel, len(b), hashlib.sha1(b).hexdigest()[:12]])
    files.sort()
    total = sum(f[1] for f in files)
    with open(OUT, 'w') as f:
        json.dump({'v': 1, 'total': total, 'files': files}, f, separators=(',', ':'))
    print(f'manifest: {len(files)} files, {total / 1e6:.1f} MB -> {os.path.relpath(OUT, ROOT)}')


if __name__ == '__main__':
    main()
