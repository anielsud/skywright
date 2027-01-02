"""mouths.py PARTS [SQ]: what hangs at the Jungfrau's tunnel mouths, after a Swiss one (#1069; portal_reference.jpg): a striped board on the face at each side of every opening, the blue tunnel plate under the one on the right of whoever drives in,
and a fence of posts and wires along the face's top. Parts placed in the squares (tools/bake/railset.py into). PARTS: what the drawer says of its mouths (b/draw in OUT --parts PARTS --mouths: raw/*.json.gz, portal).
Run after lamps.py, on squares and a library without them: it stops if the library has them."""
import collections, glob, gzip, json, math, sys
from pathlib import Path
import numpy as np
ROOT = Path(__file__).resolve().parents[3]; sys.path.insert(0, str(ROOT / 'tools/bake')); import railset as RS
SQ = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / 'assets/real/lauterbrunnen/squares'; STEP = 2.

def board(way):
    """0.9 x 0.6 m, white with black bars that run down to the road (way: 1 the road is on its x + side), in a grey frame"""
    def f(s, near):
        W, H = .45, .3; s.box('mouth_back', -W, W, -H, H, -.03, 0); X = lambda x, y: (way * x, y)
        for k in range(-3, 4):      # (each bar cut off at the board's edges)
            c = k * .3; P = [(c - .08 - .3, H), (c + .08 - .3, H), (c + .08 + .3, -H), (c - .08 + .3, -H)]
            for ax, lim, sg in ((0, W - .02, 1), (0, -W + .02, -1)):
                o = []
                for a, b in zip(P, P[1:] + P[:1]):
                    ia, ib = sg * (a[ax] - lim) <= 0, sg * (b[ax] - lim) <= 0
                    if ia: o.append(a)
                    if ia != ib: t = (lim - a[ax]) / (b[ax] - a[ax]); o.append((lim, a[1] + (b[1] - a[1]) * t))
                P = o
                if not P: break
            if len(P) < 3: continue
            Q = [(*X(*p), .006) for p in P]; Q = Q if sum(a[0] * b[1] - a[1] * b[0] for a, b in zip(Q, Q[1:] + Q[:1])) > 0 else Q[::-1]
            for i in range(1, len(Q) - 1): s.quad('mouth_black', Q[0], Q[i], Q[i + 1], Q[i + 1])
        if near: [s.box('mouth_steel', x - .025, x + .025, -H - .05, H + .05, -.07, -.03) for x in (-.28, .28)]
    return f

def plate(s, near):
    """the tunnel sign, 0.5 x 0.7 m: blue, in a white field a mouth with its road"""
    s.box('mouth_blue', -.25, .25, -.35, .35, -.03, 0); q = lambda k, z, *p: s.quad(k, *[(x, y, z) for x, y in p]); q('mouth_back', .005, (-.18, -.17), (.18, -.17), (.18, .2), (-.18, .2)); n = 8 if near else 4; A = [(.13 * math.cos(a), .03 + .13 * math.sin(a)) for a in np.linspace(0, math.pi, n + 1)]
    q('mouth_black', .01, (-.13, -.14), (.13, -.14), (.13, .03), (-.13, .03)); [q('mouth_black', .01, (0, .03), a, b, b) for a, b in zip(A, A[1:])]; q('mouth_back', .015, (-.05, -.14), (.05, -.14), (.014, .0), (-.014, .0))

def post(s, near): s.box('mouth_steel', -.03, .03, -.05, 1.05, -.03, .03); near and s.box('mouth_steel', -.07, .07, 0, .012, -.07, .07)
def wires(s, near):
    """a stretch of them, STEP long along z"""
    for y in (.35, .68, 1.0): s.box('mouth_steel', -.008, .008, y - .008, y + .008, -STEP / 2, STEP / 2, 'fk') if near else s.box('mouth_steel', -.014, .014, y - .014, y + .014, -STEP / 2, STEP / 2, 'fkb')
PARTS = {'mouth_board_l': board(1), 'mouth_board_r': board(-1), 'mouth_plate': plate, 'mouth_post': post, 'mouth_wires': wires}

def main():
    A = RS.Places(); seen = []
    for f in sorted(glob.glob(sys.argv[1] + '/raw/*.json.gz')):
        for m in json.load(gzip.open(f)).get('portal', []):
            if any(math.hypot(m['c'][0] - q[0], m['c'][1] - q[1]) < 1 for q in seen): continue      # (told of by each square near it)
            seen.append(m['c']); c, t, n = (np.array(m[k], float) for k in 'ctn'); out = math.atan2(-t[0], -t[1]); at = lambda u, y, d: np.array([c[0] + t[0] * d + n[0] * u, y, c[1] + t[1] * d + n[1] * u]); F = m['front'] - .14 - .08; H = m['holes']
            for k, (lo, hi, road, roof) in enumerate(H):
                y = road + min(2.75, roof - .9); gap = (H[k + 1][0] - hi if k + 1 < len(H) else 9, lo - H[k - 1][1] if k else 9)
                if gap[1] > 1.2: A.put('mouth_board_l', at(lo - .6, y, F), out)
                if gap[0] > 1.2: A.put('mouth_board_r', at(hi + .6, y, F), out); k + 1 == len(H) and A.put('mouth_plate', at(hi + .6, y - .78, F), out)      # (of two tubes the right one is the way in)
            u, y = np.array(m['u'], float), np.array(m['top'], float) + .22; run = [[u[0] + .15, y[0]]]; runs = [run]
            for i in range(1, len(u)):
                if u[i] - u[i - 1] < .05 and abs(y[i] - y[i - 1]) > .05: run = [[u[i], y[i]]]; runs.append(run)
                else: run.append([u[i], y[i]])
            runs[-1][-1][0] -= .15
            for r in runs:
                r = np.array(r); L = r[-1, 0] - r[0, 0]
                if L < .8: continue
                P = [at(v, np.interp(v, r[:, 0], r[:, 1]), -.1) for v in np.linspace(r[0, 0], r[-1, 0], max(1, round(L / STEP)) + 1)]; [A.put('mouth_post', p, out) for p in P]; [A.row('mouth_wires', a, b, STEP, 1) for a, b in zip(P, P[1:])]
    print(len(seen), 'mouths'); RS.into(SQ, 'mouths', PARTS, A)
if __name__ == '__main__': main()
