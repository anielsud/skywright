#!/usr/bin/env python3
"""Serve the bridge-test APK to the tablet and collect the results it POSTs.

  python3 spikes/android-bridge/serve.py [--bind 0.0.0.0] [--port 8940] [--apk PATH]

GET  /         a small page with a download link
GET  /app.apk  the debug APK
POST /results  JSON results; stored under spikes/android-bridge/results/
"""
import argparse
import datetime
import http.server
import json
import os
import re
import socket

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_APK = os.path.join(HERE, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk')
RESULTS = os.path.join(HERE, 'results')
MAX_BODY = 50 * 1024 * 1024


def safe_name(s, limit=60):
    s = re.sub(r'\.{2,}', '_', re.sub(r'[^A-Za-z0-9._-]+', '_', str(s or 'unknown'))).strip('._-')
    return (s or 'unknown')[:limit]


def summary(data):
    info = data.get('info', {})
    lines = ['device: %s %s, Android %s, WebView %s, %s, %.0f Hz' % (
        info.get('manufacturer'), info.get('model'), info.get('release'), info.get('webviewVersion'),
        info.get('glRenderer'), info.get('refreshHz') or 0)]
    for r in data.get('sends', []):
        if r.get('unsupported') or r.get('error'):
            lines.append('  %-14s %6d  %s' % (r.get('transport'), r.get('size', 0), 'unsupported' if r.get('unsupported') else r.get('error')))
            continue
        s, l = r.get('sendMs') or {}, r.get('latencyMs') or {}
        lines.append('  %-14s %6d  send p50 %.3f p90 %.3f max %.3f | lat p50 %.3f p90 %.3f max %.3f | lost %d reord %d bad %d' % (
            r['transport'], r['size'], s.get('p50', -1), s.get('p90', -1), s.get('max', -1),
            l.get('p50', -1), l.get('p90', -1), l.get('max', -1), r.get('dropped', -1), r.get('reordered', -1), r.get('corrupt', -1)))
    return '\n'.join(lines)


class Handler(http.server.BaseHTTPRequestHandler):
    apk = DEFAULT_APK

    def do_GET(self):
        if self.path.split('?')[0] == '/app.apk':
            if not os.path.isfile(self.apk):
                self.send_error(404, 'APK not built yet')
                return
            size = os.path.getsize(self.apk)
            self.send_response(200)
            self.send_header('Content-Type', 'application/vnd.android.package-archive')
            self.send_header('Content-Disposition', 'attachment; filename="skywright-bridgetest.apk"')
            self.send_header('Content-Length', str(size))
            self.end_headers()
            with open(self.apk, 'rb') as f:
                while True:
                    chunk = f.read(1 << 16)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
            return
        body = (b'<!doctype html><meta name="viewport" content="width=device-width">'
                b'<h1>Skywright bridge test</h1><p><a href="/app.apk" style="font-size:24px">Download app.apk</a></p>'
                b'<p>Install it, open "Bridge test", leave the tablet alone until it shows DONE.</p>')
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path.split('?')[0] != '/results':
            self.send_error(404)
            return
        n = int(self.headers.get('Content-Length') or 0)
        if n <= 0 or n > MAX_BODY:
            self.send_error(413 if n > MAX_BODY else 400)
            return
        raw = self.rfile.read(n)
        try:
            data = json.loads(raw)
        except ValueError:
            self.send_error(400, 'not JSON')
            return
        info = data.get('info', {}) if isinstance(data, dict) else {}
        stamp = datetime.datetime.now().strftime('%Y%m%d-%H%M%S')
        name = '%s-%s-%s.json' % (stamp, safe_name(info.get('manufacturer'), 20), safe_name(info.get('model'), 40))
        os.makedirs(RESULTS, exist_ok=True)
        path = os.path.join(RESULTS, name)
        if os.path.dirname(os.path.abspath(path)) != RESULTS:
            self.send_error(400)
            return
        with open(path, 'wb') as f:
            f.write(raw)
        print('saved', path, flush=True)
        try:
            print(summary(data), flush=True)
        except Exception as e:  # summary is best-effort; the file is what matters
            print('summary failed:', e, flush=True)
        self.send_response(200)
        self.send_header('Content-Type', 'text/plain')
        self.send_header('Content-Length', '2')
        self.end_headers()
        self.wfile.write(b'ok')

    def log_message(self, fmt, *args):
        print('%s %s' % (self.address_string(), fmt % args), flush=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--bind', default='0.0.0.0')
    ap.add_argument('--port', type=int, default=8940)
    ap.add_argument('--apk', default=DEFAULT_APK)
    a = ap.parse_args()
    Handler.apk = os.path.abspath(a.apk)
    srv = http.server.ThreadingHTTPServer((a.bind, a.port), Handler)
    try:
        lan = socket.gethostbyname(socket.gethostname())
    except OSError:
        lan = '?'
    print('serving %s on http://%s:%d/  (download: /app.apk, results -> %s); LAN guess %s' % (
        Handler.apk, a.bind, a.port, RESULTS, lan), flush=True)
    srv.serve_forever()


if __name__ == '__main__':
    main()
