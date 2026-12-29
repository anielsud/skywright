#!/usr/bin/env python3
"""A device that has the last release opens the new one: python3 tools/test/update.py [--old origin/main] [--new HEAD] [--place nyc]
For any change to the form of a stored file (a fresh install can't show what an update meets: #828). Both are taken out of git, given their packs and a build
each as the deploy does (tools/manifest.py --site), and served in turn at one address to one browser profile: the old one opened and flown, then the new one twice.
Fails if a flight doesn't start, the new code isn't what runs, or the page reports an error. Some 4 minutes, 3 GB of temporary files.
(The folder is chosen for each request, not each connection: a browser keeps connections open, and was given old files among the new.)"""
import argparse, asyncio, http.server, os, re, shutil, subprocess, sys, tempfile, threading, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import goto, smoke, websockets

NOW = ['old']


class Site(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def do_GET(self):
        self.directory = os.path.join(ROOT, NOW[0])
        if 'If-Modified-Since' in self.headers: del self.headers['If-Modified-Since']  # (the two copies' files have times of their own)
        super().do_GET()
    def end_headers(self): self.send_header('Cache-Control', 'no-cache'); super().end_headers()
    def log_message(self, *a): pass


async def run(place):
    port = smoke.free_port(); srv = http.server.ThreadingHTTPServer(('127.0.0.1', port), Site); threading.Thread(target=srv.serve_forever, daemon=True).start()
    profile = tempfile.mkdtemp(prefix='skyup-'); proc, ws = smoke.launch_chrome(smoke.free_port(), profile, '960,540'); at = f'http://app.localhost:{port}'; bad = 0  # (not 127.0.0.1: the game downloads itself ahead only where it takes itself to be the real site)
    try:
        async with websockets.connect(ws, max_size=None, ping_interval=None) as w:
            c = smoke.CDP(w); said = smoke.Problems(at); c.handlers.append(said.on)
            for d in ('Runtime', 'Page', 'Log', 'Network'): await c.send(d + '.enable')
            for which in ('old', 'new', 'new'):
                NOW[0] = which; t = time.time(); why = ''; await c.send('Page.navigate', url=at + '/')
                try:
                    await c.wait_for('window.__sky && window.__sky.hangar && window.__sky.presets.length', 300, 'the hangar'); code = await c.js("import('./src/version.js').then((v) => v.COMMIT)")
                    if code != which * 3: why = f'the code that runs is {code}'
                    await goto.start_flight(c, place, 'medium', 13, None, None); await asyncio.sleep(3)
                except (AssertionError, RuntimeError) as e: why = str(e)
                errs = [p for p in said.take() if 'assets/boot/parts.json' not in p]  # (made by the deploy only)
                ok = not why and not errs; bad += not ok; print('PASS' if ok else 'FAIL', which, f'{time.time() - t:.0f} s', why, *errs[:4], flush=True)
                if why: break
                await asyncio.sleep(2)
    finally: proc.kill(); srv.shutdown(); shutil.rmtree(profile, ignore_errors=True)
    return bad


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); ap.add_argument('--old', default='origin/main'); ap.add_argument('--new', default='HEAD'); ap.add_argument('--place', default='nyc'); a = ap.parse_args()
    repo = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); ROOT = tempfile.mkdtemp(prefix='skysites-')
    try:
        for name, ref in (('old', a.old), ('new', a.new)):
            d = os.path.join(ROOT, name); os.mkdir(d); tar = subprocess.Popen(['git', 'archive', ref], cwd=repo, stdout=subprocess.PIPE); subprocess.run(['tar', 'x', '-C', d], stdin=tar.stdout, check=True)
            if tar.wait(): sys.exit(f'no {ref}')
            v = os.path.join(d, 'src/version.js'); text = re.sub(r"(?m)^export const COMMIT = .*", f"export const COMMIT = '{name * 3}';", open(v).read()); open(v, 'w').write(text)
            subprocess.run([sys.executable, os.path.join(d, 'tools/manifest.py'), d, '--site'], check=True, stdout=subprocess.DEVNULL)
        sys.exit(1 if asyncio.run(run(a.place)) else 0)
    finally: shutil.rmtree(ROOT, ignore_errors=True)
