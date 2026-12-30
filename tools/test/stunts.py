#!/usr/bin/env python3
"""Skywright stunt park test: stock cars and bikes driven round the stunt park at every place, and over the Grand Canyon's daredevil jump, on the real flight model. tools/test/stunts.js says what is
looked at. Two tiers: the Node suite (node tools/test/node/run.mjs stunts), and in a browser, at New York, what needs the page or the imagery (placecheck.py --only stunts).

Run from anywhere:  python3 tools/test/stunts.py [--node-only | --browser-only] [--only TEXT]      Pictures: tools/test/goto.py.
"""
import argparse, asyncio, os, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import placecheck  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))


def main(a):
    rc = 0
    if not a.browser_only:
        rc |= subprocess.run(['node', os.path.join(ROOT, 'tools/test/node/run.mjs'), 'stunts'] + (['--only', a.only] if a.only else []), cwd=ROOT).returncode
    if not a.node_only:
        rc |= asyncio.run(placecheck.main(placecheck.parser().parse_args(['--only', 'stunts', '--port', str(a.port), '--cdp-port', str(a.cdp_port)] + (['--url', a.url] if a.url else []))))
    return 1 if rc else 0


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--node-only', action='store_true', help='only the Node tier')
    ap.add_argument('--browser-only', action='store_true', help='only the browser checks')
    ap.add_argument('--only', help='Node tier: only the cases whose descriptor contains this text (e.g. canyon, "Dirt Bike", ref)')
    ap.add_argument('--port', type=int, default=0); ap.add_argument('--cdp-port', type=int, default=0)
    ap.add_argument('--url', help='test a running server instead of serving the repo')
    sys.exit(main(ap.parse_args()))
