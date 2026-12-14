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
GET  /api/proposals                  every proposal (proposals.json) with its status, the recipe groups and their bulk gate
POST /api/proposals/<id>/opened      the owner saw it on its place's page (counts towards a group's bulk gate)
POST /api/proposals/<id>/reject      {reason}: not offered again;  .../unreject: offered again
POST /api/proposals/bulk             {recipe, confidence}: accept every waiting proposal of the group (answers.json, accepted)
POST /api/proposals/bulk/<id>/undo   remove that bulk accept's answers (those changed since are kept and named)
The unit's answer file is answers.json beside this script, or REVIEW_ANSWERS=<path> (a scratch copy for experiments); the
proposals file proposals.json, or REVIEW_PROPOSALS=<path> (its decisions file beside it, proposals.py).
"""
import json, os, sys, threading, time, traceback, struct
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse, parse_qs

HERE = Path(__file__).resolve().parent; REPO = HERE.parents[2]
sys.path.insert(0, str(HERE))
import numpy as np
import data, solve_unit, answers as ANS, proposals as PR

D = None; LOCK = threading.Lock()
VIEW = Path(os.environ.get('REVIEW_VIEW', HERE / 'view'))     # (the page's files; another copy for experiments)
MIME = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
        '.png': 'image/png', '.svg': 'image/svg+xml'}


def unit_head(U):
    keys = ('id', 'pattern', 'names', 'borough', 'group_kind', 'group_name', 'why', 'answer', 'effort', 'effort_why', 'default', 'len_m',
            'bbox', 'centre', 'lat', 'lon', 'osm', 'queue_pos', 'ways', 'roads', 'runs', 'example', 'stage_link', 'status', 'resolved_by', 'resolution',
            'area', 'work_item', 'work_pattern', 'decide', 'audited')
    return {k: U.get(k) for k in keys}


def needs_review(U):
    # the final queue: open units need a decision; closed ones an approved default settled (units_all.json status)
    return U.get('status', 'open') == 'open'


def progress():
    """per unit, from answers.json: 'accepted' (it has answers and every one is accepted), 'draft' (any draft), else None.
    Units an answer touches are found by its ways (stretches and pins), without solving: cheap, and close to touches()"""
    A = ANS.load()['answers']; per = {}
    for a in A:
        if a['kind'] == 'note': continue
        ws = {st['way'] for st in a.get('stretches', [])} | {p['way'] for p in a.get('pins', [])}
        for w in ws:
            for uid in D.unit_for_way(w): per.setdefault(uid, set()).add(a['status'])
    return {u: ('draft' if 'draft' in s_ else 'accepted') for u, s_ in per.items()}


def scene_units(uid, answers=()):
    """the units with unresolved road in uid's window (uid first, then by how many of their samples are in view), and the
    places that own a take-over or a match in it: every one is solved and drawn, and its roads take answers from this page"""
    if D.X is None: return [uid]
    cnt = {}
    for ln in D.extract(uid)['lines']:
        us = D.X['unit'][ln['i0']:ln['i0'] + ln['n']]
        for q, c in zip(*np.unique(us[us >= 0], return_counts=True)):
            u = D.unit_ids[int(q)]
            if u != uid and u in D.U and not D.U[u]['pattern'].startswith('ground'): cnt[u] = cnt.get(u, 0) + int(c)
    for u in solve_unit.takeover_units_in(D, uid, answers): cnt.setdefault(u, 0)
    return [uid] + sorted(cnt, key=lambda u: (-cnt[u], u))


MOVED = 0.05      # m: a neighbour's stretch that moves more than this with the unsaved change is listed (the knock-on)


def solved(uid, override=None, use_over=False, keep=()):
    """solve every unit in uid's view. Units that touch (solve_unit.group_of: no trusted reading between them) are solved as
    one system, so the groups of the units in view are solved, each once, and laid onto uid's lines (by sample index) so the
    page draws and edits them all; uid's whole group is reported, also the members outside the view. With `override` (an
    unsaved change) each stretch also gets moved_m: how far it moved from the saved answers' solve. Returns (result,
    answers touching any of them; plus the ids in keep, so an answer just saved stays listed even if it touches nothing here)"""
    doc = ANS.load(); A0 = doc['answers']; A = A0
    if override is not None:
        ids = {a['id'] for a in override}; A = [a for a in A0 if a['id'] not in ids] + [ANS.validate(dict(a)) for a in override]
    view = scene_units(uid, A)
    GRs, gof = [], {}
    for u in view:
        if u in gof: continue
        GR = solve_unit.solve_group(D, solve_unit.group_of(D, u, A, use_over), A, use_over)
        for m in GR['members']: gof[m] = len(GRs)
        GRs.append(GR)
    mine = [m for m in GRs[0]['members']]
    R = solve_unit.project(D, GRs, uid, runs_for=set(view) | set(mine), offview=mine)
    used = {(p['answer'], p['way'], p['at_m']) for G in GRs for p in G['pins_used']}
    ignored = {(p['answer'], p['way'], p['at_m']): p for G in GRs for p in G['pins_ignored']}
    R['pins_ignored'] = [p for k, p in ignored.items() if k not in used]
    vis = {}
    for r in R['runs']:
        if r['line'] is not None: vis[r['uid']] = vis.get(r['uid'], 0) + 1
    scene = []
    for u in view + [m for m in mine if m not in view]:
        U = D.U[u]
        scene.append(dict(id=u, names=U.get('names', [])[:2], status=U.get('status', 'open'), pattern=U['pattern'], summary=solve_unit.summary_of(GRs[gof[u]], u),
                          current=u == uid, in_view=u in view, together=u in mine and u != uid, runs_in_view=vis.get(u, 0)))
    R['scene'] = scene; R['together'] = [m for m in mine if m != uid]
    R['scene_answers'] = sorted({i for G in GRs for i in G['answers']})
    if override is not None:   # the knock-on of the unsaved change: how far each stretch moved from the saved solve
        base = {}
        for r in R['runs']:
            u = r['uid']
            if u not in base:
                G0 = solve_unit.solve_group(D, solve_unit.group_of(D, u, A0, use_over), A0, use_over)
                f0 = solve_unit.finals_by_index(G0)
                for m in G0['members']: base[m] = f0
            f0, f1 = base[u], solve_unit.finals_by_index(GRs[gof[u]]) if u in gof else {}
            d = 0.0
            for g in range(r['gi'][0], r['gi'][1] + 1):
                a, b = f0.get(g), f1.get(g)
                if (a is None) != (b is None): d = max(d, 99.0)
                elif a is not None: d = max(d, abs(a - b))
            r['moved_m'] = round(d, 2)
    touching = [a for a in A if a['id'] in set(R['scene_answers']) or a['id'] in set(keep)]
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
            if not parts or parts[0] in ('index.html',): return self._file(VIEW / 'index.html')
            if parts[0] == 'view' and '..' not in parts: return self._file(VIEW.joinpath(*parts[1:]))
            if parts[0] == 'vendor' and '..' not in parts: return self._file(REPO.joinpath(*parts))
            if parts[0] == 'stages' and '..' not in parts: return self._file(HERE.parent.joinpath(*parts))   # (shared helpers: stages/view/util.js)
            if parts[0] != 'api': return self._send(404, {'error': 'not found'})
            if parts[1] == 'queue':
                us = D.units()   # (road units; open ones in the final queue's order of work, then the closed ones)
                with LOCK: pg = progress(); PRS = PR.read(D, ANS.load()['answers'])
                pw = {}
                for p in PRS['proposals']:
                    if p['status'] == 'waiting' and p['place']: pw[p['place']] = pw.get(p['place'], 0) + 1
                fr = json.loads((REPO / 'assets/real/nyc/meta.json').read_text())
                order = [p['pattern'] for p in D.Q['patterns']]
                return self._send(200, dict(titles=D.titles, order=order, rules=D.rules, warnings=D.warnings, game=getattr(D, 'game_src', None),
                                            frame=dict(lat0=fr['lat0'], lon0=fr['lon0'], north=fr['north']), snapshot=(D.snap / 'SNAPSHOT_TIME').read_text().strip() if (D.snap / 'SNAPSHOT_TIME').exists() else '',
                                            units=[dict(id=U['id'], p=U['pattern'], wp=U.get('work_pattern') or U['pattern'], nm=U['names'][:3], gn=U['group_name'], e=U['effort'], q=U.get('queue_pos'),
                                                        wi=U.get('work_item'), st=U.get('status', 'open'), ar=U.get('area', 'baked'), rb=U.get('resolved_by'), pg=pg.get(U['id']),
                                                        review=needs_review(U), L=U['len_m']['total'], bo=U['borough'], ways=U.get('ways', [])[:60], pw=pw.get(U['id'], 0)) for U in us],
                                            proposals=dict(waiting=sum(pw.values()), places=len(pw), total=len(PRS['proposals']), invalid=len(PRS['invalid']))))
            if parts[1] == 'proposals':
                with LOCK: return self._send(200, proposals_view())
            if parts[1] == 'way' and len(parts) >= 3:   # (#w=<OSM way id> deep links: the units holding that way, open first)
                return self._send(200, dict(units=D.unit_for_way(int(parts[2]))))
            if parts[1] == 'unit' and len(parts) >= 3:
                uid = parts[2]
                if uid not in D.U: return self._send(404, {'error': f'no unit {uid}'})
                what = parts[3] if len(parts) > 3 else ''
                with LOCK: E = D.extract(uid)
                over = parse_qs(u.query).get('over', ['0'])[0] == '1'
                if what == '':
                    with LOCK: R, touching = solved(uid, use_over=over); PRS = PR.offered(PR.read(D, ANS.load()['answers']), uid)
                    U = D.U[uid]
                    lines = [{k: v for k, v in ln.items() if k not in ('nodes',)} for ln in E['lines']]
                    for ln in lines: ln['wmap'] = {str(k): v for k, v in ln['wmap'].items()}
                    wi = U.get('work_item')
                    sib = [dict(id=q['id'], names=q.get('names', [])[:2]) for q in D.all if wi is not None and q.get('work_item') == wi and q['id'] != uid]
                    return self._send(200, dict(unit=unit_head(U), title=D.titles.get(U['pattern']), review=needs_review(U), box=E['box'], work_item_units=sib,
                                                link_m=25.0,
                                                lines=lines, joins=E['joins'], crossings=E['crossings'], answers=touching, solved=R, merges=merges(uid),
                                                limits=dict(grade_max_pct=100 * solve_unit.GRADE_MAX, gap_min_m=solve_unit.GAP_MIN, open_hold_m=solve_unit.OPEN_HOLD),
                                                rule=D.rules.get(U['pattern']), game=getattr(D, 'game_src', None), warnings=D.warnings, proposals=PRS))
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
            if len(parts) >= 2 and parts[0] == 'api' and parts[1] == 'proposals':
                with LOCK: code, out = proposals_post(parts[2:], body)
                return self._send(code, out)
            if len(parts) == 4 and parts[0] == 'api' and parts[1] == 'unit' and parts[3] in ('solve', 'save'):
                uid = parts[2]
                if uid not in D.U: return self._send(404, {'error': f'no unit {uid}'})
                with LOCK:
                    if parts[3] == 'solve':
                        R, touching = solved(uid, [normalise(a) for a in body.get('answers', [])], use_over=bool(body.get('use_over')))
                        return self._send(200, dict(solved=R))
                    doc = ANS.load()
                    try: ANS.apply(doc, [normalise(a) for a in body.get('upsert', [])], body.get('delete', []))
                    except ValueError as e: return self._send(409, {'error': str(e)})
                    ANS.save(doc)
                    R, touching = solved(uid, use_over=bool(body.get('use_over')), keep=[a.get('id') for a in body.get('upsert', [])])
                    return self._send(200, dict(solved=R, answers=touching, proposals=PR.offered(PR.read(D, ANS.load()['answers']), uid)))
            return self._send(404, {'error': 'not found'})
        except Exception as e:
            traceback.print_exc(); self._send(500, {'error': str(e)})


def proposals_view():
    """the queue page's data: every proposal with its status, grouped by recipe and confidence, each group's bulk gate"""
    R = PR.read(D, ANS.load()['answers']); groups = {}
    for p in R['proposals']: groups.setdefault(PR.group_key(p), []).append(p['id'])
    G = []
    for (rc, cf), ids in sorted(groups.items(), key=lambda t: (t[0][0], PR.CONF.index(t[0][1]))):
        op, need, g = PR.bulk_gate(R, rc, cf)
        G.append(dict(recipe=rc, confidence=cf, ids=ids, opened=op, need=need, waiting=sum(1 for p in g if p['status'] == 'waiting'),
                      bulks=[b for b in R['bulks'] if b['recipe'] == rc and b['confidence'] == cf and not b.get('undone_at')]))
    return dict(R, groups=G, bulk_open=PR.BULK_OPEN)


def proposals_post(parts, body):
    """the owner's decisions on proposals (proposals_decisions.json) and bulk accepts (answers.json)"""
    dec = PR.load_decisions()
    if len(parts) == 2 and parts[1] in ('opened', 'reject', 'unreject'):
        pid = parts[0]; R = PR.read(D, ANS.load()['answers'])
        if not any(p['id'] == pid for p in R['proposals']): return 404, {'error': f'no proposal {pid}'}
        if parts[1] == 'opened': dec['opened'].setdefault(pid, ANS.now())
        elif parts[1] == 'reject':
            why = str(body.get('reason') or '').strip()
            if not why: return 400, {'error': 'say in a few words why it is not right'}
            dec['rejected'][pid] = dict(reason=why, at=ANS.now())
        else: dec['rejected'].pop(pid, None)
        PR.save_decisions(dec); return 200, proposals_view()
    if parts == ['bulk']:
        rc, cf = body.get('recipe'), body.get('confidence'); R = PR.read(D, ANS.load()['answers'])
        op, need, g = PR.bulk_gate(R, rc, cf)
        if not g: return 404, {'error': f'no proposals in {rc} / {cf}'}
        if op < need: return 409, {'error': f'open at least {need} of this group first ({op} opened)'}
        todo = [p for p in g if p['status'] == 'waiting']
        if not todo: return 409, {'error': 'nothing waiting in this group'}
        bid = PR.new_bulk_id(); new = [a for p in todo for a in PR.answers_from(p, bulk=bid)]
        doc = ANS.load(); ANS.apply(doc, new); ANS.save(doc)
        saved = {a['id']: a for a in doc['answers'] if a.get('bulk') == bid}
        dec['bulks'].append(dict(id=bid, recipe=rc, confidence=cf, at=ANS.now(), proposals=[p['id'] for p in todo], answers=sorted(saved),
                                 cores={i: ANS._core(a) for i, a in saved.items()}))
        PR.save_decisions(dec); return 200, dict(proposals_view(), bulk=bid, accepted=len(todo))
    if len(parts) == 3 and parts[0] == 'bulk' and parts[2] == 'undo':
        bid = parts[1]; b = next((q for q in dec['bulks'] if q['id'] == bid), None)
        if b is None: return 404, {'error': f'no bulk accept {bid}'}
        if b.get('undone_at'): return 409, {'error': f'{bid} was undone already'}
        doc = ANS.load(); keep, gone = [], []
        for a in doc['answers']:
            if a.get('bulk') == bid and a['id'] in b['answers'] and a.get('status') == 'accepted' and ANS._core(a) == b['cores'].get(a['id']): gone.append(a['id'])
            else:
                keep.append(a)
        kept = [a['id'] for a in keep if a.get('bulk') == bid]
        doc['answers'] = keep; ANS.save(doc)    # (accepted answers are removed here on purpose: the undo of the owner's own bulk accept)
        b.update(undone_at=ANS.now(), removed=gone, kept=kept); PR.save_decisions(dec)
        return 200, dict(proposals_view(), removed=len(gone), kept=kept)
    return 404, {'error': 'not found'}


_MERGES = {}


def merges(uid):
    """where two unresolved roads merge or diverge in uid's window (solve_unit.merges): offered as a match, never applied"""
    if uid not in _MERGES: _MERGES[uid] = solve_unit.merges(D, uid) if D.X is not None else []
    return _MERGES[uid]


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
