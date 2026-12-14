"""The proposals layer (proposals.json, README.md first section), through the server, against temporary copies of answers.json
and a hand-made proposals file built from the current snapshot (so it survives a snapshot change).

    ~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python -I tools/proto/review/test_proposals.py

  (a) the file is read with its checks: an invalid proposal is skipped and reported, one whose way is gone and one for a
      place the owner has answered are stale; the queue counts the places with a waiting proposal; a place's page lists it;
  (b) Show it (the live solve with the proposal's answers) changes the solve and saves nothing (answers.json byte for byte);
  (c) Use it then Accept: the answers are saved as the owner's, carrying the proposal's id; status used, then accepted;
  (d) Not right: a reason is needed; rejected, not offered on the page; Offer it again brings it back;
  (e) bulk accept: refused until 5 of the group (all if fewer) are opened; then every waiting one is accepted with the
      agreed reason; Undo this bulk accept removes exactly those answers in one step (one the owner changed since is kept);
  (f) a place the owner answers after the proposal was written makes the proposal stale;
  and every answer of the owner's answers.json copy is still there, unchanged, at the end.
"""
import json, os, shutil, sys, tempfile, threading, urllib.request, urllib.error
from http.server import ThreadingHTTPServer
from pathlib import Path
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE))
TMP = Path(tempfile.mkdtemp(prefix='review-prop-')); ANSF = TMP / 'answers.json'; PROPF = TMP / 'proposals.json'
shutil.copy(HERE / 'answers.json', ANSF); os.environ['REVIEW_ANSWERS'] = str(ANSF); os.environ['REVIEW_PROPOSALS'] = str(PROPF)
import data, solve_unit as S, answers as ANS, proposals as PR, serve
assert Path(ANS.FILE) == ANSF and Path(PR.FILE) == PROPF, 'the test must not touch the owner\'s files'
OK = True


def check(cond, what):
    global OK
    print(('  ok   ' if cond else '  FAIL ') + what); OK &= bool(cond)


def pin_proposal(D, u, base, pid, recipe, conf, dh=0.5):
    """a pins proposal at the middle of place u's first solved stretch, dh above its solved height"""
    R = S.solve(D, u, base); E = D.extract(u)
    for r in R['runs']:
        if r['uid'] != u or r['line'] is None or r.get('node_only') or r['deferred']: continue
        ln = next(l for l in E['lines'] if l['id'] == r['line']); k = (r['gi'][0] + r['gi'][1]) // 2 - ln['i0']
        f = R['lines'][ln['id']]['final'][k]
        if f is None: continue
        a = dict(kind='pins', stretches=[dict(way=ln['way'][k], from_m=ln['wd'][k], to_m=ln['wd'][k])], pins=[dict(way=ln['way'][k], at_m=ln['wd'][k], h=round(f + dh, 2))], reason='test pin')
        R1 = S.solve(D, u, base + [ANS.validate(dict(a, id='probe'))])
        sm = lambda R_: dict(steepest_pct=R_['summary']['max_grade_pct'], warnings=[w['what'] for w in R_['warnings'] if w.get('uid') == u])
        return dict(id=pid, unit=u, confidence=conf, recipe=recipe, reason=f'A test pin {dh} m above the solve in the middle of {r["name"]}.', answers=[a],
                    before=sm(R), after=sm(R1), left_open=None)
    return None


def main():
    serve.D = D = data.Data()
    srv = ThreadingHTTPServer(('127.0.0.1', 0), serve.H); port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base_url = f'http://127.0.0.1:{port}/api/'
    def get(u): return json.load(urllib.request.urlopen(base_url + u))
    def post(u, body=None, code=200):
        r = urllib.request.Request(base_url + u, data=json.dumps(body or {}).encode(), headers={'Content-Type': 'application/json'})
        try: out = json.load(urllib.request.urlopen(r)); got = 200
        except urllib.error.HTTPError as e: out = json.load(e); got = e.code
        check(got == code, f'POST {u} -> {got} (expected {code}){"" if got == 200 else ": " + out.get("error", "")}')
        return out
    owner0 = {a['id']: json.dumps(a, sort_keys=True) for a in ANS.load()['answers']}
    base = ANS.load()['answers']; pg = serve.progress()
    free = [u['id'] for u in D.units() if u.get('status', 'open') == 'open' and u['id'] not in pg]
    answered = next(u for u, s_ in pg.items() if D.U.get(u, {}).get('status', 'open') == 'open')
    P = []
    for u in free:
        if len(P) == 7: break
        p = pin_proposal(D, u, base, f'p-test-{len(P)}', 'test-mid-pin' if len(P) < 6 else 'test-other', 'high' if len(P) < 6 else 'low')
        if p: P.append(p)
    gone = dict(P[0], id='p-test-gone', recipe='test-other', confidence='low', answers=[dict(P[0]['answers'][0], stretches=[dict(way=1, from_m=0, to_m=5)], pins=[dict(way=1, at_m=2, h=3)])])
    late = pin_proposal(D, answered, base, 'p-test-answered', 'test-other', 'low')
    bad = dict(P[1], id='p-test-bad', confidence='sure')
    PROPF.write_text(json.dumps(dict(proposals=P + [gone, late, bad]), indent=1))
    print(f'proposals for {[p["unit"] for p in P]}; gone way; answered place {answered}; one invalid')
    print('(a) reading the file')
    R = get('proposals'); st = {p['id']: p['status'] for p in R['proposals']}
    check(len(R['invalid']) == 1 and R['invalid'][0]['id'] == 'p-test-bad', f'invalid proposal skipped and reported: {R["invalid"]}')
    check(st['p-test-gone'] == 'stale' and 'way 1' in next(p['why'] for p in R['proposals'] if p['id'] == 'p-test-gone'), 'a proposal whose way is gone is stale')
    check(st['p-test-answered'] == 'stale', f'a proposal for a place the owner answered ({answered}) is stale')
    check(all(st[p['id']] == 'waiting' for p in P), 'the others wait')
    Q = get('queue'); pw = {u['id']: u['pw'] for u in Q['units'] if u['pw']}
    check(set(pw) == {p['unit'] for p in P} and Q['proposals']['waiting'] == len(P), f'the queue marks the {len(pw)} places with a waiting proposal')
    p0 = P[0]; u0 = p0['unit']; U = get(f'unit/{u0}')
    check([q['id'] for q in U['proposals'] if q['status'] == 'waiting'] == [p0['id']], f'{u0}\'s page offers {p0["id"]}')
    print('(b) Show it: the live solve, nothing saved')
    raw0 = ANSF.read_bytes()
    pv = [dict(a, id=f'preview-{p0["id"]}-{i}', status='draft') for i, a in enumerate(p0['answers'])]
    L0 = post(f'unit/{u0}/solve', dict(answers=[]))['solved']; L1 = post(f'unit/{u0}/solve', dict(answers=pv))['solved']
    pin = p0['answers'][0]['pins'][0]
    def at_pin(sol, lines):
        for ln in lines:
            for k in range(ln['n']):
                if ln['way'][k] == pin['way'] and abs(ln['wd'][k] - pin['at_m']) < 0.01: return sol['lines'][ln['id']]['final'][k]
    h0, h1 = at_pin(L0, U['lines']), at_pin(L1, U['lines'])
    check(h1 is not None and abs(h1 - pin['h']) < 0.01 and abs(h1 - h0) > 0.3, f'the preview holds the pin ({h0} -> {h1}, pin {pin["h"]})')
    check(ANSF.read_bytes() == raw0, 'answers.json unchanged by the preview')
    print('(c) Use it, save, accept')
    used = [dict(a, id=ANS.new_id(), status='draft', by='owner', proposal=p0['id']) for a in p0['answers']]
    r = post(f'unit/{u0}/save', dict(upsert=used))
    check(any(q['id'] == p0['id'] and q['status'] == 'used' for q in r['proposals']), 'after Save draft its status is used')
    r = post(f'unit/{u0}/save', dict(upsert=[dict(a, status='accepted') for a in used]))
    check(any(q['id'] == p0['id'] and q['status'] == 'accepted' for q in r['proposals']), 'after Accept its status is accepted')
    sv = [a for a in ANS.load()['answers'] if a.get('proposal') == p0['id']]
    check(len(sv) == len(p0['answers']) and all(a['status'] == 'accepted' and a.get('accepted_at') for a in sv), 'answers.json holds the accepted answers with the proposal id')
    print('(d) Not right')
    p1 = P[1]
    post(f'proposals/{p1["id"]}/reject', dict(reason=''), code=400)
    R = post(f'proposals/{p1["id"]}/reject', dict(reason='the pin is on the wrong deck'))
    check(next(q for q in R['proposals'] if q['id'] == p1['id'])['status'] == 'rejected', 'rejected with its reason')
    check(not [q for q in get(f'unit/{p1["unit"]}')['proposals'] if q['status'] == 'waiting'], 'not offered on its page')
    R = post(f'proposals/{p1["id"]}/unreject'); check(next(q for q in R['proposals'] if q['id'] == p1['id'])['status'] == 'waiting', 'Offer it again: waiting')
    post(f'proposals/{p1["id"]}/reject', dict(reason='the pin is on the wrong deck'))
    print('(e) bulk accept and undo')
    G = [p for p in P if p['recipe'] == 'test-mid-pin']; need = min(PR.BULK_OPEN, len(G))
    for p in G[:need - 1]: post(f'proposals/{p["id"]}/opened')
    post('proposals/bulk', dict(recipe='test-mid-pin', confidence='high'), code=409)
    post(f'proposals/{G[need - 1]["id"]}/opened')
    R = post('proposals/bulk', dict(recipe='test-mid-pin', confidence='high')); bid = R['bulk']
    waiting = [p['id'] for p in G if p['id'] not in (p0['id'], p1['id'])]
    B = [a for a in ANS.load()['answers'] if a.get('bulk') == bid]
    check(R['accepted'] == len(waiting) and sorted({a['proposal'] for a in B}) == sorted(waiting), f'{len(waiting)} waiting proposals accepted in bulk ({bid})')
    check(all(a['status'] == 'accepted' and a['reason'] == 'accepted in bulk from proposal test-mid-pin' for a in B), 'accepted, with the agreed reason')
    st = {q['id']: q['status'] for q in R['proposals']}
    check(all(st[i] == 'accepted' for i in waiting) and st[p1['id']] == 'rejected', 'their status is accepted; the rejected one stays rejected')
    # the owner changes one of them afterwards (unlock, move the pin): the undo keeps it
    ch = dict(B[0], status='draft', pins=[dict(B[0]['pins'][0], h=B[0]['pins'][0]['h'] + 1)])
    uch = next(p['unit'] for p in P if p['id'] == ch['proposal'])
    post(f'unit/{uch}/save', dict(upsert=[ch]))
    R = post(f'proposals/bulk/{bid}/undo')
    left = [a['id'] for a in ANS.load()['answers'] if a.get('bulk') == bid]
    check(R['removed'] == len(B) - 1 and left == [ch['id']] and R['kept'] == [ch['id']], f'undo removed {R["removed"]} answers in one step, kept the one changed since')
    post(f'proposals/bulk/{bid}/undo', code=409)
    st = {q['id']: q['status'] for q in R['proposals']}
    check(all(st[i] == 'waiting' for i in waiting if i != ch['proposal']) and st[ch['proposal']] == 'used', 'after the undo they wait again (the changed one: used)')
    post(f'unit/{uch}/save', dict(delete=[ch['id']]))
    print('(f) answered since')
    p6 = P[6]; mine = dict(p6['answers'][0], id=ANS.new_id(), status='draft', reason='my own pin')
    post(f'unit/{p6["unit"]}/save', dict(upsert=[mine]))
    q6 = next(q for q in get('proposals')['proposals'] if q['id'] == p6['id'])
    check(q6['status'] == 'stale' and 'answered' in q6['why'], f'{p6["id"]} is stale once its place is answered ({q6["why"]})')
    post(f'unit/{p6["unit"]}/save', dict(delete=[mine['id']]))
    now = {a['id']: json.dumps(a, sort_keys=True) for a in ANS.load()['answers']}
    check(all(now.get(i) == j for i, j in owner0.items()), f'all {len(owner0)} of the owner\'s answers still there, unchanged')
    srv.shutdown(); shutil.rmtree(TMP, ignore_errors=True)
    print('PASS' if OK else 'FAIL'); sys.exit(0 if OK else 1)


if __name__ == '__main__':
    main()
