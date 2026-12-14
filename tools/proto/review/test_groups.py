"""Places solved together, checked through the server (the page's own calls), against a temporary copy of answers.json.

    ~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python -I tools/proto/review/test_groups.py

A = the place holding the Lincoln Tunnel's north tube, B = the place it is solved together with (the ramp at the portal
node). The pin is inside A's tube, a few samples short of the portal node (not at it).
  (a) a saved DRAFT pin inside A changes B's solve when B is opened afterwards; deleting it restores B exactly;
  (b) the same for an ACCEPTED pin (then unlocked and deleted);
  (c) a pin put from A's page on the road of a place C that is in view but shares no node with A (another group) is saved,
      is listed and used when C is opened, holds there, and leaves A unchanged;
  (d) an UNSAVED change (the live solve while dragging) changes the page that asked, reports how far B moved (moved_m),
      and changes nothing else: A and B open as before and answers.json is byte for byte the same.
Fixtures come from the snapshot (units by OSM way, heights from the solve). The owner's answers.json is never written.
"""
import json, os, shutil, sys, tempfile, threading, urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE))
TMP = Path(tempfile.mkdtemp(prefix='review-test-')); ANSF = TMP / 'answers.json'
shutil.copy(HERE / 'answers.json', ANSF); os.environ['REVIEW_ANSWERS'] = str(ANSF)
import data, solve_unit as S, answers as ANS, serve
assert Path(ANS.FILE) == ANSF, 'the test must not touch the owner\'s answers.json'
TUBE = 60325668


def main():
    serve.D = D = data.Data()
    srv = ThreadingHTTPServer(('127.0.0.1', 0), serve.H); port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{port}/api/unit/'
    get = lambda u: json.load(urllib.request.urlopen(url + u))
    def post(u, what, body):
        r = urllib.request.Request(url + f'{u}/{what}', data=json.dumps(body).encode(), headers={'Content-Type': 'application/json'})
        return json.load(urllib.request.urlopen(r))
    def own(resp, uid):   # {(global sample index): final} over uid's own samples in the page's lines
        out = {}
        for ln in resp['lines']:
            o = resp['solved']['lines'][ln['id']]
            for k, u in enumerate(o.get('uid') or ()):
                if u == uid: out[ln['i0'] + k] = o['final'][k]
        return out
    def moved(a, b): return max([abs(a[g] - b[g]) for g in a if g in b and a[g] is not None and b[g] is not None] or [0.0])
    ok = True; base = ANS.load()['answers']
    A = D.unit_for_way(TUBE)[0]; G = S.group_of(D, A, base); Bs = [u for u in G if u != A]
    print(f'A = {A}, solved together with {Bs}')
    if not Bs: print('FAIL: A is alone'); sys.exit(1)
    B = Bs[0]
    # the pin: on A's tube a few samples short of the node A shares with B, the offset that moves B most
    E = D.extract(A); la = next(l for l in E['lines'] if TUBE in l['way'] and l['in_unit'])
    nodes_b = {nid for l in D.extract(B)['lines'] if l['in_unit'] for nid, sr, w, d in l['nodes']}
    kn = next(k for k in range(la['n']) if la['unit'][k] and any(abs(la['s'][k] - sr) < 0.3 and nid in nodes_b for nid, sr, w, d in la['nodes']))
    step = -1 if kn > 0 and la['unit'][kn - 1] else 1
    R0 = S.solve(D, A, base); RB0 = S.solve(D, B, base)
    def pin_at(k, dh, pid, status='draft'):
        return dict(id=pid, kind='pins', status=status, reason='test', stretches=[dict(way=la['way'][k], from_m=la['wd'][k], to_m=la['wd'][k])],
                    pins=[dict(way=la['way'][k], at_m=la['wd'][k], h=round(R0['lines'][la['id']]['final'][k] + dh, 2))])
    best = max((2, 3, 4), key=lambda j: max(abs((S.solve(D, B, base + [pin_at(kn + j * step, 5.0, 'probe')])['lines'][l]['final'][q] or 0) - (RB0['lines'][l]['final'][q] or 0))
                                             for l in RB0['lines'] if 'unit' in RB0['lines'][l] for q, u in enumerate(RB0['lines'][l]['unit']) if u))
    kp = kn + best * step
    print(f'pin {abs(la["s"][kp] - la["s"][kn]):.1f} m inside {A} from the node, +5 m')
    b0 = own(get(B), B); a0 = own(get(A), A); raw0 = ANSF.read_bytes()
    # (a) draft
    p = pin_at(kp, 5.0, 'test-group-draft'); r = post(A, 'save', dict(upsert=[p]))
    rb = get(B); b1 = own(rb, B); m = moved(b0, b1); listed = p['id'] in [a['id'] for a in rb['answers']]
    post(A, 'save', dict(delete=[p['id']])); b2 = own(get(B), B)
    print(f'(a) saved draft pin in {A}: {B} opened afterwards moves {m:.2f} m, lists the answer: {listed}; after delete restored exactly: {b2 == b0}')
    ok &= m > 0 and listed and b2 == b0
    # (b) accepted
    p = pin_at(kp, 5.0, 'test-group-accepted', 'accepted'); post(A, 'save', dict(upsert=[p]))
    rb = get(B); b1 = own(rb, B); m = moved(b0, b1); st = next((a['status'] for a in rb['answers'] if a['id'] == p['id']), None)
    post(A, 'save', dict(upsert=[dict(p, status='draft')])); post(A, 'save', dict(delete=[p['id']])); b2 = own(get(B), B)
    print(f'(b) saved accepted pin in {A}: {B} opened afterwards moves {m:.2f} m, lists it as {st}; unlocked + deleted, restored exactly: {b2 == b0}')
    ok &= m > 0 and st == 'accepted' and b2 == b0
    # (c) a pin from A's page on a place in view that shares no node with A
    ra = get(A); scene = ra['solved']['scene']
    an = {nid for l in E['lines'] if l['in_unit'] for nid, sr, w, d in l['nodes'] if any(l['unit'][k] and abs(l['s'][k] - sr) < 5.5 for k in range(l['n']))}
    C = next((q['id'] for q in scene if q['id'] != A and q.get('in_view') and q['id'] not in G and q.get('runs_in_view')
              and not ({nid for l in D.extract(q['id'])['lines'] if l['in_unit'] for nid, sr, w, d in l['nodes']} & an)), None)
    if C is None: print('(c) FAIL: no place in view that shares no node with A'); ok = False
    else:
        run = next(r for r in ra['solved']['runs'] if r['uid'] == C and r['line'] is not None)
        lc = next(l for l in ra['lines'] if l['id'] == run['line']); oc = ra['solved']['lines'][lc['id']]
        ks = [k for k in range(lc['n']) if oc['uid'][k] == C and oc['final'][k] is not None]; k = ks[len(ks) // 2]
        h = round(oc['final'][k] + 3.0, 2)
        p = dict(id='test-group-other-place', kind='pins', status='draft', reason='test', stretches=[dict(way=lc['way'][k], from_m=lc['wd'][k], to_m=lc['wd'][k])],
                 pins=[dict(way=lc['way'][k], at_m=lc['wd'][k], h=h)])
        r = post(A, 'save', dict(upsert=[p])); saved = p['id'] in [a['id'] for a in ANS.load(ANSF)['answers']]
        rc = get(C); used = any(q['answer'] == p['id'] for q in rc['solved']['pins_used']); listed = p['id'] in [a['id'] for a in rc['answers']]
        g = lc['i0'] + k; fc = own(rc, C).get(g); a1 = own(get(A), A)
        post(A, 'save', dict(delete=[p['id']]))
        print(f'(c) pin from {A}\'s page on {C} ({lc["name"] or lc["hwy"]}, in view, no shared node, group {"+".join(S.group_of(D, C, base))}): saved {saved}; '
              f'{C} opened: listed {listed}, used {used}, height there {fc} m (pin {h} m); {A} unchanged: {a1 == a0}')
        ok &= saved and listed and used and fc is not None and abs(fc - h) <= 0.01 and a1 == a0
    # (d) an unsaved change
    p = pin_at(kp, 5.0, 'test-group-unsaved'); r = post(A, 'solve', dict(answers=[p]))
    live = {}
    for ln in ra['lines']:
        o = r['solved']['lines'][ln['id']]
        for k, u in enumerate(o.get('uid') or ()):
            if u == A: live[ln['i0'] + k] = o['final'][k]
    mv_b = [q.get('moved_m') for q in r['solved']['runs'] if q['uid'] == B]
    a2, b2 = own(get(A), A), own(get(B), B); same_file = ANSF.read_bytes() == raw0
    print(f'(d) unsaved pin in {A}: the live page moves {moved(a0, live):.2f} m on {A} and reports {B} moved {mv_b} m; '
          f'{A} and {B} opened afterwards unchanged: {a2 == a0} {b2 == b0}; answers.json unchanged: {same_file}')
    ok &= moved(a0, live) > 0 and mv_b and max(mv_b) > 0 and a2 == a0 and b2 == b0 and same_file
    srv.shutdown(); shutil.rmtree(TMP, ignore_errors=True)
    print('PASS' if ok else 'FAIL'); sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
