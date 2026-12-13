"""Review tool server (standard library + the city venv's numpy/scipy for the solve): http://localhost:8375/

    ~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python -I tools/proto/review/serve.py [port]

GET  /                               the page (view/index.html); /vendor/* from the repo's vendor/
GET  /api/queue                      road units in queue order (id, pattern, names, effort, ...) + the pattern titles
GET  /api/unit/<id>                  header, lines (roads in the window with their samples), crossings, answers touching it,
                                     and the solved result
GET  /api/unit/<id>/points           the scan's points in the window, thinned: binary (n uint32, then x,y,z float32 per point,
                                     then class uint8 per point)
GET  /api/unit/<id>/ground           checked ground grid (JSON)
GET  /api/unit/<id>/outlines         city outlines (roadbed, median, transport_struct rings)
POST /api/unit/<id>/solve            {answers: [...]}: solve with these answers in place of the saved ones with the same ids
                                     (nothing saved: for live dragging)
POST /api/unit/<id>/save             {upsert: [...], delete: [ids]}: write answers.json (atomic, .bak), return the re-solved unit
"""
import json, os, sys, threading, time, traceback, struct
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse, parse_qs

HERE = Path(__file__).resolve().parent; REPO = HERE.parents[2]
sys.path.insert(0, str(HERE))
import numpy as np
import data, solve_unit, answers as ANS

D = None; LOCK = threading.Lock()
MIME = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
        '.png': 'image/png', '.svg': 'image/svg+xml'}


def unit_head(U):
    keys = ('id', 'pattern', 'names', 'borough', 'group_kind', 'group_name', 'why', 'answer', 'effort', 'effort_why', 'default', 'len_m',
            'bbox', 'centre', 'lat', 'lon', 'osm', 'queue_pos', 'ways', 'roads', 'runs', 'example', 'stage_link')
    return {k: U.get(k) for k in keys}


def needs_review(U):
    # PIPELINE.md (owner, 2026-12-13): post-scan structures are decide, whatever the queue's default says
    return (not U['default']['closes']) or U['pattern'] == 'post_scan'


def solved(uid, override=None):
    doc = ANS.load(); A = doc['answers']
    if override is not None:
        ids = {a['id'] for a in override}; A = [a for a in A if a['id'] not in ids] + [ANS.validate(dict(a)) for a in override]
    R = solve_unit.solve(D, uid, A)
    E = D.extract(uid)
    touching = [a for a in A if solve_unit.touches(E, a)]
    return R, touching


class H(BaseHTTPRequestHandler):
    def log_message(self, fmt, *a):
        if os.environ.get('REVIEW_LOG'): super().log_message(fmt, *a)

    def _send(self, code, body, ctype='application/json'):
        if isinstance(body, (dict, list)): body = json.dumps(body, separators=(',', ':'), allow_nan=False).encode()
        elif isinstance(body, str): body = body.encode()
        self.send_response(code); self.send_header('Content-Type', ctype); self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store'); self.end_headers(); self.wfile.write(body)

    def _file(self, p):
        p = p.resolve()
        if not p.is_file(): return self._send(404, {'error': 'not found'})
        self._send(200, p.read_bytes(), MIME.get(p.suffix, 'application/octet-stream'))

    def do_GET(self):
        try:
            u = urlparse(self.path); parts = [q for q in u.path.split('/') if q]
            if not parts or parts[0] in ('index.html',): return self._file(HERE / 'view' / 'index.html')
            if parts[0] == 'view' and '..' not in parts: return self._file(HERE.joinpath(*parts))
            if parts[0] == 'vendor' and '..' not in parts: return self._file(REPO.joinpath(*parts))
            if parts[0] == 'stages' and '..' not in parts: return self._file(HERE.parent.joinpath(*parts))   # (shared helpers: stages/view/util.js)
            if parts[0] != 'api': return self._send(404, {'error': 'not found'})
            if parts[1] == 'queue':
                us = D.units()
                fr = json.loads((REPO / 'assets/real/nyc/meta.json').read_text())
                return self._send(200, dict(titles=D.titles, frame=dict(lat0=fr['lat0'], lon0=fr['lon0'], north=fr['north']), snapshot=(D.snap / 'SNAPSHOT_TIME').read_text().strip() if (D.snap / 'SNAPSHOT_TIME').exists() else '',
                                            units=[dict(id=U['id'], p=U['pattern'], nm=U['names'][:3], gn=U['group_name'], e=U['effort'], q=U['queue_pos'],
                                                        review=needs_review(U), L=U['len_m']['total'], bo=U['borough']) for U in us]))
            if parts[1] == 'unit' and len(parts) >= 3:
                uid = parts[2]
                if uid not in D.U: return self._send(404, {'error': f'no unit {uid}'})
                what = parts[3] if len(parts) > 3 else ''
                with LOCK: E = D.extract(uid)
                if what == '':
                    with LOCK: R, touching = solved(uid)
                    U = D.U[uid]
                    lines = [{k: v for k, v in ln.items() if k not in ('nodes',)} for ln in E['lines']]
                    for ln in lines: ln['wmap'] = {str(k): v for k, v in ln['wmap'].items()}
                    return self._send(200, dict(unit=unit_head(U), title=D.titles.get(U['pattern']), review=needs_review(U), box=E['box'],
                                                lines=lines, joins=E['joins'], crossings=E['crossings'], answers=touching, solved=R,
                                                limits=dict(grade_max_pct=100 * solve_unit.GRADE_MAX, gap_min_m=solve_unit.GAP_MIN)))
                if what == 'points':
                    with LOCK: P = D.points(uid)
                    n = len(P['x']); xyz = np.empty((n, 3), np.float32); xyz[:, 0] = P['x']; xyz[:, 1] = P['y']; xyz[:, 2] = P['z']
                    body = struct.pack('<I', n) + xyz.tobytes() + P['cls'].astype(np.uint8).tobytes()
                    return self._send(200, body, 'application/octet-stream')
                if what == 'ground':
                    with LOCK: g = D.ground(uid)
                    return self._send(200, g)
                if what == 'outlines':
                    with LOCK: o = D.outlines(uid)
                    return self._send(200, o)
            return self._send(404, {'error': 'not found'})
        except Exception as e:
            traceback.print_exc(); self._send(500, {'error': str(e)})

    def do_POST(self):
        try:
            u = urlparse(self.path); parts = [q for q in u.path.split('/') if q]
            n = int(self.headers.get('Content-Length') or 0); body = json.loads(self.rfile.read(n) or b'{}')
            if len(parts) == 4 and parts[0] == 'api' and parts[1] == 'unit' and parts[3] in ('solve', 'save'):
                uid = parts[2]
                if uid not in D.U: return self._send(404, {'error': f'no unit {uid}'})
                with LOCK:
                    if parts[3] == 'solve':
                        R, touching = solved(uid, [normalise(a) for a in body.get('answers', [])])
                        return self._send(200, dict(solved=R))
                    doc = ANS.load()
                    try: ANS.apply(doc, [normalise(a) for a in body.get('upsert', [])], body.get('delete', []))
                    except ValueError as e: return self._send(409, {'error': str(e)})
                    ANS.save(doc)
                    R, touching = solved(uid)
                    return self._send(200, dict(solved=R, answers=touching))
            return self._send(404, {'error': 'not found'})
        except Exception as e:
            traceback.print_exc(); self._send(500, {'error': str(e)})


def normalise(a):
    """fill a pin's other coordinates: a pin may come as (way, at_m) or as game x, z (+ way to snap to) or lat, lon"""
    a = dict(a); out = []
    for p in a.get('pins', []):
        p = dict(p)
        if p.get('at_m') is None:
            if p.get('x') is None and p.get('lat') is not None:
                from common import ll2game
                x, z = ll2game(p['lon'], p['lat']); p['x'], p['z'] = float(x), float(z)
            p['at_m'], _ = D.way_dist(p['way'], p['x'], p['z'])
        x, z = D.way_point(p['way'], p['at_m']); p['x'], p['z'] = round(x, 2), round(z, 2)
        p['lat'], p['lon'] = D.ll(x, z)
        out.append(p)
    a['pins'] = out
    return a


def main():
    global D
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8375
    t = time.time(); D = data.Data(); print(f'snapshot {D.snap} loaded in {time.time() - t:.1f}s', flush=True)
    srv = ThreadingHTTPServer(('127.0.0.1', port), H)
    print(f'http://localhost:{port}/', flush=True); srv.serve_forever()


if __name__ == '__main__':
    main()
