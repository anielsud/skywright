#!/usr/bin/env python3
"""Hands the players and recordings to a tablet on the same network and keeps what they send back (README.md here).
  python3 tools/native/replay/serve.py DIR [--port 8940]     DIR: tests.txt (a line each: file width height), the .rec.gz files, app.apk; results go in DIR/results"""
import argparse, http.server, os, shutil, sys, urllib.parse
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
p = argparse.ArgumentParser(); p.add_argument('dir'); p.add_argument('--port', type=int, default=8940); a = p.parse_args(); OUT = os.path.join(a.dir, 'results'); os.makedirs(OUT, exist_ok=True)
FILES = {'/': (HERE, 'play.html', 'text/html'), '/play.js': (HERE, 'play.js', 'text/javascript'), '/vendor/gfx/skygfx.js': (ROOT, 'vendor/gfx/skygfx.js', 'text/javascript'), '/vendor/gfx/skygfx.wasm': (ROOT, 'vendor/gfx/skygfx.wasm', 'application/wasm'), '/tests.txt': (a.dir, 'tests.txt', 'text/plain'), '/app.apk': (a.dir, 'app.apk', 'application/vnd.android.package-archive')}
for l in open(os.path.join(a.dir, 'tests.txt')): n = l.split()[0]; FILES['/' + n] = (a.dir, n, 'application/octet-stream')


class H(http.server.BaseHTTPRequestHandler):  # (only the files named above: this one listens to the network)
    protocol_version = 'HTTP/1.1'

    def do_GET(self):
        f = FILES.get(urllib.parse.urlparse(self.path).path)
        if not f or not os.path.exists(os.path.join(*f[:2])): self.send_error(404); return
        with open(os.path.join(*f[:2]), 'rb') as b: self.send_response(200); self.send_header('Content-Type', f[2]); self.send_header('Content-Length', str(os.fstat(b.fileno()).st_size)); self.send_header('Cache-Control', 'no-store'); self.end_headers(); shutil.copyfileobj(b, self.wfile, 1 << 20)

    def do_POST(self):
        u = urllib.parse.urlparse(self.path); q = dict(urllib.parse.parse_qsl(u.query)); n = int(self.headers['Content-Length']); ok = n < 20e6 and u.path in ('/result', '/picture', '/failed'); body = self.rfile.read(n) if ok else b''
        name = '-'.join(''.join(c for c in q.get(k, '') if c.isalnum() or c in '._') for k in ('by', 'name', 'go')) + {'/result': '.json', '/picture': '.jpg', '/failed': 'failed.txt'}.get(u.path, '')
        if ok: open(os.path.join(OUT, name), 'wb').write(body); print(name, n, flush=True)
        self.send_response(200 if ok else 400); self.send_header('Content-Length', '0'); self.end_headers()

    def log_message(self, *x): pass

print('serving on port', a.port, flush=True); http.server.ThreadingHTTPServer(('0.0.0.0', a.port), H).serve_forever()
