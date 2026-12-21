#!/usr/bin/env python3
"""Serve the repo root for the Filament spike page and keep what it POSTs.

  python3 gfx/test/materials/serve.py                       (127.0.0.1:8920, this machine only)
  python3 gfx/test/materials/serve.py --bind 0.0.0.0        (the LAN: open http://<this Mac's IP>:8920/gfx/test/materials/ on the tablet)
  python3 gfx/test/materials/serve.py --bench pixels        (the per-surface pixel-cost bench, gfx/test/bench_globals.html's
                                                            default suite, for a tablet: the LAN, port 8080 (else 9000),
                                                            and the bench at the root URL, so the address to type is just
                                                            http://<this Mac's IP>:8080/ ; needs snapshot/bench_eye.json:
                                                            gfx/test/materials/tools/bench_surfaces.py)
  python3 gfx/test/materials/serve.py --bench globals       (the globals bench: the same page, ?suite=globals)
  python3 gfx/test/materials/serve.py --bench marks         (the pixel bench's two marked-road surfaces only, with their candidates
                                                            (materials/measured/pixel_variants.json road_d, road_x): about 4-5 min)
  python3 gfx/test/materials/serve.py --bench facade        (the facade and its cut-out twin with their candidates, and two more samples
                                                            of the facade wall: a plain code (facade_p) and night (facade_n); about 5 min)
  python3 gfx/test/materials/serve.py --bench night         (the facade at night, the game's 22 h uniforms (measured/night_22h.json): the
                                                            composed wall (facade_n), a plain code (facade_pn) and the cut-out twin
                                                            (facade_ddn), Classic, the game's outputs and the night candidates; about 4-5 min)
  python3 gfx/test/materials/serve.py --bench lean          (the lean facade (#642 facade lean): day and night samples of a glass-lobby wall (code 85),
                                                            a rusticated base (72), a shopfront (66) and a plain wall (13); Classic, the game's
                                                            output for that wall now, and gfx/materials/facade_lean.mat's ladder; about 6 min)
  python3 gfx/test/materials/serve.py --bench composed      (the composed walls by day (#642 facade composed): composed code 85's upper floors
                                                            (facade_u), code 72's rusticated base (facade_g72), code 69's parapet line
                                                            (facade_t69) and a plain code (facade_p); Classic, the game's outputs, the per-class
                                                            outputs and the build-side cut into pieces; about 5 min)
  python3 gfx/test/materials/serve.py --bench ground        (the ground lean ladders (#642 ground lean, materials/measured/pixel_lean.json): the
                                                            constant-colour floor, terrain, layout ground, pavement, plain road and marked road;
                                                            Classic, the game's output, then each surface's floor, lean and exact rows; the
                                                            baseline load is Classic's terrain; about 6 min)
  python3 gfx/test/materials/serve.py --bench vehicle       (the player's vehicle (#642 vehicle lean): a liveried skin (number + stripes), a
                                                            plain part, an unliveried skin, the canopy glass and a metal part, each by day and
                                                            in the hangar's light; Classic, the game's output, today's program per layer count
                                                            and gfx/materials/vehicle_lean.mat's ladder; about 6 min. Needs
                                                            snapshot/bench_vehicle.json: export_slice.py --vehicle Kestrel, then
                                                            tools/bench_surfaces.py --pose vehicle)
  python3 gfx/test/materials/serve.py --bench vehicle_grime (#642 vehicle lean adopt: the unliveried skin's and the liveried skin's rows by day at
                                                            ?scale=0.5, so vehicle_lean_grime reads above the K=1 noise of a 127 ms baseline;
                                                            the same snapshot as --bench vehicle)
  python3 gfx/test/materials/serve.py --bench hangar        (the hangar's floor and wall cladding at Low (#642 hangar pixel cost): the
                                                            constant-colour floor, Classic's programs and hangar_low_floor / hangar_low;
                                                            baseline load Classic's wall; under 4 min. Needs snapshot/bench_hangar.json:
                                                            export_slice.py --hangar, then tools/bench_surfaces.py --pose hangar)

GET: static files from the repo root (no caching, so a rerun loads what is on disk). POST ./result (the page's
gfx/test/materials/result): the JSON body is saved as gfx/test/materials/results/<time>_<device>.json and each screenshot
in it (data: URLs) as a PNG next to it. Not cross-origin isolated (the page does not need SharedArrayBuffer: the
Filament web build is single-threaded).
"""
import argparse, base64, functools, http.server, json, os, re, socket, time
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(HERE, 'results')


BENCHES = {'pixels': '/gfx/test/bench_globals.html', 'globals': '/gfx/test/bench_globals.html?suite=globals',
           'marks': '/gfx/test/bench_globals.html?only=road_d,road_x&warm=45',  # (marks: the marked-road candidates only, about 4-5 min on the tablet)
           'facade': '/gfx/test/bench_globals.html?only=facade,facade_p,facade_n,facade_dd&drop=_cu,aniso8&warm=45',  # (facade: the facade candidates, #642 facade cost; about 5 min)
           'night': '/gfx/test/bench_globals.html?only=facade_n,facade_pn,facade_ddn&warm=45',  # (night: the facade's night candidates, #642 facade night; about 4-5 min)
           'composed': '/gfx/test/bench_globals.html?only=facade_u,facade_g72,facade_t69,facade_p&xdrop=building_low_pl&warm=45',  # (composed: the composed walls' day candidates, #642 facade composed; about 5 min)
           'ground': '/gfx/test/bench_globals.html?only=floor,terrain,ground,walk,road,road_d&set=lean&base=terrain&warm=45',  # (ground: the ground lean ladders, #642 ground lean; about 6 min)
           'lean': '/gfx/test/bench_globals.html?only=lean_g85,lean_g72,lean_g66,lean_p,lean_g85n,lean_g72n,lean_g66n,lean_pn&warm=45&rounds=3&secs=0.5',  # (lean: the purpose-built facade program's ladder, #642 facade lean)
           'hangar': '/gfx/test/bench_globals.html?pose=hangar&only=floor,hangar_floor,hangar_wall&base=hangar_wall&warm=45&warmmax=90&rounds=5&secs=1',  # (hangar: floor and cladding at Low, #642 hangar pixel cost; warm capped at 90 s: under 4 min)
           'vehicle': '/gfx/test/bench_globals.html?pose=vehicle&set=vehicle&only=veh_livery_d,veh_livery,veh_plain_d,veh_skin_d,veh_skin,veh_glass_d,veh_glass,veh_metal_d&base=veh_livery_d&warm=45&warmmax=90&rounds=3&secs=0.5',  # (vehicle: the lean vehicle ladder, #642 vehicle lean)  # (hangar: floor and cladding at Low, #642 hangar pixel cost; warm capped at 90 s: under 4 min)
           'vehicle_grime': '/gfx/test/bench_globals.html?pose=vehicle&set=vehicle&only=veh_skin_d,veh_livery_d&base=veh_skin_d&scale=0.5&warm=45&warmmax=90&rounds=5&secs=0.5'}  # (vehicle_grime: #642 vehicle lean adopt, vehicle_lean_grime against _skin / _cc / _l0 and the edge program at half scale: the K=1 rows of the full-scale run were noise)


class H(http.server.SimpleHTTPRequestHandler):
    root = None  # (--bench: GET / redirects here)

    def do_GET(self):
        if self.root and self.path.split('?')[0] in ('/', ''):
            self.send_response(302); self.send_header('Location', self.root); self.send_header('Content-Length', '0'); self.end_headers(); return
        super().do_GET()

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
    ap.add_argument('--bind', default=None); ap.add_argument('--port', type=int, default=None)
    ap.add_argument('--bench', choices=sorted(BENCHES), default=None, help='serve that bench at the root URL, on the LAN, port 8080 (else 9000)')
    a = ap.parse_args()
    if a.bench: H.root = BENCHES[a.bench]
    if a.bench in ('pixels', 'marks', 'facade', 'night', 'composed', 'ground', 'lean') and not os.path.exists(os.path.join(HERE, 'snapshot', 'bench_eye.json')):
        raise SystemExit('snapshot/bench_eye.json missing: python3 gfx/test/materials/export_slice.py --poses eye, then tools/road_records.py and tools/bench_surfaces.py')
    if a.bench in ('vehicle', 'vehicle_grime') and not os.path.exists(os.path.join(HERE, 'snapshot', 'bench_vehicle.json')):
        raise SystemExit('snapshot/bench_vehicle.json missing: python3 gfx/test/materials/export_slice.py --vehicle Kestrel --port 9262, then tools/bench_surfaces.py --pose vehicle')
    if a.bench == 'hangar' and not os.path.exists(os.path.join(HERE, 'snapshot', 'bench_hangar.json')):
        raise SystemExit('snapshot/bench_hangar.json missing: python3 gfx/test/materials/export_slice.py --hangar --port 9260, then tools/bench_surfaces.py --pose hangar')
    bind = a.bind or ('0.0.0.0' if a.bench else '127.0.0.1')
    http.server.ThreadingHTTPServer.allow_reuse_address = not a.bench  # (--bench: a port another server holds is skipped, not shared)
    srv = None
    for port in ([a.port] if a.port else [8080, 9000] if a.bench else [8920]):
        try:
            srv = http.server.ThreadingHTTPServer((bind, port), functools.partial(H, directory=ROOT)); a.port = port; break
        except OSError as e:
            print(f'port {port}: {e.strerror}', flush=True)
    if not srv: raise SystemExit('no free port')
    a.bind = bind
    host = a.bind
    if a.bind == '0.0.0.0':
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.connect(('10.255.255.255', 1)); host = s.getsockname()[0]; s.close()
        except Exception: host = '<this machine>'
    if a.bench: print(f'serving the {a.bench} bench on {a.bind}:{a.port}: on the tablet type  http://{host}:{a.port}  (results: gfx/test/materials/results/)', flush=True)
    else: print(f'serving {ROOT} on {a.bind}:{a.port}: open http://{host}:{a.port}/gfx/test/materials/', flush=True)
    srv.serve_forever()


if __name__ == '__main__':
    main()
