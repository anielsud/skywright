#!/usr/bin/env python3
"""The recorder's other end (tools/native/app/rec.h: the app to try, built with REPORT=http://THIS_COMPUTER:PORT).

  python3 tools/native/rec.py serve DIR [PORT]   takes what the tablet sends (default port 8081) and keeps it in DIR (a problem reported there: NUMBER-00000.json, its picture inside)
  python3 tools/native/rec.py path DIR START FROM TO ADDRESS   the camera of that flight, from second FROM to TO, to be flown again: the app at that address asks for it as it starts, and its next flight is seen by it (off: DIR/path.bin taken away)
  python3 tools/native/rec.py look DIR [START]   what was slow, and which single frames were odd (START: one start of the app; else the newest)

Odd: something of a frame is unlike the frame before AND the one after, while those two agree. Marks: the player's "I just saw it"."""
import glob, http.server, os, re, sys
import numpy as np

def serve(d, port):
    os.makedirs(d, exist_ok=True)
    class H(http.server.BaseHTTPRequestHandler):
        def do_POST(self):
            m = re.fullmatch(r'/rec/(\d+-\d+\.(?:rec|json|pic))', self.path); n = int(self.headers.get('Content-Length', 0))
            if not m or not 0 < n < 1 << 26: self.send_error(400); return
            b = self.rfile.read(n)
            if len(b) != n: return
            open(os.path.join(d, m[1]), 'wb').write(b); self.send_response(200); self.send_header('Content-Length', '0'); self.end_headers()
        def do_GET(self):
            q = os.path.join(d, 'path.bin'); b = open(q, 'rb').read() if self.path == '/path' and os.path.exists(q) else b''
            if not b or open(q + '.for').read().strip() != self.client_address[0]: self.send_error(404); return
            self.send_response(200); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
        def log_message(self, *a): print(self.client_address[0], *a[1:], flush=True)
    http.server.ThreadingHTTPServer(('0.0.0.0', port), H).serve_forever()

def path(d, start, a, b, who):
    _, R = load(d, start); t = (R['ms'] - R['ms'][0]) / 1000; I = np.flatnonzero((R['state'] == 2) & (t >= a) & (t <= b)); K = ('ex', 'ey', 'ez', 'qx', 'qy', 'qz', 'qw')
    I = I[np.r_[True, np.any([np.diff(R[k][I]) != 0 for k in K], axis=0)]] # (a refresh with nothing new in it isn't a step of the way)
    np.stack([t[I] - t[I[0]]] + [R[k][I] for k in K + ('fov',)], 1).astype('<f4').tofile(os.path.join(d, 'path.bin')); open(os.path.join(d, 'path.bin.for'), 'w').write(who); print(len(I), 'places,', round(t[I[-1]] - t[I[0]], 1), 's')

def load(d, start=None):
    F = sorted(glob.glob(os.path.join(d, '*.rec')))
    if not F: sys.exit('nothing there yet')
    start = start or os.path.basename(F[-1]).split('-')[0]; names, parts = None, []
    for f in F:
        if not os.path.basename(f).startswith(start + '-'): continue
        head, _, b = open(f, 'rb').read().partition(b'\n'); n = head.decode().split(); assert names in (None, n), 'two kinds of rows'; names = n
        parts.append(np.frombuffer(b, '<f4').reshape(-1, len(n)))
    A = np.concatenate(parts).astype(float); return start, {n: A[:, k] for k, n in enumerate(names)}

def odd(R, on):
    """frame -> why. on: the frames that were drawn, in flight"""
    I = np.flatnonzero(on); out = {}
    if len(I) < 5: return out
    def say(k, what): out.setdefault(int(I[k]), []).append(what)
    a, b, c = slice(0, -2), slice(1, -1), slice(2, None); t = R['ms'][I]; share = ((t[b] - t[a]) / np.maximum(1e-6, t[c] - t[a]))[:, None]; near = np.minimum(t[b] - t[a], t[c] - t[b]) < 400
    for name, cols, least in (('the camera', ('ex', 'ey', 'ez'), 3), ('the vehicle', ('vx', 'vy', 'vz'), 3)):
        P = np.stack([R[n][I] for n in cols], 1); off = np.linalg.norm(P[b] - (P[a] + (P[c] - P[a]) * share), axis=1); step = np.linalg.norm(P[c] - P[a], axis=1)
        for k in np.flatnonzero(near & (off > least) & (off > 0.6 * step)): say(k + 1, f'{name} {off[k]:.1f} m off its way')
    E = np.stack([R[n][I] for n in ('ex', 'ey', 'ez')], 1) - np.stack([R[n][I] for n in ('vx', 'vy', 'vz')], 1); off = np.linalg.norm(E[b] - (E[a] + E[c]) / 2, axis=1); step = np.linalg.norm(E[c] - E[a], axis=1)
    for k in np.flatnonzero(near & (off > 0.5) & (off > 0.8 * step)): say(k + 1, f'the camera {off[k]:.1f} m out of its place at the vehicle')
    Q = np.stack([R[n][I] for n in ('qx', 'qy', 'qz', 'qw')], 1); ang = lambda x, y: np.degrees(2 * np.arccos(np.clip(np.abs((x * y).sum(1)), 0, 1))); one, two, both = ang(Q[a], Q[b]), ang(Q[b], Q[c]), ang(Q[a], Q[c])
    for k in np.flatnonzero(near & (np.minimum(one, two) > 2) & (both < 0.6 * np.minimum(one, two))): say(k + 1, f'the view turned {one[k]:.1f} degrees and back')
    for n, least, part in (('fov', 0.5, 0), ('near', 0.02, 0.1), ('far', 10, 0.02), ('draws', 25, 0.12), ('ktris', 30, 0.15), ('pw', 1, 0), ('ph', 1, 0), ('share', 0.001, 0), ('ratio', 0.001, 0)):
        x = R[n][I]; jump = np.minimum(np.abs(x[b] - x[a]), np.abs(x[b] - x[c])); same = np.abs(x[c] - x[a])
        for k in np.flatnonzero(near & (jump > least) & (jump > part * np.abs(x[a])) & (same < 0.4 * jump)): say(k + 1, f'{n} {x[k]:g} -> {x[k + 1]:g} -> {x[k + 2]:g}')
    return out

def look(d, start):
    start, R = load(d, start); fly = (R['state'] == 2) & (R['flight'] > 0); drew = R['drew'] > 0; n = len(fly); clock = lambda i: f"{(R['ms'][i] - R['ms'][0]) / 1000:7.1f} s"
    print(f"start {start}: {n} frames, {(R['ms'][-1] - R['ms'][0]) / 1000:.0f} s; in flight {fly.sum()}, of them drawn {(fly & drew).sum()}")
    for fl in np.unique(R['flight'][fly]):
        I = np.flatnonzero(fly & drew & (R['flight'] == fl))
        if len(I) < 60: continue
        I = I[len(I) // 10:]; T = np.diff(R['ms'][I]); m = lambda k, J=I: np.median(R[k][J])
        print(f"\nflight {fl:.0f}: tier {m('tier'):.0f}, picture {m('pw'):.0f} x {m('ph'):.0f}; {1000 * len(T) / T.sum():.1f} frames a second; ms between pictures: half under {np.median(T):.0f}, 95% under {np.percentile(T, 95):.0f}, worst {T.max():.0f}")
        print('  a frame of ours, ms (half under): ' + ', '.join(f"{k} {m(k):.1f}" for k in ('ours', 'cpu', 'border', 'run', 'draw', 'core', 'apply', 'render')) + f"; the GPU {m('latency'):.0f} behind; {m('draws'):.0f} draws, {m('ktris'):.0f}k triangles")
        same = np.all([np.diff(R[k][I]) == 0 for k in ('ex', 'ey', 'ez', 'qx', 'qy', 'qz', 'vx', 'vy', 'vz')], axis=0); print(f"  of the pictures {1000 * np.count_nonzero(~same) / T.sum():.1f} a second are new ones; {100 * same.mean():.0f}% are the one before again") # (standing still they all are)
        J = np.flatnonzero(fly & (R['flight'] == fl)); print(f"  refreshes on which the GPU wasn't ready: {100 * np.mean(R['ready'][J] == 0):.0f}%; resolution changed {np.count_nonzero(np.diff(R['pw'][I]))} times ({R['pw'][I].min():.0f} to {R['pw'][I].max():.0f})")
        if 'shown' in R: # (when they were really on the screen, as Android tells it: each is to be there the same while after the refresh it was begun at)
            Q = np.flatnonzero(fly & (R['flight'] == fl) & (R['shows'] > 0) & (R['shown'] >= 0)); q = lambda k: ' / '.join(f"{v:.0f}" for v in np.percentile(R[k][Q], (5, 50, 95))) if len(Q) else '-'
            D = R['shown'][Q]; print(f"  on the screen (5% / half / 95%): done {q('done')} ms after their refresh, seen {q('shown')}, {q('since')} between two; {100 * np.mean(np.abs(D - np.median(D)) < 6) if len(Q) else 0:.0f}% the usual while after; {R['misfits'].max():.0f} in a buffer of the wrong size")
            G = R['goes'] > 0; d = np.minimum.accumulate((np.cumsum(np.where(G, R['shows'], 0)) - np.cumsum(R['drew']) - (R['kept'] if 'kept' in R else 0))[::-1])[::-1]; U = np.flatnonzero(np.diff(d) > 0) + 1; U = U[(U > J[0] + 8) & (U < J[-1] - 200)] # (more shown than were drawn: a frame with nothing in it went to the window, which shows one from some pictures ago)
            print(f"  shown without having been drawn (an old picture again): {len(U)}{': ' + ', '.join(clock(i) for i in U[:40]) if len(U) else ''}" + (f"; kept from the window: {R['kept'][J[-1]] - R['kept'][J[0]]:.0f}" if 'kept' in R else ''))
        slow = np.flatnonzero(T > max(2 * np.median(T), np.median(T) + 25)); print(f"  slow: {len(slow)} pictures ({60000 * len(slow) / T.sum():.1f} a minute); the worst:")
        for k in slow[np.argsort(-T[slow])][:12]:
            i = I[k + 1]; w = slice(I[k] + 1, i + 1); print(f"   {clock(i)}  {T[k]:4.0f} ms: ours {R['ours'][w].max():.0f} (border {R['border'][w].max():.0f}, run {R['run'][w].max():.0f}, draw {R['draw'][w].max():.0f}, core {R['core'][w].max():.0f}; busy {R['cpu'][w].max():.0f}), waited for the GPU {np.sum(R['ready'][w] == 0)}, new programs {R['programs'][i] - R['programs'][I[k]]:.0f}, textures {R['texMB'][i] - R['texMB'][I[k]]:+.1f} MB, meshes {R['meshMB'][i] - R['meshMB'][I[k]]:+.1f} MB, sent {R['bytes'][w].sum() / 1024:.0f} KB")
    O = odd(R, fly & drew); print(f"\nodd single frames: {len(O)}")
    for i, why in sorted(O.items(), key=lambda q: -len(q[1]))[:40]: print(f"   {clock(i)}  {'; '.join(why)}")
    M = np.flatnonzero(R['mark'] > 0); print(f"\n\"I just saw it\": {len(M)}")
    for i in M:
        w = [k for k in range(max(0, i - 400), i + 1) if R['ms'][i] - R['ms'][k] < 4000]; J = [k for k in w if drew[k]]; print(f"   {clock(i)}: the 4 s before: {len(J)} pictures, longest wait {np.diff(R['ms'][J]).max() if len(J) > 1 else 0:.0f} ms, picture sizes {sorted(set(R['pw'][J]))}, errors {R['errors'][w[-1]] - R['errors'][w[0]]:.0f}")
        for a, b in zip(J, J[1:]):
            if R['pw'][a] != R['pw'][b]: print(f"      {R['ms'][b] - R['ms'][i]:6.0f} ms  the picture {R['pw'][a]:.0f} -> {R['pw'][b]:.0f} across")
        for k in J:
            if k in O: print(f"      {R['ms'][k] - R['ms'][i]:6.0f} ms  {'; '.join(O[k])}")

if __name__ == '__main__':
    if len(sys.argv) < 3 or sys.argv[1] not in ('serve', 'look', 'path'): sys.exit(__doc__)
    if sys.argv[1] == 'path': path(sys.argv[2], sys.argv[3], float(sys.argv[4]), float(sys.argv[5]), sys.argv[6]); sys.exit()
    serve(sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 8081) if sys.argv[1] == 'serve' else look(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None)
