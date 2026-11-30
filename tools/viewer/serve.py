#!/usr/bin/env python3
"""Skywright viewer server: serves the game (the repo this runs from, or --root) for the developer viewer mode
(?viewer: src/viewer.js), and keeps the pins dropped in it. Python stdlib only.

  python3 tools/viewer/serve.py [--port 8358] [--root DIR] [--pins PATH] [--host 127.0.0.1]

  GET  /...    the game's files, served as tools/test/smoke.py serves them (no-store, the stdlib's types)
  POST /pin    one pin (JSON): appended as one line {time, loc, x, z, y, chunk, note, view, ...} to the pins file
               (default <root>/.viewer/pins.jsonl, gitignored)
  GET  /pins   every pin so far, as a JSON list (?loc=lauterbrunnen: only that place's)
  POST /unpin  {time, x, z}: the pin with that time and place taken out of the pins file
See tools/viewer/README.md.
"""
import argparse, functools, http.server, json, os, threading, time, urllib.parse

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
LOCK = threading.Lock()
FIELDS = ('loc', 'x', 'z', 'y', 'chunk', 'note', 'view')


class Handler(http.server.SimpleHTTPRequestHandler):
    pins = None
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json'}  # (module scripts need a JS type whatever the OS's mime table says)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')  # (as smoke.py's server: an edit shows on the next reload)
        super().end_headers()

    def reply(self, code, obj):
        b = json.dumps(obj).encode()
        self.send_response(code); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)

    def read_pins(self):
        if not os.path.exists(self.pins): return []
        out = []
        with open(self.pins) as f:
            for line in f:
                try: out.append(json.loads(line))
                except ValueError: pass  # (a blank or hand-edited bad line: skipped, not fatal)
        return out

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        if u.path == '/pins':
            loc = urllib.parse.parse_qs(u.query).get('loc', [None])[0]
            with LOCK: pins = self.read_pins()
            return self.reply(200, [p for p in pins if not loc or p.get('loc') == loc])
        return super().do_GET()

    def unpin(self):
        try: q = json.loads(self.rfile.read(int(self.headers.get('Content-Length') or 0)) or b'{}')
        except ValueError as e: return self.reply(400, {'error': f'bad request: {e}'})
        same = lambda p: p.get('time') == q.get('time') and p.get('x') == q.get('x') and p.get('z') == q.get('z')  # (time and place: the file has no id)
        with LOCK:
            pins = self.read_pins(); keep = [p for p in pins if not same(p)]
            if len(keep) == len(pins): return self.reply(404, {'error': 'no such pin'})
            tmp = self.pins + '.tmp'
            with open(tmp, 'w') as f: f.writelines(json.dumps(p) + '\n' for p in keep)
            os.replace(tmp, self.pins)
        self.reply(200, {'removed': len(pins) - len(keep)})

    def do_POST(self):
        if urllib.parse.urlparse(self.path).path == '/unpin': return self.unpin()
        if urllib.parse.urlparse(self.path).path != '/pin': return self.reply(404, {'error': 'POST /pin or /unpin only'})
        try:
            p = json.loads(self.rfile.read(int(self.headers.get('Content-Length') or 0)) or b'{}')
            if not isinstance(p, dict): raise ValueError('not a JSON object')
        except ValueError as e:
            return self.reply(400, {'error': f'bad pin: {e}'})
        rec = {'time': time.strftime('%Y-%m-%dT%H:%M:%S%z'), **{k: p.get(k) for k in FIELDS}, **{k: v for k, v in p.items() if k not in FIELDS and k != 'time'}}  # (the fixed fields first; extras, e.g. kind and ways, kept after)
        with LOCK:
            os.makedirs(os.path.dirname(self.pins), exist_ok=True)
            with open(self.pins, 'a') as f: f.write(json.dumps(rec) + '\n')
        self.reply(200, rec)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--port', type=int, default=8358); ap.add_argument('--host', default='127.0.0.1')
    ap.add_argument('--root', default=ROOT, help='the game to serve (default: the repo or worktree this script is in)')
    ap.add_argument('--pins', default=None, help='the pins file (default <root>/.viewer/pins.jsonl)')
    a = ap.parse_args()
    root = os.path.abspath(a.root)
    Handler.pins = os.path.abspath(a.pins or os.path.join(root, '.viewer', 'pins.jsonl'))
    http.server.ThreadingHTTPServer.allow_reuse_address = True
    srv = http.server.ThreadingHTTPServer((a.host, a.port), functools.partial(Handler, directory=root))
    base = f'http://{"localhost" if a.host in ("127.0.0.1", "0.0.0.0") else a.host}:{a.port}/'
    print(f'Skywright viewer at {base}\n  e.g. {base}?viewer&loc=lauterbrunnen&tier=high&at=-3910,8575&heading=108&dist=55&elev=35\n  serving {root}\n  pins -> {Handler.pins}', flush=True)
    try: srv.serve_forever()
    except KeyboardInterrupt: pass


if __name__ == '__main__':
    main()
