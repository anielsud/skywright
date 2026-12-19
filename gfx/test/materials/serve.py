#!/usr/bin/env python3
"""Serve the repo root for the Filament spike page and keep what it POSTs.

  python3 gfx/test/materials/serve.py                       (127.0.0.1:8920, this machine only)
  python3 gfx/test/materials/serve.py --bind 0.0.0.0        (the LAN: open http://<this Mac's IP>:8920/gfx/test/materials/ on the tablet)

GET: static files from the repo root (no caching, so a rerun loads what is on disk). POST ./result (the page's
gfx/test/materials/result): the JSON body is saved as gfx/test/materials/results/<time>_<device>.json and each screenshot
in it (data: URLs) as a PNG next to it. Not cross-origin isolated (the page does not need SharedArrayBuffer: the
Filament web build is single-threaded).
"""
import argparse, base64, functools, http.server, json, os, re, socket, time
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(HERE, 'results')


class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.wasm': 'application/wasm', '.js': 'text/javascript', '.mjs': 'text/javascript', '.filamat': 'application/octet-stream', '.gz': 'application/octet-stream'}

    def log_message(self, fmt, *a):
        if self.command == 'POST' or (len(a) > 1 and str(a[1])[:1] in '45'): super().log_message(fmt, *a)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_POST(self):
        if not self.path.rstrip('/').endswith('/result'):
            self.send_error(404); return
        n = int(self.headers.get('Content-Length') or 0); body = self.rfile.read(n)
        try:
            r = json.loads(body)
        except Exception as e:
            self.send_error(400, str(e)); return
        os.makedirs(OUT, exist_ok=True)
        dev = re.sub(r'[^A-Za-z0-9]+', '-', (r.get('env') or {}).get('device') or 'device').strip('-')[:40]
        stem = time.strftime('%Y%m%d-%H%M%S') + '_' + dev
        shots = []
        for run in r.get('runs', []):
            u = run.pop('screenshot', None)
            if u and u.startswith('data:image/png;base64,'):
                p = re.sub(r'[^A-Za-z0-9_.-]+', '-', f"{stem}_{run.get('pose')}_{run.get('label')}") + '.png'
                open(os.path.join(OUT, p), 'wb').write(base64.b64decode(u.split(',', 1)[1])); run['screenshotFile'] = p; shots.append(p)
        open(os.path.join(OUT, stem + '.json'), 'w').write(json.dumps(r, indent=1))
        print(f'saved results/{stem}.json and {len(shots)} screenshots', flush=True)
        out = json.dumps({'ok': True, 'file': stem + '.json'}).encode()
        self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(out))); self.end_headers(); self.wfile.write(out)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--bind', default='127.0.0.1'); ap.add_argument('--port', type=int, default=8920)
    a = ap.parse_args()
    http.server.ThreadingHTTPServer.allow_reuse_address = True
    srv = http.server.ThreadingHTTPServer((a.bind, a.port), functools.partial(H, directory=ROOT))
    host = a.bind
    if a.bind == '0.0.0.0':
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.connect(('10.255.255.255', 1)); host = s.getsockname()[0]; s.close()
        except Exception: host = '<this machine>'
    print(f'serving {ROOT} on {a.bind}:{a.port}: open http://{host}:{a.port}/gfx/test/materials/', flush=True)
    srv.serve_forever()


if __name__ == '__main__':
    main()
