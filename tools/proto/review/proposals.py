"""proposals.json: answers a sweep proposes, for the owner to take or leave (format in README.md, first section). They never
go into answers.json; the owner's decisions (opened, rejected, bulk accepts) are kept in proposals_decisions.json beside it.

    import proposals as PR
    PR.read(D, answers)        -> {'proposals': [...with status...], 'invalid': [...], 'error': None, 'bulks': [...]}

A status is derived on every read: rejected (a decision) > accepted (answers.json holds its answers, all accepted) > used
(answers.json holds its answers) > stale (its answers no longer attach, or the owner has since answered its place) > waiting.
"""
import copy, json, os, time, uuid
from pathlib import Path
import answers as ANS

HERE = Path(__file__).resolve().parent
FILE = Path(os.environ.get('REVIEW_PROPOSALS', HERE / 'proposals.json'))
CONF = ('high', 'medium', 'low')
BULK_OPEN = 5          # a recipe group's bulk accept needs this many of its proposals opened (all of them if fewer)


def decisions_path(path=None):
    p = Path(path or FILE); return p.with_name(p.stem + '_decisions.json')


_CACHE = {}


def _load_file(path):
    """the proposals file, parsed (cached on mtime; a half-written or broken file keeps the last good copy and says so)"""
    path = Path(path)
    if not path.exists(): return [], None
    st = path.stat(); key = (str(path), st.st_mtime_ns, st.st_size)
    if _CACHE.get('key') == key: return _CACHE['val'], _CACHE.get('err')
    try:
        d = json.loads(path.read_text()); ps = d.get('proposals') if isinstance(d, dict) else None
        if not isinstance(ps, list): raise ValueError('no "proposals" list')
        _CACHE.update(key=key, val=ps, err=None, good=ps)
    except Exception as e:
        _CACHE.update(key=key, val=_CACHE.get('good', []), err=f'{path.name} could not be read ({e}); showing the last good copy')
    return _CACHE['val'], _CACHE['err']


def validate(p):
    """raise ValueError on a malformed proposal; returns a normalised deep copy (answers through answers.py validate())"""
    if not isinstance(p, dict): raise ValueError('not an object')
    q = copy.deepcopy(p)
    for k in ('id', 'unit', 'recipe', 'reason'):
        if not isinstance(q.get(k), str) or not q[k].strip(): raise ValueError(f'{k} must be a non-empty string')
    if q.get('confidence') not in CONF: raise ValueError(f'confidence must be one of {CONF}')
    if not isinstance(q.get('answers'), list) or not q['answers']: raise ValueError('answers must be a non-empty list')
    out = []
    for i, a in enumerate(q['answers']):
        if not isinstance(a, dict): raise ValueError(f'answer {i} is not an object')
        a = dict(a); a.pop('status', None); a.pop('id', None)
        try: a = ANS.validate(a)
        except (ValueError, TypeError, KeyError) as e: raise ValueError(f'answer {i}: {e}')
        a.pop('id', None); a.pop('status', None); out.append(a)
    q['answers'] = out
    for k in ('before', 'after'):
        v = q.get(k) or {}
        if not isinstance(v, dict): raise ValueError(f'{k} must be an object')
        q[k] = dict(steepest_pct=v.get('steepest_pct'), warnings=[str(w) for w in (v.get('warnings') or [])])
    q['left_open'] = q.get('left_open') or None
    return q


def load_decisions(path=None):
    p = decisions_path(path)
    if not p.exists(): return dict(format=1, opened={}, rejected={}, bulks=[])
    d = json.loads(p.read_text()); d.setdefault('opened', {}); d.setdefault('rejected', {}); d.setdefault('bulks', []); return d


def save_decisions(d, path=None):
    p = decisions_path(path); tmp = p.with_suffix('.json.tmp')
    tmp.write_text(json.dumps(d, indent=1, ensure_ascii=False) + '\n'); os.replace(tmp, p)


def attach_problem(D, p):
    """why the proposal's answers no longer attach to the current snapshot (a way or a distance gone), else None"""
    def way_ok(w, d=None):
        if int(w) not in D.widx: return f'way {w} is not in the current snapshot'
        L = D.ways[D.widx[int(w)]]['len']
        if d is not None and not (-0.5 <= float(d) <= L + 0.5): return f'{d} m is past the end of way {w} ({L:.1f} m)'
        return None
    for a in p['answers']:
        for st in a.get('stretches', []):
            e = way_ok(st['way'], st['from_m']) or way_ok(st['way'], st['to_m'])
            if e: return e
        for q in a.get('pins', []):
            e = way_ok(q['way'], q['at_m'])
            if e: return e
        for w in (a.get('match') or {}).get('ways', []) + (a.get('level') or {}).get('under', []) + (a.get('level') or {}).get('over', []):
            e = way_ok(w)
            if e: return e
    return None


def _ways(a): return {st['way'] for st in a.get('stretches', [])} | {q['way'] for q in a.get('pins', [])}


def place_of(D, p):
    """the place the proposal is for: its unit id if the snapshot still has it, else the place its answers' ways are in"""
    if p['unit'] in D.U: return p['unit']
    for a in p['answers']:
        for w in sorted(_ways(a)):
            us = D.unit_for_way(w)
            if us: return us[0]
    return None


def read(D, answers, path=None):
    """every proposal with its status (and why when stale), the invalid ones, the file error, the bulk accepts"""
    raw, err = _load_file(path or FILE); dec = load_decisions(path)
    by_prop = {}
    for a in answers:
        if a.get('proposal'): by_prop.setdefault(a['proposal'], []).append(a)
    answered = {}   # place -> the owner's own answers on its ways (not from a proposal), notes aside
    for a in answers:
        if a['kind'] == 'note' or a.get('proposal'): continue
        for w in _ways(a):
            for u in D.unit_for_way(w): answered.setdefault(u, []).append(a['id'])
    out, bad, seen = [], [], set()
    for i, p in enumerate(raw):
        try:
            q = validate(p)
            if q['id'] in seen: raise ValueError('the id is used twice')
        except ValueError as e:
            bad.append(dict(index=i, id=(p.get('id') if isinstance(p, dict) else None), why=str(e))); continue
        seen.add(q['id']); pid = q['id']
        place = place_of(D, q); ap = attach_problem(D, q)
        mine = by_prop.get(pid, [])
        if pid in dec['rejected']: stt, why = 'rejected', dec['rejected'][pid].get('reason', '')
        elif mine and all(a['status'] == 'accepted' for a in mine): stt, why = 'accepted', None
        elif mine: stt, why = 'used', None
        elif ap: stt, why = 'stale', 'its answers no longer attach: ' + ap
        elif place is None: stt, why = 'stale', f'its place {q["unit"]} is gone and its ways are in no place'
        elif answered.get(place): stt, why = 'stale', 'you have answered this place since (' + ', '.join(answered[place][:3]) + ')'
        else: stt, why = 'waiting', None
        U = D.U.get(place) or {}
        q.update(status=stt, why=why, place=place, names=(U.get('names') or [])[:2], opened=pid in dec['opened'],
                 answer_ids=[a['id'] for a in mine], bulk=next((a.get('bulk') for a in mine if a.get('bulk')), None))
        out.append(q)
    if bad and _CACHE.get('reported') != (_CACHE.get('key'), len(bad)):
        _CACHE['reported'] = (_CACHE.get('key'), len(bad))
        print(f'proposals: {len(bad)} invalid proposal(s) skipped: ' + '; '.join(f"#{b['index']} {b['id']}: {b['why']}" for b in bad[:5]), flush=True)
    return dict(proposals=out, invalid=bad, error=err, bulks=dec['bulks'], file=str(path or FILE), decisions=str(decisions_path(path)))


def offered(R, place):
    """the proposals the place's page offers (waiting or used), and the others for it (stale, rejected, accepted)"""
    return [p for p in R['proposals'] if p['place'] == place]


def group_key(p): return (p['recipe'], p['confidence'])


def bulk_gate(R, recipe, confidence):
    """(opened, needed, the group's proposals) for a recipe group; stale ones are never offered, so they do not count"""
    g = [p for p in R['proposals'] if group_key(p) == (recipe, confidence)]; live = [p for p in g if p['status'] != 'stale']
    return sum(1 for p in live if p['opened']), min(BULK_OPEN, len(live)), g


def answers_from(p, bulk=None):
    """the proposal's answers as owner drafts (or, with bulk, accepted in bulk), each with a new id and the proposal's id"""
    out = []
    for a in p['answers']:
        a = copy.deepcopy(a); a['id'] = ANS.new_id(); a['proposal'] = p['id']; a['by'] = 'owner'
        if not a.get('reason'): a['reason'] = p['reason']
        if bulk:
            a['status'] = 'accepted'; a['bulk'] = bulk; a['reason'] = f'accepted in bulk from proposal {p["recipe"]}'
        else: a['status'] = 'draft'
        out.append(a)
    return out


def new_bulk_id(): return 'bulk-' + time.strftime('%Y%m%d-%H%M%S') + '-' + uuid.uuid4().hex[:4]
